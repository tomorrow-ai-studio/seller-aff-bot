/** Xuất phim từ bản dựng studio: chuẩn hoá từng cảnh → nối → trộn tiếng → phụ đề, watermark → MP4. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const taskService = require('./taskService');
const { getProjectStorageSubdir } = require('./storageLayout');
const { FPS, layout, sliceDocument, buildAss } = require('./videoEditTimeline');
const { resolveInside, ffmpeg, probeMedia, mapLimit } = require('./videoEditMedia');

// Tiếng luôn stereo: bộ mã hoá AAC của một số bản ffmpeg treo với tiếng mono
const PCM = ['-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le'];
const STEREO = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
const VOICES_PER_BATCH = 25;
const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:3': [1440, 1080], '3:4': [1080, 1440] };

const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const sec = (n) => n.toFixed(4);

async function outputSize(doc, fileOf) {
  if (SIZES[doc.picture.aspect]) return SIZES[doc.picture.aspect];
  const first = await probeMedia(fileOf(doc.clips[0].src));
  return [even(first.width || 1920), even(first.height || 1080)];
}

function frameFilter(fit, w, h) {
  if (fit === 'cover') return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  if (fit === 'blur') {
    return `split[bg][fg];[bg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20:2[bg];`
      + `[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
}

/** Không có tiếng để gối thì vuốt nhẹ hai đầu chỗ nối cho khỏi gắt */
const SOFT = 0.08;
/** Lấy hình cảnh trước từ sớm hơn chút để luôn có khung cuối mà giữ lại khi video đã hết */
const LEAD = 0.5;

const overlaps = (join) => join?.type === 'mix' || join?.type === 'sound';

/** Một cảnh của phim. `prev` là cảnh ngay trước: phần gối của chỗ nối nằm ở đầu cảnh này nên phim không ngắn đi */
async function renderClip({ row, prev, doc, size: [w, h], fileOf, out, signal }) {
  const { clip, dur, frames, join } = row;
  const { speed } = doc.cut;
  const file = fileOf(clip.src);
  const before = prev?.join;
  const inputs = ['-ss', sec(clip.in), '-t', sec(clip.out - clip.in), '-i', file];
  let count = 1;
  const addInput = (...args) => { inputs.push(...args); return count++; };
  const picture = (hold) => [
    `setpts=(PTS-STARTPTS)/${speed}`,
    `fps=${FPS}`,
    frameFilter(doc.picture.fit, w, h),
    doc.picture.mirror && 'hflip',
    'setsar=1',
    'format=yuv420p',
    `tpad=stop_mode=clone:stop_duration=${sec(hold)}`,
  ].filter(Boolean).join(',');
  const hears = async (c) => !c.muted && c.volume > 0 && (await probeMedia(fileOf(c.src))).audio;
  const sound = (c) => `asetpts=PTS-STARTPTS,atempo=${speed},volume=${c.volume},${STEREO}`;

  const fadeIn = before?.type === 'black' ? before.sec / 2 : 0;
  const fadeOut = join?.type === 'black' ? join.sec / 2 : 0;
  const graph = [`[0:v]${[
    picture(1),
    fadeIn > 0 && `fade=t=in:st=0:d=${sec(fadeIn)}`,
    fadeOut > 0 && `fade=t=out:st=${sec(dur - fadeOut)}:d=${sec(fadeOut)}`,
  ].filter(Boolean).join(',')}[main]`];
  if (before?.type === 'mix') {
    const lead = Math.min(LEAD, prev.clip.out);
    const n = addInput('-ss', sec(prev.clip.out - lead), '-t', sec(lead + before.tail * speed), '-i', fileOf(prev.clip.src));
    graph.push(
      `[${n}:v]${picture(before.sec + LEAD)},trim=start=${sec(lead / speed)}:duration=${sec(before.sec)},setpts=PTS-STARTPTS,`
        + `format=yuva420p,fade=t=out:st=0:d=${sec(before.sec)}:alpha=1[old]`,
      '[main][old]overlay=eof_action=pass,format=yuv420p[v]',
    );
  } else graph.push('[main]null[v]');

  const tail = overlaps(before) && before.tail >= SOFT && await hears(prev.clip) ? before.tail : 0;
  if (await hears(clip)) {
    const soft = Math.min(SOFT, dur / 2);
    graph.push(`[0:a]${[
      sound(clip), 'apad', `atrim=0:${sec(dur)}`,
      overlaps(before) && `afade=t=in:st=0:d=${sec(tail || soft)}:curve=qsin`,
      overlaps(join) && join.tail < SOFT && `afade=t=out:st=${sec(dur - soft)}:d=${sec(soft)}`,
    ].filter(Boolean).join(',')}[own]`);
  } else graph.push(`[${addInput('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo')}:a]atrim=0:${sec(dur)}[own]`);
  if (tail) {
    const n = addInput('-ss', sec(prev.clip.out), '-t', sec(tail * speed), '-i', fileOf(prev.clip.src));
    graph.push(
      `[${n}:a]${sound(prev.clip)},afade=t=out:st=0:d=${sec(tail)}:curve=qsin,apad,atrim=0:${sec(dur)}[late]`,
      '[own][late]amix=inputs=2:duration=first:normalize=0[a]',
    );
  } else graph.push('[own]anull[a]');

  await ffmpeg([
    '-v', 'error', ...inputs,
    '-filter_complex', graph.join(';'),
    '-map', '[v]', '-map', '[a]', '-frames:v', String(frames),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', ...PCM, out,
  ], { signal });
}

/** Rãnh giọng đọc dài bằng cả phim, mỗi giọng đặt đúng mốc của câu */
async function renderVoices({ doc, fileOf, dir, signal }) {
  const { cues, total } = layout(doc);
  const voiced = cues.filter((c) => c.cue.dub && c.cue.audio_path);
  if (!voiced.length) return null;
  const batches = [];
  for (let i = 0; i < voiced.length; i += VOICES_PER_BATCH) {
    const part = voiced.slice(i, i + VOICES_PER_BATCH);
    const out = path.join(dir, `voice_${i}.wav`);
    // Sau atempo, adelay ghi sai mốc của đoạn im lặng chèn thêm nên phải đánh lại mốc, nếu không atrim cắt mất nó
    const chains = part.map((c, k) => `[${k}:a]atempo=${c.tempo.toFixed(4)},${STEREO},adelay=${Math.round(c.start * 1000)}:all=1,asetpts=N/SR/TB[v${k}]`);
    const mix = `${part.map((_, k) => `[v${k}]`).join('')}amix=inputs=${part.length}:duration=longest:normalize=0,apad,atrim=0:${sec(total)}[out]`;
    await ffmpeg(['-v', 'error', ...part.flatMap((c) => ['-i', fileOf(c.cue.audio_path)]), '-filter_complex', `${chains.join(';')};${mix}`, '-map', '[out]', ...PCM, out], { signal });
    batches.push(out);
  }
  if (batches.length === 1) return batches[0];
  const all = path.join(dir, 'voices.wav');
  await ffmpeg(['-v', 'error', ...batches.flatMap((b) => ['-i', b]), '-filter_complex', `amix=inputs=${batches.length}:duration=longest:normalize=0[out]`, '-map', '[out]', ...PCM, all], { signal });
  return all;
}

/** Nhạc nền lặp cho đủ phim, tắt dần ở cuối, tự nhỏ xuống khi có lời. Lời là đầu vào 1, nhạc là đầu vào cuối */
function musicGraph(audio, hasVoices, total) {
  const finish = `${audio.normalize ? 'loudnorm=I=-14:TP=-1.5:LRA=11,' : ''}alimiter=limit=0.95:level=0,${STEREO}[a]`;
  const fade = Math.min(1.5, total / 4);
  const music = `[${hasVoices ? 2 : 1}:a]${STEREO},volume=${audio.music.volume},atrim=0:${sec(total)},afade=t=out:st=${sec(total - fade)}:d=${sec(fade)}`;
  const duck = 'sidechaincompress=threshold=0.02:ratio=10:attack=20:release=350';
  // Không lồng giọng thì lời nằm trong tiếng của video, nhạc nhỏ theo tiếng đó
  if (!hasVoices) return `[0:a]volume=${audio.original},asplit=2[own][key];${music}[tune];[tune][key]${duck}[bed];[own][bed]amix=inputs=2:duration=first:normalize=0,${finish}`;
  return `[0:a]volume=${audio.original}[raw];${music}[tune];[1:a]${STEREO},asplit=3[k1][k2][line];[line]volume=${audio.dub}[dub];`
    + `[raw]${audio.duck ? '[k1]' + duck : 'anull'}[own];${audio.duck ? '' : '[k1]anullsink;'}[tune][k2]${duck}[bed];`
    + `[own][bed][dub]amix=inputs=3:duration=first:normalize=0,${finish}`;
}

function audioGraph(audio, hasVoices, total) {
  if (audio.music) return musicGraph(audio, hasVoices, total);
  const finish = `${audio.normalize ? 'loudnorm=I=-14:TP=-1.5:LRA=11,' : ''}alimiter=limit=0.95:level=0,${STEREO}[a]`;
  if (!hasVoices) return `[0:a]volume=${audio.original},${finish}`;
  const voice = `[1:a]${STEREO}`;
  const own = `[0:a]volume=${audio.original}`;
  const mix = `[own][dub]amix=inputs=2:duration=first:normalize=0,${finish}`;
  if (!audio.duck) return `${own}[own];${voice},volume=${audio.dub}[dub];${mix}`;
  return `${own}[raw];${voice},asplit[key][line];[line]volume=${audio.dub}[dub];`
    + `[raw][key]sidechaincompress=threshold=0.02:ratio=10:attack=20:release=350[own];${mix}`;
}

async function renderFilm({ doc, fileOf, dir, out, signal, onProgress }) {
  const { clips, total } = layout(doc);
  const size = await outputSize(doc, fileOf).catch(() => { throw new Error(`Không đọc được video cảnh ${doc.clips[0].number}`); });
  let done = 0;
  const parts = await mapLimit(clips, 2, async (row, index) => {
    const part = path.join(dir, `clip_${index}.mov`);
    try {
      await renderClip({ row, prev: clips[index - 1], doc, size, fileOf, out: part, signal });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new Error(`Không dựng được cảnh ${row.clip.number}: ${e.message}`);
    }
    done += 1;
    onProgress(Math.round((done / clips.length) * 60), `Đang dựng cảnh ${done}/${clips.length}`);
    return part;
  });

  onProgress(62, 'Đang trộn tiếng');
  const voices = await renderVoices({ doc, fileOf, dir, signal });
  fs.writeFileSync(path.join(dir, 'list.txt'), parts.map((p) => `file '${path.basename(p)}'`).join('\n'));
  const ass = buildAss(doc, { width: size[0], height: size[1] });
  if (ass) fs.writeFileSync(path.join(dir, 'text.ass'), ass);

  // Chạy trong thư mục tạm để tên tệp phụ đề không cần thoát ký tự
  await ffmpeg([
    '-v', 'error', '-progress', 'pipe:1', '-f', 'concat', '-safe', '0', '-i', 'list.txt',
    ...(voices ? ['-i', voices] : []),
    ...(doc.audio.music ? ['-stream_loop', '-1', '-i', fileOf(doc.audio.music.path)] : []),
    '-filter_complex', `[0:v]${ass ? 'ass=text.ass' : 'null'}[v];${audioGraph(doc.audio, !!voices, total)}`,
    '-map', '[v]', '-map', '[a]', '-t', sec(total),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', out,
  ], {
    cwd: dir,
    signal,
    onLine: (line) => {
      const us = /^out_time_us=(\d+)/.exec(line);
      if (us) onProgress(Math.min(99, 65 + Math.round((Number(us[1]) / 1e6 / total) * 34)), 'Đang ghép thành phim');
    },
  });
  return total;
}

function createVideoEditExporter({ db, log, storageRoot }) {
  const running = new Set();
  const fileOf = (rel) => resolveInside(storageRoot, rel);

  /** Trả ngay { task_id }; `done` xong khi tác vụ kết thúc (thành công, lỗi hoặc huỷ). */
  function start(episodeId, revision, { from, to } = {}) {
    const ep = db.prepare('SELECT id, drama_id, episode_number FROM episodes WHERE id = ? AND deleted_at IS NULL').get(episodeId);
    const row = ep && db.prepare('SELECT revision, document FROM video_edits WHERE episode_id = ?').get(ep.id);
    if (!row) throw Object.assign(new Error('Tập này chưa có bản dựng'), { code: 'NOT_FOUND' });
    if (row.revision !== Number(revision)) throw Object.assign(new Error('Bản dựng vừa được sửa ở nơi khác. Hãy tải lại trang rồi xuất lại'), { code: 'CONFLICT' });
    if (running.has(ep.id)) throw new Error('Tập này đang xuất phim, hãy đợi xong hoặc huỷ lượt đang chạy');
    let doc = JSON.parse(row.document);
    if (!doc.clips.length) throw new Error('Bản dựng không còn cảnh nào để xuất');
    const partial = from != null && to != null;
    if (partial) doc = sliceDocument(doc, Number(from), Number(to));
    const task = taskService.createTask(db, log, 'video_edit_export', String(ep.id));
    running.add(ep.id);
    return { task_id: task.id, done: exportFilm(ep, doc, task.id, partial).finally(() => running.delete(ep.id)) };
  }

  async function exportFilm(ep, doc, taskId, partial) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-export-'));
    const rel = `${getProjectStorageSubdir(db, ep.drama_id)}/videos/merged/studio_${partial ? 'doan_' : ''}${Date.now()}.mp4`;
    const out = fileOf(rel);
    const controller = new AbortController();
    const cancelled = () => taskService.getTask(db, taskId)?.status === 'failed';
    const watch = setInterval(() => { if (cancelled()) controller.abort(); }, 500);
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = path.join(dir, 'film.mp4');
      const duration = await renderFilm({
        doc, fileOf, dir, out: tmp, signal: controller.signal,
        onProgress: (percent, message) => {
          if (!cancelled()) taskService.updateTaskStatus(db, taskId, 'processing', percent, message);
        },
      });
      if (cancelled()) return;
      fs.copyFileSync(tmp, out);
      if (!partial) publish(ep, rel, duration, doc, taskId);
      taskService.updateTaskResult(db, taskId, { video_url: rel, duration, partial });
    } catch (e) {
      fs.rmSync(out, { force: true });
      if (cancelled()) return;
      log.error('video edit export failed', { episode_id: ep.id, error: e.message });
      taskService.updateTaskError(db, taskId, e.message);
    } finally {
      clearInterval(watch);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  function publish(ep, rel, duration, doc, taskId) {
    const now = new Date().toISOString();
    const drama = db.prepare('SELECT title FROM dramas WHERE id = ?').get(ep.drama_id);
    db.transaction(() => {
      db.prepare(
        `INSERT INTO video_merges (episode_id, drama_id, title, provider, status, scenes, merge_options, merged_url, duration, task_id, created_at, completed_at)
         VALUES (?, ?, ?, 'studio', 'completed', ?, '{}', ?, ?, ?, ?, ?)`
      ).run(ep.id, ep.drama_id, `${drama?.title || 'Phim'} - Tập ${ep.episode_number ?? ep.id}`,
        JSON.stringify(doc.clips.map((c) => ({ scene_id: c.storyboard_id, storyboard_number: c.number }))), rel, Math.round(duration), taskId, now, now);
      db.prepare("UPDATE episodes SET video_url = ?, status = 'completed', updated_at = ? WHERE id = ?").run(rel, now, ep.id);
    })();
  }

  return { start };
}

module.exports = { createVideoEditExporter, renderFilm };
