const { DEFAULT_LINE3, STYLE_LABEL } = require('./universalOmniMultiBeatFormat');
const { filmStyleForLine } = require('../utils/dramaStyleMerge');
const angleService = require('./angleService');

/**
 * Dựng user message cho đoạn toàn năng (Omni / Seedance tham chiếu nhiều ảnh): dùng chung cho "tạo" và "trau chuốt".
 * @param {import('better-sqlite3').Database} db
 * @param {number} sbId
 * @param {object} reqBody tuỳ chọn duration, force_without_reference_images (true thì không kiểm tra bối cảnh/nhân vật/đạo cụ đã có ảnh chưa, vẫn dựng prompt)
 * @param {{ universalSegmentOverride?: string | undefined }} opts nếu truyền vào thì ghi đè universal trong DB khi điền CURRENT_UNIVERSAL_SEGMENT
 * @returns {{ ok:true, userPrompt:string, durationLabel:string, durationSec:number, sbId:number, episodeId:number, storyboardNumber:number, filmStyle:string } | { ok:false, code:'not_found'|'bad_request', message:string }}
 */
function buildUniversalSegmentUserPromptBundle(db, sbId, reqBody, opts = {}) {
  const bodyIn = reqBody && typeof reqBody === 'object' ? reqBody : {};
  const forceWithoutReferenceImages = !!bodyIn.force_without_reference_images;

  const sb = db.prepare(
    `SELECT id, episode_id, storyboard_number, scene_id, title, description, location, time,
      action, dialogue, narration, result, atmosphere,
      image_prompt, polished_prompt, video_prompt, universal_segment_text,
      shot_type, angle, angle_h, angle_v, angle_s, movement, lighting_style, depth_of_field,
      characters, local_path, duration, segment_index, segment_title
     FROM storyboards WHERE id = ? AND deleted_at IS NULL`
  ).get(sbId);
  if (!sb) return { ok: false, code: 'not_found', message: 'Phân cảnh không tồn tại' };

  let dramaId = null;
  let dramaRow = null;
  try {
    const epRow = db.prepare('SELECT drama_id FROM episodes WHERE id = ? AND deleted_at IS NULL').get(sb.episode_id);
    dramaId = epRow?.drama_id ?? null;
    if (dramaId) {
      dramaRow = db.prepare('SELECT title, genre, style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(dramaId);
    }
  } catch (_) {}

  const filmStyle = filmStyleForLine(dramaRow);
  let styleZh = '';
  let styleEn = '';
  try {
    const loadConfig = require('../config').loadConfig;
    const { mergeCfgStyleWithDrama } = require('../utils/dramaStyleMerge');
    let cfg = loadConfig();
    cfg = mergeCfgStyleWithDrama(cfg, dramaRow || {});
    styleEn = (cfg?.style?.default_style_en || cfg?.style?.default_style || '').trim();
    styleZh = (cfg?.style?.default_style_zh || '').trim();
  } catch (_) {}

  const chunk = (k, v) => {
    const s = v != null && String(v).trim() ? String(v).trim() : '';
    return s ? `${k}: ${s}` : null;
  };

  const universalForLine =
    opts.universalSegmentOverride !== undefined ? opts.universalSegmentOverride : sb.universal_segment_text;

  const lines = [
    chunk('TITLE', sb.title),
    chunk('DESCRIPTION', sb.description),
    chunk('LOCATION', sb.location),
    chunk('TIME', sb.time),
    chunk('ACTION', sb.action),
    chunk('DIALOGUE', sb.dialogue),
    chunk('NARRATION', sb.narration),
    chunk('RESULT', sb.result),
    chunk('ATMOSPHERE', sb.atmosphere),
    chunk('IMAGE_PROMPT', sb.image_prompt),
    chunk('POLISHED_IMAGE_PROMPT', sb.polished_prompt),
    chunk('VIDEO_PROMPT', sb.video_prompt),
    chunk('SHOT_TYPE', angleService.shotTypeLabel(sb.shot_type)),
    chunk('ANGLE', sb.angle),
    chunk('ANGLE_H', sb.angle_h),
    chunk('ANGLE_V', sb.angle_v),
    chunk('ANGLE_S', sb.angle_s),
    chunk('MOVEMENT', sb.movement),
    chunk('LIGHTING', sb.lighting_style),
    chunk('DEPTH_OF_FIELD', sb.depth_of_field),
    chunk('CURRENT_UNIVERSAL_SEGMENT', universalForLine),
  ].filter(Boolean);

  const hasMediaRef = (row) =>
    row && (String(row.local_path || '').trim() !== '' || String(row.image_url || '').trim() !== '');

  let sceneRow = null;
  let sceneBlock = '';
  if (sb.scene_id) {
    try {
      sceneRow = db
        .prepare('SELECT location, time, prompt, image_url, local_path FROM scenes WHERE id = ? AND deleted_at IS NULL')
        .get(sb.scene_id);
      if (sceneRow) {
        const scBits = [
          chunk('SCENE_LOCATION', sceneRow.location),
          chunk('SCENE_TIME', sceneRow.time),
          chunk('SCENE_PROMPT', sceneRow.prompt),
          hasMediaRef(sceneRow) ? 'SCENE_HAS_REFERENCE_IMAGE: yes' : 'SCENE_HAS_REFERENCE_IMAGE: no',
        ].filter(Boolean);
        sceneBlock = scBits.join('\n');
      }
    } catch (_) {}
  }

  const charOrderEntries = [];
  const charKeySeen = new Set();
  const pushCharEntry = (key, nameHint) => {
    if (!key || charKeySeen.has(key)) return;
    charKeySeen.add(key);
    charOrderEntries.push({
      key,
      nameHint: nameHint != null && String(nameHint).trim() ? String(nameHint).trim() : '',
    });
  };
  /** Khớp thứ tự ảnh tham chiếu của collectSbOmniReferenceAbsoluteUrls (giao diện) / API video: chỉ theo thứ tự nhân vật của phim trong JSON characters của phân cảnh, không nối thêm storyboard_characters để tránh lệch ô so với @ảnhN trên giao diện. */
  let charOrderFromDramaJson = false;
  try {
    if (sb.characters) {
      const parsed = JSON.parse(sb.characters);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const cid = typeof item === 'object' && item != null ? item.id : item;
          const idNum = Number(cid);
          if (!Number.isFinite(idNum)) continue;
          const nm =
            typeof item === 'object' && item != null && item.name != null ? String(item.name).trim() : '';
          pushCharEntry(`drama:${idNum}`, nm);
        }
        if (charOrderEntries.length > 0) charOrderFromDramaJson = true;
      }
    }
    if (!charOrderFromDramaJson) {
      const libLinks = db
        .prepare('SELECT character_id FROM storyboard_characters WHERE storyboard_id = ? ORDER BY id ASC')
        .all(sbId);
      for (const link of libLinks) {
        const lid = Number(link.character_id);
        if (!Number.isFinite(lid)) continue;
        pushCharEntry(`lib:${lid}`, '');
      }
    }
  } catch (_) {}

  const charNamesOrdered = [];
  const nameSeen = new Set();
  for (const ent of charOrderEntries) {
    let row = null;
    if (ent.key.startsWith('drama:')) {
      row = db.prepare('SELECT name FROM characters WHERE id = ? AND deleted_at IS NULL').get(Number(ent.key.slice(6)));
    } else if (ent.key.startsWith('lib:')) {
      row = db.prepare('SELECT name FROM character_libraries WHERE id = ? AND deleted_at IS NULL').get(Number(ent.key.slice(4)));
    }
    const nm = (row?.name || ent.nameHint || '').trim();
    if (nm && !nameSeen.has(nm)) {
      nameSeen.add(nm);
      charNamesOrdered.push(nm);
    }
  }
  const charNames = charNamesOrdered.join(', ');

  let propRows = [];
  try {
    propRows =
      db
        .prepare(
          `SELECT p.id, p.name, p.local_path, p.image_url FROM storyboard_props sp
         JOIN props p ON p.id = sp.prop_id AND p.deleted_at IS NULL
         WHERE sp.storyboard_id = ?
         ORDER BY sp.prop_id ASC`
        )
        .all(sbId) || [];
  } catch (_) {
    propRows = [];
  }
  const propNamesOrdered = [];
  const propSeen = new Set();
  for (const r of propRows) {
    const n = r?.name != null && String(r.name).trim() ? String(r.name).trim() : '';
    if (n && !propSeen.has(n)) {
      propSeen.add(n);
      propNamesOrdered.push(n);
    }
  }
  const propNames = propNamesOrdered;

  let prevDesc = '(first shot)';
  let nextDesc = '(last shot)';
  if (sb.episode_id != null && sb.storyboard_number != null) {
    const prevShot = db
      .prepare(
        'SELECT action, location, time FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL ORDER BY storyboard_number DESC LIMIT 1'
      )
      .get(sb.episode_id, sb.storyboard_number);
    const nextShot = db
      .prepare(
        'SELECT action, location, time FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL ORDER BY storyboard_number ASC LIMIT 1'
      )
      .get(sb.episode_id, sb.storyboard_number);
    if (prevShot) {
      prevDesc =
        (prevShot.action || [prevShot.location, prevShot.time].filter(Boolean).join(' ')).slice(0, 160).trim() ||
        '(first shot)';
    }
    if (nextShot) {
      nextDesc =
        (nextShot.action || [nextShot.location, nextShot.time].filter(Boolean).join(' ')).slice(0, 160).trim() ||
        '(last shot)';
    }
  }

  const slots = [];
  const pushSlot = (kind, summary) => {
    const num = slots.length + 1;
    const brief = String(summary || '').trim() || kind;
    slots.push({ num, tag: `@ảnh${num}`, kind, summary: brief });
  };
  if (sceneRow && hasMediaRef(sceneRow)) {
    pushSlot('Bối cảnh', String(sceneRow.location || '').trim() || 'Môi trường bối cảnh');
  }
  for (const ent of charOrderEntries) {
    let row = null;
    if (ent.key.startsWith('drama:')) {
      row = db
        .prepare('SELECT name, local_path, image_url FROM characters WHERE id = ? AND deleted_at IS NULL')
        .get(Number(ent.key.slice(6)));
    } else if (ent.key.startsWith('lib:')) {
      row = db
        .prepare('SELECT name, local_path, image_url FROM character_libraries WHERE id = ? AND deleted_at IS NULL')
        .get(Number(ent.key.slice(4)));
    }
    if (!hasMediaRef(row)) continue;
    const cn = String(row.name || ent.nameHint || 'Nhân vật').trim();
    pushSlot('Nhân vật', cn);
  }
  for (const pr of propRows) {
    if (!hasMediaRef(pr)) continue;
    pushSlot('Đạo cụ', String(pr.name || 'Đạo cụ').trim());
  }

  const charSlots = slots.filter((s) => s.kind === 'Nhân vật');
  const sceneFirst = slots.length > 0 && slots[0].kind === 'Bối cảnh';
  const charBindingBlock =
    charSlots.length > 0
      ? [
          sceneFirst
            ? 'CHARACTER_IMAGE_BINDING (@ảnh1 chỉ là bối cảnh/môi trường; nhân vật từ @ảnh2 trở đi lần lượt ứng với các tên dưới đây, không gắn người vào @ảnh1):'
            : 'CHARACTER_IMAGE_BINDING (ảnh tham chiếu đầu tiên không phải bối cảnh, theo IMAGE_SLOT_MAP; mỗi nhân vật ứng đúng một @ảnhN dưới đây):',
          ...charSlots.map((s) =>
            sceneFirst
              ?`"${s.summary}"→ ${s.tag} (ngoại hình/hành động gắn với ${s.tag} , ví dụ: góc nghiêng khuôn mặt của ${s.tag} ; cấm viết "${s.summary} trong @ảnh1 ")`
              :`"${s.summary}"→ ${s.tag} (ngoại hình/hành động gắn với ${s.tag} , ví dụ: góc nghiêng khuôn mặt của ${s.tag} )`
          ),
        ].join('\n')
      : slots.length === 0 && forceWithoutReferenceImages
        ? [
            'CHARACTER_IMAGE_BINDING (chế độ ép chạy không ảnh):',
            '- Chưa có ô @ảnh nào được phân giải; ORDERED_CHARACTER_NAMES chỉ để hiểu cốt truyện, cấm viết @tên để chỉ ảnh tham chiếu.',
            '- Nếu đầu ra có @ảnhN thì đó chỉ là chỗ giữ sẵn theo thứ tự ảnh bổ sung sau này, không gắn ngoại hình cụ thể vào sai số thứ tự.',
          ].join('\n')
        : [
            'CHARACTER_IMAGE_BINDING: hiện không có ô tham chiếu "Nhân vật"; nếu có người xuất hiện mà @ảnh1 là bối cảnh thì không mô tả ngoại hình người đó vào @ảnh1 .',
          ].join('\n');

  if (slots.length === 0 && !forceWithoutReferenceImages) {
    return {
      ok: false,
      code: 'bad_request',
      message: 'Hãy tải lên ít nhất một ảnh tham chiếu cho bối cảnh, nhân vật hoặc đạo cụ rồi mới tạo, để @ảnh1, @ảnh2 khớp với thứ tự tham chiếu của API',
    };
  }

  let imageSlotMapBlock;
  let line3Required;
  if (slots.length === 0) {
    imageSlotMapBlock = [
      'IMAGE_SLOT_MAP (chế độ ép chạy không ảnh: chưa tải lên ảnh tham chiếu bối cảnh/nhân vật/đạo cụ; API video hiện không có ô ảnh tham chiếu thực. Nếu nội dung vẫn viết @ảnhN thì đó chỉ là chỗ giữ sẵn theo thứ tự ảnh bổ sung sau, phải đối chiếu trước khi xuất video):',
      '(Kết quả phân giải: không có ô nào gắn ảnh — ưu tiên dựa vào kịch bản và các trường phân cảnh để viết rõ chuyển máy, nhịp và cảm xúc; có thể không dùng @ảnhN hoặc giữ chỗ bắt đầu từ @ảnh1 , không bịa chi tiết trái với kịch bản.)',
    ].join('\n');
    line3Required =
      'Cả đoạn bám sát kịch bản, giữ nhân vật, bối cảnh và đạo cụ nhất quán giữa các phân cảnh.';
  } else {
    imageSlotMapBlock = [
      'IMAGE_SLOT_MAP (thứ tự ảnh tham chiếu khi gửi video ở chế độ toàn năng; nội dung chỉ được dùng các ký hiệu giữ chỗ dưới đây, khớp với API):',
      ...slots.map((s) => `${s.tag} = ${s.kind}"${s.summary}"`),
    ].join('\n');
    line3Required =
      slots[0].kind === 'Bối cảnh'
        ? DEFAULT_LINE3
        : 'Đoạn này triển khai với ảnh tham chiếu đầu tiên @ảnh1 làm điểm neo khung hình.';
  }

  const charCount = charNamesOrdered.length;
  const propCount = propNames.length;

  let projectClipSec = 5;
  if (dramaRow?.metadata) {
    try {
      const m = typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
      const v = Number(m?.video_clip_duration);
      if (Number.isFinite(v) && v > 0) projectClipSec = Math.min(120, Math.max(1, v));
    } catch (_) {}
  }
  const body = bodyIn;
  const bodyDurRaw = body.duration != null && body.duration !== '' ? Number(body.duration) : NaN;
  const sbDurRaw = sb.duration != null ? Number(sb.duration) : NaN;
  const durationSec = Number.isFinite(bodyDurRaw) && bodyDurRaw > 0
    ? Math.min(120, Math.max(1, bodyDurRaw))
    : Number.isFinite(sbDurRaw) && sbDurRaw > 0
      ? Math.min(120, Math.max(1, sbDurRaw))
      : projectClipSec;
  const durationLabel = Number.isInteger(durationSec) ? String(durationSec) : String(Math.round(durationSec * 10) / 10);

  const genreHint = (dramaRow?.genre && String(dramaRow.genre).trim()) || '';
  const dramaTitle = (dramaRow?.title && String(dramaRow.title).trim()) || '';
  const styleHintBlock = [
    `STYLE_HINT:`,
    chunk('DRAMA_TITLE', dramaTitle),
    chunk('DRAMA_GENRE', genreHint),
    chunk('STYLE_ZH', styleZh),
    chunk('STYLE_EN', styleEn),
  ]
    .filter(Boolean)
    .join('\n');

  const refContract = [
    'REFERENCE_RULE:',
    ...(slots.length === 0
      ? [
          '- Đang ở chế độ ép chạy không ảnh: API video chưa có ảnh tham chiếu; có thể không viết @ảnhN, nếu viết thì chỉ là giữ chỗ trước khi bổ sung ảnh, trước khi xuất video phải khớp với thứ tự tải lên thực tế.',
          '- Cấm chỉ ảnh tham chiếu bằng @bối cảnh, @tên người, @tên đạo cụ; khi đã có ảnh phải đổi hết thành @ảnhN (khớp với MAP).',
        ]
      : [
          '- Khi gắn với một ảnh tham chiếu, chỉ được viết @ảnhN có trong IMAGE_SLOT_MAP (chữ số Ả Rập, ví dụ @ảnh1 , @ảnh2 ).',
          '- Cấm chỉ ảnh tham chiếu bằng @bối cảnh, @tên người, @Lâm Vi, @tên đạo cụ; cần chỉ ảnh thì luôn dùng @ảnhN .',
          '- Nếu @ảnh1 là "Bối cảnh": chỉ viết môi trường/ánh sáng/bài trí; ngoại hình và hành động nhân vật theo CHARACTER_IMAGE_BINDING bắt đầu từ @ảnh2 . Nếu ảnh tham chiếu đầu tiên là nhân vật thì theo MAP.',
          '- Ảnh tham chiếu bối cảnh nếu là ảnh ghép lưới 4 ô/9 ô: xem SCENE_REFERENCE_LAYOUT; video thành phẩm phải là khung hình liên tục một cảnh quay, cấm bắt chước bố cục ghép.',
        ]),
    '- Giữa mỗi @ảnhN và chữ theo sau giữ đúng một dấu cách (bước hậu xử lý cũng sẽ sửa, nhưng mô hình nên viết đúng ngay).',
    '- ORDERED_CHARACTER_NAMES chỉ để hiểu cốt truyện, không được dùng làm ký hiệu giữ chỗ ảnh.',
    `Số ô ảnh tham chiếu có ảnh: ${slots.length}; số nhân vật được gắn (kể cả chưa có ảnh): ${charCount}; số đạo cụ được gắn (kể cả chưa có ảnh): ${propCount}`,
  ].join('\n');

  const assetLine = `ORDERED_CHARACTER_NAMES (chỉ để hiểu cốt truyện): ${charNames || 'none'}\nORDERED_PROP_NAMES: ${propNames.join(', ') || 'none'}`;

  if (lines.length === 0 && !sceneBlock && !charNames && !propNames.length) {
    return { ok: false, code: 'bad_request', message: 'Phân cảnh chưa có thông tin dùng được, hãy điền hành động, thoại, prompt video hoặc gắn bối cảnh/nhân vật trước' };
  }

  const hasSceneSlot = slots.some((s) => s.kind === 'Bối cảnh');
  const sceneLayoutBlock = hasSceneSlot
    ? [
        'SCENE_REFERENCE_LAYOUT (ảnh tham chiếu bối cảnh có thể là ảnh ghép nhiều ô/nhiều góc nhìn, chỉ tham khảo nội dung và không gian, video thành phẩm cấm bắt chước kiểu ghép):',
        '- Ô bối cảnh (thường là @ảnh1 ) hay là ảnh lưới 4 ô, 9 ô hoặc ảnh nhiều góc nhìn có đường chia: chỉ rút đồ nội thất, trang trí, tông màu, quan hệ không gian và ánh sáng; không dẫn mô hình tạo "chia màn hình, lưới ô, nhiều hình đặt cạnh nhau, sao chép lưới của ảnh tham chiếu".',
        '- Nội dung của mỗi dòng "Phân cảnh k: Tk giây:" đều phải nêu rõ: khung hình liên tục một cảnh quay, video không chia ô; ảnh ghép tham chiếu chỉ để hiểu không gian và ánh sáng.',
      ].join('\n')
    : '';

  let episodeScript = '';
  let episodeTableTitle = '';
  try {
    const ep = db.prepare('SELECT script_content, title FROM episodes WHERE id = ? AND deleted_at IS NULL').get(sb.episode_id);
    if (ep) {
      episodeTableTitle = (ep.title && String(ep.title).trim()) || '';
      episodeScript = ep.script_content != null ? String(ep.script_content) : '';
    }
  } catch (_) {}
  const SCRIPT_CAP = 20000;
  if (episodeScript.length > SCRIPT_CAP) {
    episodeScript = `${episodeScript.slice(0, SCRIPT_CAP)}\n...[EPISODE_SCRIPT_TRUNCATED]`;
  }

  const mHeuristic = Math.min(8, Math.max(1, Math.round(durationSec / 5)));
  let shotPacingBlock = '';
  try {
    const all = db
      .prepare(
        'SELECT id, storyboard_number, segment_index, segment_title FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number ASC'
      )
      .all(sb.episode_id);
    const ix = all.findIndex((r) => Number(r.id) === Number(sb.id));
    const totalShots = all.length || 1;
    const posTag =
      ix <= 0 ? 'first_in_episode' : ix === all.length - 1 ? 'last_in_episode' : 'middle_of_episode';
    const prevSeg = ix > 0 ? String(all[ix - 1].segment_title || '').trim() : '';
    const nextSeg = ix >= 0 && ix < all.length - 1 ? String(all[ix + 1].segment_title || '').trim() : '';
    const currSeg = String(sb.segment_title || '').trim();
    const segChange = ix > 0 && currSeg && prevSeg && currSeg !== prevSeg;
    shotPacingBlock = [
      'SHOT_PACING_AND_POSITION:',
      `TOTAL_CLIP_SECONDS: ${durationLabel} (một phân cảnh trong DB = toàn bộ thời lượng của một lần gọi API video; M phân cảnh con bên dưới chỉ là chia nhịp trên cùng trục thời gian)`,
      `M_HEURISTIC_ONLY: khoảng ${mHeuristic} (không chép thẳng làm M cuối cùng; hãy tự quyết số nguyên M từ 1 đến 8 dựa trên cao trào kịch bản/mật độ thoại/chuyển cảnh/vị trí máy và movement)`,
      `SHOT_ORDER: ${ix >= 0 ? ix + 1 : '?'} / ${totalShots}`,
      `SHOT_POSITION_TAG: ${posTag}`,
      chunk('SEGMENT_TITLE_PREV', prevSeg || null),
      chunk('SEGMENT_TITLE_CURRENT', currSeg || null),
      chunk('SEGMENT_TITLE_NEXT', nextSeg || null),
      segChange
        ? 'BOUNDARY_HINT: tiêu đề đoạn đã đổi so với cảnh trước → nhiều khả năng là chuyển cảnh/khối kể mới → có thể tăng M hoặc dành vài giây đầu dựng không gian/cảm xúc rồi mới vào xung đột.'
        : 'BOUNDARY_HINT: tiếp nối cùng đoạn → M có thể thận trọng; nếu ACTION có thoại dài, ít vị trí máy thì cũng có thể M=1 nhưng trong một dòng phải viết trọn dòng chảy thời gian.',
    ].join('\n');
  } catch (_) {
    shotPacingBlock = [
      'SHOT_PACING_AND_POSITION:',
      `TOTAL_CLIP_SECONDS: ${durationLabel}`,
      `M_HEURISTIC_ONLY: khoảng ${mHeuristic}`,
    ].join('\n');
  }

  let neighborDetailBlock = '';
  try {
    const prevFull = db
      .prepare(
        `SELECT storyboard_number, title, segment_title, action, dialogue, narration, shot_type, movement, atmosphere
         FROM storyboards WHERE episode_id = ? AND storyboard_number < ? AND deleted_at IS NULL ORDER BY storyboard_number DESC LIMIT 1`
      )
      .get(sb.episode_id, sb.storyboard_number);
    const nextFull = db
      .prepare(
        `SELECT storyboard_number, title, segment_title, action, dialogue, narration, shot_type, movement, atmosphere
         FROM storyboards WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL ORDER BY storyboard_number ASC LIMIT 1`
      )
      .get(sb.episode_id, sb.storyboard_number);
    const fmtN = (row, tag) => {
      if (!row) return `${tag}: (none)`;
      const bits = [
        `${tag}:`,
        chunk('N_NUM', row.storyboard_number),
        chunk('N_TITLE', row.title),
        chunk('N_SEGMENT', row.segment_title),
        chunk('N_ACTION', row.action),
        chunk('N_DIALOGUE', row.dialogue),
        chunk('N_NARRATION', row.narration),
        chunk('N_SHOT_TYPE', angleService.shotTypeLabel(row.shot_type)),
        chunk('N_MOVEMENT', row.movement),
        chunk('N_ATMOSPHERE', row.atmosphere),
      ].filter(Boolean);
      return bits.join('\n');
    };
    neighborDetailBlock = [fmtN(prevFull, 'NEIGHBOR_PREV_DETAIL'), '', fmtN(nextFull, 'NEIGHBOR_NEXT_DETAIL')].join('\n');
  } catch (_) {}

  const multiBeatContract = [
    'MULTI_BEAT_OUTPUT (lời văn nhiều nhịp trong một lần gọi API video; viết hoàn toàn bằng tiếng Việt, kể cả thoại và lời dẫn):',
    '- Tổng số dòng = 3 + M. M là số phân cảnh con bạn chọn (nhịp trên trục thời gian), số nguyên từ 1 đến 8.',
    filmStyle
      ? '- Dòng 1: chép nguyên văn STYLE_LINE_REQUIRED (xem dưới), sau đó có thể thêm thể loại và tông màu của cảnh; cấm thêm thẻ chất liệu hình khác.'
      : `- Dòng 1: "${STYLE_LABEL}" + phong cách trong STYLE_HINT.`,
    '- Dòng 2: bắt buộc là "Tạo một video gồm M phân cảnh sau." (thay M bằng số nguyên bạn chọn; khớp với số dòng "Phân cảnh 1…Phân cảnh M" thực tế bên dưới).',
    '- Dòng 3: bắt buộc giống từng chữ với LINE3_REQUIRED (xem dưới).',
    '- Từ dòng 4 đến dòng (3+M): lần lượt là "Phân cảnh 1: T1 giây:", "Phân cảnh 2: T2 giây:"… "Phân cảnh M: TM giây:"; sau dấu hai chấm của mỗi dòng viết số giây trước, rồi mô tả hình ảnh động và chuyển máy trong khoảng thời gian con đó.',
    `- Ràng buộc: T1+T2+…+TM phải bằng đúng TOTAL_CLIP_SECONDS (giá trị khớp ${durationLabel}); mỗi Tk>0; số thứ tự phân cảnh con liên tục, không nhảy số.`,
    '- Nếu M=1: chỉ một dòng "Phân cảnh 1: TOTAL giây:" viết trọn cả đoạn; nếu M>1: mỗi dòng chỉ phủ khoảng thời gian của nó, các dòng nối nhau thành dòng thời gian liên tục, tránh nhảy cốt truyện hoặc lặp lại hành động dòng trước đã hoàn tất.',
    '- Cấm dòng giải thích thêm, markdown, tiêu đề phụ tiếng Anh; cấm viết "phân cảnh con" thành nhiều lần gọi API video riêng.',
  ].join('\n');

  const userPrompt = [
    `TOTAL_CLIP_SECONDS: ${durationLabel}`,
    `DURATION_SECONDS: ${durationLabel}`,
    multiBeatContract,
    shotPacingBlock,
    neighborDetailBlock || null,
    filmStyle ? `STYLE_LINE_REQUIRED: ${STYLE_LABEL} ${filmStyle}` : null,
    'LINE3_REQUIRED (dòng 3 phải giống hệt nguyên câu dưới đây, kể cả dấu câu):',
    line3Required,
    `EPISODE_SCRIPT:\n${episodeScript || '(Kịch bản tập này trống; chỉ suy ra nhịp từ phân cảnh này và cảnh liền kề, không bịa đoạn cốt truyện mới dài)'}`,
    chunk('EPISODE_TABLE_TITLE', episodeTableTitle),
    imageSlotMapBlock,
    sceneLayoutBlock || null,
    charBindingBlock,
    styleHintBlock,
    refContract,
    assetLine,
    sceneBlock || null,
    `CONTEXT_PREV_SHORT: ${prevDesc}`,
    `CONTEXT_NEXT_SHORT: ${nextDesc}`,
    '--- STORYBOARD FIELDS ---',
    ...lines,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    ok: true,
    userPrompt,
    durationLabel,
    durationSec,
    sbId,
    episodeId: Number(sb.episode_id) || 0,
    storyboardNumber: Number(sb.storyboard_number) || 0,
    filmStyle,
  };
}

module.exports = { buildUniversalSegmentUserPromptBundle };
