import test from 'node:test'
import assert from 'node:assert/strict'
import { ONE_KEY_PRESETS, buildOneKeyPayloads } from '../src/utils/oneKeyPresets.js'

test('có đủ 4 cấu hình nhanh', () => {
  assert.deepEqual(ONE_KEY_PRESETS.map((p) => p.id), ['volc', 'agnes', 'tongyi', 'seedance2'])
})

test('tạo payload dùng chung một khoá và mỗi loại chỉ một mặc định', () => {
  for (const preset of ONE_KEY_PRESETS) {
    const payloads = buildOneKeyPayloads(preset, '  khoa-thu  ')
    assert.ok(payloads.length > 0)
    for (const p of payloads) {
      assert.equal(p.api_key, 'khoa-thu')
      assert.equal(p.default_model, p.model[0])
    }
    const defaults = payloads.filter((p) => p.is_default).map((p) => p.service_type)
    assert.equal(new Set(defaults).size, defaults.length)
  }
})

test('không còn chữ Trung', () => {
  assert.doesNotMatch(JSON.stringify(ONE_KEY_PRESETS), /[\u4e00-\u9fff]/)
})
