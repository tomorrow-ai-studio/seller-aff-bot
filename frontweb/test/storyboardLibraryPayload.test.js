import test from 'node:test'
import assert from 'node:assert/strict'
import { storyboardLibraryPayload } from '../src/utils/storyboardLibraryPayload.js'

const sb = { title: 'Dế Mèn ra cửa hang', storyboard_number: 3 }
const image = { local_path: 'a.png', prompt: 'mô tả' }

test('kho phim: gắn mã phim; bối cảnh dùng location', () => {
  const p = storyboardLibraryPayload('scene', sb, image, 8)
  assert.equal(p.location, 'Dế Mèn ra cửa hang')
  assert.equal(p.drama_id, 8)
  assert.equal(p.local_path, 'a.png')
  assert.equal(p.description, 'mô tả')
})

test('kho tư liệu: không gắn mã phim; không có tiêu đề thì dùng số phân cảnh', () => {
  const p = storyboardLibraryPayload('prop', { storyboard_number: 3 }, image, null)
  assert.equal(p.name, 'Phân cảnh 3')
  assert.equal('drama_id' in p, false)
})
