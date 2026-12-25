async function call(action, body = {}) {
  const response = await fetch('/api/v1/claude/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const payload = await response.json()
  if (!response.ok || payload.success === false) {
    throw new Error(payload.error?.message || 'Không kết nối được Claude.')
  }
  return payload.data
}

export const claudeAPI = {
  status: () => call('status'),
  enable: (model) => call('enable', { model }),
  disable: () => call('disable'),
  login: () => call('login'),
  submitCode: (code) => call('login/code', { code }),
  cancelLogin: () => call('login/cancel'),
}
