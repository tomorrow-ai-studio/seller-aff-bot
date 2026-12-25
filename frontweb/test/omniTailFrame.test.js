import test from 'node:test'
import assert from 'node:assert/strict'

import { isTailFrameLinked, omniVideoInput, uniqueOmniRefs } from '../src/utils/omniTailFrame.js'

const tail = { id: 7, provider: 'tail-frame', status: 'completed', local_path: 'media/images/tailframe_1_to_2_3.jpg' }
const other = { id: 8, provider: 'museai', status: 'completed', local_path: 'a.jpg' }

test('chỉ coi là nối khi khung đầu đang gắn là khung cuối cảnh trước', () => {
  assert.equal(isTailFrameLinked({ first_frame_image_id: 7 }, [other, tail]), true)
  assert.equal(isTailFrameLinked({ first_frame_image_id: 8 }, [other, tail]), false)
  assert.equal(isTailFrameLinked({ first_frame_image_id: null }, [tail]), false)
  assert.equal(isTailFrameLinked({ first_frame_image_id: 7 }, undefined), false)
})

const slots = [
  { kind: 'scene', name: 'Bãi cỏ', url: 'canh' },
  { kind: 'character', name: 'Dế Mèn', url: 'men' },
  { kind: 'prop', name: 'Hang nông', url: 'hang' },
]

test('chưa nối: chỉ gửi ảnh tham chiếu, không ảnh nào bị coi là khung đầu', () => {
  assert.deepEqual(omniVideoInput({ slots, prompt: '@ảnh2 ở @ảnh1', tailUrl: '' }), {
    prompt: '@ảnh2 ở @ảnh1',
    images: { image_url: undefined, first_frame_url: undefined, last_frame_url: undefined, reference_image_urls: ['canh', 'men', 'hang'] },
  })
  assert.equal(omniVideoInput({ slots: [], prompt: 'P', tailUrl: '' }).images.reference_image_urls, undefined)
})

test('đã nối: khung cuối cảnh trước là khung đầu và là ảnh duy nhất gửi đi', () => {
  for (const s of [slots, []]) {
    assert.deepEqual(omniVideoInput({ slots: s, prompt: 'P', tailUrl: 'khung' }).images, {
      image_url: 'khung', first_frame_url: 'khung', last_frame_url: undefined, reference_image_urls: undefined,
    })
  }
})

test('đã nối: prompt gọi tên thay cho số ảnh không còn được gửi', () => {
  const linked = (prompt) => omniVideoInput({ slots, prompt, tailUrl: 'khung' }).prompt
  assert.equal(
    linked('Ánh sáng lấy @ảnh1 làm tham chiếu. @ảnh2 giọng oang oang, trước cửa <IMAGE_3>, @ảnh9 đứng xa'),
    'Ánh sáng lấy khung hình đầu làm tham chiếu. Dế Mèn giọng oang oang, trước cửa Hang nông, đứng xa'
  )
  assert.equal(linked('Dế Mèn @ảnh2 bước ra, Dế Mèn (@ảnh2) cười'), 'Dế Mèn bước ra, Dế Mèn (Dế Mèn) cười')
})

test('ảnh trùng chỉ gửi một lần và số ảnh trong prompt đổi theo danh sách gửi đi', () => {
  assert.deepEqual(
    uniqueOmniRefs(['hangMen', 'men', 'choat', 'hangMen', 'hangChoat'], 'như @ảnh4 , méo như @ảnh5; <IMAGE_5> @ảnh2'),
    { refs: ['hangMen', 'men', 'choat', 'hangChoat'], prompt: 'như @ảnh1 , méo như @ảnh4; <IMAGE_4> @ảnh2' }
  )
})

test('không có ảnh trùng thì prompt giữ nguyên', () => {
  assert.deepEqual(uniqueOmniRefs(['a', 'b'], '@ảnh1 và @ảnh2'), { refs: ['a', 'b'], prompt: '@ảnh1 và @ảnh2' })
})

test('bỏ chỗ nhắc tới ảnh không được gửi', () => {
  const urls = Array.from({ length: 12 }, (_, i) => `u${i + 1}`)
  const { refs, prompt } = uniqueOmniRefs(urls, '@ảnh10 rồi @ảnh11 rồi @ảnh30 hết')
  assert.equal(refs.length, 10)
  assert.equal(prompt, '@ảnh10 rồi rồi hết')
})

test('chưa có ảnh nào thì giữ prompt viết sẵn', () => {
  assert.deepEqual(uniqueOmniRefs([], 'nhìn @ảnh1'), { refs: [], prompt: 'nhìn @ảnh1' })
})
