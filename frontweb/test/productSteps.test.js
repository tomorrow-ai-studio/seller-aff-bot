import test from 'node:test'
import assert from 'node:assert/strict'
import { productSteps } from '../src/utils/productSteps.js'

const status = (x) => productSteps(x).map((s) => s.status)
const product = { status: 'approved', images: [{ use: true }] }
const board = (s = {}) => ({
  presenter: { item: { status: 'done', path: 'a.jpg' } },
  choices: [{ id: 1, status: 'approved' }, { id: 6, status: 'review' }],
  scripts: [{ script: { id: 1 }, video: { status: 'done', path: 'v.mp4' }, export: { status: 'done', path: 'x.mp4' }, ...s }],
})

test('chưa có dữ liệu thì mọi bước đều chưa làm', () => {
  assert.deepEqual(status({}), Array(6).fill('pending'))
})

test('làm đủ thì mọi bước đều xong', () => {
  assert.deepEqual(status({ product, board: board() }), Array(6).fill('done'))
})

test('trạng thái theo đúng kịch bản đang chọn', () => {
  assert.deepEqual(status({ product, board: board(), script: 6 }), ['done', 'partial', 'done', 'done', 'pending', 'pending'])
  assert.equal(status({ product, board: { ...board(), choices: [{ id: 1, status: 'writing' }] } })[1], 'generating')
})

test('đang chạy, bản cũ và lỗi được báo riêng', () => {
  assert.deepEqual(status({ product, board: board({ video: { status: 'running' }, export: null }) }).slice(4), ['generating', 'pending'])
  assert.deepEqual(status({ product, board: board({ export: { status: 'done', stale: true } }) }).slice(4), ['done', 'partial'])
  assert.deepEqual(status({ product, board: board({ video: { status: 'done', path: 'v.mp4', stale: true } }) }).slice(4), ['partial', 'partial'])
  assert.equal(status({ product, board: board({ video: { status: 'error' }, export: null }) })[4], 'partial')
})
