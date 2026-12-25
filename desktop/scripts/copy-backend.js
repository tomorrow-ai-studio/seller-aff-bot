const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..', '..');
const src = path.join(repoRoot, 'backend-node');
const dest = path.join(__dirname, '..', 'backend-app');

const dirsToCopy = ['src', 'configs', 'scripts', 'migrations', 'skills', 'assets'];

if (!fs.existsSync(src)) {
  console.error('backend-node not found at', src);
  process.exit(1);
}

if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true });
fs.mkdirSync(dest, { recursive: true });

for (const dir of dirsToCopy) {
  const from = path.join(src, dir);
  const to = path.join(dest, dir);
  if (fs.existsSync(from)) {
    fs.cpSync(from, to, { recursive: true });
  }
}

// Thư mục giọng đọc là đường dẫn của riêng máy này, không mang sang máy khác
const configFile = path.join(dest, 'configs', 'config.yaml');
fs.writeFileSync(configFile, fs.readFileSync(configFile, 'utf8').replace(/^(\s*vieneu_home:).*$/m, "$1 ''"));

// Gộp các migration khởi tạo đi kèm desktop (bảo đảm có 01_init, 02_add_default_model…)
const migrationsDest = path.join(dest, 'migrations');
const initialMigrations = path.join(__dirname, 'initial-migrations');
if (!fs.existsSync(migrationsDest)) fs.mkdirSync(migrationsDest, { recursive: true });
if (fs.existsSync(initialMigrations)) {
  for (const f of fs.readdirSync(initialMigrations)) {
    if (f.endsWith('.sql')) {
      fs.copyFileSync(path.join(initialMigrations, f), path.join(migrationsDest, f));
    }
  }
  console.log('Merged initial-migrations -> desktop/backend-app/migrations');
}

console.log('Copied backend-node (src, configs, scripts, migrations, skills, assets) -> desktop/backend-app');
