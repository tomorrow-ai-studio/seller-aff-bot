import test from 'node:test'
import assert from 'node:assert/strict'
import { accountIn, canShareVideo, localInput, postedText, shareFile, shareLabel } from '../src/utils/productPost.js'

test('chỉ hiện nút chia sẻ khi trình duyệt gửi được tệp video', () => {
  assert.equal(canShareVideo({}), false)
  assert.equal(canShareVideo({ canShare: () => false }), false)
  assert.equal(canShareVideo({ canShare: () => { throw new TypeError('x') } }), false)
  assert.equal(canShareVideo({ canShare: ({ files }) => files[0].type === 'video/mp4' }), true)
})

test('chia sẻ: xong, tự đóng, cần bấm lại và lỗi thật là bốn việc khác nhau', async () => {
  const nav = (name) => ({ share: async () => { if (name) throw Object.assign(new Error(name), { name }) } })
  assert.equal(await shareFile({}, nav()), 'done')
  assert.equal(await shareFile({}, nav('AbortError')), 'closed')
  assert.equal(await shareFile({}, nav('NotAllowedError')), 'again')
  await assert.rejects(shareFile({}, nav('DataError')), /DataError/)
})

test('chữ trên nút theo việc tải video', () => {
  assert.equal(shareLabel({}), 'Chia sẻ sang TikTok')
  assert.equal(shareLabel({ loading: true }), 'Đang tải video')
  assert.match(shareLabel({ ready: true }), /bấm để chia sẻ/)
})

test('tài khoản lấy từ link đầy đủ, link rút gọn thì để trống', () => {
  assert.equal(accountIn('https://www.tiktok.com/@nha.dep/video/1?x=1'), 'nha.dep')
  assert.equal(accountIn('https://vt.tiktok.com/ZS1/'), '')
})

test('giờ theo máy người dùng, video cũ được ghi rõ', () => {
  assert.equal(localInput(new Date(2026, 0, 5, 7, 3)), '2026-01-05T07:03')
  assert.match(postedText({ posted_at: '2026-01-05T00:00:00Z', account: 'a', current: false }), /@a \(bản video cũ\)$/)
})
