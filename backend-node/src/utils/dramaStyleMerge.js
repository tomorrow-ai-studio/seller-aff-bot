'use strict';

const { resolveStylePreset } = require('../constants/generationStylePresets');

/**
 * Đọc phong cách từ dòng phim: ưu tiên prompt đầy đủ do giao diện ghi trong metadata (khớp styleOptions),
 * không có thì dùng dramas.style (nếu là value của tuỳ chọn thì mở rộng thành prompt đầy đủ như styleOptions của frontweb).
 */

function parseDramaMetadata(dramaRow) {
  if (!dramaRow?.metadata) return {};
  try {
    return typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
  } catch (_) {
    return {};
  }
}

function styleFieldsFromDramaRow(dramaRow) {
  if (!dramaRow) return { zh: '', en: '', legacy: '' };
  const meta = parseDramaMetadata(dramaRow);
  const zh = meta.style_prompt_zh != null ? String(meta.style_prompt_zh).trim() : '';
  const en = meta.style_prompt_en != null ? String(meta.style_prompt_en).trim() : '';
  const legacy = dramaRow.style != null ? String(dramaRow.style).trim() : '';
  return { zh, en, legacy };
}

/**
 * Nếu chỉ có default_style và là value dropdown (vd cartoon) thì mở rộng thành mô tả zh/en; đã có zh/en thì giữ.
 */
function expandStyleSlotIfPresetKey(styleObj) {
  if (!styleObj || typeof styleObj !== 'object') return styleObj;
  const o = { ...styleObj };
  const zh = (o.default_style_zh || '').toString().trim();
  const en = (o.default_style_en || '').toString().trim();
  if (zh || en) return o;
  const d = (o.default_style || '').toString().trim();
  if (!d) return o;
  const preset = resolveStylePreset(d);
  if (!preset) return o;
  o.default_style_zh = preset.zh;
  o.default_style_en = preset.en;
  o.default_style = preset.en || preset.zh;
  return o;
}

/**
 * Gộp phong cách của phim vào cfg.style (không sửa đối tượng ngoài tham chiếu cfg)
 * @param {object} cfg
 * @param {{ style?: string, metadata?: string|object }|null|undefined} dramaRow
 */
function mergeCfgStyleWithDrama(cfg, dramaRow) {
  const { zh, en, legacy } = styleFieldsFromDramaRow(dramaRow);
  const base = { ...(cfg?.style || {}) };
  const hasMeta = !!(zh || en);
  if (hasMeta) {
    if (zh) base.default_style_zh = zh;
    else delete base.default_style_zh;
    if (en) base.default_style_en = en;
    else delete base.default_style_en;
    base.default_style = en || zh;
  } else if (legacy) {
    const preset = resolveStylePreset(legacy);
    if (preset) {
      base.default_style_zh = preset.zh;
      base.default_style_en = preset.en;
      base.default_style = preset.en || preset.zh;
    } else if (legacy === 'custom') {
      // style=custom mà metadata không có mô tả: đừng chèn mã ngắn làm phong cách
    } else {
      // Văn bản tuỳ chỉnh: ghi vào cả hai ô ngôn ngữ, tránh tầng sau chỉ đọc được nửa khoá
      base.default_style_zh = legacy;
      base.default_style_en = legacy;
      base.default_style = legacy;
    }
  }
  const style = expandStyleSlotIfPresetKey(base);
  // Ô zh nay chứa mô tả tiếng Việt: có bản tiếng Anh thì chỉ gửi bản tiếng Anh cho model ảnh/video
  if (style.default_style_en && style.default_style_zh !== style.default_style_en) delete style.default_style_zh;
  return { ...cfg, style };
}

/**
 * Lưu phân cảnh khi stream...: tham số yêu cầu ưu tiên, rồi metadata/legacy của phim, cuối cùng là realistic
 */
function resolvedStreamStyleFromDrama(styleParam, dramaRow) {
  const s = (styleParam && String(styleParam).trim()) || '';
  if (s && s !== 'custom') {
    const p = resolveStylePreset(s);
    return p ? (p.en || p.zh) : s;
  }
  const { zh, en, legacy } = styleFieldsFromDramaRow(dramaRow);
  if (en || zh) return en || zh;
  if (legacy && legacy !== 'custom') {
    const p = resolveStylePreset(legacy);
    return p ? (p.en || p.zh) : legacy;
  }
  return 'realistic';
}

/** Phong cách phim bằng tiếng Việt cho dòng "Phong cách và thể loại hình ảnh:" của prompt toàn năng; phim chưa có phong cách thì ''. */
function filmStyleForLine(dramaRow) {
  const { zh, en, legacy } = styleFieldsFromDramaRow(dramaRow);
  const key = legacy === 'custom' ? '' : legacy;
  const text = zh || (!en && resolveStylePreset(key)?.zh) || en || key;
  return text.replace(/\s+/g, ' ').replace(/^phong cách\s+/i, '').replace(/[.,;\s]+$/, '');
}

/** Model ảnh bám theo phần đầu prompt: đặt phong cách lên trước để không bị lời tả ánh sáng lấn át. */
function withStyleFirst(prompt, style) {
  const s = String(style || '').trim();
  return !s || prompt.startsWith(s) ? prompt : `${s}. ${prompt}`;
}

module.exports = {
  filmStyleForLine,
  withStyleFirst,
  mergeCfgStyleWithDrama,
  styleFieldsFromDramaRow,
  resolvedStreamStyleFromDrama,
  parseDramaMetadata,
};
