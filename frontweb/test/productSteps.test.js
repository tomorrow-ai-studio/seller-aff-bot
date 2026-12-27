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
  assert.deepEqual(status({}), Array(7).fill('pending'))
})

test('làm đủ thì mọi bước đều xong', () => {
  assert.deepEqual(status({ product, board: board({ post: { posts: [{ current: true }], blocks: [] } }) }), Array(7).fill('done'))
})

test('trạng thái theo đúng kịch bản đang chọn', () => {
  assert.deepEqual(status({ product, board: board(), script: 6 }), ['done', 'partial', 'done', 'done', 'pending', 'pending', 'pending'])
  assert.equal(status({ product, board: { ...board(), choices: [{ id: 1, status: 'writing' }] } })[1], 'generating')
})

test('đang chạy, bản cũ và lỗi được báo riêng', () => {
  assert.deepEqual(status({ product, board: board({ video: { status: 'running' }, export: null }) }).slice(4, 6), ['generating', 'pending'])
  assert.deepEqual(status({ product, board: board({ export: { status: 'done', stale: true } }) }).slice(4, 6), ['done', 'partial'])
  assert.deepEqual(status({ product, board: board({ video: { status: 'done', path: 'v.mp4', stale: true } }) }).slice(4, 6), ['partial', 'partial'])
  assert.equal(status({ product, board: board({ video: { status: 'error' }, export: null }) })[4], 'partial')
})

test('bước Đăng: xong khi đúng video này đã ghi link, còn điều kiện thì nhắc', () => {
  const of = (post, s = {}) => status({ product, board: board({ post: { status: '', posts: [], blocks: [], ...post }, ...s }) })[6]
  assert.equal(of({}), 'pending')
  assert.equal(of({ posts: [{ current: false }] }), 'pending')
  assert.equal(of({ blocks: [{}] }), 'partial')
  assert.equal(of({ blocks: [{}] }, { export: null }), 'pending') // chưa xuất thì chưa tới bước này
  assert.equal(of({ status: 'running' }), 'generating')
})
