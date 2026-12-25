/** Bản dựng studio của từng tập: tạo từ phân cảnh, lưu theo phiên bản, nạp lại cảnh mới, tạo giọng đọc. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getVideoUrlForStoryboard } = require('./dramaService');
const { parseDialogueToEntries } = require('./episodeStoryboardService');
const { getProjectStorageSubdir } = require('./storageLayout');
const taskService = require('./taskService');
const { DEFAULT_JOIN } = require('./videoEditTimeline');
const { resolveInside, probeMedia, isAudible, waveform, loudness, mapLimit } = require('./videoEditMedia');
const { speechSpans, placeLines } = require('./videoEditSpeech');

const PRESETS = ['classic', 'movie', 'box', 'tiktok', 'karaoke', 'pop'];
const VIDEO_FILE = /\.(mp4|webm|mov)$/i;

const num = (v, min, max, fallback) => {
  const n = v === null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const str = (v, max) => (v == null ? '' : String(v).slice(0, max));
const pick = (v, list) => (list.includes(v) ? v : list[0]);
const joinOf = (j) => (j ? { type: pick(j.type, ['cut', 'mix', 'sound', 'black']), sec: num(j.sec, 0.1, 1.5, DEFAULT_JOIN.sec) } : null);
const color = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : fallback);

function safePath(p) {
  const s = str(p, 1000);
  if (!s || path.posix.isAbsolute(s) || path.win32.isAbsolute(s) || s.split(/[\\/]/).includes('..')) {
    throw new Error('Bản dựng có đường dẫn tệp không hợp lệ');
  }
  return s;
}

/** Làm sạch bản dựng do trình duyệt gửi lên: thiếu thì điền mặc định, số thì kẹp trong khoảng cho phép */
function normalizeDocument(input) {
  const d = input && typeof input === 'object' ? input : {};
  const ids = new Set();
  const oldFade = Number(d.cut?.transition) || 0;
  const uniqueId = (id) => {
    const s = str(id, 64);
    if (!s || ids.has(s)) throw new Error('Bản dựng có mã cảnh hoặc mã câu bị trùng');
    ids.add(s);
    return s;
  };
  const clips = (Array.isArray(d.clips) ? d.clips : []).map((c) => {
    const duration = num(c.duration, 0.04, 36000, 0.04);
    const from = num(c.in, 0, duration - 0.04, 0);
    return {
      id: uniqueId(c.id),
      storyboard_id: Number(c.storyboard_id) || null,
      number: Number(c.number) || 0,
      title: str(c.title, 200),
      src: safePath(c.src),
      duration,
      in: from,
      out: num(c.out, from + 0.04, duration, duration),
      volume: num(c.volume, 0, 2, 1),
      muted: !!c.muted,
      has_audio: !!c.has_audio,
      join: joinOf(c.join),
    };
  });
  const clipIds = new Set(clips.map((c) => c.id));
  const cues = (Array.isArray(d.cues) ? d.cues : []).filter((q) => clipIds.has(q.clip_id)).map((q) => ({
    id: uniqueId(q.id),
    clip_id: q.clip_id,
    at: num(q.at, 0, 36000, 0),
    len: num(q.len, 0.1, 600, 2),
    text: str(q.text, 2000),
    speaker: str(q.speaker, 100),
    voice: str(q.voice, 200),
    dub: !!q.dub,
    audio_path: q.audio_path ? safePath(q.audio_path) : '',
    audio_sec: q.audio_path ? num(q.audio_sec, 0, 3600, 0) : 0,
    // Giọng và tốc độ đã dùng để đọc; null khi không rõ
    audio_voice: q.audio_path && q.audio_voice != null ? str(q.audio_voice, 200) : null,
    audio_speed: q.audio_path && q.audio_speed != null ? num(q.audio_speed, 0.5, 2, 1) : null,
    line: str(q.line, 10),
  }));
  const s = d.subtitle || {};
  const p = d.picture || {};
  const v = d.voice || {};
  const a = d.audio || {};
  return {
    version: 1,
    known: (Array.isArray(d.known) ? d.known : []).map(Number).filter(Boolean),
    // Lời ở phân cảnh lúc nạp gần nhất: { mã phân cảnh: { d0, d1, …, n } }
    source: Object.fromEntries(Object.entries(d.source && typeof d.source === 'object' ? d.source : {})
      .filter(([id, lines]) => Number(id) && lines && typeof lines === 'object')
      .map(([id, lines]) => [Number(id), Object.fromEntries(Object.entries(lines).slice(0, 100).map(([k, t]) => [str(k, 10), str(t, 2000)]))])),
    clips,
    cues,
    subtitle: {
      enabled: s.enabled !== false,
      preset: pick(s.preset, PRESETS),
      font: str(s.font, 60).replace(/[^\p{L}\p{N} _-]/gu, '') || 'Arial',
      size: num(s.size, 2, 14, 5.5),
      color: color(s.color, '#ffffff'),
      highlight: color(s.highlight, '#ffd84d'),
      x: num(s.x, 0.05, 0.95, 0.5),
      y: num(s.y, 0.08, 0.98, 0.92),
    },
    picture: {
      aspect: pick(p.aspect, ['auto', '16:9', '9:16', '1:1', '4:3', '3:4']),
      fit: pick(p.fit, ['contain', 'blur', 'cover']),
      mirror: !!p.mirror,
      watermark: str(p.watermark, 200),
      watermark_pos: pick(p.watermark_pos, ['br', 'bl', 'tr', 'tl']),
    },
    cut: { speed: num(d.cut?.speed, 0.5, 2, 1), join: joinOf(d.cut?.join) || (oldFade ? { type: 'black', sec: num(oldFade, 0.1, 1.5, 0.3) } : { ...DEFAULT_JOIN }) },
    voice: {
      default: str(v.default, 200),
      speed: num(v.speed, 0.5, 2, 1),
      by_speaker: Object.fromEntries(Object.entries(v.by_speaker || {}).slice(0, 200).map(([k, x]) => [str(k, 100), str(x, 200)])),
    },
    audio: {
      original: num(a.original, 0, 2, 1),
      dub: num(a.dub, 0, 2, 1),
      duck: a.duck !== false,
      normalize: !!a.normalize,
    },
    post: { caption: str(d.post?.caption, 5000), hashtags: str(d.post?.hashtags, 1000) },
  };
}

function conflict() {
  return Object.assign(new Error('Bản dựng vừa được sửa ở nơi khác. Hãy tải lại trang để lấy bản mới nhất'), { code: 'CONFLICT' });
}

/** Các dòng lời của phân cảnh: d0, d1, … là thoại, n là lời dẫn */
function linesOf(sb) {
  const lines = parseDialogueToEntries(sb.dialogue).map((e, i) => ({ line: `d${i}`, speaker: e.speaker || '', text: str(e.text, 2000) }));
  const narration = str(sb.narration, 2000).trim();
  if (narration) lines.push({ line: 'n', speaker: '', text: narration });
  return lines;
}

const sourceOf = (sb) => Object.fromEntries(linesOf(sb).map((l) => [l.line, l.text]));

function sameSource(old, sb) {
  const now = sourceOf(sb);
  const keys = Object.keys(now);
  return keys.length === Object.keys(old).length && keys.every((k) => old[k] === now[k]);
}

const newId = (prefix) => prefix + crypto.randomUUID().slice(0, 8);

function createVideoEditService({ db, log, storageRoot }) {
  function episodeOf(episodeId) {
    const ep = db.prepare('SELECT id, drama_id, episode_number, title, video_url FROM episodes WHERE id = ? AND deleted_at IS NULL').get(episodeId);
    if (!ep) throw Object.assign(new Error('Tập phim không tồn tại'), { code: 'NOT_FOUND' });
    return ep;
  }

  function scenesOf(episodeId) {
    return db.prepare('SELECT * FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number ASC').all(episodeId)
      .map((sb) => ({ sb, url: videoOf(sb.id) }));
  }

  /** Đường dẫn trong thư mục lưu trữ, hoặc URL từ xa khi video chưa tải về; chưa có video thì '' */
  function videoOf(storyboardId) {
    const url = getVideoUrlForStoryboard(db, storyboardId, '/static') || '';
    if (/^https?:\/\//i.test(url)) return url;
    const rel = url.replace(/^\/?static\//, '').replace(/^\//, '');
    return VIDEO_FILE.test(rel) && fs.existsSync(path.join(storageRoot, rel)) ? rel : '';
  }

  function remoteCopyPath(dramaId, url) {
    const name = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
    return `${getProjectStorageSubdir(db, dramaId)}/videos/studio_${name}.mp4`;
  }

  /** Tên tệp mà cảnh sẽ dùng, không tải về */
  const srcOf = (dramaId, url) => (/^https?:/i.test(url) ? remoteCopyPath(dramaId, url) : url);

  async function ensureLocal(dramaId, url) {
    const rel = srcOf(dramaId, url);
    const full = resolveInside(storageRoot, rel);
    if (rel !== url && !fs.existsSync(full)) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, Buffer.from(await res.arrayBuffer()));
    }
    return { rel, full };
  }

  async function clipFrom(ep, { sb, url }) {
    try {
      const { rel, full } = await ensureLocal(ep.drama_id, url);
      const info = await probeMedia(full);
      if (!info.duration) throw new Error('không đọc được thời lượng');
      return {
        id: newId('c'), storyboard_id: sb.id, number: sb.storyboard_number, title: sb.title || '', src: rel,
        duration: info.duration, in: 0, out: info.duration, volume: 1, muted: false,
        has_audio: info.audio && await isAudible(full),
      };
    } catch (e) {
      log.warn('video edit: scene video unreadable', { storyboard_id: sb.id, error: e.message });
      return null;
    }
  }

  async function audioOf(rel) {
    if (!rel) return {};
    try {
      return { audio_path: rel, audio_sec: (await probeMedia(resolveInside(storageRoot, rel))).duration };
    } catch (_) {
      return {};
    }
  }

  /** Các dòng lời kèm giọng đã tạo sẵn ở phân cảnh */
  async function voicedLines(sb) {
    const lines = linesOf(sb);
    const dialogue = lines.filter((l) => l.line !== 'n');
    for (const l of lines) {
      if (l.line === 'n') Object.assign(l, await audioOf(sb.narration_audio_local_path));
      else if (dialogue.length === 1) Object.assign(l, await audioOf(sb.audio_local_path));
    }
    return lines;
  }

  /** Mốc của các dòng lời theo tiếng nói thật trong video; null khi video không có tiếng để dựa vào */
  async function timesInVideo(src, lines) {
    try {
      const step = 0.02;
      return placeLines(lines, speechSpans(await loudness(resolveInside(storageRoot, src), step), step));
    } catch (e) {
      log.warn('video edit: speech timing failed', { src, error: e.message });
      return null;
    }
  }

  /** Câu của một cảnh: theo tiếng trong video; cảnh câm thì thoại rồi lời dẫn, chia theo độ dài chữ */
  async function cuesFrom(sb, clip) {
    const lines = await voicedLines(sb);
    const times = clip.has_audio ? await timesInVideo(clip.src, lines) : null;
    if (times) return lines.map((l, i) => ({ id: newId('q'), clip_id: clip.id, dub: false, ...l, ...times[i] }));
    const total = lines.reduce((n, l) => n + l.text.length, 0);
    let at = 0;
    return lines.map((l) => {
      const len = (clip.duration * l.text.length) / total;
      const cue = { id: newId('q'), clip_id: clip.id, at, len, dub: !clip.has_audio, ...l };
      at += len;
      return cue;
    });
  }

  /** Đặt lại mốc các câu lấy từ phân cảnh theo tiếng trong video. Câu tự thêm và câu lồng giọng thì để nguyên. */
  async function retimeCues(doc, srcs) {
    const order = (q) => (q.line === 'n' ? Infinity : Number(q.line.slice(1)));
    await mapLimit(srcs, 4, async (src) => {
      const clips = doc.clips.filter((c) => c.src === src && c.has_audio);
      const ids = new Set(clips.map((c) => c.id));
      const cues = doc.cues.filter((q) => ids.has(q.clip_id) && q.line && !q.dub && q.text.trim())
        .sort((a, b) => (order(a) === order(b) ? a.at - b.at : order(a) - order(b)));
      const times = cues.length ? await timesInVideo(src, cues) : null;
      if (!times) return;
      cues.forEach((q, i) => {
        const { at, len } = times[i];
        const home = clips.find((c) => at >= c.in && at < c.out) || clips.find((c) => at < c.out && at + len > c.in);
        Object.assign(q, { at, len }, home && { clip_id: home.id });
      });
    });
  }

  /** Câu bị kéo sang cảnh khác thì đưa về cảnh có lời giống nó nhất; lời đã sửa ít nhiều vẫn nhận ra */
  function returnCues(doc) {
    const wordsOf = (t) => new Set(String(t || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
    const clipOf = new Map(doc.clips.map((c) => [c.id, c]));
    for (const q of doc.cues.filter((x) => x.line && !x.dub)) {
      const words = wordsOf(q.text);
      const likeness = (sbId) => {
        const source = wordsOf(doc.source[sbId]?.[q.line]);
        return words.size ? [...words].filter((w) => source.has(w)).length / words.size : 0;
      };
      let best = likeness(clipOf.get(q.clip_id)?.storyboard_id);
      for (const c of doc.clips) {
        const score = likeness(c.storyboard_id);
        if (score > best && score >= 0.6) { best = score; q.clip_id = c.id; }
      }
    }
  }

  async function retime(episodeId, revision) {
    const ep = episodeOf(episodeId);
    const row = rowOf(ep.id);
    if (!row || row.revision !== Number(revision)) throw conflict();
    const doc = readDocument(ep, row);
    returnCues(doc);
    await retimeCues(doc, [...new Set(doc.clips.map((c) => c.src))]);
    return save(ep.id, revision, doc);
  }

  /** Đưa lời vừa sửa ở phân cảnh vào bản dựng; câu người dùng đã sửa hoặc đã xoá thì để nguyên */
  async function mergeLines(doc, sb, old) {
    const ids = new Set(doc.clips.filter((c) => c.storyboard_id === sb.id).map((c) => c.id));
    const untouched = (q, line) => ids.has(q.clip_id) && q.line === line && q.text === old[line];
    const lines = await voicedLines(sb);
    const now = new Set(lines.map((l) => l.line));
    doc.cues = doc.cues.filter((q) => now.has(q.line) || !(q.line in old) || !untouched(q, q.line));
    for (const l of lines) {
      if (old[l.line] === l.text) continue;
      if (l.line in old) {
        for (const q of doc.cues.filter((x) => untouched(x, l.line))) {
          Object.assign(q, { audio_path: '', audio_sec: 0, audio_voice: null, audio_speed: null }, l);
        }
        continue;
      }
      // Dòng mới: các câu đang có trong đoạn cuối của cảnh co lại để nhường chỗ
      const clip = doc.clips.filter((c) => ids.has(c.id)).at(-1);
      const here = doc.cues.filter((q) => q.clip_id === clip.id && q.at < clip.out && q.at + q.len > clip.in);
      const used = here.reduce((n, q) => n + q.text.length, 0);
      const span = clip.out - clip.in;
      const len = (span * l.text.length) / (used + l.text.length);
      const ratio = (span - len) / span;
      for (const q of here) Object.assign(q, { at: clip.in + Math.max(0, q.at - clip.in) * ratio, len: Math.min(q.len, clip.out - Math.max(q.at, clip.in)) * ratio });
      doc.cues.push({ id: newId('q'), clip_id: clip.id, at: clip.out - len, len, dub: !clip.has_audio, ...l });
    }
  }

  async function buildFrom(ep, scenes) {
    const clips = await mapLimit(scenes, 4, (s) => clipFrom(ep, s));
    const cues = [];
    for (const [i, clip] of clips.entries()) if (clip) cues.push(...await cuesFrom(scenes[i].sb, clip));
    return { clips, cues };
  }

  const rowOf = (episodeId) => db.prepare('SELECT * FROM video_edits WHERE episode_id = ?').get(episodeId);

  /** Bản dựng lưu trước khi có `source`: coi lời hiện tại là lời đã nạp */
  function readDocument(ep, row) {
    const doc = JSON.parse(row.document);
    doc.source ||= {};
    const known = new Set(doc.known);
    const missing = scenesOf(ep.id).filter(({ sb }) => known.has(sb.id) && !doc.source[sb.id]);
    if (!missing.length) return doc;
    for (const { sb } of missing) {
      doc.source[sb.id] = sourceOf(sb);
      const ids = new Set(doc.clips.filter((c) => c.storyboard_id === sb.id).map((c) => c.id));
      for (const l of linesOf(sb)) for (const q of doc.cues) if (ids.has(q.clip_id) && !q.line && q.text === l.text) q.line = l.line;
    }
    db.prepare('UPDATE video_edits SET document = ? WHERE id = ? AND revision = ?').run(JSON.stringify(doc), row.id, row.revision);
    return doc;
  }

  function describe(ep, row) {
    const document = readDocument(ep, row);
    const scenes = scenesOf(ep.id);
    const srcs = new Map(document.clips.map((c) => [c.storyboard_id, c.src]));
    const known = new Set(document.known);
    const { source } = document;
    return {
      revision: row.revision,
      document,
      episode: { id: ep.id, drama_id: ep.drama_id, number: ep.episode_number, title: ep.title, video_url: ep.video_url },
      missing: scenes.filter((s) => !s.url).map((s) => s.sb.storyboard_number),
      // Cảnh có video mới tạo, tạo lại hoặc có lời vừa sửa mà bản dựng chưa dùng
      changed: scenes.filter(({ sb, url }) => (known.has(sb.id)
        ? srcs.has(sb.id) && ((url && srcs.get(sb.id) !== srcOf(ep.drama_id, url)) || !sameSource(source[sb.id] || {}, sb))
        : url)).map((s) => s.sb.storyboard_number),
    };
  }

  const creating = new Map();

  async function get(episodeId) {
    const ep = episodeOf(episodeId);
    if (!rowOf(ep.id)) {
      if (!creating.has(ep.id)) {
        creating.set(ep.id, create(ep).finally(() => creating.delete(ep.id)));
      }
      await creating.get(ep.id);
    }
    return describe(ep, rowOf(ep.id));
  }

  async function create(ep) {
    const ready = scenesOf(ep.id).filter((s) => s.url);
    if (!ready.length) throw new Error('Tập này chưa có video phân cảnh nào để dựng');
    const document = await freshDocument(ep, ready);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO video_edits (episode_id, revision, document, created_at, updated_at) VALUES (?, 1, ?, ?, ?)')
      .run(ep.id, JSON.stringify(document), now, now);
  }

  async function freshDocument(ep, ready) {
    const { clips, cues } = await buildFrom(ep, ready);
    const usable = clips.filter(Boolean);
    const used = new Set(usable.map((c) => c.storyboard_id));
    if (!usable.length) throw new Error('Không đọc được video phân cảnh nào của tập này');
    return normalizeDocument({
      clips: usable, cues, known: [...used],
      source: Object.fromEntries(ready.filter(({ sb }) => used.has(sb.id)).map(({ sb }) => [sb.id, sourceOf(sb)])),
    });
  }

  function save(episodeId, revision, document) {
    const ep = episodeOf(episodeId);
    const clean = normalizeDocument(document);
    const r = db.prepare('UPDATE video_edits SET document = ?, revision = revision + 1, updated_at = ? WHERE episode_id = ? AND revision = ?')
      .run(JSON.stringify(clean), new Date().toISOString(), ep.id, Number(revision));
    if (!r.changes) throw conflict();
    return describe(ep, rowOf(ep.id));
  }

  /** Thêm cảnh mới và thay video đã tạo lại, giữ mọi chỉnh sửa. reset = dựng lại từ đầu. */
  async function sync(episodeId, revision, { reset = false } = {}) {
    const ep = episodeOf(episodeId);
    const row = rowOf(ep.id);
    if (!row || row.revision !== Number(revision)) throw conflict();
    const doc = readDocument(ep, row);
    const scenes = scenesOf(ep.id);
    const ready = scenes.filter((s) => s.url);
    if (reset) {
      if (!ready.length) throw new Error('Tập này chưa có video phân cảnh nào để dựng');
      const fresh = await freshDocument(ep, ready);
      return save(ep.id, revision, { ...doc, known: fresh.known, source: fresh.source, clips: fresh.clips, cues: fresh.cues });
    }

    const known = new Set(doc.known);
    const replaced = [];
    for (const s of ready.filter(({ sb }) => known.has(sb.id))) {
      const mine = doc.clips.filter((c) => c.storyboard_id === s.sb.id);
      if (!mine.length || mine[0].src === srcOf(ep.drama_id, s.url)) continue;
      const next = await clipFrom(ep, s);
      if (!next) continue;
      const ownCues = (c) => doc.cues.filter((q) => q.clip_id === c.id);
      for (const c of mine) {
        // Cảnh còn nguyên thì câu giãn theo thời lượng mới
        if (mine.length === 1 && c.in < 0.05 && c.out >= c.duration - 0.05) {
          const ratio = next.duration / c.duration;
          for (const q of ownCues(c)) Object.assign(q, { at: q.at * ratio, len: q.len * ratio });
        }
        // Từ câm sang có tiếng (hoặc ngược lại) thì việc lồng giọng cũng đổi theo
        if (c.has_audio !== next.has_audio) for (const q of ownCues(c)) q.dub = !next.has_audio;
        const untrimmedEnd = c.out >= c.duration - 0.05;
        const out = untrimmedEnd ? next.duration : Math.min(c.out, next.duration);
        const fits = c.in < out - 0.1;
        Object.assign(c, { src: next.src, duration: next.duration, has_audio: next.has_audio, in: fits ? c.in : 0, out: fits ? out : next.duration });
      }
      if (next.has_audio) replaced.push(next.src);
    }

    for (const { sb } of scenes.filter(({ sb: x }) => known.has(x.id))) {
      const old = doc.source[sb.id];
      if (sameSource(old, sb)) continue;
      if (doc.clips.some((c) => c.storyboard_id === sb.id)) await mergeLines(doc, sb, old);
      doc.source[sb.id] = sourceOf(sb);
    }
    // Video mới nói ở mốc khác video cũ
    await retimeCues(doc, replaced);

    const added = ready.filter(({ sb }) => !known.has(sb.id));
    const { clips, cues } = await buildFrom(ep, added);
    const order = new Map(scenes.map(({ sb }, i) => [sb.id, i]));
    for (const clip of clips.filter(Boolean)) {
      // Chèn ngay sau cảnh liền trước theo kịch bản còn nằm trong bản dựng
      const before = doc.clips.reduce((best, c, i) => {
        const o = order.get(c.storyboard_id) ?? -1;
        return o < order.get(clip.storyboard_id) && o >= best.order ? { order: o, index: i } : best;
      }, { order: 0, index: -1 });
      doc.clips.splice(before.index + 1, 0, clip);
      doc.known.push(clip.storyboard_id);
      doc.source[clip.storyboard_id] = sourceOf(added.find(({ sb }) => sb.id === clip.storyboard_id).sb);
    }
    return save(ep.id, revision, { ...doc, cues: [...doc.cues, ...cues] });
  }

  async function waveforms(episodeId) {
    const { document } = await get(episodeId);
    const srcs = [...new Set(document.clips.map((c) => c.src))];
    const peaks = await mapLimit(srcs, 4, async (src) => {
      try {
        return await waveform(resolveInside(storageRoot, src));
      } catch (e) {
        log.warn('video edit: waveform failed', { src, error: e.message });
        return [];
      }
    });
    return Object.fromEntries(srcs.map((s, i) => [s, peaks[i]]));
  }

  /** Tạo giọng cho nhiều câu. Tệp đặt tên theo nội dung nên câu đã có giọng không gọi dịch vụ lần nữa. */
  async function runVoices(episodeId, taskId, items, speed, { synthesize = require('./ttsService').synthesize } = {}) {
    const ep = episodeOf(episodeId);
    const cancelled = () => taskService.getTask(db, taskId)?.status === 'failed';
    const config = require('./aiConfigService').listConfigs(db, 'tts').filter((c) => c.is_active);
    const active = config.find((c) => c.is_default) || config[0];
    const dir = `${getProjectStorageSubdir(db, ep.drama_id)}/audio/studio`;
    const voices = [];
    const failed = [];
    try {
      for (const [i, item] of items.entries()) {
        if (cancelled()) return;
        taskService.updateTaskStatus(db, taskId, 'processing', Math.round((i / items.length) * 100), `Đang tạo giọng ${i + 1}/${items.length}`);
        const text = str(item.text, 2000).trim();
        const voice = str(item.voice, 200);
        const key = JSON.stringify([active?.id, active?.default_model, active?.settings, voice, speed, text]);
        const base = `${dir}/${crypto.createHash('sha1').update(key).digest('hex').slice(0, 20)}`;
        try {
          let rel = ['.mp3', '.wav'].map((x) => base + x).find((p) => fs.existsSync(resolveInside(storageRoot, p)));
          if (!rel) {
            const made = await synthesize(db, log, { text, voice_id: voice || undefined, speed, storage_base: storageRoot });
            rel = base + (path.extname(made.local_path) || '.mp3');
            const to = resolveInside(storageRoot, rel);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.renameSync(resolveInside(storageRoot, made.local_path), to);
          }
          voices.push({ id: item.id, text: item.text, voice, speed, audio_path: rel, audio_sec: (await probeMedia(resolveInside(storageRoot, rel))).duration });
        } catch (e) {
          log.error('video edit: voice failed', { episode_id: ep.id, error: e.message });
          failed.push({ id: item.id, error: e.message });
        }
      }
      if (cancelled()) return;
      if (!voices.length) throw new Error(failed[0]?.error || 'Không có câu nào để tạo giọng');
      taskService.updateTaskResult(db, taskId, { voices, failed });
    } catch (e) {
      taskService.updateTaskError(db, taskId, e.message);
    }
  }

  return { get, save, sync, retime, waveforms, runVoices };
}

module.exports = { createVideoEditService, normalizeDocument };
