const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getGlobalSetting, setGlobalSetting } = require('./settingsService');
const { layout } = require('./videoEditTimeline');
const { ffmpeg, probeMedia, resolveInside, mapLimit } = require('./videoEditMedia');
const { renderFilm } = require('./videoEditExport');

const coded = (code, message) => Object.assign(new Error(message), { code });
const SETTINGS_KEY = 'product_export';
// voice rỗng: giữ tiếng nói có sẵn trong video; có tên giọng thì đọc lại bằng VieNeu và tắt tiếng video
const DEFAULTS = { voice: '', captions: false, music: null, music_volume: 0.25 };
const BUSY = ['queued', 'running'];
const AUDIO_EXT = ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.flac'];
// Giọng VieNeu chừa khoảng lặng ở hai đầu câu; cắt đi thì lời vừa với cảnh ngắn
const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB';
const TRIM_BOTH = `${TRIM},areverse,${TRIM},areverse`;

/** Bản dựng cho bộ xuất của studio: một video liền, lời và chữ đặt theo mốc giây của từng cảnh */
function buildDocument({ video, duration, shots, voices, settings }) {
  const cues = [];
  let at = 0;
  shots.forEach((x, i) => {
    const audio = voices[i];
    cues.push({ id: `q${i}`, clip_id: 'c', at, len: x.duration, text: x.text || '', dub: !!audio, audio_path: audio?.path || '', audio_sec: audio?.sec || 0 });
    at += x.duration;
  });
  return {
    clips: [{ id: 'c', number: 1, src: video, duration, in: 0, out: duration, volume: 1, muted: false }],
    cues,
    cut: { speed: 1 },
    picture: { aspect: '9:16', fit: 'cover' },
    // Chữ nằm trên vùng nút và mô tả của TikTok
    subtitle: { enabled: settings.captions, preset: 'tiktok', size: 7.5, y: 0.72 },
    audio: { original: settings.voice ? 0 : 1, dub: 1, duck: true, normalize: true, music: settings.music ? { path: settings.music.path, volume: settings.music_volume } : null },
  };
}

/** Cảnh có lời dài đến mức đọc nhanh hết cỡ vẫn đè sang cảnh sau */
function warningOf(doc) {
  const { cues } = layout(doc);
  const long = cues.filter((c) => c.cue.dub && c.cue.audio_sec / c.tempo > c.slot + 0.05).map((c) => Number(c.cue.id.slice(1)) + 1);
  const lost = doc.cues.filter((q) => q.dub && !cues.some((c) => c.cue === q)).map((q) => Number(q.id.slice(1)) + 1);
  return [
    long.length ? `Lời ở cảnh ${long.join(', ')} dài hơn cảnh nên bị đè hoặc cắt, hãy rút ngắn lời.` : '',
    lost.length ? `Video ngắn hơn kịch bản nên mất lời ở cảnh ${lost.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

/** Hàng chờ xuất: lần lượt từng video, chạy trên máy nên không tốn phí */
function createProductExportService({ db, log, storageRoot, media, speak, checkVoice = () => {}, render = renderFilm }) {
  const now = () => new Date().toISOString();
  const fileOf = (rel) => resolveInside(storageRoot, rel);
  const progress = new Map();
  let working = null;

  const settings = () => ({ ...DEFAULTS, ...getGlobalSetting(db, SETTINGS_KEY, {}) });
  const rowOf = (id) => db.prepare('SELECT * FROM product_exports WHERE script_id = ?').get(id);
  function set(id, fields) {
    const values = { ...fields, updated_at: now() };
    const keys = Object.keys(values);
    db.prepare(`UPDATE product_exports SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE script_id = ?`).run(...keys.map((k) => values[k]), id);
  }

  function saveSettings(body) {
    const next = settings();
    if (body.voice !== undefined) {
      next.voice = String(body.voice || '').trim().slice(0, 100);
    }
    if (body.captions !== undefined) next.captions = body.captions === true;
    if (body.music_volume !== undefined) {
      const n = Number(body.music_volume);
      if (!(n >= 0 && n <= 1)) throw new Error('Âm lượng nhạc phải từ 0 đến 1');
      next.music_volume = n;
    }
    setGlobalSetting(db, SETTINGS_KEY, next);
    return next;
  }

  async function setMusic(buffer, name) {
    if (!buffer?.length) throw new Error('Chưa chọn tệp nhạc');
    const ext = path.extname(name || '').toLowerCase();
    if (!AUDIO_EXT.includes(ext)) throw new Error(`Tệp nhạc phải là ${AUDIO_EXT.map((x) => x.slice(1)).join(', ')}`);
    const rel = `products/nhac/${crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 20)}${ext}`;
    const file = fileOf(rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buffer);
    const info = await probeMedia(file).catch(() => null);
    if (!info?.audio) {
      fs.rmSync(file, { force: true });
      throw new Error('Tệp tải lên không phải nhạc đọc được');
    }
    setGlobalSetting(db, SETTINGS_KEY, { ...settings(), music: { name: path.basename(name).slice(0, 200), path: rel } });
    return settings();
  }
  function removeMusic() {
    setGlobalSetting(db, SETTINGS_KEY, { ...settings(), music: null });
    return settings();
  }

  /** Mọi thứ làm nên bản xuất; đổi một thứ thì bản đã xuất thành bản cũ */
  function keyOf(item, s = settings()) {
    return JSON.stringify([item.video?.path, item.shots.map((x) => [x.duration, s.voice ? x.voice : '', s.captions ? x.text : '']), s.voice, s.captions, s.music && [s.music.path, s.music_volume]]);
  }
  // Video đang tạo lại thì chờ xong, để không xuất nhầm bản sắp bị thay
  const ready = (item) => !!item.video?.path && !BUSY.includes(item.video.status);
  const pending = (item, row) => ready(item) && !BUSY.includes(row?.status) && !(row?.path && row.path_key === keyOf(item));

  function voiceError() {
    if (!settings().voice) return '';
    try { checkVoice(); return ''; } catch (e) { return e.message; }
  }

  function start({ script_ids }) {
    const ids = [...new Set((Array.isArray(script_ids) ? script_ids : []).map(Number).filter(Number.isInteger))];
    if (!ids.length) throw new Error('Chưa chọn kịch bản nào');
    const missing = voiceError();
    if (missing) throw coded('CONFLICT', missing);
    const items = ids.map((id) => media.forScript(id)).filter((x) => ready(x) && !BUSY.includes(rowOf(x.script.id)?.status));
    if (!items.length) throw coded('CONFLICT', 'Không có video nào sẵn sàng để xuất. Hãy tạo video trước hoặc chờ việc đang chạy');
    db.transaction(() => items.forEach((x) => db.prepare(`INSERT INTO product_exports (script_id, status, created_at, updated_at) VALUES (?, 'queued', ?, ?)
      ON CONFLICT (script_id) DO UPDATE SET status = 'queued', error_msg = NULL, updated_at = excluded.updated_at`).run(x.script.id, now(), now())))();
    pump();
    return { queued: items.length };
  }

  /** Bỏ các việc chưa chạy; bản đã xuất trước đó vẫn còn */
  function stop({ script_ids } = {}) {
    const rows = db.prepare("SELECT * FROM product_exports WHERE status = 'queued'").all().filter((r) => !script_ids || script_ids.map(Number).includes(r.script_id));
    for (const r of rows) {
      if (r.path) set(r.script_id, { status: 'done' });
      else db.prepare('DELETE FROM product_exports WHERE script_id = ?').run(r.script_id);
    }
    return { stopped: rows.length };
  }

  function pump() {
    if (working || !db.open) return;
    const r = db.prepare("SELECT * FROM product_exports WHERE status = 'queued' ORDER BY updated_at, script_id LIMIT 1").get();
    if (!r) return;
    set(r.script_id, { status: 'running' });
    working = work(r).catch((e) => {
      log.error('Không xuất được video', { script: r.script_id, error: e.message });
      if (db.open) set(r.script_id, { status: 'error', error_msg: e.message });
    }).finally(() => { progress.delete(r.script_id); working = null; pump(); });
  }

  /** Đọc một câu và cắt khoảng lặng; câu đã đọc bằng giọng đó thì dùng lại */
  async function voiceFile(text, voice) {
    const rel = `products/giong/${crypto.createHash('sha1').update(`${voice}\n${text}`).digest('hex').slice(0, 20)}.wav`;
    const file = fileOf(rel);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const id = crypto.randomUUID();
      const raw = `${file}.${id}.mp3`;
      const tmp = `${file}.${id}.wav`;
      try {
        fs.writeFileSync(raw, await speak({ text, voice }));
        await ffmpeg(['-v', 'error', '-i', raw, '-af', TRIM_BOTH, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', tmp]);
        fs.renameSync(tmp, file);
      } finally {
        fs.rmSync(raw, { force: true });
        fs.rmSync(tmp, { force: true });
      }
    }
    const sec = (await probeMedia(file)).duration;
    if (!(sec > 0.05)) {
      fs.rmSync(file, { force: true });
      throw new Error(`Giọng đọc không ra tiếng ở câu "${text.slice(0, 60)}"`);
    }
    return { path: rel, sec };
  }

  async function work(r) {
    await null; // trả lời giao diện trước khi bắt đầu
    const id = r.script_id;
    const step = (percent, message) => progress.set(id, { percent, message });
    const item = media.forScript(id);
    if (!ready(item)) throw new Error('Kịch bản chưa có video để xuất');
    const s = settings();
    const key = keyOf(item, s);
    if (s.music && !fs.existsSync(fileOf(s.music.path))) throw new Error('Không còn tệp nhạc nền, hãy chọn lại nhạc');
    const lines = item.shots.map((x) => (s.voice ? String(x.voice || '').trim() : ''));
    let read = 0;
    step(1, s.voice ? 'Đang đọc lời' : 'Đang chuẩn bị');
    const voices = await mapLimit(lines, 2, async (text) => {
      const v = text ? await voiceFile(text, s.voice) : null;
      if (s.voice) step(Math.round((++read / lines.length) * 30), 'Đang đọc lời');
      return v;
    });
    const duration = (await probeMedia(fileOf(item.video.path))).duration;
    if (!duration) throw new Error('Không đọc được video gốc');
    const doc = buildDocument({ video: item.video.path, duration, shots: item.shots, voices, settings: s });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xuat-'));
    const rel = `products/xuat/${id}_${Date.now()}.mp4`;
    const out = fileOf(rel);
    try {
      const tmp = path.join(dir, 'film.mp4');
      await render({ doc, fileOf, dir, out: tmp, signal: new AbortController().signal, onProgress: (p, message) => step(30 + Math.round(p * 0.69), message) });
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(tmp, out);
    } catch (e) {
      fs.rmSync(out, { force: true });
      throw e;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    if (!db.open) return;
    const old = rowOf(id)?.path;
    set(id, { status: 'done', path: rel, path_key: key, warning: [item.video.stale ? 'Video gốc là bản cũ so với kịch bản, lời và hình có thể chưa khớp.' : '', warningOf(doc)].filter(Boolean).join(' '), error_msg: null });
    if (old) fs.rmSync(fileOf(old), { force: true });
  }

  /** App đóng giữa chừng thì xuất lại từ đầu, vì không tốn phí */
  function resume() {
    db.prepare("UPDATE product_exports SET status = 'queued' WHERE status = 'running'").run();
    pump();
  }

  /** Gắn tình trạng xuất vào dữ liệu trang Làm video */
  function attach(board) {
    const rows = new Map(db.prepare('SELECT * FROM product_exports').all().map((r) => [r.script_id, r]));
    const count = (list) => [...rows.values()].filter((r) => list.includes(r.status)).length;
    const scripts = board.scripts.map((x) => {
      const r = rows.get(x.script.id);
      return { ...x, export: r ? {
        status: r.status, percent: 0, message: '', ...progress.get(x.script.id), path: r.path, error_msg: r.error_msg, warning: r.warning,
        stale: !!r.path && !BUSY.includes(r.status) && r.path_key !== keyOf(x),
      } : null };
    });
    return { ...board, scripts, export: {
      ...settings(), voice_error: voiceError(), busy: count(BUSY), waiting: count(['queued']),
      todo: board.scripts.filter((x) => pending(x, rows.get(x.script.id))).length,
    } };
  }

  async function idle() { while (working) await working; }

  return { settings, saveSettings, setMusic, removeMusic, start, stop, resume, attach, idle };
}

module.exports = { createProductExportService, buildDocument, warningOf };
