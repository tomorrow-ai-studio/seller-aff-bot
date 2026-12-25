import test from 'node:test'
import assert from 'node:assert/strict'
import { blockedText, canCheck, checkButton, checkIssues, checkMessages, isChecking, issueText, similarLink } from '../src/utils/productCheck.js'

const none = { status: '', error_msg: '', issues: null, stale: false }
const texts = (c) => checkMessages({ ...none, ...c }).map((x) => x.text).join(' ')

test('chỉ hiện khi đã có video và video không đang tạo lại', () => {
  assert.equal(canCheck({ check: none, video: null }), false)
  assert.equal(canCheck({ check: none, video: { status: 'error', path: '' } }), false)
  assert.equal(canCheck({ check: none, video: { status: 'running', path: 'a.mp4' } }), false)
  assert.equal(canCheck({ check: none, video: { status: 'done', path: 'a.mp4' } }), true)
  assert.equal(canCheck({ video: { status: 'done', path: 'a.mp4' } }), false)
})

test('chữ trên nút theo việc đã có kết quả hay chưa', () => {
  assert.equal(checkButton(none), 'Kiểm tra với ảnh sản phẩm')
  assert.equal(checkButton({ ...none, status: 'error' }), 'Kiểm tra với ảnh sản phẩm')
  assert.equal(checkButton({ ...none, issues: [] }), 'Kiểm tra lại')
  assert.equal(checkButton({ ...none, stale: true }), 'Kiểm tra lại')
})

test('chưa kiểm tra khác với không thấy lỗi, và không nói chắc là đạt', () => {
  assert.deepEqual(checkMessages(none), [])
  assert.match(texts({ status: 'done', issues: [] }), /không thấy sai lệch.*tự xem lại/)
  assert.match(texts({ status: 'done', issues: [{ shot: 1, text: 'Sai màu' }] }), /1 chỗ cần xem lại/)
})

test('đang kiểm tra lại thì ẩn kết quả trước', () => {
  const c = { ...none, status: 'running', issues: [{ shot: 1, text: 'Sai màu' }] }
  assert.equal(isChecking(c), true)
  assert.deepEqual(checkIssues(c), [])
  assert.equal(texts(c), 'Đang so video với ảnh sản phẩm')
  assert.equal(texts({ status: 'queued' }), 'Đang chờ kiểm tra')
})

test('báo lỗi kiểm tra và kết quả của video cũ', () => {
  assert.match(texts({ status: 'error', error_msg: 'Mất mạng' }), /Chưa kiểm tra được\. Mất mạng/)
  assert.match(texts({ status: 'done', stale: true }), /video cũ/)
  assert.deepEqual(checkIssues({ ...none, status: 'done', stale: true }), [])
})

test('lỗi kèm số cảnh nếu biết, liên kết tới đúng kịch bản giống', () => {
  assert.equal(issueText({ shot: 2, text: 'Sai màu nắp' }), 'Cảnh 2: Sai màu nắp')
  assert.equal(issueText({ shot: null, text: 'Sai màu nắp' }), 'Sai màu nắp')
  assert.equal(similarLink({ id: 7, product_id: 3 }), '/san-pham/3/kich-ban?kb=7')
})

test('đọc được câu báo nhân vật bị cấm ở cả hai chỗ', () => {
  assert.equal(blockedText({ blocked: 'Có bác sĩ' }), 'Có bác sĩ')
  assert.equal(blockedText({ blocked: '' }), '')
})
