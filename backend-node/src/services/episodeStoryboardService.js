// Đồng bộ với Go StoryboardService.GenerateStoryboard + processStoryboardGeneration
const taskService = require('./taskService');
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');
const { syncStoryboardCharacters } = require('./imageService');
const { indexOfCharacterName } = require('../utils/characterNameMatch');
const safeJson = require('../utils/safeJson');
const { safeParseAIJSON, extractJsonCandidate, repairTruncatedJsonArray, extractFirstArray } = safeJson;
const loadConfig = require('../config').loadConfig;
const angleService = require('./angleService');
const { fillNarrationAfterGeneration } = require('./narrationService');
const { applyFilmStyleLine } = require('./universalOmniMultiBeatFormat');
const { filmStyleForLine } = require('../utils/dramaStyleMerge');

/**
 * Lớp bọc generateText riêng cho phân cảnh:
 * 1. Mặc định gửi max_tokens:16384 để model xuất dài hơn, giảm số lần viết tiếp do bị cắt.
 * 2. Nếu API báo lỗi tham số vì max_tokens vượt trần, aiClient sẽ tự hạ cấp và thử lại
 *    (có giá trị trần thì thử lại theo trần, không thì bỏ max_tokens), lớp bọc này không phải tự xử lý.
 * 3. Mọi lần thử đều được ghi log.
 */
const DEFAULT_STORYBOARD_MAX_TOKENS = 16384;

/** Chuẩn hoá số cảnh quay (AI có thể trả chuỗi "1", phải khớp khoá khử trùng trong Set) */
function normalizeStoryboardShotNumber(rawOrSb) {
  const raw =
    rawOrSb != null && typeof rawOrSb === 'object'
      ? rawOrSb.shot_number ?? rawOrSb.storyboard_number
      : rawOrSb;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Cùng tập có nhiều dòng trùng storyboard_number thì giữ dòng id lớn nhất (thường là mới nhất) */
function dedupeStoryboardRowsByNumber(rows) {
  const byNum = new Map();
  const extras = [];
  for (const r of rows || []) {
    const num = normalizeStoryboardShotNumber(r.storyboard_number ?? r);
    if (num > 0) {
      const prev = byNum.get(num);
      if (!prev || Number(r.id) > Number(prev.id)) byNum.set(num, r);
    } else {
      extras.push(r);
    }
  }
  return [...byNum.values(), ...extras].sort(
    (a, b) =>
      normalizeStoryboardShotNumber(a.storyboard_number) - normalizeStoryboardShotNumber(b.storyboard_number) ||
      Number(a.id) - Number(b.id)
  );
}

async function generateTextForStoryboard(db, log, userPrompt, systemPrompt, options = {}) {
  const { model, streamCallback, temperature = 0.7 } = options;

  // Việc hạ cấp và thử lại khi max_tokens vượt trần nhà cung cấp do aiClient.generateText xử lý
  log.info('Storyboard generateText', { model: model || '(default)', max_tokens: DEFAULT_STORYBOARD_MAX_TOKENS });
  return aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
    scene_key: 'storyboard_extraction',
    model: model || undefined,
    temperature,
    max_tokens: DEFAULT_STORYBOARD_MAX_TOKENS,
    streamCallback,
  });
}

function rowToScene(r) {
  if (!r) return null;
  return {
    id: r.id,
    drama_id: r.drama_id,
    location: r.location,
    time: r.time,
    prompt: r.prompt,
    storyboard_count: r.storyboard_count ?? 1,
    image_url: r.image_url,
    local_path: r.local_path,
    status: r.status || 'pending',
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

/** Chuẩn hoá thành số giây: giao diện bên trái dùng {{ shot.duration }}s, bên phải dùng Math.round(duration); tránh "5s" thành 5ss hoặc giá trị không phải số thành NaN */
function normalizeDuration(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  const s = String(v).trim().replace(/s$/i, '');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

const _SB_PROMPT_LOG_CHUNK = 14000;

/**
 * Gỡ lỗi: in đầy đủ prompt system / user của phân cảnh (có thể rất dài, ghi log theo khối).
 * Đặt biến môi trường trước khi chạy backend: DEBUG_STORYBOARD_PROMPTS=1
 */
function logDebugStoryboardPrompts(log, tag, userPrompt, systemPrompt) {
  const on = String(process.env.DEBUG_STORYBOARD_PROMPTS || '').trim();
  if (on !== '1' && on.toLowerCase() !== 'true') return;
  const sp = systemPrompt != null ? String(systemPrompt) : '';
  const up = userPrompt != null ? String(userPrompt) : '';
  log.info(`[StoryboardPrompt:${tag}] system_prompt_bytes=${sp.length} user_prompt_bytes=${up.length}`);
  for (let i = 0; i < sp.length; i += _SB_PROMPT_LOG_CHUNK) {
    log.info(`[StoryboardPrompt:${tag}] system_part_${Math.floor(i / _SB_PROMPT_LOG_CHUNK) + 1}\n${sp.slice(i, i + _SB_PROMPT_LOG_CHUNK)}`);
  }
  for (let i = 0; i < up.length; i += _SB_PROMPT_LOG_CHUNK) {
    log.info(`[StoryboardPrompt:${tag}] user_part_${Math.floor(i / _SB_PROMPT_LOG_CHUNK) + 1}\n${up.slice(i, i + _SB_PROMPT_LOG_CHUNK)}`);
  }
}

/** Đổi enum lighting_style thành gợi ý bố trí ánh sáng tiếng Việt (dùng làm dự phòng) */
function lightingStyleHintZh(code) {
  const m = {
    natural: 'ánh sáng cửa sổ tự nhiên hoặc ánh sáng khuếch tán của môi trường',
    front: 'ánh sáng mềm chính diện, khuôn mặt được chiếu đều',
    side: 'ánh sáng bên khoảng 45° khắc hoạ đường nét',
    backlit: 'ngược sáng tạo viền, mép tóc rực sáng',
    top: 'ánh sáng đỉnh đầu làm tối hốc mắt',
    under: 'ánh sáng từ dưới lên tạo không khí khác thường',
    soft: 'ánh sáng mềm, tương phản thấp, chuyển sắc êm',
    dramatic: 'tương phản cao đầy kịch tính, rõ đèn chính đèn phụ',
    golden_hour: 'nắng xiên ấm của giờ vàng',
    blue_hour: 'ánh sáng môi trường lạnh của giờ xanh',
    night: 'cảnh đêm với các điểm sáng nhân tạo',
    neon: 'đèn neon pha trộn nhiệt độ màu',
  };
  return m[String(code || '').trim()] || 'đèn chính rõ hướng, ánh sáng bên hoặc ánh sáng cửa sổ';
}

/** Từ có ranh giới chữ (dùng cho tiếng Việt, vì \b không hiểu chữ có dấu) */
function hasViWord(text, words) {
  return new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu').test(String(text || '').normalize('NFC'));
}

/** Ghép "chuỗi chuyển máy" theo thời lượng và trường movement sẵn có (ít nhất hai bước, nhấn mạnh máy quay đang chuyển động) */
function buildCameraMotionChain(movement, shotType, durationSec) {
  const dur = Math.max(1, Number(durationSec) || 5);
  const mv = String(movement || '').trim();
  const st = String(shotType || '').trim();
  const parts = [];
  if (dur >= 12) {
    parts.push('giữ máy cố định khoảng 1 giây để dựng không gian');
    if (hasViWord(mv, 'bám|theo sau|tracking')) parts.push('bám theo chủ thể từ phía sau chếch bên');
    else if (hasViWord(mv, 'lia')) parts.push(`${mv || 'lia nhẹ'} để mở rộng thông tin khung hình`);
    else parts.push('đẩy ray chậm áp sát trọng tâm hành động');
    parts.push('trượt ngang từ sau vật che tiền cảnh hoặc khung cửa để mở rộng tầm nhìn, lộ chiều sâu và chi tiết môi trường');
  } else if (dur >= 8) {
    parts.push('máy cố định');
    parts.push(mv && !/^(cố định|máy cố định|static)/i.test(mv.normalize('NFC')) ? mv : 'đẩy ray chậm từ xa đến gần');
    parts.push('trượt ngang hoặc lia nhẹ để thấy rõ chiều sâu hậu cảnh và chi tiết môi trường');
  } else if (dur >= 5) {
    parts.push('mở đầu bằng máy cố định');
    parts.push(mv || 'đẩy ray chậm hoặc bám theo ngắn để làm rõ đường di chuyển');
  } else {
    parts.push(mv || 'bám theo ngắn hoặc đẩy nhẹ');
  }
  if ((hasViWord(st, 'xa|toàn cảnh')) && !parts.some((p) => hasViWord(p, 'đẩy|dịch|trượt|bám|lia'))) {
    parts.push('đẩy ray chậm về trung tâm sự việc');
  }
  const chain = [...new Set(parts)].filter(Boolean).join(', ');
  return chain || 'máy cố định, đẩy ray chậm';
}

/** Phân cảnh toàn năng: dòng dự phòng mật độ cao (trục thời gian video + chuỗi chuyển máy) khi model không trả universal_segment_text */
function buildFallbackUniversalSeedanceLine(sb, d, styleHint) {
  const act = (d.action || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  const res = (d.result || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const emo = (d.emotion || sb.emotion || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const atm = (sb.atmosphere || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const shotBits = [angleService.shotTypeLabel(d.shotType), d.angle].filter(Boolean).join(', ').trim();
  const loc = [sb.location, sb.time].filter(Boolean).join(', ').trim() || 'không gian kể chuyện';
  const dur = Math.max(1, Number(d.durationSec) || normalizeDuration(sb.duration) || 5);
  const lightZh = lightingStyleHintZh(d.lightingStyle);
  const dof = d.depthOfField === 'extreme_shallow' ? 'độ sâu trường ảnh rất nông, tiền cảnh mờ rõ' : d.depthOfField === 'shallow' ? 'độ sâu trường ảnh nông, hậu cảnh mềm' : d.depthOfField === 'deep' ? 'lấy nét sâu, tiền cảnh và hậu cảnh đều rõ' : d.depthOfField === 'medium' ? 'độ sâu trường ảnh vừa phải' : 'độ sâu trường ảnh cảm nhận được theo cỡ cảnh';
  const shotNum = Math.max(1, Number(d.shotNumber) || 1);
  const link = shotNum <= 1 ? 'mở màn, đặt nền cảm xúc' : 'tiếp nối đà chuyển động và hướng nhìn của cảnh trước';
  const motionCore =
    act ||
    'hoàn thành một giai đoạn hành động cảm nhận được trong thời lượng cảnh, có di chuyển vị trí hoặc dịch trọng tâm cơ thể, tránh tạo dáng đứng yên';
  const emoParen = emo ? ` (${emo})` : ' (tập trung, nhập tâm)';
  const fg = atm ? `lớp mờ liên quan đến chủ thể từ ${atm.slice(0, 42)}` : 'chi tiết cận hoặc đồ vật trên bàn liên quan đến hành động';
  const mg = act ? 'vùng trọng tâm hành động và biểu cảm của chủ thể' : 'chủ thể chiếm trung tâm kể chuyện của khung hình';
  const bg = loc ? `phần mở rộng môi trường và lớp không khí của ${loc}` : 'chiều sâu môi trường và bầu không khí không gian';
  const lightBlock = `[${lightZh}; kết hợp ${loc}, nên cụ thể hoá nhiệt độ màu, chọn một mức trong 4500K-5600K; tỉ lệ sáng tối khoảng 2:1 đến 3:1; ${dof}]`;
  const camChain = buildCameraMotionChain(d.movement, d.shotType, dur);
  const narrDyn = `trong khoảng ${dur} giây — tại ${loc}, @nhân_vật1 ${act ? `lần lượt: ${act}` : 'tiếp tục đẩy hành động trong cảnh'}, ${res ? `giai đoạn khép lại bằng: ${res}` : 'hành động và hướng nhìn tiến triển theo thời gian'}; máy quay dùng "${camChain}" phối hợp đường di chuyển của nhân vật để thấy chiều sâu không gian và thời gian trôi`;
  const lensBlock = `chuỗi chuyển máy: ${camChain}; cỡ cảnh và góc máy: ${shotBits || 'Trung cảnh, ngang tầm mắt'}, chọn quy tắc một phần ba hoặc đường chéo (đà kết: [${res || 'hướng nhìn hoặc đường thân người chỉ sang nhịp kế tiếp, đà chuyển động lắng dần để nối cảnh sau'}])`;
  const sfx = `lớp môi trường-[nền âm thanh môi trường khớp với ${loc} và chi tiết từ xa] lớp hành động-[tiếng tiếp xúc vật lý đồng bộ với hành động] lớp cảm xúc-[không giai điệu, chỉ dùng tiếng vang không gian và âm chất liệu nhỏ để tô đậm sức căng cảm xúc]`;
  const styleTail = (styleHint && String(styleHint).trim()) || 'ánh sáng và màu sắc kể chuyện đậm chất điện ảnh';
  const dia = (d.dialogue || '').trim().replace(/"/g, "'");
  let line = `Chủ thể: @nhân_vật1${emoParen}[hướng mặt: theo trục, quay về đối tượng trong cảnh hoặc chọn trái/phải khung hình và giữ nhất quán] đang ${motionCore} (nối với cảnh trước: ${link}) Chuyển động: ${narrDyn} Môi trường: tiền cảnh-[${fg}] trung cảnh-[${mg}] hậu cảnh-[${bg}] Thẩm mỹ: ${lightBlock} Chuyển máy: ${lensBlock}`;
  if (dia) line += ` Thoại: giây thứ 1 @nhân_vật1: "${dia.slice(0, 120)}"`;
  line += ` Âm thanh: ${sfx} ${styleTail} [cấm nhạc nền][cấm phụ đề]`;
  return line.replace(/\r?\n/g, ' ');
}

function getStoryboardsForEpisode(db, episodeId) {
  const { sanitizeImageUrl } = require('./dramaService');
  const rows = dedupeStoryboardRowsByNumber(
    db.prepare(
      'SELECT * FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number ASC, id ASC'
    ).all(episodeId)
  );
  return rows.map((r) => {
    let background = null;
    if (r.scene_id != null) {
      const sceneRow = db.prepare('SELECT * FROM scenes WHERE id = ? AND deleted_at IS NULL').get(r.scene_id);
      if (sceneRow) background = rowToScene(sceneRow);
    }
    return {
      id: r.id,
      episode_id: r.episode_id,
      scene_id: r.scene_id,
      storyboard_number: r.storyboard_number,
      title: r.title,
      description: r.description,
      location: r.location,
      time: r.time,
      duration: normalizeDuration(r.duration),
      dialogue: r.dialogue,
      narration: r.narration ?? null,
      action: r.action,
      result: r.result,
      atmosphere: r.atmosphere,
      image_prompt: r.image_prompt,
      video_prompt: r.video_prompt,
      shot_type: r.shot_type,
      angle: r.angle,
      angle_h: r.angle_h ?? null,
      angle_v: r.angle_v ?? null,
      angle_s: r.angle_s ?? null,
      movement: r.movement,
      segment_index: r.segment_index ?? 0,
      segment_title: r.segment_title ?? null,
      creation_mode: r.creation_mode === 'universal' ? 'universal' : 'classic',
      universal_segment_text: r.universal_segment_text ?? null,
      characters: (() => {
        if (!r.characters) return [];
        if (typeof r.characters !== 'string') return Array.isArray(r.characters) ? r.characters : [];
        try { return JSON.parse(r.characters); } catch (_) { return []; }
      })(),
      polished_prompt: r.polished_prompt ?? null,
      continuity_snapshot: r.continuity_snapshot ?? null,
      lighting_style: r.lighting_style ?? null,
      depth_of_field: r.depth_of_field ?? null,
      first_frame_image_id: r.first_frame_image_id ?? null,
      image_url: sanitizeImageUrl(r.image_url),
      local_path: r.local_path ?? null,
      last_frame_image_id: r.last_frame_image_id ?? null,
      last_frame_image_url: sanitizeImageUrl(r.last_frame_image_url),
      last_frame_local_path: r.last_frame_local_path ?? null,
      main_panel_idx: r.main_panel_idx != null ? Number(r.main_panel_idx) : null,
      error_msg: r.error_msg ?? null,
      composed_image: r.composed_image,
      video_url: r.video_url,
      audio_local_path: r.audio_local_path ?? null,
      narration_audio_local_path: r.narration_audio_local_path ?? null,
      status: r.status || 'pending',
      created_at: r.created_at,
      updated_at: r.updated_at,
      background,
    };
  });
}

function extractInitialPose(action) {
  if (!action || typeof action !== 'string') return '';
  const processWordsVi = [
    'sau đó', 'tiếp theo', 'tiếp đó', 'ngay sau đó', 'rồi',
    'xuống dưới', 'lên trên', 'về phía trước', 'về phía sau', 'sang trái', 'sang phải',
    'bắt đầu', 'tiếp tục', 'dần dần', 'từ từ', 'nhanh chóng', 'đột nhiên', 'bất ngờ', 'bỗng',
  ];
  let result = action.normalize('NFC');
  for (const word of processWordsVi) {
    const m = new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu').exec(result);
    if (m && m.index > 0) {
      result = result.slice(0, m.index);
      break;
    }
  }
  return result.trim().replace(/[\uff0c\u3002,.]\s*$/, '').trim();
}

function generateImagePrompt(sb, style) {
  const parts = [];
  // Địa điểm và thời gian của bối cảnh
  if (sb.location) {
    let locationDesc = sb.location;
    if (sb.time) locationDesc += ', ' + sb.time;
    parts.push(locationDesc);
  }
  // Góc máy: ưu tiên bộ ba có cấu trúc (nhãn tiếng Việt), thiếu thì dùng văn bản cũ
  if (sb.angle_h && sb.angle_v && sb.angle_s) {
    parts.push(angleService.toChineseLabel(sb.angle_h, sb.angle_v, sb.angle_s));
  } else if (sb.angle || sb.shot_type) {
    const { h, v, s } = angleService.parseFromLegacyText(sb.angle || '', sb.shot_type || '');
    parts.push(angleService.toChineseLabel(h, v, s));
  }
  // Hành động trong khung (lấy trạng thái bắt đầu)
  if (sb.action) {
    const initialPose = extractInitialPose(sb.action);
    if (initialPose) parts.push(initialPose);
  }
  // Cảm xúc
  if (sb.emotion) parts.push(sb.emotion);
  // Phong cách (token prompt tiếng Anh, giữ tiếng Anh cho tương thích AI ảnh)
  const styleText = style && String(style).trim();
  if (styleText) parts.push(styleText);
  parts.push('khung đầu tĩnh');
  return parts.join(', ');
}

function generateVideoPrompt(sb, style, videoRatio) {
  const parts = [];
  // Bối cảnh và tiêu đề
  if (sb.scene_description) {
    parts.push('Bối cảnh: ' + sb.scene_description);
  } else if (sb.location) {
    const scene = sb.time ? sb.location + ', ' + sb.time : sb.location;
    parts.push('Bối cảnh: ' + scene);
  }
  if (sb.title) parts.push('Tiêu đề cảnh quay: ' + sb.title);
  // Tạo hình nhân vật (#38): thiếu thì model video không biết ngoại hình, mỗi lần tạo một kiểu
  if (sb.character_appearances) {
    parts.push('Tạo hình nhân vật: ' + String(sb.character_appearances).replace(/\r?\n/g, '; '));
  }
  // Hành động và thoại (cốt lõi kể chuyện)
  if (sb.action) parts.push('Hành động: ' + sb.action);
  if (sb.dialogue) parts.push('Đối thoại: ' + sb.dialogue);
  if (sb.narration) parts.push('Lời dẫn: ' + sb.narration);
  if (sb.result) parts.push('Kết quả: ' + sb.result);
  // Cảnh quay và chuyển máy
  const shotType = sb.shot_type || sb.camera_shot_type;
  if (shotType) parts.push('Cỡ cảnh: ' + angleService.shotTypeLabel(shotType));
  // Góc máy có cấu trúc: nhãn tiếng Việt + mô tả tiếng Anh (hợp nhiều model video)
  if (sb.angle_h && sb.angle_v && sb.angle_s) {
    const chLabel = angleService.toChineseLabel(sb.angle_h, sb.angle_v, sb.angle_s);
    const angleFragment = angleService.toPromptFragment(sb.angle_h, sb.angle_v, sb.angle_s);
    parts.push(`Góc máy: ${chLabel} (${angleFragment})`);
  } else {
    const angle = sb.angle ?? sb.camera_angle;
    if (angle) parts.push('Góc máy: ' + angle);
  }
  const movement = sb.movement ?? sb.camera_movement;
  if (movement) parts.push('Chuyển động máy: ' + movement);
  // Không khí và cảm xúc
  if (sb.atmosphere) parts.push('Không khí: ' + sb.atmosphere);
  if (sb.emotion) parts.push('Cảm xúc: ' + sb.emotion);
  if (sb.emotion_intensity != null && sb.emotion_intensity !== '') {
    parts.push('Cường độ cảm xúc: ' + String(sb.emotion_intensity));
  }
  // Âm thanh
  if (sb.bgm_prompt) parts.push('Nhạc nền: ' + sb.bgm_prompt);
  if (sb.sound_effect) parts.push('Hiệu ứng âm thanh: ' + sb.sound_effect);
  // Thời lượng
  const durationSec = normalizeDuration(sb.duration) || 5;
  parts.push('Thời lượng: ' + durationSec + ' giây');
  // Phong cách (giữ token tiếng Anh cho AI video) và tỉ lệ khung hình
  if (style) parts.push('Phong cách: ' + style);
  if (videoRatio) parts.push('=VideoRatio: ' + videoRatio);
  return parts.length ? parts.join('. ') : 'Cảnh video';
}

/**
 * Lấy văn bản tạo hình nhân vật từ trường characters của phân cảnh AI (#38).
 * @param {Array} sbCharacters danh sách nhân vật AI trả về, phần tử là {id,name} / id / name
 * @param {Object<string,string>} [appearanceMap] ánh xạ id hoặc `name:tên` → tạo hình "tên"
 * @returns {string} mỗi dòng là tạo hình một nhân vật; không có thông tin dùng được thì trả chuỗi rỗng
 */
function buildCharacterAppearancesFromAiCharacters(sbCharacters, appearanceMap) {
  if (!appearanceMap || !Array.isArray(sbCharacters) || sbCharacters.length === 0) return '';
  const lines = [];
  const seen = new Set();
  for (const item of sbCharacters) {
    let line = null;
    if (item != null && typeof item === 'object') {
      line = (item.id != null ? appearanceMap[String(item.id)] : null)
        || (item.name ? appearanceMap['name:' + String(item.name).trim()] : null);
    } else if (item != null) {
      const key = String(item).trim();
      line = appearanceMap[key] || appearanceMap['name:' + key];
    }
    if (line && !seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  }
  return lines.join('\n');
}

/**
 * Ánh xạ tạo hình nhân vật của phim (#38): id / `name:tên` → tạo hình "tên".
 * Phân cảnh AI chỉ mang id và tên nhân vật nên phải bổ sung ngoại hình vào prompt video trước khi lưu,
 * nếu không model video không biết hình tượng nhân vật và mỗi lần tạo một kiểu.
 */
function buildDramaCharacterAppearanceMap(characters) {
  const map = {};
  for (const c of characters || []) {
    const appearance = String(c.appearance || '').trim();
    if (!appearance) continue;
    const line = c.name ?`"${c.name}" ${appearance}` : appearance;
    map[String(c.id)] = line;
    if (c.name) map['name:' + String(c.name).trim()] = line;
  }
  return map;
}

/**
 * Tính các trường lưu DB từ một đối tượng phân cảnh AI xuất ra (dùng chung cho INSERT/UPDATE).
 * Ghi trực tiếp sb.location / sb.time (tách từ scene_description).
 */
function deriveStoryboardFieldsFromAi(sb, style, videoRatio, opts = {}) {
  const universalOmni = !!opts.universalOmni;
  const angleValFn = (x) => x.angle ?? x.camera_angle ?? null;
  const shotNumber = normalizeStoryboardShotNumber(sb);
  const title = sb.title ?? '';
  const shotType = angleService.normalizeShotType(sb.shot_type);
  const movement = sb.movement ?? sb.camera_movement ?? '';
  const angle = angleValFn(sb);
  const action = sb.action ?? '';
  const dialogue = sb.dialogue ?? '';
  const narration = sb.narration ?? '';
  const result = sb.result ?? '';
  const emotion = sb.emotion ?? '';
  const segmentIndex = sb.segment_index != null ? Number(sb.segment_index) : 0;
  const segmentTitle = sb.segment_title ?? null;
  const lightingStyle = sb.lighting_style ?? null;
  const depthOfField = sb.depth_of_field ?? null;
  let durationSec = normalizeDuration(sb.duration) || 5;
  const targetClip = opts.targetClipDuration != null ? Number(opts.targetClipDuration) : 0;
  if (Number.isFinite(targetClip) && targetClip > 0) {
    durationSec = Math.max(durationSec, Math.round(targetClip));
  }
  durationSec = Math.min(120, Math.max(1, Math.round(durationSec)));
  sb.duration = durationSec;
  if (!sb.location && sb.scene_description) {
    const sceneDesc = String(sb.scene_description).trim();
    const sepIdx = sceneDesc.search(/[\uff0c,\u3001]/);
    if (sepIdx > 0) {
      sb.location = sceneDesc.slice(0, sepIdx).trim();
      if (!sb.time) sb.time = sceneDesc.slice(sepIdx + 1).trim();
    } else {
      sb.location = sceneDesc;
    }
  }
  const { h: angleH, v: angleV, s: angleS } = (angle || shotType)
    ? angleService.parseFromLegacyText(angle || '', shotType || '')
    : { h: null, v: null, s: null };
  const description = `[Loại cảnh quay]${angleService.shotTypeLabel(shotType)}\n[Chuyển động máy]${movement}\n[Hành động]${action}\n[Đối thoại]${dialogue}\n[Lời dẫn]${narration}\n[Kết quả]${result}\n[Cảm xúc]${emotion}`;
  const sbWithAngles = { ...sb, angle_h: angleH, angle_v: angleV, angle_s: angleS };
  const imagePrompt = generateImagePrompt(sbWithAngles, style);
  // Chèn tạo hình nhân vật (#38): prompt video phải kèm ngoại hình, nếu không model video tạo ngẫu nhiên
  const characterAppearances = buildCharacterAppearancesFromAiCharacters(sb.characters, opts.characterAppearances);
  const videoPrompt = generateVideoPrompt(
    characterAppearances ? { ...sbWithAngles, character_appearances: characterAppearances } : sbWithAngles,
    style,
    videoRatio
  );
  const sceneId = sb.scene_id != null ? Number(sb.scene_id) : null;
  const charactersJson = Array.isArray(sb.characters) ? JSON.stringify(sb.characters) : (sb.characters ? JSON.stringify([].concat(sb.characters)) : '[]');
  const propIds = Array.isArray(sb.props) ? sb.props.map(Number).filter(Number.isFinite) : [];
  let universalSegmentText = '';
  if (sb.universal_segment_text != null && String(sb.universal_segment_text).trim()) {
    universalSegmentText = applyFilmStyleLine(String(sb.universal_segment_text).trim(), opts.filmStyle).replace(/\r?\n/g, ' ');
  }
  if (universalOmni && !universalSegmentText) {
    universalSegmentText = buildFallbackUniversalSeedanceLine(
      sb,
      {
        shotNumber,
        durationSec,
        shotType,
        movement,
        angle,
        action,
        dialogue,
        result,
        emotion,
        lightingStyle,
        depthOfField,
      },
      style
    );
  }
  const creationMode = universalOmni ? 'universal' : 'classic';
  if (!universalOmni) universalSegmentText = null;
  return {
    shotNumber,
    title,
    shotType,
    movement,
    angle,
    action,
    dialogue,
    narration,
    result,
    emotion,
    segmentIndex,
    segmentTitle,
    lightingStyle,
    depthOfField,
    description,
    imagePrompt,
    videoPrompt,
    sceneId,
    charactersJson,
    angleH,
    angleV,
    angleS,
    propIds,
    creationMode,
    universalSegmentText,
  };
}

/** Ghi đè dòng đã có bằng đối tượng phân cảnh phân tích cuối cùng (sửa lỗi lưu tăng dần khi stream bị thiếu narration...) */
function updateStoryboardRowFromDerived(db, existingId, episodeIdNum, d, sb, now) {
  db.prepare(
    `UPDATE storyboards SET
      scene_id = ?, title = ?, description = ?, location = ?, time = ?, duration = ?,
      dialogue = ?, narration = ?, action = ?, result = ?, atmosphere = ?,
      image_prompt = ?, video_prompt = ?, characters = ?,
      shot_type = ?, angle = ?, angle_h = ?, angle_v = ?, angle_s = ?, movement = ?,
      lighting_style = ?, depth_of_field = ?, segment_index = ?, segment_title = ?,
      creation_mode = ?, universal_segment_text = ?,
      updated_at = ?
     WHERE id = ? AND episode_id = ? AND deleted_at IS NULL`
  ).run(
    d.sceneId,
    d.title || null,
    d.description,
    sb.location ?? null,
    sb.time ?? null,
    sb.duration ?? 5,
    d.dialogue || null,
    d.narration || null,
    d.action || null,
    d.result || null,
    sb.atmosphere ?? null,
    d.imagePrompt,
    d.videoPrompt,
    d.charactersJson,
    d.shotType || null,
    d.angle,
    d.angleH,
    d.angleV,
    d.angleS,
    d.movement || null,
    d.lightingStyle,
    d.depthOfField,
    d.segmentIndex,
    d.segmentTitle,
    d.creationMode || 'classic',
    d.universalSegmentText != null ? d.universalSegmentText : null,
    now,
    existingId,
    episodeIdNum
  );
  try {
    db.prepare('DELETE FROM storyboard_props WHERE storyboard_id = ?').run(existingId);
    if (d.propIds.length > 0) {
      const insProp = db.prepare('INSERT OR IGNORE INTO storyboard_props (storyboard_id, prop_id) VALUES (?, ?)');
      for (const pid of d.propIds) insProp.run(existingId, pid);
    }
  } catch (_) {}
}

/**
 * Chèn một đối tượng phân cảnh vào DB, dùng cho lưu tăng dần khi stream.
 * Trả về id sau khi chèn, lỗi thì trả null (không ném ngoại lệ).
 */
function insertOneStoryboard(db, episodeIdNum, sb, style, videoRatio, now, deriveOpts = {}) {
  const d = deriveStoryboardFieldsFromAi(sb, style, videoRatio, deriveOpts);
  const shotNumber = d.shotNumber;
  try {
    db.prepare(
      `INSERT INTO storyboards (episode_id, scene_id, storyboard_number, title, description, location, time, duration, dialogue, narration, action, result, atmosphere, image_prompt, video_prompt, characters, shot_type, angle, angle_h, angle_v, angle_s, movement, lighting_style, depth_of_field, segment_index, segment_title, creation_mode, universal_segment_text, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(
      episodeIdNum, d.sceneId, shotNumber, d.title || null, d.description,
      sb.location ?? null, sb.time ?? null, sb.duration ?? 5,
      d.dialogue || null, d.narration || null, d.action || null, d.result || null, sb.atmosphere ?? null,
      d.imagePrompt, d.videoPrompt, d.charactersJson,
      d.shotType || null, d.angle, d.angleH, d.angleV, d.angleS,
      d.movement || null, d.lightingStyle, d.depthOfField, d.segmentIndex, d.segmentTitle,
      d.creationMode || 'classic',
      d.universalSegmentText != null ? d.universalSegmentText : null,
      now, now
    );
    const newId = db.prepare('SELECT last_insert_rowid() as id').get().id;
    if (d.propIds.length > 0) {
      try {
        const insProp = db.prepare('INSERT OR IGNORE INTO storyboard_props (storyboard_id, prop_id) VALUES (?, ?)');
        for (const pid of d.propIds) insProp.run(newId, pid);
      } catch (_) {}
    }
    return newId;
  } catch (_) {
    return null;
  }
}

/**
 * Trong lúc stream, thử phân tích văn bản đã tích luỹ và lưu các phân cảnh chưa lưu.
 * savedNums: Set storyboard_number đã lưu, dùng để khử trùng.
 */
function tryIncrementalSave(db, log, episodeIdNum, accumulated, savedNums, style, videoRatio, deriveOpts = {}) {
  try {
    let cleaned = accumulated.trim()
      .replace(/^```json\s*/gm, '').replace(/^```\s*/gm, '').replace(/```\s*$/gm, '').trim();
    // Escape ký tự xuống dòng thô trong chuỗi để JSON.parse không báo "Unterminated string"
    cleaned = safeJson.escapeNewlinesInStrings(cleaned);
    let candidate = extractJsonCandidate(cleaned);
    if (!candidate) return;

    // Nếu AI bọc mảng trong object (ví dụ doubao trả {"storyboards":[...]}) thì lấy mảng bên trong
    const innerArray = safeJson.extractWrappedArrayStr(candidate);
    const arrayCandidate = innerArray || candidate;

    // Chiến lược A: sửa phần bị cắt (lấy các phần tử cấp cao nhất đã đóng trọn)
    let parsed = null;
    const repaired = repairTruncatedJsonArray(arrayCandidate);
    if (repaired) {
      try { parsed = JSON.parse(repaired); } catch (_) {}
      // Chiến lược B: sửa phần bị cắt + jsonrepair
      if (!parsed && safeJson._jsonrepair) {
        try { parsed = JSON.parse(safeJson._jsonrepair(repaired)); } catch (_) {}
      }
    }
    // Chiến lược C: chạy jsonrepair trên toàn bộ
    if (!parsed && safeJson._jsonrepair) {
      try { parsed = JSON.parse(safeJson._jsonrepair(arrayCandidate)); } catch (_) {}
    }
    if (!parsed) return;
    const items = Array.isArray(parsed) ? parsed : extractFirstArray(parsed);
    if (!items || items.length === 0) return;
    const now = new Date().toISOString();
    let newCount = 0;
    for (const sb of items) {
      const shotNumber = normalizeStoryboardShotNumber(sb);
      if (shotNumber > 0 && savedNums.has(shotNumber)) continue;
      const id = insertOneStoryboard(db, episodeIdNum, sb, style, videoRatio, now, deriveOpts);
      if (id !== null) {
        savedNums.add(shotNumber);
        newCount++;
      }
    }
    if (newCount > 0) {
      log.info('Storyboard incremental save', { episode_id: episodeIdNum, new_count: newCount, total_saved: savedNums.size });
    }
  } catch (_) { /* bỏ qua lỗi phân tích khi stream, chờ lần phân tích đầy đủ cuối */ }
}

/**
 * @param {Set|null} skipShotNumbers - tập storyboard_number đã lưu tăng dần khi stream, bỏ qua để không chèn trùng
 */
function saveStoryboards(db, log, episodeId, storyboards, cfg, styleOverride, skipShotNumbers = null, deriveOpts = {}) {
  const episodeIdNum = Number(episodeId);
  if (storyboards.length === 0) {
    throw new Error('AI tạo phân cảnh thất bại: số phân cảnh trả về bằng 0');
  }
  const style = (styleOverride && String(styleOverride).trim()) || cfg?.style?.default_style || '';
  const videoRatio = cfg?.style?.default_video_ratio || '16:9';
  const now = new Date().toISOString();

  // Chỉ xoá dữ liệu cũ khi không ở chế độ tăng dần (chế độ tăng dần đã xoá trước khi stream)
  if (skipShotNumbers === null) {
    const existing = db.prepare('SELECT id FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL').all(episodeIdNum);
    if (existing.length > 0) {
      db.prepare('UPDATE storyboards SET deleted_at = ? WHERE episode_id = ? AND deleted_at IS NULL').run(now, episodeIdNum);
    }
  }

  const saved = [];
  const processedInSave = new Set();
  for (const sb of storyboards) {
    const shotNumber = normalizeStoryboardShotNumber(sb);
    if (shotNumber > 0 && processedInSave.has(shotNumber)) {
      log.warn('Duplicate storyboard_number in final AI batch, skipping extra row', {
        episode_id: episodeIdNum,
        storyboard_number: shotNumber,
      });
      continue;
    }

    // Phân cảnh đã lưu khi stream: bắt buộc UPDATE lại bằng **JSON đầy đủ cuối cùng** (nếu không cảnh đầu thường thiếu narration... và không bao giờ được sửa)
    if (skipShotNumbers && skipShotNumbers.has(shotNumber)) {
      const existing = db.prepare(
        'SELECT * FROM storyboards WHERE episode_id = ? AND storyboard_number = ? AND deleted_at IS NULL'
      ).get(episodeIdNum, shotNumber);
      if (existing) {
        const d = deriveStoryboardFieldsFromAi(sb, style, videoRatio, deriveOpts);
        updateStoryboardRowFromDerived(db, existing.id, episodeIdNum, d, sb, now);
        log.info('Storyboard merged from final parse after incremental save', {
          episode_id: episodeIdNum,
          storyboard_id: existing.id,
          storyboard_number: shotNumber,
        });
        const refreshed = db.prepare(
          'SELECT * FROM storyboards WHERE id = ? AND deleted_at IS NULL'
        ).get(existing.id);
        let propIds = [];
        try {
          const propLinks = db.prepare('SELECT prop_id FROM storyboard_props WHERE storyboard_id = ?').all(refreshed.id);
          propIds = propLinks.map((p) => p.prop_id);
        } catch (_) {}
        saved.push({
          id: refreshed.id,
          episode_id: episodeIdNum,
          scene_id: refreshed.scene_id,
          storyboard_number: shotNumber,
          title: refreshed.title,
          description: refreshed.description,
          location: refreshed.location,
          time: refreshed.time,
          duration: refreshed.duration,
          dialogue: refreshed.dialogue,
          narration: refreshed.narration ?? null,
          action: refreshed.action,
          result: refreshed.result,
          atmosphere: refreshed.atmosphere,
          image_prompt: refreshed.image_prompt,
          video_prompt: refreshed.video_prompt,
          shot_type: refreshed.shot_type,
          angle: refreshed.angle,
          movement: refreshed.movement,
          segment_index: refreshed.segment_index ?? 0,
          segment_title: refreshed.segment_title ?? null,
          creation_mode: refreshed.creation_mode === 'universal' ? 'universal' : 'classic',
          universal_segment_text: refreshed.universal_segment_text ?? null,
          characters: (() => { try { return JSON.parse(refreshed.characters || '[]'); } catch (_) { return []; } })(),
          prop_ids: propIds,
          status: refreshed.status,
          created_at: refreshed.created_at,
          updated_at: refreshed.updated_at,
        });
        if (shotNumber > 0) processedInSave.add(shotNumber);
        continue;
      }
      // Số cảnh đã ghi nhận khi stream nhưng DB không có dòng (tranh chấp/bất thường): không INSERT dòng trùng nữa
      if (shotNumber > 0) {
        log.warn('Incremental shot missing in DB at final save, skipping insert', {
          episode_id: episodeIdNum,
          storyboard_number: shotNumber,
        });
        continue;
      }
    }

    const d = deriveStoryboardFieldsFromAi(sb, style, videoRatio, deriveOpts);

    try {
      db.prepare(
        `INSERT INTO storyboards (episode_id, scene_id, storyboard_number, title, description, location, time, duration, dialogue, narration, action, result, atmosphere, image_prompt, video_prompt, characters, shot_type, angle, angle_h, angle_v, angle_s, movement, lighting_style, depth_of_field, segment_index, segment_title, creation_mode, universal_segment_text, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      ).run(
        episodeIdNum, d.sceneId, shotNumber, d.title || null, d.description,
        sb.location ?? null, sb.time ?? null, sb.duration ?? 5,
        d.dialogue || null, d.narration || null, d.action || null, d.result || null, sb.atmosphere ?? null,
        d.imagePrompt, d.videoPrompt, d.charactersJson,
        d.shotType || null, d.angle, d.angleH, d.angleV, d.angleS,
        d.movement || null, d.lightingStyle, d.depthOfField, d.segmentIndex, d.segmentTitle,
        d.creationMode || 'classic',
        d.universalSegmentText != null ? d.universalSegmentText : null,
        now, now
      );
    } catch (e) {
      if ((e.message || '').includes('shot_type') || (e.message || '').includes('angle') || (e.message || '').includes('movement') || (e.message || '').includes('result') || (e.message || '').includes('segment') || (e.message || '').includes('narration')) {
        db.prepare(
          `INSERT INTO storyboards (episode_id, scene_id, storyboard_number, title, description, location, time, duration, dialogue, action, atmosphere, image_prompt, video_prompt, characters, creation_mode, universal_segment_text, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        ).run(
          episodeIdNum, d.sceneId, shotNumber, d.title || null, d.description,
          sb.location ?? null, sb.time ?? null, sb.duration ?? 5,
          d.dialogue || null, d.action || null, sb.atmosphere ?? null,
          d.imagePrompt, d.videoPrompt, d.charactersJson,
          d.creationMode || 'classic',
          d.universalSegmentText != null ? d.universalSegmentText : null,
          now, now
        );
      } else {
        throw e;
      }
    }
    const id = db.prepare('SELECT last_insert_rowid() as id').get().id;
    if (d.propIds.length > 0) {
      try {
        const insProp = db.prepare('INSERT OR IGNORE INTO storyboard_props (storyboard_id, prop_id) VALUES (?, ?)');
        for (const pid of d.propIds) insProp.run(id, pid);
      } catch (_) {}
    }
    saved.push({
      id,
      episode_id: episodeIdNum,
      scene_id: d.sceneId,
      storyboard_number: shotNumber,
      title: d.title || null,
      description: d.description,
      location: sb.location ?? null,
      time: sb.time ?? null,
      duration: sb.duration ?? 5,
      dialogue: d.dialogue || null,
      narration: d.narration || null,
      action: d.action || null,
      result: d.result || null,
      atmosphere: sb.atmosphere ?? null,
      image_prompt: d.imagePrompt,
      video_prompt: d.videoPrompt,
      shot_type: d.shotType || null,
      angle: d.angle,
      movement: d.movement || null,
      segment_index: d.segmentIndex,
      segment_title: d.segmentTitle,
      creation_mode: d.creationMode || 'classic',
      universal_segment_text: d.universalSegmentText != null ? d.universalSegmentText : null,
      characters: Array.isArray(sb.characters) ? sb.characters : [],
      prop_ids: d.propIds,
      status: 'pending',
      created_at: now,
      updated_at: now,
    });
    if (shotNumber > 0) processedInSave.add(shotNumber);
  }
  log.info('Storyboards saved', { episode_id: episodeId, count: saved.length });
  return saved;
}

/**
 * Dựng prompt viết tiếp: khi phản hồi đầu bị cắt, gửi kèm danh sách đầy đủ phân cảnh đã có + chi tiết phần cuối
 * và yêu cầu AI tạo tiếp từ lastShotNum+1.
 * Mấu chốt: phải liệt kê shot_number + segment_title + title của mọi phân cảnh đã tạo
 * để AI không tạo lại nội dung đã phủ.
 */
function buildContinuationPrompt(originalUserPrompt, alreadySaved, lastShotNum, attempt, includeNarration, universalOmni = false) {
  const narrLine = includeNarration
    ? '\n- Mỗi phân cảnh mới phải có chuỗi narration không rỗng (ít nhất một câu lời dẫn, như nhiệm vụ đầu; cấm để trống)'
    : '';
  const uniLine = universalOmni
    ? '\n- Mỗi phân cảnh mới phải có creation_mode:"universal" và universal_segment_text không rỗng (một dòng: phải có dòng thời gian "Chuyển động" + chuỗi "Chuyển máy" ít nhất hai bước như máy cố định/đẩy ray chậm/trượt ngang ra từ sau vật che; viết đà chuyển động video theo số giây duration, cấm mô tả kiểu khung tĩnh; giống yêu cầu lượt đầu)'
    : '';
  // Tóm tắt toàn bộ phân cảnh đã tạo (mỗi dòng một cảnh, chỉ shot_number + segment + title)
  const allSummary = alreadySaved.map((sb) => {
    const num = sb.shot_number ?? sb.storyboard_number ?? 0;
    const seg = (sb.segment_title || '').replace(/"/g, '\\"');
    const title = (sb.title || '').replace(/"/g, '\\"');
    return `  ${num}. [${seg}] ${title}`;
  }).join('\n');

  // Chi tiết 5 phân cảnh cuối (để nối mạch)
  const lastCtx = alreadySaved.slice(-5).map((sb) => {
    const num = sb.shot_number ?? sb.storyboard_number ?? 0;
    const title = (sb.title || '').replace(/"/g, '\\"');
    const loc = (sb.location || '').replace(/"/g, '\\"');
    const action = (sb.action || '').slice(0, 120).replace(/"/g, '\\"');
    return `  {"shot_number": ${num}, "title": "${title}", "location": "${loc}", "action": "${action}"}`;
  }).join(',\n');

  return `[Lệnh viết tiếp - lần thứ ${attempt}]
Lần tạo phân cảnh trước bị ngắt tại shot_number ${lastShotNum} do giới hạn độ dài, đã tạo ${alreadySaved.length} phân cảnh.

━━━ Danh sách đầy đủ phân cảnh đã tạo (tuyệt đối không lặp lại nội dung dưới đây) ━━━
${allSummary}
━━━ Hết danh sách ━━━

Mọi tình tiết ở trên đã được phủ, đừng lặp lại. Chi tiết vài phân cảnh cuối để nối mạch:
[
${lastCtx}
]

Hãy tạo tiếp các phân cảnh còn lại từ shot_number ${lastShotNum + 1} cho đến khi phủ hết mọi bối cảnh trong kịch bản.
Yêu cầu:
- Chỉ trả về các phân cảnh mới (mảng JSON), shot_number tăng dần từ ${lastShotNum + 1}
- Định dạng giống hệt trước, giữ nguyên các trường${narrLine}${uniLine}
- Nội dung văn bản (kể cả thoại và lời dẫn) viết bằng tiếng Việt
- Cấm lặp lại bất kỳ tình tiết hay bối cảnh nào đã có trong danh sách
- Không xuất lời giải thích, xuất thẳng JSON

Kịch bản gốc và mô tả nhiệm vụ:
${originalUserPrompt}`;
}

async function processStoryboardGeneration(db, log, cfg, taskId, episodeId, model, style, userPrompt, systemPrompt, includeNarration, universalOmni, targetClipDurationSec = null) {
  // Trạng thái lưu tăng dần đặt ngoài try để catch còn khôi phục một phần
  const episodeIdNum = Number(episodeId);
  const streamSavedNums = new Set();
  const streamStyle = (style && String(style).trim()) || cfg?.style?.default_style || '';
  const streamVideoRatio = cfg?.style?.default_video_ratio || '16:9';
  // Ánh xạ tạo hình nhân vật (#38): lưu tăng dần cũng cần, nếu không prompt video mất ngoại hình
  const streamEpisode = db.prepare('SELECT drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL').get(episodeIdNum);
  const characterAppearances = streamEpisode?.drama_id
    ? buildDramaCharacterAppearanceMap(
        db.prepare('SELECT id, name, appearance FROM characters WHERE drama_id = ? AND deleted_at IS NULL ORDER BY name ASC').all(streamEpisode.drama_id)
      )
    : {};
  const deriveOpts = {
    universalOmni: !!universalOmni,
    targetClipDuration: targetClipDurationSec != null && Number(targetClipDurationSec) > 0 ? Number(targetClipDurationSec) : null,
    characterAppearances,
    filmStyle: streamEpisode?.drama_id
      ? filmStyleForLine(db.prepare('SELECT style, metadata FROM dramas WHERE id = ?').get(streamEpisode.drama_id))
      : '',
  };
  let streamThrottle = 0;
  // Gói đăng nhập: chỉ ghi phân cảnh khi đã nhận đủ kết quả, không xoá trước phân cảnh cũ.
  const useSubscription = require('./textProvider').current() !== 'api';

  try {
    taskService.updateTaskStatus(db, taskId, 'processing', 10, 'Bắt đầu tạo phân cảnh...');
    log.info('Processing storyboard generation', { task_id: taskId, episode_id: episodeId });
    log.info('Storyboard prompt preview', {
      user_prompt_len: userPrompt ? userPrompt.length : 0,
      system_prompt_len: systemPrompt ? systemPrompt.length : 0,
      user_prompt_head: userPrompt ? userPrompt.slice(0, 200) : '',
    });
    logDebugStoryboardPrompts(log, `task-${taskId}-initial`, userPrompt, systemPrompt);

    // Xoá trước phân cảnh cũ, dọn chỗ cho việc lưu tăng dần
    if (!useSubscription) {
      const deleteNow = new Date().toISOString();
      db.prepare('UPDATE storyboards SET deleted_at = ? WHERE episode_id = ? AND deleted_at IS NULL').run(deleteNow, episodeIdNum);
    }

    // Không dùng json_mode: response_format:json_object đòi object thay vì mảng, khiến model bọc thành
    // {"storyboards":[...]} hoặc tạo key rác; để extractFirstArray xử lý mọi kiểu bọc.
    const text = await generateTextForStoryboard(db, log, userPrompt, systemPrompt, {
      model: model || undefined,
      // Cứ thêm khoảng 400 ký tự thì phân tích tăng dần, lưu sớm các phân cảnh đã xong
      streamCallback: (accumulated) => {
        if (useSubscription || accumulated.length - streamThrottle < 400) return;
        streamThrottle = accumulated.length;
        tryIncrementalSave(db, log, episodeIdNum, accumulated, streamSavedNums, streamStyle, streamVideoRatio, deriveOpts);
        // Cập nhật tiến độ tác vụ theo số phân cảnh đã lưu
        if (streamSavedNums.size > 0) {
          taskService.updateTaskStatus(db, taskId, 'processing', 30,
            `Đã phân tích ${streamSavedNums.size} phân cảnh, đang tạo...`);
        }
      },
    });

    taskService.updateTaskStatus(db, taskId, 'processing', 50, 'Tạo phân cảnh xong, đang phân tích kết quả...');

    log.info('AI raw response received', {
      task_id: taskId,
      text_type: typeof text,
      text_length: text ? String(text).length : 0,
      text_preview: text ? String(text).slice(0, 2000) : '(empty)',
    });

    let storyboards = [];
    const parseMeta = {};
    try {
      const parsed = safeParseAIJSON(text, null, log, parseMeta);
      storyboards = extractFirstArray(parsed) || [];
    } catch (e) {
      log.error('Parse storyboard JSON failed', {
        error: e.message,
        task_id: taskId,
        text_type: typeof text,
        text_length: text ? String(text).length : 0,
        raw_text: text ? String(text).slice(0, 2000) : '(empty)',
      });

      // Phân tích thất bại nhưng đã lưu được một phần khi stream thì coi là thành công một phần (bị cắt)
      if (streamSavedNums.size > 0) {
        const partialBoards = getStoryboardsForEpisode(db, episodeIdNum);
        if (partialBoards.length > 0) {
          const totalDuration = partialBoards.reduce((s, sb) => s + (Number(sb.duration) || 0), 0);
          log.warn('Parse failed but partial storyboards already saved incrementally, treating as truncated success', {
            task_id: taskId, recovered_count: partialBoards.length, parse_error: e.message,
          });
          taskService.updateTaskResult(db, taskId, {
            storyboards: partialBoards,
            total: partialBoards.length,
            total_duration: totalDuration,
            duration_minutes: Math.ceil((totalDuration + 59) / 60),
            truncated: true,
            error_message: `Đầu ra AI bị lỗi định dạng JSON (${e.message}), đã khôi phục ${partialBoards.length} phân cảnh`,
          });
          return;
        }
      }

      taskService.updateTaskError(db, taskId, 'Phân tích kết quả phân cảnh thất bại: ' + (e.message || ''));
      return;
    }

    if (storyboards.length === 0) {
      // Lần phân tích cuối rỗng nhưng đã lưu khi stream thì dùng kết quả tăng dần
      if (streamSavedNums.size > 0) {
        const partialBoards = getStoryboardsForEpisode(db, episodeIdNum);
        if (partialBoards.length > 0) {
          const totalDuration = partialBoards.reduce((s, sb) => s + (Number(sb.duration) || 0), 0);
          log.warn('Final parse returned 0 items but incremental saves exist, using those', {
            task_id: taskId, recovered_count: partialBoards.length,
          });
          taskService.updateTaskResult(db, taskId, {
            storyboards: partialBoards,
            total: partialBoards.length,
            total_duration: totalDuration,
            duration_minutes: Math.ceil((totalDuration + 59) / 60),
            truncated: true,
          });
          return;
        }
      }
      log.error('AI returned 0 storyboards', { task_id: taskId });
      taskService.updateTaskError(db, taskId, 'AI tạo phân cảnh thất bại: số phân cảnh trả về bằng 0');
      return;
    }

    if (parseMeta.truncated) {
      log.warn('Storyboard JSON was truncated by AI (max_tokens limit), will attempt continuation', {
        task_id: taskId, episode_id: episodeId,
        rescued_count: storyboards.length,
        raw_text_length: text ? String(text).length : 0,
      });
    }
    log.info('Storyboard initial parse', { task_id: taskId, episode_id: episodeId, count: storyboards.length, truncated: parseMeta.truncated || false });

    // ── Tự viết tiếp: nếu đầu ra AI bị cắt, viết tiếp tối đa 3 lần cho đến khi đủ ──────────────────
    const MAX_CONTINUATION = 3;
    let contAttempt = 0;
    while (parseMeta.truncated && storyboards.length > 0 && contAttempt < MAX_CONTINUATION) {
      contAttempt++;
      const lastShot = Math.max(...storyboards.map(s => Number(s.shot_number ?? s.storyboard_number) || 0));
      log.info('Storyboard continuation start', { task_id: taskId, attempt: contAttempt, last_shot: lastShot, current_count: storyboards.length });
      taskService.updateTaskStatus(db, taskId, 'processing', 50 + contAttempt * 5,
        `Đã tạo ${storyboards.length} phân cảnh, đang viết tiếp phần còn lại (lần ${contAttempt})...`);

      const contPrompt = buildContinuationPrompt(userPrompt, storyboards, lastShot, contAttempt, !!includeNarration, !!universalOmni);
      logDebugStoryboardPrompts(log, `task-${taskId}-continuation-${contAttempt}`, contPrompt, systemPrompt);
      streamThrottle = 0; // Đặt lại bộ tiết lưu để đoạn viết tiếp cũng lưu tăng dần được

      // Chờ 3 giây rồi mới gửi yêu cầu viết tiếp: tránh "socket hang up" do máy chủ chưa giải phóng kết nối stream vừa xong
      await new Promise(r => setTimeout(r, 3000));

      let contText;
      try {
        contText = await generateTextForStoryboard(db, log, contPrompt, systemPrompt, {
          model: model || undefined,
          streamCallback: (accumulated) => {
            if (useSubscription || accumulated.length - streamThrottle < 400) return;
            streamThrottle = accumulated.length;
            tryIncrementalSave(db, log, episodeIdNum, accumulated, streamSavedNums, streamStyle, streamVideoRatio, deriveOpts);
          },
        });
      } catch (e) {
        log.warn('Continuation request failed', { task_id: taskId, attempt: contAttempt, error: e.message });
        break;
      }

      const contMeta = {};
      let contItems = [];
      try {
        const contParsed = safeParseAIJSON(contText, null, log, contMeta);
        contItems = extractFirstArray(contParsed) || [];
      } catch (e) {
        log.warn('Continuation parse failed', { task_id: taskId, attempt: contAttempt, error: e.message });
        break;
      }

      if (contItems.length === 0) {
        log.warn('Continuation returned 0 items', { task_id: taskId, attempt: contAttempt });
        break;
      }

      // Khử trùng theo shot_number, chặn AI lặp phân cảnh đã tạo
      const existingNums = new Set(storyboards.map((s) => normalizeStoryboardShotNumber(s)));
      const newItems = contItems.filter((s) => !existingNums.has(normalizeStoryboardShotNumber(s)));
      if (newItems.length === 0) {
        log.warn('Continuation returned only duplicate items', { task_id: taskId, attempt: contAttempt });
        break;
      }

      storyboards = [...storyboards, ...newItems];
      parseMeta.truncated = contMeta.truncated || false;
      log.info('Storyboard continuation done', {
        task_id: taskId, attempt: contAttempt,
        new_items: newItems.length, total_count: storyboards.length, still_truncated: parseMeta.truncated,
      });
    }
    // ── Hết phần viết tiếp ────────────────────────────────────────────────────────────

    const totalDuration = storyboards.reduce((sum, sb) => sum + (Number(sb.duration) || 0), 0);
    if (parseMeta.truncated) {
      log.warn('Storyboard still truncated after max continuations', {
        task_id: taskId, final_count: storyboards.length, continuation_attempts: contAttempt,
      });
    }
    log.info('Storyboard generated', { task_id: taskId, episode_id: episodeId, count: storyboards.length, total_duration_seconds: totalDuration, truncated: parseMeta.truncated || false, continuation_attempts: contAttempt });

    taskService.updateTaskStatus(db, taskId, 'processing', 70, 'Đang lưu phân cảnh...');

    // Truyền streamSavedNums: mục đã lưu tăng dần đọc thẳng từ DB, không INSERT lại
    const writeStoryboards = () => saveStoryboards(
      db, log, episodeId, storyboards, cfg, style, useSubscription ? null : streamSavedNums, deriveOpts,
    );
    const saved = useSubscription ? db.transaction(writeStoryboards)() : writeStoryboards();

    // ── Bổ sung nhân vật cho phân cảnh (so khớp chuỗi, không dùng AI, rất nhanh) ──────────────────────────────────
    taskService.updateTaskStatus(db, taskId, 'processing', 75, 'Đang kiểm tra liên kết nhân vật của phân cảnh...');
    let totalCharAdded = 0;
    for (const sb of saved) {
      if (!sb?.id) continue;
      const { added } = syncStoryboardCharacters(db, log, sb.id);
      totalCharAdded += added.length;
    }
    if (totalCharAdded > 0) {
      log.info('[Phân cảnh] Bổ sung nhân vật xong', { episode_id: episodeId, total_added: totalCharAdded });
    }

    taskService.updateTaskStatus(db, taskId, 'processing', 90, 'Đang cập nhật thời lượng tập phim...');

    const durationMinutes = Math.ceil((totalDuration + 59) / 60);
    db.prepare('UPDATE episodes SET duration = ?, updated_at = ? WHERE id = ?').run(durationMinutes, new Date().toISOString(), Number(episodeId));
    log.info('Episode duration updated', { episode_id: episodeId, duration_seconds: totalDuration, duration_minutes: durationMinutes });

    if (includeNarration) {
      taskService.updateTaskStatus(db, taskId, 'processing', 95, 'Đang viết bù lời thuyết minh còn thiếu...');
      await fillNarrationAfterGeneration(db, log, episodeId, includeNarration);
    }

    const resultData = {
      storyboards: saved,
      total: saved.length,
      total_duration: totalDuration,
      duration_minutes: durationMinutes,
      truncated: parseMeta.truncated || false,
    };
    taskService.updateTaskResult(db, taskId, resultData);
    log.info('Storyboard generation completed', { task_id: taskId, episode_id: episodeId });
  } catch (err) {
    log.error('Storyboard generation failed', { error: err.message, task_id: taskId });

    // Đứt kết nối (ECONNRESET...) nhưng đã lưu được một phần khi stream thì coi là thành công một phần
    if (streamSavedNums.size > 0) {
      try {
        const partialBoards = getStoryboardsForEpisode(db, episodeIdNum);
        if (partialBoards.length > 0) {
          const totalDuration = partialBoards.reduce((s, sb) => s + (Number(sb.duration) || 0), 0);
          log.warn('Partial storyboards recovered after error, treating as truncated success', {
            task_id: taskId, recovered_count: partialBoards.length, error: err.message,
          });
          taskService.updateTaskResult(db, taskId, {
            storyboards: partialBoards,
            total: partialBoards.length,
            total_duration: totalDuration,
            duration_minutes: Math.ceil((totalDuration + 59) / 60),
            truncated: true,
            error_message: `Mất kết nối (${err.message}), đã khôi phục ${partialBoards.length} phân cảnh`,
          });
          return;
        }
      } catch (_) {}
    }

    taskService.updateTaskError(db, taskId, (err.message || 'Tạo phân cảnh thất bại'));
  }
}

function generateStoryboard(db, log, episodeId, model, style, storyboardCount, videoDuration, aspectRatio, includeNarration, universalOmni) {
  const cfg = loadConfig();
  const episode = db.prepare(
    'SELECT id, script_content, description, drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(episodeId));
  if (!episode) {
    throw new Error('Tập phim không tồn tại hoặc không có quyền truy cập');
  }

  // Lấy phong cách và tỉ lệ của tập (nếu chưa chỉ định thì lấy prompt đầy đủ từ drama metadata / style)
  const drama = db.prepare('SELECT style, metadata FROM dramas WHERE id = ?').get(episode.drama_id);
  const { resolvedStreamStyleFromDrama } = require('../utils/dramaStyleMerge');
  const finalStyle = resolvedStreamStyleFromDrama(style, drama);

  // Tỉ lệ ảnh + thời lượng mỗi cảnh: ưu tiên giá trị truyền vào, rồi drama.metadata, cuối cùng là cấu hình chung
  let dramaAspectRatio = null;
  let videoClipDuration = null;
  try {
    if (drama && drama.metadata) {
      const meta = typeof drama.metadata === 'string' ? JSON.parse(drama.metadata) : drama.metadata;
      if (meta && meta.aspect_ratio) dramaAspectRatio = meta.aspect_ratio;
      if (meta && meta.video_clip_duration) videoClipDuration = Number(meta.video_clip_duration) || null;
    }
  } catch (_) {}
  const imageRatio = aspectRatio || dramaAspectRatio || cfg?.style?.default_video_ratio || '16:9';

  // Tính thời lượng gợi ý cho mỗi cảnh (giây):
  // video_clip_duration trong metadata dự án (ví dụ 15 giây/đoạn) ưu tiên hơn "tổng thời lượng ÷ số cảnh",
  // nếu không, khi giao diện gửi cả tổng thời lượng lẫn số cảnh thì mỗi cảnh bị ép quá ngắn (mâu thuẫn cấu hình "số giây mỗi đoạn").
  // Dự án không cấu hình mới dùng tổng ÷ số cảnh; không nữa thì null.
  let effectiveShotDuration = null;
  const impliedFromTotal =
    videoDuration && storyboardCount
      ? Math.round(Number(videoDuration) / Number(storyboardCount))
      : null;
  if (videoClipDuration && Number(videoClipDuration) > 0) {
    effectiveShotDuration = Number(videoClipDuration);
  } else if (impliedFromTotal && impliedFromTotal > 0) {
    effectiveShotDuration = impliedFromTotal;
  } else {
    effectiveShotDuration = null;
  }

  let scriptContent = (episode.script_content && String(episode.script_content).trim())
    ? String(episode.script_content)
    : (episode.description && String(episode.description).trim())
      ? String(episode.description)
      : '';
  if (!scriptContent) {
    throw new Error('Nội dung kịch bản đang trống, hãy tạo nội dung tập phim trước');
  }

  const characters = db.prepare(
    'SELECT id, name FROM characters WHERE drama_id = ? AND deleted_at IS NULL ORDER BY name ASC'
  ).all(episode.drama_id);
  let characterList = 'Không có nhân vật';
  if (characters.length > 0) {
    characterList = '[' + characters.map((c) => `{"id": ${c.id}, "name": "${(c.name || '').replace(/"/g, '\\"')}"}`).join(', ') + ']';
  }

  const scenes = db.prepare(
    'SELECT id, location, time FROM scenes WHERE drama_id = ? AND deleted_at IS NULL ORDER BY location ASC, time ASC'
  ).all(episode.drama_id);
  let sceneList = 'Không có bối cảnh';
  if (scenes.length > 0) {
    sceneList = '[' + scenes.map((s) => `{"id": ${s.id}, "location": "${(s.location || '').replace(/"/g, '\\"')}", "time": "${(s.time || '').replace(/"/g, '\\"')}"}`).join(', ') + ']';
  }

  const props = db.prepare(
    'SELECT id, name, type FROM props WHERE drama_id = ? AND deleted_at IS NULL ORDER BY id ASC'
  ).all(episode.drama_id);
  let propList = 'Không có đạo cụ';
  if (props.length > 0) {
    propList = '[' + props.map((p) => `{"id": ${p.id}, "name": "${(p.name || '').replace(/"/g, '\\"')}"${p.type ? `, "type": "${p.type.replace(/"/g, '\\"')}"` : ''}}`).join(', ') + ']';
  }

  const scriptLabel = promptI18n.formatUserPrompt(cfg, 'script_content_label');
  const taskLabel = promptI18n.formatUserPrompt(cfg, 'task_label');
  const taskInstruction = promptI18n.formatUserPrompt(cfg, 'task_instruction');
  
  // Xử lý ràng buộc số phân cảnh và thời lượng
  let extraConstraint = '';
  // Kiểm tra lỏng: hễ có giá trị (kể cả số dạng chuỗi) thì thử đổi và thêm ràng buộc
  if (storyboardCount) {
    const countVal = Number(storyboardCount);
    if (Number.isFinite(countVal) && countVal > 0) {
      const countLabel = promptI18n.formatUserPrompt(cfg, 'storyboard_count_constraint', countVal);
      if (countLabel) extraConstraint += `\n${countLabel}`;
    }
  }
  if (videoDuration) {
    const durationVal = Number(videoDuration);
    if (Number.isFinite(durationVal) && durationVal > 0) {
      const durationLabel = promptI18n.formatUserPrompt(cfg, 'video_duration_constraint', durationVal);
      if (durationLabel) extraConstraint += `\n${durationLabel}`;
    }
  }
  // Khi chỉ định cả tổng thời lượng và số cảnh, bổ sung mô tả duration mỗi cảnh (nếu khớp "số giây mỗi đoạn" của dự án thì đừng ép ngắn theo tổng ÷ số cảnh)
  if (storyboardCount && videoDuration && effectiveShotDuration) {
    const isEn = promptI18n.isEnglish(cfg);
    const clipFromProject = videoClipDuration && Number(videoClipDuration) > 0;
    const implied =
      impliedFromTotal && impliedFromTotal > 0 ? impliedFromTotal : Math.round(Number(videoDuration) / Number(storyboardCount));
    if (clipFromProject) {
      const clip = Number(videoClipDuration);
      if (isEn) {
        extraConstraint += `\nEach shot "duration" field: prioritize **~${clip}s per shot** (project clip-length setting); ±1s OK. Total ~${Number(videoDuration)}s and ~${Number(storyboardCount)} shots are overall planning hints—do NOT force every shot to ~${implied}s (total÷count) when it conflicts with the project clip length.`;
      } else {
        extraConstraint += `\nTrường **duration** của mỗi cảnh quay ưu tiên điền theo mức "khoảng **${clip} giây** mỗi đoạn" của dự án (được tinh chỉnh ±1 giây). Tổng thời lượng khoảng ${Number(videoDuration)} giây và số cảnh khoảng ${Number(storyboardCount)} chỉ là tham chiếu lập kế hoạch chung; **cấm** viết đại trà mọi cảnh quá ngắn chỉ để khớp máy móc "tổng thời lượng ÷ số cảnh" (khoảng ${implied}s), trừ khi thoại và hành động của cảnh đó thực sự cần cực ngắn.`;
      }
    } else if (isEn) {
      extraConstraint += `\nEach shot target duration: approximately ${effectiveShotDuration}s (= total ${Number(videoDuration)}s ÷ ${Number(storyboardCount)} shots). Set each shot's duration field to this value, adjusting ±1s for dialogue/action length.`;
    } else {
      extraConstraint += `\nThời lượng mục tiêu mỗi cảnh quay: khoảng ${effectiveShotDuration} giây (= tổng ${Number(videoDuration)}s ÷ ${Number(storyboardCount)} cảnh). Đặt trường duration của mỗi cảnh bằng giá trị này, có thể chỉnh ±1 giây theo độ dài thoại/hành động.`;
    }
  }

  log.info('Storyboard generation params', {
    storyboard_count: storyboardCount,
    video_duration: videoDuration,
    video_clip_duration: videoClipDuration,
    effective_shot_duration: effectiveShotDuration,
  });

  const charListLabel = promptI18n.formatUserPrompt(cfg, 'character_list_label');
  const charConstraint = promptI18n.formatUserPrompt(cfg, 'character_constraint');
  const sceneListLabel = promptI18n.formatUserPrompt(cfg, 'scene_list_label');
  const sceneConstraint = promptI18n.formatUserPrompt(cfg, 'scene_constraint');
  const propListLabel = promptI18n.formatUserPrompt(cfg, 'prop_list_label');
  const propConstraint = promptI18n.formatUserPrompt(cfg, 'prop_constraint');
  const suffix = promptI18n.getStoryboardUserPromptSuffix(cfg, effectiveShotDuration);

  let userPrompt =
    `${scriptLabel}\n${scriptContent}\n\n${taskLabel}\n${taskInstruction}${extraConstraint}\n\n${charListLabel}\n${characterList}\n\n${charConstraint}\n\n${sceneListLabel}\n${sceneList}\n\n${sceneConstraint}\n\n${propListLabel}\n${propList}\n\n${propConstraint}\n\n${suffix}`;

  const wantNarration = includeNarration === true || includeNarration === 1 || String(includeNarration).toLowerCase() === 'true';
  if (wantNarration) {
    userPrompt += promptI18n.getStoryboardNarrationExtraInstructions(cfg);
  }

  let systemPrompt = promptI18n.getStoryboardSystemPrompt(cfg);

  // Khi người dùng chỉ định số phân cảnh, thêm lệnh ghi đè ưu tiên cao nhất vào cuối system prompt,
  // để "số lượng mục tiêu" được ưu tiên hơn nguyên tắc mặc định "một hành động một cảnh, cấm gộp"
  if (storyboardCount && Number(storyboardCount) > 0) {
    const targetCount = Number(storyboardCount);
    const isEn = systemPrompt.includes('[Role]');
    if (isEn) {
      systemPrompt += `\n\n[HIGHEST PRIORITY — USER SPECIFIED COUNT]
The user requires exactly ${targetCount} shots (±10% tolerance is acceptable).
This requirement OVERRIDES the "one action = one shot, no merging" rule above.
You MUST merge related consecutive actions into fewer shots OR split key moments into more shots to reach this target.
Do NOT produce a shot count far from ${targetCount} under any circumstance.`;
    } else {
      systemPrompt += `\n\n[ƯU TIÊN CAO NHẤT — NGƯỜI DÙNG CHỈ ĐỊNH SỐ PHÂN CẢNH]
Người dùng yêu cầu tạo đúng ${targetCount} phân cảnh (cho phép lệch ±10%, tức ${Math.floor(targetCount * 0.9)}~${Math.ceil(targetCount * 1.1)} phân cảnh đều chấp nhận được).
Yêu cầu này được ưu tiên hơn mọi nguyên tắc ở trên, kể cả quy tắc "một hành động một cảnh quay, cấm gộp".
- Nếu nhiều hành động, tách tự nhiên vượt số mục tiêu thì gộp các hành động nhỏ liên tiếp có liên quan vào một cảnh
- Nếu ít hành động, tách tự nhiên không đủ số mục tiêu thì tách các bối cảnh quan trọng hoặc bước ngoặt cảm xúc thành nhiều cảnh
- Cấm đưa ra phương án có số phân cảnh chênh xa ${targetCount}`;
    }
  }

  if (wantNarration) {
    const isEn = systemPrompt.includes('[Role]');
    if (isEn) {
      systemPrompt += `\n\n[HIGHEST PRIORITY — NARRATION / VO MODE]
The user enabled narrator voice-over for the whole episode. Every shot object MUST include non-empty "narration" (≥1 sentence). Shot 1 MUST have an opening VO hook (time/place/mood). Shots 1 and 2 MUST NOT both have empty narration. Empty "narration" is NOT allowed in this mode.`;
    } else {
      systemPrompt += `\n\n[ƯU TIÊN CAO NHẤT — ĐÃ BẬT LỜI DẪN]
Người dùng đã bật lời dẫn cho cả tập: narration của mỗi phân cảnh phải là chuỗi không rỗng (ít nhất một câu, bằng tiếng Việt). Cảnh 1 bắt buộc có lời dẫn mở màn. Cấm để trống narration đồng thời ở cảnh 1 và 2. Ở chế độ này không cho phép narration rỗng.`;
    }
  }

  const wantUniversalOmni =
    universalOmni === true ||
    universalOmni === 1 ||
    String(universalOmni || '').toLowerCase() === 'true';
  if (wantUniversalOmni) {
    systemPrompt += promptI18n.getStoryboardUniversalOmniModeSuffix(cfg, filmStyleForLine(drama) || finalStyle);
  }

  const task = taskService.createTask(db, log, 'storyboard_generation', String(episodeId));
  log.info('Generating storyboard asynchronously', {
    task_id: task.id,
    episode_id: episodeId,
    drama_id: episode.drama_id,
    script_length: scriptContent.length,
    character_count: characters.length,
    scene_count: scenes.length,
    storyboard_count: storyboardCount,
    video_duration: videoDuration,
    universal_omni_storyboard: wantUniversalOmni,
  });

  setImmediate(() => {
    // Truyền imageRatio ghi đè cả default_video_ratio và default_image_ratio,
    // bảo đảm prompt ảnh/video phân cảnh và trích xuất bối cảnh đều dùng tỉ lệ của dự án
    const runCfg = { ...cfg, style: { ...(cfg?.style || {}), default_video_ratio: imageRatio, default_image_ratio: imageRatio } };
    // Nếu model là null thì truyền undefined để generateText tự tìm cấu hình mặc định
    const clipSec =
      videoClipDuration && Number(videoClipDuration) > 0 ? Number(videoClipDuration) : null;
    processStoryboardGeneration(
      db,
      log,
      runCfg,
      task.id,
      String(episodeId),
      model || undefined,
      finalStyle,
      userPrompt,
      systemPrompt,
      wantNarration,
      wantUniversalOmni,
      clipSec
    );
  });

  return { task_id: task.id, status: 'pending', message: 'Đã tạo tác vụ phân cảnh, đang xử lý nền...' };
}


/**
 * Danh sách id nhân vật gắn với phân cảnh (#38).
 * Thứ tự chuẩn giống universalSegmentPromptBundle: JSON storyboards.characters → bảng liên kết storyboard_characters.
 */
function loadStoryboardCharacterIds(db, storyboardId) {
  const sid = Number(storyboardId);
  if (!Number.isFinite(sid) || sid <= 0) return [];
  const ids = [];
  let usedExplicit = false;
  try {
    const sbRow = db.prepare('SELECT characters FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sid);
    if (sbRow && sbRow.characters != null && String(sbRow.characters).trim() !== '') {
      const parsed = JSON.parse(sbRow.characters);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item != null && typeof item === 'object' && item.id != null) ids.push(Number(item.id));
          else if (typeof item === 'number' || (typeof item === 'string' && /^\d+$/.test(item))) ids.push(Number(item));
        }
        usedExplicit = ids.length > 0;
      }
    }
  } catch (_) {}
  if (!usedExplicit) {
    try {
      const links = db.prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ? ORDER BY id ASC').all(sid);
      for (const link of links) ids.push(Number(link.character_id));
    } catch (_) {}
  }
  return [...new Set(ids.filter((n) => Number.isFinite(n) && n > 0))];
}

/** Đọc tạo hình nhân vật theo id: ưu tiên characters của phim, thiếu thì dùng thư viện character_libraries */
function loadCharacterAppearanceRows(db, ids) {
  const uniq = [...new Set((ids || []).map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  if (uniq.length === 0) return [];
  const placeholders = uniq.map(() => '?').join(',');
  let rows = [];
  try {
    rows = db.prepare(
      `SELECT id, name, appearance FROM characters WHERE id IN (${placeholders}) AND deleted_at IS NULL`
    ).all(...uniq);
  } catch (_) {
    rows = [];
  }
  if (rows.length === 0) {
    try {
      rows = db.prepare(
        `SELECT id, name, description AS appearance FROM character_libraries WHERE id IN (${placeholders}) AND deleted_at IS NULL`
      ).all(...uniq);
    } catch (_) {
      rows = [];
    }
  }
  return rows;
}

/**
 * Văn bản tạo hình nhân vật của phân cảnh (#38): mỗi dòng một nhân vật, bỏ nhân vật không có thông tin tạo hình.
 * Dùng chèn vào prompt video, sửa lỗi "đã chỉ định tạo hình nhân vật chính nhưng mỗi lần tạo video một kiểu".
 */
function buildCharacterAppearanceText(db, storyboardId) {
  const rows = loadCharacterAppearanceRows(db, loadStoryboardCharacterIds(db, storyboardId));
  const lines = [];
  const seen = new Set();
  for (const r of rows) {
    const appearance = String(r.appearance || '').trim();
    if (!appearance) continue;
    const name = String(r.name || '').trim();
    const key = name || `#${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(name ?`"${name}" ${appearance}` : appearance);
  }
  return lines.join('\n');
}

function rebuildVideoPromptForStoryboard(db, log, storyboardId) {
  const sbId = Number(storyboardId);
  if (!Number.isFinite(sbId) || sbId <= 0) return null;

  const row = db.prepare(
    `SELECT s.*, e.drama_id
     FROM storyboards s
     JOIN episodes e ON e.id = s.episode_id AND e.deleted_at IS NULL
     WHERE s.id = ? AND s.deleted_at IS NULL`
  ).get(sbId);
  if (!row) return null;

  const loadConfig = require('../config').loadConfig;
  const cfg = loadConfig();
  const drama = row.drama_id
    ? db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(row.drama_id)
    : null;
  const { resolvedStreamStyleFromDrama } = require('../utils/dramaStyleMerge');
  const finalStyle = resolvedStreamStyleFromDrama('', drama) || cfg?.style?.default_style || '';

  let dramaAspectRatio = null;
  try {
    if (drama?.metadata) {
      const meta = typeof drama.metadata === 'string' ? JSON.parse(drama.metadata) : drama.metadata;
      if (meta?.aspect_ratio) dramaAspectRatio = meta.aspect_ratio;
    }
  } catch (_) {}

  const videoRatio = dramaAspectRatio || cfg?.style?.default_video_ratio || '16:9';

  const characterAppearances = buildCharacterAppearanceText(db, sbId);

  const sbForPrompt = {
    ...row,
    character_appearances: characterAppearances,
  };

  const videoPrompt = generateVideoPrompt(sbForPrompt, finalStyle, videoRatio);
  const now = new Date().toISOString();
  db.prepare('UPDATE storyboards SET video_prompt = ?, updated_at = ? WHERE id = ?').run(videoPrompt, now, sbId);

  if (log?.info) {
    log.info('[Phân cảnh] Đã dựng lại video_prompt theo quy tắc mới nhất', {
      id: sbId,
      len: videoPrompt.length,
      has_character_appearances: !!characterAppearances,
    });
  }

  const storyboardService = require('./storyboardService');
  return storyboardService.getStoryboardById(db, sbId);
}

function copyStoryboardAssetLinks(db, fromSbId, toSbId) {
  const from = Number(fromSbId);
  const to = Number(toSbId);
  const now = new Date().toISOString();
  try {
    const chars = db.prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ?').all(from);
    const insC = db.prepare(
      'INSERT OR IGNORE INTO storyboard_characters (storyboard_id, character_id, created_at) VALUES (?, ?, ?)'
    );
    for (const c of chars) insC.run(to, c.character_id, now);
  } catch (_) {}
  try {
    const props = db.prepare('SELECT prop_id FROM storyboard_props WHERE storyboard_id = ?').all(from);
    const insP = db.prepare('INSERT OR IGNORE INTO storyboard_props (storyboard_id, prop_id) VALUES (?, ?)');
    for (const p of props) insP.run(to, p.prop_id);
  } catch (_) {}
}

/**
 * Tách trường dialogue thành từng câu `{ speaker, text }`.
 * Người nói chỉ được nhận ở đầu chuỗi, đầu dòng hoặc ngay sau dấu kết câu / dấu đóng ngoặc,
 * để dấu hai chấm nằm giữa câu không bị hiểu nhầm là người nói mới.
 */
function parseDialogueToEntries(dialogue) {
  const raw = String(dialogue || '').normalize('NFC').trim();
  if (!raw) return [];
  const marker = /(^|[\n.!?…;\u3002\uff01\uff1f\uff1b"”\u300d\u300f|/])\s*((?=[\p{Lu}\p{Lo}])[\p{L}\p{M}0-9·' ]{1,32}?)\s*(?:[(\uff08][^()\uff08\uff09]*[)\uff09]\s*)?[\uff1a:]/gu;
  const marks = [...raw.matchAll(marker)];
  const clean = (s) => s.trim().replace(/^["“\u300c\u300e]+|["”\u300d\u300f|/]+$/g, '').trim();
  const entries = [];
  const lead = clean(raw.slice(0, marks.length ? marks[0].index + marks[0][1].length : raw.length));
  if (lead) entries.push({ speaker: null, text: lead });
  marks.forEach((m, i) => {
    const next = marks[i + 1];
    const text = clean(raw.slice(m.index + m[0].length, next ? next.index + next[1].length : raw.length));
    if (text) entries.push({ speaker: m[2].trim(), text });
  });
  return entries;
}

/** Ước lượng số giây đọc: khoảng 4 chữ Hán hoặc 3 tiếng/từ mỗi giây. */
function charSpeechWeight(text) {
  const s = String(text || '');
  const han = (s.match(/\p{Script=Han}/gu) || []).length;
  const words = (s.replace(/\p{Script=Han}/gu, ' ').match(/[\p{L}\p{M}\p{N}]+/gu) || []).length;
  return han / 4 + words / 3;
}

/** Nhân vật được nhắc sớm nhất trong hành động, rồi kết quả, rồi tiêu đề; không có thì trả null. */
function inferPrimaryOnScreenCharacter(row, names) {
  for (const field of [row.action, row.result, row.title]) {
    const found = names
      .map((name) => ({ name, at: indexOfCharacterName(field, name) }))
      .filter((f) => f.at >= 0)
      .sort((a, b) => a.at - b.at)[0];
    if (found) return found.name;
  }
  return null;
}

function durationForSplitSegment(type, text) {
  const w = charSpeechWeight(text);
  if (type === 'narration') return Math.min(12, Math.max(6, Math.round(w + 2)));
  return Math.min(10, Math.max(5, Math.round(w)));
}

function buildSplitPlansFromStoryboard(row) {
  const dialogueEntries = parseDialogueToEntries(row.dialogue);
  const narrationText = row.narration != null ? String(row.narration).trim() : '';
  const segmentCount = dialogueEntries.length + (narrationText ? 1 : 0);
  if (segmentCount < 2) {
    throw new Error('Phân cảnh này chỉ có một đoạn thoại hoặc lời dẫn, không cần tách cảnh');
  }
  if (dialogueEntries.length === 0 && narrationText) {
    throw new Error('Chỉ có lời dẫn nên không thể tách cảnh theo thoại');
  }

  const allSpeakers = dialogueEntries.map((d) => d.speaker).filter(Boolean);
  const plans = [];

  for (const { speaker, text } of dialogueEntries) {
    const who = speaker || 'Nhân vật';
    const others = allSpeakers.filter((n) => n && n !== who);
    const closed = others.length ? others.join(', ') : 'đối phương';
    const isReporter = /(?<!\p{L})(?:phóng viên|ký giả)(?!\p{L})/iu.test(who.normalize('NFC')) || who === 'Tiểu Nhã';
    plans.push({
      type: 'dialogue',
      speaker: who,
      dialogue: `${who}: ${text}`,
      narration: null,
      title: `${(row.title || 'Phân cảnh').trim()} · ${who} thoại`,
      duration: durationForSplitSegment('dialogue', text),
      action: isReporter
        ? `Cảnh phỏng vấn, ${who} quay về đối phương đặt câu hỏi, chỉ ${who} mở miệng nói, ${closed} ngậm miệng lắng nghe, không nhép môi.`
        : `Máy quay tập trung vào ${who}, chỉ ${who} mở miệng nói khớp khẩu hình, ${closed} ngậm miệng suốt, không nhép môi.`,
      result: isReporter ? `${closed} im lặng lắng nghe.` : `${who} nói xong lời thoại, cảm xúc rõ nét.`,
      shot_type: isReporter ? row.shot_type || 'Trung cảnh' : 'Cận cảnh',
      movement: isReporter ? row.movement || 'Cố định' : 'Đẩy máy tới',
    });
  }

  if (narrationText) {
    const focus =
      inferPrimaryOnScreenCharacter(
        { action: row.action, result: row.result, title: row.title, dialogue: row.dialogue },
        allSpeakers
      ) || allSpeakers[allSpeakers.length - 1] || 'Nhân vật';
    plans.push({
      type: 'narration',
      speaker: null,
      dialogue: null,
      narration: narrationText,
      title: `${(row.title || 'Phân cảnh').trim()} · lời dẫn ngoài hình`,
      duration: durationForSplitSegment('narration', narrationText),
      action: `${focus} đứng yên trong khung hình, môi khép, không nhép môi, nghe lời dẫn kiểu phim tài liệu ngoài hình.`,
      result: `${focus} giữ vẻ mặt cứng rắn, tự tin, môi không động.`,
      shot_type: 'Cận cảnh',
      movement: row.movement || 'Cố định',
    });
  }

  return plans;
}

function persistSplitStoryboardRow(db, episodeId, storyboardNumber, baseRow, plan, now) {
  const info = db.prepare(
    `INSERT INTO storyboards (
      episode_id, scene_id, storyboard_number, title, description, layout_description,
      location, time, duration, dialogue, narration, action, result, atmosphere,
      image_prompt, characters, shot_type, angle, angle_h, angle_v, angle_s,
      movement, lighting_style, depth_of_field, segment_index, segment_title,
      creation_mode, universal_segment_text, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(
    episodeId,
    baseRow.scene_id ?? null,
    storyboardNumber,
    plan.title,
    baseRow.description ?? null,
    baseRow.layout_description ?? null,
    baseRow.location ?? null,
    baseRow.time ?? null,
    plan.duration,
    plan.dialogue,
    plan.narration,
    plan.action,
    plan.result,
    baseRow.atmosphere ?? null,
    baseRow.image_prompt ?? null,
    baseRow.characters ?? null,
    angleService.normalizeShotType(plan.shot_type ?? baseRow.shot_type) || null,
    baseRow.angle ?? null,
    baseRow.angle_h ?? null,
    baseRow.angle_v ?? null,
    baseRow.angle_s ?? null,
    plan.movement ?? baseRow.movement ?? null,
    baseRow.lighting_style ?? null,
    baseRow.depth_of_field ?? null,
    baseRow.segment_index ?? null,
    baseRow.segment_title ?? null,
    baseRow.creation_mode === 'universal' ? 'universal' : 'classic',
    null,
    now,
    now
  );
  return info.lastInsertRowid;
}

function updateStoryboardAsSplitSegment(db, sbId, baseRow, plan, now) {
  db.prepare(
    `UPDATE storyboards SET
      title = ?, duration = ?, dialogue = ?, narration = ?, action = ?, result = ?,
      shot_type = ?, movement = ?, universal_segment_text = NULL,
      video_prompt = NULL, video_url = NULL, audio_local_path = NULL,
      narration_audio_local_path = NULL, status = 'pending', updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`
  ).run(
    plan.title,
    plan.duration,
    plan.dialogue,
    plan.narration,
    plan.action,
    plan.result,
    angleService.normalizeShotType(plan.shot_type ?? baseRow.shot_type) || null,
    plan.movement ?? baseRow.movement ?? null,
    now,
    sbId
  );
}

/**
 * Tách thành nhiều phân cảnh theo thoại/lời dẫn (mỗi cảnh chỉ một người nói hoặc chỉ lời dẫn), xử lý lỗi nhiều nhân vật lẫn tiếng trong cùng cảnh.
 * @returns {{ source_id, storyboard_ids, created_count, plans_summary }}
 */
function splitStoryboardByAudio(db, log, storyboardId) {
  const sbId = Number(storyboardId);
  if (!Number.isFinite(sbId) || sbId <= 0) throw new Error('id phân cảnh không hợp lệ');

  const row = db
    .prepare('SELECT * FROM storyboards WHERE id = ? AND deleted_at IS NULL')
    .get(sbId);
  if (!row) throw new Error('Phân cảnh không tồn tại');

  const plans = buildSplitPlansFromStoryboard(row);
  const extraCount = plans.length - 1;
  const now = new Date().toISOString();
  const episodeId = row.episode_id;
  const baseNumber = Number(row.storyboard_number) || 0;

  if (extraCount > 0) {
    db.prepare(
      `UPDATE storyboards SET storyboard_number = storyboard_number + ?, updated_at = ?
       WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL`
    ).run(extraCount, now, episodeId, baseNumber);
  }

  const storyboardIds = [];
  updateStoryboardAsSplitSegment(db, sbId, row, plans[0], now);
  storyboardIds.push(sbId);

  for (let i = 1; i < plans.length; i++) {
    const newNum = baseNumber + i;
    const newId = persistSplitStoryboardRow(db, episodeId, newNum, row, plans[i], now);
    copyStoryboardAssetLinks(db, sbId, newId);
    storyboardIds.push(newId);
  }

  for (const id of storyboardIds) {
    rebuildVideoPromptForStoryboard(db, log, id);
  }

  const summary = plans.map((p) => `${p.duration}s ${p.title}`).join('; ');
  if (log?.info) {
    log.info('[Phân cảnh] Tách cảnh theo thoại xong', { source_id: sbId, storyboard_ids: storyboardIds, plans: summary });
  }

  const storyboardService = require('./storyboardService');
  return {
    source_id: sbId,
    storyboard_ids: storyboardIds,
    created_count: extraCount,
    plans_summary: summary,
    storyboards: storyboardIds.map((id) => storyboardService.getStoryboardById(db, id)),
  };
}

module.exports = {
  parseDialogueToEntries,
  normalizeStoryboardShotNumber,
  dedupeStoryboardRowsByNumber,
  getStoryboardsForEpisode,
  generateStoryboard,
  /** Ghép "prompt video" giống lúc lưu phân cảnh (dùng lại cho trau chuốt chế độ cổ điển...) */
  composeStoryboardVideoPrompt: generateVideoPrompt,
  /** Tính trường lưu DB của đối tượng phân cảnh AI (kèm chèn tạo hình nhân vật, dùng cho test và tái sử dụng) */
  deriveStoryboardFieldsFromAi,
  /** Lưu từng cảnh của kịch bản bán hàng */
  insertOneStoryboard,
  updateStoryboardRowFromDerived,
  /** Lưu hàng loạt (cùng kênh deriveOpts với tác vụ nền, dùng cho test và tái sử dụng) */
  saveStoryboards,
  rebuildVideoPromptForStoryboard,
  splitStoryboardByAudio,
};
