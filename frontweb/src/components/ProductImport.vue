<template>
  <section class="product-import">
    <h2 class="title">Sản phẩm TikTok Shop</h2>
    <el-input
      v-model="links"
      type="textarea"
      :autosize="{ minRows: 2, maxRows: 10 }"
      aria-label="Link sản phẩm TikTok Shop"
      placeholder="Dán link sản phẩm, mỗi dòng một link. Ví dụ: https://shop.tiktok.com/vn/pdp/1736191204289906030"
    />
    <p v-if="hasKey === false" class="note">Chưa có khóa ReefAPI để lấy sản phẩm. <el-button link type="primary" @click="emit('open-config')">Mở Cấu hình AI</el-button></p>
    <div class="toolbar">
      <el-button type="primary" :loading="adding" :disabled="!links.trim()" @click="add">Lấy sản phẩm</el-button>
      <el-button v-if="ready.length > 1" :loading="approving" @click="approveAll">Duyệt cả {{ ready.length }} sản phẩm</el-button>
      <template v-if="unwritten.length">
        <LengthSelect v-model="length" />
        <el-select v-model="count" class="count" aria-label="Số kịch bản mỗi sản phẩm">
          <el-option v-for="n in 3" :key="n" :value="n" :label="`${n} bản mỗi sản phẩm`" />
        </el-select>
        <el-button :loading="writing" @click="write(unwritten)">Viết kịch bản cho {{ unwritten.length }} sản phẩm</el-button>
      </template>
    </div>

    <ul v-if="items.length" class="list">
      <li v-for="p in items" :key="p.id" class="row" :class="{ open: productLink(p) }">
        <img v-if="p.thumbnail" class="thumb" :src="'/static/' + p.thumbnail" alt="" />
        <span v-else class="thumb"></span>
        <div class="body">
          <router-link v-if="productLink(p)" :to="productLink(p)" class="name link">{{ p.title || p.url }}</router-link>
          <div v-else class="name">{{ p.title || p.url }}</div>
          <div class="meta">
            <span class="status" :class="'status--' + p.status"><BusyIcon v-if="p.status === 'reading' || (p.status === 'queued' && !p.error_msg)" />{{ PRODUCT_STATUS[p.status] }}</span>
            <span v-if="p.ai_status === 'running'"><BusyIcon />AI đang xem</span>
            <span v-if="p.image_count">{{ p.image_count }} ảnh</span>
            <span v-if="p.price">{{ p.price }}</span>
            <span v-if="p.scripts?.length"><BusyIcon v-if="p.scripts.some(isWriting)" />{{ scriptSummary(p.scripts) }}</span>
            <span v-if="mediaSummary(p.scripts)"><BusyIcon v-if="p.scripts.some((s) => s.media?.busy)" />{{ mediaSummary(p.scripts) }}</span>
          </div>
          <p v-if="p.error_msg" class="note">{{ p.error_msg }}</p>
        </div>
        <div class="actions">
          <el-button v-if="p.status === 'queued' && p.error_msg" @click="act(() => productAPI.retry(p.id))">Thử lại</el-button>
          <template v-if="p.status === 'error'">
            <el-button @click="act(() => productAPI.retry(p.id))">Thử lại</el-button>
            <el-button @click="enterManually(p)">Nhập tay</el-button>
          </template>
          <el-button v-if="p.status === 'review'" type="primary" @click="$router.push('/san-pham/' + p.id)">Duyệt</el-button>
          <el-button v-if="p.status === 'approved'" type="primary" @click="$router.push(productLink(p))">Làm video</el-button>
          <el-button text type="danger" @click="remove(p)">Gỡ</el-button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { productAPI } from '@/api/products'
import BusyIcon from '@/components/BusyIcon.vue'
import LengthSelect from '@/components/LengthSelect.vue'
import { PRODUCT_STATUS, isBusy, isWriting, mediaSummary, needsScript, productLink, savedLength, scriptSummary } from '@/utils/productReview'

const emit = defineEmits(['approved', 'loaded', 'open-config'])
const router = useRouter()
const links = ref('')
const items = ref([])
const adding = ref(false)
const approving = ref(false)
const hasKey = ref(null)
const ready = computed(() => items.value.filter((p) => p.status === 'review' && p.ai_status !== 'running' && p.image_count && p.fact_count))
const count = ref(1)
const length = ref(savedLength(localStorage.getItem('product-script-length')))
watch(length, (v) => localStorage.setItem('product-script-length', v))
const writing = ref(false)
const unwritten = computed(() => items.value.filter((p) => needsScript(p, count.value)))

let timer = null
let closed = false
async function load() {
  clearTimeout(timer)
  try {
    items.value = await productAPI.list()
    emit('loaded', items.value)
  } catch (_) {
    return // lỗi đã hiện ở request; không hỏi lại liên tục
  }
  clearTimeout(timer)
  if (!closed && items.value.some(isBusy)) timer = setTimeout(load, 2000)
}
function refresh() {
  load()
  productAPI.source().then((r) => { hasKey.value = r.has_key }).catch(() => {})
}
onMounted(refresh)
defineExpose({ refresh })
onBeforeUnmount(() => { closed = true; clearTimeout(timer) })

async function act(fn) {
  try { await fn() } catch (_) { /* request đã báo lỗi */ }
  await load()
}

async function add() {
  adding.value = true
  try {
    const r = await productAPI.add(links.value)
    links.value = r.invalid.join('\n')
    if (r.added) ElMessage.success(`Đã thêm ${r.added} sản phẩm`)
    if (r.duplicated) ElMessage.info(`${r.duplicated} sản phẩm đã có sẵn`)
    if (r.invalid.length) ElMessage.warning(`${r.invalid.length} dòng không phải link sản phẩm TikTok, còn giữ trong ô`)
    await load()
  } catch (_) { /* request đã báo lỗi */ } finally {
    adding.value = false
  }
}

async function enterManually(p) {
  try {
    await productAPI.manual(p.id)
    router.push('/san-pham/' + p.id)
  } catch (_) { /* request đã báo lỗi */ }
}

async function approveAll() {
  const batch = ready.value
  try {
    await ElMessageBox.confirm('Các ảnh và thông tin đang được chọn sẽ dùng để tạo dự án. Chỗ mâu thuẫn chưa chốt sẽ bị bỏ qua.', `Duyệt cả ${batch.length} sản phẩm?`, { confirmButtonText: 'Duyệt', cancelButtonText: 'Để xem lại' })
  } catch (_) { return }
  approving.value = true
  for (const p of batch) await productAPI.approve(p.id).catch(() => {})
  approving.value = false
  await load()
  emit('approved')
}

async function write(products) {
  writing.value = true
  await act(() => productAPI.writeScripts(products.map((p) => p.id), count.value, length.value))
  writing.value = false
}

async function remove(p) {
  try {
    await ElMessageBox.confirm('Sản phẩm sẽ được gỡ khỏi danh sách. Dự án đã tạo vẫn còn.', 'Gỡ sản phẩm?', { confirmButtonText: 'Gỡ', cancelButtonText: 'Giữ lại' })
  } catch (_) { return }
  await act(() => productAPI.remove(p.id))
}
</script>

<style scoped>
.product-import { margin-bottom: 32px; }
.title { margin: 0 0 14px; font-size: 22px; }
.count { width: 190px; }
.toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 14px; }
.toolbar .el-button, .actions .el-button { margin: 0; }
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.row { position: relative; display: flex; align-items: center; gap: 16px; padding: 12px 16px; background: var(--bg-card); }
.thumb { width: 56px; height: 56px; flex-shrink: 0; object-fit: cover; background: var(--bg-inner); }
.body { flex: 1; min-width: 0; }
.name { font-size: 15px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link { display: block; color: inherit; text-decoration: none; }
/* Cả dòng bấm được, riêng các nút nằm trên */
.link::after { content: ''; position: absolute; inset: 0; }
.link:focus-visible { outline: none; }
.link:focus-visible::after { outline: 2px solid var(--accent); }
.row.open:hover { background: var(--bg-inner); }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 4px; font-size: 13px; color: var(--text-muted); }
.status { font-size: 12px; padding: 0 8px; border: 1px solid var(--border-muted); border-radius: 2px; }
.status--error { color: var(--warn); border-color: var(--warn); }
.status--approved { color: var(--ok); border-color: var(--ok); }
.note { margin: 4px 0 0; font-size: 13px; color: var(--text-muted); }
.actions { position: relative; z-index: 1; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
@media (max-width: 640px) {
  .row { flex-wrap: wrap; }
  .actions { width: 100%; pointer-events: none; }
  .actions > * { pointer-events: auto; }
}
</style>
