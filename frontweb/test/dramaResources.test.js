import test from 'node:test'
import assert from 'node:assert/strict'
import { filterResources, filmItems, hasSameItem, sameItems, importPayload } from '../src/utils/dramaResources.js'

test('kho phim gộp mục đang dùng với mục chỉ có trong kho, không lặp tên', () => {
  const rows = filmItems('char', [{ id: 1, name: 'Dế Mèn' }], [{ id: 1, name: 'dế mèn ' }, { id: 2, name: 'Bác Cốc' }])
  assert.deepEqual(rows.map((r) => [r.source, r.item.name]), [['drama', 'Dế Mèn'], ['lib', 'Bác Cốc']])
  assert.equal(new Set(rows.map((r) => r.key)).size, 2)
})

test('bối cảnh trùng địa điểm khác thời gian là hai mục; tên khác dấu là khác nhau', () => {
  assert.equal(hasSameItem('scene', [{ location: 'Hang', time: 'ngày' }], { location: 'Hang', time: 'đêm' }), false)
  assert.equal(hasSameItem('prop', [{ name: 'La' }], { name: 'Lá' }), false)
})

test('nhập vào kho phim giữ ảnh, gắn đúng phim, không mang id cũ', () => {
  const p = importPayload({ id: 9, location: 'Hang', local_path: 'a.png', tags: 't' }, 8)
  assert.equal(p.drama_id, 8)
  assert.equal(p.local_path, 'a.png')
  assert.equal(p.tags, 't')
  assert.equal(p.source_type, 'imported')
  assert.equal('id' in p, false)
})

test('tìm theo tên hoặc mô tả, không phân biệt dấu', () => {
  const list = [{ item: { name: 'Dế Mèn' } }, { item: { location: 'Bãi cỏ' } }, { item: { name: 'X', description: 'đầm nước' } }]
  assert.equal(filterResources(list, 'de men').length, 1)
  assert.equal(filterResources(list, 'bai').length, 1)
  assert.equal(filterResources(list, 'dam nuoc').length, 1)
  assert.equal(filterResources(list, '').length, 3)
})

test('tìm mọi bản trùng để xoá hết khỏi kho phim', () => {
  const lib = [{ id: 1, location: 'Hang', time: 'ngày' }, { id: 2, location: 'hang ', time: 'ngày' }, { id: 3, location: 'Hang', time: 'đêm' }]
  assert.deepEqual(sameItems('scene', lib, { location: 'Hang', time: 'ngày' }).map((i) => i.id), [1, 2])
})
