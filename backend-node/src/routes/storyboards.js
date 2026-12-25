const fs = require('fs');
const path = require('path');
const response = require('../response');
const storyboardService = require('../services/storyboardService');
const episodeStoryboardService = require('../services/episodeStoryboardService');
const framePromptService = require('../services/framePromptService');
const aiClient = require('../services/aiClient');
const promptI18n = require('../services/promptI18n');
const angleService = require('../services/angleService');
const { buildUniversalSegmentUserPromptBundle } = require('../services/universalSegmentPromptBundle');
const { applyFilmStyleLine } = require('../services/universalOmniMultiBeatFormat');
const { normalizeUniversalSegmentShotDurations } = require('../services/universalSegmentDurationNormalize');

/** API trau chuốt: tóm tắt có cấu trúc của cảnh lân cận (gồm đoạn chế độ toàn năng và các trường prompt khác) */
function formatNeighborShotPolishContext(row) {
  if (!row) return '(none)';
  const chunk = (k, v) => {
    const s = v != null && String(v).trim() ? String(v).trim() : '';
    return s ? `${k}: ${s}` : null;
  };
  const bits = [
    chunk('SHOT_NUM', row.storyboard_number),
    chunk('TITLE', row.title),
    chunk('DESCRIPTION', row.description),
    chunk('ACTION', row.action),
    chunk('DIALOGUE', row.dialogue),
    chunk('NARRATION', row.narration),
    chunk('VIDEO_PROMPT', row.video_prompt),
    chunk('UNIVERSAL_SEGMENT_TEXT', row.universal_segment_text),
  ].filter(Boolean);
  return bits.length ? bits.join('\n') : '(empty)';
}

function clipClassicCtx(s, maxLen) {
  if (s == null) return '';
  const t = String(s).trim();
  if (!t) return '';
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen)}…`;
}

/**
 * Tách các mệnh đề có nhãn từ đoạn ghép kiểu "Bối cảnh: …. Nhạc nền: …" để buộc giữ lại đủ thông tin khi trau chuốt (nhạc nền/hiệu ứng âm thanh/cường độ cảm xúc/khung hình/tiếng Anh mô tả ống kính đầy đủ...).
 */
function extractRetentionClausesFromVideoPrompts(draft, composed) {
  const seen = new Set();
  const out = [];
  const sources = [draft, composed].map((x) => (x != null ? String(x).trim() : '')).filter(Boolean);
  for (const full of sources) {
    const pieces = full
      .replace(/\r\n/g, '\n')
      .trim()
      .split(/\u3002+|\.(?=\s|$)/)
      .map((x) => x.trim())
      .filter(Boolean);
    for (let piece of pieces) {
      piece = piece.replace(/\s*=\s*VideoRatio\s*:/gi, '=VideoRatio:').trim();
      if (!piece) continue;
      const labeled = /^(Bối cảnh|Tiêu đề cảnh quay|Hành động|Đối thoại|Lời thoại|Kết quả|Cỡ cảnh|Góc máy|Chuyển động máy|Không khí|Cảm xúc|Cường độ cảm xúc|Nhạc nền|Hiệu ứng âm thanh|Thời lượng|Phong cách|Lời dẫn)\s*[\uff1a:]/i.test(
        piece
      );
      const hasRatio = /=VideoRatio\s*:/i.test(piece);
      if (!labeled && !hasRatio) continue;
      const dedupKey = piece.slice(0, 140);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      let c = piece;
      if (/^(Góc máy)/i.test(c) && c.length > 920) c = `${c.slice(0, 920)}…`;
      else if (c.length > 560) c = `${c.slice(0, 560)}…`;
      if (!/[\u3002\uff0e….]$/.test(c)) c += /[\u4e00-\u9fff]/.test(c) ? '\u3002' : '.';
      out.push(c);
    }
  }
  return out;
}

/** Trau chuốt video kiểu cổ điển: ngữ cảnh dài của cảnh lân cận (nối cốt truyện và prompt video đã có) */
const MOVEMENT_LABEL_ZH = {
  static: 'Máy cố định',
  push: 'Đẩy máy tới',
  pull: 'Kéo máy lùi',
  pan: 'Lia ngang',
  tilt: 'Lia dọc',
  tracking: 'Máy bám theo',
  crane_up: 'Nâng máy',
  crane_dn: 'Hạ máy',
  orbit: 'Quay vòng quanh',
  handheld: 'Máy cầm tay',
};

const LIGHTING_LABEL_ZH = {
  natural: 'Ánh sáng tự nhiên',
  front: 'Ánh sáng thuận',
  side: 'Ánh sáng bên',
  backlit: 'Ngược sáng',
  top: 'Ánh sáng đỉnh',
  under: 'Ánh sáng dưới',
  soft: 'Ánh sáng dịu',
  dramatic: 'Ánh sáng kịch tính',
  golden_hour: 'Giờ vàng',
  blue_hour: 'Giờ xanh',
  night: 'Cảnh đêm',
  neon: 'Đèn neon',
};

const DEPTH_LABEL_ZH = {
  extreme_shallow: 'Độ sâu trường ảnh cực nông',
  shallow: 'Độ sâu trường ảnh nông',
  medium: 'Độ sâu trường ảnh trung bình',
  deep: 'Độ sâu trường ảnh sâu (nét toàn bộ)',
};

function movementDisplay(sbRow) {
  const raw = sbRow.movement != null ? String(sbRow.movement).trim() : '';
  if (!raw) return '';
  const zh = MOVEMENT_LABEL_ZH[raw];
  return zh ? `${zh} (${raw})` : raw;
}

function lightingDisplay(sbRow) {
  const raw = sbRow.lighting_style != null ? String(sbRow.lighting_style).trim() : '';
  if (!raw) return '';
  const zh = LIGHTING_LABEL_ZH[raw];
  return zh ? `${zh} (${raw})` : raw;
}

function depthDisplay(sbRow) {
  const raw = sbRow.depth_of_field != null ? String(sbRow.depth_of_field).trim() : '';
  if (!raw) return '';
  const zh = DEPTH_LABEL_ZH[raw];
  return zh ? `${zh} (${raw})` : raw;
}

/** Góc nhìn có cấu trúc: nhãn tiếng Việt + cụm tiếng Anh, dùng cho danh sách bắt buộc bao phủ khi trau chuốt */
function angleCoverageLine(sbRow) {
  if (sbRow.angle_h && sbRow.angle_v && sbRow.angle_s) {
    try {
      const zh = angleService.toChineseLabel(sbRow.angle_h, sbRow.angle_v, sbRow.angle_s);
      const en = angleService.toPromptFragment(sbRow.angle_h, sbRow.angle_v, sbRow.angle_s);
      return `Góc máy (vị trí máy/cỡ cảnh): ${zh}; ${en}`;
    } catch (_) {
      return sbRow.angle ? String(sbRow.angle).trim() : '';
    }
  }
  return sbRow.angle ? String(sbRow.angle).trim() : '';
}

/**
 * Liệt kê mọi trường không rỗng; mô hình phải thể hiện đủ ngữ nghĩa của tất cả trong cùng một đoạn thành phẩm (được viết lại, không được mất thông tin).
 */
function buildClassicRequiredCoverageDigest(sbRow, linkedSceneText) {
  const lines = [];
  const add = (label, text) => {
    const s = text != null ? String(text).trim() : '';
    if (s) lines.push(`- ${label}: ${s}`);
  };
  const sceneLocTime = [sbRow.location, sbRow.time].filter((x) => x != null && String(x).trim()).join(', ');
  add('Bối cảnh (địa điểm và thời gian)', sceneLocTime);
  if (linkedSceneText) add('Thư viện bối cảnh liên kết (địa điểm/thời gian/tóm tắt)', linkedSceneText);
  add('Tiêu đề cảnh quay', sbRow.title);
  add('Mô tả phân cảnh', sbRow.description);
  add('Hành động nhân vật', sbRow.action);
  add('Lời thoại nhân vật', sbRow.dialogue);
  add('Lời dẫn', sbRow.narration);
  add('Kết quả hình ảnh/khung kết', sbRow.result);
  add('Không khí', sbRow.atmosphere);
  add('Cảm xúc', sbRow.emotion);
  if (sbRow.emotion_intensity != null && sbRow.emotion_intensity !== '') {
    const ei = Number(sbRow.emotion_intensity);
    if (Number.isFinite(ei)) add('Cường độ cảm xúc', String(ei));
    else add('Cường độ cảm xúc', String(sbRow.emotion_intensity).trim());
  }
  add('Cỡ cảnh', angleService.shotTypeLabel(sbRow.shot_type));
  const ang = angleCoverageLine(sbRow);
  if (ang) add('Kiểu máy (góc nhìn/vị trí máy)', ang);
  add('Phong cách ánh sáng/đèn', lightingDisplay(sbRow) || sbRow.lighting_style);
  add('Độ sâu trường ảnh', depthDisplay(sbRow) || sbRow.depth_of_field);
  add('Chuyển động máy', movementDisplay(sbRow) || sbRow.movement);
  const dur = Number(sbRow.duration);
  const sec = Number.isFinite(dur) && dur > 0 ? Math.round(dur) : 5;
  add('Thời lượng (giây)', `${sec}`);
  if (sbRow.segment_title != null && String(sbRow.segment_title).trim()) {
    add('Đoạn cốt truyện',`"${String(sbRow.segment_title).trim()}"` + (sbRow.segment_index != null ?` (số thứ tự đoạn ${sbRow.segment_index})` :''));
  }
  if (!lines.length) return '(Hiện không có trường có cấu trúc nào khác rỗng; hãy trau chuốt dựa trên kịch bản và AUTO_COMPOSED)';
  return ['Các chiều dưới đây đều có giá trị trong DB, thành phẩm phải **bao phủ toàn bộ** ngữ nghĩa (được viết lại theo lối điện ảnh, cấm xoá sự kiện, cấm đổi số giây, cấm đổi ý lời thoại gốc): ', ...lines].join('\n');
}

function formatClassicVideoNeighborBlock(label, row) {
  if (!row) return `${label}:\n(none)`;
  const lines = [
    row.storyboard_number != null && row.storyboard_number !== ''
      ? `SHOT_NUM: ${row.storyboard_number}`
      : null,
    row.title ? `TITLE: ${clipClassicCtx(row.title, 180)}` : null,
    row.description ? `DESCRIPTION: ${clipClassicCtx(row.description, 420)}` : null,
    row.action ? `ACTION: ${clipClassicCtx(row.action, 450)}` : null,
    row.dialogue ? `DIALOGUE: ${clipClassicCtx(row.dialogue, 320)}` : null,
    row.narration ? `NARRATION: ${clipClassicCtx(row.narration, 320)}` : null,
    row.video_prompt ? `VIDEO_PROMPT: ${clipClassicCtx(row.video_prompt, 450)}` : null,
    row.universal_segment_text
      ? `UNIVERSAL_SEGMENT_TEXT: ${clipClassicCtx(row.universal_segment_text, 260)}`
      : null,
  ].filter(Boolean);
  return `${label}:\n${lines.length ? lines.join('\n') : '(empty)'}`;
}

/**
 * Đường dẫn ảnh chính của phân cảnh: storyboards.local_path thường không đồng bộ với bản ghi tạo ảnh (ảnh nằm trong image_generations), phân giải theo sự tồn tại.
 * @returns {string|null} đường dẫn tương đối trong storage
 */
/** storyboards.local_path dùng chung với luồng video: sau khi tạo video sẽ bị ghi lại thành đường dẫn .mp4..., không được coi là ảnh phân cảnh */
const STORYBOARD_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

function resolveStoryboardImageLocalPath(db, storageBase, storyboardId, sbRow) {
  const normalizeRel = (rel) => (rel && String(rel).trim() ? String(rel).trim().replace(/^\//, '') : '');
  const tryRel = (rel) => {
    const r = normalizeRel(rel);
    if (!r || !STORYBOARD_IMAGE_EXTS.has(path.extname(r).toLowerCase())) return null;
    const abs = path.join(storageBase, r);
    return fs.existsSync(abs) ? r : null;
  };
  const fromSb = tryRel(sbRow?.local_path);
  if (fromSb) return fromSb;
  const ig = db.prepare(
    `SELECT local_path FROM image_generations
     WHERE storyboard_id = ? AND status = 'completed' AND deleted_at IS NULL
       AND local_path IS NOT NULL AND TRIM(local_path) != ''
     ORDER BY id DESC
     LIMIT 1`
  ).get(storyboardId);
  return tryRel(ig?.local_path);
}

/** Đoạn toàn năng: thêm dấu cách giữa @ảnhN và chữ cái/dấu ngoặc để mô hình và API dễ phân tích */
function normalizeUniversalSegmentAtImageSpacing(text) {
  if (!text || typeof text !== 'string') return text;
  return text.replace(
    /@ảnh(\d+)(?=[\p{L}\u300c\u300e\u3010\uff08“])/gu,
    '@ảnh$1 '
  );
}

function routes(db, log) {
  return {
    create: (req, res) => {
      try {
        const sb = storyboardService.createStoryboard(db, log, req.body || {});
        response.created(res, sb);
      } catch (err) {
        log.error('storyboards create', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    insertBefore: (req, res) => {
      try {
        const sb = storyboardService.insertBeforeStoryboard(db, log, req.params.id);
        if (!sb) return response.notFound(res, 'Phân cảnh đích không tồn tại');
        response.created(res, sb);
      } catch (err) {
        log.error('storyboards insertBefore', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    getOne: (req, res) => {
      try {
        const sb = storyboardService.getStoryboardById(db, req.params.id);
        if (!sb) return response.notFound(res, 'Phân cảnh không tồn tại');
        response.success(res, sb);
      } catch (err) {
        log.error('storyboards getOne', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    update: (req, res) => {
      try {
        const sb = storyboardService.updateStoryboard(db, log, req.params.id, req.body || {});
        if (!sb) return response.notFound(res, 'Phân cảnh không tồn tại');
        response.success(res, sb);
      } catch (err) {
        log.error('storyboards update', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    delete: (req, res) => {
      try {
        const ok = storyboardService.deleteStoryboard(db, log, req.params.id);
        if (!ok) return response.notFound(res, 'Phân cảnh không tồn tại');
        response.success(res, { message: 'Xoá thành công' });
      } catch (err) {
        log.error('storyboards delete', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    framePrompt: (req, res) => {
      try {
        const body = req.body || {};
        const frameType = body.frame_type || 'first';
        const panelCount = body.panel_count || 3;
        const model = body.model || '';
        const taskId = framePromptService.generateFramePrompt(db, log, req.params.id, frameType, panelCount, model);
        response.success(res, {
          task_id: taskId,
          status: 'pending',
          message: 'Đã tạo tác vụ prompt khung hình, đang xử lý nền...',
        });
      } catch (err) {
        log.error('storyboards frame-prompt', { error: err.message });
        if (err.message && /Phân cảnh không tồn tại|không được hỗ trợ/i.test(err.message)) {
          return response.badRequest(res, err.message);
        }
        response.internalError(res, err.message);
      }
    },
    framePromptsGet: (req, res) => {
      try {
        const list = framePromptService.getFramePrompts(db, req.params.id);
        response.success(res, { frame_prompts: list });
      } catch (err) {
        log.error('storyboards frame-prompts', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    framePromptSave: (req, res) => {
      try {
        const frameType = req.params.frame_type;
        const validTypes = ['first', 'key', 'last', 'panel', 'action'];
        if (!validTypes.includes(frameType)) {
          return response.badRequest(res, 'frame_type không được hỗ trợ');
        }
        const body = req.body || {};
        const prompt = typeof body.prompt === 'string' ? body.prompt : '';
        const description = typeof body.description === 'string' ? body.description : null;
        const layout = typeof body.layout === 'string' ? body.layout : null;
        if (!prompt.trim()) {
          return response.badRequest(res, 'prompt không được để trống');
        }
        framePromptService.saveFramePrompt(db, log, req.params.id, frameType, prompt, description, layout);
        response.success(res, { message: 'Lưu thành công', frame_type: frameType });
      } catch (err) {
        log.error('storyboards frame-prompt-save', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    regenerateLayoutDescription: async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!id) return response.badRequest(res, 'Thiếu id phân cảnh');
        const newLayout = await framePromptService.regenerateLayoutDescription(db, log, id);
        response.success(res, {
          layout_description: newLayout,
          message: 'AI đã tạo lại và lưu mô tả bố cục',
        });
      } catch (err) {
        log.error('storyboards regenerateLayoutDescription', { error: err.message, id: req.params.id });
        response.internalError(res, err.message || 'Tạo lại mô tả bố cục thất bại');
      }
    },
    rebuildVideoPrompt: (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!id) return response.badRequest(res, 'Thiếu id phân cảnh');
        const sb = episodeStoryboardService.rebuildVideoPromptForStoryboard(db, log, id);
        if (!sb) return response.notFound(res, 'Phân cảnh không tồn tại');
        response.success(res, {
          ...sb,
          message: 'Đã dựng lại và lưu prompt video theo quy tắc mới nhất',
        });
      } catch (err) {
        log.error('storyboards rebuildVideoPrompt', { error: err.message, id: req.params.id });
        response.internalError(res, err.message || 'Dựng lại prompt video thất bại');
      }
    },
    splitByAudio: (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!id) return response.badRequest(res, 'Thiếu id phân cảnh');
        const result = episodeStoryboardService.splitStoryboardByAudio(db, log, id);
        response.success(res, {
          ...result,
          message: `Đã tách thành ${result.storyboard_ids.length} phân cảnh (thêm mới ${result.created_count} phân cảnh)`,
        });
      } catch (err) {
        log.error('storyboards splitByAudio', { error: err.message, id: req.params.id });
        response.badRequest(res, err.message || 'Tách cảnh thất bại');
      }
    },
    episodeStoryboardsGenerate: (req, res) => {
      try {
        const taskId = episodeStoryboardService.generateStoryboard(
          db,
          log,
          req.params.episode_id,
          req.query.model,
          req.query.style
        );
        response.success(res, { task_id: taskId, status: 'pending', message: 'Đã tạo tác vụ phân cảnh, đang xử lý nền...' });
      } catch (err) {
        log.error('episode storyboards generate', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    episodeStoryboardsGet: (req, res) => {
      try {
        const list = episodeStoryboardService.getStoryboardsForEpisode(db, req.params.episode_id);
        response.success(res, { storyboards: list, total: list.length });
      } catch (err) {
        log.error('episode storyboards get', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    // Kích hoạt riêng việc tối ưu image prompt cho một phân cảnh, lưu kết quả vào storyboards.polished_prompt và trả về
    polishPrompt: async (req, res) => {
      try {
        const sbId = Number(req.params.id);
        const sb = db.prepare(
          'SELECT id, episode_id, storyboard_number, image_prompt, action, dialogue, result, atmosphere, shot_type FROM storyboards WHERE id = ? AND deleted_at IS NULL'
        ).get(sbId);
        if (!sb) return response.notFound(res, 'Phân cảnh không tồn tại');
        if (!sb.image_prompt && !sb.action && !sb.dialogue) {
          return response.badRequest(res, 'Phân cảnh này chưa có nội dung để tối ưu (image_prompt / action / dialogue đều rỗng)');
        }

        // tra drama_id qua episode
        let dramaId = null;
        try {
          const ep = db.prepare('SELECT drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL').get(sb.episode_id);
          dramaId = ep?.drama_id ?? null;
        } catch (_) {}

        // Phong cách vẽ: mergeCfgStyleWithDrama sẽ mở rộng value của dramas.style (vd. cartoon) thành prompt đầy đủ, giống lúc tạo ảnh
        let styleZh = '';
        let styleEn = '';
        try {
          const loadConfig = require('../config').loadConfig;
          const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
          let cfg = loadConfig();
          const dr = dramaId
            ? db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(dramaId)
            : null;
          cfg = mergeCfgStyleWithDrama(cfg, dr || {});
          styleEn = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').trim();
          styleZh = (cfg?.style?.default_style_zh || '').trim();
        } catch (_) {}
        const styleForTokens =
          styleEn ||
          styleZh ||
          'cinematic movie still, anamorphic lens, film grain, dramatic lighting, shallow depth of field, professional cinematography';
        const styleBlockLines = [];
        if (styleZh) styleBlockLines.push(`[Phong cách vẽ · ưu tiên cao nhất]${styleZh}`);
        if (styleEn && styleEn !== styleZh) styleBlockLines.push(`MANDATORY ART STYLE: ${styleEn}.`);
        else if (styleEn && !styleZh) styleBlockLines.push(`MANDATORY ART STYLE: ${styleEn}.`);
        else if (!styleZh && !styleEn) styleBlockLines.push(`MANDATORY ART STYLE: ${styleForTokens}.`);

        // Lấy ngữ cảnh cảnh trước và sau (gồm ảnh chụp trạng thái liên tục của cảnh trước)
        let prevDesc = '(first shot)';
        let nextDesc = '(last shot)';
        let prevContinuityState = null;
        if (sb.episode_id != null && sb.storyboard_number != null) {
          const prevShot = db.prepare(
            'SELECT action, location, time, continuity_snapshot FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL ORDER BY storyboard_number DESC LIMIT 1'
          ).get(sb.episode_id, sb.storyboard_number);
          const nextShot = db.prepare(
            'SELECT action, location, time FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL ORDER BY storyboard_number ASC LIMIT 1'
          ).get(sb.episode_id, sb.storyboard_number);
          if (prevShot) {
            prevDesc = (prevShot.action || [prevShot.location, prevShot.time].filter(Boolean).join(' ')).slice(0, 120).trim() || '(first shot)';
            if (prevShot.continuity_snapshot) {
              try { prevContinuityState = JSON.parse(prevShot.continuity_snapshot); } catch (_) {}
            }
          }
          if (nextShot) nextDesc = (nextShot.action || [nextShot.location, nextShot.time].filter(Boolean).join(' ')).slice(0, 120).trim() || '(last shot)';
        }

        // Lấy tên các nhân vật thực sự gắn với phân cảnh này (ưu tiên JSON storyboards.characters, sau đó bảng storyboard_characters)
        let assetNames = '';
        try {
          const nameSet = new Set();
          // Nguồn 1: JSON storyboards.characters ([{id,name}] hoặc [id, ...])
          const sbFull = db.prepare('SELECT characters FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sbId);
          if (sbFull?.characters) {
            const parsed = JSON.parse(sbFull.characters);
            if (Array.isArray(parsed)) {
              for (const item of parsed) {
                const cid = typeof item === 'object' && item != null ? item.id : item;
                const c = db.prepare('SELECT name FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(cid));
                if (c?.name) nameSet.add(c.name);
              }
            }
          }
          // Nguồn 2: bảng liên kết storyboard_characters (character_libraries)
          const libLinks = db.prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ?').all(sbId);
          for (const link of libLinks) {
            const lib = db.prepare('SELECT name FROM character_libraries WHERE id = ? AND deleted_at IS NULL').get(link.character_id);
            if (lib?.name) nameSet.add(lib.name);
          }
          assetNames = [...nameSet].join(', ');
        } catch (_) {}

        const userPromptLines = [
          ...styleBlockLines,
          sb.image_prompt  ? `PROMPT: ${sb.image_prompt}`    : null,
          sb.action        ? `ACTION: ${sb.action}`          : null,
          sb.dialogue      ? `DIALOGUE: ${sb.dialogue}`      : null,
          sb.result        ? `RESULT: ${sb.result}`          : null,
          sb.atmosphere    ? `ATMOSPHERE: ${sb.atmosphere}`  : null,
          sb.shot_type     ? `SHOT_TYPE: ${angleService.shotTypeLabel(sb.shot_type)}`    : null,
          `STYLE_TOKENS (repeat in output): ${styleForTokens}`,
          `ASSETS: ${assetNames || 'none'}`,
          prevContinuityState ? `PREV_CONTINUITY_STATE: ${JSON.stringify(prevContinuityState)}` : null,
          `CONTEXT_PREV: ${prevDesc}`,
          `CONTEXT_NEXT: ${nextDesc}`,
          `REMINDER: Output a STATIC SINGLE-FRAME image prompt only. No camera motion, no transitions, no split panels.`,
        ].filter(Boolean);

        const polishedPrompt = await aiClient.generateText(
          db, log, 'text', userPromptLines.join('\n'), promptI18n.getImagePolishPrompt(),
          { scene_key: 'image_polish', max_tokens: 300, temperature: 0.3 }
        );

        if (!polishedPrompt || polishedPrompt.trim().length < 10) {
          return response.badRequest(res, 'Nội dung AI trả về quá ngắn, vui lòng kiểm tra cấu hình mô hình văn bản');
        }

        const polished = polishedPrompt.trim();
        const nowIso = new Date().toISOString();
        db.prepare('UPDATE storyboards SET polished_prompt = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
          polished, nowIso, sbId
        );
        log.info('[Phân cảnh] polishPrompt hoàn tất', { id: sbId, len: polished.length, has_prev_continuity: !!prevContinuityState });

        // Trích ảnh chụp trạng thái liên tục bất đồng bộ rồi lưu (không chặn phản hồi)
        const snapshotPrompt = promptI18n.getContinuitySnapshotPrompt();
        const snapshotUserPrompt = [`PROMPT: ${polished}`, `ASSETS: ${assetNames || 'none'}`].join('\n');
        aiClient.generateText(db, log, 'text', snapshotUserPrompt, snapshotPrompt, {
          scene_key: 'image_polish', max_tokens: 200, temperature: 0.1,
        }).then((snapshotJson) => {
          if (!snapshotJson?.trim()) return;
          const cleaned = snapshotJson.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
          try {
            JSON.parse(cleaned);
            db.prepare('UPDATE storyboards SET continuity_snapshot = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
              cleaned, new Date().toISOString(), sbId
            );
            log.info('[Phân cảnh] polishPrompt đã lưu ảnh chụp liên tục', { id: sbId });
          } catch (_) {}
        }).catch(() => {});

        response.success(res, { polished_prompt: polished });
      } catch (err) {
        log.error('storyboards polishPrompt', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    /** Chế độ toàn năng: AI tạo universal_segment_text từ các trường phân cảnh (gồm mô tả chuyên môn về chuyển động máy/vị trí máy) */
    generateUniversalSegmentPrompt: async (req, res) => {
      try {
        const sbId = Number(req.params.id);
        const built = buildUniversalSegmentUserPromptBundle(db, sbId, req.body || {}, {});
        if (!built.ok) {
          if (built.code === 'not_found') return response.notFound(res, built.message);
          return response.badRequest(res, built.message);
        }
        const { userPrompt, durationLabel, durationSec } = built;
        const out = await aiClient.generateText(
          db,
          log,
          'text',
          userPrompt,
          promptI18n.getUniversalOmniSegmentPrompt(),
          { scene_key: 'image_polish', max_tokens: 2400, temperature: 0.28 }
        );
        if (!out || String(out).trim().length < 20) {
          return response.badRequest(res, 'Nội dung AI trả về quá ngắn, vui lòng kiểm tra cấu hình mô hình văn bản');
        }
        let text = String(out).trim();
        text = normalizeUniversalSegmentShotDurations(text, durationLabel, durationSec);
        text = normalizeUniversalSegmentAtImageSpacing(text);
        text = applyFilmStyleLine(text, built.filmStyle);
        const nowIso = new Date().toISOString();
        db.prepare('UPDATE storyboards SET universal_segment_text = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
          text,
          nowIso,
          sbId
        );
        log.info('[Phân cảnh] generateUniversalSegmentPrompt hoàn tất', { id: sbId, len: text.length, duration_sec: durationSec });
        response.success(res, { universal_segment_text: text });
      } catch (err) {
        log.error('storyboards generateUniversalSegmentPrompt', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    /** Chế độ toàn năng: cùng logic với generateUniversalSegmentPrompt, trả luồng NDJSON (delta + done) */
    generateUniversalSegmentStream: async (req, res) => {
      const sbId = Number(req.params.id);
      const built = buildUniversalSegmentUserPromptBundle(db, sbId, req.body || {}, {});
      if (!built.ok) {
        if (built.code === 'not_found') return response.notFound(res, built.message);
        return response.badRequest(res, built.message);
      }
      const { userPrompt, durationLabel, durationSec } = built;

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeNd = (obj) => {
        res.write(`${JSON.stringify(obj)}\n`);
      };

      let finalRaw = '';
      try {
        finalRaw = await aiClient.streamGenerateText(
          db,
          log,
          'text',
          userPrompt,
          promptI18n.getUniversalOmniSegmentPrompt(),
          {
            scene_key: 'image_polish',
            max_tokens: 2400,
            temperature: 0.28,
            silence_timeout_ms: 180000,
          },
          (delta) => writeNd({ type: 'delta', text: delta })
        );
      } catch (err) {
        log.error('storyboards generateUniversalSegmentStream', { error: err.message, id: sbId });
        writeNd({ type: 'error', message: err.message || 'stream failed' });
        return res.end();
      }

      if (!finalRaw || String(finalRaw).trim().length < 20) {
        writeNd({ type: 'error', message: 'Nội dung AI trả về quá ngắn, vui lòng kiểm tra cấu hình mô hình văn bản' });
        return res.end();
      }
      let text = String(finalRaw).trim();
      text = normalizeUniversalSegmentShotDurations(text, durationLabel, durationSec);
      text = normalizeUniversalSegmentAtImageSpacing(text);
      text = applyFilmStyleLine(text, built.filmStyle);
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE storyboards SET universal_segment_text = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
        text,
        nowIso,
        sbId
      );
      log.info('[Phân cảnh] generateUniversalSegmentStream hoàn tất', { id: sbId, len: text.length, duration_sec: durationSec });
      writeNd({ type: 'done', universal_segment_text: text });
      res.end();
    },

    /**
     * Trau chuốt đoạn toàn năng: kết hợp kịch bản cả tập với các trường toàn năng/phân cảnh lân cận, trả luồng NDJSON (delta + done).
     * body.draft_universal_segment_text là bắt buộc (khớp với trình soạn thảo, có thể là văn bản hiện tại chưa lưu vào DB)
     */
    polishUniversalSegmentStream: async (req, res) => {
      const sbId = Number(req.params.id);
      const draftRaw =
        req.body && req.body.draft_universal_segment_text != null
          ? String(req.body.draft_universal_segment_text)
          : '';
      const draft = draftRaw.trim();
      if (!draft) {
        return response.badRequest(res, 'Vui lòng điền hoặc tạo mô tả đoạn toàn năng trước khi trau chuốt (nội dung trình soạn thảo không được rỗng)');
      }
      const built = buildUniversalSegmentUserPromptBundle(db, sbId, req.body || {}, {
        universalSegmentOverride: draftRaw,
      });
      if (!built.ok) {
        if (built.code === 'not_found') return response.notFound(res, built.message);
        return response.badRequest(res, built.message);
      }
      const { userPrompt: baseUser, durationLabel, durationSec, episodeId, storyboardNumber } = built;

      let scriptText = '';
      try {
        const ep = db
          .prepare('SELECT script_content, title FROM episodes WHERE id = ? AND deleted_at IS NULL')
          .get(episodeId);
        scriptText = (ep?.script_content && String(ep.script_content).trim()) || '';
      } catch (_) {}

      let prevRow = null;
      let nextRow = null;
      try {
        prevRow = db
          .prepare(
            `SELECT storyboard_number, title, description, action, dialogue, narration, video_prompt, universal_segment_text
             FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL
             ORDER BY storyboard_number DESC LIMIT 1`
          )
          .get(episodeId, storyboardNumber);
        nextRow = db
          .prepare(
            `SELECT storyboard_number, title, description, action, dialogue, narration, video_prompt, universal_segment_text
             FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL
             ORDER BY storyboard_number ASC LIMIT 1`
          )
          .get(episodeId, storyboardNumber);
      } catch (_) {}

      const polishPassStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      const polishUserPrompt = [
        'TASK: POLISH_UNIVERSAL_OMNI_SEGMENT',
        `POLISH_PASS_STAMP: ${polishPassStamp}`,
        'POLISH_REFRESH (bắt buộc khi bấm Trau chuốt nhiều lần): vẫn tuân thủ nghiêm MULTI_BEAT_OUTPUT, tổng số giây các cảnh con = TOTAL_CLIP_SECONDS, IMAGE_SLOT_MAP, không bịa tình tiết ngoài kịch bản, nhưng **bản xuất lần này phải khác rõ so với CURRENT_OMNI_DRAFT về cách diễn đạt tiếng Việt** (đổi động từ/trật tự từ, gộp hoặc tách mệnh đề, tăng hoặc siết mô tả chuyển động máy và cảm xúc đều được; **dòng 1 vẫn giữ nguyên văn STYLE_LINE_REQUIRED, dòng 3 vẫn phải khớp hoàn toàn với LINE3_REQUIRED**). Ngoài dòng 1 và dòng 3, **cấm** giống bản nháp từng chữ hoặc chỉ khác dấu câu; nếu M và phân bổ số giây không đổi, phần chính của cảnh con cũng phải viết lại câu chữ.',
        'DIALOGUE_RETENTION (bắt buộc, khớp với system trau chuốt toàn năng): mọi lời thoại/lời dẫn/câu trong ngoặc kép ở DIALOGUE, NARRATION, VIDEO_PROMPT của STORYBOARD FIELDS trong BASE_OMNI_CONTRACT và ở CURRENT_OMNI_DRAFT phải được **viết ra từng câu** trong các dòng phân cảnh k của thành phẩm trong ngoặc kép “ ” hoặc ghi rõ là lời dẫn, giữ lại điểm gây cười, con số, tên phim, tên giải thưởng và các thông tin then chốt; cấm thay lời thoại cụ thể bằng cách tóm lược như hai người trò chuyện hay đọc thoại lướt qua. Giữ nguyên tổng số giây và từng Tk, tăng mật độ thông tin: ưu tiên lời thoại và phản ứng, ít viết câu tả không khí lặp lại không đẩy truyện.',
        'You are refining the CURRENT omni multi-beat prompt for a short drama vertical-video shot.',
        `FULL_EPISODE_SCRIPT (kịch bản đầy đủ của tập, để khớp thông tin và liên tục; không được đưa vào tình tiết kịch bản không có):\n${scriptText || '(Kịch bản tập này đang trống, chỉ dựa vào STORYBOARD FIELDS bên dưới và thông tin cảnh lân cận)'}`,
        '',
        'NEIGHBOR_PREV (phân cảnh trước: gồm đoạn toàn năng và các trường prompt khác, để nối tiếp):',
        formatNeighborShotPolishContext(prevRow),
        '',
        'NEIGHBOR_NEXT (phân cảnh sau):',
        formatNeighborShotPolishContext(nextRow),
        '',
        'CURRENT_OMNI_DRAFT (đoạn toàn năng hiện tại của người dùng, phải tăng cường trên nền này chứ không dựng câu chuyện khác):',
        draft,
        '',
        '--- BASE_OMNI_CONTRACT (khối ràng buộc và trường phân cảnh giống API tạo)---',
        baseUser,
      ].join('\n');

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeNd = (obj) => {
        res.write(`${JSON.stringify(obj)}\n`);
      };

      let finalRaw = '';
      try {
        finalRaw = await aiClient.streamGenerateText(
          db,
          log,
          'text',
          polishUserPrompt,
          promptI18n.getUniversalOmniPolishPrompt(),
          {
            scene_key: 'image_polish',
            max_tokens: 4096,
            temperature: 0.52,
            silence_timeout_ms: 180000,
          },
          (delta) => writeNd({ type: 'delta', text: delta })
        );
      } catch (err) {
        log.error('storyboards polishUniversalSegmentStream', { error: err.message, id: sbId });
        writeNd({ type: 'error', message: err.message || 'stream failed' });
        return res.end();
      }

      if (!finalRaw || String(finalRaw).trim().length < 20) {
        writeNd({ type: 'error', message: 'Nội dung AI trả về quá ngắn, vui lòng kiểm tra cấu hình mô hình văn bản' });
        return res.end();
      }
      let text = String(finalRaw).trim();
      text = normalizeUniversalSegmentShotDurations(text, durationLabel, durationSec);
      text = normalizeUniversalSegmentAtImageSpacing(text);
      text = applyFilmStyleLine(text, built.filmStyle);
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE storyboards SET universal_segment_text = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
        text,
        nowIso,
        sbId
      );
      log.info('[Phân cảnh] polishUniversalSegmentStream hoàn tất', { id: sbId, len: text.length, duration_sec: durationSec });
      writeNd({ type: 'done', universal_segment_text: text });
      res.end();
    },

    /**
     * Phân cảnh cổ điển: trau chuốt video_prompt theo luồng, kết hợp kịch bản và cảnh lân cận (NDJSON delta + done).
     * body.draft_video_prompt là tuỳ chọn, toàn văn vùng đang soạn; thiếu thì dùng video_prompt trong DB, không có nữa thì tự ghép từ các trường.
     */
    polishClassicVideoPromptStream: async (req, res) => {
      const sbId = Number(req.params.id);
      const sbRow = db.prepare('SELECT * FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(sbId);
      if (!sbRow) return response.notFound(res, 'Phân cảnh không tồn tại');
      const mode = sbRow.creation_mode === 'universal' ? 'universal' : 'classic';
      if (mode === 'universal') {
        return response.badRequest(res,'Đang ở chế độ toàn năng, vui lòng dùng "Trau chuốt prompt toàn năng"');
      }

      let dramaId = null;
      try {
        const ep0 = db.prepare('SELECT drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL').get(sbRow.episode_id);
        dramaId = ep0?.drama_id ?? null;
      } catch (_) {}

      let styleEn = '';
      let styleZh = '';
      let videoRatio = '9:16';
      try {
        const loadConfig = require('../config').loadConfig;
        const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
        let cfg = loadConfig();
        const dr = dramaId
          ? db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(dramaId)
          : null;
        cfg = mergeCfgStyleWithDrama(cfg, dr || {});
        styleEn = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').trim();
        styleZh = (cfg?.style?.default_style_zh || '').trim();
        try {
          const meta = dr?.metadata ? JSON.parse(dr.metadata) : {};
          if (meta?.aspect_ratio && String(meta.aspect_ratio).trim()) {
            videoRatio = String(meta.aspect_ratio).trim().replace(/\uFF1A/g, ':');
          }
        } catch (_) {}
      } catch (_) {}

      const autoComposed = episodeStoryboardService.composeStoryboardVideoPrompt(sbRow, styleEn || styleZh, videoRatio);
      const draftRaw =
        req.body && req.body.draft_video_prompt != null ? String(req.body.draft_video_prompt) : '';
      const draftTrim = draftRaw.trim();
      const dbVp = sbRow.video_prompt != null ? String(sbRow.video_prompt).trim() : '';
      const currentDraft = draftTrim || dbVp;
      const anchor = currentDraft || String(autoComposed || '').trim();
      if (!anchor || anchor.length < 4) {
        return response.badRequest(res, 'Vui lòng điền hành động/lời thoại/bối cảnh của phân cảnh, hoặc tự viết prompt video trước khi trau chuốt');
      }

      let scriptText = '';
      try {
        const ep = db
          .prepare('SELECT script_content FROM episodes WHERE id = ? AND deleted_at IS NULL')
          .get(sbRow.episode_id);
        scriptText = (ep?.script_content && String(ep.script_content).trim()) || '';
      } catch (_) {}

      let prevRow = null;
      let nextRow = null;
      try {
        const num = sbRow.storyboard_number;
        const eid = sbRow.episode_id;
        prevRow = db
          .prepare(
            `SELECT storyboard_number, title, description, action, dialogue, narration, video_prompt, universal_segment_text
             FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL
             ORDER BY storyboard_number DESC LIMIT 1`
          )
          .get(eid, num);
        nextRow = db
          .prepare(
            `SELECT storyboard_number, title, description, action, dialogue, narration, video_prompt, universal_segment_text
             FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL
             ORDER BY storyboard_number ASC LIMIT 1`
          )
          .get(eid, num);
      } catch (_) {}

      let dramaTitle = '';
      let episodeTitle = '';
      let shotTotalInEpisode = 0;
      try {
        if (dramaId) {
          const drT = db.prepare('SELECT title FROM dramas WHERE id = ? AND deleted_at IS NULL').get(dramaId);
          dramaTitle = drT?.title != null ? String(drT.title).trim() : '';
        }
        const epT = db
          .prepare('SELECT title FROM episodes WHERE id = ? AND deleted_at IS NULL')
          .get(sbRow.episode_id);
        episodeTitle = epT?.title != null ? String(epT.title).trim() : '';
        const cnt = db
          .prepare(
            'SELECT COUNT(*) AS n FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL'
          )
          .get(sbRow.episode_id);
        shotTotalInEpisode = cnt?.n != null ? Number(cnt.n) : 0;
      } catch (_) {}

      const firstFrameAnchor = clipClassicCtx(
        (sbRow.polished_prompt && String(sbRow.polished_prompt).trim()) ||
          (sbRow.image_prompt && String(sbRow.image_prompt).trim()) ||
          '',
        980
      );

      let linkedSceneText = '';
      try {
        if (sbRow.scene_id) {
          const sc = db
            .prepare(
              'SELECT location, time, prompt FROM scenes WHERE id = ? AND deleted_at IS NULL'
            )
            .get(sbRow.scene_id);
          if (sc) {
            const bits = [sc.location, sc.time].filter((x) => x != null && String(x).trim());
            const head = bits.join(', ');
            const pr = sc.prompt != null ? String(sc.prompt).trim() : '';
            linkedSceneText = [head, pr ? `Tóm tắt nội dung thư viện bối cảnh: ${clipClassicCtx(pr, 280)}` : '']
              .filter(Boolean)
              .join('; ');
          }
        }
      } catch (_) {}

      const fieldLines = [
        ['SHOT_NUM', sbRow.storyboard_number],
        ['TITLE', sbRow.title],
        ['DESCRIPTION', sbRow.description],
        ['LOCATION', sbRow.location],
        ['TIME', sbRow.time],
        ['DURATION_SEC', sbRow.duration],
        ['ACTION', sbRow.action],
        ['DIALOGUE', sbRow.dialogue],
        ['NARRATION', sbRow.narration],
        ['RESULT', sbRow.result],
        ['ATMOSPHERE', sbRow.atmosphere],
        ['EMOTION', sbRow.emotion],
        ['EMOTION_INTENSITY', sbRow.emotion_intensity],
        ['SHOT_TYPE', angleService.shotTypeLabel(sbRow.shot_type)],
        ['ANGLE_H', sbRow.angle_h],
        ['ANGLE_V', sbRow.angle_v],
        ['ANGLE_S', sbRow.angle_s],
        ['ANGLE_LEGACY', sbRow.angle],
        ['MOVEMENT', sbRow.movement],
        ['LIGHTING_STYLE', sbRow.lighting_style],
        ['DEPTH_OF_FIELD', sbRow.depth_of_field],
        ['SEGMENT_INDEX', sbRow.segment_index],
        ['SEGMENT_TITLE', sbRow.segment_title],
        ['IMAGE_PROMPT', sbRow.image_prompt],
        ['POLISHED_IMAGE_PROMPT', sbRow.polished_prompt],
      ]
        .map(([k, v]) => {
          if (v == null || v === '') return null;
          const s = String(v).trim();
          return s ? `${k}: ${s}` : null;
        })
        .filter(Boolean)
        .join('\n');

      const retentionClauses = extractRetentionClausesFromVideoPrompts(
        currentDraft || '',
        String(autoComposed || '').trim()
      );

      const polishPassStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      const polishUserPrompt = [
        'TASK: POLISH_CLASSIC_STORYBOARD_STILL_TO_VIDEO_PROMPT',
        `POLISH_PASS_STAMP: ${polishPassStamp}`,
        'POLISH_REFRESH: người dùng có thể trau chuốt nhiều lần; sự kiện và thời lượng giữ nguyên nhưng phải đổi cách diễn đạt rõ rệt; cấm chỉ khác CURRENT_VIDEO_DRAFT ở dấu câu hoặc vài hư từ.',
        'OUTPUT_GOAL: một đoạn, prompt chuyên nghiệp gửi thẳng được cho mô hình ảnh sang video; khung hình đầu đã khoá bằng ảnh tham chiếu, phần chữ lo chuyển động, nhịp điệu, ý đồ máy quay, gợi ý âm thanh - hình ảnh và chất phong cách.',
        '',
        `PROJECT:\nDRAMA_TITLE: ${dramaTitle || '(unknown)'}\nEPISODE_TITLE: ${episodeTitle || '(unknown)'}`,
        `SHOT_SEQUENCE: cảnh quay số ${sbRow.storyboard_number ?? '?'} / tập này có tổng ${shotTotalInEpisode || '?'} cảnh`,
        `VIDEO_RATIO: ${videoRatio}`,
        '',
        `FULL_EPISODE_SCRIPT (cho quan hệ nhân vật, nhân quả và giọng điệu; không bịa tình tiết kịch bản không có):\n${scriptText || '(Kịch bản tập này đang trống)'}`,
        '',
        'NEIGHBOR_PREV (cảnh trước: để nối vào cảnh, liền mạch cảm xúc và không gian):',
        formatClassicVideoNeighborBlock('PREV', prevRow),
        '',
        'NEIGHBOR_NEXT (cảnh sau: chỉ để khép cảnh này và gợi lối ra, đừng tiết lộ sự kiện cụ thể chưa xảy ra ở cảnh sau):',
        formatClassicVideoNeighborBlock('NEXT', nextRow),
        '',
        'STORYBOARD_FIELDS (dữ kiện có cấu trúc của cảnh hiện tại):',
        fieldLines || '(empty)',
        '',
        'REQUIRED_COVERAGE_DIGEST (mọi dòng "- chiều:" xuất hiện dưới đây đều phải được thể hiện đủ ngữ nghĩa trong thành phẩm trau chuốt; có thể hoà vào cảnh lân cận/kịch bản, cấm bỏ sự kiện, cấm đổi ý lời thoại gốc, cấm đổi số giây thời lượng):',
        buildClassicRequiredCoverageDigest(sbRow, linkedSceneText),
        '',
        `FIRST_FRAME_VISUAL_ANCHOR (tóm tắt prompt ảnh tiếng Anh/tiếng Việt ứng với khung tĩnh tham chiếu; chuyển động phải khớp, cấm đổi trang phục, đổi nét mặt, đổi thời đại của bối cảnh):\n${
          firstFrameAnchor || '(Không có văn bản phía ảnh; chỉ suy ra hình ảnh từ STORYBOARD_FIELDS và kịch bản)'
        }`,
        '',
        `AUTO_COMPOSED_VIDEO_PROMPT (khớp với bản chương trình ghép từ các trường, làm mức sàn dữ kiện):\n${autoComposed}`,
        '',
        `CURRENT_VIDEO_DRAFT (video_prompt hiện tại của người dùng, ưu tiên trau chuốt trên nền này):\n${currentDraft || '(empty — use AUTO_COMPOSED + FIELDS)'}`,
        '',
        'RETENTION_CLAUSES_FROM_SOURCE (các mệnh đề có nhãn tách theo dấu chấm từ CURRENT_VIDEO_DRAFT / AUTO_COMPOSED; **toàn bộ thông tin** trong mỗi mục phải có trong thành phẩm, gồm: nét nhạc nền, lớp hiệu ứng âm thanh, trị số cường độ cảm xúc, mô tả ống kính/độ sâu/phối cảnh tiếng Anh **đầy đủ** trong ngoặc, khung hình =VideoRatio; được đổi thứ tự và từ nối, **cấm** gộp nhiều mục rồi chỉ còn mô tả không khí chung chung khiến mất một loại thông tin):',
        retentionClauses.length
          ? retentionClauses.map((c, i) => `${i + 1}. ${c}`).join('\n')
          :'(Không tách được mệnh đề có nhãn như "Bối cảnh: /Nhạc nền: /Góc máy: /=VideoRatio:"; khi đó phải đưa toàn bộ thông tin của CURRENT_VIDEO_DRAFT vào thành phẩm một cách tương đương, cấm lược bớt loại mệnh đề nào.)',
        '',
        `VISUAL_STYLE (phải thấm vào thành phẩm; dùng mô tả khí chất tiếng Việt hay từ chất liệu tiếng Anh đều được):\nSTYLE_ZH: ${styleZh || '(none)'}\nSTYLE_EN: ${styleEn || '(none)'}`,
      ].join('\n');

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeNd = (obj) => {
        res.write(`${JSON.stringify(obj)}\n`);
      };

      let finalRaw = '';
      try {
        finalRaw = await aiClient.streamGenerateText(
          db,
          log,
          'text',
          polishUserPrompt,
          promptI18n.getClassicVideoPromptPolishPrompt(),
          {
            scene_key: 'image_polish',
            max_tokens: 3600,
            temperature: 0.28,
            silence_timeout_ms: 180000,
          },
          (delta) => writeNd({ type: 'delta', text: delta })
        );
      } catch (err) {
        log.error('storyboards polishClassicVideoPromptStream', { error: err.message, id: sbId });
        writeNd({ type: 'error', message: err.message || 'stream failed' });
        return res.end();
      }

      if (!finalRaw || String(finalRaw).trim().length < 12) {
        writeNd({ type: 'error', message: 'Nội dung AI trả về quá ngắn, vui lòng kiểm tra cấu hình mô hình văn bản' });
        return res.end();
      }
      const text = String(finalRaw).trim();
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE storyboards SET video_prompt = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
        text,
        nowIso,
        sbId
      );
      log.info('[Phân cảnh] polishClassicVideoPromptStream hoàn tất', { id: sbId, len: text.length });
      writeNd({ type: 'done', video_prompt: text });
      res.end();
    },

    upscale: async (req, res) => {
      const id = Number(req.params.id);
      const row = db.prepare(
        'SELECT id, local_path, image_url FROM storyboards WHERE id = ? AND deleted_at IS NULL'
      ).get(id);
      if (!row) return response.notFound(res, 'Phân cảnh không tồn tại');
      try {
        const loadConfig = require('../config').loadConfig;
        const cfg = loadConfig();
        const storageBase = path.isAbsolute(cfg.storage?.local_path)
          ? cfg.storage.local_path
          : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');
        const localPath = resolveStoryboardImageLocalPath(db, storageBase, id, row);
        if (!localPath) return response.badRequest(res, 'Phân cảnh chưa có ảnh cục bộ, không thể tăng độ phân giải');
        const srcFile = path.join(storageBase, localPath);
        let sharp; try { sharp = require('sharp'); } catch (_) { sharp = null; }
        if (!sharp) return response.badRequest(res, 'Module sharp không dùng được, không thể tăng độ phân giải');
        const info = await sharp(srcFile).metadata();
        const scale = 2;
        const newW = (info.width || 512) * scale;
        const newH = (info.height || 512) * scale;
        const ext = path.extname(localPath) || '.jpg';
        const baseName = path.basename(localPath, ext);
        const dirName = path.dirname(localPath);
        const newRelPath = path.join(dirName, baseName + '_2x' + ext).replace(/\\/g, '/');
        const newFile = path.join(storageBase, newRelPath);
        await sharp(srcFile).resize(newW, newH, { kernel: 'lanczos3' }).toFile(newFile);
        const now = new Date().toISOString();
        db.prepare('UPDATE storyboards SET local_path = ?, updated_at = ? WHERE id = ?').run(newRelPath, now, id);
        log.info('storyboard upscale done', { id, newRelPath, newW, newH });
        response.success(res, { local_path: newRelPath, width: newW, height: newH });
      } catch (err) {
        log.error('storyboards upscale', { error: err.message });
        response.internalError(res, err.message);
      }
    },

    // Suy ra hàng loạt thông số quay (movement/lighting_style/depth_of_field)
    // Suy luận nhanh bằng văn bản cho mọi phân cảnh thiếu các trường này trong episode, không gọi AI, xong trong vài mili giây
    batchInferParams: (req, res) => {
      try {
        const episodeId = Number(req.body?.episode_id);
        const overwrite = !!req.body?.overwrite; // có ghi đè giá trị sẵn có không
        if (!episodeId) return response.badRequest(res, 'episode_id là bắt buộc');

        const rows = db.prepare(
          'SELECT id, angle_s, shot_type, atmosphere, time, description, action, movement, lighting_style, depth_of_field FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number ASC'
        ).all(episodeId);

        let updated = 0;
        const now = new Date().toISOString();
        const stmt = db.prepare(
          'UPDATE storyboards SET movement = COALESCE(?, movement), lighting_style = COALESCE(?, lighting_style), depth_of_field = COALESCE(?, depth_of_field), updated_at = ? WHERE id = ?'
        );
        const stmtOverwrite = db.prepare(
          'UPDATE storyboards SET movement = ?, lighting_style = ?, depth_of_field = ?, updated_at = ? WHERE id = ?'
        );

        for (const row of rows) {
          const inferred = angleService.inferPhotographyParams(row);
          // chỉ cập nhật trường còn thiếu (trừ khi overwrite=true)
          const newMovement   = overwrite ? inferred.movement   : (row.movement      ? null : inferred.movement);
          const newLighting   = overwrite ? inferred.lighting_style : (row.lighting_style ? null : inferred.lighting_style);
          const newDof        = overwrite ? inferred.depth_of_field : (row.depth_of_field  ? null : inferred.depth_of_field);

          if (overwrite) {
            if (inferred.movement || inferred.lighting_style || inferred.depth_of_field) {
              stmtOverwrite.run(inferred.movement, inferred.lighting_style, inferred.depth_of_field, now, row.id);
              updated++;
            }
          } else {
            if (newMovement || newLighting || newDof) {
              stmt.run(newMovement, newLighting, newDof, now, row.id);
              updated++;
            }
          }
        }

        log.info('[Phân cảnh] batchInferParams hoàn tất', { episode_id: episodeId, total: rows.length, updated, overwrite });
        response.success(res, { total: rows.length, updated });
      } catch (err) {
        log.error('storyboards batchInferParams', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
