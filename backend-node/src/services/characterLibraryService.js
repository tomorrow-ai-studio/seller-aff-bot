// Thư viện nhân vật: đồng bộ với Go character_library_service
const path = require('path');
const crypto = require('crypto');
const imageClient = require('./imageClient');
const { aspectRatioToSize } = require('./imageService');
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');
const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
const jimengMaterialHubService = require('./jimengMaterialHubService');
const modelArkAssetConfigService = require('./modelArkAssetConfigService');
const uploadService = require('./uploadService');
const seedance2AssetGuards = require('../utils/seedance2AssetGuards');
const {
  appendSourceIdFilters,
  findExistingLibraryItem,
  insertLibraryItem,
  normalizeSourceId,
  updateLibraryItem: updateExistingLibraryItem,
} = require('./libraryDedup');

function applyStyleOverrideToCfg(cfg, styleOverride) {
  const o = (styleOverride || '').toString().trim();
  if (!o) return cfg;
  return {
    ...cfg,
    style: {
      ...(cfg?.style || {}),
      default_style_zh: o,
      default_style_en: o,
      default_style: o,
    },
  };
}

function appendPrompt(base, extra) {
  const add = (extra || '').toString().trim();
  if (!add) return base;
  const current = (base || '').toString().trim();
  if (!current) return add;
  const lowerCurrent = current.toLowerCase();
  const lowerAdd = add.toLowerCase();
  if (lowerCurrent.includes(lowerAdd)) return current;
  return current + ', ' + add;
}

function generateCharacterImage(db, log, cfg, characterId, modelName, style) {
  const charRow = db.prepare(
    'SELECT id, drama_id, name, appearance, description, negative_prompt FROM characters WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };

  let effectiveCfg = { ...cfg, style: { ...(cfg?.style || {}) } };
  try {
    const meta = drama.metadata ? (typeof drama.metadata === 'string' ? JSON.parse(drama.metadata) : drama.metadata) : null;
    if (meta && meta.aspect_ratio) {
      effectiveCfg.style.default_image_ratio = meta.aspect_ratio;
    }
  } catch (_) {}
  effectiveCfg = mergeCfgStyleWithDrama(effectiveCfg, drama);
  effectiveCfg = applyStyleOverrideToCfg(effectiveCfg, style);

  let prompt = '';
  if (charRow.appearance && String(charRow.appearance).trim()) {
    prompt = String(charRow.appearance);
  } else if (charRow.description && String(charRow.description).trim()) {
    prompt = String(charRow.description);
  } else {
    prompt = charRow.name || '';
  }
  const styleForImage = (effectiveCfg?.style?.default_style_en || effectiveCfg?.style?.default_style || '').trim();
  prompt = appendPrompt(prompt, styleForImage);
  if (!(style && String(style).trim())) {
    prompt = appendPrompt(prompt, effectiveCfg?.style?.default_role_style || '');
  }
  const ratioText = effectiveCfg?.style?.default_role_ratio
    ? String(effectiveCfg.style.default_role_ratio)
    : (effectiveCfg?.style?.default_image_ratio ? 'image ratio: ' + effectiveCfg.style.default_image_ratio : '');
  prompt = appendPrompt(prompt, ratioText);
  // Tính kích thước ảnh động theo aspect_ratio của dự án, mặc định 1920x1920
  let imageSize = null;
  try {
    const meta = drama.metadata ? (typeof drama.metadata === 'string' ? JSON.parse(drama.metadata) : drama.metadata) : null;
    if (meta && meta.aspect_ratio) imageSize = aspectRatioToSize(meta.aspect_ratio);
  } catch (_) {}
  imageSize = imageSize || '1920x1920';
  const userNeg = imageClient.resolveAssetUserNegativeForApi(modelName, charRow.negative_prompt);
  const imageGen = imageClient.createAndGenerateImage(db, log, {
    drama_id: charRow.drama_id,
    character_id: charRow.id,
    prompt,
    model: modelName || undefined,
    size: imageSize,
    quality: 'standard',
    provider: 'openai',
    user_negative_prompt: userNeg || undefined,
  });
  return { ok: true, image_generation: imageGen };
}

function listLibraryItems(db, query) {
  let sql = 'FROM character_libraries WHERE deleted_at IS NULL';
  const params = [];
  if (query.global === '1' || query.global === 1) {
    // Chỉ thư viện tài nguyên toàn cục (drama_id IS NULL)
    sql += ' AND drama_id IS NULL';
  } else if (query.drama_id != null && query.drama_id !== '') {
    // Thư viện tài nguyên của phim này
    sql += ' AND drama_id = ?';
    params.push(Number(query.drama_id));
  }
  if (query.category) {
    sql += ' AND category = ?';
    params.push(query.category);
  }
  if (query.source_type) {
    sql += ' AND source_type = ?';
    params.push(query.source_type);
  }
  sql = appendSourceIdFilters(query, sql, params);
  if (query.keyword) {
    sql += ' AND (name LIKE ? OR description LIKE ?)';
    const k = '%' + query.keyword + '%';
    params.push(k, k);
  }
  const countRow = db.prepare('SELECT COUNT(*) as total ' + sql).get(...params);
  const total = countRow.total || 0;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.page_size, 10) || 20));
  const offset = (page - 1) * pageSize;
  const rows = db.prepare('SELECT * ' + sql + ' ORDER BY created_at DESC LIMIT ? OFFSET ?').all(...params, pageSize, offset);
  return { items: rows.map(rowToItem), total, page, pageSize };
}

function createLibraryItem(db, log, req) {
  const now = new Date().toISOString();
  const sourceType = req.source_type || 'generated';
  const info = insertLibraryItem(db, 'character_libraries', {
    drama_id: req.drama_id ?? null,
    name: req.name || '',
    category: req.category ?? null,
    image_url: req.image_url || '',
    local_path: req.local_path ?? null,
    description: req.description ?? null,
    tags: req.tags ?? null,
    source_type: sourceType,
    source_id: normalizeSourceId(req.source_id) || null,
    created_at: now,
    updated_at: now,
  });
  log.info('Library item created', { item_id: info.lastInsertRowid });
  return getLibraryItem(db, String(info.lastInsertRowid));
}

function getLibraryItem(db, id) {
  const row = db.prepare('SELECT * FROM character_libraries WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  return row ? rowToItem(row) : null;
}

function updateLibraryItem(db, log, id, req) {
  const row = db.prepare('SELECT id FROM character_libraries WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  if (!row) return null;
  const updates = [];
  const params = [];
  if (req.name != null) { updates.push('name = ?'); params.push(req.name); }
  if (req.category != null) { updates.push('category = ?'); params.push(req.category); }
  if (req.description != null) { updates.push('description = ?'); params.push(req.description); }
  if (req.tags != null) { updates.push('tags = ?'); params.push(req.tags); }
  if (req.image_url != null) { updates.push('image_url = ?'); params.push(req.image_url); }
  if (req.local_path != null) { updates.push('local_path = ?'); params.push(req.local_path); }
  if (req.source_type != null) { updates.push('source_type = ?'); params.push(req.source_type); }
  if (req.source_id != null) { updates.push('source_id = ?'); params.push(normalizeSourceId(req.source_id)); }
  if (updates.length === 0) return getLibraryItem(db, id);
  params.push(new Date().toISOString(), Number(id));
  db.prepare('UPDATE character_libraries SET ' + updates.join(', ') + ', updated_at = ? WHERE id = ?').run(...params);
  log.info('Library item updated', { item_id: id });
  return getLibraryItem(db, id);
}

function deleteLibraryItem(db, log, id) {
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE character_libraries SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, Number(id));
  if (result.changes === 0) return false;
  log.info('Library item deleted', { item_id: id });
  return true;
}

function applyLibraryItemToCharacter(db, log, characterId, libraryItemId) {
  const item = getLibraryItem(db, libraryItemId);
  if (!item) return { ok: false, error: 'library item not found' };
  const charRow = db
    .prepare('SELECT id, drama_id, local_path, image_url, seedance2_asset FROM characters WHERE id = ? AND deleted_at IS NULL')
    .get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };
  seedance2AssetGuards.markStaleOnCharacterMainImageDrift(db, log, charRow, {
    image_url: item.image_url || null,
    local_path: item.local_path || null,
  });
  const now = new Date().toISOString();
  db.prepare('UPDATE characters SET image_url = ?, local_path = ?, updated_at = ? WHERE id = ?').run(
    item.image_url || null,
    item.local_path || null,
    now,
    Number(characterId)
  );
  log.info('Library item applied to character', { character_id: characterId, library_item_id: libraryItemId });
  return { ok: true };
}

function uploadCharacterImage(db, log, characterId, imageUrl, opts = {}) {
  const charRow = db
    .prepare('SELECT id, drama_id, local_path, image_url, seedance2_asset FROM characters WHERE id = ? AND deleted_at IS NULL')
    .get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };
  if (!opts.skipStaleMark) {
    seedance2AssetGuards.markStaleOnCharacterMainImageDrift(db, log, charRow, { image_url: imageUrl });
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE characters SET image_url = ?, updated_at = ? WHERE id = ?').run(imageUrl || null, now, Number(characterId));
  log.info('Character image uploaded', { character_id: characterId });
  return { ok: true };
}

/** Lấy dự phòng local_path → image_url: tránh lỗi ràng buộc NOT NULL của DB cũ */
function resolveImageUrl(image_url, local_path) {
  if (image_url && !image_url.startsWith('data:')) return image_url;
  if (local_path) return `/static/${local_path}`;
  return image_url || null;
}

// Thêm vào thư viện tài nguyên của phim này (có drama_id)
function addCharacterToLibrary(db, log, characterId, category) {
  const charRow = db.prepare('SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };
  if (!charRow.image_url && !charRow.local_path) return { ok: false, error: 'Nhân vật chưa có ảnh hình tượng' };
  const now = new Date().toISOString();
  const imageUrl = resolveImageUrl(charRow.image_url, charRow.local_path);
  const fields = {
    drama_id: charRow.drama_id,
    name: charRow.name,
    category: category ?? null,
    image_url: imageUrl,
    local_path: charRow.local_path || null,
    description: charRow.description || null,
    source_type: 'character',
    source_id: normalizeSourceId(charRow.id),
    updated_at: now,
  };
  const existing = findExistingLibraryItem(db, 'character_libraries', {
    dramaId: charRow.drama_id,
    sourceType: 'character',
    sourceId: charRow.id,
    imageUrl,
    localPath: charRow.local_path,
  });
  if (existing) {
    updateExistingLibraryItem(db, 'character_libraries', existing.id, fields);
    log.info('Character library item reused', { character_id: characterId, drama_id: charRow.drama_id, library_item_id: existing.id });
    return { ok: true, item: getLibraryItem(db, String(existing.id)), duplicated: true };
  }
  const info = insertLibraryItem(db, 'character_libraries', { ...fields, created_at: now });
  log.info('Character added to drama library', { character_id: characterId, drama_id: charRow.drama_id, library_item_id: info.lastInsertRowid });
  return { ok: true, item: getLibraryItem(db, String(info.lastInsertRowid)), duplicated: false };
}

// Thêm vào thư viện tài nguyên toàn cục (drama_id = NULL)
function addCharacterToMaterialLibrary(db, log, characterId) {
  const charRow = db.prepare('SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  if (!charRow.image_url && !charRow.local_path) return { ok: false, error: 'Nhân vật chưa có ảnh hình tượng' };
  const now = new Date().toISOString();
  const imageUrl = resolveImageUrl(charRow.image_url, charRow.local_path);
  const fields = {
    drama_id: null,
    name: charRow.name,
    image_url: imageUrl,
    local_path: charRow.local_path || null,
    description: charRow.description || null,
    source_type: 'character',
    source_id: normalizeSourceId(charRow.id),
    updated_at: now,
  };
  const existing = findExistingLibraryItem(db, 'character_libraries', {
    dramaId: null,
    sourceType: 'character',
    sourceId: charRow.id,
    imageUrl,
    localPath: charRow.local_path,
  });
  if (existing) {
    updateExistingLibraryItem(db, 'character_libraries', existing.id, fields);
    log.info('Character material library item reused', { character_id: characterId, library_item_id: existing.id });
    return { ok: true, item: getLibraryItem(db, String(existing.id)), duplicated: true };
  }
  const info = insertLibraryItem(db, 'character_libraries', { ...fields, created_at: now });
  log.info('Character added to material library (global)', { character_id: characterId, library_item_id: info.lastInsertRowid });
  return { ok: true, item: getLibraryItem(db, String(info.lastInsertRowid)), duplicated: false };
}

function updateCharacter(db, log, characterId, req) {
  const charRow = db
    .prepare('SELECT id, drama_id, local_path, image_url, seedance2_asset FROM characters WHERE id = ? AND deleted_at IS NULL')
    .get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };
  const updates = [];
  const params = [];
  if (req.name != null) { updates.push('name = ?'); params.push(req.name); }
  if (req.role != null) { updates.push('role = ?'); params.push(req.role); }
  if (req.appearance != null) { updates.push('appearance = ?'); params.push(req.appearance); }
  if (req.personality != null) { updates.push('personality = ?'); params.push(req.personality); }
  if (req.description != null) { updates.push('description = ?'); params.push(req.description); }
  if (req.image_url != null) { updates.push('image_url = ?'); params.push(req.image_url); }
  if (req.local_path != null) { updates.push('local_path = ?'); params.push(req.local_path); }
  if (req.polished_prompt != null) { updates.push('polished_prompt = ?'); params.push(req.polished_prompt); }
  if (req.stages != null) { updates.push('stages = ?'); params.push(typeof req.stages === 'string' ? req.stages : JSON.stringify(req.stages)); }
  if (req.negative_prompt !== undefined) { updates.push('negative_prompt = ?'); params.push(req.negative_prompt); }
  if (updates.length === 0) return { ok: true };
  if (req.image_url != null || req.local_path != null) {
    seedance2AssetGuards.markStaleOnCharacterMainImageDrift(db, log, charRow, {
      image_url: req.image_url != null ? req.image_url : charRow.image_url,
      local_path: req.local_path != null ? req.local_path : charRow.local_path,
    });
  }
  params.push(new Date().toISOString(), characterId);
  db.prepare('UPDATE characters SET ' + updates.join(', ') + ', updated_at = ? WHERE id = ?').run(...params);
  log.info('Character updated', { character_id: characterId });
  return { ok: true };
}

function deleteCharacter(db, log, characterId) {
  const charRow = db.prepare('SELECT id, drama_id FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const drama = db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!drama) return { ok: false, error: 'unauthorized' };
  const now = new Date().toISOString();
  db.prepare('UPDATE characters SET deleted_at = ? WHERE id = ?').run(now, Number(characterId));
  log.info('Character deleted', { id: characterId });
  return { ok: true };
}

/**
 * Tạo ảnh nhân vật hàng loạt (đồng bộ với Go BatchGenerateCharacterImages: mỗi nhân vật một tác vụ bất đồng bộ chạy song song)
 */
function batchGenerateCharacterImages(db, log, cfg, characterIds, modelName, style) {
  const ids = Array.isArray(characterIds) ? characterIds.map((id) => String(id)) : [];
  if (ids.length === 0) return { ok: false, error: 'character_ids không được để trống' };
  if (ids.length > 10) return { ok: false, error: 'Mỗi lần tạo tối đa 10 nhân vật' };
  log.info('Starting batch character four-view generation', { count: ids.length, model: modelName, character_ids: ids });
  // Mỗi nhân vật một tác vụ bất đồng bộ riêng, không chặn phản hồi
  for (const characterId of ids) {
    const charId = characterId;
    setImmediate(async () => {
      try {
        const out = await generateCharacterFourViewImage(db, log, cfg, charId, modelName, style);
        if (!out.ok) {
          log.warn('Batch character four-view skip', { character_id: charId, error: out.error });
          return;
        }
        log.info('Batch character four-view submitted', { character_id: charId, image_gen_id: out.image_generation ? out.image_generation.id : null });
      } catch (err) {
        log.error('Batch character four-view failed', { character_id: charId, error: err.message });
      }
    });
  }
  log.info('Batch character four-view tasks queued', { total: ids.length });
  return { ok: true, count: ids.length };
}

function rowToItem(r) {
  return {
    id: r.id,
    drama_id: r.drama_id ?? null,
    name: r.name,
    category: r.category,
    image_url: r.image_url,
    local_path: r.local_path,
    description: r.description,
    tags: r.tags,
    source_type: r.source_type || 'generated',
    source_id: r.source_id || null,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

/**
 * Tạo bốn góc nhìn nhân vật: quy trình hai bước
 * Step 1: AI văn bản chuyển appearance thành mô tả vẽ bốn góc nhìn chuẩn
 * Step 2: AI ảnh tạo ảnh tham chiếu nhân vật bốn ô 16:9 theo mô tả
 */
/**
 * Lắp prompt tạo ảnh cuối cùng (lệnh bố cục + mô tả nhân vật + phong cách + yêu cầu bắt buộc)
 * Đây là prompt đầy đủ thực gửi cho AI ảnh, trùng với nội dung trường polished_prompt.
 */
/**
 * Nhận diện giới tính từ văn bản mô tả, để nhấn mạnh trong ràng buộc tiếng Anh, tránh AI ảnh tạo sai giới.
 * @returns {'MALE'|'FEMALE'|null}
 */
function detectGenderFromDescription(text) {
  if (!text) return null;
  const t = String(text).normalize('NFC');

  // ── Tầng 1: từ chỉ giới tính rõ nhất ───────────────────────────────────────────
  if (/(?<!\p{L})(?:nam giới|đàn ông|con trai|chàng trai|cậu bé|bé trai|quý ông|(?<!(?:miền|phía|phương|hướng|việt|đông|tây) )nam)(?!\p{L})/iu.test(t)) return 'MALE';
  if (/(?<!\p{L})(?:nữ|phụ nữ|con gái|cô gái|cô bé|bé gái|quý cô|quý bà|mỹ nhân|thiếu nữ)(?!\p{L})/iu.test(t)) return 'FEMALE';

  // ── Tầng 2: quan hệ thân tộc/xưng hô (từ ghép, tỉ lệ nhầm rất thấp)────────────────────────
  // Nam: anh trai, em trai, người cha, ông nội…
  //
  if (/(?<!\p{L})(?:anh trai|anh cả|em trai|người cha|người bố|ông bố|cha ruột|bố ruột|ông nội|ông ngoại|ông lão|chú ruột|cậu ruột)(?!\p{L})/iu.test(t)) return 'MALE';
  // Nữ: chị gái, em gái, người mẹ, bà nội…
  //
  if (/(?<!\p{L})(?:chị gái|chị cả|em gái|người mẹ|bà mẹ|mẹ ruột|bà nội|bà ngoại|bà lão|cô ruột|thím|dì ruột)(?!\p{L})/iu.test(t)) return 'FEMALE';

  // ── Tầng 3: từ chỉ vai diễn ──────────────────────────────────────────────


  // ── Tầng 5: xưng hô đơn (đặt cuối để tránh nhầm)───────────────────────────
  // Chỉ khớp khi đứng riêng làm xưng hô (có ranh giới hoặc dấu câu hai bên)
  if (/(?<!\p{L})(?:anh ấy|anh ta|ông ấy|ông ta|hắn)(?!\p{L})/iu.test(t)) return 'MALE';
  if (/(?<!\p{L})(?:cô ấy|cô ta|bà ấy|bà ta|chị ấy|nàng)(?!\p{L})/iu.test(t)) return 'FEMALE';

  // ── Tầng 6: dự phòng tiếng Anh ────────────────────────────────────────────────
  if (/\b(male|man|boy|gentleman|he|his)\b/i.test(t)) return 'MALE';
  if (/\b(female|woman|girl|lady|she|her)\b/i.test(t)) return 'FEMALE';

  return null;
}

/**
 * Prompt đã lưu giữ bố cục và phong cách lúc tạo: dựng lại theo mẫu và phong cách hiện tại, giữ phần mô tả.
 * Prompt người dùng tự viết (không theo mẫu) được giữ nguyên.
 */
function refreshSavedPrompt(prompt, styleEn, styleZh) {
  const found = prompt.match(/Industrial character reference sheet — image only[\s\S]*?at the start of the user message if present\.\s*---\s*([\s\S]*)$/);
  if (!found) return prompt;
  const description = found[1]
    .replace(/\s*---\s*(GENDER:|Reiterate:)[\s\S]*$/, '')
    .replace(/^Phong cách vẽ xuyên suốt.*\n?/gm, '')
    .trim();
  return buildFourViewImagePrompt(description, styleEn, styleZh);
}

/**
 * @param {string} fourViewDescription Mô tả bốn ô của nhân vật đã được AI văn bản trau chuốt
 * @param {string} [styleEn] default_style_en hoặc dự phòng default_style
 * @param {string} [styleZh] default_style_zh (có thể trùng en; trùng thì không lặp dòng tiếng Anh)
 */
function buildFourViewImagePrompt(fourViewDescription, styleEn, styleZh) {
  const imageLayoutInstruction = promptI18n.getRoleGenerateImagePrompt();
  const zh = (styleZh || '').trim();
  const en = (styleEn || '').trim();

  const styleLines = [];
  if (zh) styleLines.push(`[Phong cách hình ảnh · ưu tiên cao nhất]thống nhất cả bốn ô: ${zh}`);
  if (en && en !== zh) styleLines.push(`MANDATORY ART STYLE (all 4 panels): ${en}.`);
  else if (en && !zh) styleLines.push(`MANDATORY ART STYLE (all 4 panels): ${en}.`);
  const styleHeader = styleLines.length ? `${styleLines.join('\n')}\n\n` : '';

  const gender = detectGenderFromDescription(fourViewDescription);
  const genderEnforcement = gender === 'MALE'
    ? 'GENDER: male only — masculine build and facial features; do not feminize.'
    : gender === 'FEMALE'
      ? 'GENDER: female only — feminine build and facial features; do not masculinize.'
      : '';

  const tailParts = [];
  if (genderEnforcement) tailParts.push(genderEnforcement);
  if (zh || en) tailParts.push(`Reiterate: same art style as above (${en || zh}).`);
  const tail = tailParts.length ? `\n\n---\n\n${tailParts.join(' ')}` : '';

  return `${styleHeader}${imageLayoutInstruction}\n\n---\n\n${fourViewDescription}${tail}`;
}

/**
 * Chỉ tạo (và lưu) prompt bốn góc nhìn nhân vật, không kích hoạt tạo ảnh.
 * Dùng cho nút "Tạo prompt" ở frontend, hoặc gọi bất đồng bộ ở nền sau khi trích xuất nhân vật.
 * @returns {{ ok: boolean, polished_prompt?: string, error?: string }}
 */
async function generateCharacterPromptOnly(db, log, cfg, characterId, modelName, style) {
  const charRow = db.prepare(
    'SELECT id, drama_id, name, appearance, description FROM characters WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };

  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull || {});
  mergedCfg = applyStyleOverrideToCfg(mergedCfg, style);

  let appearanceText = '';
  if (charRow.appearance && String(charRow.appearance).trim()) {
    appearanceText = String(charRow.appearance).trim();
  } else if (charRow.description && String(charRow.description).trim()) {
    appearanceText = String(charRow.description).trim();
  } else {
    appearanceText = charRow.name || '';
  }

  const systemPrompt = promptI18n.getRolePolishPrompt(mergedCfg);
  const userPrompt = `Tên nhân vật: ${charRow.name}\n\nMô tả nhân vật:\n${appearanceText}`;

  log.info('[Prompt bốn góc nhìn] Bắt đầu tạo', { character_id: characterId, name: charRow.name });

  let fourViewDescription;
  try {
    fourViewDescription = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
      scene_key: 'role_image_polish',
      model: modelName || undefined,
      max_tokens: 4000,
    });
  } catch (err) {
    log.error('[Prompt bốn góc nhìn] AI văn bản thất bại, chuyển sang dùng mô tả ngoại hình', { error: err.message });
    fourViewDescription = appearanceText;
  }

  const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
  const styleZh = (mergedCfg.style.default_style_zh || '').trim();
  const polishedPrompt = buildFourViewImagePrompt(fourViewDescription, styleEn, styleZh);

  // Lưu vào characters.polished_prompt
  db.prepare('UPDATE characters SET polished_prompt = ?, updated_at = ? WHERE id = ?').run(
    polishedPrompt, new Date().toISOString(), Number(characterId)
  );

  log.info('[Prompt bốn góc nhìn] Đã tạo và lưu', { character_id: characterId, length: polishedPrompt.length });
  return { ok: true, polished_prompt: polishedPrompt };
}

async function generateCharacterFourViewImage(db, log, cfg, characterId, modelName, style) {
  const charRow = db.prepare(
    'SELECT id, drama_id, name, appearance, description, polished_prompt, negative_prompt FROM characters WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(charRow.drama_id);
  if (!dramaFull) return { ok: false, error: 'unauthorized' };

  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull);
  mergedCfg = applyStyleOverrideToCfg(mergedCfg, style);
  let imagePrompt;

  if (charRow.polished_prompt && String(charRow.polished_prompt).trim()) {
    // Dùng thẳng prompt đã lưu (người dùng có thể đã sửa)
    imagePrompt = refreshSavedPrompt(
      String(charRow.polished_prompt).trim(),
      (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim(),
      (mergedCfg.style.default_style_zh || '').trim()
    );
    log.info('[Bốn góc nhìn] Dùng polished_prompt đã lưu, bỏ qua AI văn bản', { character_id: characterId });
  } else {
    // Chưa có prompt tạo sẵn, tạo tạm (cùng logic với generateCharacterPromptOnly)
    let appearanceText = '';
    if (charRow.appearance && String(charRow.appearance).trim()) {
      appearanceText = String(charRow.appearance).trim();
    } else if (charRow.description && String(charRow.description).trim()) {
      appearanceText = String(charRow.description).trim();
    } else {
      appearanceText = charRow.name || '';
    }

    const systemPrompt = promptI18n.getRolePolishPrompt(mergedCfg);
    const userPrompt = `Tên nhân vật: ${charRow.name}\n\nMô tả nhân vật:\n${appearanceText}`;

    log.info('[Bốn góc nhìn] Step1 Bắt đầu tạo prompt bốn góc nhìn', { character_id: characterId, name: charRow.name });

    let fourViewDescription;
    try {
      fourViewDescription = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
        scene_key: 'role_image_polish',
        model: modelName || undefined,
        max_tokens: 4000,
      });
    } catch (err) {
      log.error('[Bốn góc nhìn] Step1 AI văn bản thất bại, chuyển sang dùng thẳng mô tả ngoại hình', { error: err.message });
      fourViewDescription = appearanceText;
    }

    const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
    const styleZh = (mergedCfg.style.default_style_zh || '').trim();
    imagePrompt = buildFourViewImagePrompt(fourViewDescription, styleEn, styleZh);

    // Tiện thể lưu lại để lần sau dùng
    try {
      db.prepare('UPDATE characters SET polished_prompt = ?, updated_at = ? WHERE id = ?').run(
        imagePrompt, new Date().toISOString(), Number(characterId)
      );
    } catch (_) {}

    log.info('[Bốn góc nhìn] Step1 xong, bắt đầu Step2 tạo ảnh', { character_id: characterId });
  }

  const userNeg = imageClient.resolveAssetUserNegativeForApi(modelName, charRow.negative_prompt);
  const imageGen = imageClient.createAndGenerateImage(db, log, {
    drama_id: charRow.drama_id,
    character_id: charRow.id,
    prompt: imagePrompt,
    model: modelName || undefined,
    size: '1792x1024',
    quality: 'standard',
    provider: 'openai',
    user_negative_prompt: userNeg || undefined,
  });

  log.info('[Bốn góc nhìn] Step2 Đã gửi tác vụ tạo ảnh', { character_id: characterId, image_gen_id: imageGen?.id });

  return { ok: true, image_generation: imageGen };
}

/**
 * Trích ngược mô tả ngoại hình từ ảnh có sẵn của nhân vật, cập nhật trường appearance.
 */
async function extractAppearanceFromImage(db, log, cfg, characterId) {
  const { generateTextWithVision, resolveEntityImageSource, EXTRACT_PROMPTS } = require('./aiClient');

  const charRow = db.prepare(
    'SELECT id, name, image_url, local_path, extra_images, ref_image FROM characters WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };

  const imgSrc = resolveEntityImageSource(charRow, cfg);
  if (!imgSrc) return { ok: false, error: 'Nhân vật này chưa có ảnh tham chiếu, hãy tải ảnh lên trước' };

  const { system: systemPrompt, user: userFn } = EXTRACT_PROMPTS.character;
  const userPrompt = userFn(charRow.name);

  const { isRefusalResponse } = require('./aiClient');
  let appearance;
  try {
    appearance = await generateTextWithVision(db, log, 'text', userPrompt, systemPrompt, imgSrc, { max_tokens: 2000 });
  } catch (err) {
    log.error('[extractAppearanceFromImage] Gọi AI thất bại', { characterId, error: err.message });
    const errMsg = /image|vision|visual|multimodal/i.test(err.message)
      ?`Mô hình AI không hỗ trợ nhận diện ảnh, hãy dùng mô hình hỗ trợ thị giác (như GPT-4o, Gemini 1.5…) trong "Cấu hình AI"[Lỗi gốc: ${err.message.slice(0, 120)}]`
      : `AI phân tích thất bại: ${err.message}`;
    return { ok: false, error: errMsg };
  }

  if (isRefusalResponse(appearance)) {
    log.warn('[extractAppearanceFromImage] Mô hình từ chối mô tả người thật', { characterId, result: appearance });
    return { ok: false, error: 'Mô hình từ chối mô tả đặc điểm khuôn mặt người trong ảnh do chính sách an toàn. Gợi ý: ① dùng mô hình Gemini (ít hạn chế hơn); ② tự nhập mô tả ngoại hình; ③ tải ảnh tham chiếu phong cách hoạt hình/minh hoạ.' };
  }

  db.prepare('UPDATE characters SET appearance = ?, updated_at = ? WHERE id = ?')
    .run(appearance, new Date().toISOString(), Number(characterId));

  log.info('[extractAppearanceFromImage] Trích xuất ngoại hình thành công', { characterId, appearance_len: appearance.length });
  return { ok: true, appearance };
}

/**
 * Lập URL ảnh http(s) để thư viện tài nguyên tải về: ưu tiên ảnh chính của nhân vật nếu đã là link trực tiếp; không thì ghép storage.base_url + local_path (cùng logic chọn một trong hai với link host ảnh/Jimeng)
 */
function buildCharacterPublicImageUrlForHub(charRow, cfg) {
  const img = (charRow.image_url || '').toString().trim();
  const lp = (charRow.local_path || '').toString().trim();
  const baseRaw = (cfg?.storage?.base_url || '').toString().trim();
  const publicBase = baseRaw.replace(/\/$/, '');

  if (/^https?:\/\//i.test(img)) {
    return { ok: true, url: img };
  }
  if (!publicBase) {
    return {
      ok: false,
      error:
        'Ảnh chính nhân vật không phải link http(s) trực tiếp và chưa cấu hình storage.base_url, không thể tạo URL ảnh cho thư viện tài nguyên tải về (hãy đặt ảnh chính là địa chỉ từ host ảnh/Jimeng, hoặc cấu hình base_url công khai cho tài nguyên tĩnh của dịch vụ này)',
    };
  }
  if (lp) {
    const pathPart = lp.replace(/^\/+/, '');
    return { ok: true, url: `${publicBase}/${pathPart}` };
  }
  if (img.startsWith('/')) {
    if (publicBase.endsWith('/static') && img.startsWith('/static/')) {
      return { ok: true, url: publicBase + img.slice('/static'.length) };
    }
    const m = publicBase.match(/^(https?:\/\/[^/]+)/i);
    if (m) return { ok: true, url: m[1] + img };
  }
  const fallback = resolveImageUrl(charRow.image_url, charRow.local_path);
  if (/^https?:\/\//i.test(fallback)) return { ok: true, url: fallback };
  return { ok: false, error: 'Nhân vật thiếu ảnh dùng được cho thư viện tài nguyên (cần link ảnh http(s) hoặc local_path + base_url công khai)' };
}

function storageRootPath(cfg) {
  const raw = (cfg?.storage?.local_path || './data/storage').toString();
  return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
}

/** Thư viện tài nguyên đám mây không tải được: không phải http(s), data:, localhost, mạng nội bộ thường gặp… */
function isNonPublicMaterialHubUrl(url) {
  const s = String(url || '').trim();
  if (!s) return true;
  if (s.startsWith('data:')) return true;
  if (!/^https?:\/\//i.test(s)) return true;
  try {
    const { hostname } = new URL(s);
    const h = String(hostname || '').toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]' || h === '::1') return true;
    if (/^192\.168\./.test(h)) return true;
    if (/^10\./.test(h)) return true;
    const m = /^172\.(\d+)\./.exec(h);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 16 && n <= 31) return true;
    }
  } catch (_) {
    return true;
  }
  return false;
}

/** Theo quy ước của image_proxy_cache: có local_path thì dùng đường dẫn tương đối làm key; không thì dùng hash URL để tránh trùng */
function materialHubProxyCacheKey(charRow, imageUrl) {
  const lp = (charRow.local_path || '').toString().trim().replace(/^\/+/, '');
  if (lp) return lp;
  return `sd2char:url:${crypto.createHash('sha256').update(String(imageUrl)).digest('hex').slice(0, 48)}`;
}

function isHubDownloadMediaError(msg) {
  return /DownloadFailed|download media|accessible|tải về|tải xuống|tos: request error|fetch-object/i.test(String(msg || ''));
}

function isHubAuthTokenError(msg) {
  return /token không hợp lệ|invalid\s*token|unauthorized|401/i.test(String(msg || ''));
}

function formatSd2HubError(errMsg, hubCtx) {
  let out = String(errMsg || 'Tạo tài nguyên trong thư viện thất bại');
  if (!isHubAuthTokenError(out)) return out;
  const diag = hubCtx?.hubAuthDiag || {};
  const parts = [
    `Thư viện tài nguyên Jimeng 2 từ chối Token hiện tại (${out}).`,
    'Hãy vào "Cấu hình AI"→"Xác thực nhân vật Jimeng 2" dán lại đúng khoá đã test bằng curl rồi bấm Lưu (không kèm tiền tố Bearer, không thừa khoảng trắng).',
    'Trước khi lưu có thể dùng "Liệt kê tài nguyên" để kiểm tra; nếu liệt kê được mà SD2 vẫn lỗi thì chưa lưu hoặc có nhiều cấu hình chưa đặt mặc định.',
  ];
  if (diag.db_config_id != null) parts.push(`Cấu hình đang đọc: id=${diag.db_config_id}${diag.db_config_name ?`"${diag.db_config_name}"` :''}.`);
  const fp = diag.token_fingerprint || hubCtx?.tokenFingerprint;
  if (fp) parts.push(`Dấu vân tay Token: ${fp} (đối chiếu ký tự đầu cuối với khoá Bearer đã test curl thành công xem có khớp không).`);
  return parts.join('');
}

/**
 * localhost / mạng nội bộ / URL tương đối…: tra image_proxy_cache trước, không có thì đọc file cục bộ tải lên host ảnh để thư viện Jimeng tải về.
 * @param {{ forceLocalProxy?: boolean }} [opts] - true thì bỏ qua link trực tiếp, buộc dùng local_path tải lên host ảnh (thử lại khi gateway không tải được từ Volcano/TOS…)
 */
async function ensurePublicRegisterImageUrlForMaterialHub(db, log, cfg, charRow, imageUrl, opts = {}) {
  const forceLocalProxy = !!opts.forceLocalProxy;
  if (!forceLocalProxy && !isNonPublicMaterialHubUrl(imageUrl)) {
    return { ok: true, url: imageUrl, via: 'direct' };
  }
  const cacheKey = materialHubProxyCacheKey(charRow, imageUrl);
  const cached = await imageClient.getProxyCacheValidated(db, cacheKey, log, `sd2_char_${charRow.id}`);
  if (cached) {
    log.info('[Xác thực SD2] Dùng URL host ảnh đã cache', { character_id: charRow.id, cache_key: cacheKey });
    return { ok: true, url: cached, via: 'cache' };
  }
  const storagePath = storageRootPath(cfg);
  const localRef = (charRow.local_path || '').toString().trim() || imageUrl;
  const proxyUrl = await uploadService.uploadLocalImageToProxy(storagePath, localRef, log, `sd2_char_${charRow.id}`);
  if (!proxyUrl) {
    return {
      ok: false,
      error:
        'Ảnh nhân vật là địa chỉ máy này hoặc mạng nội bộ, đã thử tải lên host ảnh trung chuyển nhưng thất bại (hãy kiểm tra file trong storage.local_path còn tồn tại và cấu hình image_proxy dùng được)',
    };
  }
  imageClient.setProxyCache(db, cacheKey, proxyUrl);
  log.info('[Xác thực SD2] Đã tải lên host ảnh cho thư viện tài nguyên lấy về', { character_id: charRow.id, cache_key: cacheKey });
  return { ok: true, url: proxyUrl, via: 'upload' };
}

function readSeedance2AssetJson(text) {
  if (!text) return null;
  try {
    return typeof text === 'string' ? JSON.parse(text) : text;
  } catch (_) {
    return null;
  }
}

function resolveSd2RegisterProvider(cfg, db, log) {
  const hubCtx = jimengMaterialHubService.buildHubContext(cfg, db, log);
  if (hubCtx.token) return { provider: 'hub', hubCtx };
  const arkCtx = modelArkAssetConfigService.buildModelArkContext(db, log);
  if (arkCtx.ready) return { provider: 'model_ark', arkCtx };
  return { provider: null, hubCtx, arkCtx };
}

function sd2ConfigMissingError(hubCtx, arkCtx) {
  const parts = [
    'Xác thực SD2 chưa cấu hình, hãy chọn một trong các cách sau trong "Cấu hình AI":',
    '① Thêm "Xác thực nhân vật Jimeng 2" (URL gateway + Token);',
    '② Hoặc bấm "Lưu vào Cấu hình AI" trong "Quản lý tài nguyên SD2", điền AK/SK và Id nhóm tài nguyên mặc định.',
  ];
  if (arkCtx?.diag?.missing) {
    parts.push(`(Cấu hình ModelArk chưa đủ: thiếu ${arkCtx.diag.missing})`);
  }
  if (!hubCtx?.token && arkCtx?.diag?.db_model_ark_row_found === false) {
    parts.push('(Hiện không tìm thấy cấu hình thư viện tài nguyên ModelArk đã lưu)');
  }
  return parts.join('');
}

async function prepareCharacterRegisterImage(db, log, cfg, characterId) {
  const charRow = db.prepare('SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  if (!charRow.image_url && !charRow.local_path) {
    return { ok: false, error: 'Nhân vật chưa có ảnh hình tượng' };
  }
  const urlOut = buildCharacterPublicImageUrlForHub(charRow, cfg);
  if (!urlOut.ok) return urlOut;
  const imageUrl = urlOut.url;
  if (String(imageUrl).startsWith('data:')) {
    return { ok: false, error: 'Đăng ký ảnh base64 không được hỗ trợ, hãy tải lên trước hoặc dùng link ảnh công khai' };
  }
  const pub = await ensurePublicRegisterImageUrlForMaterialHub(db, log, cfg, charRow, imageUrl);
  if (!pub.ok) return pub;
  return {
    ok: true,
    charRow,
    imageUrl,
    registerImageUrl: pub.url,
    pub,
    assetName: String(charRow.name || 'role').replace(/\s+/g, '').slice(0, 12) || 'role',
  };
}

function buildSeedance2BasePayload(charRow, assetId, created, registerImageUrl, sd2Provider) {
  const now = new Date().toISOString();
  const certifiedLp = seedance2AssetGuards.normalizeStorageRelPath(charRow.local_path || '') || null;
  const certifiedImg = (charRow.image_url || '').toString().trim() || null;
  return {
    hub_asset_id: assetId,
    asset_url: created.asset_url || modelArkAssetConfigService.assetUrlForVideo(created) || null,
    status: created.status || 'processing',
    source_image_url: registerImageUrl,
    certified_local_path: certifiedLp,
    certified_image_url: certifiedImg,
    sd2_provider: sd2Provider,
    character_display: {
      name: charRow.name || '',
      appearance: (charRow.appearance || '').slice(0, 500) || null,
      description: (charRow.description || '').slice(0, 500) || null,
    },
    updated_at: now,
  };
}

async function registerCharacterViaJimengHub(db, log, cfg, characterId, hubCtx, prep) {
  const { charRow, imageUrl, registerImageUrl: initialUrl, pub, assetName } = prep;
  let registerImageUrl = initialUrl;
  const registerUrlLooksPrivate = isNonPublicMaterialHubUrl(imageUrl);
  log.info('[Xác thực SD2][hub] Tóm tắt tham số yêu cầu', {
    character_id: Number(characterId),
    character_name: charRow.name,
    drama_id: charRow.drama_id,
    resolved_register_image_url: String(registerImageUrl).slice(0, 500),
    hub_gateway: hubCtx.baseUrl,
    hub_auth_diag: hubCtx.hubAuthDiag || null,
    asset_name: assetName,
    register_url_looks_private_host: registerUrlLooksPrivate,
  });

  let createRes = await jimengMaterialHubService.createImageAsset(hubCtx, { url: registerImageUrl, name: assetName }, log);
  if (!createRes.ok && isHubDownloadMediaError(createRes.error) && pub.via === 'direct' && charRow.local_path) {
    const proxyRetry = await ensurePublicRegisterImageUrlForMaterialHub(db, log, cfg, charRow, imageUrl, {
      forceLocalProxy: true,
    });
    if (proxyRetry.ok && proxyRetry.url && proxyRetry.url !== registerImageUrl) {
      registerImageUrl = proxyRetry.url;
      createRes = await jimengMaterialHubService.createImageAsset(hubCtx, { url: registerImageUrl, name: assetName }, log);
    }
  }
  if (!createRes.ok) {
    let errMsg = formatSd2HubError(createRes.error, hubCtx);
    if (isHubDownloadMediaError(createRes.error)) {
      errMsg +=
        ' [Lưu ý]Thư viện tài nguyên truy cập "URL ảnh" bạn gửi từ đám mây. Link tạm của Volcano Engine/Jimeng thường bị gateway không tải được, dịch vụ đã thử dùng ảnh cục bộ tải lên host trung chuyển; nếu vẫn lỗi hãy kiểm tra file local_path còn không, host ảnh có dùng được không, hoặc đổi sang link công khai như host ảnh Baidu.';
    }
    return { ok: false, error: errMsg };
  }
  const created = createRes.data;
  const assetId = created.id;
  if (!assetId) return { ok: false, error: 'Thư viện tài nguyên trả về thiếu id tài nguyên' };

  const basePayload = buildSeedance2BasePayload(charRow, assetId, created, registerImageUrl, 'hub');
  db.prepare('UPDATE characters SET seedance2_asset = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(basePayload),
    basePayload.updated_at,
    Number(characterId)
  );

  const poll = await jimengMaterialHubService.pollAssetUntilSettled(hubCtx, assetId, {
    maxMs: hubCtx.poll_max_ms != null ? Number(hubCtx.poll_max_ms) : 120000,
    intervalMs: hubCtx.poll_interval_ms != null ? Number(hubCtx.poll_interval_ms) : 2000,
    log,
  });
  if (!poll.ok) return { ok: false, error: poll.error };
  const settled = poll.asset || created;
  const nextPayload = {
    ...basePayload,
    asset_url: settled.asset_url ?? basePayload.asset_url,
    status: settled.status || basePayload.status,
    hub_url: settled.url || created.url || null,
    poll_timed_out: !!poll.timedOut,
    updated_at: new Date().toISOString(),
  };
  db.prepare('UPDATE characters SET seedance2_asset = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(nextPayload),
    nextPayload.updated_at,
    Number(characterId)
  );
  log.info('[Xác thực SD2][hub] Đã đăng ký tài nguyên', { characterId, hub_asset_id: assetId, status: nextPayload.status });
  return { ok: true, seedance2_asset: nextPayload };
}

async function registerCharacterViaModelArk(db, log, cfg, characterId, arkCtx, prep) {
  const { charRow, imageUrl, registerImageUrl: initialUrl, pub, assetName } = prep;
  let registerImageUrl = initialUrl;
  log.info('[Xác thực SD2][model_ark] Tóm tắt tham số yêu cầu', {
    character_id: Number(characterId),
    character_name: charRow.name,
    drama_id: charRow.drama_id,
    resolved_register_image_url: String(registerImageUrl).slice(0, 500),
    asset_group_id: arkCtx.assetGroupId,
    auth_mode: arkCtx.diag?.auth_mode,
    asset_name: assetName,
  });

  let createRes = await modelArkAssetConfigService.createImageAsset(
    arkCtx,
    { url: registerImageUrl, name: assetName },
    log
  );
  if (!createRes.ok && isHubDownloadMediaError(createRes.error) && pub.via === 'direct' && charRow.local_path) {
    const proxyRetry = await ensurePublicRegisterImageUrlForMaterialHub(db, log, cfg, charRow, imageUrl, {
      forceLocalProxy: true,
    });
    if (proxyRetry.ok && proxyRetry.url && proxyRetry.url !== registerImageUrl) {
      registerImageUrl = proxyRetry.url;
      createRes = await modelArkAssetConfigService.createImageAsset(
        arkCtx,
        { url: registerImageUrl, name: assetName },
        log
      );
    }
  }
  if (!createRes.ok) {
    return {
      ok: false,
      error: `ModelArk tạo tài nguyên thất bại: ${String(createRes.error || '').slice(0, 1500)}`,
    };
  }
  const created = createRes.data;
  const assetId = created.id;
  if (!assetId) return { ok: false, error: 'ModelArk trả về thiếu Id tài nguyên' };

  const basePayload = buildSeedance2BasePayload(charRow, assetId, created, registerImageUrl, 'model_ark');
  db.prepare('UPDATE characters SET seedance2_asset = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(basePayload),
    basePayload.updated_at,
    Number(characterId)
  );

  const poll = await modelArkAssetConfigService.pollAssetUntilSettled(arkCtx, assetId, { log });
  if (!poll.ok) return { ok: false, error: poll.error };
  const settled = poll.asset || created;
  const nextPayload = {
    ...basePayload,
    asset_url: settled.asset_url ?? basePayload.asset_url,
    status: settled.status || basePayload.status,
    poll_timed_out: !!poll.timedOut,
    updated_at: new Date().toISOString(),
  };
  db.prepare('UPDATE characters SET seedance2_asset = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(nextPayload),
    nextPayload.updated_at,
    Number(characterId)
  );
  log.info('[Xác thực SD2][model_ark] Đã đăng ký tài nguyên', { characterId, hub_asset_id: assetId, status: nextPayload.status });
  return { ok: true, seedance2_asset: nextPayload };
}

/**
 * Đăng ký ảnh chính nhân vật thành tham chiếu asset dùng được cho Seedance 2.0.
 * Ưu tiên xác thực nhân vật Jimeng 2 (hub); không thì dùng cấu hình thư viện tài nguyên chính thức ModelArk đã lưu.
 */
async function registerCharacterJimengMaterialAsset(db, log, cfg, characterId) {
  const route = resolveSd2RegisterProvider(cfg, db, log);
  if (!route.provider) {
    return { ok: false, error: sd2ConfigMissingError(route.hubCtx, route.arkCtx) };
  }
  const prep = await prepareCharacterRegisterImage(db, log, cfg, characterId);
  if (!prep.ok) return prep;
  if (route.provider === 'hub') {
    return registerCharacterViaJimengHub(db, log, cfg, characterId, route.hubCtx, prep);
  }
  return registerCharacterViaModelArk(db, log, cfg, characterId, route.arkCtx, prep);
}

async function refreshCharacterJimengMaterialAsset(db, log, cfg, characterId) {
  const charRow = db.prepare('SELECT id, seedance2_asset FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(characterId));
  if (!charRow) return { ok: false, error: 'character not found' };
  const prev = readSeedance2AssetJson(charRow.seedance2_asset);
  const assetId = prev?.hub_asset_id;
  if (!assetId) {
    return { ok: false, error: 'Chưa lấy được id tài nguyên, hãy hoàn tất xác thực SD2 trước' };
  }

  const provider = String(prev?.sd2_provider || '').toLowerCase() === 'model_ark' ? 'model_ark' : 'hub';
  let settled;
  if (provider === 'model_ark') {
    const arkCtx = modelArkAssetConfigService.buildModelArkContext(db, log);
    if (!arkCtx.ready) {
      return { ok: false, error: 'Không tìm thấy cấu hình thư viện tài nguyên ModelArk hợp lệ, không thể làm mới trạng thái xác thực' };
    }
    const r = await modelArkAssetConfigService.getAsset(arkCtx, assetId, log);
    if (!r.ok) return { ok: false, error: r.error };
    settled = r.data;
  } else {
    const hubCtx = jimengMaterialHubService.buildHubContext(cfg, db, log);
    if (!hubCtx.token) {
      return { ok: false, error:'Xác thực nhân vật Jimeng 2 chưa cấu hình: hãy điền Token trong "Cấu hình AI"' };
    }
    const r = await jimengMaterialHubService.getAsset(hubCtx, assetId, log);
    if (!r.ok) return { ok: false, error: r.error };
    settled = r.data;
  }

  const now = new Date().toISOString();
  const nextPayload = {
    ...(prev && typeof prev === 'object' ? prev : {}),
    hub_asset_id: assetId,
    asset_url: settled.asset_url ?? prev?.asset_url ?? modelArkAssetConfigService.assetUrlForVideo(settled) ?? null,
    status: settled.status || prev?.status || 'processing',
    hub_url: settled.url ?? prev?.hub_url ?? null,
    sd2_provider: provider,
    updated_at: now,
  };
  db.prepare('UPDATE characters SET seedance2_asset = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(nextPayload),
    now,
    Number(characterId)
  );
  return { ok: true, seedance2_asset: nextPayload };
}

module.exports = {
  refreshSavedPrompt,
  buildFourViewImagePrompt,
  listLibraryItems,
  createLibraryItem,
  getLibraryItem,
  updateLibraryItem,
  deleteLibraryItem,
  applyLibraryItemToCharacter,
  uploadCharacterImage,
  addCharacterToLibrary,
  addCharacterToMaterialLibrary,
  updateCharacter,
  deleteCharacter,
  generateCharacterImage,
  batchGenerateCharacterImages,
  generateCharacterFourViewImage,
  generateCharacterPromptOnly,
  extractAppearanceFromImage,
  registerCharacterJimengMaterialAsset,
  refreshCharacterJimengMaterialAsset,
};
