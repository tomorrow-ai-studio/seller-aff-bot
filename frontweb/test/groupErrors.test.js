import test from 'node:test'
import assert from 'node:assert/strict'
import { groupErrors } from '../src/utils/groupErrors.js'

function setup() {
  const calls = []
  const message = { error: (o) => calls.push(o) }
  groupErrors(message)
  return { message, calls }
}

test('lỗi chỉ khác mã yêu cầu thì gộp thành một nội dung', () => {
  const { message, calls } = setup()
  message.error('video queue is full (request id: 20261223A)')
  message.error('video queue is full (request id: 20261223B)')
  assert.deepEqual(calls[0], { message: 'video queue is full', grouping: true })
  assert.deepEqual(calls[1], calls[0])
})

test('dạng tham số đối tượng vẫn giữ tuỳ chọn khác', () => {
  const { message, calls } = setup()
  message.error({ message: 'Lỗi', duration: 0 })
  assert.deepEqual(calls[0], { message: 'Lỗi', duration: 0, grouping: true })
})
