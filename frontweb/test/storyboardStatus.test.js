import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imageStepProgress, storyboardStatus } from '../src/utils/storyboardStatus.js'

test('cảnh đủ ảnh, video, lời dẫn thì mọi mục đều xong', () => {
  assert.deepEqual(
    storyboardStatus({ hasImage: true, hasVideo: true, needsNarration: true, narration: 'Lời dẫn' }),
    [
      { key: 'image', label: 'Ảnh', state: 'done' },
      { key: 'video', label: 'Video', state: 'done' },
      { key: 'narration', label: 'Lời dẫn', state: 'done' },
    ]
  )
})

test('không dùng lời dẫn và cũng chưa có lời thì không hiện mục lời dẫn', () => {
  const keys = storyboardStatus({ needsNarration: false, narration: '  ' }).map((s) => s.key)
  assert.deepEqual(keys, ['image', 'video'])
})

test('đang tạo lại được ưu tiên hơn đã xong, lỗi chỉ hiện khi chưa có kết quả', () => {
  const states = (input) => storyboardStatus(input).map((s) => s.state)
  assert.deepEqual(states({ hasImage: true, imageBusy: true, hasVideo: false, videoError: 'hết hạn mức' }), ['busy', 'error'])
  assert.deepEqual(states({ hasImage: true, imageError: 'lỗi cũ', hasVideo: false }), ['done', 'missing'])
})

test('chế độ toàn năng không cần ảnh thì không báo thiếu ảnh', () => {
  assert.deepEqual(storyboardStatus({ needsImage: false }).map((s) => s.key), ['video'])
  assert.deepEqual(storyboardStatus({ needsImage: false, hasImage: true }).map((s) => s.key), ['image', 'video'])
})

test('thanh điều hướng chỉ đếm mục còn thiếu ảnh, mục không cần ảnh coi như xong', () => {
  const has = (x) => !!x.img
  assert.deepEqual(imageStepProgress([], has), { status: 'pending', count: 0 })
  assert.deepEqual(imageStepProgress([{ img: 1 }, {}, {}], has), { status: 'partial', count: 2 })
  assert.deepEqual(imageStepProgress([{ img: 1 }], has), { status: 'done', count: 0 })
  assert.deepEqual(imageStepProgress([{ universal: 1 }, { universal: 1 }], (x) => x.universal || has(x)), { status: 'done', count: 0 })
  assert.deepEqual(imageStepProgress([{ img: 1 }, {}], has, true), { status: 'generating', count: 1 })
})
