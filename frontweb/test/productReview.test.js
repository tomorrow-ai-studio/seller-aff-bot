import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleFact, openConflicts, pickImage, isBusy, needsScript, scriptSummary, mediaSummary, productLink, promptSlots, chosenScript, shotPart, SCRIPT_LENGTHS, savedLength } from '../src/utils/productReview.js'

const facts = [{ text: '356 tờ', group: 'số tờ', use: false }, { text: '368 tờ', group: 'số tờ', use: true }, { text: 'Mềm', group: '', use: true }]

test('chọn một ý mâu thuẫn thì tắt ý kia, không đụng ý khác', () => {
  assert.deepEqual(toggleFact(facts, facts[0], true).map((f) => f.use), [true, false, true])
})
test('bấm sản phẩm đã duyệt vào thẳng phần làm video, chờ duyệt thì vào duyệt', () => {
  const to = (status) => productLink({ id: 3, status })
  assert.equal(to('approved'), '/anh-video?sp=3')
  assert.equal(to('review'), '/san-pham/3')
  for (const s of ['queued', 'reading', 'error']) assert.equal(to(s), '')
})
test('báo chỗ mâu thuẫn chưa chốt', () => {
  assert.deepEqual(openConflicts(facts), [])
  assert.deepEqual(openConflicts(toggleFact(facts, facts[1], false)), ['số tờ'])
})
test('bỏ ảnh chính thì ảnh đang dùng khác lên thay', () => {
  const images = [{ path: 'a', use: true, main: true }, { path: 'b', use: false, main: false }, { path: 'c', use: true, main: false }]
  assert.deepEqual(pickImage(images, 'a', { use: false }).map((x) => x.main), [false, false, true])
  assert.deepEqual(pickImage(images, 'b', { main: true }).map((x) => [x.use, x.main]), [[true, false], [true, true], [true, false]])
})
test('biết khi nào cần hỏi lại máy chủ', () => {
  assert.equal(isBusy({ status: 'review', ai_status: 'running' }), true)
  assert.equal(isBusy({ status: 'error', ai_status: '' }), false)
})

test('kịch bản: còn đang viết thì hỏi lại máy chủ, chỉ duyệt lô các bản không vướng', () => {
  const p = (scripts, status = 'approved') => ({ status, ai_status: '', scripts })
  assert.equal(isBusy(p([{ status: 'writing' }])), true)
  assert.equal(isBusy(p([{ status: 'review' }])), false)
  assert.equal(needsScript(p([]), 1), true)
  assert.equal(needsScript(p([], 'review'), 1), false)
  assert.equal(needsScript(p([{ status: 'review' }]), 1), false)
  assert.equal(needsScript(p([{ status: 'review' }]), 2), true)
  assert.equal(needsScript(p([{ status: 'error' }]), 1), true)
  const mixed = [{ id: 1, status: 'review', problem_count: 0 }, { id: 2, status: 'review', problem_count: 1 }, { id: 3, status: 'approved', problem_count: 0 }]
  assert.equal(scriptSummary(mixed), '1 kịch bản đã duyệt, 1 kịch bản chờ duyệt, 1 kịch bản cần sửa')
})

test('video: nói rõ số việc sẽ tạo và cộng tiến độ', () => {
  const done = { done: true, busy: false, error: false }
  const error = { done: false, busy: false, error: true }
  assert.equal(mediaSummary([{ media: done }, { media: error }, { media: null }]), '1 video, 1 video lỗi')
  assert.equal(mediaSummary([{ media: { ...error, error: false } }]), '')
  assert.equal(mediaSummary([{ media: done, posted: 2 }, { media: null, posted: 0 }]), '1 video, đã đăng 2 lần')
  assert.equal(isBusy({ status: 'approved', ai_status: '', scripts: [{ status: 'approved', media: { busy: true } }] }), true)
})

test('ảnh kèm mô tả video: đánh số theo đúng thứ tự gửi, người dẫn dùng ảnh hiện tại', () => {
  assert.deepEqual(promptSlots(['nguoi-dan', 'a.webp', 'b.webp'], 'mat.jpg'), [
    { index: 1, kind: 'character', name: 'Người dẫn', thumbUrl: '/static/mat.jpg' },
    { index: 2, kind: 'prop', name: 'Ảnh sản phẩm 1', thumbUrl: '/static/a.webp' },
    { index: 3, kind: 'prop', name: 'Ảnh sản phẩm 2', thumbUrl: '/static/b.webp' },
  ])
  assert.equal(promptSlots(['nguoi-dan'])[0].thumbUrl, '')
  assert.deepEqual(promptSlots(), [])
})

test('trang làm video theo đúng kịch bản đã chọn', () => {
  const list = [{ id: 5, status: 'review' }, { id: 6, status: 'approved' }, { id: 7, status: 'approved' }]
  assert.equal(chosenScript(list, '7'), 7)
  assert.equal(chosenScript(list, '5'), 5)
  assert.equal(chosenScript(list, undefined), 6)
  assert.equal(chosenScript(list, '99'), 6)
  assert.equal(chosenScript([], '7'), null)
})

test('chia ba phần: mở đầu, mô tả, chốt đơn', () => {
  assert.deepEqual([0, 1, 4, 5].map((i) => shotPart(i, 6)), ['Mở đầu (hook)', 'Mô tả', 'Mô tả', 'Chốt đơn'])
})

test('thời lượng video: ba mức, nhớ mức chọn lần trước, giá trị lạ thì về 12–15 giây', () => {
  assert.deepEqual(SCRIPT_LENGTHS.map((x) => [x.value, x.label]), [[15, '12–15 giây'], [20, '18–22 giây'], [30, '26–30 giây']])
  assert.equal(savedLength('30'), 30)
  for (const x of [null, '', '99', 'abc']) assert.equal(savedLength(x), 15)
})
