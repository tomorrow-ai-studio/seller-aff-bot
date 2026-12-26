/** Phiên đăng nhập hết hạn thì về trang đăng nhập, xong quay lại đúng trang đang mở. */
let leaving = false

export function goToLogin(win) {
  if (leaving) return
  leaving = true
  const { pathname, search, hash } = win.location
  win.location.assign('/login?next=' + encodeURIComponent(pathname + search + hash))
}

/** Những chỗ gọi fetch trực tiếp, không đi qua utils/request.js */
export function watchLogin(win) {
  const original = win.fetch.bind(win)
  win.fetch = async (...args) => {
    const response = await original(...args)
    if (response.headers.get('X-Login-Required')) goToLogin(win)
    return response
  }
}
