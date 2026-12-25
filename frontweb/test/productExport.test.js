import test from 'node:test'
import assert from 'node:assert/strict'
import { staticUrl, exportLabel, exportPercent, isExporting, needsExport, downloadName, finalPath, finalStatus } from '../src/utils/productExport.js'

test('mã hoá từng đoạn đường dẫn, giữ nguyên dấu gạch chéo', () => {
  assert.equal(staticUrl('products/[12] Khăn #1.mp4'), '/static/products/%5B12%5D%20Kh%C4%83n%20%231.mp4')
  assert.equal(staticUrl('/a/b.mp4'), '/static/a/b.mp4')
})

test('nhãn trạng thái bản xuất', () => {
  assert.equal(exportLabel(null), 'Chưa xuất')
  assert.equal(exportLabel({ status: 'queued', stale: true }), 'Đang chờ xuất')
  assert.equal(exportLabel({ status: 'running', percent: 45.4 }), 'Đang xuất 45%')
  assert.equal(exportLabel({ status: 'done' }), 'Đã xong')
  assert.equal(exportLabel({ status: 'done', stale: true }), 'Bản cũ')
  assert.equal(exportLabel({ status: 'error', stale: true }), 'Chưa xuất được')
  assert.deepEqual([undefined, -5, 140].map((percent) => exportPercent({ percent })), [0, 0, 100])
})

test('chỉ xuất kịch bản đã có video mà chưa xuất, xuất lỗi hoặc bản xuất đã cũ', () => {
  const need = (e, path = 'a.mp4') => needsExport({ video: { path }, export: e })
  assert.equal(needsExport({ video: null, export: null }), false)
  assert.equal(need(null, ''), false)
  assert.equal(need(null), true)
  assert.equal(need({ status: 'error' }), true)
  assert.equal(need({ status: 'done', stale: true }), true)
  assert.equal(need({ status: 'done', stale: false }), false)
  assert.equal(need({ status: 'running', stale: true }), false)
  assert.equal(isExporting(null), false)
})

test('tên tệp tải về đọc được và hợp lệ trên máy', () => {
  assert.equal(downloadName('Khăn giấy: mềm / dai?', 'x/y.mp4'), 'Khăn giấy mềm dai.mp4')
  assert.equal(downloadName(' ...', 'y'), 'Video.mp4')
  assert.equal(downloadName('Ă'.repeat(200)), 'Ă'.repeat(80) + '.mp4')
})

test('một ô video: ưu tiên bản đã xuất, xuất hỏng thì vẫn xem được video vừa tạo', () => {
  const video = { status: 'done', path: 'goc.mp4' }
  assert.equal(finalPath({ video: null, export: null }), '')
  assert.equal(finalPath({ video, export: null }), 'goc.mp4')
  assert.equal(finalPath({ video, export: { status: 'done', path: 'cuoi.mp4' } }), 'cuoi.mp4')
  assert.equal(finalPath({ video, export: { status: 'running', path: 'cuoi.mp4' } }), 'cuoi.mp4')
  assert.equal(finalPath({ video, export: { status: 'error', path: 'cuoi.mp4' } }), 'goc.mp4')
})

test('một trạng thái cho cả tạo và xuất', () => {
  const label = (video, e = null) => finalStatus({ video, export: e }).label
  const video = { status: 'done', path: 'goc.mp4' }
  assert.equal(label(null), 'Chưa có')
  assert.equal(label({ status: 'running', path: 'goc.mp4' }, { status: 'done' }), 'Đang tạo')
  assert.equal(label({ status: 'error' }), 'Chưa tạo được')
  assert.equal(label(video), 'Chưa xuất')
  assert.equal(label(video, { status: 'running', percent: 40 }), 'Đang xuất 40%')
  assert.equal(label(video, { status: 'done' }), 'Đã xong')
  assert.equal(label({ ...video, stale: true }, { status: 'done' }), 'Bản cũ')
  assert.equal(finalStatus({ video, export: { status: 'done', stale: true } }).kind, 'stale')
})
