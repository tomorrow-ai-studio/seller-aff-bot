function list(db, query) {
  let sql = 'FROM image_generations WHERE deleted_at IS NULL';
  const params = [];
  if (query.drama_id) {
    sql += ' AND drama_id = ?';
    params.push(query.drama_id);
  }
  if (query.storyboard_id) {
    sql += ' AND storyboard_id = ?';
    params.push(query.storyboard_id);
  }
  if (query.frame_type) {
    sql += ' AND frame_type = ?';
    params.push(query.frame_type);
  }
  if (query.status) {
    sql += ' AND status = ?';
    params.push(query.status);
  }
  const countRow = db.prepare('SELECT COUNT(*) as total ' + sql).get(...params);
  const total = countRow.total || 0;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.page_size, 10) || 20));
  const offset = (page - 1) * pageSize;
  const rows = db.prepare('SELECT * ' + sql + ' ORDER BY created_at DESC LIMIT ? OFFSET ?').all(...params, pageSize, offset);
  return { items: rows.map(rowToItem), total, page, pageSize };
}

function rowToItem(r) {
  return {
    id: r.id,
    storyboard_id: r.storyboard_id,
    drama_id: r.drama_id,
    scene_id: r.scene_id ?? undefined,
    character_id: r.character_id,
    provider: r.provider,
    prompt: r.prompt,
    model: r.model,
    image_url: r.image_url,
    local_path: r.local_path,
    status: r.status,
    task_id: r.task_id,
    error_msg: r.error_msg,
    frame_type: r.frame_type ?? undefined,
    created_at: r.created_at,
    updated_at: r.updated_at,
    completed_at: r.completed_at,
  };
}

function getById(db, id) {
  const r = db.prepare('SELECT * FROM image_generations WHERE id = ? AND deleted_at IS NULL').get(Number(id));
  return r ? rowToItem(r) : null;
}

const path = require('path');
const { mentionsCharacterName } = require('../utils/characterNameMatch');
const angleService = require('./angleService');
const fs = require('fs');
const imageClient = require('./imageClient');
const taskService = require('./taskService');
const uploadService = require('./uploadService');
const storageLayout = require('./storageLayout');
const textProvider = require('./textProvider');
const aiClient = require('./aiClient');
const promptI18n = require('./promptI18n');

const LAST_FRAME_TYPES = new Set(['last', 'storyboard_last', 'tail', 'last_frame']);

function isLastFrameType(frameType) {
  if (frameType == null || frameType === '') return false;
  return LAST_FRAME_TYPES.has(String(frameType).toLowerCase());
}

/** Khi tạo bản ghi: chỉ khung hình cuối mới ghi use_first_frame_layout_lock; mặc định 1 (chèn ảnh tham chiếu vị trí của khung hình đầu) */
function resolveUseFirstFrameLayoutLock(req, frameType) {
  if (!isLastFrameType(frameType)) return null;
  const v = req?.use_first_frame_layout_lock;
  if (v === false || v === 0 || v === '0') return 0;
  if (v === true || v === 1 || v === '1') return 1;
  return 1;
}

/** Khi xử lý tác vụ: khung hình cuối và không tắt rõ ràng thì bật khoá vị trí theo khung hình đầu */
function rowUseFirstFrameLayoutLock(row) {
  if (!row || !isLastFrameType(row.frame_type)) return false;
  const v = row.use_first_frame_layout_lock;
  if (v === 0 || v === false) return false;
  return true;
}

/**
 * Tách ảnh lưới bốn ô thành 4 ảnh con, lưu cục bộ và tạo bản ghi riêng cho từng ảnh trong bảng image_generations.
 * @param {string} absLocalPath  Đường dẫn tuyệt đối của ảnh (sharp dùng để đọc)
 * @param {string} storagePath   Đường dẫn tuyệt đối của thư mục lưu trữ gốc (dùng tính đường dẫn tương đối ghi vào DB)
 * @param {string} imageUrl_     URL từ xa của ảnh gốc (dùng suy ra URL ảnh con)
 * frame_type lần lượt là quad_panel_0~3, ứng với trên trái/trên phải/dưới trái/dưới phải.
 */
async function splitQuadGridToImages(db, log, originalRow, absLocalPath, storagePath, imageUrl_) {
  if (!absLocalPath) {
    log.warn('[Tách lưới bốn ô] Thiếu đường dẫn file cục bộ, bỏ qua việc tách', { id: originalRow.id });
    return;
  }
  let sharp;
  try {
    sharp = require('sharp');
  } catch (e) {
    log.warn('[Tách lưới bốn ô] sharp chưa được cài, bỏ qua việc tách', { error: e.message });
    return;
  }
  try {
    // Windows: tránh để libvips mở trực tiếp đường dẫn có ký tự non-ASCII; đọc vào Buffer, ghi ra bằng fs.writeFileSync
    const inputBuf = fs.readFileSync(absLocalPath);
    const meta = await sharp(inputBuf).metadata();
    const w = meta.width;
    const h = meta.height;
    const hw = Math.floor(w / 2);
    const hh = Math.floor(h / 2);
    // 4 góc phần tư: trên trái(0), trên phải(1), dưới trái(2), dưới phải(3)
    const quadrants = [
      { left: 0,  top: 0,  width: hw,     height: hh,     idx: 0 },
      { left: hw, top: 0,  width: w - hw, height: hh,     idx: 1 },
      { left: 0,  top: hh, width: hw,     height: h - hh, idx: 2 },
      { left: hw, top: hh, width: w - hw, height: h - hh, idx: 3 },
    ];
    const labels = ['Trên trái', 'Trên phải', 'Dưới trái', 'Dưới phải'];
    const absDir = path.dirname(absLocalPath);
    const ext = path.extname(absLocalPath) || '.jpg';
    const base = path.basename(absLocalPath, ext);
    const now = new Date().toISOString();
    for (const q of quadrants) {
      try {
        const panelFilename = `${base}_panel${q.idx}${ext}`;
        // Đường dẫn tuyệt đối (để ghi file)
        const absPanelPath = path.join(absDir, panelFilename);
        // Đường dẫn tương đối (lưu DB, cùng định dạng với ảnh gốc: images/ig_xxx_panel0.jpg)
        const relPanelPath = path.relative(storagePath, absPanelPath).replace(/\\/g, '/');
        // Cắt bằng sharp và thêm nhãn góc SVG
        const labelSvg = `<svg width="${q.width}" height="${q.height}">
  <rect x="4" y="4" width="82" height="24" rx="4" fill="rgba(0,0,0,0.55)"/>
  <text x="45" y="21" font-size="14" fill="white" font-family="sans-serif" text-anchor="middle">${labels[q.idx]}</text>
</svg>`;
        const panelBuf = await sharp(inputBuf)
          .extract({ left: q.left, top: q.top, width: q.width, height: q.height })
          .composite([{ input: Buffer.from(labelSvg, 'utf8'), top: 0, left: 0 }])
          .jpeg({ quality: 92 })
          .toBuffer();
        fs.writeFileSync(absPanelPath, panelBuf);
        // Suy ra URL từ xa (cùng thư mục với ảnh gốc, chỉ đổi tên file)
        const panelImageUrl = imageUrl_
          ? imageUrl_.replace(/[^/\\]+$/, panelFilename)
          : null;
        // Chèn bản ghi image_generation (status=completed, dùng được ngay)
        db.prepare(
          `INSERT INTO image_generations (storyboard_id, drama_id, scene_id, character_id, provider, prompt, model, frame_type, image_url, local_path, status, created_at, updated_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`
        ).run(
          originalRow.storyboard_id ?? null,
          originalRow.drama_id ?? 0,
          originalRow.scene_id ?? null,
          originalRow.character_id ?? null,
          originalRow.provider || 'system',
          `[${labels[q.idx]}] ${originalRow.prompt || ''}`.slice(0, 1000),
          originalRow.model ?? null,
          `quad_panel_${q.idx}`,
          panelImageUrl,
          relPanelPath,
          now, now, now
        );
        log.info(`[Tách lưới bốn ô] Đã lưu ô ${q.idx}(${labels[q.idx]})`, { rel_path: relPanelPath });
      } catch (panelErr) {
        log.warn(`[Tách lưới bốn ô] Ô ${q.idx} thất bại`, { error: panelErr.message });
      }
    }
    log.info('[Tách lưới bốn ô] Hoàn tất', { original_id: originalRow.id, storyboard_id: originalRow.storyboard_id });
  } catch (err) {
    log.warn('[Tách lưới bốn ô] Thất bại toàn bộ', { error: err.message });
  }
}

/**
 * Chế độ lưới bốn ô: dùng AI tạo 4 prompt khung hình rồi ghép thành một prompt ảnh dạng lưới bốn ô
 * để model tạo ảnh xuất trực tiếp một ảnh chuỗi 2×2
 */
async function buildQuadGridPrompt(db, log, cfg, storyboardId, model) {
  // require bên trong hàm để tránh phụ thuộc vòng
  const framePromptService = require('./framePromptService');
  const sb = framePromptService.loadStoryboard(db, storyboardId);
  if (!sb) return null;
  const scene = framePromptService.loadScene(db, sb.scene_id);
  const characterNames = framePromptService.loadStoryboardCharacterNames(db, storyboardId);

  // Bốn ô dùng góc máy khác biệt rõ rệt, để người dùng chọn bố cục đẹp nhất
  const QUAD_PANEL_ANGLES = ['ngang tầm mắt', 'góc thấp', 'góc cao', 'mặt bên'];
  const QUAD_PANEL_ANGLE_LABELS_EN = [
    'eye-level shot',
    'low-angle upward shot',
    'high-angle downward shot (bird\'s eye)',
    'side-angle profile shot',
  ];
  const [sbFirst, sbKey1, sbKey2, sbLast] = QUAD_PANEL_ANGLES.map((a) => ({ ...sb, angle: a }));

  log.info('[Lưới bốn ô] Bắt đầu tạo prompt 4 khung hình (bốn góc máy)', {
    storyboard_id: storyboardId,
    angles: QUAD_PANEL_ANGLES,
  });
  const [first, key1, key2, last] = await Promise.all([
    framePromptService.generateSingleFrameExported(db, log, cfg, sbFirst, scene, characterNames, model || undefined, 'first'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sbKey1, scene, characterNames, model || undefined, 'key'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sbKey2, scene, characterNames, model || undefined, 'key'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sbLast, scene, characterNames, model || undefined, 'last'),
  ]);
  log.info('[Lưới bốn ô] Đã tạo xong prompt 4 khung hình', { storyboard_id: storyboardId });
  log.info('[Lưới bốn ô] first.prompt:\n' + first.prompt);
  log.info('[Lưới bốn ô] key1.prompt:\n' + key1.prompt);
  log.info('[Lưới bốn ô] key2.prompt:\n' + key2.prompt);
  log.info('[Lưới bốn ô] last.prompt:\n' + last.prompt);

  const rawStyle = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').toString().trim();
  const styleZhGrid = (cfg?.style?.default_style_zh || '').toString().trim();
  const styleHeadGrid = [
    styleZhGrid ?`[Phong cách hình ảnh · ưu tiên cao nhất]${styleZhGrid}` :'',
    rawStyle && rawStyle !== styleZhGrid ? `MANDATORY ART STYLE: ${rawStyle}.` : rawStyle ? `MANDATORY ART STYLE: ${rawStyle}.` : '',
  ].filter(Boolean).join('\n');
  const styleNote = !styleHeadGrid && rawStyle ? `. Art style: ${rawStyle}` : '';
  const quadCore = `Create a 2x2 grid storyboard image with EXACTLY 4 equal-sized panels arranged in 2 rows and 2 columns (like a coordinate quadrant layout). Each panel occupies exactly one quadrant of the image. NO borders of any color (black, white, gray), NO dividing lines, NO frames between panels — the 4 panels must be seamlessly adjacent with no gaps or separators${styleNote}.

Each panel uses a DIFFERENT camera angle to show the same scene from varied perspectives — this is intentional and required.

TOP ROW (left to right):
[Panel 1 - top-left quadrant, ${QUAD_PANEL_ANGLE_LABELS_EN[0]}, initial state]: ${first.prompt}
[Panel 2 - top-right quadrant, ${QUAD_PANEL_ANGLE_LABELS_EN[1]}, key action moment]: ${key1.prompt}

BOTTOM ROW (left to right):
[Panel 3 - bottom-left quadrant, ${QUAD_PANEL_ANGLE_LABELS_EN[2]}, action continuation]: ${key2.prompt}
[Panel 4 - bottom-right quadrant, ${QUAD_PANEL_ANGLE_LABELS_EN[3]}, final state]: ${last.prompt}

CRITICAL LAYOUT RULES: The image MUST be divided into 4 equal quadrants in a 2x2 grid. Do NOT arrange panels in a single strip. Do NOT add any black or dark borders/frames around the panels. Each panel is self-contained with consistent character appearance and art style. The camera angle MUST visually differ between panels as specified above.`;
  const quadPrompt = (styleHeadGrid ? `${styleHeadGrid}\n\n` : '') + quadCore;
  log.info('[Lưới bốn ô] FINAL IMAGE PROMPT (gửi cho AI ảnh):\n' + quadPrompt);
  return quadPrompt;
}

/**
 * Chế độ lưới chín ô: dùng AI tạo 9 prompt khung hình rồi ghép thành prompt ảnh chuỗi 3×3
 * 9 ô mỗi ô một góc máy khác nhau, bao quát các góc nhìn điện ảnh phổ biến để người dùng chọn bố cục đẹp nhất
 */
async function buildNineGridPrompt(db, log, cfg, storyboardId, model) {
  const framePromptService = require('./framePromptService');
  const sb = framePromptService.loadStoryboard(db, storyboardId);
  if (!sb) return null;
  const scene = framePromptService.loadScene(db, sb.scene_id);
  const characterNames = framePromptService.loadStoryboardCharacterNames(db, storyboardId);

  // 9 góc máy khác biệt rõ rệt
  const NINE_PANEL_ANGLES = ['ngang tầm mắt', 'góc thấp', 'góc cao', 'bên trái', 'bên phải', 'phía sau', 'cực thấp', 'góc cao chim bay', 'chéo 45 độ'];
  const NINE_PANEL_ANGLE_LABELS_EN = [
    'eye-level shot',
    'low-angle upward shot',
    'high-angle downward shot (bird\'s eye)',
    'left profile side shot',
    'right profile side shot',
    'rear shot from behind the character',
    'extreme low angle (worm\'s eye view)',
    'extreme high angle (aerial top-down view)',
    'diagonal 45-degree angle shot',
  ];
  // Phân bố theo dòng thời gian: khung đầu × 1, khung chính × 7, khung cuối × 1
  const frameKinds = ['first', 'key', 'key', 'key', 'key', 'key', 'key', 'key', 'last'];
  const sbVariants = NINE_PANEL_ANGLES.map((a) => ({ ...sb, angle: a }));

  log.info('[Lưới chín ô] Bắt đầu tạo prompt 9 khung hình (chín góc máy)', { storyboard_id: storyboardId, angles: NINE_PANEL_ANGLES });
  const frames = await Promise.all(
    sbVariants.map((sbv, i) =>
      framePromptService.generateSingleFrameExported(db, log, cfg, sbv, scene, characterNames, model || undefined, frameKinds[i])
    )
  );
  log.info('[Lưới chín ô] Đã tạo xong prompt 9 khung hình', { storyboard_id: storyboardId });
  frames.forEach((f, i) => log.info(`[Lưới chín ô] panel${i}.prompt:\n` + f.prompt));

  const rawStyle = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').toString().trim();
  const styleZhGrid = (cfg?.style?.default_style_zh || '').toString().trim();
  const styleHeadGrid = [
    styleZhGrid ?`[Phong cách hình ảnh · ưu tiên cao nhất]${styleZhGrid}` :'',
    rawStyle && rawStyle !== styleZhGrid ? `MANDATORY ART STYLE: ${rawStyle}.` : rawStyle ? `MANDATORY ART STYLE: ${rawStyle}.` : '',
  ].filter(Boolean).join('\n');
  const styleNote = !styleHeadGrid && rawStyle ? `. Art style: ${rawStyle}` : '';
  const ROWS = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
  ];
  const rowNames = ['TOP ROW', 'MIDDLE ROW', 'BOTTOM ROW'];
  const colNames = ['left', 'center', 'right'];
  const panelDescs = frames.map((f, i) => `[Panel ${i + 1} - ${colNames[i % 3]}, ${NINE_PANEL_ANGLE_LABELS_EN[i]}]: ${f.prompt}`);

  const rowBlocks = ROWS.map((cols, r) =>
    `${rowNames[r]} (left to right):\n` + cols.map((c) => panelDescs[c]).join('\n')
  ).join('\n\n');

  const nineCore = `Create a 3x3 grid storyboard image with EXACTLY 9 equal-sized panels arranged in 3 rows and 3 columns. Each panel occupies exactly one cell of the 3×3 grid. NO borders of any color (black, white, gray), NO dividing lines, NO frames between panels — all 9 panels must be seamlessly adjacent with no gaps or separators${styleNote}.

Each panel uses a DIFFERENT camera angle to show the same scene from varied cinematic perspectives — this is intentional and required.

${rowBlocks}

CRITICAL LAYOUT RULES: The image MUST be divided into 9 equal cells in a 3×3 grid. Do NOT arrange panels in a single strip. Do NOT add any borders or frames. Each panel is self-contained with consistent character appearance and art style. The camera angle MUST visually differ between panels as specified above.`;
  const ninePrompt = (styleHeadGrid ? `${styleHeadGrid}\n\n` : '') + nineCore;
  log.info('[Lưới chín ô] FINAL IMAGE PROMPT (gửi cho AI ảnh):\n' + ninePrompt);
  return ninePrompt;
}

/**
 * Tách lưới chín ô: tách một ảnh ghép 3×3 thành 9 ảnh độc lập, ghi vào image_generations
 * frame_type lần lượt là nine_panel_0~8, xếp theo lưới 3×3 từ trên trái đến dưới phải.
 */
async function splitNineGridToImages(db, log, originalRow, absLocalPath, storagePath, imageUrl_) {
  if (!absLocalPath) {
    log.warn('[Tách lưới chín ô] Thiếu đường dẫn file cục bộ, bỏ qua việc tách', { id: originalRow.id });
    return;
  }
  let sharp;
  try {
    sharp = require('sharp');
  } catch (e) {
    log.warn('[Tách lưới chín ô] sharp chưa được cài, bỏ qua việc tách', { error: e.message });
    return;
  }
  const labels = ['Trên trái', 'Trên giữa', 'Trên phải', 'Giữa trái', 'Chính giữa', 'Giữa phải', 'Dưới trái', 'Dưới giữa', 'Dưới phải'];
  try {
    const inputBuf = fs.readFileSync(absLocalPath);
    const meta = await sharp(inputBuf).metadata();
    const w = meta.width;
    const h = meta.height;
    const cw = Math.floor(w / 3);
    const ch = Math.floor(h / 3);
    // 9 ô: hàng×cột, xử lý phần dư để phủ kín không hở
    const cells = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const left = col * cw;
        const top  = row * ch;
        const width  = col === 2 ? w - left : cw;
        const height = row === 2 ? h - top  : ch;
        cells.push({ left, top, width, height, idx: row * 3 + col });
      }
    }
    const absDir = path.dirname(absLocalPath);
    const ext = path.extname(absLocalPath) || '.jpg';
    const base = path.basename(absLocalPath, ext);
    const now = new Date().toISOString();
    for (const c of cells) {
      try {
        const panelFilename = `${base}_panel${c.idx}${ext}`;
        const absPanelPath = path.join(absDir, panelFilename);
        const relPanelPath = path.relative(storagePath, absPanelPath).replace(/\\/g, '/');
        const labelSvg = `<svg width="${c.width}" height="${c.height}">
  <rect x="4" y="4" width="82" height="24" rx="4" fill="rgba(0,0,0,0.55)"/>
  <text x="45" y="21" font-size="14" fill="white" font-family="sans-serif" text-anchor="middle">${labels[c.idx]}</text>
</svg>`;
        const panelBuf = await sharp(inputBuf)
          .extract({ left: c.left, top: c.top, width: c.width, height: c.height })
          .composite([{ input: Buffer.from(labelSvg, 'utf8'), top: 0, left: 0 }])
          .jpeg({ quality: 92 })
          .toBuffer();
        fs.writeFileSync(absPanelPath, panelBuf);
        const panelImageUrl = imageUrl_ ? imageUrl_.replace(/[^/\\]+$/, panelFilename) : null;
        db.prepare(
          `INSERT INTO image_generations (storyboard_id, drama_id, scene_id, provider, prompt, model, frame_type, image_url, local_path, status, created_at, updated_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`
        ).run(
          originalRow.storyboard_id ?? null,
          originalRow.drama_id ?? 0,
          originalRow.scene_id ?? null,
          originalRow.provider || 'system',
          `[${labels[c.idx]}] ${originalRow.prompt || ''}`.slice(0, 1000),
          originalRow.model ?? null,
          `nine_panel_${c.idx}`,
          panelImageUrl,
          relPanelPath,
          now, now, now
        );
        log.info(`[Tách lưới chín ô] Đã lưu ô ${c.idx}(${labels[c.idx]})`, { rel_path: relPanelPath });
      } catch (panelErr) {
        log.warn(`[Tách lưới chín ô] Ô ${c.idx} thất bại`, { error: panelErr.message });
      }
    }
    log.info('[Tách lưới chín ô] Hoàn tất', { original_id: originalRow.id, storyboard_id: originalRow.storyboard_id });
  } catch (err) {
    log.warn('[Tách lưới chín ô] Thất bại toàn bộ', { error: err.message });
  }
}

/**
 * Chuyển aspect_ratio (vd. "9:16") thành chuỗi size tạo ảnh (vd. "720*1280")
 * DashScope/Wan dùng định dạng W*H, OpenAI dùng WxH; trả về thống nhất W*H, callDashScopeImageApi sẽ gọi dashScopeSize để kiểm tra lần cuối
 */
function aspectRatioToSize(aspectRatio) {
  // Dùng thống nhất định dạng WxH (x thường): dashScopeSize() của DashScope đổi x thành * và tự co giãn
  // Mọi kích thước đều >= 3,686,400 pixel, đáp ứng yêu cầu pixel tối thiểu của ChatFire/API tương thích OpenAI
  const map = {
    '16:9':  '2560x1440',
    '9:16':  '1440x2560',
    '1:1':   '1920x1920',
    '4:3':   '2240x1680',
    '3:4':   '1680x2240',
    '21:9':  '2940x1260',
  };
  return map[aspectRatio] || null;
}

/** Phân tích image_generations.size / kết quả aspectRatioToSize, vd. 2560x1440 */
function parseTargetPixelsFromSizeString(sizeStr) {
  if (!sizeStr || typeof sizeStr !== 'string') return null;
  const m = String(sizeStr).trim().toLowerCase().replace(/\s/g, '').match(/^(\d+)[x*](\d+)$/);
  if (!m) return null;
  const w = parseInt(m[1], 10);
  const h = parseInt(m[2], 10);
  if (!w || !h) return null;
  return { w, h };
}

/**
 * Co ảnh đã lưu xuống đĩa về đúng kích thước mục tiêu Step3 (contain + viền đen, không cắt chủ thể), tránh việc pixel đầu ra lệch làm tham chiếu phân cảnh/video không nhất quán.
 * Windows: libvips thường lỗi khi mở đường dẫn chứa thư mục non-ASCII, nên để Node đọc vào Buffer rồi đưa cho sharp.
 */
async function normalizeLocalImageToTargetSize(absPath, sizeStr, log, meta) {
  const dim = parseTargetPixelsFromSizeString(sizeStr);
  if (!dim || !absPath || !fs.existsSync(absPath)) return;
  let sharpLib;
  try {
    sharpLib = require('sharp');
  } catch (_) {
    log.warn('[Tạo ảnh] sharp không khả dụng, bỏ qua căn chỉnh kích thước', meta || {});
    return;
  }
  try {
    const inputBuf = fs.readFileSync(absPath);
    const metaIn = await sharpLib(inputBuf).metadata();
    if (metaIn.width === dim.w && metaIn.height === dim.h) {
      log.info('[Tạo ảnh] Kích thước đầu ra đã khớp mục tiêu', { ...meta, size: `${dim.w}x${dim.h}` });
      return;
    }
    const ext = path.extname(absPath).toLowerCase();
    const containBg = { r: 0, g: 0, b: 0, alpha: 1 };
    const pipeline = sharpLib(inputBuf).resize(dim.w, dim.h, {
      fit: 'contain',
      position: 'centre',
      background: containBg,
    });
    let buf;
    if (ext === '.png') {
      buf = await pipeline.png({ compressionLevel: 6 }).toBuffer();
    } else if (ext === '.webp') {
      buf = await pipeline.webp({ quality: 90 }).toBuffer();
    } else {
      buf = await pipeline.jpeg({ quality: 92 }).toBuffer();
    }
    fs.writeFileSync(absPath, buf);
    log.info('[Tạo ảnh] Đã căn chỉnh kích thước đầu ra', {
      ...meta,
      target: `${dim.w}x${dim.h}`,
      before: `${metaIn.width}x${metaIn.height}`,
    });
  } catch (e) {
    log.warn('[Tạo ảnh] Căn chỉnh kích thước thất bại (giữ ảnh gốc)', { ...meta, error: e.message });
  }
}

/**
 * Khi pixel Gemini/một số trạm trung chuyển trả về không khớp size yêu cầu, letterbox lần hai (trong dung sai thì bỏ qua); gọi sau normalizeLocalImageToTargetSize.
 */
async function normalizeSavedImageToTargetPixels(absPath, sizeStr, log, ctx) {
  const dim = parseTargetPixelsFromSizeString(sizeStr);
  if (!dim) return;
  let sharpLib;
  try { sharpLib = require('sharp'); } catch { return; }
  if (!absPath || !fs.existsSync(absPath)) return;
  const tw = dim.w;
  const th = dim.h;
  const tmp = absPath + '.__norm_tmp__';
  try {
    const meta = await sharpLib(absPath).metadata();
    const ow = meta.width;
    const oh = meta.height;
    if (!ow || !oh) return;
    const targetR = tw / th;
    const outR = ow / oh;
    const ratioClose = Math.abs(outR - targetR) / Math.max(targetR, outR, 0.01) <= 0.02;
    const pixelClose = Math.abs(ow - tw) / tw <= 0.06 && Math.abs(oh - th) / th <= 0.06;
    if (ratioClose && pixelClose) {
      log.info('[Tạo ảnh] Pixel đầu ra đã khớp mục tiêu (bỏ qua hiệu chỉnh)', { ...ctx, px: `${ow}x${oh}`, target: `${tw}x${th}` });
      return;
    }
    log.info('[Tạo ảnh] Pixel đầu ra không khớp mục tiêu, hiệu chỉnh letterbox', {
      ...ctx,
      before: `${ow}x${oh}`,
      target: `${tw}x${th}`,
    });
    const fmt = (meta.format || '').toLowerCase();
    let pipeline = sharpLib(absPath).rotate().resize(tw, th, {
      fit: 'contain',
      position: 'centre',
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    });
    if (fmt === 'png') {
      await pipeline.png({ compressionLevel: 6 }).toFile(tmp);
    } else if (fmt === 'webp') {
      await pipeline.webp({ quality: 90 }).toFile(tmp);
    } else {
      await pipeline.jpeg({ quality: 92, mozjpeg: true }).toFile(tmp);
    }
    fs.unlinkSync(absPath);
    fs.renameSync(tmp, absPath);
    log.info('[Tạo ảnh] Hiệu chỉnh letterbox hoàn tất', { ...ctx });
  } catch (e) {
    log.warn('[Tạo ảnh] Hiệu chỉnh kích thước đầu ra thất bại (giữ ảnh gốc)', { ...ctx, error: e.message });
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch (_) {}
  }
}

function mergePromptWithStyle(prompt, style) {
  const base = (prompt || '').toString().trim();
  const styleText = (style || '').toString().trim();
  if (!styleText) return base;
  if (!base) return styleText;
  const lowerBase = base.toLowerCase();
  const lowerStyle = styleText.toLowerCase();
  if (lowerBase.includes(lowerStyle)) return base;
  return base + ', ' + styleText;
}

function create(db, log, req) {
  // Đợt tạo hàng loạt có thể còn giữ id của phân cảnh đã bị tạo lại: chặn để không tốn hạn mức ảnh
  if (req.storyboard_id != null && !db.prepare('SELECT 1 FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(Number(req.storyboard_id))) {
    throw new Error('Phân cảnh không tồn tại');
  }
  const now = new Date().toISOString();
  const task = taskService.createTask(db, log, 'image_generation', String(req.drama_id || ''));
  const taskId = task.id;
  const frameType = req.frame_type ?? null;
  const sceneId = req.scene_id != null ? Number(req.scene_id) : null;
  const refImagesJson =
    req.reference_images && Array.isArray(req.reference_images)
      ? JSON.stringify(req.reference_images.slice(0, 10))
      : null;
  if (req.reference_images && Array.isArray(req.reference_images)) {
    log.info('Đường dẫn đầy đủ reference_images (tham số yêu cầu)', {
      image_gen_create: true,
      count: req.reference_images.length,
      reference_images: req.reference_images,
    });
  }
  const mergedPrompt = mergePromptWithStyle(req.prompt || '', req.style);
  // Ưu tiên size truyền trực tiếp trong yêu cầu; kế đó đổi aspect_ratio thành size; nếu không có thì lưu NULL để processImageGeneration đọc từ metadata của drama
  let reqSize = req.size || null;
  if (!reqSize && req.aspect_ratio) {
    reqSize = aspectRatioToSize(req.aspect_ratio) || null;
  }
  const useFirstFrameLayoutLock = resolveUseFirstFrameLayoutLock(req, frameType);
  const info = db.prepare(
    `INSERT INTO image_generations (storyboard_id, drama_id, scene_id, provider, prompt, negative_prompt, model, frame_type, reference_images, use_first_frame_layout_lock, size, status, task_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
  ).run(
    req.storyboard_id ?? null,
    Number(req.drama_id) || 0,
    sceneId,
    req.provider || 'openai',
    mergedPrompt,
    req.negative_prompt ?? null,
    req.model ?? null,
    frameType,
    refImagesJson,
    useFirstFrameLayoutLock,
    reqSize,
    taskId,
    now,
    now
  );
  const imageGenId = info.lastInsertRowid;
  if (!imageGenId) throw new Error('insert failed');
  setImmediate(() => {
    processImageGeneration(db, log, imageGenId);
  });
  return { id: imageGenId, task_id: taskId, status: 'pending', ...getById(db, imageGenId) };
}

/**
 * Xử lý tạo ảnh bất đồng bộ: đồng bộ với Go ProcessImageGeneration, gọi API tạo ảnh và cập nhật bản ghi cùng tác vụ
 */
function notifyFreeCanvasImage(db, generationId, patch) {
  try {
    require('./freeCanvas/complete').noteFreeCanvasResult(db, {
      generation_id: generationId,
      kind: 'image',
      ...patch,
    });
  } catch (_) {}
}

const COSTUME_LOCK_TITLE = 'TRANG PHỤC BẮT BUỘC (giống hệt giữa mọi phân cảnh)';

/** Ảnh tham chiếu không đủ giữ trang phục: ghi thêm bằng chữ trang phục của từng nhân vật có ảnh tham chiếu. */
function appendCostumeLock(db, dramaId, prompt, referenceNote) {
  if (!referenceNote || prompt.includes(COSTUME_LOCK_TITLE)) return prompt;
  const lines = [];
  for (const m of referenceNote.matchAll(/^Image (\d+): character appearance reference for "([^"]+)"/gm)) {
    const row = db.prepare('SELECT appearance FROM characters WHERE drama_id = ? AND name = ? AND deleted_at IS NULL')
      .get(Number(dramaId), m[2]);
    const outfit = String(row?.appearance || '')
      .split(/(?<=\.)\s+/)
      .filter((x) => /trang phục|ăn mặc|(^|\s)(mặc|áo|váy|quần|giày|dép)(\s|[,.]|$)/i.test(x))
      .join(' ');
    lines.push(`- ${m[2]} (Image ${m[1]}): ${outfit || 'đúng trang phục trong ảnh tham chiếu.'}`);
  }
  if (!lines.length) return prompt;
  return `${prompt.trimEnd()}\n\n${COSTUME_LOCK_TITLE}: mỗi nhân vật mặc đúng bộ đồ, đúng màu như ảnh tham chiếu của mình; không đổi, không thêm bớt.\nSame outfit and colors as each character reference image.\n${lines.join('\n')}`;
}

async function processImageGeneration(db, log, imageGenId) {
  const t0 = Date.now();
  const elapsed = () => `${Date.now() - t0}ms`;

  const row = db.prepare('SELECT * FROM image_generations WHERE id = ? AND deleted_at IS NULL').get(Number(imageGenId));
  if (!row) {
    log.error('[Tạo ảnh] Bản ghi không tồn tại', { id: imageGenId });
    return;
  }
  if (row.status !== 'pending') {
    log.info('[Tạo ảnh] Đã được xử lý, bỏ qua', { id: imageGenId, status: row.status });
    return;
  }

  log.info('[Tạo ảnh] ▶ Bắt đầu', {
    id: imageGenId,
    storyboard_id: row.storyboard_id,
    scene_id: row.scene_id,
    drama_id: row.drama_id,
    model: row.model,
    prompt_preview: (row.prompt || '').slice(0, 80),
  });

  const now = new Date().toISOString();
  try {
    db.prepare('UPDATE image_generations SET status = ?, updated_at = ? WHERE id = ?').run('processing', now, imageGenId);
    const imageServiceType = row.storyboard_id ? 'storyboard_image' : 'image';

    // ── Chế độ lưới bốn ô: tạo prompt 4 khung hình trước, rồi ghép thành prompt tổng hợp ──────────────────
    if (row.frame_type === 'quad_grid' && row.storyboard_id) {
      try {
        const loadConfig = require('../config').loadConfig;
        const cfg = loadConfig();

        // Trước tiên kiểm tra phân cảnh này đã có cache prompt lưới bốn ô hoàn thành chưa
        const cachedRow = db.prepare(
          `SELECT prompt FROM image_generations
            WHERE storyboard_id = ? AND frame_type = 'quad_grid'
              AND prompt IS NOT NULL AND prompt != ''
              AND status = 'completed'
              AND id != ?
            ORDER BY created_at DESC LIMIT 1`
        ).get(Number(row.storyboard_id), imageGenId);

        // Chỉ dùng lại prompt cache bản mới có đánh dấu nhiều góc máy, cache một góc bản cũ tự động bỏ
        const QUAD_CACHE_MARKER = 'eye-level shot';
        let quadPrompt = null;
        if (cachedRow?.prompt && cachedRow.prompt.includes(QUAD_CACHE_MARKER)) {
          quadPrompt = cachedRow.prompt;
          log.info('[Tạo ảnh] Dùng prompt lưới bốn ô đã cache (bỏ qua AI tạo)', { id: imageGenId, prompt_len: quadPrompt.length });
        } else {
          if (cachedRow?.prompt) {
            log.info('[Tạo ảnh] Đã bỏ cache một góc bản cũ, tạo lại prompt nhiều góc máy', { id: imageGenId });
          }
          quadPrompt = await buildQuadGridPrompt(db, log, cfg, row.storyboard_id, row.model);
          if (quadPrompt) {
            log.info('[Tạo ảnh] Đã tạo prompt lưới bốn ô (mới)', { id: imageGenId, prompt_len: quadPrompt.length });
          }
        }

        if (quadPrompt) {
          db.prepare('UPDATE image_generations SET prompt = ?, updated_at = ? WHERE id = ?')
            .run(quadPrompt, new Date().toISOString(), imageGenId);
          row.prompt = quadPrompt;
        }
      } catch (quadErr) {
        log.warn('[Tạo ảnh] Tạo prompt lưới bốn ô thất bại, dùng prompt gốc', { id: imageGenId, error: quadErr.message });
      }
    }

    // ── Chế độ lưới chín ô: tạo prompt 9 khung hình trước, rồi ghép thành prompt tổng hợp ──────────────────
    if (row.frame_type === 'nine_grid' && row.storyboard_id) {
      try {
        const loadConfig = require('../config').loadConfig;
        const cfg = loadConfig();

        const NINE_CACHE_MARKER = 'worm\'s eye view';
        const cachedRow = db.prepare(
          `SELECT prompt FROM image_generations
            WHERE storyboard_id = ? AND frame_type = 'nine_grid'
              AND prompt IS NOT NULL AND prompt != ''
              AND status = 'completed'
              AND id != ?
            ORDER BY created_at DESC LIMIT 1`
        ).get(Number(row.storyboard_id), imageGenId);

        let ninePrompt = null;
        if (cachedRow?.prompt && cachedRow.prompt.includes(NINE_CACHE_MARKER)) {
          ninePrompt = cachedRow.prompt;
          log.info('[Tạo ảnh] Dùng prompt lưới chín ô đã cache (bỏ qua AI tạo)', { id: imageGenId, prompt_len: ninePrompt.length });
        } else {
          if (cachedRow?.prompt) {
            log.info('[Tạo ảnh] Đã bỏ cache lưới chín ô bản cũ, tạo lại prompt nhiều góc máy', { id: imageGenId });
          }
          ninePrompt = await buildNineGridPrompt(db, log, cfg, row.storyboard_id, row.model);
          if (ninePrompt) {
            log.info('[Tạo ảnh] Đã tạo prompt lưới chín ô (mới)', { id: imageGenId, prompt_len: ninePrompt.length });
          }
        }

        if (ninePrompt) {
          db.prepare('UPDATE image_generations SET prompt = ?, updated_at = ? WHERE id = ?')
            .run(ninePrompt, new Date().toISOString(), imageGenId);
          row.prompt = ninePrompt;
        }
      } catch (nineErr) {
        log.warn('[Tạo ảnh] Tạo prompt lưới chín ô thất bại, dùng prompt gốc', { id: imageGenId, error: nineErr.message });
      }
    }

    // ── Step 1: Lấy cấu hình AI ──────────────────────────────────────────
    const config = imageClient.getDefaultImageConfig(db, row.model, null, imageServiceType);
    if (!config) {
      log.error('[Tạo ảnh] ✗ Không tìm thấy cấu hình AI ảnh', { id: imageGenId, imageServiceType, elapsed: elapsed() });
      db.prepare('UPDATE image_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?').run(
        'failed', 'Mô hình ảnh chưa cấu hình', new Date().toISOString(), imageGenId
      );
      notifyFreeCanvasImage(db, imageGenId, { error: 'Mô hình ảnh chưa cấu hình' });
      if (row.task_id) taskService.updateTaskError(db, row.task_id, 'Mô hình ảnh chưa cấu hình');
      return;
    }
    log.info('[Tạo ảnh] Step1 Cấu hình AI', {
      id: imageGenId,
      provider: config.provider,
      model: config.model,
      api_protocol: config.api_protocol || '(auto)',
      elapsed: elapsed(),
    });

    const refLimits = imageClient.getStoryboardReferenceLimits(config, row.model);
    log.info('[Tạo ảnh] Step2 Giới hạn ảnh tham chiếu', {
      id: imageGenId,
      total: refLimits.total,
      max_characters: refLimits.maxCharacters,
      max_objects: refLimits.maxObjects,
      elapsed: elapsed(),
    });

    // ── Step 2: Đọc ảnh tham chiếu ───────────────────────────────────────────
    let reference_image_urls = null;
    let reference_source = null;
    // Ghi chú ánh xạ ảnh tham chiếu: cho AI ảnh biết mỗi ảnh ứng với nhân vật/bối cảnh nào, tránh model bắt chước bố cục lưới
    let reference_context_note = null;
    /** Khi cột characters của phân cảnh đã cấu hình rõ, không dùng Step2.3 "thoại có nhắc tên không" để lọc ảnh tham chiếu nữa (theo lựa chọn đã tick) */
    let skipStep23PromptCharFilter = false;
    if (row.reference_images) {
      try {
        const parsed = JSON.parse(row.reference_images);
        if (Array.isArray(parsed) && parsed.length > 0) {
          reference_image_urls = parsed;
          reference_source = 'DB';
        }
      } catch (_) {}
    }

    // ── Riêng khung đầu/cuối: tạo khung cuối có thể chèn khung đầu làm ảnh tham chiếu "khoá vị trí nhân vật + bố cục" (bật mặc định, tắt bằng use_first_frame_layout_lock=0)──
    if (row.storyboard_id) {
      const isLastFrame = isLastFrameType(row.frame_type);
      const useFirstLayoutLock = rowUseFirstFrameLayoutLock(row);
      if (isLastFrame && useFirstLayoutLock) {
        try {
          const sbFirst = db.prepare(`
            SELECT first_frame_image_id, image_url, local_path,
                   last_frame_image_url, last_frame_local_path
            FROM storyboards WHERE id = ? AND deleted_at IS NULL
          `).get(Number(row.storyboard_id));

          let firstRef = null;
          if (sbFirst) {
            // Ưu tiên ảnh first_frame được gắn rõ ràng
            if (sbFirst.first_frame_image_id) {
              const ig = db.prepare('SELECT local_path, image_url FROM image_generations WHERE id = ?').get(Number(sbFirst.first_frame_image_id));
              if (ig) firstRef = ig.local_path || ig.image_url;
            }
            if (!firstRef) firstRef = sbFirst.local_path || sbFirst.image_url; // tương thích dữ liệu cũ: ảnh chính chính là khung đầu
          }

          if (firstRef) {
            const layoutLabel = 'Image LAYOUT_LOCK: ảnh tham chiếu bố cục và vị trí nhân vật của khung hình đầu (CRITICAL: bắt buộc giữ hoàn toàn khớp ảnh này về vị trí trái/phải, vị trí tương đối giữa nhân vật, khung máy và bố cục tổng thể, chỉ biến đổi tư thế/biểu cảm/yếu tố kết quả, tuyệt đối không đổi chỗ hay dựng lại khung hình)';
            if (!reference_image_urls || reference_image_urls.length === 0) {
              reference_image_urls = [firstRef];
              reference_context_note = layoutLabel;
              reference_source = 'auto-first-frame-for-last (layout lock)';
            } else {
              // Khi đã có tham chiếu, ưu tiên chèn lên đầu (trọng số cao nhất)
              reference_image_urls = [firstRef, ...reference_image_urls].slice(0, refLimits.total);
              reference_context_note = (reference_context_note ? reference_context_note + '\n' : '') + layoutLabel;
              reference_source = (reference_source || 'mixed') + '+first-frame-layout-lock';
            }
            log.info('[Tạo ảnh] Khung cuối tự chèn khung đầu làm tham chiếu khoá vị trí', {
              id: imageGenId,
              first_ref: String(firstRef).slice(0, 80),
              total_refs: reference_image_urls.length
            });
          } else {
            log.warn('[Tạo ảnh] Tạo khung cuối nhưng không tìm được ảnh khung đầu, không thể ép khoá vị trí', { id: imageGenId, storyboard_id: row.storyboard_id });
          }
        } catch (e) {
          log.warn('[Tạo ảnh] Chèn tham chiếu khung đầu cho khung cuối thất bại (tiếp tục)', { id: imageGenId, error: e.message });
        }
      }
    }

    // Khung cuối có thể đã chèn tham chiếu khoá vị trí, vẫn cần gộp ảnh tham chiếu nhân vật/bối cảnh/đạo cụ đang được tick
    if (row.storyboard_id) {
      const sb = db.prepare('SELECT scene_id, characters, angle_s, shot_type FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(row.storyboard_id);
      if (sb) {
        const refs = [];
        const refLabels = [];
        if (sb.scene_id) {
          const scene = db.prepare('SELECT image_url, local_path, location FROM scenes WHERE id = ? AND deleted_at IS NULL').get(sb.scene_id);
          if (scene) {
            const locationName = scene.location || 'scene';
            // Ưu tiên ảnh chính hiện tại trong bảng scenes (image_url / local_path), chỉ khi trống mới lùi về ô quad_panel_0 cũ
            // Nhờ vậy sau khi "tạo lại ảnh bối cảnh", tạo ảnh phân cảnh lấy được ảnh mới ngay
            let sceneRef = scene.local_path || scene.image_url;
            let isPanel = false;
            if (!sceneRef) {
              const scenePanel = db.prepare(
                `SELECT local_path, image_url FROM image_generations
                 WHERE scene_id = ? AND frame_type = 'quad_panel_0' AND status = 'completed'
                 ORDER BY id DESC LIMIT 1`
              ).get(sb.scene_id);
              if (scenePanel && (scenePanel.local_path || scenePanel.image_url)) {
                sceneRef = scenePanel.local_path || scenePanel.image_url;
                isPanel = true;
              }
            }
            if (sceneRef && imageClient.canAddStoryboardObjectRef(refLabels, refLimits)) {
              refs.push(sceneRef);
              refLabels.push(`Image ${refs.length}: scene background reference for "${locationName}"${isPanel ? ' (establishing wide shot from history panel)' : ' (current scene image)'} `);
            }
          }
        }
        /** Cột characters của phân cảnh: null=chưa cấu hình, chạy logic tương thích; mảng=đã tick rõ (mảng rỗng = không lấy tham chiếu nhân vật nào) */
        let explicitDramaCharIds = null;
        let charListParsed = null;
        if (sb.characters != null && String(sb.characters).trim() !== '') {
          try {
            const parsed = JSON.parse(sb.characters);
            if (Array.isArray(parsed)) {
              charListParsed = parsed;
              explicitDramaCharIds = parsed
                .map((item) => Number(typeof item === 'object' && item != null ? item.id : item))
                .filter((n) => Number.isFinite(n));
            }
          } catch (_) {
            explicitDramaCharIds = null;
            charListParsed = null;
          }
        }
        if (charListParsed && charListParsed.length) {
          for (const item of charListParsed) {
            if (!imageClient.canAddStoryboardCharacterRef(refLabels, refLimits)) break;
            const cid = typeof item === 'object' && item != null ? item.id : item;
            const c = db.prepare('SELECT image_url, local_path, name FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(cid));
            if (!c) continue;
            // Ưu tiên ảnh chính hiện tại trong bảng characters (image_url / local_path), chỉ khi trống mới lùi về ô quad_panel_1 cũ
            let charRef = c.local_path || c.image_url;
            let isPanel = false;
            if (!charRef) {
              const charPanel = db.prepare(
                `SELECT local_path, image_url FROM image_generations
                 WHERE character_id = ? AND frame_type = 'quad_panel_1' AND status = 'completed'
                 ORDER BY id DESC LIMIT 1`
              ).get(Number(cid));
              if (charPanel && (charPanel.local_path || charPanel.image_url)) {
                charRef = charPanel.local_path || charPanel.image_url;
                isPanel = true;
              }
            }
            if (charRef) {
              refs.push(charRef);
              refLabels.push(`Image ${refs.length}: character appearance reference for "${c.name || 'character'}"${isPanel ? ' (front full-body view from history panel)' : ' (current character image)'}`);
            }
          }
        }
        // ── Đạo cụ gắn với phân cảnh (storyboard_props) → ảnh tham chiếu (mục "vật phẩm" ở frontend khớp DB, trước đây không tham gia Step2)──
        try {
          const propLinks = db.prepare('SELECT prop_id FROM storyboard_props WHERE storyboard_id = ?').all(row.storyboard_id);
          for (const link of propLinks) {
            if (!imageClient.canAddStoryboardObjectRef(refLabels, refLimits)) break;
            const prop = db.prepare(
              'SELECT name, image_url, local_path, ref_image, extra_images FROM props WHERE id = ? AND deleted_at IS NULL'
            ).get(Number(link.prop_id));
            if (!prop) continue;
            let propRef = prop.ref_image || prop.local_path || prop.image_url;
            if (!propRef && prop.extra_images) {
              try {
                const extras = typeof prop.extra_images === 'string' ? JSON.parse(prop.extra_images) : prop.extra_images;
                if (Array.isArray(extras) && extras[0]) propRef = extras[0];
              } catch (_) {}
            }
            if (propRef && !imageClient.refListHasCanonical(refs, propRef)) {
              refs.push(propRef);
              refLabels.push(`Image ${refs.length}: prop/object appearance reference for "${prop.name || 'prop'}"`);
            }
          }
        } catch (_) {}
        // ── Bổ sung: từ bảng liên kết storyboard_characters tra URL bốn góc nhìn trong character_libraries ──
        // Nếu phân cảnh đã cấu hình rõ JSON characters thì chỉ giữ mục thư viện "trùng tên nhân vật đang tick", tránh người đã bỏ trên UI vẫn bị dùng làm tham chiếu
        const allowedLibNamesLower = new Set();
        if (explicitDramaCharIds !== null && explicitDramaCharIds.length > 0) {
          for (const cid of explicitDramaCharIds) {
            const nm = db.prepare('SELECT name FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(cid));
            if (nm?.name) allowedLibNamesLower.add(String(nm.name).trim().toLowerCase());
          }
        }
        const restrictLibToExplicitSelection = explicitDramaCharIds !== null;
        try {
          const libLinks = db.prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ?').all(row.storyboard_id);
          const coveredNames = new Set();
          for (const link of libLinks) {
            if (!imageClient.canAddStoryboardCharacterRef(refLabels, refLimits)) break;
            const lib = db.prepare(
              'SELECT id, name, four_view_image_url, image_url, local_path FROM character_libraries WHERE id = ? AND deleted_at IS NULL'
            ).get(link.character_id);
            if (!lib) continue;
            if (restrictLibToExplicitSelection) {
              const ln = String(lib.name || '').trim().toLowerCase();
              if (!ln || !allowedLibNamesLower.has(ln)) continue;
            }
            if (coveredNames.has(lib.name)) continue;
            // Ưu tiên ảnh chính hiện tại của thư viện nhân vật (four_view_image_url → image_url → local_path), chỉ khi trống mới lùi về ô quad_panel_1 cũ
            // Nhờ vậy sau khi "tạo lại bốn góc nhìn/ảnh chính", tạo ảnh phân cảnh lấy được ảnh mới ngay
            let libRef = lib.four_view_image_url || lib.local_path || lib.image_url;
            let isPanel = false;
            let isFourView = !!lib.four_view_image_url;
            if (!libRef) {
              const libPanel = db.prepare(
                `SELECT local_path, image_url FROM image_generations
                 WHERE character_id = ? AND frame_type = 'quad_panel_1' AND status = 'completed'
                 ORDER BY id DESC LIMIT 1`
              ).get(lib.id);
              if (libPanel && (libPanel.local_path || libPanel.image_url)) {
                libRef = libPanel.local_path || libPanel.image_url;
                isPanel = true;
                isFourView = false;
              }
            }
            if (libRef && !imageClient.refListHasCanonical(refs, libRef)) {
              refs.push(libRef);
              refLabels.push(`Image ${refs.length}: character appearance reference for "${lib.name || 'character'}"${isPanel ? ' (front full-body view from history panel)' : isFourView ? ' (four-view reference sheet)' : ' (character image)'}`);
              coveredNames.add(lib.name);
            }
          }
        } catch (_) {}

        // ── Step 2.1: Quét bù văn bản — tìm nhân vật được nhắc trong prompt/action/dialogue nhưng chưa liên kết ────────────────
        // Nếu người dùng đã tick rõ danh sách nhân vật trên phân cảnh (kể cả mảng rỗng) thì không nhét lại nhân vật đã bỏ chỉ vì thoại có nhắc.
        if (row.drama_id && refs.length < refLimits.total) {
          if (explicitDramaCharIds !== null && explicitDramaCharIds.length === 0) {
            // Đã xoá rõ ràng: bỏ qua quét bù văn bản
          } else try {
            let sbScanText = '';
            try {
              const sbScan = db.prepare(
                'SELECT action, dialogue, result FROM storyboards WHERE id = ? AND deleted_at IS NULL'
              ).get(row.storyboard_id);
              if (sbScan) sbScanText = [sbScan.action, sbScan.dialogue, sbScan.result].filter(Boolean).join(' ');
            } catch (_) {}
            const scanText = [row.prompt || '', row.description || '', sbScanText].join(' ');

            // Lấy tên nhân vật đã được phủ từ các nhãn sẵn có (tránh trùng)
            const coveredCharNames = new Set(
              refLabels.map((l) => { const m = l.match(/for\s+"([^"]+)"/i); return m ? m[1].toLowerCase() : null; }).filter(Boolean)
            );

            const dramaChars = db.prepare(
              'SELECT id, name FROM characters WHERE drama_id = ? AND deleted_at IS NULL'
            ).all(Number(row.drama_id));

            for (const dChar of dramaChars) {
              if (!dChar.name) continue;
              if (explicitDramaCharIds !== null && !explicitDramaCharIds.includes(Number(dChar.id))) continue;
              if (coveredCharNames.has(dChar.name.toLowerCase())) continue;
              if (!mentionsCharacterName(scanText, dChar.name)) continue;
              if (!imageClient.canAddStoryboardCharacterRef(refLabels, refLimits)) break;
              const dCharRow = db.prepare(
                'SELECT image_url, local_path FROM characters WHERE id = ? AND deleted_at IS NULL'
              ).get(Number(dChar.id));
              // Ưu tiên ảnh chính hiện tại trong bảng characters (image_url / local_path), chỉ khi trống mới lùi về ô quad_panel_1 cũ
              let charRef = dCharRow?.local_path || dCharRow?.image_url;
              let isPanel = false;
              if (!charRef) {
                const charPanel = db.prepare(
                  `SELECT local_path, image_url FROM image_generations
                   WHERE character_id = ? AND frame_type = 'quad_panel_1' AND status = 'completed'
                   ORDER BY id DESC LIMIT 1`
                ).get(Number(dChar.id));
                if (charPanel && (charPanel.local_path || charPanel.image_url)) {
                  charRef = charPanel.local_path || charPanel.image_url;
                  isPanel = true;
                }
              }
              if (charRef && !imageClient.refListHasCanonical(refs, charRef)) {
                refs.push(charRef);
                refLabels.push(`Image ${refs.length}: character appearance reference for "${dChar.name}"${isPanel ? ' (front full-body view from history panel)' : ' (character image)'}`);
                coveredCharNames.add(dChar.name.toLowerCase());
                log.info('[Tạo ảnh] Step2.1 Quét bù thấy nhân vật chưa liên kết, đã thêm ảnh tham chiếu', { id: imageGenId, name: dChar.name });
                // Ghi ngược vào storyboards.characters để lần sau không quét lại
                try {
                  const sbCharRow = db.prepare('SELECT characters FROM storyboards WHERE id = ? AND deleted_at IS NULL').get(Number(row.storyboard_id));
                  let charList = [];
                  try { charList = JSON.parse(sbCharRow?.characters || '[]'); } catch (_) { charList = []; }
                  if (!charList.find((c) => Number(typeof c === 'object' && c != null ? c.id : c) === dChar.id)) {
                    charList.push({ id: dChar.id, name: dChar.name });
                    db.prepare('UPDATE storyboards SET characters = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
                      .run(JSON.stringify(charList), new Date().toISOString(), Number(row.storyboard_id));
                    log.info('[Tạo ảnh] Step2.1 Đã ghi nhân vật vào storyboards.characters', { id: imageGenId, name: dChar.name });
                  }
                } catch (_) {}
              }
            }
          } catch (scanErr) {
            log.warn('[Tạo ảnh] Step2.1 Lỗi khi quét bù văn bản, bỏ qua', { id: imageGenId, error: scanErr.message });
          }
        }

        if (explicitDramaCharIds !== null) {
          skipStep23PromptCharFilter = true;
        }
        if (refs.length > 0) {
          if (!reference_image_urls || reference_image_urls.length === 0) {
            reference_image_urls = refs;
            reference_source = 'storyboard tự phân giải';
            if (refLabels.length > 0) {
              reference_context_note = refLabels.slice(0, refs.length).join('\n');
            }
          } else {
            const mergedRefs = [...reference_image_urls];
            const mergedLabels = (reference_context_note || '').split('\n').filter(Boolean);
            for (let ri = 0; ri < refs.length; ri++) {
              if (mergedRefs.length >= refLimits.total) break;
              if (!imageClient.refListHasCanonical(mergedRefs, refs[ri])) {
                mergedRefs.push(refs[ri]);
                if (refLabels[ri]) mergedLabels.push(refLabels[ri]);
              }
            }
            reference_image_urls = mergedRefs.slice(0, refLimits.total);
            reference_context_note = mergedLabels
              .slice(0, reference_image_urls.length)
              .map((lbl, idx) => lbl.replace(/^Image\s+\d+/i, `Image ${idx + 1}`))
              .join('\n');
            reference_source = (reference_source || 'mixed') + '+storyboard-refs';
            log.info('[Tạo ảnh] Đã gộp tham chiếu nhân vật/bối cảnh của phân cảnh với ảnh sẵn có (vd. khoá vị trí khung đầu)', {
              id: imageGenId,
              total_refs: reference_image_urls.length,
            });
          }
        }
      }
    }
    log.info('[Tạo ảnh] Step2 Ảnh tham chiếu', {
      id: imageGenId,
      source: reference_source || 'không có',
      count: reference_image_urls ? reference_image_urls.length : 0,
      paths: (reference_image_urls || []).map(s => String(s).slice(0, 80)),
      elapsed: elapsed(),
    });

    // ── Step 2.3: Lọc thông minh ảnh tham chiếu (chỉ khi phân cảnh một khung + nhiều ảnh tham chiếu)────────────────────────────
    // Chiến lược: lấy tên nhân vật từ reference_context_note, xét xem có được nhắc trong prompt của cảnh hiện tại không.
    // Ảnh tham chiếu bối cảnh luôn giữ; ảnh nhân vật không được nhắc thì bỏ, giảm nhiễu cho model.
    if (
      row.storyboard_id &&
      row.frame_type !== 'quad_grid' &&
      row.frame_type !== 'nine_grid' &&
      !skipStep23PromptCharFilter &&
      reference_image_urls && reference_image_urls.length > 1 &&
      reference_context_note
    ) {
      try {
        // Đồng thời xét các trường action / dialogue / result của phân cảnh, tránh lọc nhầm nhân vật xuất hiện qua thoại/hành động
        let sbTextForFilter = '';
        try {
          const sbForFilter = db.prepare(
            'SELECT action, dialogue, result FROM storyboards WHERE id = ? AND deleted_at IS NULL'
          ).get(Number(row.storyboard_id));
          if (sbForFilter) {
            sbTextForFilter = [sbForFilter.action, sbForFilter.dialogue, sbForFilter.result]
              .filter(Boolean).join(' ');
          }
        } catch (_) {}
        const promptText = [row.prompt || '', row.description || '', sbTextForFilter].join(' ');
        const labels = reference_context_note.split('\n');
        const filteredRefs = [];
        const filteredLabels = [];

        for (let fi = 0; fi < reference_image_urls.length; fi++) {
          const label = labels[fi] || '';
          const isCharRef = /character appearance reference/i.test(label);
          if (!isCharRef) {
            // Ảnh bối cảnh/ảnh tham chiếu khác → luôn giữ
            filteredRefs.push(reference_image_urls[fi]);
            filteredLabels.push(label);
            continue;
          }
          // Lấy tên nhân vật (định dạng: character appearance reference for "tên")
          const nameMatch = label.match(/for\s+"([^"]+)"/i);
          const charName = nameMatch ? nameMatch[1].trim() : '';
          const nameInPrompt = charName && mentionsCharacterName(promptText, charName);
          if (nameInPrompt || !charName) {
            filteredRefs.push(reference_image_urls[fi]);
            filteredLabels.push(label);
          } else {
            log.info('[Tạo ảnh] Step2.3 Lọc bỏ ảnh tham chiếu nhân vật không liên quan', { id: imageGenId, name: charName });
          }
        }

        // Nếu lọc xong còn ít nhất 1 ảnh thì cập nhật; không thì giữ hết (tránh lọc nhầm)
        const refCountBeforeStep23 = reference_image_urls.length;
        if (filteredRefs.length > 0 && filteredRefs.length < refCountBeforeStep23) {
          reference_image_urls = filteredRefs;
          // Đánh số lại nhãn Image N:
          reference_context_note = filteredLabels
            .map((lbl, idx) => lbl.replace(/^Image\s+\d+/i, `Image ${idx + 1}`))
            .join('\n');
          log.info('[Tạo ảnh] Step2.3 Lọc ảnh tham chiếu xong', {
            id: imageGenId,
            before: refCountBeforeStep23,
            after: filteredRefs.length,
            removed: refCountBeforeStep23 - filteredRefs.length,
          });
        }
      } catch (filterErr) {
        log.warn('[Tạo ảnh] Step2.3 Lỗi khi lọc ảnh tham chiếu, dùng toàn bộ ảnh', { id: imageGenId, error: filterErr.message });
      }
    }

    // ── Step 2.5: Một ảnh phân cảnh + có ảnh tham chiếu thì ghi lại ánh xạ (callGeminiImageApi xử lý cấu trúc parts)───
    // Cách đúng với Gemini: văn bản giải thích → ảnh tham chiếu → lệnh tạo (xen kẽ), lắp trong imageClient
    // Ở đây chỉ ghi log, không làm bẩn prompt chính nữa
    if (row.storyboard_id && row.frame_type !== 'quad_grid' && row.frame_type !== 'nine_grid' && reference_image_urls && reference_image_urls.length > 0) {
      log.info('[Tạo ảnh] Step2.5 Ảnh tham chiếu sẵn sàng, sẽ tối ưu dung lượng/độ phân giải trước khi tải lên', {
        id: imageGenId,
        ref_count: reference_image_urls.length,
        context_note: reference_context_note || '(không nhãn)',
      });
    }

    // ── Step 3: Tính kích thước ────────────────────────────────────────────
    const loadConfig = require('../config').loadConfig;
    const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
    let cfg = loadConfig();
    if (row.drama_id) {
      try {
        const dr = db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(row.drama_id);
        cfg = mergeCfgStyleWithDrama(cfg, dr || {});
      } catch (_) {}
    }
    const filesBaseUrl = (cfg.storage && cfg.storage.base_url) ? String(cfg.storage.base_url).replace(/\/$/, '') : '';
    const storageLocalPath = path.isAbsolute(cfg.storage?.local_path)
      ? cfg.storage.local_path
      : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');

    let imageSize = row.size || null;
    if (!imageSize && row.drama_id) {
      try {
        const dramaRow = db.prepare('SELECT metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(row.drama_id);
        if (dramaRow && dramaRow.metadata) {
          const meta = typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
          if (meta && meta.aspect_ratio) imageSize = aspectRatioToSize(meta.aspect_ratio);
        }
      } catch (_) {}
    }
    if (!imageSize) {
      const cfgRatio = cfg?.style?.default_image_ratio;
      if (cfgRatio) imageSize = aspectRatioToSize(cfgRatio);
    }
    log.info('[Tạo ảnh] Step3 Kích thước', { id: imageGenId, size: imageSize, elapsed: elapsed() });

    // ── Step 3.5: AI văn bản tối ưu lần hai prompt phân cảnh (phân cảnh một khung; ưu tiên model image_polish, không có thì dùng model văn bản mặc định)──
    let finalPrompt = row.prompt;
    const isSingleStoryboard = row.storyboard_id && row.frame_type !== 'quad_grid' && row.frame_type !== 'nine_grid';
    if (isSingleStoryboard && row.prompt) {
      try {
        // Nếu phân cảnh đã có polished_prompt (sửa tay hoặc kết quả tối ưu trước) thì dùng luôn, không gọi AI lại
        // Nhưng **prompt riêng cho khung đầu/cuối/chính được ưu tiên**: đó là prompt sạch người dùng đã duyệt qua luồng "tạo prompt khung đầu/cuối"+"tạo ảnh",
        // không được để storyboards.polished_prompt chung (có thể từ lần trau chuốt cũ, mô tả trang phục sai) ghi đè.
        let alreadyPolished = false;
        const isFrameSpecial = row.frame_type && ['first', 'last', 'key', 'storyboard_first', 'storyboard_last'].includes(String(row.frame_type));
        if (row.storyboard_id && !isFrameSpecial) {
          const sbPolished = db.prepare(
            'SELECT polished_prompt FROM storyboards WHERE id = ? AND deleted_at IS NULL'
          ).get(Number(row.storyboard_id));
          if (sbPolished?.polished_prompt?.trim().length > 10) {
            finalPrompt = sbPolished.polished_prompt.trim();
            alreadyPolished = true;
            log.info('[Tạo ảnh] Step3.5 Đã có polished_prompt, bỏ qua tối ưu lại', { id: imageGenId, len: finalPrompt.length, elapsed: elapsed() });
          }
        } else if (isFrameSpecial) {
          log.info('[Tạo ảnh] Step3.5 Prompt riêng khung đầu/cuối/chính được ưu tiên, bỏ qua storyboards.polished_prompt', { id: imageGenId, frame_type: row.frame_type, elapsed: elapsed() });
        }
        const skipAIPolishForFrame = isFrameSpecial;

        // Có nguồn văn bản (gói ChatGPT/Claude hoặc cấu hình văn bản) thì tối ưu (ánh xạ image_polish riêng là tăng cường tuỳ chọn)
        const anyTextConfig = !alreadyPolished && !skipAIPolishForFrame && textProvider.hasSource(db);
        if (anyTextConfig) {
          log.info('[Tạo ảnh] Step3.5 Bắt đầu AI văn bản tối ưu prompt', { id: imageGenId, elapsed: elapsed() });
          const rawSt = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').toString().trim();
          const styleZh = (cfg?.style?.default_style_zh || '').toString().trim();
          const style = rawSt || styleZh || 'cinematic movie still, anamorphic lens, film grain, dramatic lighting, shallow depth of field, professional cinematography';
          const styleBlockLines = [];
          if (styleZh) styleBlockLines.push(`[Phong cách hình ảnh · ưu tiên cao nhất]${styleZh}`);
          if (rawSt && rawSt !== styleZh) styleBlockLines.push(`MANDATORY ART STYLE: ${rawSt}.`);
          else if (rawSt && !styleZh) styleBlockLines.push(`MANDATORY ART STYLE: ${rawSt}.`);
          else if (!styleZh && !rawSt) styleBlockLines.push(`MANDATORY ART STYLE: ${style}.`);
          const assetNames = (reference_context_note || '').split('\n')
            .map((l) => l.replace(/^Image \d+: [^"]*"([^"]+)".*/, '$1'))
            .filter(Boolean).join(', ');

          // Lấy các trường chi tiết của phân cảnh (action / dialogue / result / atmosphere / shot_type)
          let sbDetail = null;
          try {
            sbDetail = db.prepare(
              'SELECT action, dialogue, result, atmosphere, shot_type, episode_id, storyboard_number FROM storyboards WHERE id = ? AND deleted_at IS NULL'
            ).get(Number(row.storyboard_id));
          } catch (_) {}

          // Truy vấn cảnh trước và sau để kiểm soát tính liên tục
          let prevDesc = '(first shot)';
          let nextDesc = '(last shot)';
          let prevContinuityState = null; // ảnh chụp trạng thái nối cảnh của cảnh trước
          if (sbDetail?.episode_id != null && sbDetail?.storyboard_number != null) {
            try {
              const prevShot = db.prepare(
                'SELECT action, location, time, continuity_snapshot FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL ORDER BY storyboard_number DESC LIMIT 1'
              ).get(sbDetail.episode_id, sbDetail.storyboard_number);
              const nextShot = db.prepare(
                'SELECT action, location, time FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL ORDER BY storyboard_number ASC LIMIT 1'
              ).get(sbDetail.episode_id, sbDetail.storyboard_number);
              if (prevShot) {
                prevDesc = (prevShot.action || [prevShot.location, prevShot.time].filter(Boolean).join(' ')).slice(0, 120).trim() || '(first shot)';
                if (prevShot.continuity_snapshot) {
                  try { prevContinuityState = JSON.parse(prevShot.continuity_snapshot); } catch (_) {}
                }
              }
              if (nextShot) {
                nextDesc = (nextShot.action || [nextShot.location, nextShot.time].filter(Boolean).join(' ')).slice(0, 120).trim() || '(last shot)';
              }
            } catch (_) {}
          }

          const userPromptLines = [
            ...styleBlockLines,
            `PROMPT: ${row.prompt}`,
            sbDetail?.action     ? `ACTION: ${sbDetail.action}`        : null,
            sbDetail?.dialogue   ? `DIALOGUE: ${sbDetail.dialogue}`    : null,
            sbDetail?.result     ? `RESULT: ${sbDetail.result}`        : null,
            sbDetail?.atmosphere ? `ATMOSPHERE: ${sbDetail.atmosphere}`: null,
            sbDetail?.shot_type  ? `SHOT_TYPE: ${angleService.shotTypeLabel(sbDetail.shot_type)}`  : null,
            `STYLE_TOKENS (repeat in output): ${style}`,
            `ASSETS: ${assetNames || 'none'}`,
            prevContinuityState  ? `PREV_CONTINUITY_STATE: ${JSON.stringify(prevContinuityState)}` : null,
            `CONTEXT_PREV: ${prevDesc}`,
            `CONTEXT_NEXT: ${nextDesc}`,
            `REMINDER: Output a STATIC SINGLE-FRAME image prompt only. No camera motion, no transitions, no split panels.`,
          ].filter(Boolean);
          const userPrompt = userPromptLines.join('\n');
          const systemPrompt = promptI18n.getImagePolishPrompt(cfg);
          const polishedPrompt = await aiClient.generateText(db, log, 'text', userPrompt, systemPrompt, {
            scene_key: 'image_polish',
            max_tokens: 300,
            temperature: 0.3,
          });
          if (polishedPrompt && polishedPrompt.trim().length > 10) {
            // Chỉ ghim phong cách thật của dự án/cấu hình, không ghim phong cách điện ảnh dự phòng
            finalPrompt = require('../utils/dramaStyleMerge').withStyleFirst(polishedPrompt.trim(), rawSt || styleZh);
            const nowIso = new Date().toISOString();
            db.prepare('UPDATE image_generations SET prompt = ?, updated_at = ? WHERE id = ?').run(
              finalPrompt, nowIso, imageGenId
            );
            // Ghi ngược vào storyboards.polished_prompt (image_prompt gốc giữ nguyên để đối chiếu)
            try {
              db.prepare('UPDATE storyboards SET polished_prompt = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
                finalPrompt, nowIso, Number(row.storyboard_id)
              );
            } catch (_) {}
            log.info('[Tạo ảnh] Step3.5 Tối ưu prompt hoàn tất', {
              id: imageGenId,
              original_len: row.prompt.length,
              polished_len: finalPrompt.length,
              has_prev_continuity: !!prevContinuityState,
              prev_ctx: prevDesc.slice(0, 60),
              next_ctx: nextDesc.slice(0, 60),
              preview: finalPrompt.slice(0, 100),
              elapsed: elapsed(),
            });

            // Trích bất đồng bộ trạng thái nối cảnh của cảnh này, lưu vào continuity_snapshot (không chặn luồng tạo ảnh)
            if (row.storyboard_id) {
              const sbIdForCont = Number(row.storyboard_id);
              const snapshotPrompt = promptI18n.getContinuitySnapshotPrompt();
              const snapshotUserPrompt = [`PROMPT: ${finalPrompt}`, `ASSETS: ${assetNames || 'none'}`].join('\n');
              aiClient.generateText(db, log, 'text', snapshotUserPrompt, snapshotPrompt, {
                scene_key: 'image_polish',
                max_tokens: 200,
                temperature: 0.1,
              }).then((snapshotJson) => {
                if (!snapshotJson?.trim()) return;
                // Dọn khối code markdown có thể bao ngoài
                const cleaned = snapshotJson.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
                try {
                  JSON.parse(cleaned); // kiểm tra JSON hợp lệ
                  db.prepare('UPDATE storyboards SET continuity_snapshot = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(
                    cleaned, new Date().toISOString(), sbIdForCont
                  );
                  log.info('[Tạo ảnh] Step3.5 Đã lưu ảnh chụp nối cảnh', { id: imageGenId, storyboard_id: sbIdForCont });
                } catch (_) {
                  log.warn('[Tạo ảnh] Step3.5 Phân tích JSON ảnh chụp nối cảnh thất bại, bỏ qua', { id: imageGenId, preview: cleaned.slice(0, 100) });
                }
              }).catch(() => {});
            }
          }
        }
      } catch (polishErr) {
        log.warn('[Tạo ảnh] Step3.5 Tối ưu prompt thất bại, dùng prompt gốc', { id: imageGenId, error: polishErr.message });
      }
    }

    // ── Step 3.8: Chèn lệnh chống chia khung cho phân cảnh một khung ──────────────────────────────
    // Khi có nhiều ảnh tham chiếu, một số model (như Doubao) tạo bố cục chia cột/so sánh, thêm ràng buộc phủ định để chặn
    if (isSingleStoryboard && reference_image_urls && reference_image_urls.length > 1) {
      const antiSplitSuffix = ', single continuous scene, no split panels, no side-by-side layout, no collage';
      if (!finalPrompt.includes('no split')) {
        finalPrompt = finalPrompt.trimEnd() + antiSplitSuffix;
      }
    }

    // ── Step 3.9: Lệnh văn bản ép khoá vị trí cho khung cuối (bảo hiểm kép cùng ảnh tham chiếu)────────────────
    // Dù chèn ảnh tham chiếu thành công hay không, đều thêm ràng buộc mạnh vào prompt khung cuối để model không tự bịa bố cục mới
    const isLastFrameForLock = isLastFrameType(row.frame_type) && rowUseFirstFrameLayoutLock(row);
    if (isLastFrameForLock && row.storyboard_id) {
      const layoutLockSuffix = '. [QUY TẮC BẮT BUỘC CAO NHẤT VỀ VỊ TRÍ NHÂN VẬT]Bắt buộc giữ khớp 100% với ảnh khung hình đầu của phân cảnh này về bố cục, vị trí trái/phải của nhân vật (vị trí trái/giữa/phải, khoảng cách tương đối, hướng quay), khung máy và bố trí không gian; chỉ được thay đổi tư thế, biểu cảm, cử động nhỏ và yếu tố môi trường kết quả theo mô tả result; tuyệt đối không hoán đổi vị trí nhân vật hay dựng lại khung hình. Vi phạm quy tắc này coi như tạo thất bại.';
      if (!finalPrompt.includes('QUY TẮC BẮT BUỘC CAO NHẤT VỀ VỊ TRÍ NHÂN VẬT') && !finalPrompt.includes('CHARACTER POSITION LOCK')) {
        finalPrompt = finalPrompt.trimEnd() + layoutLockSuffix;
      }
    }

    if (isSingleStoryboard) {
      finalPrompt = appendCostumeLock(db, row.drama_id, finalPrompt, reference_context_note);
    }

    // ── Step 4: Gọi API tạo ảnh ─────────────────────────────────────────
    log.info('[Tạo ảnh] Step4 Gọi API tạo ảnh →', { id: imageGenId, elapsed: elapsed() });
    const tApi = Date.now();
    // Với một ảnh phân cảnh, truyền nhãn ảnh tham chiếu (reference_context_note) cho Gemini,
    // callGeminiImageApi phân giải thành nhãn từng ảnh và chèn xen kẽ vào cấu trúc parts
    const apiSystemPrompt = (isSingleStoryboard && reference_context_note) ? reference_context_note : undefined;

    const isFrameIdentityLock =
      row.frame_type &&
      ['first', 'last', 'key', 'storyboard_first', 'storyboard_last'].includes(String(row.frame_type).toLowerCase());
    if (isFrameIdentityLock && row.storyboard_id && finalPrompt) {
      try {
        const framePromptService = require('./framePromptService');
        const { sanitizeFramePrompt, parseNamesFromAnchorLines } = require('../utils/framePromptSanitize');
        const anchors = framePromptService.loadStoryboardCharacterNames(db, row.storyboard_id);
        const allowed = parseNamesFromAnchorLines(anchors);
        const allDrama = framePromptService.loadDramaCharacterNamesForStoryboard(db, row.storyboard_id);
        const sanitized = sanitizeFramePrompt(finalPrompt, allowed, allDrama, {
          log,
          source: 'image_generation',
          storyboard_id: row.storyboard_id,
          frame_kind: row.frame_type,
          image_gen_id: imageGenId,
        });
        if (sanitized !== finalPrompt) {
          finalPrompt = sanitized;
        }
      } catch (sanitizeErr) {
        log.warn('[Tạo ảnh] Bỏ qua làm sạch prompt khung đầu/cuối', { id: imageGenId, error: sanitizeErr.message });
      }
    }
    if (isFrameIdentityLock) {
      log.info('[Tạo ảnh] Khung đầu/cuối/chính: bật negative prompt khoá nhận dạng', {
        id: imageGenId,
        frame_type: row.frame_type,
        elapsed: elapsed(),
      });
    }

    const result = await imageClient.callImageApi(db, log, {
      prompt: finalPrompt,
      model: row.model,
      size: imageSize,
      quality: row.quality,
      drama_id: row.drama_id,
      character_id: row.character_id,
      image_gen_id: imageGenId,
      imageServiceType,
      reference_image_urls: reference_image_urls || undefined,
      files_base_url: filesBaseUrl,
      storage_local_path: storageLocalPath,
      system_prompt: apiSystemPrompt,
      negative_prompt: row.negative_prompt || undefined,
      frame_identity_lock: isFrameIdentityLock,
    });
    log.info('[Tạo ảnh] Step4 API tạo ảnh trả về', { id: imageGenId, api_ms: Date.now() - tApi, has_error: !!result.error, elapsed: elapsed() });

    const now2 = new Date().toISOString();
    if (result.error) {
      db.prepare('UPDATE image_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?').run(
        'failed', (result.error || '').slice(0, 500), now2, imageGenId
      );
      if (row.task_id) taskService.updateTaskError(db, row.task_id, result.error);
      notifyFreeCanvasImage(db, imageGenId, { error: result.error });
      log.error('[Tạo ảnh] ✗ API trả về lỗi', { id: imageGenId, error: result.error, total_elapsed: elapsed() });
      if (row.scene_id != null) {
        try { db.prepare('UPDATE scenes SET error_msg = ?, updated_at = ? WHERE id = ?').run(result.error, now2, row.scene_id); } catch (_) {}
      }
      if (row.storyboard_id != null) {
        try { db.prepare('UPDATE storyboards SET error_msg = ?, updated_at = ? WHERE id = ?').run(result.error, now2, row.storyboard_id); } catch (_) {}
      }
      return;
    }

    // ── Step 5: Lưu ảnh về máy ───────────────────────────────────────
    log.info('[Tạo ảnh] Step5 Lưu về máy →', { id: imageGenId, elapsed: elapsed() });
    const tSave = Date.now();
    let localPath = null;
    try {
      const storagePath = path.isAbsolute(cfg.storage?.local_path)
        ? cfg.storage.local_path
        : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');
      const category =
        row.scene_id != null ? 'scenes' : row.character_id != null ? 'characters' : 'images';
      const projectSubdir = storageLayout.getProjectStorageSubdir(db, row.drama_id);
      localPath = await uploadService.downloadImageToLocal(
        storagePath,
        result.image_url,
        category,
        log,
        'ig',
        projectSubdir
      );
      if (localPath && imageSize) {
        const absImg = path.join(storagePath, localPath);
        await normalizeLocalImageToTargetSize(absImg, imageSize, log, { id: imageGenId });
      }
      log.info('[Tạo ảnh] Step5 Lưu xong', { id: imageGenId, local_path: localPath, save_ms: Date.now() - tSave, elapsed: elapsed() });

      // Step5.1: ảnh một khung/ảnh bối cảnh nếu pixel API trả về không khớp mục tiêu Step3 thì letterbox về canvas mục tiêu (hay gặp với Gemini)
      if (
        localPath &&
        imageSize &&
        row.frame_type !== 'quad_grid' &&
        row.frame_type !== 'nine_grid'
      ) {
        const absNorm = path.join(storagePath, localPath);
        await normalizeSavedImageToTargetPixels(absNorm, imageSize, log, { id: imageGenId, size: imageSize });
      }
    } catch (saveErr) {
      log.warn('[Tạo ảnh] Step5 Lưu thất bại (không ảnh hưởng kết quả)', { id: imageGenId, err: saveErr.message, elapsed: elapsed() });
    }

    // image_url lưu DB: ưu tiên trỏ đường dẫn tĩnh cục bộ, tránh frontend vẫn dùng data URL Gemini trả về
    let persistedImageUrl = result.image_url;
    if (localPath) {
      persistedImageUrl = '/static/' + String(localPath).replace(/^\//, '');
    }

    // ── Step 6: Ghi DB & hoàn thành tác vụ ──────────────────────────────────────
    db.prepare(
      'UPDATE image_generations SET status = ?, image_url = ?, local_path = ?, completed_at = ?, updated_at = ? WHERE id = ?'
    ).run('completed', persistedImageUrl, localPath, now2, now2, imageGenId);
    notifyFreeCanvasImage(db, imageGenId, { url: persistedImageUrl, local_path: localPath || '' });
    if (row.task_id) {
      taskService.updateTaskResult(db, row.task_id, {
        image_generation_id: imageGenId,
        image_url: persistedImageUrl,
        status: 'completed',
      });
    }
    
    if (row.scene_id != null && row.storyboard_id == null) {
      // Ảnh cũ nối vào extra_images, thống nhất với logic tải lên
      const oldScene = db.prepare('SELECT local_path, image_url, extra_images FROM scenes WHERE id = ?').get(row.scene_id);
      const oldPath = oldScene?.local_path || oldScene?.image_url || '';
      let sceneExtras = [];
      try { sceneExtras = oldScene?.extra_images ? JSON.parse(oldScene.extra_images) : []; } catch (_) {}
      if (!Array.isArray(sceneExtras)) sceneExtras = [];
      if (oldPath && !sceneExtras.includes(oldPath)) sceneExtras.push(oldPath);
      const sceneExtraJson = sceneExtras.length ? JSON.stringify(sceneExtras) : null;
      try {
        db.prepare("UPDATE scenes SET image_url = ?, local_path = ?, extra_images = ?, status = 'generated', updated_at = ? WHERE id = ?").run(
          persistedImageUrl, localPath, sceneExtraJson, now2, row.scene_id
        );
      } catch (e) {
        if ((e.message || '').includes('extra_images')) {
          db.prepare("UPDATE scenes SET image_url = ?, local_path = ?, status = 'generated', updated_at = ? WHERE id = ?").run(
            persistedImageUrl, localPath, now2, row.scene_id
          );
        } else {
          throw e;
        }
      }
    }
    log.info('[Tạo ảnh] ✓ Hoàn tất', { id: imageGenId, local_path: localPath, total_elapsed: elapsed() });

    // ── Quyết định gắn khung đầu/cuối ─────────────────────────────────────────────
    // Ưu tiên tin frame_type lưu trong chính dòng image_generations (frontend bấm "tạo khung cuối" sẽ truyền đúng 'storyboard_last').
    // Chỉ khi frame_type của bản ghi trống hoặc không phải loại khung đầu/cuối mới lùi về suy luận từ "frame_prompts gần nhất" (tương thích dữ liệu/luồng tạo cũ).
    let effectiveFrameTypeForBind = row.frame_type;
    const rowFt = String(row.frame_type || '').toLowerCase();
    const rowIsSpecificFirstLast = ['first', 'last', 'storyboard_first', 'storyboard_last'].includes(rowFt);
    if (row.storyboard_id && !rowIsSpecificFirstLast) {
      try {
        const fp = db.prepare(
          'SELECT frame_type FROM frame_prompts WHERE storyboard_id = ? ORDER BY updated_at DESC, created_at DESC LIMIT 1'
        ).get(Number(row.storyboard_id));
        if (fp && fp.frame_type && ['first', 'last', 'storyboard_first', 'storyboard_last'].includes(String(fp.frame_type))) {
          effectiveFrameTypeForBind = fp.frame_type;
          log.info('[Tạo ảnh] Quyết định gắn: ảnh không có loại khung đầu/cuối rõ ràng, lùi về dùng frame_prompts gần nhất', {
            id: imageGenId,
            inferred: effectiveFrameTypeForBind
          });
        }
      } catch (_) {}
    }

    if (row.storyboard_id && effectiveFrameTypeForBind !== 'quad_grid' && effectiveFrameTypeForBind !== 'nine_grid') {
      try {
        const { bindStoryboardFrameImage } = require('./storyboardFrameBinding');
        bindStoryboardFrameImage(
          db,
          row.storyboard_id,
          effectiveFrameTypeForBind,
          imageGenId,
          persistedImageUrl,
          localPath
        );
      } catch (bindErr) {
        log.warn('[Tạo ảnh] Gắn khung đầu/cuối cho phân cảnh thất bại', { id: imageGenId, error: bindErr.message });
      }
    }

    // ── Step 7 (lưới bốn ô): tự tách thành 4 ảnh con, tạo bản ghi riêng ────────────
    if (row.frame_type === 'quad_grid' && localPath) {
      const storagePath2 = path.isAbsolute(cfg.storage?.local_path)
        ? cfg.storage.local_path
        : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');
      const absLocalPath = path.join(storagePath2, localPath);
      splitQuadGridToImages(db, log, row, absLocalPath, storagePath2, persistedImageUrl).catch((e) => {
        log.warn('[Tạo ảnh] Step7 Lỗi tách lưới bốn ô', { id: imageGenId, error: e.message });
      });
    }

    // ── Step 7 (lưới chín ô): tự tách thành 9 ảnh con, tạo bản ghi riêng ────────────
    if (row.frame_type === 'nine_grid' && localPath) {
      const storagePath2 = path.isAbsolute(cfg.storage?.local_path)
        ? cfg.storage.local_path
        : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');
      const absLocalPath = path.join(storagePath2, localPath);
      splitNineGridToImages(db, log, row, absLocalPath, storagePath2, persistedImageUrl).catch((e) => {
        log.warn('[Tạo ảnh] Step7 Lỗi tách lưới chín ô', { id: imageGenId, error: e.message });
      });
    }

  } catch (err) {
    const now2 = new Date().toISOString();
    db.prepare('UPDATE image_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?').run(
      'failed', (err.message || '').slice(0, 500), now2, imageGenId
    );
    if (row.task_id) taskService.updateTaskError(db, row.task_id, err.message);
    notifyFreeCanvasImage(db, imageGenId, { error: err.message });
    log.error('[Tạo ảnh] ✗ Ngoại lệ', { id: imageGenId, error: err.message, stack: (err.stack || '').slice(0, 400), total_elapsed: elapsed() });
    if (row.scene_id != null) {
      try { db.prepare('UPDATE scenes SET error_msg = ?, updated_at = ? WHERE id = ?').run(err.message, now2, row.scene_id); } catch (_) {}
    }
    if (row.storyboard_id != null) {
      try { db.prepare('UPDATE storyboards SET error_msg = ?, updated_at = ? WHERE id = ?').run(err.message, now2, row.storyboard_id); } catch (_) {}
    }
  }
}

function deleteById(db, log, id) {
  const numId = Number(id);
  const now = new Date().toISOString();
  // Nếu ảnh này đang gắn làm khung đầu/cuối của phân cảnh nào thì gỡ liên kết (tránh tham chiếu treo)
  try {
    const row = db.prepare('SELECT storyboard_id FROM image_generations WHERE id = ? AND deleted_at IS NULL').get(numId);
    if (row && row.storyboard_id != null) {
      const sid = Number(row.storyboard_id);
      db.prepare(`UPDATE storyboards SET first_frame_image_id = NULL, image_url = NULL, local_path = NULL, updated_at = ? WHERE id = ? AND first_frame_image_id = ?`).run(now, sid, numId);
      db.prepare(`UPDATE storyboards SET last_frame_image_id = NULL, last_frame_image_url = NULL, last_frame_local_path = NULL, updated_at = ? WHERE id = ? AND last_frame_image_id = ?`).run(now, sid, numId);
    }
  } catch (e) {
    try { log?.warn?.('[image delete] Xoá liên kết phân cảnh thất bại', { id: numId, err: e.message }); } catch (_) {}
  }
  const result = db.prepare('UPDATE image_generations SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, numId);
  return result.changes > 0;
}

function getBackgroundsForEpisode(db, episodeId) {
  const rows = db.prepare(
    `SELECT s.id as scene_id, s.location, s.time, s.prompt, s.image_url, s.local_path, s.status
     FROM storyboards sb
     JOIN scenes s ON s.id = sb.scene_id AND s.deleted_at IS NULL
     WHERE sb.episode_id = ? AND sb.deleted_at IS NULL
     ORDER BY sb.storyboard_number`
  ).all(episodeId);
  return rows;
}

function upload(db, log, req) {
  const now = new Date().toISOString();
  const frameType = req.frame_type ?? null;
  const info = db.prepare(
    `INSERT INTO image_generations (storyboard_id, drama_id, provider, prompt, image_url, local_path, frame_type, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
  ).run(
    req.storyboard_id ?? null,
    Number(req.drama_id) || 0,
    'upload',
    req.prompt || '',
    req.image_url || '',
    req.local_path ?? null,
    frameType,
    now,
    now
  );
  const row = db.prepare('SELECT * FROM image_generations WHERE id = ?').get(info.lastInsertRowid);
  if (row && row.storyboard_id) {
    try {
      const { bindStoryboardFrameImage } = require('./storyboardFrameBinding');
      bindStoryboardFrameImage(
        db,
        row.storyboard_id,
        row.frame_type,
        row.id,
        row.image_url,
        row.local_path
      );
    } catch (_) {}
  }
  return row ? rowToItem(row) : null;
}

/**
 * Khớp ký tự thuần: quét các trường văn bản của phân cảnh, bổ sung nhân vật còn thiếu trong storyboards.characters.
 * Không gọi AI, rất nhanh, có thể gọi hàng loạt sau khi tạo phân cảnh.
 * @param {object} db
 * @param {object} log
 * @param {number} storyboardId
 * @returns {{ added: string[] }} Danh sách tên nhân vật được thêm lần này
 */
function syncStoryboardCharacters(db, log, storyboardId) {
  const added = [];
  try {
    const sb = db.prepare(
      'SELECT id, episode_id, characters, action, dialogue, result, description FROM storyboards WHERE id = ? AND deleted_at IS NULL'
    ).get(Number(storyboardId));
    if (!sb) return { added };

    // Lấy drama_id tương ứng với tập
    let dramaId = null;
    try {
      const ep = db.prepare('SELECT drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL').get(sb.episode_id);
      dramaId = ep?.drama_id ?? null;
    } catch (_) {}
    if (!dramaId) return { added };

    // Dựng văn bản để quét
    const scanText = [sb.action, sb.dialogue, sb.result, sb.description].filter(Boolean).join(' ');
    if (!scanText) return { added };

    // Phân tích nhân vật đã liên kết
    let charList = [];
    try { charList = JSON.parse(sb.characters || '[]'); } catch (_) { charList = []; }
    const coveredIds = new Set(charList.map((c) => Number(typeof c === 'object' && c != null ? c.id : c)));

    // Khớp văn bản với toàn bộ nhân vật của phim
    const allChars = db.prepare('SELECT id, name FROM characters WHERE drama_id = ? AND deleted_at IS NULL').all(Number(dramaId));
    let updated = false;
    for (const ch of allChars) {
      if (!ch.name) continue;
      if (coveredIds.has(ch.id)) continue;
      if (!mentionsCharacterName(scanText, ch.name)) continue;
      charList.push({ id: ch.id, name: ch.name });
      coveredIds.add(ch.id);
      added.push(ch.name);
      updated = true;
    }

    if (updated) {
      db.prepare('UPDATE storyboards SET characters = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .run(JSON.stringify(charList), new Date().toISOString(), Number(storyboardId));
      if (log) log.info('[Bổ sung nhân vật phân cảnh] Hoàn tất', { storyboard_id: storyboardId, added });
    }
  } catch (err) {
    if (log) log.warn('[Bổ sung nhân vật phân cảnh] Lỗi', { storyboard_id: storyboardId, error: err.message });
  }
  return { added };
}

module.exports = {
  appendCostumeLock,
  list,
  getById,
  create,
  deleteById,
  getBackgroundsForEpisode,
  upload,
  processImageGeneration,
  aspectRatioToSize,
  syncStoryboardCharacters,
};
