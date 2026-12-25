const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const promptI18n = require('../src/services/promptI18n');

/** Chuẩn hoá: bỏ mọi ${...} phép nội suy, chỗ giữ chỗ UI [xxx] và khoảng trắng để so từng chữ */
function normalize(s) {
  return s
    .replace(/\$\{[^}]+\}/g, 'giữ chỗ')
    .replace(/\[[^\]]+\]/g, 'giữ chỗ')
    .replace(/\s+/g, '');
}

describe('#28 prompt mặc định và prompt lúc chạy trong promptI18n.js khớp từng chữ', () => {
  it('character_extraction: mục 3 trong default body khớp từng chữ với đoạn mặc định lúc chạy', () => {
    const defaultBody = promptI18n.getDefaultPromptBody('character_extraction');
    const runtime = promptI18n.getCharacterExtractionPrompt({ app: { language: 'zh' } });
    // Trích mục "3. Nhân vật chính..."
    const m1 = defaultBody.match(/3\.[^]*?(?=\n\n|$)/);
    const m2 = runtime.match(/3\.[^]*?(?=\n-|Định dạng đầu ra|$)/s);
    assert.ok(m1 && m2, 'Phải trích được mục 3 ở cả hai bên');
    assert.equal(normalize(m1[0]), normalize(m2[0]),
      `Mục 3 phải khớp từng chữ\ndefault: ${m1[0]}\nruntime: ${m2[0]}`);
  });

  it('character_extraction: trong default câu"nhân vật phụ có thể giản lược"diễn đạt giống runtime', () => {
    const defaultBody = promptI18n.getDefaultPromptBody('character_extraction');
    const runtime = promptI18n.getCharacterExtractionPrompt({ app: { language: 'zh' } });
    assert.match(defaultBody, /nhân vật phụ có thể giản lược/);
    assert.match(runtime, /nhân vật phụ có thể giản lược/);
    assert.doesNotMatch(defaultBody, /nhân vật phụ có thể được giản lược/);
    assert.doesNotMatch(runtime, /nhân vật phụ có thể được giản lược/);
  });

  it('prop_extraction: mục 3 của default diễn đạt giống runtime (chỉ/cấm)', () => {
    const defaultBody = promptI18n.getDefaultPromptBody('prop_extraction');
    const runtime = promptI18n.getPropExtractionPrompt({ app: { language: 'zh' } });
    // mục 3 của default
    const m1 = defaultBody.match(/3\.[^]*?(?=\n4\.|$)/s);
    const m2 = runtime.match(/3\.[^]*?(?=\n4\.|$)/s);
    assert.ok(m1 && m2);
    assert.equal(normalize(m1[0]), normalize(m2[0]),
      `prop_extraction: mục 3 phải khớp từng chữ\ndefault: ${m1[0]}\nruntime: ${m2[0]}`);
  });

  it('prop_extraction: default không còn dùng"chỉ" và "cấm" (bản Việt: chỉ/cấm), runtime cũng vậy', () => {
    const defaultBody = promptI18n.getDefaultPromptBody('prop_extraction');
    const runtime = promptI18n.getPropExtractionPrompt({ app: { language: 'zh' } });
    // Mục 3 phải dùng "chỉ" và "cấm"
    const line3Default = defaultBody.split('\n').find((l) => l.startsWith('3.')) || '';
    const line3Runtime = runtime.split('\n').find((l) => l.startsWith('3.')) || '';
    assert.match(line3Default, /\*\*chỉ\*\*/);
    assert.match(line3Default, /\*\*cấm\*\*/);
    assert.match(line3Runtime, /\*\*chỉ\*\*/);
    assert.match(line3Runtime, /\*\*cấm\*\*/);
  });
});
