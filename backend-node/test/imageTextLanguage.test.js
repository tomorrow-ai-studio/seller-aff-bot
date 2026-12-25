const test = require('node:test');
const assert = require('node:assert');
const { withVietnameseTextRule } = require('../src/services/imageClient');
const promptI18n = require('../src/services/promptI18n');
const { refreshSavedPrompt, buildFourViewImagePrompt } = require('../src/services/characterLibraryService');

test('mọi prompt ảnh đều kèm quy tắc chữ tiếng Việt, không lặp', () => {
  const once = withVietnameseTextRule('Một lá thư trên bàn');
  assert.ok(once.endsWith('Một lá thư trên bàn'));
  assert.match(once, /tiếng Việt/);
  assert.strictEqual(withVietnameseTextRule(once), once);
});

test('bảng nhân vật yêu cầu ảnh không có chữ', () => {
  const image = promptI18n.getRoleGenerateImagePrompt();
  assert.match(image, /NO TEXT AT ALL/);
  assert.doesNotMatch(image, /MẶT TRƯỚC|CẬN CẢNH|TITLE BAR; title|are required/);
  assert.strictEqual(withVietnameseTextRule(image), image);

  const polish = promptI18n.getRolePolishPrompt({ style: {} });
  assert.doesNotMatch(polish, /chữ tiêu đề|Thanh tiêu đề|nhãn rõ/i);
  assert.match(polish, /không được có chữ/);
});

test('prompt nhân vật đã lưu được dựng lại theo mẫu và phong cách hiện tại', () => {
  const old = 'MANDATORY ART STYLE (all 4 panels): photorealistic.\n\nIndustrial character reference sheet — image only, no text reply.\nTitles are required. Follow ART STYLE / phong cách vẽ / MANDATORY ART STYLE at the start of the user message if present.\n\n---\n\nPhong cách vẽ xuyên suốt mọi khung: photorealistic\nBé gái mặc áo xám\n\n---\n\nGENDER: female only — feminine build and facial features; do not masculinize. Reiterate: same art style as above (photorealistic).';
  const fresh = refreshSavedPrompt(old, 'webtoon', '');
  assert.strictEqual(fresh, buildFourViewImagePrompt('Bé gái mặc áo xám', 'webtoon', ''));
  assert.doesNotMatch(fresh, /photorealistic|Titles are required/);
  assert.strictEqual(refreshSavedPrompt(fresh, 'webtoon', ''), fresh);
  assert.strictEqual(refreshSavedPrompt('Một lá thư', 'webtoon', ''), 'Một lá thư');
});

test('nhân vật mặc định là người Việt Nam, trừ khi mô tả nói khác', () => {
  const image = promptI18n.getRoleGenerateImagePrompt();
  assert.match(image, /Vietnamese \(East Asian\)/);
  assert.match(image, /unless the description explicitly states another/);
  assert.match(promptI18n.getRolePolishPrompt({ style: {} }), /người Việt Nam \(nét Á Đông\)/);
  assert.match(image, /black hair[\s\S]*dark brown eyes[\s\S]*not Caucasian/);
  assert.match(promptI18n.getRolePolishPrompt({ style: {} }), /tóc đen[\s\S]*mắt nâu đen[\s\S]*sống mũi/);
});
