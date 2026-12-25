import test from 'node:test'
import assert from 'node:assert/strict'
import { filterAiConfigs } from '../src/utils/filterAiConfigs.js'

const rows = [
  { name: 'Gói Claude', service_type: 'text', provider: 'claude' },
  { name: 'Codex ImageGen', service_type: 'image', provider: 'codex_imagegen' },
  { name: 'Ảnh Đám mây', service_type: 'storyboard_image', provider: 'cloudflare' },
]
const names = (f) => filterAiConfigs(rows, f).map((r) => r.name)

test('không chọn gì thì giữ nguyên danh sách', () => {
  assert.deepEqual(filterAiConfigs(rows, {}), rows)
})

test('lọc theo loại dịch vụ', () => {
  assert.deepEqual(names({ type: 'image' }), ['Codex ImageGen'])
})

test('tìm theo tên hoặc nhà cung cấp, không phân biệt hoa thường và dấu', () => {
  assert.deepEqual(names({ keyword: 'CLOUDFLARE' }), ['Ảnh Đám mây'])
  assert.deepEqual(names({ keyword: ' dam may ' }), ['Ảnh Đám mây'])
  assert.deepEqual(names({ type: 'text', keyword: 'codex' }), [])
})
