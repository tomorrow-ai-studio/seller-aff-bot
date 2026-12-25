const path = require('path');
const response = require('../response');
const taskService = require('../services/taskService');
const { createVideoEditService } = require('../services/videoEditService');
const { createVideoEditExporter } = require('../services/videoEditExport');
const { buildSrt } = require('../services/videoEditTimeline');
const { safeParseAIJSON } = require('../utils/safeJson');

/** API studio dựng phim của từng tập */
module.exports = function registerVideoEditRoutes(r, { db, log, storageRoot, generateText = require('../services/aiClient').generateText }) {
  const root = path.resolve(storageRoot);
  const service = createVideoEditService({ db, log, storageRoot: root });
  const exporter = createVideoEditExporter({ db, log, storageRoot: root });
  const BASE = '/episodes/:episode_id/video-edit';

  const handle = (fn) => async (req, res) => {
    try {
      const data = await fn(Number(req.params.episode_id), req.body || {}, res);
      if (!res.headersSent) response.success(res, data);
    } catch (e) {
      if (e.code === 'CONFLICT') return response.error(res, 409, 'CONFLICT', e.message);
      if (e.code === 'NOT_FOUND') return response.notFound(res, e.message);
      log.error('video edit', { path: req.path, error: e.message });
      response.badRequest(res, e.message);
    }
  };

  r.get(BASE, handle((id) => service.get(id)));
  r.put(BASE, handle((id, body) => service.save(id, body.revision, body.document)));
  r.post(`${BASE}/sync`, handle((id, body) => service.sync(id, body.revision, { reset: !!body.reset })));
  r.post(`${BASE}/retime`, handle((id, body) => service.retime(id, body.revision)));
  r.get(`${BASE}/waveform`, handle((id) => service.waveforms(id)));

  r.post(`${BASE}/voices`, handle((id, body) => {
    const items = (Array.isArray(body.items) ? body.items : []).filter((x) => x?.id && String(x.text || '').trim()).slice(0, 2000);
    if (!items.length) throw new Error('Không có câu nào để tạo giọng');
    const task = taskService.createTask(db, log, 'video_edit_voices', String(id));
    const speed = Math.min(2, Math.max(0.5, Number(body.speed) || 1));
    service.runVoices(id, task.id, items, speed).catch((e) => taskService.updateTaskError(db, task.id, e.message));
    return { task_id: task.id };
  }));

  r.post(`${BASE}/export`, handle((id, body) => {
    const { task_id } = exporter.start(id, body.revision, { from: body.from, to: body.to });
    return { task_id };
  }));

  r.get(`${BASE}/srt`, handle(async (id, _body, res) => {
    const { document, episode } = await service.get(id);
    res.setHeader('Content-Type', 'application/x-subrip; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="tap-${episode.number || id}.srt"`);
    res.send(buildSrt(document));
  }));

  r.post(`${BASE}/shorten`, handle(async (_id, body) => {
    const text = String(body.text || '').trim().slice(0, 2000);
    if (!text) throw new Error('Câu đang trống, không có gì để rút gọn');
    const seconds = Number(body.seconds) > 0 ? Number(body.seconds) : null;
    const answer = await generateText(db, log, 'text',
      `Rút gọn câu sau${seconds ? ` để đọc vừa trong khoảng ${seconds.toFixed(1)} giây (khoảng ${Math.max(2, Math.round(seconds * 4))} tiếng)` : ''}:\n${text}`,
      'Bạn biên tập lời thoại phim tiếng Việt. Giữ nguyên ý, tên riêng và giọng điệu nhân vật. Chỉ trả về câu đã rút gọn, không giải thích, không đặt trong ngoặc kép.');
    const short = String(answer || '').trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
    if (!short) throw new Error('AI không trả về câu nào, hãy thử lại');
    return { text: short };
  }));

  r.post(`${BASE}/caption`, handle(async (id) => {
    const { document, episode } = await service.get(id);
    const drama = db.prepare('SELECT title FROM dramas WHERE id = ?').get(episode.drama_id);
    const lines = document.cues.map((c) => (c.speaker ? `${c.speaker}: ${c.text}` : c.text)).join('\n').slice(0, 8000);
    const answer = await generateText(db, log, 'text',
      `Phim: ${drama?.title || ''}\nTập ${episode.number || ''}: ${episode.title || ''}\nLời trong tập:\n${lines}`,
      'Viết nội dung đăng mạng xã hội bằng tiếng Việt cho tập phim này: 2 đến 3 câu mở đầu cuốn hút, không tiết lộ kết cục, kèm 5 đến 8 hashtag không dấu. Chỉ trả JSON dạng {"caption": "...", "hashtags": ["..."]}.',
      { json_mode: true });
    const post = safeParseAIJSON(answer, null, log) || {};
    const tags = (Array.isArray(post.hashtags) ? post.hashtags : String(post.hashtags || '').split(/\s+/))
      .map((t) => String(t).replace(/[#\s]/g, '')).filter(Boolean);
    if (!post.caption) throw new Error('AI không trả về nội dung đăng, hãy thử lại');
    return { caption: String(post.caption), hashtags: tags.map((t) => `#${t}`).join(' ') };
  }));
};
