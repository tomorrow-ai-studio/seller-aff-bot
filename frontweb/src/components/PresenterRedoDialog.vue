<template>
  <el-dialog v-model="open" title="Tạo lại người dẫn?" width="min(600px, 94vw)" @open="start">
    <p class="text">Muốn thay gì thì tải ảnh mẫu vào ô đó, người dẫn vẫn giữ gương mặt và vóc dáng đang có. Một ảnh dùng được cho nhiều ô.</p>
    <div class="slots">
      <div v-for="k in SAMPLE_KINDS" :key="k.kind" class="slot">
        <button type="button" class="pick" :disabled="!!uploading" :aria-label="`${picked[k.kind] ? 'Đổi' : 'Tải'} ảnh ${k.label.toLowerCase()}`" @click="choose(k.kind)" @dragover.prevent @drop.prevent="add(k.kind, $event.dataTransfer.files[0])">
          <BusyIcon v-if="uploading === k.kind" />
          <img v-else-if="picked[k.kind]" :src="staticUrl(picked[k.kind])" alt="" />
          <span v-else>Tải ảnh lên</span>
        </button>
        <div class="line">
          <strong>{{ k.label }}</strong>
          <el-button v-if="picked[k.kind]" link size="small" :aria-label="`Bỏ ảnh ${k.label.toLowerCase()}`" @click="delete picked[k.kind]">Bỏ</el-button>
        </div>
        <el-button v-if="k.kind === 'kieu_toc'" size="small" :disabled="!!uploading" @click="choosingHair = true">Chọn mẫu có sẵn</el-button>
      </div>
    </div>
    <input ref="fileInput" type="file" accept="image/*" hidden @change="onFile" />
    <label for="redo-note" class="text">Yêu cầu thêm</label>
    <el-input id="redo-note" v-model="note" type="textarea" :rows="2" maxlength="500" placeholder="Ví dụ: sơ vin áo vào quần" />
    <p class="hint">{{ samples.length ? 'Ảnh mới giữ người đang dùng và thay theo ảnh mẫu.' : 'Không có ảnh mẫu thì AI dựng lại người dẫn theo mô tả ngoại hình, gương mặt có thể khác.' }} Ảnh mới sẽ thay ảnh người dẫn ở mọi sản phẩm.</p>
    <p class="hint">{{ cost }}<span v-if="item?.retry === 'ask'" class="warn"> Lần trước có thể đã bị trừ tiền, hãy xem lịch sử của dịch vụ trước.</span></p>
    <HairPicker v-model="choosingHair" :current="picked.kieu_toc" @pick="picked.kieu_toc = $event" />
    <template #footer>
      <el-button @click="open = false">Giữ như cũ</el-button>
      <el-button type="primary" :disabled="!!uploading" @click="submit">Tạo lại</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { productAPI } from '@/api/products'
import BusyIcon from '@/components/BusyIcon.vue'
import HairPicker from '@/components/HairPicker.vue'
import { staticUrl } from '@/utils/productExport'

const SAMPLE_KINDS = [
  { kind: 'trang_phuc', label: 'Trang phục' },
  { kind: 'kieu_toc', label: 'Kiểu tóc' },
  { kind: 'giay', label: 'Giày' },
  { kind: 'phu_kien', label: 'Phụ kiện' },
]
const open = defineModel({ type: Boolean })
const props = defineProps({ item: { type: Object, default: null }, model: { type: String, default: '' } })
const emit = defineEmits(['submit'])
const picked = ref({})
const note = ref('')
const uploading = ref('')
const choosingHair = ref(false)
const fileInput = ref(null)
const samples = computed(() => SAMPLE_KINDS.filter((k) => picked.value[k.kind]).map(({ kind }) => ({ kind, path: picked.value[kind] })))
const cost = computed(() => {
  const photos = new Set(samples.value.map((x) => x.path).filter((x) => !x.startsWith('products/mau-toc/'))).size
  const by = props.model ? ` (${props.model})` : ''
  return photos
    ? `Dịch vụ AI tính tiền tối đa ${photos + 1} lần tạo ảnh${by}: ${photos} lần tách món khỏi ảnh mẫu, 1 lần thay cho người dẫn.`
    : `Dịch vụ AI tính tiền thêm một lần${by}.`
})
let target = ''

/** Lần trước hỏng thì giữ ảnh mẫu đã chọn để thử lại; đã xong thì bắt đầu trống, kẻo thay lại đồ cũ */
function start() {
  const failed = !!props.item?.error_msg
  picked.value = failed ? Object.fromEntries((props.item.samples || []).map((x) => [x.kind, x.path])) : {}
  note.value = failed ? props.item.note || '' : ''
}

function choose(kind) {
  target = kind
  fileInput.value.click()
}
function onFile(e) {
  const file = e.target.files[0]
  e.target.value = ''
  add(target, file)
}
async function add(kind, file) {
  if (!file || uploading.value) return
  uploading.value = kind
  try { picked.value[kind] = (await productAPI.uploadSample(file)).path } catch (_) { /* request đã báo lỗi */ }
  uploading.value = ''
}

function submit() {
  open.value = false
  emit('submit', { note: note.value.trim(), samples: samples.value })
}
</script>

<style scoped>
.text { display: block; margin: 0 0 8px; font-size: 13px; }
.slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 12px 0 16px; }
.pick { display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 3 / 4; padding: 0; overflow: hidden; background: var(--bg-inner); border: 1px dashed var(--border-color); color: var(--text-muted); font: inherit; font-size: 13px; cursor: pointer; }
.pick:hover, .pick:focus-visible { border-color: var(--accent); }
.pick img { width: 100%; height: 100%; object-fit: contain; }
.line { display: flex; align-items: center; justify-content: space-between; min-height: 24px; margin-top: 6px; font-size: 13px; }
.hint { margin: 8px 0 0; font-size: 12px; color: var(--text-muted); }
.warn { color: var(--warn); }
@media (max-width: 480px) { .slots { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
