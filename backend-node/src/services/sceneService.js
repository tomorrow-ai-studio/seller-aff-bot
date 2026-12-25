// Bối cảnh: đồng bộ với Go scene_handler + storyboard_composition
const imageClient = require('./imageClient');
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');
const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');

function applySceneStyleOverride(cfg, styleOverride) {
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
function updateScene(db, log, sceneId, req) {
  const row = db.prepare('SELECT id FROM scenes WHERE id = ? AND deleted_at IS NULL').get(Number(sceneId));
  if (!row) return { ok: false, error: 'scene not found' };
  const updates = [];
  const params = [];
  if (req.location != null) { updates.push('location = ?'); params.push(req.location); }
  if (req.time != null) { updates.push('time = ?'); params.push(req.time); }
  if (req.prompt != null) { updates.push('prompt = ?'); params.push(req.prompt); }
  if (req.polished_prompt != null) { updates.push('polished_prompt = ?'); params.push(req.polished_prompt); }
  if (req.polished_prompt_single != null) { updates.push('polished_prompt_single = ?'); params.push(req.polished_prompt_single); }
  if (req.image_url != null) { updates.push('image_url = ?'); params.push(req.image_url); }
  if (req.local_path !== undefined) { updates.push('local_path = ?'); params.push(req.local_path); }
  if (req.extra_images !== undefined) { updates.push('extra_images = ?'); params.push(req.extra_images ?? null); }
  if (req.ref_image !== undefined) { updates.push('ref_image = ?'); params.push(req.ref_image ?? null); }
  if (updates.length === 0) return { ok: true };
  params.push(new Date().toISOString(), sceneId);
  db.prepare('UPDATE scenes SET ' + updates.join(', ') + ', updated_at = ? WHERE id = ?').run(...params);
  log.info('Scene updated', { scene_id: sceneId });
  return { ok: true };
}

function updateScenePrompt(db, log, sceneId, req) {
  const row = db.prepare('SELECT id FROM scenes WHERE id = ? AND deleted_at IS NULL').get(Number(sceneId));
  if (!row) return { ok: false, error: 'scene not found' };
  const prompt = req.prompt != null ? req.prompt : '';
  db.prepare('UPDATE scenes SET prompt = ?, updated_at = ? WHERE id = ?').run(prompt, new Date().toISOString(), Number(sceneId));
  log.info('Scene prompt updated', { scene_id: sceneId });
  return { ok: true };
}

function deleteScene(db, log, sceneId) {
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE scenes SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, Number(sceneId));
  if (result.changes === 0) return { ok: false, error: 'scene not found' };
  log.info('Scene deleted', { scene_id: sceneId });
  return { ok: true };
}

function createScene(db, log, dramaId, req) {
  const now = new Date().toISOString();
  const episodeId = req.episode_id != null ? Number(req.episode_id) : null;
  try {
    const info = db.prepare(
      `INSERT INTO scenes (drama_id, episode_id, location, time, prompt, image_url, local_path, storyboard_count, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)`
    ).run(
      Number(dramaId),
      episodeId,
      req.location || '',
      req.time || '',
      req.prompt || '',
      req.image_url ?? null,
      req.local_path ?? null,
      now,
      now
    );
    log.info('Scene created', { scene_id: info.lastInsertRowid, drama_id: dramaId, episode_id: episodeId });
    return getSceneById(db, info.lastInsertRowid);
  } catch (e) {
    // DB cũ có thể không có cột episode_id, lùi về INSERT không có episode_id
    if ((e.message || '').includes('episode_id')) {
      const info = db.prepare(
        `INSERT INTO scenes (drama_id, location, time, prompt, image_url, local_path, storyboard_count, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)`
      ).run(Number(dramaId), req.location || '', req.time || '', req.prompt || '', req.image_url ?? null, req.local_path ?? null, now, now);
      return getSceneById(db, info.lastInsertRowid);
    }
    throw e;
  }
}

function createSceneForEpisode(db, log, dramaId, episodeId, req) {
  return createScene(db, log, dramaId, { ...req, episode_id: episodeId });
}

function deleteScenesByEpisodeId(db, log, episodeId) {
  const now = new Date().toISOString();
  try {
    const result = db.prepare('UPDATE scenes SET deleted_at = ? WHERE episode_id = ? AND deleted_at IS NULL').run(now, Number(episodeId));
    log.info('Scenes deleted by episode', { episode_id: episodeId, count: result.changes });
    return result.changes;
  } catch (e) {
    if ((e.message || '').includes('episode_id')) return 0;
    throw e;
  }
}

function listByDramaId(db, dramaId) {
  const rows = db.prepare(
    'SELECT * FROM scenes WHERE drama_id = ? AND deleted_at IS NULL ORDER BY id ASC'
  ).all(Number(dramaId));
  return rows.map((row) => ({
    id: row.id,
    drama_id: row.drama_id,
    episode_id: row.episode_id,
    location: row.location,
    time: row.time,
    prompt: row.prompt,
    polished_prompt: row.polished_prompt || null,
    polished_prompt_single: row.polished_prompt_single || null,
    description: row.description || null,
    image_url: row.image_url,
    local_path: row.local_path,
    extra_images: row.extra_images || null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

function getSceneById(db, id) {
  const row = db.prepare('SELECT * FROM scenes WHERE id = ? AND deleted_at IS NULL').get(id);
  return row ? {
    id: row.id,
    drama_id: row.drama_id,
    location: row.location,
    time: row.time,
    prompt: row.prompt,
    polished_prompt: row.polished_prompt || null,
    polished_prompt_single: row.polished_prompt_single || null,
    image_url: row.image_url,
    local_path: row.local_path,
    extra_images: row.extra_images || null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  } : null;
}

/**
 * Gộp mô tả bốn góc nhìn của AI văn bản + lệnh bố cục + phong cách thành prompt AI ảnh hoàn chỉnh
 * Tương ứng buildFourViewImagePrompt của nhân vật (phong cách đặt đầu + nhắc lại cuối)
 */
function buildSceneFourViewImagePrompt(fourViewDescription, styleEn, styleZh) {
  const imageLayoutInstruction = promptI18n.getSceneGenerateImagePrompt();
  const zh = (styleZh || '').trim();
  const en = (styleEn || '').trim();

  const styleLines = [];
  if (zh) styleLines.push(`[Phong cách hình ảnh · ưu tiên cao nhất]thống nhất cả bốn ô: ${zh}`);
  if (en && en !== zh) styleLines.push(`MANDATORY ART STYLE (all 4 panels): ${en}.`);
  else if (en && !zh) styleLines.push(`MANDATORY ART STYLE (all 4 panels): ${en}.`);
  const styleHeader = styleLines.length ? `${styleLines.join('\n')}\n\n` : '';

  const tailParts = [];
  if (zh || en) tailParts.push(`Reiterate: same art style as above (${en || zh}). No people, no text.`);
  const tail = tailParts.length ? `\n\n---\n\n${tailParts.join(' ')}` : '';

  return `${styleHeader}${imageLayoutInstruction}\n\n---\n\n${fourViewDescription}${tail}`;
}

/**
 * Prompt cảnh đã lưu giữ phong cách lúc tạo: dựng lại theo phong cách hiện tại, giữ phần mô tả.
 * Prompt không theo mẫu (người dùng tự viết) được giữ nguyên.
 */
function refreshSavedScenePrompt(prompt, build, styleEn, styleZh) {
  const layoutTitle = build('', '', '').split('\n')[0];
  const parts = prompt.split('\n\n---\n\n');
  if (parts.length < 2 || !parts[0].includes(layoutTitle)) return prompt;
  const body = parts.slice(1);
  if (body.length > 1 && body[body.length - 1].startsWith('Reiterate:')) body.pop();
  const description = body.join('\n\n---\n\n').replace(/^Phong cách vẽ xuyên suốt.*\n?/gm, '').trim();
  return build(description, styleEn, styleZh);
}

/**
 * Gộp mô tả bối cảnh một ảnh của AI văn bản + lệnh bố cục + phong cách thành prompt AI ảnh hoàn chỉnh
 */
function buildSceneSingleImagePrompt(description, styleEn, styleZh) {
  const imageLayoutInstruction = promptI18n.getSceneGenerateSingleImagePrompt();
  const zh = (styleZh || '').trim();
  const en = (styleEn || '').trim();

  const styleLines = [];
  if (zh) styleLines.push(`[Phong cách hình ảnh · ưu tiên cao nhất]${zh}`);
  if (en && en !== zh) styleLines.push(`MANDATORY ART STYLE: ${en}.`);
  else if (en && !zh) styleLines.push(`MANDATORY ART STYLE: ${en}.`);
  const styleHeader = styleLines.length ? `${styleLines.join('\n')}\n\n` : '';

  const tailParts = [];
  if (zh || en) tailParts.push(`Reiterate: same art style as above (${en || zh}). No people, no text.`);
  const tail = tailParts.length ? `\n\n---\n\n${tailParts.join(' ')}` : '';

  return `${styleHeader}${imageLayoutInstruction}\n\n---\n\n${description}${tail}`;
}

/**
 * Chỉ tạo (và lưu) prompt ảnh bốn góc nhìn hoàn chỉnh của bối cảnh vào scenes.polished_prompt, không kích hoạt tạo ảnh.
 * Tương ứng generateCharacterPromptOnly của nhân vật:
 *   Step 1: AI văn bản chuyển location/time/prompt (mô tả gốc) → fourViewDescription
 *   Step 2: ghép lệnh bố cục + fourViewDescription + yêu cầu bắt buộc → polished_prompt (prompt ảnh tiếng Anh hoàn chỉnh)
 * Dùng cho việc tạo sẵn bất đồng bộ sau khi trích xuất bối cảnh và nút “Tạo lại prompt”.
 */
async function generateScenePromptOnly(db, log, cfg, sceneId, modelName, style) {
  const sceneRow = db.prepare(
    'SELECT id, drama_id, location, time, prompt FROM scenes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(sceneId));
  if (!sceneRow) return { ok: false, error: 'scene not found' };

  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(sceneRow.drama_id);
  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull || {});
  mergedCfg = applySceneStyleOverride(mergedCfg, style);

  const location = (sceneRow.location || '').trim();
  const time = (sceneRow.time || '').trim();
  const rawPrompt = (sceneRow.prompt || '').trim();
  const fourViewCfg = mergedCfg;

  // Dựng đầu vào cho AI văn bản (location + time + mô tả gốc)
  const sceneDesc = [
    location ? `Địa điểm bối cảnh: ${location}` : '',
    time ? `Thời gian/khung giờ: ${time}` : '',
    rawPrompt ? `Mô tả bối cảnh: ${rawPrompt}` : '',
  ].filter(Boolean).join('\n') || location || 'Bối cảnh không rõ';

  const systemPrompt = promptI18n.getScenePolishPrompt(fourViewCfg);
  const userPrompt = `Hãy dựa vào thông tin bối cảnh sau, tạo prompt cho ảnh tham chiếu bối cảnh bốn ô:\n\n${sceneDesc}`;

  log.info('[Prompt bối cảnh] Step1 Bắt đầu tạo mô tả bốn góc nhìn', { scene_id: sceneId, location, time });

  let fourViewDescription;
  try {
    fourViewDescription = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
      model: modelName || undefined,
      max_tokens: 4000,
    });
  } catch (err) {
    log.error('[Prompt bối cảnh] AI văn bản thất bại', { error: err.message });
    return { ok: false, error: err.message };
  }

  if (!fourViewDescription || !fourViewDescription.trim()) {
    return { ok: false, error: 'AI trả về nội dung rỗng' };
  }

  const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
  const styleZh = (mergedCfg.style.default_style_zh || '').trim();
  const polishedPrompt = buildSceneFourViewImagePrompt(fourViewDescription.trim(), styleEn, styleZh);

  db.prepare('UPDATE scenes SET polished_prompt = ?, updated_at = ? WHERE id = ?').run(
    polishedPrompt, new Date().toISOString(), Number(sceneId)
  );
  log.info('[Prompt bối cảnh] Đã tạo và lưu', { scene_id: sceneId, length: polishedPrompt.length });
  return { ok: true, polished_prompt: polishedPrompt };
}

/**
 * Chỉ tạo (và lưu) prompt ảnh đơn hoàn chỉnh của bối cảnh vào scenes.polished_prompt_single, không kích hoạt tạo ảnh.
 * Tương ứng generateScenePromptOnly (bản bốn góc nhìn).
 */
async function generateSceneSinglePromptOnly(db, log, cfg, sceneId, modelName, style) {
  const sceneRow = db.prepare(
    'SELECT id, drama_id, location, time, prompt FROM scenes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(sceneId));
  if (!sceneRow) return { ok: false, error: 'scene not found' };

  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(sceneRow.drama_id);
  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull || {});
  mergedCfg = applySceneStyleOverride(mergedCfg, style);

  const location = (sceneRow.location || '').trim();
  const time = (sceneRow.time || '').trim();
  const rawPrompt = (sceneRow.prompt || '').trim();

  const sceneDesc = [
    location ? `Địa điểm bối cảnh: ${location}` : '',
    time ? `Thời gian/khung giờ: ${time}` : '',
    rawPrompt ? `Mô tả bối cảnh: ${rawPrompt}` : '',
  ].filter(Boolean).join('\n') || location || 'Bối cảnh không rõ';

  const systemPrompt = promptI18n.getScenePolishPromptSingle(mergedCfg);
  const userPrompt = `Hãy dựa vào thông tin bối cảnh sau, tạo prompt cho ảnh tham chiếu bối cảnh đơn:\n\n${sceneDesc}`;

  log.info('[Prompt bối cảnh ảnh đơn] Step1 Bắt đầu tạo mô tả', { scene_id: sceneId, location, time });

  let singleViewDescription;
  try {
    singleViewDescription = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
      model: modelName || undefined,
      max_tokens: 4000,
    });
  } catch (err) {
    log.error('[Prompt bối cảnh ảnh đơn] AI văn bản thất bại', { error: err.message });
    return { ok: false, error: err.message };
  }

  if (!singleViewDescription || !singleViewDescription.trim()) {
    return { ok: false, error: 'AI trả về nội dung rỗng' };
  }

  const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
  const styleZh = (mergedCfg.style.default_style_zh || '').trim();
  const polishedPrompt = buildSceneSingleImagePrompt(singleViewDescription.trim(), styleEn, styleZh);

  db.prepare('UPDATE scenes SET polished_prompt_single = ?, updated_at = ? WHERE id = ?').run(
    polishedPrompt, new Date().toISOString(), Number(sceneId)
  );
  log.info('[Prompt bối cảnh ảnh đơn] Đã tạo và lưu', { scene_id: sceneId, length: polishedPrompt.length });
  return { ok: true, polished_prompt_single: polishedPrompt };
}

/**
 * Tạo bốn góc nhìn bối cảnh: quy trình hai bước
 * Step 1: AI văn bản chuyển location/time/prompt thành mô tả ảnh tham chiếu bối cảnh bốn ô
 * Step 2: AI ảnh tạo ảnh tham chiếu bối cảnh bốn ô 16:9 theo mô tả
 * Nếu đã có polished_prompt (prompt hoàn chỉnh tạo sẵn) thì dùng luôn, bỏ qua Step 1
 */
async function generateSceneFourViewImage(db, log, cfg, sceneId, modelName, style) {
  const sceneRow = db.prepare(
    'SELECT id, drama_id, location, time, prompt, polished_prompt FROM scenes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(sceneId));
  if (!sceneRow) return { ok: false, error: 'scene not found' };
  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(sceneRow.drama_id);
  if (!dramaFull) return { ok: false, error: 'unauthorized' };

  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull);
  mergedCfg = applySceneStyleOverride(mergedCfg, style);
  let imagePrompt;

  if (sceneRow.polished_prompt && String(sceneRow.polished_prompt).trim()) {
    imagePrompt = refreshSavedScenePrompt(
      String(sceneRow.polished_prompt).trim(),
      buildSceneFourViewImagePrompt,
      (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim(),
      (mergedCfg.style.default_style_zh || '').trim()
    );
    log.info('[Bối cảnh bốn góc nhìn] Dùng polished_prompt đã lưu, bỏ qua AI văn bản', { scene_id: sceneId });
  } else {
    const location = (sceneRow.location || '').toString().trim();
    const time = (sceneRow.time || '').toString().trim();
    const rawPrompt = (sceneRow.prompt || '').toString().trim();
    const sceneDesc = [
      location ? `Địa điểm bối cảnh: ${location}` : '',
      time ? `Thời gian/khung giờ: ${time}` : '',
      rawPrompt ? `Mô tả bối cảnh: ${rawPrompt}` : '',
    ].filter(Boolean).join('\n');
    const inputText = sceneDesc || (location || 'Bối cảnh không rõ');

    const systemPrompt = promptI18n.getScenePolishPrompt(mergedCfg);
    const userMsg = `Hãy dựa vào thông tin bối cảnh sau, tạo prompt cho ảnh tham chiếu bối cảnh bốn ô:\n\n${inputText}`;

    log.info('[Bối cảnh bốn góc nhìn] Step1 Bắt đầu tạo prompt', { scene_id: sceneId, location, time });

    let fourViewDescription;
    try {
      fourViewDescription = await aiClient.generateText(db, log, 'text', userMsg, systemPrompt, {
        model: modelName || undefined,
        max_tokens: 4000,
      });
    } catch (err) {
      log.error('[Bối cảnh bốn góc nhìn] Step1 AI văn bản thất bại, chuyển sang dùng thẳng mô tả bối cảnh', { error: err.message });
      fourViewDescription = inputText;
    }

    const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
    const styleZh = (mergedCfg.style.default_style_zh || '').trim();
    imagePrompt = buildSceneFourViewImagePrompt(fourViewDescription, styleEn, styleZh);

    // Tiện thể lưu lại để lần sau dùng
    try {
      db.prepare('UPDATE scenes SET polished_prompt = ?, updated_at = ? WHERE id = ?').run(
        imagePrompt, new Date().toISOString(), Number(sceneId)
      );
    } catch (_) {}

    log.info('[Bối cảnh bốn góc nhìn] Step1 xong, bắt đầu Step2 tạo ảnh', { scene_id: sceneId });
  }

  const imageGen = imageClient.createAndGenerateImage(db, log, {
    drama_id: sceneRow.drama_id,
    scene_id: sceneId,
    prompt: imagePrompt,
    model: modelName || undefined,
    size: '1792x1024',
    quality: 'standard',
    provider: 'openai',
  });

  log.info('[Bối cảnh bốn góc nhìn] Step2 Đã gửi tác vụ tạo ảnh', { scene_id: sceneId, image_gen_id: imageGen?.id });

  return { ok: true, image_generation: imageGen };
}

/**
 * Tạo ảnh đơn bối cảnh: quy trình hai bước
 * Step 1: AI văn bản chuyển location/time/prompt thành mô tả bối cảnh một ảnh
 * Step 2: AI ảnh tạo một ảnh tham chiếu bối cảnh theo mô tả
 */
async function generateSceneSingleImage(db, log, cfg, sceneId, modelName, style) {
  const sceneRow = db.prepare(
    'SELECT id, drama_id, location, time, prompt, polished_prompt, polished_prompt_single FROM scenes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(sceneId));
  if (!sceneRow) return { ok: false, error: 'scene not found' };
  const dramaFull = db.prepare('SELECT id, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(sceneRow.drama_id);
  if (!dramaFull) return { ok: false, error: 'unauthorized' };

  let mergedCfg = mergeCfgStyleWithDrama(cfg, dramaFull);
  mergedCfg = applySceneStyleOverride(mergedCfg, style);
  let imagePrompt;

  // Lưu ý: chế độ ảnh đơn chỉ xét polished_prompt_single, dù polished_prompt (bốn ô) có giá trị cũng không dùng lại
  // Để tương thích dữ liệu cũ (polished_prompt cũ là nội dung bốn ô, không dùng được cho ảnh đơn)
  if (sceneRow.polished_prompt_single && String(sceneRow.polished_prompt_single).trim()) {
    imagePrompt = refreshSavedScenePrompt(
      String(sceneRow.polished_prompt_single).trim(),
      buildSceneSingleImagePrompt,
      (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim(),
      (mergedCfg.style.default_style_zh || '').trim()
    );
    log.info('[Bối cảnh ảnh đơn] Dùng polished_prompt_single đã lưu, bỏ qua AI văn bản', { scene_id: sceneId });
  } else {
    const location = (sceneRow.location || '').toString().trim();
    const time = (sceneRow.time || '').toString().trim();
    const rawPrompt = (sceneRow.prompt || '').toString().trim();
    const sceneDesc = [
      location ? `Địa điểm bối cảnh: ${location}` : '',
      time ? `Thời gian/khung giờ: ${time}` : '',
      rawPrompt ? `Mô tả bối cảnh: ${rawPrompt}` : '',
    ].filter(Boolean).join('\n');
    const inputText = sceneDesc || (location || 'Bối cảnh không rõ');

    const systemPrompt = promptI18n.getScenePolishPromptSingle(mergedCfg);
    const userMsg = `Hãy dựa vào thông tin bối cảnh sau, tạo prompt cho ảnh tham chiếu bối cảnh đơn:\n\n${inputText}`;

    log.info('[Bối cảnh ảnh đơn] Step1 Bắt đầu tạo prompt', { scene_id: sceneId, location, time });

    let singleViewDescription;
    try {
      singleViewDescription = await aiClient.generateText(db, log, 'text', userMsg, systemPrompt, {
        model: modelName || undefined,
        max_tokens: 4000,
      });
    } catch (err) {
      log.error('[Bối cảnh ảnh đơn] Step1 AI văn bản thất bại, chuyển sang dùng thẳng mô tả bối cảnh', { error: err.message });
      singleViewDescription = inputText;
    }

    const styleEn = (mergedCfg.style.default_style_en || mergedCfg.style.default_style || '').trim();
    const styleZh = (mergedCfg.style.default_style_zh || '').trim();
    imagePrompt = buildSceneSingleImagePrompt(singleViewDescription, styleEn, styleZh);

    try {
      db.prepare('UPDATE scenes SET polished_prompt_single = ?, updated_at = ? WHERE id = ?').run(
        imagePrompt, new Date().toISOString(), Number(sceneId)
      );
    } catch (_) {}

    log.info('[Bối cảnh ảnh đơn] Step1 xong, bắt đầu Step2 tạo ảnh', { scene_id: sceneId });
  }

  const imageGen = imageClient.createAndGenerateImage(db, log, {
    drama_id: sceneRow.drama_id,
    scene_id: sceneId,
    prompt: imagePrompt,
    model: modelName || undefined,
    size: '1792x1024',
    quality: 'standard',
    provider: 'openai',
  });

  log.info('[Bối cảnh ảnh đơn] Step2 Đã gửi tác vụ tạo ảnh', { scene_id: sceneId, image_gen_id: imageGen?.id });

  return { ok: true, image_generation: imageGen };
}

/**
 * Trích ngược mô tả bối cảnh từ ảnh có sẵn, cập nhật trường prompt.
 */
async function extractSceneFromImage(db, log, cfg, sceneId) {
  const { generateTextWithVision, resolveEntityImageSource, EXTRACT_PROMPTS } = require('./aiClient');

  const sceneRow = db.prepare(
    'SELECT id, location, time, image_url, local_path, extra_images, ref_image FROM scenes WHERE id = ? AND deleted_at IS NULL'
  ).get(Number(sceneId));
  if (!sceneRow) return { ok: false, error: 'scene not found' };

  const imgSrc = resolveEntityImageSource(sceneRow, cfg);
  if (!imgSrc) return { ok: false, error: 'Bối cảnh này chưa có ảnh tham chiếu, hãy tải ảnh lên trước' };

  const locationLabel = [sceneRow.location, sceneRow.time].filter(Boolean).join(' · ') || 'Bối cảnh';
  const { system: systemPrompt, user: userFn } = EXTRACT_PROMPTS.scene;
  const userPrompt = userFn(locationLabel);

  let prompt;
  try {
    prompt = await generateTextWithVision(db, log, 'text', userPrompt, systemPrompt, imgSrc, { max_tokens: 2000 });
  } catch (err) {
    log.error('[extractSceneFromImage] Gọi AI thất bại', { sceneId, error: err.message });
    const errMsg = /image|vision|visual|multimodal/i.test(err.message)
      ?`Mô hình AI không hỗ trợ nhận diện ảnh, hãy dùng mô hình hỗ trợ thị giác (như GPT-4o, Gemini 1.5…) trong "Cấu hình AI"[Lỗi gốc: ${err.message.slice(0, 120)}]`
      : `AI phân tích thất bại: ${err.message}`;
    return { ok: false, error: errMsg };
  }

  db.prepare('UPDATE scenes SET prompt = ?, updated_at = ? WHERE id = ?')
    .run(prompt, new Date().toISOString(), Number(sceneId));

  log.info('[extractSceneFromImage] Trích xuất mô tả bối cảnh thành công', { sceneId, prompt_len: prompt.length });
  return { ok: true, prompt };
}

module.exports = {
  refreshSavedScenePrompt,
  buildSceneFourViewImagePrompt,
  buildSceneSingleImagePrompt,
  updateScene,
  updateScenePrompt,
  deleteScene,
  createScene,
  createSceneForEpisode,
  deleteScenesByEpisodeId,
  listByDramaId,
  getSceneById,
  generateSceneFourViewImage,
  generateSceneSingleImage,
  generateScenePromptOnly,
  generateSceneSinglePromptOnly,
  extractSceneFromImage,
};
