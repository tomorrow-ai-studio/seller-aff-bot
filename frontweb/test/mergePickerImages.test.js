import test from 'node:test'
import assert from 'node:assert/strict'
import { mergePickerImages } from '../src/utils/mergePickerImages.js'

test('gộp ảnh trong phim với ảnh trong kho, bỏ mục không ảnh và ảnh trùng', () => {
  const own = [{ id: 1, name: 'Hang', local_path: 'a.png' }, { id: 2, name: 'Chưa ảnh' }]
  const lib = [{ id: 9, location: 'Hang (kho)', local_path: 'a.png' }, { id: 10, location: 'Bãi cỏ', image_url: 'http://x/b.png' }]
  assert.deepEqual(mergePickerImages(own, lib).map((i) => i.key), ['a.png', 'http://x/b.png'])
  assert.equal(mergePickerImages(own, lib)[0].name, 'Hang')
})

test('lọc ảnh trong phim theo từ khoá không dấu', () => {
  const own = [{ name: 'Hang Dế', local_path: 'a' }, { location: 'Bãi cỏ', local_path: 'b' }]
  assert.deepEqual(mergePickerImages(own, [], 'bai co').map((i) => i.key), ['b'])
})

test('bỏ ảnh mà mục đích đang có sẵn', () => {
  const rows = mergePickerImages([], [{ id: 1, name: 'a', local_path: 'x.png' }, { id: 2, name: 'b', local_path: 'y.png' }], '', { local_path: 'x.png' })
  assert.deepEqual(rows.map((r) => r.name), ['b'])
})
