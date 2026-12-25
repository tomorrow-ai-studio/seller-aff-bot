// Đồng bộ với Go PropService.ExtractPropsFromScript + processPropExtraction: trích đạo cụ từ kịch bản
const taskService = require('./taskService');
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');
const propService = require('./propService');
const { safeParseAIJSON, extractFirstArray } = require('../utils/safeJson');
let _cfg = null; // do extractPropsForEpisode chèn vào, cho tác vụ bất đồng bộ dùng

async function processPropExtraction(db, log, taskId, episodeId) {
  taskService.updateTaskStatus(db, taskId, 'processing', 0, 'Đang phân tích kịch bản...');

  const episode = db.prepare(
    'SELECT id, drama_id, script_content FROM episodes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(episodeId));
  if (!episode) {
    taskService.updateTaskError(db, taskId, 'Tập không tồn tại');
    return;
  }

  const scriptContent = episode.script_content;
  if (!scriptContent || !String(scriptContent).trim()) {
    taskService.updateTaskError(db, taskId, 'Nội dung kịch bản đang trống');
    return;
  }

  const loadConfig = require('../config').loadConfig;
  let cfg = loadConfig();
  // Ghi đè cấu hình toàn cục bằng aspect_ratio và style của dự án để image_prompt dùng đúng tỉ lệ và phong cách
  try {
    const dramaRow = db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(episode.drama_id);
    if (dramaRow) {
      const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
      let next = { ...cfg, style: { ...(cfg?.style || {}), default_prop_style: '' } };
      if (dramaRow.metadata) {
        const meta = typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
        if (meta && meta.aspect_ratio) {
          next.style.default_prop_ratio = meta.aspect_ratio;
          next.style.default_image_ratio = meta.aspect_ratio;
        }
      }
      cfg = mergeCfgStyleWithDrama(next, dramaRow);
    }
  } catch (_) {}
  const systemPrompt = promptI18n.getPropExtractionPrompt(cfg);
  const contentLabel = promptI18n.isEnglish(cfg) ?'[Script Content]\n' :'[Nội dung kịch bản]\n';
  const prompt = contentLabel + String(scriptContent).trim();

  let response;
  try {
    response = await aiClient.generateText(db, log, 'text', prompt, systemPrompt, {
      scene_key: 'prop_extraction',
      max_tokens: 2000,
      temperature: 0.3,
    });
  } catch (err) {
    log.error('Prop extraction AI failed', { error: err.message, task_id: taskId });
    taskService.updateTaskError(db, taskId, 'AI trích xuất thất bại: ' + (err.message || 'Lỗi không xác định'));
    return;
  }

  let extractedProps = [];
  try {
    const parsed = safeParseAIJSON(response, log);
    extractedProps = extractFirstArray(parsed) || [];
  } catch (_) {
    taskService.updateTaskError(db, taskId, 'Phân tích JSON AI trả về thất bại');
    return;
  }

  taskService.updateTaskStatus(db, taskId, 'processing', 50, 'Đang lưu đạo cụ...');

  propService.softDeletePropsByEpisodeId(db, log, episodeId);

  const dramaId = episode.drama_id;
  const createdProps = [];
  for (const p of extractedProps) {
    const name = (p.name && String(p.name).trim()) || '';
    if (!name) continue;
    const existing = db.prepare(
      'SELECT id FROM props WHERE drama_id = ? AND name = ? AND deleted_at IS NULL'
    ).get(dramaId, name);
    if (existing) {
      // Khi trích lại thì cập nhật mô tả và prompt (giữ ảnh sẵn có)
      const now = new Date().toISOString();
      db.prepare(
        'UPDATE props SET type = ?, description = ?, prompt = ?, updated_at = ? WHERE id = ?'
      ).run(
        (p.type && String(p.type).trim()) || null,
        (p.description && String(p.description).trim()) || null,
        (p.image_prompt && String(p.image_prompt).trim()) || null,
        now,
        existing.id
      );
      const updated = propService.getById(db, existing.id);
      if (updated) createdProps.push(updated);
      continue;
    }

    const prop = propService.create(db, log, {
      drama_id: dramaId,
      episode_id: episodeId,
      name,
      type: (p.type && String(p.type).trim()) || null,
      description: (p.description && String(p.description).trim()) || null,
      prompt: (p.image_prompt && String(p.image_prompt).trim()) || null,
    });
    if (prop) {
      createdProps.push(prop);
      // Nếu lúc trích chưa tạo prompt thì chạy nền tạo bổ sung
      if (!prop.prompt && _cfg) {
        setImmediate(() => {
          propService.generatePropPromptOnly(db, log, _cfg, prop.id, undefined, undefined).catch((err) => {
            log.warn('[Trích đạo cụ] Tạo sẵn prompt thất bại', { prop_id: prop.id, error: err.message });
          });
        });
      }
    }
  }

  taskService.updateTaskResult(db, taskId, {
    props: createdProps,
    count: createdProps.length,
    episode_id: episodeId,
    drama_id: dramaId,
  });
  log.info('Prop extraction completed', {
    task_id: taskId,
    episode_id: episodeId,
    count: createdProps.length,
  });
}

function extractPropsForEpisode(db, log, episodeId, cfg) {
  if (cfg) _cfg = cfg;
  const episode = db.prepare(
    'SELECT id, drama_id, script_content FROM episodes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(episodeId));
  if (!episode) throw new Error('episode not found');
  if (!episode.script_content || !String(episode.script_content).trim()) {
    throw new Error('Nội dung kịch bản đang trống, không thể trích xuất đạo cụ');
  }

  const task = taskService.createTask(db, log, 'prop_extraction', String(episodeId));
  setImmediate(() => {
    processPropExtraction(db, log, task.id, episodeId).catch((err) => {
      log.error('processPropExtraction fatal', { error: err.message, task_id: task.id });
    });
  });
  return task.id;
}

module.exports = {
  extractPropsForEpisode,
  processPropExtraction,
};
