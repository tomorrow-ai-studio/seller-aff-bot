<template>
  <section class="review">
    <div class="title">
      <h3>{{ s.script.title }}</h3>
      <router-link :to="`/san-pham/${s.script.product_id}/kich-ban?kb=${s.script.id}`" @click="$emit('go', 'kich-ban')">Sửa kịch bản</router-link>
    </div>
    <div class="board">
      <div class="panel left">
        <div class="group">
          <span class="label">Bối cảnh</span>
          <div class="thumbs"><span class="letter" aria-hidden="true">{{ (s.location || '?')[0] }}</span>{{ s.location || 'Chưa có' }}</div>
        </div>
        <div v-if="s.host" class="group">
          <span class="label">Nhân vật</span>
          <div class="thumbs">
            <img v-if="s.presenter" class="face" :src="'/static/' + s.presenter" alt="Người dẫn" />
            <button type="button" class="add add--face" :aria-label="s.presenter ? 'Đổi ảnh nhân vật' : 'Thêm ảnh nhân vật'" @click="$emit('go', 'nhan-vat')">+</button>
            Người dẫn
          </div>
        </div>
        <div class="group">
          <span class="label">Vật phẩm</span>
          <div class="thumbs">
            <img v-for="x in items" :key="x.index" :src="x.thumbUrl" :alt="x.name" :title="x.name" loading="lazy" />
            <button type="button" class="add" aria-label="Đổi ảnh sản phẩm" @click="$emit('go', 'dao-cu')">+</button>
          </div>
        </div>
        <details>
          <summary>Xem {{ s.shots.length }} cảnh</summary>
          <ol class="shots">
            <li v-for="x in s.shots" :key="x.number"><strong>{{ SHOT_TYPE[x.type] }}, {{ String(x.duration).replace('.', ',') }} giây</strong><br />{{ x.visual }}</li>
          </ol>
        </details>
        <div class="group">
          <span class="label">Lời đọc</span>
          <label v-for="(x, i) in s.shots" :key="x.number" class="voice">
            <span>{{ x.number }}</span>
            <el-input :model-value="voices[i] ?? x.voice" type="textarea" autosize resize="none" maxlength="300" :aria-label="`Lời đọc cảnh ${x.number}`" placeholder="Không có lời" @update:model-value="(v) => setVoice(i, v)" />
          </label>
          <div v-if="voiceDirty" class="buttons">
            <el-button size="small" type="primary" :loading="saving" :disabled="locked" @click="saveVoices">Lưu lời đọc</el-button>
            <el-button size="small" text :disabled="saving" @click="voices = {}">Bỏ thay đổi</el-button>
          </div>
        </div>
      </div>

      <div class="panel right">
        <div class="prompt-head">
          <span class="dot" aria-hidden="true"></span>
          <span class="label">Mô tả đoạn</span>
          <el-tooltip content="Đây là nội dung gửi đi để tạo video. Gõ @ để chèn ảnh. Muốn đổi lời nói thì sửa ở Lời đọc, để chữ trên hình khớp với tiếng." placement="top">
            <button type="button" class="help" aria-label="Giải thích mô tả đoạn">?</button>
          </el-tooltip>
          <span class="state" role="status">{{ stateText }}</span>
          <el-button v-if="s.prompt.edited || draft" size="small" text :disabled="locked || saving" @click="useAuto">Dùng bản tự động</el-button>
        </div>
        <div v-if="s.prompt.outdated && !draft" class="outdated" role="alert">
          <p>Kịch bản hoặc ảnh đã đổi sau khi bạn sửa mô tả. Hãy đọc lại, rồi chọn bản sẽ dùng.</p>
          <div class="buttons">
            <el-button size="small" :disabled="locked || saving" @click="useAuto">Dùng bản tự động mới</el-button>
            <el-button size="small" :disabled="locked || saving" @click="keepMine">Vẫn dùng bản đã sửa</el-button>
          </div>
        </div>
        <UniversalSegmentOmniAtEditor class="editor" :model-value="text" :slots="slots" @update:model-value="edit" @blur="flushPrompt" />
        <p v-if="blocked" class="blocked" role="alert">{{ blocked }}</p>
        <div class="create">
          <el-button type="primary" :loading="saving || checking || isMaking(s.video)" :disabled="locked || !model || isMaking(s.video) || (!draft && !!(s.prompt.outdated || blocked))" @click="create">
            {{ isMaking(s.video) ? MEDIA_STATUS[s.video.status] : `${s.video ? 'Tạo lại' : 'Tạo'} video ${s.seconds} giây` }}
          </el-button>
        </div>
      </div>

      <div class="panel videos"><slot /></div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { productAPI } from '@/api/products'
import UniversalSegmentOmniAtEditor from '@/components/UniversalSegmentOmniAtEditor.vue'
import { blockedText } from '@/utils/productCheck'
import { MEDIA_STATUS, SHOT_TYPE, isMaking, promptSlots } from '@/utils/productReview'

const props = defineProps({
  s: { type: Object, required: true },
  model: { type: String, default: '' },
  locked: Boolean,
  reload: { type: Function, required: true },
})
const emit = defineEmits(['create', 'go', 'revised'])

// Bản đang gõ, kèm danh sách ảnh và dấu nội dung lúc bắt đầu gõ. Trang tự tải lại không làm mất.
const draft = ref(null)
const voices = ref({})
const saving = ref(false)
const checking = ref(false)

const text = computed(() => draft.value?.text ?? props.s.prompt.text)
const slots = computed(() => promptSlots(draft.value?.refs ?? props.s.prompt.refs, props.s.presenter))
const items = computed(() => promptSlots(props.s.prompt.refs, props.s.presenter).filter((x) => x.kind === 'prop'))
const blocked = computed(() => blockedText(props.s))
const voiceDirty = computed(() => Object.keys(voices.value).length > 0)
const stateText = computed(() => {
  if (saving.value) return 'Đang lưu'
  if (draft.value) return 'Chưa lưu'
  return props.s.prompt.edited ? 'Bản đã sửa' : 'Bản tự động'
})

function edit(value) {
  const { text: saved, refs, version } = props.s.prompt
  const from = draft.value || { refs, version }
  draft.value = value === saved && from.version === version ? null : { ...from, text: value }
}
function setVoice(i, value) {
  const next = { ...voices.value, [i]: value }
  if (value === props.s.shots[i].voice) delete next[i]
  voices.value = next
}

// Các lần lưu chạy lần lượt: bấm nút ngay sau khi gõ thì chờ lần lưu trước xong
let last = Promise.resolve(true)
function queue(fn) {
  last = last.then(async () => {
    saving.value = true
    try { return (await fn()) !== false } catch (_) { return false /* request đã báo lỗi */ } finally { saving.value = false }
  })
  return last
}

// Hiện ngay bản máy chủ vừa lưu, kể cả khi lần tải lại sau đó hỏng
const showSaved = (prompt) => Object.assign(props.s.prompt, prompt)

async function sendDraft() {
  const sent = draft.value
  if (!sent) return
  showSaved(await productAPI.savePrompt(props.s.script.id, sent))
  await props.reload()
  if (draft.value === sent) draft.value = null
}
const flushPrompt = () => (draft.value ? queue(sendDraft) : last.then(() => !draft.value))

const useAuto = () => queue(async () => {
  showSaved(await productAPI.resetPrompt(props.s.script.id))
  await props.reload()
  draft.value = null
})
const keepMine = () => queue(async () => {
  const { text: mine, refs, version } = props.s.prompt
  showSaved(await productAPI.savePrompt(props.s.script.id, { text: mine, refs, version }))
  await props.reload()
})
const saveVoices = () => queue(async () => {
  await sendDraft()
  const sent = voices.value
  await productAPI.reviseScript(props.s.script.id, { shots: props.s.shots.map((x, i) => ({ voice: sent[i] ?? x.voice })) })
  emit('revised')
  await props.reload()
  if (voices.value === sent) voices.value = {}
})

/** Lưu xong những gì đang gõ; false thì chưa được tạo video */
async function flush() {
  if (voiceDirty.value) {
    ElMessage.warning(`Hãy lưu lời đọc của "${props.s.script.title}" rồi đọc lại mô tả trước khi tạo video`)
    return false
  }
  return flushPrompt()
}
async function create() {
  checking.value = true
  const ok = await flush()
  await nextTick() // nhận dữ liệu vừa tải lại
  checking.value = false
  // Bản vừa lưu vẫn bị cấm thì dừng ở đây, câu cảnh báo đang hiện sẵn
  if (ok && !blocked.value) emit('create')
}
defineExpose({ flush })
</script>

<style scoped>
.review { margin-top: 16px; }
.review + .review { margin-top: 32px; }
.title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; }
h3 { margin: 0; font-size: 15px; }
a { color: var(--text-muted); font-size: 13px; }
.board { display: grid; grid-template-columns: 300px minmax(0, 1fr) 300px; margin-top: 12px; background: var(--bg-card); border: 1px solid var(--border-color); font-size: 13px; }
.panel { min-width: 0; padding: 14px 16px; }
.left, .right { border-right: 1px solid var(--border-color); }
.left { display: flex; flex-direction: column; gap: 14px; }
.right { display: flex; flex-direction: column; }
.label { font-size: 13px; font-weight: 600; }
.group { display: grid; gap: 6px; }
.thumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--text-muted); }
.thumbs img, .letter, .add { width: 36px; height: 36px; border-radius: 3px; object-fit: cover; }
.thumbs .face, .add--face { border-radius: 50%; }
.letter { display: grid; place-items: center; background: var(--bg-inner); color: var(--text-primary); }
.add { padding: 0; background: none; border: 1px dashed var(--border-color); color: var(--text-muted); font-size: 16px; cursor: pointer; }
.add:hover { border-color: var(--accent); color: var(--text-primary); }
summary { color: var(--text-muted); cursor: pointer; }
.shots { display: grid; gap: 8px; margin: 8px 0 0; padding-left: 20px; }
.voice { display: grid; grid-template-columns: 14px minmax(0, 1fr); gap: 6px; }
.voice > span { padding-top: 6px; color: var(--text-muted); }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.buttons .el-button { margin: 0; }
.prompt-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 24px; margin-bottom: 8px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--info); }
.help { width: 18px; height: 18px; padding: 0; background: none; border: 1px solid var(--border-color); border-radius: 50%; color: var(--text-muted); font-size: 11px; cursor: help; }
.state { margin-left: auto; font-size: 12px; color: var(--text-muted); }
.outdated { margin-bottom: 8px; padding: 10px 12px; border: 1px solid var(--warn); }
.outdated p { margin: 0 0 8px; }
.blocked { margin: 8px 0 0; padding: 10px 12px; border: 1px solid var(--warn); overflow-wrap: anywhere; }
.editor :deep(.omni-at-editor) { max-height: 620px; }
.create { display: flex; justify-content: flex-end; margin-top: 8px; }
@media (max-width: 1160px) {
  .board { grid-template-columns: 280px minmax(0, 1fr); }
  .right { border-right: 0; }
  .videos { display: grid; grid-column: 1 / -1; grid-template-columns: minmax(0, 260px); border-top: 1px solid var(--border-color); }
}
@media (max-width: 720px) {
  .board { grid-template-columns: minmax(0, 1fr); }
  .left { border-right: 0; border-bottom: 1px solid var(--border-color); }
}
</style>
