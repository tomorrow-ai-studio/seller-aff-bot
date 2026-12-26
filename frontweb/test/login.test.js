import assert from 'node:assert/strict'
import test from 'node:test'
import { watchLogin } from '../src/utils/login.js'
import { assetImageUrl, ownStaticUrl } from '../src/utils/mediaUrl.js'

test('hết phiên thì về trang đăng nhập đúng một lần, nhớ trang đang mở', async () => {
  const went = []
  let headers = {}
  const win = {
    location: { pathname: '/film/3', search: '?a=1', hash: '#b', assign: (u) => went.push(u) },
    fetch: async () => new Response('{}', { status: 401, headers }),
  }
  watchLogin(win)
  await win.fetch('/api/v1/x')
  assert.deepEqual(went, [], '401 từ nơi khác thì không chuyển trang')
  headers = { 'X-Login-Required': '1' }
  await Promise.all([win.fetch('/api/v1/x'), win.fetch('/api/v1/y')])
  assert.deepEqual(went, ['/login?next=' + encodeURIComponent('/film/3?a=1#b')])
})

test('file của app dùng địa chỉ trang đang mở, link ngoài giữ nguyên', () => {
  assert.equal(assetImageUrl({ image_url: 'http://localhost:5680/static/a.png' }), '/static/a.png')
  assert.equal(ownStaticUrl('https://cdn.example/static/a.png'), 'https://cdn.example/static/a.png')
  assert.equal(ownStaticUrl(undefined), '')
})
