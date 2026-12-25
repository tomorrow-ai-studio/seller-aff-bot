const fs = require('fs');
const path = require('path');

// 50 mẫu tóc trên đầu ma-nơ-canh, đi kèm app nên chọn không tốn phí tạo ảnh
const SOURCE = path.join(__dirname, '..', '..', 'assets', 'mau-toc');
const FOLDER = 'products/mau-toc';

/** Chép ảnh sang kho lưu trữ để trang web và dịch vụ ảnh cùng đọc được */
function hairPresets(storageRoot) {
  const items = JSON.parse(fs.readFileSync(path.join(SOURCE, 'danh-sach.json'), 'utf8'));
  const dir = path.join(storageRoot, FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  return items.map(({ file, group, name }) => {
    if (!fs.existsSync(path.join(dir, file))) fs.copyFileSync(path.join(SOURCE, file), path.join(dir, file));
    return { group, name, path: `${FOLDER}/${file}` };
  });
}

/** Mẫu có sẵn chỉ có tóc, không có người, nên không cần tách */
const isHairPreset = (value) => /^products\/mau-toc\/\d+\.jpg$/.test(value);

module.exports = { hairPresets, isHairPreset };
