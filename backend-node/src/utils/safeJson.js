// Đồng bộ với Go pkg/utils/json_parser.go SafeParseAIJSON: bỏ markdown, trích JSON, phân tích
let _jsonrepair = null;
try { _jsonrepair = require('jsonrepair').jsonrepair; } catch (_) {}
function extractJsonCandidate(text) {
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{' || text[i] === '[') {
      start = i;
      break;
    }
  }
  if (start === -1) return '';
  const stack = [];
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === '\\') {
        escape = true;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === '{' || c === '[') stack.push(c);
    else if (c === '}' || c === ']') {
      stack.pop();
      if (stack.length === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

/**
 * Khi đầu ra AI bị cắt do max_tokens làm mảng JSON không đầy đủ,
 * thử cứu các phần tử cấp cao nhất đã hoàn thành rồi ghép lại thành mảng JSON hợp lệ.
 * Chỉ xử lý trường hợp cấp cao nhất là mảng ([...{...}...]).
 */
function repairTruncatedJsonArray(str) {
  const trimmed = str.trimStart();
  if (!trimmed.startsWith('[')) return null;

  let depth = 0;
  let inString = false;
  let escape = false;
  let lastCompletePos = -1;

  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed[i];
    if (inString) {
      if (escape) { escape = false; continue; }
      if (c === '\\') { escape = true; continue; }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; continue; }
    if (c === '{' || c === '[') {
      depth++;
    } else if (c === '}' || c === ']') {
      depth--;
      // depth === 1 nghĩa là vừa đóng một phần tử mảng cấp cao nhất (object)
      if (depth === 1) lastCompletePos = i + 1;
      // depth === 0 nghĩa là cả mảng đã đóng bình thường
      if (depth === 0) return trimmed.slice(0, i + 1);
    }
  }

  if (lastCompletePos === -1) return null;
  return trimmed.slice(0, lastCompletePos) + ']';
}

/**
 * Sửa cắt cụt mạnh tay: dùng khi repairTruncatedJsonArray không tìm được phần tử cấp cao nhất hoàn chỉnh nào.
 * Tình huống: điểm cắt rơi đúng trong object đầu tiên (hoặc duy nhất), bộ theo dõi độ sâu không ghi được ranh giới nào.
 * Chiến lược: tìm vị trí } cuối cùng trong chuỗi, cắt tại đó rồi thêm ],
 *       để JSON.parse / jsonrepair thử lại trên đầu vào sạch hơn.
 * Trả null nghĩa là không dựng được chuỗi ứng viên.
 */
function repairByLastBrace(str) {
  const trimmed = str.trimStart();
  if (!trimmed.startsWith('[')) return null;
  const lastBrace = trimmed.lastIndexOf('}');
  if (lastBrace === -1) return null;
  // Cắt tới } cuối cùng, bỏ dấu phẩy thừa ngay sau nếu có, rồi thêm ]
  const cut = trimmed.slice(0, lastBrace + 1).trimEnd().replace(/,\s*$/, '');
  return cut + ']';
}

/**
 * Khi AI trả object bọc (như {"storyboards":[...]}) thay vì mảng trần,
 * lấy phần sau dấu [ đầu tiên nằm ngoài chuỗi làm ứng viên mảng bên trong cho bước sửa cắt cụt.
 * Trả null nghĩa là không tìm thấy mảng bên trong.
 */
function extractWrappedArrayStr(str) {
  const trimmed = str.trimStart();
  if (trimmed.startsWith('[')) return null; // đã là mảng, không cần xử lý
  let inString = false;
  let escape = false;
  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed[i];
    if (inString) {
      if (escape) { escape = false; continue; }
      if (c === '\\') { escape = true; continue; }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; continue; }
    if (c === '[') return trimmed.slice(i); // tìm thấy [ đầu tiên nằm ngoài chuỗi
  }
  return null;
}

/**
 * Xoá ký tự điều khiển thô không hợp lệ trong chuỗi JSON (0x00–0x08, 0x0B, 0x0C, 0x0E–0x1F).
 * Chuẩn JSON yêu cầu ký tự điều khiển phải escape bằng \uXXXX, AI đôi khi xuất thẳng byte thô (như backspace \b / 0x08).
 * Giữ 0x09(\t), 0x0A(\n), 0x0D(\r), chúng phổ biến và hợp lệ trong JSON.
 */
function sanitizeControlChars(str) {
  // eslint-disable-next-line no-control-regex
  return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

/**
 * Escape ký tự xuống dòng thô bên trong giá trị chuỗi JSON thành \n / \r.
 * Lỗi thường gặp ở model AI: trường thoại/mô tả xuất thẳng byte xuống dòng, khiến JSON.parse báo
 * "Unterminated string" hoặc "Bad control character".
 * Hàm dùng máy trạng thái mức ký tự để định vị chính xác bên trong chuỗi và thay thế, không đụng ký tự cấu trúc JSON.
 */
function escapeNewlinesInStrings(str) {
  let result = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (inString) {
      if (escape) { escape = false; result += c; continue; }
      if (c === '\\') { escape = true; result += c; continue; }
      if (c === '"') { inString = false; result += c; continue; }
      if (c === '\n') { result += '\\n'; continue; }
      if (c === '\r') { result += '\\r'; continue; }
      if (c === '\t') { result += '\\t'; continue; }
      result += c;
    } else {
      if (c === '"') inString = true;
      result += c;
    }
  }
  return result;
}

/**
 * Sửa lỗi JSON hay gặp của AI: giá trị chuỗi thiếu dấu ngoặc kép mở (có đóng nhưng không có mở).
 * Tình huống: AI xuất "key": văn bản"  →  phải là "key": "văn bản"
 * Chỉ xử lý khi ký tự đầu của giá trị không phải ký tự mở đầu JSON hợp lệ (" { [ chữ số - t f n).
 */
function fixUnquotedStringValues(str) {
  // Mẫu khớp: hai chấm-khoảng trắng + ký tự mở đầu giá trị không hợp lệ + nội dung bất kỳ (không chứa ngoặc kép/xuống dòng/ngoặc) + ngoặc kép đóng
  // Sau ngoặc kép đóng phải là , } ] hoặc xuống dòng, bảo đảm đúng là ranh giới giá trị
  return str.replace(
    /(:\s*)([^"\s{[\-\d+tfn\r\n][^",\r\n[\]{}]*?)("(?=\s*[,}\]\r\n]))/g,
    '$1"$2$3'
  );
}

/**
 * @param {string} aiResponse
 * @param {object|Array} v - kiểu giá trị mặc định (để biết kiểu trả về mong đợi)
 * @param {object} [log] - logger tuỳ chọn có warn/info; không truyền thì dùng console.warn
 * @param {object} [outMeta] - object metadata đầu ra tuỳ chọn, sau phân tích ghi { truncated: boolean }
 */
function safeParseAIJSON(aiResponse, v, log, outMeta) {
  const _warn = (msg, extra) => {
    if (log && typeof log.warn === 'function') {
      log.warn(msg, extra);
    } else {
      console.warn('[safeParseAIJSON]', msg, extra || '');
    }
  };

  if (!_jsonrepair) {
    _warn('Chưa nạp được jsonrepair, chỉ sửa cấu trúc bị cắt cụt', {});
  }

  if (!aiResponse || typeof aiResponse !== 'string') {
    throw new Error('AI trả về nội dung rỗng');
  }
  let cleaned = sanitizeControlChars(aiResponse).trim()
    .replace(/^```json\s*/gm, '')
    .replace(/^```\s*/gm, '')
    .replace(/```\s*$/gm, '')
    .trim();
  // Tiền xử lý: escape xuống dòng/tab thô trong giá trị chuỗi (model hay mắc, gây "Unterminated string")
  cleaned = escapeNewlinesInStrings(cleaned);
  const jsonStr = extractJsonCandidate(cleaned);
  if (!jsonStr) {
    throw new Error('Không tìm thấy object hoặc mảng JSON hợp lệ trong phản hồi');
  }

  // Ưu tiên thử phân tích đầy đủ (đường bình thường, không hỏng)
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(v)) {
      v.length = 0;
      v.push(...(Array.isArray(parsed) ? parsed : []));
    } else if (v && typeof v === 'object') {
      Object.assign(v, parsed);
    }
    return parsed;
  } catch (err) {
    _warn('AI JSON bị hỏng, thử sửa', { original_error: err.message, text_length: jsonStr.length, text_head: jsonStr.slice(0, 120000) });

    // Chiến lược 0: AI bọc mảng vào object (như {"storyboards":[...]}), và do bị cắt nên object ngoài không đầy đủ.
    // Trích ứng viên mảng bên trong, mọi chiến lược sửa cắt cụt sau được chạy lại trên nó.
    const innerArrayStr = extractWrappedArrayStr(jsonStr);
    if (innerArrayStr) {
      // 0a: sửa cắt cụt mảng bên trong
      const innerRepaired = repairTruncatedJsonArray(innerArrayStr);
      if (innerRepaired && innerRepaired !== innerArrayStr) {
        try {
          const parsed = JSON.parse(innerRepaired);
          const items = Array.isArray(parsed) ? parsed : extractFirstArray(parsed);
          if (items && items.length > 0) {
            _warn('Sửa AI JSON thành công (chiến lược 0a: mở bọc object + sửa cắt cụt)', { rescued_items: items.length, original_len: jsonStr.length });
            if (outMeta) outMeta.truncated = true;
            if (Array.isArray(v)) { v.length = 0; v.push(...items); }
            return items;
          }
        } catch (_) {}
        // 0b: mở bọc + sửa cắt cụt + jsonrepair
        if (_jsonrepair) {
          try {
            const fixed = _jsonrepair(innerRepaired);
            const parsed = JSON.parse(fixed);
            const items = Array.isArray(parsed) ? parsed : extractFirstArray(parsed);
            if (items && items.length > 0) {
              _warn('Sửa AI JSON thành công (chiến lược 0b: mở bọc object + sửa cắt cụt + jsonrepair)', { rescued_items: items.length });
              if (outMeta) outMeta.truncated = true;
              if (Array.isArray(v)) { v.length = 0; v.push(...items); }
              return items;
            }
          } catch (_) {}
        }
      }
      // 0c: cắt mạnh tay (cắt tới } cuối)
      const innerRough = repairByLastBrace(innerArrayStr);
      if (innerRough && innerRough !== innerArrayStr) {
        try {
          const parsed = JSON.parse(innerRough);
          const items = Array.isArray(parsed) ? parsed : extractFirstArray(parsed);
          if (items && items.length > 0) {
            _warn('Sửa AI JSON thành công (chiến lược 0c: mở bọc object + cắt mạnh tay)', { rescued_items: items.length });
            if (outMeta) outMeta.truncated = true;
            if (Array.isArray(v)) { v.length = 0; v.push(...items); }
            return items;
          }
        } catch (_) {}
        // 0d: cắt mạnh tay + jsonrepair
        if (_jsonrepair) {
          try {
            const fixed = _jsonrepair(innerRough);
            const parsed = JSON.parse(fixed);
            const items = Array.isArray(parsed) ? parsed : extractFirstArray(parsed);
            if (items && items.length > 0) {
              _warn('Sửa AI JSON thành công (chiến lược 0d: mở bọc object + cắt mạnh tay + jsonrepair)', { rescued_items: items.length });
              if (outMeta) outMeta.truncated = true;
              if (Array.isArray(v)) { v.length = 0; v.push(...items); }
              return items;
            }
          } catch (_) {}
        }
      }
    }

    // Chiến lược sửa 1: sửa mảng bị cắt (trường hợp max_tokens cắt cụt)
    // Theo dõi độ sâu tìm phần tử cấp cao nhất đã đóng đủ, cắt rồi thêm ]
    const repaired = repairTruncatedJsonArray(jsonStr);
    if (repaired && repaired !== jsonStr) {
      // Chiến lược 1a: phân tích thẳng kết quả sửa cắt cụt
      try {
        const parsed = JSON.parse(repaired);
        _warn('Sửa AI JSON thành công (chiến lược 1a: sửa cắt cụt)', {
          rescued_items: Array.isArray(parsed) ? parsed.length : 1,
          original_len: jsonStr.length,
          repaired_len: repaired.length,
        });
        if (outMeta) outMeta.truncated = true;
        if (Array.isArray(v)) {
          v.length = 0;
          v.push(...(Array.isArray(parsed) ? parsed : []));
        } else if (v && typeof v === 'object') {
          Object.assign(v, parsed);
        }
        return parsed;
      } catch (_) {}

      // Chiến lược 1b: kết quả cắt còn lỗi nhỏ (vd. trường cuối có ký tự lạ), dùng jsonrepair sửa lần cuối
      if (_jsonrepair) {
        try {
          const fixed = _jsonrepair(repaired);
          const parsed = JSON.parse(fixed);
          _warn('Sửa AI JSON thành công (chiến lược 1b: sửa cắt cụt + jsonrepair)', {
            rescued_items: Array.isArray(parsed) ? parsed.length : 1,
            original_len: jsonStr.length,
            repaired_len: repaired.length,
            fixed_len: fixed.length,
          });
          if (outMeta) outMeta.truncated = true;
          if (Array.isArray(v)) {
            v.length = 0;
            v.push(...(Array.isArray(parsed) ? parsed : []));
          } else if (v && typeof v === 'object') {
            Object.assign(v, parsed);
          }
          return parsed;
        } catch (_) {}
      }
    }

    // Chiến lược 1c/1d: cắt mạnh tay — khi repairTruncatedJsonArray không tìm được phần tử cấp cao nhất hoàn chỉnh
    // (điểm cắt rơi đúng trong object đầu tiên), buộc cắt tới } cuối rồi thêm ]
    const roughCut = repairByLastBrace(jsonStr);
    if (roughCut && roughCut !== jsonStr) {
      // Chiến lược 1c: phân tích thẳng kết quả cắt thô
      try {
        const parsed = JSON.parse(roughCut);
        if (Array.isArray(parsed) && parsed.length > 0) {
          _warn('Sửa AI JSON thành công (chiến lược 1c: cắt mạnh tay)', {
            rescued_items: parsed.length,
            original_len: jsonStr.length,
            roughcut_len: roughCut.length,
          });
          if (outMeta) outMeta.truncated = true;
          if (Array.isArray(v)) {
            v.length = 0;
            v.push(...parsed);
          } else if (v && typeof v === 'object') {
            Object.assign(v, parsed);
          }
          return parsed;
        }
      } catch (_) {}

      // Chiến lược 1d: kết quả cắt thô còn lỗi nhỏ, giao jsonrepair sửa lần cuối
      if (_jsonrepair) {
        try {
          const fixed = _jsonrepair(roughCut);
          const parsed = JSON.parse(fixed);
          if (Array.isArray(parsed) && parsed.length > 0) {
            _warn('Sửa AI JSON thành công (chiến lược 1d: cắt mạnh tay + jsonrepair)', {
              rescued_items: parsed.length,
              original_len: jsonStr.length,
              roughcut_len: roughCut.length,
              fixed_len: fixed.length,
            });
            if (outMeta) outMeta.truncated = true;
            if (Array.isArray(v)) {
              v.length = 0;
              v.push(...parsed);
            } else if (v && typeof v === 'object') {
              Object.assign(v, parsed);
            }
            return parsed;
          }
        } catch (_) {}
      }
    }

    // Chiến lược sửa 2: jsonrepair sửa sâu (sửa toàn bộ chuỗi hỏng)
    if (_jsonrepair) {
      // Chiến lược 2a: jsonrepair trực tiếp
      try {
        const fixed = _jsonrepair(jsonStr);
        const parsed = JSON.parse(fixed);
        _warn('Sửa AI JSON thành công (jsonrepair)', {
          rescued_items: Array.isArray(parsed) ? parsed.length : 1,
          original_len: jsonStr.length,
          fixed_len: fixed.length,
        });
        if (Array.isArray(v)) {
          v.length = 0;
          v.push(...(Array.isArray(parsed) ? parsed : []));
        } else if (v && typeof v === 'object') {
          Object.assign(v, parsed);
        }
        return parsed;
      } catch (_) {}

      // Chiến lược 2b: tiền xử lý giá trị trần "có ngoặc đóng nhưng thiếu ngoặc mở", rồi giao jsonrepair
      // Tình huống: AI tạo "key": giá trị"  thay vì  "key": "giá trị"
      try {
        const preFixed = fixUnquotedStringValues(jsonStr);
        if (preFixed !== jsonStr) {
          const fixed2 = _jsonrepair(preFixed);
          const parsed = JSON.parse(fixed2);
          _warn('Sửa AI JSON thành công (tiền xử lý giá trị trần + jsonrepair)', {
            rescued_items: Array.isArray(parsed) ? parsed.length : 1,
            original_len: jsonStr.length,
            fixed_len: fixed2.length,
          });
          if (Array.isArray(v)) {
            v.length = 0;
            v.push(...(Array.isArray(parsed) ? parsed : []));
          } else if (v && typeof v === 'object') {
            Object.assign(v, parsed);
          }
          return parsed;
        }
      } catch (_) {}
    }

    throw new Error('Phân tích JSON thất bại: ' + err.message);
  }
}

/**
 * Trích mảng từ kết quả safeParseAIJSON.
 * Tương thích ba dạng AI thường trả:
 *   1. Mảng trực tiếp [...]
 *   2. Object bọc {"scenes":[...]} / {"data":[...]} / {"  ":[...]} (key bất kỳ, kể cả key trắng)
 *   3. Trả null nghĩa là không tìm thấy
 */
function extractFirstArray(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    for (const key of Object.keys(parsed)) {
      if (Array.isArray(parsed[key])) return parsed[key];
    }
  }
  return null;
}

module.exports = { safeParseAIJSON, extractJsonCandidate, repairTruncatedJsonArray, repairByLastBrace, extractFirstArray, escapeNewlinesInStrings, extractWrappedArrayStr, _jsonrepair };
