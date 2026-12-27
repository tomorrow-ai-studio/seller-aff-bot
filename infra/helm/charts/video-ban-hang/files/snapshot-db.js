// Chụp SQLite bằng API backup: đúng cả khi app đang ghi, còn chép thẳng file .db thì có thể hỏng.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('/app/node_modules/better-sqlite3');

(async () => {
  const names = fs.readdirSync('/data').filter((x) => x.endsWith('.db'));
  if (!names.includes('drama_generator.db')) throw new Error('Không thấy drama_generator.db');
  for (const name of names) {
    const out = path.join('/snapshot', name);
    fs.rmSync(out, { force: true });
    const db = new Database(path.join('/data', name), { readonly: true, timeout: 30000 });
    await db.backup(out);
    db.close();
    const copy = new Database(out, { readonly: true });
    const result = copy.pragma('integrity_check', { simple: true });
    copy.close();
    if (result !== 'ok') throw new Error(`${name}: ${result}`);
    console.log(name, fs.statSync(out).size, 'ok');
  }
})().catch((e) => { console.error(e); process.exit(1); });
