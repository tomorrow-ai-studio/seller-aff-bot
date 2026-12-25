/**
 * Mốc thời gian của bản dựng. Câu lưu theo giây của video gốc (at, len) nên cắt, chia hay đổi thứ tự cảnh thì câu đi theo.
 * frontweb/src/utils/videoEditTimeline.js có cùng hàm layout, hai bên kiểm bằng chung test/fixtures/videoEditLayout.json.
 */
const FPS = 30;
const MAX_TEMPO = 1.6;
const DEFAULT_JOIN = { type: 'cut', sec: 0.3 };

function speedOf(doc) {
  return Number(doc.cut?.speed) || 1;
}

/** Mốc hết câu: cảnh bị chia giữa câu thì câu hiện tiếp ở các khúc liền sau của cùng video */
function cueEnd(clips, home, cue, speed) {
  const until = cue.at + cue.len;
  let last = home;
  for (let i = clips.indexOf(home) + 1; i < clips.length; i++) {
    const { clip } = clips[i];
    if (clip.src !== home.clip.src || clip.in < last.clip.out - 0.001 || clip.in >= until) break;
    last = clips[i];
  }
  return Math.min(last.start + last.dur, last.start + (until - last.clip.in) / speed);
}

/** Hai khúc liền nhau của cùng một video: phim chạy thẳng qua, không phải chỗ nối */
function follows(a, b) {
  return a.src === b.src && Math.abs(b.in - a.out) < 0.02;
}

/** Kiểu nối của một cảnh với cảnh sau: chỉnh riêng, không có thì theo kiểu chung. Bản dựng cũ chỉ có "mờ qua đen" */
function joinSetting(doc, clip) {
  const old = Number(doc.cut?.transition) || 0;
  return clip.join || doc.cut?.join || (old > 0 ? { type: 'black', sec: old } : DEFAULT_JOIN);
}

/**
 * Chỗ nối giữa hai cảnh liền nhau; cắt thẳng thì null. Phim không ngắn đi: cảnh sau vẫn bắt đầu đúng mốc,
 * phần gối lên nó là khúc video cảnh trước chưa dùng tới, dài tối đa `tail` giây.
 */
function joinBetween(doc, a, b) {
  if (follows(a.clip, b.clip)) return null;
  const { type, sec } = joinSetting(doc, a.clip);
  if (type === 'cut') return null;
  if (type === 'black') return { type, sec: Math.min(sec, a.dur, b.dur), tail: 0 };
  const len = Math.min(sec, b.dur);
  return { type, sec: len, tail: Math.max(0, Math.min(len, (a.clip.duration - a.clip.out) / speedOf(doc))) };
}

function layout(doc) {
  const speed = speedOf(doc);
  let frame = 0;
  const clips = (doc.clips || []).map((clip) => {
    const frames = Math.max(1, Math.round(((clip.out - clip.in) / speed) * FPS));
    const row = { clip, start: frame / FPS, dur: frames / FPS, frames };
    frame += frames;
    return row;
  });
  clips.forEach((c, i) => { c.join = i + 1 < clips.length ? joinBetween(doc, c, clips[i + 1]) : null; });
  const total = frame / FPS;
  const byId = new Map(clips.map((c) => [c.clip.id, c]));
  const cues = [];
  for (const cue of doc.cues || []) {
    const c = byId.get(cue.clip_id);
    if (!c || cue.at + cue.len <= c.clip.in || cue.at >= c.clip.out) continue;
    const start = c.start + (cue.at - c.clip.in) / speed;
    cues.push({
      cue,
      start: Math.max(c.start, start),
      end: cueEnd(clips, c, cue, speed),
    });
  }
  cues.sort((a, b) => a.start - b.start);
  cues.forEach((c, i) => {
    const next = cues.slice(i + 1).find((n) => n.cue.dub);
    c.slot = (next ? next.start : total) - c.start;
    const sec = c.cue.dub ? Number(c.cue.audio_sec) || 0 : 0;
    c.tempo = sec > c.slot ? Math.min(MAX_TEMPO, sec / Math.max(c.slot, 0.05)) : 1;
    c.overflow = sec > c.slot + 0.05;
  });
  return { clips, cues, total };
}

/** Bản dựng chỉ gồm đoạn [from, to] giây của phim, dùng khi xuất riêng một đoạn */
function sliceDocument(doc, from, to) {
  const speed = speedOf(doc);
  const rows = layout(doc);
  const clips = [];
  for (const { clip, start, dur } of rows.clips) {
    const a = Math.max(from, start);
    const b = Math.min(to, start + dur);
    if (b - a < 1 / FPS) continue;
    clips.push({
      ...clip,
      in: clip.in + (a - start) * speed,
      out: b >= start + dur ? clip.out : clip.in + (b - start) * speed,
    });
  }
  if (!clips.length) throw new Error('Đoạn cần xuất đang trống');
  // Câu bắt đầu trước đoạn và còn dở thì theo cảnh đầu đoạn
  const running = new Set(rows.cues.filter((c) => c.start < from && c.end > from).map((c) => c.cue.id));
  const cues = (doc.cues || []).map((q) => (running.has(q.id) ? { ...q, clip_id: clips[0].id } : q));
  return { ...doc, clips, cues };
}

function pad(n, len = 2) {
  return String(n).padStart(len, '0');
}

function srtTime(sec) {
  const ms = Math.round(sec * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

function assTime(sec) {
  const cs = Math.round(sec * 100);
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}

function visibleCues(doc) {
  return layout(doc).cues.filter((c) => String(c.cue.text || '').trim() && c.end > c.start);
}

function buildSrt(doc) {
  return visibleCues(doc)
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.cue.text.trim()}\n`)
    .join('\n');
}

/** '#rrggbb' → '&HAABBGGRR' của ASS */
function assColor(hex, fallback, alpha = '00') {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '') || /^#(..)(..)(..)$/.exec(fallback);
  return `&H${alpha}${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

/** Ngoặc nhọn và gạch chéo ngược là lệnh của ASS: đổi sang ký tự nhìn giống để hiện đúng như chữ */
function assText(text) {
  return String(text).trim().replace(/\{/g, '(').replace(/\}/g, ')').replace(/\\/g, '⧵').replace(/\r?\n/g, '\\N');
}

const PRESETS = {
  classic: { bold: 0, outline: 0.06, shadow: 0.03 },
  movie: { bold: 0, outline: 0.03, shadow: 0.06, italic: -1 },
  box: { bold: 0, outline: 0.22, shadow: 0, box: true },
  tiktok: { bold: -1, outline: 0.12, shadow: 0 },
  karaoke: { bold: -1, outline: 0.08, shadow: 0 },
  pop: { bold: -1, outline: 0.1, shadow: 0.04 },
};

function karaokeText(text, durSec) {
  const words = text.split(' ').filter(Boolean);
  const each = Math.round((durSec * 100) / words.length);
  return words.map((w) => `{\\kf${each}}${w}`).join(' ');
}

const WATERMARK_ALIGN = { tl: 7, tr: 9, bl: 1, br: 3 };

function buildAss(doc, { width, height }) {
  const s = doc.subtitle || {};
  const pic = doc.picture || {};
  const short = Math.min(width, height);
  const events = [];
  const size = Math.round((short * (Number(s.size) || 5.5)) / 100);
  const preset = PRESETS[s.preset] || PRESETS.classic;
  const marginX = Math.round(width * 0.06);
  const line = (style, from, to, text) => events.push(`Dialogue: 0,${assTime(from)},${assTime(to)},${style},,0,0,0,,${text}`);

  if (s.enabled !== false) {
    const pos = `\\an2\\pos(${Math.round(width * (s.x ?? 0.5))},${Math.round(height * (s.y ?? 0.9))})`;
    for (const c of visibleCues(doc)) {
      let text = assText(c.cue.text);
      let fx = '';
      if (s.preset === 'karaoke') text = karaokeText(text, c.end - c.start);
      if (s.preset === 'pop') fx = '\\fscx70\\fscy70\\t(0,120,\\fscx108\\fscy108)\\t(120,200,\\fscx100\\fscy100)';
      line('Cue', c.start, c.end, `{${pos}${fx}}${text}`);
    }
  }
  const watermark = String(pic.watermark || '').trim();
  if (watermark) line('Mark', 0, layout(doc).total, assText(watermark));
  if (!events.length) return '';

  const color = assColor(s.color, '#ffffff');
  const highlight = assColor(s.highlight, '#ffd84d');
  // Karaoke: chữ chưa đọc dùng màu phụ, đọc tới đâu đổi sang màu chính tới đó
  const [primary, secondary] = s.preset === 'karaoke' ? [highlight, color] : [color, highlight];
  const back = preset.box ? '&H60000000' : '&H80000000';
  const font = String(s.font || 'Arial').replace(/[,\r\n]/g, ' ');
  const markSize = Math.round(short * 0.035);
  const markMargin = Math.round(short * 0.03);
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Cue,${font},${size},${primary},${secondary},${preset.box ? back : '&H00000000'},${back},${preset.bold},${preset.italic || 0},0,0,100,100,0,0,${preset.box ? 3 : 1},${(size * preset.outline).toFixed(1)},${(size * preset.shadow).toFixed(1)},2,${marginX},${marginX},0,1`,
    `Style: Mark,Arial,${markSize},&H30FFFFFF,&H30FFFFFF,&H70000000,&H70000000,0,0,0,0,100,100,0,0,1,${(markSize * 0.08).toFixed(1)},0,${WATERMARK_ALIGN[pic.watermark_pos] || 3},${markMargin},${markMargin},${markMargin},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');
}

module.exports = { FPS, DEFAULT_JOIN, layout, sliceDocument, buildSrt, buildAss };
