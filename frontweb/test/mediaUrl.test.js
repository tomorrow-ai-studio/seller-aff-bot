import test from 'node:test'
import assert from 'node:assert/strict'
import { assetImageUrl } from '../src/utils/mediaUrl.js'

test('phân cảnh đã có video thì ảnh vẫn lấy từ image_url', () => {
  const sb = { local_path: 'projects/a/videos/vg_img_1.mp4', image_url: '/static/projects/a/images/ig.jpg' }
  assert.equal(assetImageUrl(sb), '/static/projects/a/images/ig.jpg')
})

test('local_path là ảnh thì được ưu tiên như cũ', () => {
  assert.equal(assetImageUrl({ local_path: '/projects/a/b.png', image_url: 'http://x/y.png' }), '/static/projects/a/b.png')
})
