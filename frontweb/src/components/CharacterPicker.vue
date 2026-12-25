<template>
  <el-dialog v-model="open" title="Chọn từ kho nhân vật" width="min(720px, 94vw)" @open="start">
    <el-input v-model="keyword" placeholder="Tìm tên hoặc mô tả" aria-label="Tìm nhân vật" clearable class="search" @input="searchSoon" />
    <div v-loading="loading" class="body">
      <p v-if="failed" class="hint">Không tải được kho nhân vật. <el-button text @click="load">Thử lại</el-button></p>
      <p v-else-if="!loading && !items.length" class="hint">{{ keyword ? 'Không tìm thấy nhân vật nào.' : 'Kho chưa có nhân vật. Bấm “Lưu vào kho nhân vật” để thêm người dẫn đang dùng.' }}</p>
      <div v-else class="grid">
        <button v-for="x in items" :key="x.id" type="button" class="card" :disabled="!assetImageUrl(x)" :title="x.description" @click="pick(x)">
          <img v-if="assetImageUrl(x)" :src="assetImageUrl(x)" alt="" loading="lazy" />
          <span v-else class="blank">Chưa có ảnh</span>
          <span class="name">{{ x.name || 'Chưa đặt tên' }}</span>
        </button>
      </div>
    </div>
    <el-pagination v-model:current-page="page" :page-size="SIZE" :total="total" layout="prev, pager, next" hide-on-single-page @current-change="load" />
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { characterLibraryAPI } from '@/api/characterLibrary'
import { assetImageUrl } from '@/utils/mediaUrl'

const SIZE = 24
const open = defineModel({ type: Boolean })
const emit = defineEmits(['pick'])
const items = ref([])
const total = ref(0)
const page = ref(1)
const keyword = ref('')
const loading = ref(false)
const failed = ref(false)

let turn = 0
async function load() {
  const mine = ++turn
  loading.value = true
  failed.value = false
  try {
    const res = await characterLibraryAPI.list({ global: 1, page: page.value, page_size: SIZE, keyword: keyword.value.trim() || undefined })
    if (mine !== turn) return
    items.value = res?.items ?? []
    total.value = res?.pagination?.total ?? 0
  } catch (_) {
    if (mine === turn) failed.value = true
  } finally {
    if (mine === turn) loading.value = false
  }
}

function start() {
  keyword.value = ''
  page.value = 1
  load()
}

let timer = null
function searchSoon() {
  clearTimeout(timer)
  timer = setTimeout(() => { page.value = 1; load() }, 300)
}
onBeforeUnmount(() => clearTimeout(timer))

function pick(item) {
  open.value = false
  emit('pick', item)
}
</script>

<style scoped>
.search { max-width: 260px; }
.body { min-height: 160px; max-height: 60vh; margin: 12px 0; overflow-y: auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 12px; padding: 2px; }
.card { min-width: 0; padding: 0; background: none; border: 0; color: var(--text-primary); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.card:disabled { cursor: not-allowed; opacity: 0.55; }
.card img, .blank { display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 3 / 4; object-fit: cover; background: var(--bg-inner); color: var(--text-muted); }
.card:not(:disabled):hover img, .card:focus-visible img { outline: 2px solid var(--accent); }
.name { display: block; margin-top: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hint { margin: 0; font-size: 13px; color: var(--text-muted); }
</style>
