// Đồng bộ với Go application/services/frame_prompt_service.go: tạo prompt khung đầu / khung chính / khung cuối / bảng phân cảnh / chuỗi hành động
const loadConfig = require('../config').loadConfig;
const promptI18n = require('./promptI18n');
const aiClient = require('./aiClient');
const taskService = require('./taskService');
const { safeParseAIJSON } = require('../utils/safeJson');
const storyboardService = require('./storyboardService');
const angleService = require('./angleService');
const {
  parseNamesFromAnchorLines,
  sanitizeFramePrompt,
} = require('../utils/framePromptSanitize');

/**
 * Mở rộng giá trị góc máy của phân cảnh thành mô tả đầy đủ về phối cảnh, chèn vào ngữ cảnh prompt ảnh.
 * Ưu tiên bộ ba có cấu trúc (angle_h/angle_v/angle_s), nếu thiếu thì phân tích văn bản cũ.
 */
function expandAngleDescription(angle, isEn, angleH, angleV, angleS) {
  if (angleH && angleV && angleS) {
    return isEn
      ? angleService.toPromptFragment(angleH, angleV, angleS)
      : `Góc máy: ${angleService.toChineseLabel(angleH, angleV, angleS)}`;
  }
  if (angle) {
    if (isEn) return angleService.fromLegacyText(angle, '');
    const { h, v, s } = angleService.parseFromLegacyText(angle, '');
    return `Góc máy: ${angleService.toChineseLabel(h, v, s)}`;
  }
  return null;
}

/** Tương thích bản cũ: gọi tắt khi chỉ có văn bản angle */
function expandAngleDescriptionLegacy(angle, isEn) {
  if (!angle) return null;
  const a = String(angle).trim().normalize('NFC').toLowerCase();
  const vi = (words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'u').test(a);
  const isLow = a.includes('low') || vi('ngửa|góc thấp');
  const isHigh = a.includes('high') || vi('cúi|từ trên xuống|góc cao');
  const isSide = a.includes('side') || vi('bên');
  const isBack = a.includes('back') || vi('sau lưng|phía sau');
  if (isEn) {
    if (isLow) {
      return "camera angle: low-angle upward shot, background shows sky/ceiling/treetops from below, strong upward perspective distortion";
    }
    if (isHigh) {
      return "camera angle: high-angle downward shot, bird's eye view perspective, background shows ground/floor/scene from above with downward perspective distortion";
    }
    if (isSide) {
      return "camera angle: side-angle shot, profile composition, background extends laterally";
    }
    if (isBack) {
      return "camera angle: rear shot from behind character, character's back to camera, background scene stretches ahead into the distance";
    }
    return "camera angle: eye-level horizontal shot, normal perspective, straight-on composition";
  } else {
    if (isLow) {
      return 'Góc máy: ngửa từ góc thấp, hậu cảnh là bầu trời/trần nhà/tán cây theo phối cảnh nhìn lên, góc nhìn nghiêng từ dưới lên';
    }
    if (isHigh) {
      return 'Góc máy: cúi (từ trên xuống), góc nhìn chim bay, hậu cảnh là mặt đất/không gian bối cảnh theo phối cảnh nhìn xuống';
    }
    if (isSide) {
      return 'Góc máy: bên, bố cục nhìn nghiêng, hậu cảnh trải ngang sang hai bên';
    }
    if (isBack) {
      return 'Góc máy: sau lưng, nhân vật quay lưng về ống kính, bối cảnh trải ra xa phía trước nhân vật';
    }
    return 'Góc máy: ngang tầm mắt, phối cảnh bình thường, lấy khung chính diện';
  }
}

const FRAME_TYPES = ['first', 'key', 'last', 'panel', 'action'];

function loadStoryboard(db, storyboardId) {
  const row = db.prepare('SELECT * FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(Number(storyboardId));
  return row
    ? {
        id: row.id,
        description: row.description,
        location: row.location,
        time: row.time,
        dialogue: row.dialogue,
        narration: row.narration,
        action: row.action,
        atmosphere: row.atmosphere,
        result: row.result,
        scene_id: row.scene_id,
        shot_type: row.shot_type,
        angle: row.angle,
        angle_h: row.angle_h,
        angle_v: row.angle_v,
        angle_s: row.angle_s,
        movement: row.movement,
        lighting_style: row.lighting_style,
        depth_of_field: row.depth_of_field,
        layout_description: row.layout_description || null,   // cam kết bố cục khung hình và vị trí nhân vật (cốt lõi giữ khung đầu/cuối nhất quán)
      }
    : null;
}

/**
 * Đổi JSON identity_anchors thành mô tả có cấu trúc phù hợp để chèn vào prompt phân cảnh.
 * Ưu tiên mỏ neo có cấu trúc; không có thì dùng văn bản appearance.
 */
function cleanAppearanceForIdentity(appText) {
  if (!appText) return '';
  let t = String(appText).trim().normalize('NFC');
  // Bỏ mô tả trang phục/phụ kiện hay thay đổi (cách diễn đạt Việt/Anh), giữ đặc điểm nhận dạng cố định (khuôn mặt, kiểu tóc, da, ánh mắt, khí chất...)
  const clothingPatterns = [
    / dressed in [^\uff0c\u3002\uff1b\n]*/gi,
    / wearing [^\uff0c\u3002\uff1b\n]*/gi,
    / holding [^\uff0c\u3002\uff1b\n]*/gi,
    /(?<!\p{L})(?:đang )?(?:mặc(?! dù| cho)|khoác|diện bộ|trang phục|quần áo|y phục|ăn vận|tay cầm|cầm|đeo|quàng khăn|đội (?:mũ|nón|vương miện)|(?:đi|mang) (?:giày|dép|ủng))(?!\p{L})[^\uff0c,\u3002.;\uff1b\n]*/giu,
  ];
  clothingPatterns.forEach((re) => {
    t = t.replace(re, '');
  });
  // Dọn dấu câu và khoảng trắng thừa, giữ mô tả cốt lõi
  t = t.replace(/([\uff0c\u3001\uff1b,;])(?:\s*[\uff0c\u3001\uff1b,;])+/g, '$1').replace(/^[\uff0c\u3001\uff1b,;\s]+|[\uff0c\u3001\uff1b,;\s]+$/g, '').replace(/\s+/g, ' ').trim();
  return t;
}

function buildCharacterAnchorText(name, anchors, appearance) {
  if (anchors && typeof anchors === 'object' && Object.keys(anchors).length > 0) {
    const parts = [`Character: ${name}`];
    if (anchors.face_shape && anchors.face_shape !== 'unspecified') {
      parts.push(`Face: ${anchors.face_shape}`);
    }
    if (anchors.facial_features && anchors.facial_features !== 'unspecified') {
      parts.push(`Features: ${anchors.facial_features}`);
    }
    if (anchors.hair_style && anchors.hair_style !== 'unspecified') {
      parts.push(`Hair: ${anchors.hair_style}`);
    }
    if (anchors.skin_texture && anchors.skin_texture !== 'unspecified') {
      parts.push(`Skin: ${anchors.skin_texture}`);
    }
    if (anchors.color_anchors && typeof anchors.color_anchors === 'object') {
      const colors = Object.entries(anchors.color_anchors)
        .filter(([, v]) => v && v !== 'unspecified')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      if (colors) parts.push(`Colors: ${colors}`);
    }
    if (anchors.unique_marks && anchors.unique_marks !== 'none' && anchors.unique_marks !== 'unspecified') {
      parts.push(`Marks: ${anchors.unique_marks}`);
    }
    return parts.join('; ');
  }
  // dự phòng: làm sạch appearance, chỉ giữ đặc điểm nhận dạng cố định, loại hẳn trang phục/phụ kiện
  const cleaned = cleanAppearanceForIdentity(appearance);
  if (cleaned) {
    return `${name} (${cleaned}) — trên đây là điểm neo nhận dạng thị giác cố định của nhân vật; khi tạo hình phải bám sát tuyệt đối, cấm thêm bất kỳ chi tiết ngoại hình nào không được liệt kê (kiểu tóc/màu sắc/khuôn mặt/khí chất...)`;
  }
  return name;
}

function loadStoryboardCharacterNames(db, storyboardId) {
  const sid = Number(storyboardId);
  let ids = [];
  let usedExplicitCharactersColumn = false;

  // storyboards.characters (chọn ở giao diện) là nguồn chuẩn; chỉ khi chưa cấu hình mới dùng storyboard_characters
  try {
    const sbRow = db.prepare('SELECT characters FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sid);
    if (sbRow?.characters != null && String(sbRow.characters).trim() !== '') {
      const parsed = JSON.parse(sbRow.characters);
      if (Array.isArray(parsed)) {
        usedExplicitCharactersColumn = true;
        for (const item of parsed) {
          if (typeof item === 'object' && item != null && item.id != null) {
            ids.push(Number(item.id));
          } else if (typeof item === 'number' || (typeof item === 'string' && /^\d+$/.test(item))) {
            ids.push(Number(item));
          }
        }
      }
    }
  } catch (_) {}

  if (!usedExplicitCharactersColumn) {
    const links = db.prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ?').all(sid);
    if (links.length) {
      ids = links.map((r) => r.character_id);
    }
  }

  if (!ids.length) {
    if (usedExplicitCharactersColumn) return [];
    // Dự phòng cuối: thử khớp theo tên (một số dữ liệu cũ chỉ lưu tên)
    try {
      const sbRow = db.prepare('SELECT characters FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sid);
      if (sbRow?.characters) {
        const raw = String(sbRow.characters);
        // Thử tách các tên có thể có (xử lý đơn giản): tên chữ Hán và tên Việt ngăn bằng dấu câu
        const nameMatches = [...new Set([
          ...(raw.match(/[\u4e00-\u9fa5]{2,4}/g) || []),
          ...raw.normalize('NFC').split(/[\[\]{}"':\uff0c,\u3001;\uff1b|\n]+/).map((x) => x.trim()).filter((x) => /^(?=.*\p{L})[\p{L} .'-]{2,40}$/u.test(x)),
        ])];
        if (nameMatches.length) {
          const namePlaceholders = nameMatches.map(() => '?').join(',');
          const nameRows = db.prepare(
            `SELECT id, name, appearance, identity_anchors FROM characters 
             WHERE name IN (${namePlaceholders}) AND deleted_at IS NULL 
             AND drama_id = (SELECT drama_id FROM episodes WHERE id = (SELECT episode_id FROM storyboards WHERE id = ?))`
          ).all(...nameMatches, sid);
          if (nameRows.length) {
            return nameRows.map((r) => {
              let anchors = null;
              if (r.identity_anchors) { try { anchors = JSON.parse(r.identity_anchors); } catch (_) {} }
              return buildCharacterAnchorText(r.name, anchors, r.appearance);
            });
          }
        }
      }
    } catch (_) {}
    return [];
  }

  const placeholders = ids.map(() => '?').join(',');

  let rows = db.prepare(
    `SELECT id, name, appearance, identity_anchors FROM characters WHERE id IN (${placeholders}) AND deleted_at IS NULL`
  ).all(...ids);

  if (!rows || rows.length === 0) {
    rows = db.prepare(
      `SELECT id, name, appearance, identity_anchors FROM character_libraries WHERE id IN (${placeholders}) AND deleted_at IS NULL`
    ).all(...ids);
  }

  return rows.map((r) => {
    let anchors = null;
    if (r.identity_anchors) {
      try { anchors = JSON.parse(r.identity_anchors); } catch (_) {}
    }
    return buildCharacterAnchorText(r.name, anchors, r.appearance);
  });
}

/** Tên mọi nhân vật của phim (để loại khỏi prompt khung hình những người không được chọn) */
function loadDramaCharacterNamesForStoryboard(db, storyboardId) {
  try {
    const rows = db.prepare(
      `SELECT name FROM characters
       WHERE drama_id = (
         SELECT e.drama_id FROM episodes e
         INNER JOIN storyboards s ON s.episode_id = e.id
         WHERE s.id = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL
       ) AND deleted_at IS NULL`
    ).all(Number(storyboardId));
    return rows.map((r) => String(r.name || '').trim()).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function loadScene(db, sceneId) {
  if (sceneId == null) return null;
  const row = db.prepare('SELECT id, location, time FROM scenes WHERE id = ? AND deleted_at IS NULL').get(Number(sceneId));
  return row ? { id: row.id, location: row.location, time: row.time } : null;
}

function buildStoryboardContext(cfg, sb, scene, characterNames) {
  const parts = [];
  const styleZh = (cfg?.style?.default_style_zh || '').toString().trim();
  const styleEn = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').toString().trim();
  const isEn = promptI18n.isEnglish(cfg);
  if (isEn) {
    if (styleEn) parts.push(`MANDATORY ART STYLE: ${styleEn}`);
    else if (styleZh) parts.push(`MANDATORY ART STYLE: ${styleZh}`);
  } else if (styleEn || styleZh) {
    // Mô tả phong cách đi tiếp sang model ảnh nên ưu tiên bản tiếng Anh
    parts.push(`[PHONG CÁCH HÌNH ẢNH — ƯU TIÊN CAO NHẤT]${styleEn || styleZh}`);
  }

  // [Cam kết không gian ưu tiên cao nhất + tỉ lệ tuyệt đối]layout_description + quy tắc tỉ lệ theo thời đại
  if (sb.layout_description && String(sb.layout_description).trim()) {
    const ld = String(sb.layout_description).trim();
    if (isEn) {
      parts.unshift(`[SPATIAL LAYOUT CONTRACT — HIGHEST PRIORITY + CINEMATIC BREATHING ROOM FOR MOVEMENT]
${ld}

[HARD LOCK (must stay 100% consistent)]
- Main character(s) basic screen placement (left/center/right third, facing direction, spatial relationship to key props).
- Realistic physical scale and relative proportions of all major props (only props actually present in the shot; sizes must match the story's era/setting; nothing exaggerated or distorted).
- Overall visual weight balance (character remains the clear focal point; all props stay secondary environmental elements).

[ALLOWED + ENCOURAGED CINEMATIC EVOLUTION (5-15s videos — support declared movement with meaningful change)]
- The last frame MUST show visible, cumulative framing evolution driven by the declared camera_movement over the full clip duration (typically 5-15 seconds). Evolution should be noticeable, not just tiny micro-adjustments.
- Examples (larger duration → larger allowed change):
  - Slow push-in over 8-12s+: last frame noticeably tighter on the character (higher screen occupancy), background more compressed.
  - Handheld / tracking: natural framing drift, slight imperfect composition shifts, and movement-induced offsets are desirable and expected.
  - Pan / orbit / follow: clear natural entry/exit of elements on sides or minor camera drift.
- Hard lock remains: core character placement (no L/R swap), realistic physical sizes of all props, basic spatial relationships, and perspective must stay consistent.
- Goal: First and last frames must read as the same continuous physical scene and take, but with enough visual progression that the 5-15s video generated from them actually feels dynamic and realizes the declared movement, instead of looking nearly static or locked-off.

Violating hard lock = failure. Insufficient evolution that suppresses the movement = also bad result.`);
    } else {
      parts.unshift(`[CAM KẾT BỐ CỤC KHÔNG GIAN — QUY TẮC SẮT ƯU TIÊN CAO NHẤT + KHOẢNG THỞ CHO CHUYỂN MÁY (bắt buộc giữ đúng phần cốt lõi, cho phép tinh chỉnh kiểu điện ảnh)]
${ld}

[KHOÁ CỐT LÕI (bắt buộc nhất quán 100%)]
- Vị trí cơ bản của nhân vật chính trong khung hình (một phần ba trái/giữa/phải, hướng quay, tương quan không gian với đạo cụ chính).
- Kích thước vật lý thật và tỉ lệ tương đối của mọi đạo cụ chính (chỉ viết đạo cụ thực sự xuất hiện trong phân cảnh này, kích thước phải hợp bối cảnh thời đại của kịch bản, không vật nào được phóng đại hay méo; cảnh cổ đại tuyệt đối không có điện thoại thông minh, điều khiển từ xa hay đồ hiện đại).
- Trọng tâm và thế cân bằng chung của khung hình (nhân vật chính vẫn là tiêu điểm, mọi đạo cụ chỉ là yếu tố môi trường thứ yếu).

[TIẾN TRIỂN KIỂU ĐIỆN ẢNH ĐƯỢC PHÉP VÀ KHUYẾN KHÍCH (video 5-15 giây, hỗ trợ mạnh chuyển máy đã khai báo)]
- Khung cuối phải thể hiện sự tiến triển khung hình có ý nghĩa theo movement của phân cảnh và thời lượng video (thường 5-15 giây), không chỉ chỉnh vi mô.
- Ví dụ (thời lượng càng dài thì biên độ càng lớn):
  - Đẩy máy chậm (slow push-in) 5-10 giây trở lên: tỉ lệ nhân vật trong khung cuối lớn hơn rõ rệt so với khung đầu, hậu cảnh bị nén hơn, khung hình chặt hơn.
  - Cầm tay bám theo: cho phép khung hình rung lắc tự nhiên, lệch nhẹ chưa hoàn hảo và bố cục trôi theo chuyển động.
  - Lia ngang/xoay quanh/bám theo: khung hình có thể thay đổi rõ yếu tố vào/ra hai bên hoặc vị trí máy trôi tự nhiên.
- Khoá cứng: vị trí cốt lõi của nhân vật chính không đảo trái phải, kích thước thật và vị trí tương đối cơ bản của đạo cụ chính không đổi, mọi vật giữ đúng tỉ lệ vật lý và phối cảnh.
- Mục tiêu: khung đầu và khung cuối phải khác biệt đủ về thị giác để video 5-15 giây dựng từ chúng thực sự "chuyển động", thể hiện trọn hiệu ứng chuyển máy đã khai báo chứ không gần như đứng hình.

Vi phạm khoá cứng = tạo thất bại; tiến triển quá ít khiến chuyển máy mất tác dụng cũng là kết quả không đạt.`);
    }
  }

  if (sb.description) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'shot_description_label', sb.description));
  }
  if (scene) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'scene_label', scene.location, scene.time));
  } else if (sb.location || sb.time) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'scene_label', sb.location || '', sb.time || ''));
  }
  const allowedCharNames = parseNamesFromAnchorLines(characterNames);
  if (allowedCharNames.length) {
    const rosterLine = isEn
      ?`[ALLOWED CHARACTERS IN THIS SHOT — ONLY these may appear; NO other people]\n${allowedCharNames.join(',')}`
      :`[Nhân vật được phép xuất hiện trong phân cảnh này (chỉ danh sách này, tuyệt đối không có người nào khác)]\n${allowedCharNames.join(',')}`;
    parts.unshift(rosterLine);
  }
  if (characterNames.length) {
    // Tăng cường chèn điểm neo nhận dạng nhân vật (xử lý lỗi không nhất quán khung đầu/cuối)
    if (isEn) {
      parts.push(`[CHARACTER VISUAL ANCHORS - MUST USE EXACTLY, DO NOT HALLUCINATE]\n${characterNames.join('\n')}`);
    } else {
      parts.unshift(`[Điểm neo nhận dạng nhân vật - quy tắc bắt buộc, ưu tiên cao nhất, bắt buộc tuân thủ, cấm tự bịa hoặc thêm chi tiết ngoại hình không được cung cấp]\n${characterNames.join('\n')}`);
    }
  }
  if (sb.action) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'action_label', sb.action));
  }
  if (sb.result) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'result_label', sb.result));
  }
  if (sb.dialogue) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'dialogue_label', sb.dialogue));
  }
  if (sb.atmosphere) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'atmosphere_label', sb.atmosphere));
  }
  if (sb.shot_type) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'shot_type_label', angleService.shotTypeLabel(sb.shot_type)));
  }
  if (sb.angle || (sb.angle_h && sb.angle_v && sb.angle_s)) {
    const isEn = promptI18n.isEnglish(cfg);
    const angleDesc = expandAngleDescription(sb.angle, isEn, sb.angle_h, sb.angle_v, sb.angle_s);
    if (angleDesc) parts.push(angleDesc);
  }
  if (sb.movement) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'movement_label', sb.movement));
  }
  return parts.join('\n');
}

function frameKindSuffix(cfg, frameKind) {
  const isEn = promptI18n.isEnglish(cfg);
  if (isEn) {
    if (frameKind === 'first') return 'first frame, static shot';
    if (frameKind === 'key') return 'key frame, dynamic action';
    return 'last frame, final state';
  }
  if (frameKind === 'first') return 'khung đầu tĩnh, trạng thái ban đầu trước khi hành động diễn ra';
  if (frameKind === 'key') return 'khung chính, khoảnh khắc cao trào của hành động';
  return 'khung cuối tĩnh, trạng thái sau khi hành động hoàn tất';
}

function buildFallbackPrompt(cfg, scene, frameKind) {
  const parts = [];
  const isEn = promptI18n.isEnglish(cfg);
  if (scene) {
    const loc = [scene.location, scene.time].filter(Boolean).join(', ');
    if (loc) parts.push(loc);
  }
  // Prompt gửi thẳng cho model ảnh: ưu tiên mô tả phong cách tiếng Anh
  const style = (cfg?.style?.default_style_en || cfg?.style?.default_style || cfg?.style?.default_style_zh || '').toString().trim();
  if (style) parts.push(style);
  parts.push(frameKindSuffix(cfg, frameKind));
  return parts.join(', ');
}

function parseFramePromptJSON(log, aiResponse) {
  try {
    const data = safeParseAIJSON(aiResponse, {}, log);
    if (data && typeof data.prompt === 'string') {
      return { prompt: data.prompt, description: data.description || '' };
    }
  } catch (e) {
    log.warn('Frame prompt JSON parse failed', { error: e.message, response_head: (aiResponse || '').slice(0, 200) });
  }
  return null;
}

function saveFramePrompt(db, log, storyboardId, frameType, prompt, description, layout) {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM frame_prompts WHERE storyboard_id = ? AND frame_type = ?').run(Number(storyboardId), frameType);
  db.prepare(
    `INSERT INTO frame_prompts (storyboard_id, frame_type, prompt, description, layout, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(Number(storyboardId), frameType, prompt, description ?? null, layout ?? null, now, now);
  log.info('Frame prompt saved', { storyboard_id: storyboardId, frame_type: frameType });
}

async function generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, frameKind, sanitizeOpts = {}) {
  const context = buildStoryboardContext(cfg, sb, scene, characterNames);
  const allowedCharNames = parseNamesFromAnchorLines(characterNames);
  const allDramaNames = sanitizeOpts.allDramaNames || allowedCharNames;
  const systemKey = frameKind === 'first' ? 'getFirstFramePrompt' : frameKind === 'key' ? 'getKeyFramePrompt' : 'getLastFramePrompt';
  const userKey = frameKind === 'first' ? 'frame_info' : frameKind === 'key' ? 'key_frame_info' : 'last_frame_info';
  const systemPrompt = promptI18n[systemKey](cfg);
  const userPrompt = promptI18n.formatUserPrompt(cfg, userKey, context);

  // ── Log gỡ lỗi: in toàn bộ prompt để kiểm tra góc máy/góc nhìn đã được chèn đúng chưa ──
  log.info('[Prompt khung hình] ===== generateSingleFrame DEBUG =====', {
    frame_kind: frameKind,
    storyboard_id: sb?.id,
    angle: sb?.angle,
    shot_type: sb?.shot_type,
    movement: sb?.movement,
  });
  log.info('[Prompt khung hình] CONTEXT (ngữ cảnh nhân vật/bối cảnh/góc máy):\n' + context);
  log.info('[Prompt khung hình] SYSTEM PROMPT:\n' + systemPrompt);
  log.info('[Prompt khung hình] USER PROMPT:\n' + userPrompt);
  log.info('[Prompt khung hình] ==========================================');

  let aiResponse;
  try {
    aiResponse = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
      model: model || undefined,
      max_tokens: 2400,
    });
  } catch (err) {
    if (require('./textProvider').current() !== 'api') throw err;
    log.warn('Frame prompt AI failed, using fallback', { error: err.message });
    const prompt = buildFallbackPrompt(cfg, scene, frameKind);
    const desc =
      frameKind === 'first'
        ? 'Khung hình tĩnh mở đầu cảnh quay, thể hiện trạng thái ban đầu'
        : frameKind === 'key'
          ? 'Khoảnh khắc cao trào, thể hiện hành động chính'
          : 'Khung hình kết thúc cảnh quay, thể hiện trạng thái và kết quả cuối';
    return { prompt, description: desc };
  }
  log.info('[Prompt khung hình] AI RAW RESPONSE:\n' + (aiResponse || '(empty)'));
  const parsed = parseFramePromptJSON(log, aiResponse);
  if (parsed) {
    const cleanedPrompt = sanitizeFramePrompt(parsed.prompt, allowedCharNames, allDramaNames, {
      log,
      source: 'frame_prompt_generation',
      storyboard_id: sb?.id,
      frame_kind: frameKind,
    });
    log.info('[Prompt khung hình] PARSED RESULT prompt:\n' + cleanedPrompt);
    return { ...parsed, prompt: cleanedPrompt };
  }
  const fallback = buildFallbackPrompt(cfg, scene, frameKind);
  log.warn('[Prompt khung hình] Phân tích JSON thất bại, dùng FALLBACK prompt:\n' + fallback);
  return {
    prompt: fallback,
    description: frameKind === 'last' ? 'Khung hình kết thúc cảnh quay, thể hiện trạng thái và kết quả cuối' : frameKind === 'key' ? 'Khoảnh khắc cao trào, thể hiện hành động chính' : 'Khung hình tĩnh mở đầu cảnh quay, thể hiện trạng thái ban đầu',
  };
}

async function processFramePromptGeneration(db, log, taskId, storyboardId, frameType, panelCount, model) {
  let cfg = loadConfig();
  taskService.updateTaskStatus(db, taskId, 'processing', 0, 'Đang tạo prompt khung hình...');

  const sb = loadStoryboard(db, storyboardId);
  if (!sb) {
    taskService.updateTaskError(db, taskId, 'Thông tin phân cảnh không tồn tại');
    log.error('Frame prompt: storyboard not found', { storyboard_id: storyboardId });
    return;
  }

  // Đọc style và aspect_ratio của dự án theo chuỗi storyboard → episode → drama
  try {
    const epRow = db.prepare(
      'SELECT drama_id FROM episodes WHERE id = (SELECT episode_id FROM storyboards WHERE id = ? AND deleted_at IS NULL) AND deleted_at IS NULL'
    ).get(Number(storyboardId));
    if (epRow && epRow.drama_id) {
      const dramaRow = db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(epRow.drama_id);
      if (dramaRow) {
        const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
        let next = { ...cfg, style: { ...(cfg?.style || {}) } };
        if (dramaRow.metadata) {
          const meta = typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
          if (meta && meta.aspect_ratio) {
            next.style.default_image_ratio = meta.aspect_ratio;
            next.style.default_video_ratio = meta.aspect_ratio;
          }
        }
        cfg = mergeCfgStyleWithDrama(next, dramaRow);
      }
    }
  } catch (_) {}

  const scene = loadScene(db, sb.scene_id);
  const characterNames = loadStoryboardCharacterNames(db, storyboardId);
  const allDramaNames = loadDramaCharacterNamesForStoryboard(db, storyboardId);
  const sanitizeOpts = { allDramaNames };

  // Log gỡ lỗi: xác nhận điểm neo nhận dạng nhân vật đã nạp (để dò lỗi model tự bịa như "tóc đen buộc đuôi ngựa")
  log.info('[Prompt khung hình] Kết quả nạp điểm neo nhận dạng nhân vật', {
    storyboard_id: storyboardId,
    character_count: characterNames.length,
    characters_preview: characterNames.length ? characterNames.map(c => c.substring(0, 120) + (c.length > 120 ? '...' : '')).join(' | ') : '(không có nhân vật liên kết hoặc nạp thất bại)'
  });

  const storyboardIdStr = String(storyboardId);
  let combinedPrompt = '';
  let description = '';
  let layout = '';

  try {
    if (frameType === 'first' || frameType === 'key' || frameType === 'last') {
      const frameKind = frameType;
      const single = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, frameKind, sanitizeOpts);
      saveFramePrompt(db, log, storyboardId, frameType, single.prompt, single.description, '');
      combinedPrompt = single.prompt;
      description = single.description;
    } else if (frameType === 'panel') {
      const count = panelCount || 3;
      layout = `horizontal_${count}`;
      const prompts = [];
      if (count === 3) {
        const first = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'first', sanitizeOpts);
        const key = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
        const last = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'last', sanitizeOpts);
        prompts.push(first.prompt, key.prompt, last.prompt);
        description = 'Prompt ghép bảng phân cảnh';
      } else if (count === 4) {
        const first = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'first', sanitizeOpts);
        const key1 = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
        const key2 = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
        const last = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'last', sanitizeOpts);
        prompts.push(first.prompt, key1.prompt, key2.prompt, last.prompt);
        description = 'Prompt ghép bảng phân cảnh';
      } else {
        prompts.push((await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'first', sanitizeOpts)).prompt);
        for (let i = 0; i < count - 2; i++) {
          prompts.push((await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts)).prompt);
        }
        prompts.push((await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'last', sanitizeOpts)).prompt);
        description = 'Prompt ghép bảng phân cảnh';
      }
      combinedPrompt = prompts.join('\n---\n');
      saveFramePrompt(db, log, storyboardId, frameType, combinedPrompt, description, layout);
    } else if (frameType === 'action') {
      layout = 'horizontal_5';
      const first = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'first', sanitizeOpts);
      const key1 = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
      const key2 = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
      const key3 = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'key', sanitizeOpts);
      const last = await generateSingleFrame(db, log, cfg, sb, scene, characterNames, model, 'last', sanitizeOpts);
      combinedPrompt = [first.prompt, key1.prompt, key2.prompt, key3.prompt, last.prompt].join('\n---\n');
      description = 'Prompt ghép chuỗi hành động';
      saveFramePrompt(db, log, storyboardId, frameType, combinedPrompt, description, layout);
    } else {
      taskService.updateTaskError(db, taskId, 'Loại khung hình không được hỗ trợ');
      log.error('Frame prompt: unsupported frame_type', { frame_type: frameType });
      return;
    }

    taskService.updateTaskResult(db, taskId, {
      storyboard_id: storyboardIdStr,
      frame_type: frameType,
      response: { frame_type: frameType, single_frame: combinedPrompt ? { prompt: combinedPrompt, description } : undefined, layout: layout || undefined },
    });
    log.info('Frame prompt generation completed', { task_id: taskId, storyboard_id: storyboardId, frame_type: frameType });
  } catch (err) {
    log.error('Frame prompt generation error', { task_id: taskId, error: err.message });
    taskService.updateTaskError(db, taskId, err.message || 'Tạo thất bại');
  }
}

function generateFramePrompt(db, log, storyboardId, frameType, panelCount, model) {
  const sid = Number(storyboardId);
  const sb = db.prepare('SELECT id FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sid);
  if (!sb) {
    throw new Error('Phân cảnh không tồn tại');
  }
  const validTypes = FRAME_TYPES.includes(frameType);
  if (!validTypes) {
    throw new Error('frame_type không được hỗ trợ, các giá trị hợp lệ: first, key, last, panel, action');
  }
  const task = taskService.createTask(db, log, 'frame_prompt_generation', String(storyboardId));
  setImmediate(() => {
    processFramePromptGeneration(db, log, task.id, storyboardId, frameType, panelCount || 0, model);
  });
  log.info('Frame prompt task created', { task_id: task.id, storyboard_id: storyboardId, frame_type: frameType });
  return task.id;
}

module.exports = {
  generateFramePrompt,
  saveFramePrompt,
  loadStoryboard,
  loadStoryboardCharacterNames,
  loadDramaCharacterNamesForStoryboard,
  loadScene,
  buildCharacterAnchorText,
  getFramePrompts: (db, storyboardId) => storyboardService.getFramePrompts(db, storyboardId),
  generateSingleFrameExported: generateSingleFrame,
  expandAngleDescription,
  regenerateLayoutDescription,
};

/**
 * Tạo lại/tối ưu layout_description (cam kết bố cục không gian) của một phân cảnh bằng một nút bấm.
 * Tự tham chiếu phân cảnh trước và sau để giữ liền mạch.
 * @returns {string} văn bản layout_description mới
 */
async function regenerateLayoutDescription(db, log, storyboardId) {
  const sid = Number(storyboardId);
  const sb = db.prepare('SELECT * FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sid);
  if (!sb) throw new Error('Phân cảnh không tồn tại');

  // Lấy phân cảnh trước và sau (để giữ liền mạch)
  let prevSb = null, nextSb = null;
  if (sb.episode_id != null && sb.storyboard_number != null) {
    prevSb = db.prepare(`
      SELECT storyboard_number, action, result, layout_description
      FROM storyboards
      WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL
      ORDER BY storyboard_number DESC LIMIT 1
    `).get(sb.episode_id, sb.storyboard_number);

    nextSb = db.prepare(`
      SELECT storyboard_number, action, result, layout_description
      FROM storyboards
      WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL
      ORDER BY storyboard_number ASC LIMIT 1
    `).get(sb.episode_id, sb.storyboard_number);
  }

  // Thông tin nhân vật (để mô tả vị trí đứng)
  const characterNames = loadStoryboardCharacterNames(db, sid);

  const cfg = require('../config').loadConfig();
  const systemPrompt = promptI18n.getRegenerateLayoutDescriptionPrompt(cfg);

  const userLines = [
    `CURRENT_SHOT #${sb.storyboard_number || sid}`,
    sb.action ? `ACTION: ${sb.action}` : null,
    sb.result ? `RESULT: ${sb.result}` : null,
    sb.dialogue ? `DIALOGUE: ${sb.dialogue}` : null,
    sb.shot_type ? `SHOT_TYPE: ${angleService.shotTypeLabel(sb.shot_type)}` : null,
    characterNames.length ? `CHARACTERS: ${characterNames.join('; ')}` : null,
    prevSb ? `PREV_SHOT #${prevSb.storyboard_number} LAYOUT: ${prevSb.layout_description || '(none)'}` : 'PREV_SHOT: (first shot)',
    nextSb ? `NEXT_SHOT #${nextSb.storyboard_number} LAYOUT: ${nextSb.layout_description || '(none)'}` : 'NEXT_SHOT: (last shot)',
    'Hãy làm đúng yêu cầu của system prompt, viết bằng tiếng Việt và chỉ xuất văn bản layout_description đã tối ưu.',
  ].filter(Boolean);

  const userPrompt = userLines.join('\n');

  log.info('[Tạo lại bố cục] Bắt đầu', { storyboard_id: sid, has_prev: !!prevSb, has_next: !!nextSb });

  const raw = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
    max_tokens: 300,
    temperature: 0.35,
  });

  let newLayout = (raw || '').trim()
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/\s*```$/, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim();

  // Làm sạch tối thiểu: bỏ tiền tố rõ ràng
  newLayout = newLayout.normalize('NFC').replace(/^(layout_description|Mô tả bố cục|Bố cục không gian|Bố cục khung hình)\s*[:\uff1a]\s*/iu, '').trim();

  if (!newLayout || newLayout.length < 8) {
    throw new Error('Mô tả bố cục do AI trả về quá ngắn hoặc không hợp lệ');
  }

  // Ghi lại vào cơ sở dữ liệu
  const now = new Date().toISOString();
  db.prepare('UPDATE storyboards SET layout_description = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(newLayout, now, sid);

  log.info('[Tạo lại bố cục] Hoàn tất', { storyboard_id: sid, new_layout_preview: newLayout.slice(0, 80) });

  return newLayout;
}
