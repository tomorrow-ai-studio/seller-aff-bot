/**
 * Hậu xử lý prompt khung đầu/cuối: cấm tự bịa ngoại hình, loại nhân vật chưa được chọn, dọn mô tả thiết lập nhân vật trong câu tả bối cảnh.
 * Mọi mẫu so khớp viết cho tiếng Việt và tiếng Anh.
 */

const STEP_KEYS = {
  NORMALIZE: 'normalize_appearance',
  UNLISTED: 'unlisted_character',
  ORPHAN: 'orphan_position',
  SCENE: 'scene_appearance',
  MODERN_PROP_BOILERPLATE: 'modern_prop_boilerplate',
  PUNCT: 'cleanup_punctuation',
};

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Biểu thức khớp tên nhân vật; tên không phải chữ Hán phải đứng ở đầu từ để "An" không khớp trong "Lan" */
function namePattern(name) {
  const esc = escapeRegExp(name);
  return /\p{Script=Han}/u.test(name) ? esc : `(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`;
}

/** Lấy tên nhân vật từ dòng mỏ neo nhân vật */
function parseCharacterNameFromAnchorLine(line) {
  const s = String(line || '').trim().normalize('NFC');
  if (!s) return null;
  const en = s.match(/^Character:\s*([^;]+)/i);
  if (en) return en[1].trim();
  const zh = s.match(/^([\u4e00-\u9fa5·]{1,10})/);
  if (zh) return zh[1].trim();
  // Tên tiếng Việt / Latin: "Tên (...)" hoặc chỉ có tên
  const vi = s.match(/^([\p{L}\p{M}\p{N} .·'’_-]{1,40}?)\s*(?:[\uff08(]|$)/u);
  if (vi) return vi[1].trim() || null;
  return null;
}

function parseNamesFromAnchorLines(anchorLines) {
  const names = [];
  for (const line of anchorLines || []) {
    const n = parseCharacterNameFromAnchorLine(line);
    if (n && !names.includes(n)) names.push(n);
  }
  return names;
}

function isReferenceAppearanceParen(inner) {
  const t = String(inner || '').trim();
  return /ảnh tham chiếu|reference\s*image/i.test(t);
}

const REFERENCE_APPEARANCE = 'hình tượng nhân vật trong ảnh tham chiếu';

/** Thống nhất mô tả ngoại hình trong ngoặc của nhân vật được phép thành "hình tượng nhân vật trong ảnh tham chiếu" */
function normalizeAllowedCharacterAppearance(text, allowedNames) {
  const hits = [];
  let out = String(text || '');
  for (const name of allowedNames || []) {
    if (!name) continue;
    const pat = namePattern(name);
    const replacement = `${name} (${REFERENCE_APPEARANCE})`;
    const replacer = (match, inner) => {
      if (isReferenceAppearanceParen(inner)) return match;
      hits.push({ name, removed_appearance: inner.slice(0, 120) });
      return replacement;
    };
    out = out.replace(new RegExp(`${pat}\\s*\uff08([^\uff09]*)\uff09`, 'gu'), replacer);
    out = out.replace(new RegExp(`${pat}\\s*\\(([^)]*)\\)`, 'gu'), replacer);
    out = out.replace(
      new RegExp(`${pat}\\s*\\(\\s*use appearance from reference image\\s*\\)`, 'giu'),
      replacement
    );
  }
  return { text: out, hits };
}

/** Loại toàn bộ đoạn mô tả các nhân vật khác của kịch bản trong prompt của phân cảnh này */
function stripUnlistedCharacterClauses(text, allowedNames, allDramaNames) {
  const allowed = new Set(allowedNames || []);
  const candidates = [...new Set([...(allDramaNames || []), ...(allowedNames || [])])];
  const hits = [];
  let out = String(text || '');

  for (const name of candidates) {
    if (!name || allowed.has(name)) continue;
    const pat = namePattern(name);
    const before = out;
    out = out.replace(new RegExp(`[\uff0c,]?\\s*${pat}\\s*(?:\uff08[^\uff09]*\uff09|\\([^)]*\\))`, 'gu'), '');
    out = out.replace(
      new RegExp(`[\uff0c,]?\\s*${pat}\\s+(?:nằm ở|ở vị trí|đang đứng|đứng|đang ngồi|ngồi|biểu cảm|vẻ mặt|ánh mắt|hướng về|đối diện|quay lưng)(?!\\p{L})[^\uff0c,\u3002.;\\n]*`, 'giu'),
      ''
    );
    if (out !== before) hits.push({ name });
  }

  return { text: out, hits };
}

/** Mảnh mô tả ngoại hình hay gặp trong câu tả bối cảnh/môi trường (không kèm tên nhân vật) */
const SCENE_APPEARANCE_FRAGMENTS = [
  // Tiếng Việt: \b không dùng được với chữ có dấu nên chặn biên bằng \p{L}
  /(?<!\p{L})(?:gương mặt|khuôn mặt|nét mặt|đường nét khuôn mặt|đường nét gương mặt|đôi mày|lông mày|mày mắt)(?!\p{L})(?:[ \t]+[\p{L}\p{M}]+){0,6}/giu,
  /(?<!\p{L})(?:cau mày|nhíu mày)(?!\p{L})(?:[ \t]+nhẹ)?/giu,
  /(?<!\p{L})(?:ánh mắt|đôi mắt)(?!\p{L})(?:[ \t]+[\p{L}\p{M}]+){0,5}/giu,
  /(?<!\p{L})(?:mái tóc|tóc dài|tóc ngắn|tóc búi|búi tóc|tóc buộc|tóc đuôi ngựa|đuôi ngựa|màu tóc)(?!\p{L})(?:[ \t]+[\p{L}\p{M}]+){0,6}/giu,
  /(?<!\p{L})(?:làn da|chất da|kết cấu da)(?!\p{L})(?:[ \t]+[\p{L}\p{M}]+){0,5}/giu,
  /(?<!\p{L})lỗ chân lông(?:[ \t]+[\p{L}\p{M}]+){0,3}/giu,
  /hair\s+(style|color|length)[^,\uff0c.]*/gi,
  /facial\s+features[^,\uff0c.]*/gi,
  /face\s+shape[^,\uff0c.]*/gi,
];

function stripSceneAppearanceFragments(text) {
  const hits = [];
  let out = String(text || '');
  const sceneSegRe = /((?<!\p{L})(?:Bối cảnh là|Môi trường|Hậu cảnh|Phông nền)(?!\p{L})[^\uff0c,\u3002.\n]{0,80})/giu;
  out = out.replace(sceneSegRe, (seg) => {
    let s = seg;
    let fragmentCount = 0;
    for (const re of SCENE_APPEARANCE_FRAGMENTS) {
      const reCopy = new RegExp(re.source, re.flags);
      s = s.replace(reCopy, (m) => {
        fragmentCount += 1;
        return '';
      });
    }
    const cleaned = s.replace(/([\uff0c,])(?:\s*[\uff0c,])+/g, '$1').replace(/^[\uff0c,\s]+|[\uff0c,\s]+$/g, '');
    if (fragmentCount > 0) {
      hits.push({ scene_segment_preview: seg.slice(0, 80), fragments_removed: fragmentCount });
    }
    return cleaned;
  });
  return { text: out, hits };
}

/** Sau khi xoá nhân vật không xuất hiện có thể còn sót câu vị trí không có chủ ngữ, ví dụ ", nằm ở bên phải khung hình" */
function stripOrphanPositionClauses(text) {
  const hits = [];
  const re = /[\uff0c,]\s*((?:nằm|đứng|ngồi) ở [^\uff0c,\u3002.\n]{0,60}khung hình[^\uff0c,\u3002.\n]*)/giu;
  const out = String(text || '').replace(re, (full, clause, offset, str) => {
    const before = str.slice(Math.max(0, offset - 100), offset);
    if (/reference image\)|hình tượng nhân vật[^()\uff08\uff09]*[)\uff09]/i.test(before)) return full;
    hits.push({ removed_clause: clause });
    return '';
  });
  return { text: out, hits };
}

/** Câu sáo về kích thước đạo cụ nội thất hiện đại do mẫu khung đầu/cuối bản cũ chèn vào (bị chép cả sang phân cảnh cổ trang, cần loại bỏ) */
const MODERN_PROP_BOILERPLATE_PATTERNS = [
  /(?:điện thoại thông minh|smartphone)(?:\/máy tính bảng)?[^\uff0c,\u3002.\n]*\d[\d.\-–—]*\s*inch[^\uff0c,\u3002.\n]*/giu,
  /sách (?:và|,) điều khiển(?: từ xa)? (?:đều )?(?:là |có )?kích thước[^\uff0c,\u3002.\n]*/giu,
  /(?:chiếm )?tỷ lệ chiều cao khung hình[^\uff0c,\u3002\n]*?\d[\d.\-–—]*\s*%/giu,
  /đặt (?:nằm )?phẳng trên (?:mặt )?bàn trà[^\uff0c,\u3002.\n]*/giu,
  /(?:chiều cao bàn trà|bàn trà cao)(?: khoảng)? \d+\s*cm/giu,
];

function stripModernPropBoilerplate(text) {
  const hits = [];
  let out = String(text || '');
  for (const re of MODERN_PROP_BOILERPLATE_PATTERNS) {
    const reCopy = new RegExp(re.source, re.flags);
    out = out.replace(reCopy, (match) => {
      hits.push({ removed: match.slice(0, 120) });
      return '';
    });
  }
  return { text: out, hits };
}

function cleanupPunctuation(text) {
  return String(text || '')
    .replace(/([\uff0c,])(?:\s*[\uff0c,])+/g, '$1')
    .replace(/^[\uff0c,\s]+|[\uff0c,\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function recordStep(report, stepKey, before, after, hits) {
  const changed = before !== after;
  const removedChars = Math.max(0, before.length - after.length);
  const entry = {
    step: stepKey,
    changed,
    hit_count: Array.isArray(hits) ? hits.length : 0,
    removed_chars: changed ? removedChars : 0,
    hits: Array.isArray(hits) && hits.length ? hits.slice(0, 8) : undefined,
  };
  report.steps.push(entry);
  if (changed) {
    report.changed_steps.push(stepKey);
    report.removed_chars_by_step[stepKey] = removedChars;
  }
  return entry;
}

function buildPrimaryIssue(report) {
  let primary = null;
  let bestScore = 0;
  for (const step of report.steps) {
    if (!step.changed) continue;
    // Khi thay thế cùng độ dài (vd. ngoại hình → ảnh tham chiếu), removed_chars có thể bằng 0 nên tính thêm trọng số hit_count
    const score = step.removed_chars * 10 + step.hit_count;
    if (score > bestScore) {
      bestScore = score;
      primary = step.step;
    }
  }
  return primary;
}

function logSanitizeReport(log, report, ctx) {
  if (!log || typeof log.info !== 'function') return;

  const base = {
    ...ctx,
    allowed_characters: report.allowed_names,
    original_len: report.original_len,
    final_len: report.final_len,
    total_removed_chars: report.total_removed_chars,
    changed: report.changed,
    changed_steps: report.changed_steps,
    removed_chars_by_step: report.removed_chars_by_step,
    primary_issue_step: report.primary_issue_step,
  };

  for (const step of report.steps) {
    if (!step.changed) continue;
    log.info(`[Làm sạch prompt khung hình] Bước có tác động · ${step.step}`, {
      ...base,
      hit_count: step.hit_count,
      removed_chars: step.removed_chars,
      hits: step.hits,
    });
  }

  if (report.changed) {
    log.info('[Làm sạch prompt khung hình] Tổng hợp (để thống kê loại lỗi nhiều nhất)', {
      ...base,
      step_ranking: report.steps
        .filter((s) => s.changed)
        .map((s) => ({
          step: s.step,
          removed_chars: s.removed_chars,
          hit_count: s.hit_count,
          score: s.removed_chars * 10 + s.hit_count,
        }))
        .sort((a, b) => b.score - a.score),
      prompt_before_preview: report.prompt_before_preview,
      prompt_after_preview: report.prompt_after_preview,
    });
  } else {
    log.info('[Làm sạch prompt khung hình] Không cần sửa', base);
  }
}

/**
 * @param {string} prompt
 * @param {string[]} allowedNames - nhân vật được chọn cho phân cảnh này
 * @param {string[]} allDramaNames - tên mọi nhân vật của phim (để loại nhân vật không xuất hiện)
 * @param {object} [opts] - { log, source, storyboard_id, frame_kind, image_gen_id, returnReport }
 * @returns {string|{ prompt: string, report: object }}
 */
function sanitizeFramePrompt(prompt, allowedNames, allDramaNames, opts = {}) {
  if (!prompt || typeof prompt !== 'string') return prompt;

  const original = prompt.normalize('NFC');
  const report = {
    allowed_names: allowedNames || [],
    original_len: original.length,
    final_len: 0,
    total_removed_chars: 0,
    changed: false,
    changed_steps: [],
    removed_chars_by_step: {},
    steps: [],
    primary_issue_step: null,
    prompt_before_preview: original.slice(0, 200),
    prompt_after_preview: '',
  };

  let text = original;

  const n1 = normalizeAllowedCharacterAppearance(text, allowedNames);
  recordStep(report, STEP_KEYS.NORMALIZE, text, n1.text, n1.hits);
  text = n1.text;

  const n2 = stripUnlistedCharacterClauses(text, allowedNames, allDramaNames);
  recordStep(report, STEP_KEYS.UNLISTED, text, n2.text, n2.hits);
  text = n2.text;

  const n3 = stripOrphanPositionClauses(text);
  recordStep(report, STEP_KEYS.ORPHAN, text, n3.text, n3.hits);
  text = n3.text;

  const n4 = stripSceneAppearanceFragments(text);
  recordStep(report, STEP_KEYS.SCENE, text, n4.text, n4.hits);
  text = n4.text;

  const n5 = stripModernPropBoilerplate(text);
  recordStep(report, STEP_KEYS.MODERN_PROP_BOILERPLATE, text, n5.text, n5.hits);
  text = n5.text;

  const beforePunct = text;
  text = cleanupPunctuation(text);
  recordStep(report, STEP_KEYS.PUNCT, beforePunct, text, beforePunct !== text ? [{ punctuation_cleanup: true }] : []);

  report.final_len = text.length;
  report.total_removed_chars = Math.max(0, report.original_len - report.final_len);
  report.changed = text !== original;
  report.primary_issue_step = buildPrimaryIssue(report);
  report.prompt_after_preview = text.slice(0, 200);

  const ctx = {
    source: opts.source || 'unknown',
    storyboard_id: opts.storyboard_id,
    frame_kind: opts.frame_kind,
    image_gen_id: opts.image_gen_id,
  };
  logSanitizeReport(opts.log, report, ctx);

  if (opts.returnReport) {
    return { prompt: text, report };
  }
  return text;
}

module.exports = {
  parseCharacterNameFromAnchorLine,
  parseNamesFromAnchorLines,
  sanitizeFramePrompt,
  STEP_KEYS,
};
