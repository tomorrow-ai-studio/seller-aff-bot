const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const textProvider = require('../src/services/textProvider');

test('Trau chuốt prompt ảnh: gói Claude được tính là có nguồn văn bản', (t) => {
  const previous = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localminidrama-polish-'));
  fs.mkdirSync(path.join(temp, 'configs'));
  fs.mkdirSync(path.join(temp, 'data'));
  fs.copyFileSync(path.join(__dirname, '../configs/config.yaml'), path.join(temp, 'configs/config.yaml'));
  process.chdir(temp);
  const db = new Database(':memory:');
  t.after(() => {
    db.close();
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  });
  db.exec('CREATE TABLE ai_service_configs (id INTEGER PRIMARY KEY, service_type TEXT, deleted_at TEXT)');
  const choose = (source) => fs.writeFileSync(path.join(temp, 'data/.text-provider.json'), JSON.stringify({ source }));

  choose('claude');
  assert.equal(textProvider.hasSource(db), true);

  choose('api');
  assert.equal(textProvider.hasSource(db), false);
  db.prepare("INSERT INTO ai_service_configs (service_type) VALUES ('text')").run();
  assert.equal(textProvider.hasSource(db), true);
});

test('Trau chuốt prompt ảnh: phong cách dự án luôn đứng đầu prompt', () => {
  const { withStyleFirst } = require('../src/utils/dramaStyleMerge');
  const style = '2D animation style, bold outlines';
  assert.equal(withStyleFirst('Vua ngồi trên ngai', style), `${style}. Vua ngồi trên ngai`);
  assert.equal(withStyleFirst(`${style}. Vua`, style), `${style}. Vua`);
  assert.equal(withStyleFirst('Vua', ''), 'Vua');
});
