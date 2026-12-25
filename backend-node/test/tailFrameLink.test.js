const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const { getFfmpegPath } = require('../src/utils/ffmpegPath');
const { createFixture, log } = require('./helpers/videoEditFixture');
const tailFrameLinkService = require('../src/services/tailFrameLinkService');

/** Clip mà khung cuối cùng (và chỉ khung đó) mang màu riêng, có tiếng dài hơn hình để thử đuôi tệp */
function makeEndingClip(file, lastColor) {
  execFileSync(getFfmpegPath(), ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=24:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3.5',
    '-vf', `drawbox=color=${lastColor}:t=fill:enable='eq(n,47)'`, '-pix_fmt', 'yuv420p', file]);
}

const rgb = (file) => [...execFileSync(getFfmpegPath(), ['-v', 'error', '-i', file, '-vf', 'scale=1:1', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])];
const isBlue = ([r, g, b]) => b > 200 && r < 50 && g < 50;
const isGreen = ([r, g, b]) => g > 200 && r < 50 && b < 50;

async function call(handler, params, body) {
  const out = { status: 200 };
  const res = { status(s) { out.status = s; return res; }, json(b) { out.body = b; return res; } };
  await handler({ params, body }, res);
  return out;
}

function setup(t) {
  const fx = createFixture();
  t.after(fx.cleanup);
  makeEndingClip(path.join(fx.root, 'cu.mp4'), 'blue');
  makeEndingClip(path.join(fx.root, 'moi.mp4'), 'lime');
  const add = fx.db.prepare(`INSERT INTO video_generations (id, drama_id, storyboard_id, provider, prompt, status, local_path, created_at, updated_at)
    VALUES (?, 1, ?, 'thu', '', 'completed', ?, ?, ?)`);
  add.run(101, 11, 'cu.mp4', '2026-01-01', '2026-01-01');
  add.run(102, 11, 'moi.mp4', '2026-01-02', '2026-01-02');
  add.run(103, 12, 'cu.mp4', '2026-01-02', '2026-01-02');
  return { ...fx, service: tailFrameLinkService(fx.db, { storage: { local_path: fx.root } }, log) };
}

test('nối khung lấy đúng khung cuối cùng và lưu không nén mất dữ liệu', async (t) => {
  const { service, root, db } = setup(t);
  const { status, body } = await call(service.linkTailFrame, { id: '11' }, { drama_id: 1 });
  assert.equal(status, 200, JSON.stringify(body));
  assert.match(body.local_path, /\.png$/);
  assert.ok(isGreen(rgb(path.join(root, body.local_path))));
  assert.equal(db.prepare('SELECT first_frame_image_id v FROM storyboards WHERE id = 12').get().v, body.new_first_frame_image_id);
});

test('nối khung theo đúng video đang chọn, không phải video mới nhất', async (t) => {
  const { service, root } = setup(t);
  const { body } = await call(service.linkTailFrame, { id: '11' }, { drama_id: 1, video_id: 101 });
  assert.ok(isBlue(rgb(path.join(root, body.local_path))));
});

test('video của cảnh khác thì từ chối', async (t) => {
  const { service } = setup(t);
  const { status } = await call(service.linkTailFrame, { id: '11' }, { drama_id: 1, video_id: 103 });
  assert.equal(status, 400);
});

test('khung liền mạch: lấy khung cuối của một video mà không đổi phân cảnh nào', async (t) => {
  const { service, root, db } = setup(t);
  const before = db.prepare('SELECT * FROM storyboards').all();
  const { status, body } = await call(service.lastFrame, { id: '102' }, {});
  assert.equal(status, 200, JSON.stringify(body));
  assert.ok(isGreen(rgb(path.join(root, body.data.local_path))));
  assert.deepEqual(db.prepare('SELECT * FROM storyboards').all(), before);
});
