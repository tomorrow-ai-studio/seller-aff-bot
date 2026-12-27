import request from '@/utils/request'

export const productAPI = {
  list: () => request.get('/products'),
  add: (links) => request.post('/products', { links }),
  source: () => request.get('/products/source'),
  saveKey: (key) => request.put('/products/source', { key }),
  get: (id) => request.get(`/products/${id}`),
  update: (id, body) => request.put(`/products/${id}`, body),
  remove: (id) => request.delete(`/products/${id}`),
  retry: (id) => request.post(`/products/${id}/retry`),
  manual: (id) => request.post(`/products/${id}/manual`),
  analyze: (id) => request.post(`/products/${id}/analyze`),
  approve: (id) => request.post(`/products/${id}/approve`),
  scripts: (id) => request.get(`/products/${id}/scripts`),
  writeScripts: (ids, count, length) => request.post('/products/scripts', { product_ids: ids, count, length }),
  updateScript: (id, body) => request.put(`/products/scripts/${id}`, body),
  rewriteScript: (id, note, length) => request.post(`/products/scripts/${id}/rewrite`, { note, length }),
  approveScript: (id) => request.post(`/products/scripts/${id}/approve`),
  reviseScript: (id, body) => request.post(`/products/scripts/${id}/revise`, body),
  savePrompt: (id, body) => request.put(`/products/scripts/${id}/prompt`, body),
  resetPrompt: (id) => request.delete(`/products/scripts/${id}/prompt`),
  removeScript: (id) => request.delete(`/products/scripts/${id}`),
  media: (product) => request.get('/products/media', { params: product ? { product } : {} }),
  setParallel: (parallel) => request.put('/products/media', { parallel }),
  runMedia: (body) => request.post('/products/media/run', body),
  stopMedia: (scriptIds) => request.post('/products/media/stop', { script_ids: scriptIds }),
  setPresenter: (appearance) => request.put('/products/media/presenter', { appearance }),
  uploadPresenter: (file) => {
    const form = new FormData()
    form.append('file', file)
    return request.post('/products/media/presenter/image', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  uploadSample: (file) => {
    const form = new FormData()
    form.append('file', file)
    return request.post('/products/media/presenter/sample', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  hairPresets: () => request.get('/products/media/presenter/hair'),
  savePresenter: (body) => request.post('/products/media/presenter/library', body),
  usePresenter: (id) => request.put(`/products/media/presenter/library/${id}`),
  redoMedia: (id, body) => request.post(`/products/media/${id}/redo`, body),
  exportVideos: (scriptIds) => request.post('/products/exports', { script_ids: scriptIds }),
  setExport: (body) => request.put('/products/exports', body),
  uploadMusic: (file) => {
    const form = new FormData()
    form.append('file', file)
    return request.post('/products/exports/music', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  removeMusic: () => request.delete('/products/exports/music'),
  stopExports: (scriptIds) => request.post('/products/exports/stop', { script_ids: scriptIds }),
  check: (id) => request.post(`/products/scripts/${id}/check`),
  setLabel: (id, on) => request.put(`/products/scripts/${id}/label`, { on }),
  writeCaption: (id) => request.post(`/products/scripts/${id}/caption`),
  saveCaption: (id, text) => request.put(`/products/scripts/${id}/caption`, { text }),
  addPost: (id, body) => request.post(`/products/scripts/${id}/posts`, body),
  removePost: (id, post) => request.delete(`/products/scripts/${id}/posts/${post}`),
  evidenceUrl: (id) => `/api/v1/products/scripts/${id}/evidence`,
  upload: (id, files) => {
    const form = new FormData()
    for (const file of files) form.append('files', file)
    return request.post(`/products/${id}/images`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
}
