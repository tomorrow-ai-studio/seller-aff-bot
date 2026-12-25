<template>
  <el-dialog v-model="open" title="Chọn kiểu tóc" width="min(820px, 94vw)" append-to-body @open="load">
    <el-radio-group v-model="group" aria-label="Nhóm kiểu tóc">
      <el-radio-button v-for="g in ['Tất cả', ...groups]" :key="g" :value="g">{{ g }}</el-radio-button>
    </el-radio-group>
    <div v-loading="loading" class="body">
      <p v-if="failed" class="hint">Không tải được mẫu tóc. <el-button text @click="load">Thử lại</el-button></p>
      <div v-else class="grid">
        <button v-for="x in shown" :key="x.path" type="button" class="card" :aria-pressed="x.path === current" @click="pick(x)">
          <img :src="staticUrl(x.path)" alt="" loading="lazy" />
          <span>{{ x.name }}</span>
        </button>
      </div>
    </div>
    <p class="hint">Thích kiểu này nhưng màu khác thì chọn mẫu rồi ghi màu vào ô “Yêu cầu thêm”.</p>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { productAPI } from '@/api/products'
import { staticUrl } from '@/utils/productExport'

const open = defineModel({ type: Boolean })
defineProps({ current: { type: String, default: '' } })
const emit = defineEmits(['pick'])
const items = ref([])
const group = ref('Tất cả')
const loading = ref(false)
const failed = ref(false)
const groups = computed(() => [...new Set(items.value.map((x) => x.group))])
const shown = computed(() => items.value.filter((x) => group.value === 'Tất cả' || x.group === group.value))

async function load() {
  if (items.value.length) return
  loading.value = true
  failed.value = false
  try { items.value = await productAPI.hairPresets() } catch (_) { failed.value = true }
  loading.value = false
}

function pick(item) {
  open.value = false
  emit('pick', item.path)
}
</script>

<style scoped>
.body { min-height: 160px; max-height: 58vh; margin: 12px 0; overflow-y: auto; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); align-items: start; gap: 14px 12px; padding: 3px; }
.card { min-width: 0; padding: 0; background: none; border: 0; color: var(--text-primary); font: inherit; font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; }
.card img { display: block; width: 100%; aspect-ratio: 1; margin-bottom: 6px; object-fit: contain; background: #d3d5d9; }
.card:hover img, .card:focus-visible img, .card[aria-pressed='true'] img { outline: 2px solid var(--accent); }
.hint { margin: 0; font-size: 13px; color: var(--text-muted); }
</style>
