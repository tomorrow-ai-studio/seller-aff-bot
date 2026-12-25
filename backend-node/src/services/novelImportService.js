/**
 * Dịch vụ nhập chương tiểu thuyết/văn bản dài
 * Chức năng: tải nội dung txt/docx → AI nhận diện chia chương → tự điền kịch bản từng tập
 */
const aiClient = require('./aiClient');
const { safeParseAIJSON } = require('../utils/safeJson');

/**
 * Phát hiện chương đơn giản (không gọi AI, theo quy tắc)
 * Nhận diện các định dạng tiêu đề chương thường gặp
 */
function detectChaptersByRules(text) {
  const lines = text.split(/\r?\n/);
  const chapterPatterns = [
    /^Chapter\s+\d+/i,
    /^CHAPTER\s+\d+/,
    /^\d+[\.\u3001]\s*.{2,20}$/,
    /^\u3010.{1,30}\u3011$/,
    /^\u300c.{1,30}\u300d$/,
    /^(?:chương|hồi|phần|tiết)\s+(?:\d+|[IVXLCDM]+)(?!\p{L})/iu,
  ];
  const chapters = [];
  let currentStart = 0;
  let currentTitle = 'Mở đầu';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim().normalize('NFC');
    if (!line) continue;
    const isChapter = chapterPatterns.some((p) => p.test(line));
    if (isChapter) {
      if (i > currentStart) {
        const content = lines.slice(currentStart, i).join('\n').trim();
        if (content.length > 20) {
          chapters.push({ title: currentTitle, content });
        }
      }
      currentTitle = line;
      currentStart = i + 1;
    }
  }
  // Chương cuối
  const lastContent = lines.slice(currentStart).join('\n').trim();
  if (lastContent.length > 20) {
    chapters.push({ title: currentTitle, content: lastContent });
  }
  return chapters;
}

/**
 * Dùng AI tóm nội dung chương thành dạng kịch bản
 */
async function summarizeChapterToScript(db, log, chapterTitle, chapterContent, dramaTitle) {
  const maxLen = 2000;
  const truncated = chapterContent.length > maxLen ? chapterContent.slice(0, maxLen) + '...' : chapterContent;
  const userPrompt = `Tên tiểu thuyết: ${dramaTitle || 'không rõ'}
Tiêu đề chương: ${chapterTitle}

Nguyên văn chương (một phần):
${truncated}

Hãy chuyển thể nội dung chương trên thành kịch bản phim ngắn, gồm: mô tả bối cảnh, thoại nhân vật, chỉ dẫn hành động. Xuất văn bản thuần tiếng Việt (thoại và lời dẫn đều bằng tiếng Việt), không cần định dạng JSON, độ dài 200-500 từ.`;

  try {
    const result = await aiClient.generateText(db, log, 'text', userPrompt, null, {
      scene_key: 'novel_import',
      max_tokens: 800,
      temperature: 0.7,
    });
    return result || chapterContent.slice(0, 500);
  } catch (err) {
    log.warn('[Nhập tiểu thuyết] AI chuyển thể chương thất bại, dùng nguyên văn đã cắt', { error: err.message });
    return chapterContent.slice(0, 500);
  }
}

/**
 * Điểm vào chính: phân tích văn bản tiểu thuyết, trả về danh sách chương
 * @returns {{ chapters: Array<{title, content, script}> }}
 */
async function importNovel(db, log, { text, title, maxChapters, aiSummarize }) {
  if (!text || !text.trim()) throw new Error('Nội dung tiểu thuyết không được để trống');

  const chapters = detectChaptersByRules(text);
  if (chapters.length === 0) {
    // Không phát hiện chương, coi toàn bộ văn bản là một chương
    chapters.push({ title: title || 'Tập 1', content: text.trim() });
  }

  const limit = Math.min(maxChapters || 20, chapters.length);
  const result = [];

  for (let i = 0; i < limit; i++) {
    const ch = chapters[i];
    let script = ch.content;
    if (aiSummarize) {
      script = await summarizeChapterToScript(db, log, ch.title, ch.content, title);
    }
    result.push({
      index: i + 1,
      title: ch.title,
      content: ch.content.slice(0, 300),
      script,
    });
  }

  return { chapters: result, total: chapters.length };
}

module.exports = { importNovel, detectChaptersByRules };
