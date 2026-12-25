import test from 'node:test'
import assert from 'node:assert/strict'
import { aiSlots, planToActivate } from '../src/utils/aiSlots.js'

const claude = { id: 'c', planSource: 'claude', service_type: 'text', is_default: true }
const api = { id: 1, service_type: 'text', is_default: false, is_active: true }
const video = { id: 2, service_type: 'video', is_default: true, is_active: true }
const ids = (rows, source) => aiSlots(rows, source).map((s) => s.current?.id ?? null)

test('luôn có đúng ba phần văn bản, ảnh và video, loại khác không hiện', () => {
  const slots = aiSlots([claude, video, { id: 3, service_type: 'image', is_default: true }, { id: 4, service_type: 'tts', is_default: true }], 'claude')
  assert.deepEqual(slots.map((s) => s.type), ['text', 'image', 'video'])
  assert.deepEqual(slots.flatMap((s) => s.options.map((r) => r.id)), ['c', 3, 2])
  assert.deepEqual(ids([]), [null, null, null])
})

test('chọn cấu hình đang dùng giống máy chủ', () => {
  assert.deepEqual(ids([claude, api, video], 'claude'), ['c', null, 2])
  assert.deepEqual(ids([{ ...claude, is_default: false }, api, { ...video, is_default: false }], 'api'), [1, null, 2])
  assert.deepEqual(ids([{ ...video, is_active: false }, { ...video, id: 5, is_default: false }], 'api'), [null, null, 5])
})

test('gói đăng nhập đã chọn nhưng mất kết nối thì báo chưa có, không nhận bản khác', () => {
  assert.deepEqual(ids([api, video], 'claude'), [null, null, 2])
})

test('gói vừa đăng nhập được chọn ngay khi chưa có nguồn viết nào', () => {
  const claude = { id: 'c', planSource: 'claude', service_type: 'text', connected: true, is_default: false }
  assert.equal(planToActivate([claude], 'api', 'claude'), claude)
})

test('không tự đổi nguồn khi đang có nguồn viết, hoặc gói chưa kết nối', () => {
  const claude = { id: 'c', planSource: 'claude', service_type: 'text', connected: true, is_default: false }
  const api = { id: 1, service_type: 'text', is_active: true, is_default: true }
  assert.equal(planToActivate([claude, api], 'api', 'claude'), null)
  assert.equal(planToActivate([{ ...claude, connected: false }], 'api', 'claude'), null)
  assert.equal(planToActivate([claude], 'api', 'chatgpt'), null)
})
