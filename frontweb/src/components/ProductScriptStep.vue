<template>
  <section ref="root">
    <div class="top">
      <h2>2. Kịch bản</h2>
      <el-button v-if="script?.shots.length" :type="script.status === 'approved' ? '' : 'primary'" :loading="approving" :disabled="locked || !!script.problem_count" @click="approve">
        {{ script.episode_id ? 'Cập nhật tập' : 'Duyệt kịch bản' }}
      </el-button>
    </div>
    <p v-if="failed" class="hint">Không tải được kịch bản. <el-button text @click="load">Thử lại</el-button></p>
    <template v-if="product && loaded">
      <div v-if="scripts.length < 3 && product.status === 'approved'" class="toolbar">
        <LengthSelect v-model="length" />
        <el-button :type="scripts.length ? '' : 'primary'" :loading="adding" @click="add">
          {{ scripts.length ? 'Viết thêm một bản khác' : 'Viết kịch bản' }}
        </el-button>
      </div>
      <div v-if="scripts.length" class="tabs">
        <el-button v-for="(s, i) in scripts" :key="s.id" :type="s.id === currentId ? 'primary' : ''" :aria-pressed="s.id === currentId" @click="open(s.id)">
          <BusyIcon v-if="isWriting(s)" />Kịch bản {{ i + 1 }}: {{ s.problem_count && s.status === 'review' ? 'Cần sửa' : SCRIPT_STATUS[s.status] }}
        </el-button>
      </div>
      <p v-if="product.status !== 'approved'" class="alert">Hãy duyệt sản phẩm trước khi viết kịch bản.</p>
      <p v-else-if="!scripts.length" class="hint">Chọn thời lượng video rồi bấm viết. AI viết kịch bản từ thông tin sản phẩm. Bạn chưa chọn thông tin thì AI tự rút từ mô tả.</p>

      <template v-if="script">
        <p v-if="locked" class="hint" role="status"><BusyIcon />{{ script.status === 'queued' ? 'Đang chờ tới lượt viết.' : 'AI đang viết và soát lại lời quảng cáo.' }}</p>
        <p v-if="script.error_msg" class="alert">Lần viết gần nhất chưa được: {{ script.error_msg }}</p>
        <p v-if="script.problem_count && !locked" class="alert">Còn {{ script.problem_count }} cảnh có ý không khớp thông tin sản phẩm. Sửa xong mới duyệt được.</p>

        <fieldset v-if="script.shots.length" :disabled="locked" class="fields">
          <div class="intro">
            <label>Tên kịch bản<el-input v-model="script.title" :disabled="locked" maxlength="120" @change="save({ title: script.title })" /></label>
            <label>Bối cảnh<el-input v-model="script.setting.location" :disabled="locked" maxlength="120" @change="save({ setting: script.setting })" /></label>
            <label class="wide">Mô tả bối cảnh<el-input v-model="script.setting.description" type="textarea" autosize :disabled="locked" maxlength="600" @change="save({ setting: script.setting })" /></label>
          </div>

          <div class="section-head">
            <h3>{{ script.shots.length }} cảnh, {{ String(script.total).replace('.', ',') }} giây</h3>
            <span v-if="script.total < script.min_total || script.total > script.max_total" class="warn">Tổng phải từ {{ script.min_total }} đến {{ script.max_total }} giây</span>
          </div>
          <ol class="shots">
            <li v-for="(s, i) in script.shots" :key="i" class="shot" :class="{ bad: s.problems.length }">
              <div class="shot-head">
                <strong>Cảnh {{ i + 1 }}: {{ shotPart(i, script.shots.length) }}</strong>
                <el-select v-model="s.type" class="type" :disabled="locked" :aria-label="`Loại cảnh ${i + 1}`" @change="saveShots">
                  <el-option v-for="(label, value) in SHOT_TYPE" :key="value" :value="value" :label="label" />
                </el-select>
                <el-input-number v-model="s.duration" class="seconds" :min="1.5" :max="i ? 3 : 4" :step="0.1" :precision="1" :disabled="locked" :aria-label="`Số giây cảnh ${i + 1}`" @change="saveShots" />
                <span class="hint inline">giây</span>
              </div>
              <p v-for="p in s.problems" :key="p" class="problem">{{ p }}</p>
              <p v-for="w in s.warnings" :key="w" class="hint">{{ w }}</p>
              <div class="grid">
                <label class="wide">Lời đọc<el-input v-model="s.voice" type="textarea" autosize :disabled="locked" maxlength="300" @change="saveShots" /></label>
                <label class="wide">Hình trong cảnh<el-input v-model="s.visual" type="textarea" autosize :disabled="locked" maxlength="600" @change="saveShots" /></label>
                <label>Chữ trên hình<el-input v-model="s.text" :disabled="locked" maxlength="80" placeholder="Để trống nếu không cần" @change="saveShots" /></label>
                <label>Thông tin đã dùng
                  <el-select v-model="s.facts" multiple :disabled="locked" placeholder="Chưa dẫn thông tin nào" @change="saveShots">
                    <el-option v-for="f in factsFor(s)" :key="f.id" :value="f.id" :label="f.text" />
                  </el-select>
                </label>
              </div>
              <div class="pics" role="group" :aria-label="`Ảnh sản phẩm làm mẫu cho cảnh ${i + 1}`">
                <button v-for="x in images" :key="x.path" type="button" class="pic" :class="{ on: s.image === x.path }" :aria-pressed="s.image === x.path" aria-label="Dùng ảnh này làm mẫu" @click="s.image = x.path; saveShots()">
                  <img :src="'/static/' + x.path" alt="" loading="lazy" />
                </button>
                <button type="button" class="pic none" :class="{ on: !s.image }" :aria-pressed="!s.image" @click="s.image = ''; saveShots()">Không có sản phẩm</button>
              </div>
            </li>
          </ol>
        </fieldset>

        <section v-if="!locked" class="again">
          <label>Muốn viết khác đi thế nào?<el-input v-model="note" maxlength="500" placeholder="Ví dụ: mở đầu vui hơn, nói với mẹ có con nhỏ" /></label>
          <div class="toolbar">
            <LengthSelect v-model="againLength" />
            <el-button @click="rewrite">Viết lại bản này</el-button>
            <el-button text type="danger" @click="remove">Xoá kịch bản</el-button>
          </div>
        </section>
      </template>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { productAPI } from '@/api/products'
import BusyIcon from '@/components/BusyIcon.vue'
import LengthSelect from '@/components/LengthSelect.vue'
import { SCRIPT_STATUS, SHOT_TYPE, chosenScript, isWriting, savedLength, shotPart } from '@/utils/productReview'

const route = useRoute()
const router = useRouter()
const props = defineProps({ productId: { type: [String, Number], required: true }, product: { type: Object, default: null } })
// change: kịch bản đã đổi trên máy chủ, các bước sau phải tải lại
const emit = defineEmits(['change', 'approved'])
const root = ref(null)
const scripts = ref([])
const loaded = ref(false)
const currentId = computed(() => chosenScript(scripts.value, route.query.kb))
const failed = ref(false)
const adding = ref(false)
const approving = ref(false)
const note = ref('')

const script = computed(() => scripts.value.find((s) => s.id === currentId.value))
// Bản mới: nhớ mức chọn lần trước. Viết lại: theo mức của bản đang mở
const length = ref(savedLength(localStorage.getItem('product-script-length')))
watch(length, (v) => localStorage.setItem('product-script-length', v))
const againLength = ref(length.value)
watch(() => [script.value?.id, script.value?.length], () => { againLength.value = savedLength(script.value?.length) }, { immediate: true })
const locked = computed(() => !!script.value && isWriting(script.value))
const images = computed(() => props.product.images.filter((x) => x.use))
// Thông tin đã bỏ ở sản phẩm vẫn hiện nếu cảnh còn dẫn, để gỡ ra được
const factsFor = (shot) => props.product.facts.filter((f) => f.id && (f.use || shot.facts.includes(f.id)))

let timer = null
let closed = false
function poll() {
  clearTimeout(timer)
  if (!closed && scripts.value.some(isWriting)) timer = setTimeout(load, 2000)
}
async function load() {
  try {
    const next = await productAPI.scripts(props.productId)
    if (closed) return
    const changed = loaded.value && next.map((s) => s.status).join() !== scripts.value.map((s) => s.status).join()
    // Bản đang sửa thì giữ nguyên ô đang gõ
    scripts.value = next.map((s) => {
      const old = scripts.value.find((x) => x.id === s.id)
      return old && !isWriting(old) && !isWriting(s) ? old : s
    })
    loaded.value = true
    failed.value = false
    if (changed) emit('change')
    poll()
  } catch (_) {
    if (!loaded.value) failed.value = true
    else if (!closed) timer = setTimeout(load, 5000)
  }
}
onBeforeUnmount(() => { closed = true; clearTimeout(timer) })

function replace(s) {
  scripts.value = scripts.value.map((x) => (x.id === s.id ? s : x))
  poll()
}

// Lưu lần lượt để lần sửa sau không bị lần trước ghi đè
let saving = Promise.resolve()
const unsaved = {}
function save(body, target = script.value) {
  unsaved[target.id] = { ...unsaved[target.id], ...body }
  const job = saving.then(async () => {
    const sent = unsaved[target.id]
    if (!sent || !Object.keys(sent).length) return
    delete unsaved[target.id]
    try {
      const { shots, ...rest } = await productAPI.updateScript(target.id, sent)
      const live = scripts.value.find((s) => s.id === target.id)
      if (!live || unsaved[target.id]) return
      // Chỉ nhận kết quả kiểm tra, không đè lên chữ đang gõ
      emit('change')
      for (const key of ['status', 'total', 'problem_count', 'error_msg', 'episode_id', 'drama_id']) live[key] = rest[key]
      live.shots.forEach((s, i) => Object.assign(s, { problems: shots[i].problems, warnings: shots[i].warnings, unsupported: shots[i].unsupported }))
    } catch (e) {
      unsaved[target.id] = { ...sent, ...unsaved[target.id] }
      throw e
    }
  })
  saving = job.catch(() => {})
  job.catch(() => {}) // request đã báo lỗi; phần chưa lưu được gửi lại ở lần sau
  return job
}
const saveShots = () => save({ shots: script.value.shots.map(({ type, duration, voice, text, visual, image, facts }) => ({ type, duration, voice, text, visual, image, facts })) })

function open(scriptId) {
  if (scriptId) localStorage.setItem(`product-script-${props.productId}`, scriptId)
  else localStorage.removeItem(`product-script-${props.productId}`)
  router.replace({ query: { ...route.query, kb: scriptId || undefined }, hash: route.hash })
  note.value = ''
}

async function add() {
  adding.value = true
  try {
    await productAPI.writeScripts([props.productId], scripts.value.length + 1, length.value)
    await load()
    emit('change')
    open(scripts.value.at(-1).id)
  } catch (_) { /* request đã báo lỗi */ } finally {
    adding.value = false
  }
}

async function rewrite() {
  const target = script.value
  if (target.shots.length) {
    try {
      await ElMessageBox.confirm('Bản mới sẽ thay bản đang có, gồm cả phần bạn đã sửa.', 'Viết lại kịch bản?', { confirmButtonText: 'Viết lại', cancelButtonText: 'Giữ bản này' })
    } catch (_) { return }
  }
  try {
    await save({}, target)
    replace(await productAPI.rewriteScript(target.id, note.value, againLength.value))
    emit('change')
  } catch (_) { /* request đã báo lỗi */ }
}

async function approve() {
  const target = script.value
  const first = !target.episode_id
  approving.value = true
  try {
    await save({}, target)
    replace(await productAPI.approveScript(target.id))
    ElMessage.success('Đã đưa kịch bản vào dự án')
    emit('change')
    if (first) emit('approved')
  } catch (_) { /* request đã báo lỗi */ } finally {
    approving.value = false
  }
}

async function remove() {
  const target = script.value
  try {
    await ElMessageBox.confirm('Tập đã tạo từ kịch bản này vẫn còn trong dự án.', 'Xoá kịch bản?', { confirmButtonText: 'Xoá', cancelButtonText: 'Giữ lại' })
  } catch (_) { return }
  try {
    await saving
    await productAPI.removeScript(target.id)
    scripts.value = scripts.value.filter((s) => s.id !== target.id)
    open(scripts.value[0]?.id ?? null)
    emit('change')
  } catch (_) { /* request đã báo lỗi */ }
}

/** Sản phẩm hoặc lời đọc vừa đổi ở bước khác: nhận bản mới để cảnh báo đúng và lần sửa sau ở đây không ghi đè */
async function refresh() {
  if (!loaded.value) return
  await saving
  const next = await productAPI.scripts(props.productId).catch(() => null)
  if (!next || closed) return
  const typing = root.value?.contains(document.activeElement)
  scripts.value = next.map((s) => {
    const old = scripts.value.find((x) => x.id === s.id)
    if (!old || !(unsaved[s.id] || (typing && s.id === currentId.value))) return s
    // Đang gõ dở thì giữ chữ, chỉ nhận kết quả kiểm tra
    const { shots, ...rest } = s
    for (const key of ['status', 'total', 'problem_count', 'error_msg']) old[key] = rest[key]
    old.shots.forEach((x, i) => shots[i] && Object.assign(x, { problems: shots[i].problems, warnings: shots[i].warnings, unsupported: shots[i].unsupported }))
    return old
  })
}
defineExpose({ load, refresh })
</script>

<style scoped>
.tabs .el-button, .toolbar .el-button { margin: 0; }
.tabs, .toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
.fields { border: 0; margin: 24px 0 0; padding: 0; min-width: 0; }
label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--text-muted); }
.intro, .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
.wide { grid-column: 1 / -1; }
.section-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; margin: 28px 0 12px; }
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 16px; }
h2 { margin: 0; font-size: 18px; }
h3 { margin: 0; font-size: 15px; }
.hint { margin: 6px 0 0; font-size: 13px; color: var(--text-muted); }
.hint.inline { margin: 0; }
.warn, .problem { font-size: 13px; color: var(--warn); }
.problem { margin: 8px 0 0; }
.alert { margin: 0 0 16px; padding: 10px 14px; font-size: 14px; border: 1px solid var(--warn); }
.shots { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.shot { padding: 16px; background: var(--bg-inner); border: 1px solid transparent; }
.shot.bad { border-color: var(--warn); }
.shot-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.type { width: 150px; }
.seconds { width: 130px; }
.grid { margin-top: 12px; }
.pics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.pic { width: 64px; height: 64px; padding: 0; border: 2px solid transparent; background: var(--bg-card); color: var(--text-muted); font-size: 12px; cursor: pointer; }
.pic img { display: block; width: 100%; height: 100%; object-fit: cover; }
.pic.none { width: auto; padding: 0 12px; }
.pic.on { border-color: var(--accent); }
.again { margin-top: 28px; }
.again .toolbar { margin-top: 12px; }
@media (max-width: 640px) {
  .intro, .grid { grid-template-columns: 1fr; }
}
</style>
