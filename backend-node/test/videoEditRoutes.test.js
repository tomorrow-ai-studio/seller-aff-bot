const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createFixture, log } = require('./helpers/videoEditFixture');
const videoEditRoutes = require('../src/routes/videoEdits');
const taskService = require('../src/services/taskService');

async function withServer(generateText, fn) {
  const fx = createFixture();
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  const r = express.Router();
  videoEditRoutes(r, { db: fx.db, log, storageRoot: fx.root, generateText });
  app.use(r);
  const server = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const call = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/episodes/5/video-edit${path}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, data: text.startsWith('{') ? JSON.parse(text).data : null };
  };
  try {
    await fn({ ...fx, call });
  } finally {
    server.close();
    fx.cleanup();
  }
}

test('đọc, lưu, báo xung đột 409, sóng âm và SRT', () => withServer(null, async ({ call }) => {
  const { data } = await call('GET', '');
  assert.equal(data.document.clips.length, 2);
  data.document.cues[0].text = 'Lời đã sửa';
  assert.equal((await call('PUT', '', { revision: data.revision, document: data.document })).data.revision, 2);
  const stale = await call('PUT', '', { revision: data.revision, document: data.document });
  assert.equal(stale.status, 409);
  assert.match(stale.text, /nơi khác/);
  assert.match((await call('GET', '/srt')).text, /Lời đã sửa/);
  const peaks = (await call('GET', '/waveform')).data;
  assert.ok(Math.abs(peaks['a.mp4'].length - 40) <= 2);
  assert.ok(Math.max(...peaks['a.mp4']) > 0.05);
}));

test('rút gọn câu và viết mô tả dùng kết quả AI đã làm sạch', () => {
  const asked = [];
  const answers = ['"Đi thôi."', '```json\n{"caption":"Tập mới!","hashtags":["demen","#hoathinh"]}\n```'];
  return withServer(async (db, l, type, user) => { asked.push(user); return answers[asked.length - 1]; }, async ({ call }) => {
    assert.equal((await call('POST', '/shorten', { text: 'Chúng ta hãy cùng nhau đi thôi nào.', seconds: 1 })).data.text, 'Đi thôi.');
    assert.match(asked[0], /cùng nhau đi thôi nào/);
    const post = (await call('POST', '/caption')).data;
    assert.deepEqual(post, { caption: 'Tập mới!', hashtags: '#demen #hoathinh' });
    assert.match(asked[1], /Trời đã về chiều/);
    assert.equal((await call('POST', '/shorten', { text: ' ' })).status, 400);
  });
});

test('xuất phim trả mã tác vụ, chạy tới khi xong', () => withServer(null, async ({ db, call }) => {
  const { data } = await call('GET', '');
  const { data: started } = await call('POST', '/export', { revision: data.revision });
  let task;
  for (let i = 0; i < 100; i++) {
    task = taskService.getTask(db, started.task_id);
    if (task.status === 'completed' || task.status === 'failed') break;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.equal(task.status, 'completed', task.error);
}));
