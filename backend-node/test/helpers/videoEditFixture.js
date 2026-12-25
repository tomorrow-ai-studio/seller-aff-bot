const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');
const { getFfmpegPath } = require('../../src/utils/ffmpegPath');

/** Clip một màu; toneHz = 0 là không có rãnh tiếng; speech = các đoạn [từ, đến] có tiếng trên nền ồn nhỏ */
function makeClip(file, { sec = 2, size = '320x180', color = 'red', toneHz = 0, speech = null } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const audio = toneHz ? ['-f', 'lavfi', '-i', `sine=frequency=${toneHz}:sample_rate=48000:duration=${sec}`, '-ac', '2', '-c:a', 'aac'] : [];
  if (speech) {
    const on = speech.map(([a, b]) => `between(t,${a},${b})`).join('+');
    audio.push('-f', 'lavfi', '-i', `aevalsrc='0.2*sin(1400*t)*(${on})+0.006*sin(500*t)':s=48000:d=${sec}`, '-ac', '2', '-c:a', 'aac');
  }
  execFileSync(getFfmpegPath(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}:r=24:d=${sec}`, ...audio, '-pix_fmt', 'yuv420p', '-t', String(sec), file]);
}

function makeTone(file, { sec = 1, hz = 1000 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execFileSync(getFfmpegPath(), ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${hz}:sample_rate=48000:duration=${sec}`, '-ac', '2', file]);
}

/** Tập 5 của phim 1: cảnh 1 có tiếng, cảnh 2 câm có lời dẫn, cảnh 3 chưa có video */
function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-edit-'));
  const db = new Database(':memory:');
  require('../../src/db/migrate').runMigrationsAndEnsure(db);
  makeClip(path.join(root, 'a.mp4'), { sec: 2, color: 'red', toneHz: 440 });
  makeClip(path.join(root, 'b.mp4'), { sec: 3, color: 'blue' });
  makeTone(path.join(root, 'audio/n2.mp3'), { sec: 1 });
  const now = '2026-01-01T00:00:00.000Z';
  db.prepare("INSERT INTO dramas (id, title, metadata, created_at, updated_at) VALUES (1, 'Phim thử', '{}', ?, ?)").run(now, now);
  db.prepare("INSERT INTO episodes (id, drama_id, episode_number, title, video_url, created_at, updated_at) VALUES (5, 1, 1, 'Tập một', 'cu.mp4', ?, ?)").run(now, now);
  const sb = db.prepare(`INSERT INTO storyboards (id, episode_id, storyboard_number, title, dialogue, narration, local_path, video_url, narration_audio_local_path, created_at, updated_at)
    VALUES (?, 5, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  sb.run(11, 1, 'Một', 'An: "Chào bạn." Bình: "Chào An, dạo này thế nào?"', null, 'a.mp4', 'a.mp4', null, now, now);
  sb.run(12, 2, 'Hai', null, 'Trời đã về chiều.', 'b.mp4', 'b.mp4', 'audio/n2.mp3', now, now);
  sb.run(13, 3, 'Ba', null, 'Chưa quay.', 'anh.png', null, null, now, now);
  return { db, root, cleanup: () => { db.close(); fs.rmSync(root, { recursive: true, force: true }); } };
}

const log = { info() {}, warn() {}, error() {} };

module.exports = { createFixture, makeClip, makeTone, log };
