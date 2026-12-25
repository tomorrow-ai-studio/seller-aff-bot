const { safeParseAIJSON, extractFirstArray } = require('../utils/safeJson');

const SYSTEM = 'Bạn viết lời thuyết minh tiếng Việt cho phim hoạt hình kể chuyện. Giọng kể tự nhiên, liền mạch từ cảnh này sang cảnh khác; lời thoại của nhân vật được kể lại trong lời dẫn. Chỉ trả về JSON dạng [{"so": số cảnh, "loi": "lời thuyết minh"}], không thêm gì khác.';

/** Người đọc nói khoảng 3 tiếng mỗi giây: giới hạn để giọng không bị tăng tốc khi ghép */
const maxWords = (duration) => Math.max(4, Math.floor((Number(duration) || 5) * 3));

function buildPrompt(rows) {
  const lines = rows.map((r) => {
    const parts = [r.title, r.description, r.action, r.result].filter(Boolean).join('. ');
    const head = `Cảnh ${r.storyboard_number}`;
    if (r.narration) return `${head} (đã có lời, không viết lại): ${r.narration}`;
    return `${head} (cần viết, tối đa ${maxWords(r.duration)} tiếng): ${parts}${r.dialogue ? ` | Lời thoại: ${r.dialogue}` : ''}`;
  });
  return `Các phân cảnh theo thứ tự:\n${lines.join('\n')}\n\nViết lời cho mọi cảnh "cần viết".`;
}

function defaultGenerate(db, log) {
  return (userPrompt, systemPrompt) =>
    require('./aiClient').generateText(db, log, 'text', userPrompt, systemPrompt, { temperature: 0.7, max_tokens: 8000 });
}

/** Viết lời thuyết minh cho các phân cảnh còn trống của một tập; không đụng tới ảnh, video hay lời đã có */
async function fillEpisodeNarration(db, log, episodeId, { generate } = {}) {
  const rows = db.prepare(
    `SELECT id, storyboard_number, title, description, action, result, dialogue, narration, duration
     FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number, id`
  ).all(Number(episodeId));
  if (rows.length === 0) throw new Error('Tập này chưa có phân cảnh');
  const rowsToWrite = rows.filter((r) => !String(r.narration || '').trim());
  if (rowsToWrite.length === 0) return { total: rows.length, written: 0, missing: 0 };

  const answer = await (generate || defaultGenerate(db, log))(buildPrompt(rows), SYSTEM);
  let items = [];
  try {
    items = extractFirstArray(safeParseAIJSON(answer, log)) || [];
  } catch (e) {
    log.warn('narration: AI trả nội dung không phải JSON', { error: e.message });
  }
  const byNumber = new Map(items.map((x) => [Number(x?.so), String(x?.loi || '').trim()]));
  // Kiểm tra narration còn trống ngay lúc ghi: người dùng có thể vừa tự gõ trong khi chờ AI
  const update = db.prepare(
    "UPDATE storyboards SET narration = ?, updated_at = ? WHERE id = ? AND COALESCE(TRIM(narration), '') = ''"
  );
  const now = new Date().toISOString();
  let written = 0;
  for (const r of rowsToWrite) {
    const text = byNumber.get(Number(r.storyboard_number));
    if (text) written += update.run(text, now, r.id).changes;
  }
  if (written === 0) throw new Error('AI không trả về lời thuyết minh đọc được, hãy thử lại');
  return { total: rows.length, written, missing: rowsToWrite.length - written };
}

/** Chạy ngay sau khi tạo phân cảnh: AI hay bỏ sót lời dẫn nên viết bù, tối đa 3 lượt; lỗi chỉ ghi log */
async function fillNarrationAfterGeneration(db, log, episodeId, includeNarration, options) {
  if (String(includeNarration) !== 'true' && includeNarration !== 1) return;
  try {
    for (let round = 0; round < 3; round++) {
      const { missing } = await fillEpisodeNarration(db, log, episodeId, options);
      if (!missing) return;
    }
  } catch (e) {
    log.warn('narration: viết bù sau khi tạo phân cảnh thất bại', { episode_id: episodeId, error: e.message });
  }
}

module.exports = { fillEpisodeNarration, fillNarrationAfterGeneration };
