/**
 * angleService.js
 * Dịch vụ góc máy có cấu trúc: 8 hướng × 4 góc ngửa/cúi × 3 cỡ cảnh = 96 tổ hợp góc nhìn
 * Mỗi tổ hợp tạo một đoạn mô tả ống kính tiếng Anh chính xác để dùng trong prompt tạo ảnh.
 *
 * Mô tả trường (trường mở rộng của bảng storyboards):
 *   angle_h  TEXT  hướng ngang (front/front_left/left/back_left/back/back_right/right/front_right)
 *   angle_v  TEXT  góc ngửa/cúi (worm/low/eye_level/high)
 *   angle_s  TEXT  cỡ cảnh (close_up/medium/wide)
 */

// ─── Định nghĩa enum ────────────────────────────────────────────────────────────────

/** Hướng ngang: 8 hướng */
const HORIZONTAL = {
  front:       'front',        // chính diện
  front_left:  'front_left',   // chéo trước trái (45°)
  left:        'left',         // mặt bên
  back_left:   'back_left',    // chéo sau trái (135°)
  back:        'back',         // sau lưng
  back_right:  'back_right',   // chéo sau phải
  right:       'right',        // bên phải
  front_right: 'front_right',  // chéo trước phải
};

/** Góc ngửa/cúi: 4 mức */
const ELEVATION = {
  worm:      'worm',      // ngửa cực thấp (góc nhìn của sâu)
  low:       'low',       // ngửa từ góc thấp
  eye_level: 'eye_level', // ngang tầm mắt
  high:      'high',      // cúi từ góc cao (mắt chim)
};

/** Cỡ cảnh: 3 mức */
const SHOT_SIZE = {
  close_up: 'close_up', // cận cảnh/đặc tả
  medium:   'medium',   // trung cảnh
  wide:     'wide',     // viễn cảnh/toàn cảnh
};

// ─── Tạo đoạn prompt tiếng Anh ─────────────────────────────────────────────────────

/**
 * Mô tả hướng ngang
 */
const HORIZONTAL_DESC = {
  front:       'shooting from the front',
  front_left:  'shooting from front-left at 45-degree angle',
  left:        'shooting from the left side, profile view',
  back_left:   'shooting from back-left at 135-degree angle',
  back:        'shooting from behind, character\'s back to camera',
  back_right:  'shooting from back-right at 135-degree angle',
  right:       'shooting from the right side, profile view',
  front_right: 'shooting from front-right at 45-degree angle',
};

/**
 * Mô tả góc ngửa/cúi
 */
const ELEVATION_DESC = {
  worm:      'extreme low-angle worm\'s eye view, camera near ground pointing sharply upward, strong upward perspective distortion, background shows sky/ceiling',
  low:       'low-angle upward shot, camera below eye-line, slight upward tilt, empowering perspective',
  eye_level: 'eye-level shot, neutral perspective, natural horizontal framing',
  high:      'high-angle bird\'s eye view, camera above looking down, background shows floor/ground with downward perspective distortion',
};

/**
 * Mô tả cỡ cảnh (kèm gợi ý bố cục)
 */
const SHOT_SIZE_DESC = {
  close_up: 'close-up shot (face/bust framing), subject fills most of frame, shallow depth of field, background softly blurred',
  medium:   'medium shot (waist-up to full body), character and immediate surroundings visible, moderate depth of field',
  wide:     'wide shot (full body with environment), subject small relative to scene, deep depth of field, environment context prominent',
};

/**
 * Tạo đoạn mô tả ống kính tiếng Anh hoàn chỉnh
 * @param {string} h - hướng ngang (giá trị enum HORIZONTAL)
 * @param {string} v - góc ngửa/cúi (giá trị enum ELEVATION)
 * @param {string} s - cỡ cảnh (giá trị enum SHOT_SIZE)
 * @returns {string} đoạn prompt tiếng Anh
 */
function toPromptFragment(h, v, s) {
  const hDesc = HORIZONTAL_DESC[h] || HORIZONTAL_DESC.front;
  const vDesc = ELEVATION_DESC[v] || ELEVATION_DESC.eye_level;
  const sDesc = SHOT_SIZE_DESC[s] || SHOT_SIZE_DESC.medium;
  return `${sDesc}, ${vDesc}, ${hDesc}`;
}

// ─── Phân tích văn bản cũ (tương thích ngược) ────────────────────────────────────────────────────

/**
 * Ánh xạ từ khoá (Việt/Anh) → giá trị enum (so khớp lỏng)
 */
const ZH_H_MAP = [
  { keys: ['back'], vi: ['sau lưng', 'phía sau', 'mặt sau', 'đằng sau'], val: 'back' },
  { keys: ['front-left', 'front_left'], vi: ['trước trái', 'trái phía trước', 'trước bên trái'], val: 'front_left' },
  { keys: ['front-right', 'front_right'], vi: ['trước phải', 'phải phía trước', 'trước bên phải'], val: 'front_right' },
  { keys: ['side', 'left'], vi: ['bên trái', 'bên hông', 'mặt bên', 'góc bên', 'từ bên', 'quay nghiêng', 'bên'], val: 'left' },
  { keys: ['right'], vi: ['bên phải'], val: 'right' },
  { keys: ['back-left', 'back_left'], vi: ['sau trái', 'sau bên trái'], val: 'back_left' },
  { keys: ['back-right', 'back_right'], vi: ['sau phải', 'sau bên phải'], val: 'back_right' },
  { keys: ['front'], vi: ['chính diện', 'phía trước', 'mặt trước', 'trực diện'], val: 'front' },
];

const ZH_V_MAP = [
  { keys: ['worm'], vi: ['sát đất', 'cực thấp', 'mắt sâu'], val: 'worm' },
  { keys: ['low angle', 'low-angle'], vi: ['ngửa', 'góc thấp', 'hất lên', 'từ dưới lên'], val: 'low' },
  { keys: ['high angle', 'bird'], vi: ['cúi', 'từ trên xuống', 'góc cao', 'chim bay', 'mắt chim'], val: 'high' },
  { keys: ['eye-level', 'eye level'], vi: ['ngang tầm mắt', 'ngang mắt', 'tầm mắt'], val: 'eye_level' },
];

const ZH_S_MAP = [
  { keys: ['Đặc tả', 'Cận cảnh', 'close'], vi: ['cận cảnh', 'đặc tả', 'cận'], val: 'close_up' },
  { keys: ['Toàn cảnh', 'wide', 'long shot', 'establishing'], vi: ['toàn cảnh', 'viễn cảnh', 'đại cảnh', 'góc rộng'], val: 'wide' },
  { keys: ['Trung cảnh', 'medium'], vi: ['trung cảnh', 'bán thân', 'nửa người'], val: 'medium' },
];

/** Tìm từ khoá tiếng Việt theo ranh giới từ (\b không dùng được với chữ có dấu); trả độ dài khoá, 0 nếu không khớp */
function viKeyLength(text, key) {
  return new RegExp(`(?<![\\p{L}\\p{N}])${key}(?![\\p{L}\\p{N}])`, 'iu').test(text) ? key.length : 0;
}

function viHas(text, keys) {
  return keys.some((k) => viKeyLength(text, k) > 0);
}

/** Ưu tiên khoá tiếng Việt dài nhất ("lia dọc" trước "lia"), sau đó tới khoá còn lại theo thứ tự bảng */
function matchMap(text, map) {
  const t = String(text).normalize('NFC').toLowerCase();
  let best = null;
  let bestLen = 0;
  for (const entry of map) {
    for (const k of entry.vi || []) {
      const len = viKeyLength(t, k);
      if (len > bestLen) {
        best = entry.val;
        bestLen = len;
      }
    }
  }
  if (best) return best;
  for (const entry of map) {
    if (entry.keys.some(k => t.includes(k.toLowerCase()))) {
      return entry.val;
    }
  }
  return null;
}

/**
 * Phân tích trường angle dạng văn bản tự do (bản cũ) thành bộ ba có cấu trúc
 * @param {string} angleText - giá trị trường angle cũ (vd "cúi trung cảnh", "side low")
 * @param {string} shotType  - giá trị trường shot_type cũ (hỗ trợ xác định cỡ cảnh)
 * @returns {{ h: string, v: string, s: string }}
 */
function parseFromLegacyText(angleText, shotType = '') {
  const combined = `${angleText || ''} ${shotType || ''}`;

  const h = matchMap(combined, ZH_H_MAP) || 'front';
  const v = matchMap(combined, ZH_V_MAP) || 'eye_level';
  const s = matchMap(combined, ZH_S_MAP) || 'medium';

  return { h, v, s };
}

/**
 * Tạo thẳng đoạn prompt tiếng Anh từ văn bản angle cũ (cách tắt)
 * @param {string} angleText
 * @param {string} shotType
 * @returns {string}
 */
function fromLegacyText(angleText, shotType = '') {
  const { h, v, s } = parseFromLegacyText(angleText, shotType);
  return toPromptFragment(h, v, s);
}

/**
 * Đổi bộ ba angle có cấu trúc thành nhãn tiếng Việt ngắn (để hiển thị ở giao diện)
 * @param {string} h
 * @param {string} v
 * @param {string} s
 * @returns {string}
 */
function toChineseLabel(h, v, s) {
  const hLabel = { front:'chính diện', front_left:'trước trái', left:'bên trái', back_left:'sau trái', back:'sau lưng', back_right:'sau phải', right:'bên phải', front_right:'trước phải' }[h] || 'chính diện';
  const vLabel = { worm:'ngửa sát đất', low:'ngửa', eye_level:'ngang tầm mắt', high:'cúi' }[v] || 'ngang tầm mắt';
  const sLabel = { close_up:'Cận cảnh', medium:'Trung cảnh', wide:'Toàn cảnh' }[s] || 'Trung cảnh';
  return `${sLabel}·${vLabel}·${hLabel}`;
}

/**
 * Liệt kê đủ 96 tổ hợp góc nhìn (hiển thị ở trang quản trị)
 * @returns {Array<{ h, v, s, label, prompt_fragment }>}
 */
function listAllAngles() {
  const result = [];
  for (const h of Object.values(HORIZONTAL)) {
    for (const v of Object.values(ELEVATION)) {
      for (const s of Object.values(SHOT_SIZE)) {
        result.push({
          h, v, s,
          label: toChineseLabel(h, v, s),
          prompt_fragment: toPromptFragment(h, v, s),
        });
      }
    }
  }
  return result;
}

// ─── Chuyển máy ────────────────────────────────────────────────────────────────

/** Giá trị enum chuyển máy */
const MOVEMENT = {
  static:    'static',    // cố định
  push:      'push',      // đẩy máy
  pull:      'pull',      // kéo máy
  pan:       'pan',       // lia ngang
  tilt:      'tilt',      // lia dọc (lên xuống)
  tracking:  'tracking',  // bám theo
  crane_up:  'crane_up',  // nâng máy
  crane_dn:  'crane_dn',  // hạ máy
  orbit:     'orbit',     // xoay quanh
  handheld:  'handheld',  // cầm tay
};

/** Chuyển máy → prompt tiếng Anh */
const MOVEMENT_DESC = {
  static:   'static locked shot, no camera movement, tripod-mounted',
  push:     'slow push-in dolly shot, camera gradually moves closer to subject',
  pull:     'pull-back dolly shot, camera gradually moves away from subject',
  pan:      'horizontal pan shot, camera sweeps laterally from side to side',
  tilt:     'vertical tilt shot, camera pivots up or down',
  tracking: 'tracking shot, camera follows subject movement, smooth motion',
  crane_up: 'crane up shot, camera rises vertically, revealing wider scene',
  crane_dn: 'crane down shot, camera descends vertically',
  orbit:    'orbiting arc shot, camera circles around subject',
  handheld: 'handheld shot, subtle natural camera shake, documentary feel',
};

/** Từ khoá → enum movement */
const ZH_MOVEMENT_MAP = [
  { keys: ['static', 'locked'], vi: ['cố định', 'đứng yên', 'máy tĩnh'], val: 'static'   },
  { keys: ['push in', 'dolly in', 'push'], vi: ['đẩy máy', 'đẩy vào', 'đẩy gần', 'tiến máy', 'đẩy'], val: 'push'     },
  { keys: ['pull back', 'dolly out', 'pull'], vi: ['kéo máy', 'kéo ra', 'kéo xa', 'lùi máy', 'kéo'], val: 'pull'     },
  { keys: ['pan'], vi: ['lia ngang', 'lia máy', 'lướt ngang', 'dịch ngang', 'lia'], val: 'pan'      },
  { keys: ['tilt'], vi: ['lia dọc', 'lia lên', 'lia xuống', 'ngẩng máy'], val: 'tilt'     },
  { keys: ['track'], vi: ['bám theo', 'máy theo', 'quay theo', 'theo sau', 'đi theo'], val: 'tracking' },
  { keys: ['crane up'], vi: ['nâng máy', 'máy nâng', 'nâng lên', 'bay lên'], val: 'crane_up' },
  { keys: ['crane down'], vi: ['hạ máy', 'máy hạ', 'hạ xuống'], val: 'crane_dn' },
  { keys: ['orbit', 'arc'], vi: ['xoay quanh', 'vòng quanh', 'quay quanh', 'bao quanh'], val: 'orbit'    },
  { keys: ['handheld'], vi: ['cầm tay'], val: 'handheld' },
];

/**
 * Đổi mô tả chuyển máy (hoặc giá trị enum) thành đoạn prompt tiếng Anh
 * @param {string} movement - mô tả văn bản hoặc giá trị enum
 * @returns {string|null}
 */
function movementToPrompt(movement) {
  if (!movement) return null;
  const m = String(movement).trim();
  // Thử khớp enum trước
  if (MOVEMENT_DESC[m]) return MOVEMENT_DESC[m];
  // Sau đó thử khớp từ khoá
  const val = matchMap(m, ZH_MOVEMENT_MAP);
  return val ? MOVEMENT_DESC[val] : null;
}

// ─── Phong cách ánh sáng ────────────────────────────────────────────────────────────────

/** Giá trị enum phong cách ánh sáng */
const LIGHTING = {
  natural:      'natural',       // ánh sáng tự nhiên
  front:        'front',         // sáng thuận
  side:         'side',          // sáng bên
  backlit:      'backlit',       // ngược sáng
  top:          'top',           // sáng đỉnh
  under:        'under',         // sáng từ dưới
  soft:         'soft',          // sáng dịu
  dramatic:     'dramatic',      // sáng kịch tính (tương phản sáng tối)
  golden_hour:  'golden_hour',   // giờ vàng
  blue_hour:    'blue_hour',     // giờ xanh
  night:        'night',         // cảnh đêm/ánh sáng trầm
  neon:         'neon',          // neon/cyberpunk
};

/** Phong cách ánh sáng → prompt tiếng Anh */
const LIGHTING_DESC = {
  natural:     'natural ambient lighting, soft and even illumination',
  front:       'flat front lighting, even illumination, minimal shadows',
  side:        'dramatic side lighting, strong contrast between light and shadow',
  backlit:     'backlit, rim lighting, subject silhouetted with halo edge light',
  top:         'harsh overhead top lighting, strong downward shadows',
  under:       'unsettling underlighting, upward low-key light source',
  soft:        'soft diffused lighting, gentle shadows, flattering luminosity',
  dramatic:    'high contrast chiaroscuro lighting, deep shadows, cinematic noir',
  golden_hour: 'warm golden hour sunlight, long low shadows, amber glow',
  blue_hour:   'cool blue hour twilight, moody atmospheric dusk light',
  night:       'low key night lighting, isolated artificial light sources, deep shadows',
  neon:        'vivid neon lighting, colored artificial lights, cyberpunk atmosphere',
};

/** Từ khoá ánh sáng → enum */
const ZH_LIGHTING_MAP = [
  { keys: ['natural'], vi: ['ánh sáng tự nhiên', 'ánh sáng ban ngày', 'ánh nắng', 'nắng'], val: 'natural'     },
  { keys: ['front light'], vi: ['ánh sáng thuận', 'sáng chính diện', 'đèn trước'], val: 'front'       },
  { keys: ['side light'], vi: ['ánh sáng bên', 'sáng bên', 'ánh sáng xiên', 'đèn bên'], val: 'side'        },
  { keys: ['backlit', 'back light'], vi: ['ngược sáng', 'viền sáng', 'đèn ven'], val: 'backlit'  },
  { keys: ['top light'], vi: ['ánh sáng đỉnh', 'đèn đỉnh', 'sáng từ trên', 'trên đỉnh đầu'], val: 'top'         },
  { keys: ['under light'], vi: ['ánh sáng từ dưới', 'sáng từ dưới', 'đèn hắt từ dưới'], val: 'under'       },
  { keys: ['soft light'], vi: ['ánh sáng dịu', 'ánh sáng mềm', 'tán xạ', 'khuếch tán'], val: 'soft'        },
  { keys: ['dramatic', 'chiaroscuro'], vi: ['kịch tính', 'tương phản mạnh', 'tương phản cao', 'sáng tối'], val: 'dramatic' },
  { keys: ['golden hour'], vi: ['giờ vàng', 'hoàng hôn', 'ánh vàng', 'chiều tà', 'nắng chiều', 'ánh tà dương'], val: 'golden_hour' },
  { keys: ['blue hour'], vi: ['giờ xanh', 'chạng vạng', 'ánh xanh', 'nhá nhem'], val: 'blue_hour'   },
  { keys: ['night'], vi: ['ban đêm', 'cảnh đêm', 'nửa đêm', 'đêm khuya', 'đêm', 'khuya'], val: 'night'       },
  { keys: ['neon', 'cyberpunk'], vi: ['đèn neon'], val: 'neon'        },
];

function lightingToPrompt(lighting) {
  if (!lighting) return null;
  const l = String(lighting).trim();
  if (LIGHTING_DESC[l]) return LIGHTING_DESC[l];
  const val = matchMap(l, ZH_LIGHTING_MAP);
  return val ? LIGHTING_DESC[val] : null;
}

// ─── Độ sâu trường ảnh ─────────────────────────────────────────────────────────────────────

/** Giá trị enum độ sâu trường ảnh */
const DEPTH_OF_FIELD = {
  extreme_shallow: 'extreme_shallow', // cực nông
  shallow:         'shallow',         // nông
  medium:          'medium',          // trung bình
  deep:            'deep',            // sâu (nét toàn bộ)
};

/** Độ sâu trường ảnh → prompt tiếng Anh */
const DOF_DESC = {
  extreme_shallow: 'extreme shallow depth of field, razor-thin focus plane, heavy creamy bokeh background',
  shallow:         'shallow depth of field, subject in sharp focus, background softly blurred with bokeh',
  medium:          'moderate depth of field, subject and near surroundings in focus',
  deep:            'deep focus, everything sharp from foreground to background, wide depth of field',
};

/** Từ khoá độ sâu trường ảnh → enum */
const ZH_DOF_MAP = [
  { keys: ['extreme shallow', 'razor thin'], vi: ['cực nông', 'khẩu độ lớn'], val: 'extreme_shallow' },
  { keys: ['shallow', 'bokeh'], vi: ['trường ảnh nông', 'xoá phông', 'xóa phông', 'nông'], val: 'shallow'         },
  { keys: ['medium dof'], vi: ['trường ảnh trung bình', 'trường ảnh vừa'], val: 'medium'          },
  { keys: ['deep focus', 'deep dof'], vi: ['trường ảnh sâu', 'lấy nét sâu', 'nét toàn cảnh'], val: 'deep'            },
];

function dofToPrompt(dof) {
  if (!dof) return null;
  const d = String(dof).trim();
  if (DOF_DESC[d]) return DOF_DESC[d];
  const val = matchMap(d, ZH_DOF_MAP);
  return val ? DOF_DESC[val] : null;
}

/**
 * Tạo mô tả đầy đủ thông số quay (cỡ cảnh/góc/hướng + chuyển máy + ánh sáng + độ sâu trường ảnh)
 */
function toCinematicFragment(h, v, s, movement, lighting, dof) {
  const parts = [toPromptFragment(h, v, s)];
  const mvDesc  = movementToPrompt(movement);
  const ltDesc  = lightingToPrompt(lighting);
  const dofDesc = dofToPrompt(dof);
  if (mvDesc)  parts.push(mvDesc);
  if (ltDesc)  parts.push(ltDesc);
  if (dofDesc) parts.push(dofDesc);
  return parts.join(', ');
}

// ─── Suy luận nhanh (không dùng AI, so khớp từ khoá trên các trường sẵn có)────────────────────────────────

/**
 * Suy nhanh movement / lighting_style / depth_of_field từ các trường sẵn có của phân cảnh
 * Dùng để bổ sung hàng loạt cho phân cảnh cũ, và làm phương án dự phòng khi AI không xuất trường này.
 * @param {object} sb - đối tượng phân cảnh (atmosphere, time, angle_s, shot_type, movement...)
 * @returns {{ movement: string|null, lighting_style: string|null, depth_of_field: string|null }}
 */
function inferPhotographyParams(sb) {
  const atm  = (sb.atmosphere || '').toLowerCase();
  const time = (sb.time || '').toLowerCase();
  const desc = (sb.description || '').toLowerCase();
  const action = (sb.action || '').toLowerCase();
  const combined = `${atm} ${time} ${desc} ${action}`.normalize('NFC');
  const viLight = (val) => viHas(combined, ZH_LIGHTING_MAP.find((e) => e.val === val).vi);

  // ── Suy luận ánh sáng (theo thứ tự ưu tiên) ──
  let lighting = null;
  if (/neon|cyberpunk/.test(combined) || viLight('neon')) lighting = 'neon';
  else if (/backlit|rim light/.test(combined) || viLight('backlit')) lighting = 'backlit';
  else if (/chiaroscuro|dramatic|noir/.test(combined) || viLight('dramatic')) lighting = 'dramatic';
  else if (/golden/.test(combined) || viLight('golden_hour')) lighting = 'golden_hour';
  else if (/blue hour|twilight/.test(combined) || viLight('blue_hour')) lighting = 'blue_hour';
  else if (/night/.test(combined) || viLight('night')) lighting = 'night';
  else if (/top light/.test(combined) || viLight('top')) lighting = 'top';
  else if (/underlight/.test(combined) || viLight('under')) lighting = 'under';
  else if (/side light/.test(combined) || viLight('side')) lighting = 'side';
  else if (/soft light|soft/.test(combined) || viLight('soft')) lighting = 'soft';
  else if (/front light/.test(combined) || viLight('front')) lighting = 'front';
  else if (/natural light|sunlight/.test(combined) || viLight('natural')) lighting = 'natural';
  else if (/daytime|morning|afternoon/.test(combined)
    || viHas(combined, ['ban ngày', 'buổi sáng', 'sáng sớm', 'bình minh', 'buổi trưa', 'buổi chiều'])) lighting = 'natural';

  // ── Suy luận độ sâu trường ảnh (theo cỡ cảnh) ──
  let dof = null;
  const angleS = sb.angle_s || '';
  const shotType = (sb.shot_type || '').normalize('NFC').toLowerCase();
  if (angleS === 'close_up' || /close.?up|extreme close|cận cảnh|đặc tả/.test(shotType)) {
    dof = 'shallow';
  } else if (angleS === 'wide' || /long shot|wide shot|toàn cảnh|viễn cảnh/.test(shotType)) {
    dof = 'deep';
  } else if (angleS === 'medium' || /medium shot|trung cảnh/.test(shotType)) {
    dof = 'medium';
  }

  // ── Suy luận chuyển máy (đổi văn bản movement sang enum) ──
  let movement = null;
  const rawMovement = (sb.movement || '').trim();
  if (rawMovement) {
    // Đã là enum thì dùng luôn, nếu không thì ánh xạ theo từ khoá
    movement = MOVEMENT_DESC[rawMovement] ? rawMovement : null;
    if (!movement) {
      movement = matchMap(rawMovement, ZH_MOVEMENT_MAP);
    }
    if (!movement) movement = rawMovement; // giữ văn bản gốc, dịch động khi tạo ảnh
  }

  return { movement: movement || null, lighting_style: lighting, depth_of_field: dof };
}

// Giá trị shot_type lưu trong DB khớp option value của giao diện
const SHOT_TYPE_LABELS = {
  'Toàn cảnh rộng': 'Toàn cảnh rộng',
  'Toàn cảnh': 'Toàn cảnh',
  'Trung cảnh': 'Trung cảnh',
  'Cận cảnh': 'Cận cảnh',
  'Đặc tả': 'Đặc tả',
};

/** Đổi tên cỡ cảnh tiếng Việt (model có thể trả về) thành giá trị lưu DB; giá trị khác giữ nguyên */
function normalizeShotType(value) {
  const s = String(value ?? '').trim();
  const key = s.normalize('NFC').toLowerCase();
  const hit = Object.entries(SHOT_TYPE_LABELS).find(([, label]) => label.toLowerCase() === key);
  return hit ? hit[0] : s;
}

/** Nhãn tiếng Việt để hiển thị hoặc đưa vào prompt */
function shotTypeLabel(value) {
  const s = String(value ?? '').trim();
  return SHOT_TYPE_LABELS[s] || s;
}

module.exports = {
  normalizeShotType,
  shotTypeLabel,
  HORIZONTAL,
  ELEVATION,
  SHOT_SIZE,
  MOVEMENT,
  LIGHTING,
  DEPTH_OF_FIELD,
  toPromptFragment,
  toCinematicFragment,
  movementToPrompt,
  lightingToPrompt,
  dofToPrompt,
  inferPhotographyParams,
  parseFromLegacyText,
  fromLegacyText,
  toChineseLabel,
  listAllAngles,
};
