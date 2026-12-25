import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { productAPI } from '@/api/products'
import { pickImage } from '@/utils/productReview'

/** Một sản phẩm đang mở, dùng chung cho các bước để ảnh và thông tin luôn khớp nhau; changed chạy sau mỗi lần lưu xong */
export function useProduct(id, changed) {
  const product = ref(null)
  const failed = ref(false)
  const uploading = ref(false)
  const locked = computed(() => product.value?.ai_status === 'running')

  let timer = null
  let closed = false
  let factKey = 0
  function show(p) {
    if (closed) return
    product.value = { ...p, facts: p.facts.map((f) => ({ ...f, key: ++factKey })) }
    clearTimeout(timer)
    if (p.ai_status === 'running') timer = setTimeout(load, 2000)
  }
  async function load() {
    try {
      const p = await productAPI.get(id)
      const waiting = locked.value
      if (p.ai_status === 'running' && waiting) timer = setTimeout(load, 2000)
      else {
        show(p)
        if (waiting) changed()
      }
    } catch (_) {
      if (!product.value) failed.value = true
      else if (!closed) timer = setTimeout(load, 5000)
    }
  }
  onBeforeUnmount(() => { closed = true; clearTimeout(timer) })

  // Lưu lần lượt để lần sửa sau không bị lần trước ghi đè
  let saving = Promise.resolve()
  let unsaved = {}
  function save(body) {
    unsaved = { ...unsaved, ...body }
    const job = saving.then(async () => {
      const sent = unsaved
      if (!Object.keys(sent).length) return
      unsaved = {}
      try {
        const saved = await productAPI.update(id, sent)
        // Thông tin vừa thêm nhận mã từ máy chủ thì kịch bản mới dẫn được
        for (const f of product.value.facts) if (!f.id) f.id = saved?.facts?.find((x) => x.text === f.text.trim())?.id
      } catch (e) {
        unsaved = { ...sent, ...unsaved }
        throw e
      }
      if (!closed) changed()
    })
    saving = job.catch(() => {})
    job.catch(() => {}) // request đã báo lỗi; phần chưa lưu được gửi lại ở lần sau
    return job
  }

  function setImage(x, change) {
    const images = pickImage(product.value.images, x.path, change)
    if (product.value.status === 'approved' && !images.some((i) => i.use)) return ElMessage.warning('Hãy giữ ít nhất một ảnh sản phẩm')
    product.value.images = images
    save({ images })
  }
  function setFacts(facts) {
    product.value.facts = facts
    save({ facts: facts.map(({ id: factId, text, use }) => ({ id: factId, text, use })) })
  }
  function addFact() {
    product.value.facts.push({ key: ++factKey, text: '', quote: '', source: 'Bạn nhập', group: '', use: true })
  }

  async function upload(files) {
    uploading.value = true
    try {
      await save({})
      show(await productAPI.upload(id, files))
      changed()
    } catch (_) { /* request đã báo lỗi */ } finally {
      uploading.value = false
    }
  }
  async function analyze() {
    try {
      await save({})
      show(await productAPI.analyze(id))
    } catch (_) { /* request đã báo lỗi */ }
  }
  async function approve() {
    await save({})
    show(await productAPI.approve(id))
    changed()
  }

  return reactive({ product, failed, uploading, locked, load, save, setImage, setFacts, addFact, upload, analyze, approve })
}
