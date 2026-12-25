// Dựa trên tóm tắt truyện + phong cách/thể loại/số tập, gọi model văn bản tạo truyện/kịch bản mở rộng (mảng JSON)
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');
const taskService = require('./taskService');
const dramaService = require('./dramaService');
const { safeParseAIJSON } = require('../utils/safeJson');
const loadConfig = require('../config').loadConfig;

async function generateStory(db, log, body) {
  const premise = (body.premise || body.prompt || body.text || '').trim();
  if (!premise) {
    throw new Error('Hãy cung cấp tóm tắt truyện (bắt buộc)');
  }
  const cfg = loadConfig();
  const style = body.style || body.genre || null;
  const type = body.type || null;
  const episodeCount = Math.max(1, Math.floor(Number(body.episode_count) || 1));

  const systemPrompt = promptI18n.getStoryExpansionSystemPrompt(cfg, episodeCount);
  const userPrompt = promptI18n.buildStoryExpansionUserPrompt(cfg, premise, style, type, episodeCount);

  // Mỗi tập khoảng 800 từ ≈ 1600 token, chừa dư làm nhu cầu tối thiểu;
  // Không dùng trần cứng max_tokens mà dùng min_max_tokens để dù cấu hình AI đặt trần nhỏ vẫn đủ lượng đầu ra cơ bản.
  const minTokensNeeded = Math.max(2000, episodeCount * 2200);

  // Lưu ý: không dùng json_mode=true vì response_format:json_object yêu cầu trả object JSON chứ không phải mảng,
  // khiến model bọc mảng thành {"episodes":[...]}, phá logic phân tích. Ràng buộc định dạng bằng prompt là đủ.
  const rawText = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
    scene_key: 'story_generation',
    model: body.model || undefined,
    temperature: 0.8,
    min_max_tokens: minTokensNeeded,
  });

  log && log.info && log.info('Story raw response', {
    text_length: (rawText || '').length,
    episode_count: episodeCount,
    text_preview: (rawText || '').slice(0, 200),
  });

  // Phân tích JSON, hỗ trợ nhiều định dạng AI trả về
  let parsed = null;
  try {
    parsed = safeParseAIJSON(rawText, log);
  } catch (e) {
    log && log.warn && log.warn('Story JSON parse failed', { error: e.message });
  }

  // Chuẩn hoá thành mảng tập, tương thích các dạng đầu ra AI thường gặp:
  // 1. Mảng trực tiếp [{episode,title,content}, ...]
  // 2. Object bọc { episodes: [...] } hoặc { data: [...] }
  // 3. Object đơn {episode:1, title, content} (khi chỉ tạo 1 tập)
  let episodeList = null;
  if (Array.isArray(parsed)) {
    episodeList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const keys = Object.keys(parsed);
    // Tìm trường đầu tiên có value là mảng (như episodes / data / items)
    const arrKey = keys.find(k => Array.isArray(parsed[k]));
    if (arrKey) {
      episodeList = parsed[arrKey];
    } else if (parsed.content || parsed.episode) {
      // Object một tập
      episodeList = [parsed];
    }
  }

  if (episodeList && episodeList.length > 0) {
    const result = episodeList.map((ep, i) => ({
      episode: Number(ep.episode ?? i + 1),
      title: (ep.title || `Tập ${Number(ep.episode ?? i + 1)}`).trim(),
      content: (ep.content || ep.script || ep.text || ep.body || '').trim(),
    })).filter(ep => ep.content.length > 0);

    if (result.length > 0) {
      log && log.info && log.info('Story episodes parsed', { count: result.length });
      return { episodes: result };
    }
  }

  // Dự phòng: phân tích JSON lỗi hoặc trả văn bản thuần thì coi cả đoạn là nội dung tập 1
  log && log.warn && log.warn('Story JSON parse gave no valid episodes, treating as plain text', {
    text_length: (rawText || '').length,
  });
  const fallbackContent = (rawText || '').trim();
  return {
    episodes: [{
      episode: 1,
      title: 'Tập 1',
      content: fallbackContent,
    }],
  };
}

/**
 * Ghép tập AI vừa tạo với tập sẵn có. Mặc định thêm vào sau tập cuối có nội dung (không đè);
 * mode = 'replace' thì thay toàn bộ kịch bản của dự án.
 */
function planStoryEpisodes(existing, generated, mode) {
  const kept = mode === 'replace' ? [] : (existing || []);
  const last = Math.max(0, ...kept.filter((e) => String(e.script_content || '').trim()).map((e) => Number(e.episode_number) || 0));
  const added = generated.map((ep, i) => {
    const num = last + i + 1;
    return { episode_number: num, title: ep.title && !/^Tập \d+$/.test(ep.title) ? ep.title : `Tập ${num}`, script_content: ep.content || '' };
  });
  const byNumber = new Map([...kept, ...added].map((e) => [Number(e.episode_number), e]));
  return { episodes: [...byNumber.values()], firstNumber: last + 1 };
}

async function processStoryGeneration(db, log, taskId, req) {
  taskService.updateTaskStatus(db, taskId, 'processing', 10, 'Đang tạo kịch bản...');
  try {
    const result = await generateStory(db, log, req);
    const episodes = result?.episodes || [];
    if (episodes.length === 0) {
      taskService.updateTaskError(db, taskId, 'AI không tạo được kịch bản');
      return;
    }

    const dramaId = Number(req.drama_id);
    taskService.updateTaskStatus(db, taskId, 'processing', 75, 'Đang lưu kịch bản...');

    const existing = db.prepare(
      'SELECT episode_number, title, script_content, description, duration FROM episodes WHERE drama_id = ? AND deleted_at IS NULL ORDER BY episode_number'
    ).all(dramaId);
    const plan = planStoryEpisodes(existing, episodes, req.mode);
    const saved = dramaService.saveEpisodes(db, log, dramaId, { episodes: plan.episodes });
    if (!saved) {
      taskService.updateTaskError(db, taskId, 'Lưu kịch bản thất bại: dự án không tồn tại');
      return;
    }

    if (req.summary || req.genre || req.drama_style || req.metadata || req.title) {
      dramaService.saveOutline(db, log, dramaId, {
        title: req.title,
        summary: req.summary,
        genre: req.genre,
        style: req.drama_style,
        metadata: req.metadata,
      });
    }

    taskService.updateTaskResult(db, taskId, {
      drama_id: dramaId,
      episode_count: episodes.length,
      first_episode_number: plan.firstNumber,
    });
    log.info('Story generation completed and saved', { task_id: taskId, drama_id: dramaId, episode_count: episodes.length });
  } catch (err) {
    log.error('processStoryGeneration failed', { task_id: taskId, error: err.message });
    taskService.updateTaskError(db, taskId, err.message || 'Tạo truyện thất bại');
  }
}

function startStoryGeneration(db, log, req) {
  const dramaId = String(req.drama_id || '');
  if (!dramaId) throw new Error('drama_id là bắt buộc');
  if (!dramaService.getDramaById(db, Number(dramaId))) {
    throw new Error('Dự án không tồn tại');
  }

  const existing = db.prepare(
    `SELECT id FROM async_tasks
     WHERE resource_id = ? AND type = 'story_generation'
       AND status IN ('pending', 'processing') AND deleted_at IS NULL
     ORDER BY created_at DESC LIMIT 1`
  ).get(dramaId);
  if (existing) {
    log.info('Story generation already running', { task_id: existing.id, drama_id: dramaId });
    return existing.id;
  }

  const task = taskService.createTask(db, log, 'story_generation', dramaId);
  setImmediate(() => {
    processStoryGeneration(db, log, task.id, req).catch((err) => {
      log.error('processStoryGeneration fatal', { error: err.message, task_id: task.id });
      taskService.updateTaskError(db, task.id, err.message || 'Tạo truyện thất bại');
    });
  });
  return task.id;
}

module.exports = {
  generateStory,
  startStoryGeneration,
  planStoryEpisodes,
};
