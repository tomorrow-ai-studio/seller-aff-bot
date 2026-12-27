async function call(action, body = {}, provider = 'chatgpt') {
  const response = await fetch('/api/v1/' + provider + '/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const payload = await response.json()
  if (!response.ok || payload.success === false) {
    throw new Error(payload.error?.message || 'Không kết nối được ChatGPT.')
  }
  return payload.data
}

export const chatgptAPI = {
  status: () => call('status'),
  textProvider: () => call('text-provider'),
  selectTextProvider: (source, model) => call('select-text-provider', { source, model }),
  start: (newAccount) => call('sign-in', { newAccount }),
  models: () => call('models'),
  select: (model) => call('model', { model }),
  submitCallback: (url) => call('callback', { url }),
  cancel: () => call('cancel'),
  signOut: () => call('sign-out'),
}

export const claudeConnectionAPI = {
  status: () => call('status', {}, 'claude'),
  login: () => call('login', {}, 'claude'),
  submit: (code) => call('login/code', { code }, 'claude'),
  cancel: () => call('login/cancel', {}, 'claude'),
}
