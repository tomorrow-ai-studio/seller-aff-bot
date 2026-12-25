const test = require('node:test');
const assert = require('node:assert/strict');
const { bannedRole, claimedRole, roleMessage, grams, overlap } = require('../src/services/productPolicy');
const { problemsOf } = require('../src/services/productScript');

test('nhận ra vai bị cấm, kể cả chữ hoa và Unicode NFD', () => {
  const cases = {
    'y tế': ['Bác sĩ cầm hộp kem', 'BÁC SĨ', 'bác sỹ', 'một dược sĩ trẻ', 'cô y tá', 'người mặc áo blouse trắng', 'bác\nsĩ'],
    'công an, quân đội': ['chú công an', 'anh bộ đội', 'cảnh sát giao thông', 'cận cảnh cảnh sát'],
    'quan chức, chính trị gia': ['một quan chức'],
    'tôn giáo': ['nhà sư', 'sư cô', 'mục sư', 'hoà thượng', 'hòa thượng'],
    'người nổi tiếng': ['ca sĩ nổi tiếng'],
  };
  for (const [group, list] of Object.entries(cases)) for (const text of list) {
    assert.equal(bannedRole(text)?.group, group, text);
    assert.equal(bannedRole(text.normalize('NFD'))?.group, group, 'NFD: ' + text);
  }
  assert.match(roleMessage(bannedRole('Bác sĩ')), /y tế.*"bác sĩ"/);
});

test('không nhầm chữ gần giống, phủ định và đồ chơi', () => {
  for (const text of ['sư tử bông', 'ngôi nhà sư tử', 'cô gia sư', 'gia sư cô giáo', 'không phải bác sĩ', 'không mặc áo blouse', 'Không có bác sĩ', 'bé cầm đồ chơi bác sĩ', 'búp bê y tá',
    'thi công an toàn', 'cận cảnh sát mặt vải', 'cơ quan chức năng', 'Phụ nữ khoảng 28 tuổi', '', null, undefined]) {
    assert.equal(bannedRole(text), null, String(text));
    assert.equal(bannedRole(text && text.normalize('NFD')), null, 'NFD: ' + text);
  }
});

test('lời đọc: chỉ chặn khi tự xưng', () => {
  for (const text of ['Mình là dược sĩ', 'em đang làm y tá', 'Tôi là một bác sĩ', 'mình là dược sĩ'.normalize('NFD')]) assert.ok(claimedRole(text), text);
  for (const text of ['Bác sĩ khuyên dùng', 'Mình không phải là bác sĩ', 'Kem là bác sĩ của làn da', 'Xem là bác sĩ mê liền', 'Mình là người bán']) assert.equal(claimedRole(text), null, text);
  const shot = (visual, voice) => problemsOf({ visual, voice, text: '', facts: [], unsupported: '' }, []).filter((x) => /TikTok cấm nhân vật/.test(x));
  assert.deepEqual(shot('Hộp kem trên bàn', 'Bác sĩ khuyên dùng'), []);
  assert.match(shot('Hộp kem trên bàn', 'Mình là dược sĩ')[0], /dược sĩ/);
  assert.match(shot('Bác sĩ cầm hộp kem', 'Kem mềm')[0], /bác sĩ/);
});

test('phần trùng nhau của hai văn bản', () => {
  const a = grams('Giấy mềm lắm nha các bác');
  assert.equal(overlap(a, grams('GIẤY mềm, lắm nha các bác!'.normalize('NFD'))), 1);
  assert.equal(overlap(a, grams('Bình thép giữ nhiệt rất tốt')), 0);
  assert.equal(overlap(a, grams('Giấy mềm lắm rồi đó em')), 2 / 8);
  assert.equal(overlap(grams('hai chữ'), grams('hai chữ')), 0); // quá ngắn để so
});

test('chữ "không" áp cho cả dãy vai, vai đứng ngoài dãy vẫn bị chặn', () => {
  for (const x of ['Không có bác sĩ, y tá', 'không có bác sĩ, y tá hay công an', 'Tránh ca sĩ, diễn viên và người nổi tiếng']) assert.equal(bannedRole(x), null, x);
  for (const x of ['Không có bác sĩ. Y tá cầm gói giấy', 'Không có bác sĩ, một y tá cầm gói giấy đứng cạnh cảnh sát', 'Đồ chơi bác sĩ, công an đứng cạnh', 'Bác sĩ, y tá']) assert.ok(bannedRole(x), x);
  assert.equal(claimedRole('Không phải bác sĩ, mình là dược sĩ').word, 'dược sĩ');
});
