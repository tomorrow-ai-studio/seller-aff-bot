<template>
  <section class="cues" aria-label="Câu thoại">
    <header class="cues-head">
      <div class="cues-count"><b>{{ rows.cues.length }}</b> câu<template v-if="overflowCount">, {{ overflowCount }} câu tràn</template></div>
      <div class="cues-actions">
        <el-button size="small" :loading="retiming" :disabled="!canRetime" title="Đặt lại mốc các câu theo tiếng nói trong video. Lời và câu tự thêm được giữ nguyên" @click="matchSpeech">Khớp mốc</el-button>
        <el-button size="small" :icon="Plus" @click="add">Thêm câu</el-button>
      </div>
    </header>
    <div class="cues-tools">
      <el-input v-model="search" size="small" clearable placeholder="Tìm lời hoặc nhân vật" :prefix-icon="Search" />
      <el-checkbox v-model="onlyOverflow" size="small">Câu tràn</el-checkbox>
    </div>

    <ol ref="listEl" class="cues-list">
      <li
        v-for="c in shown"
        :key="c.cue.id"
        :data-cue="c.cue.id"
        class="cue"
        :class="{ on: c.cue.id === selectedCue?.id, live: time >= c.start && time < c.end }"
      >
        <button type="button" class="cue-row" @click="select('cue', c.cue.id, { jump: true })">
          <span class="cue-time">{{ formatTime(c.start) }}</span>
          <span class="cue-main">
            <span v-if="c.cue.speaker" class="cue-who">{{ c.cue.speaker }}</span>
            <span class="cue-text">{{ c.cue.text || 'Chưa có lời' }}</span>
          </span>
          <span v-if="c.overflow" class="cue-tag bad">Tràn</span>
          <span v-else-if="c.cue.dub" class="cue-tag" :class="{ dim: !c.cue.audio_path }">{{ c.cue.audio_path ? 'Lồng' : 'Thiếu giọng' }}</span>
        </button>

        <div v-if="c.cue.id === selectedCue?.id" class="cue-edit">
          <el-input
            :model-value="c.cue.text"
            type="textarea"
            :autosize="{ minRows: 2, maxRows: 6 }"
            aria-label="Lời"
            @input="(v) => change(c.cue.id, { text: v }, 'text')"
          />
          <div class="cue-fields">
            <label>Nhân vật
              <el-input :model-value="c.cue.speaker" size="small" placeholder="Lời dẫn" @change="(v) => change(c.cue.id, { speaker: v.trim() })" />
            </label>
            <label>Giọng riêng
              <VoiceSelect :model-value="c.cue.voice" :placeholder="inheritedVoice(c.cue)" @update:model-value="(v) => change(c.cue.id, { voice: v })" />
            </label>
            <label>Bắt đầu (giây)
              <el-input-number :model-value="round(c.start)" size="small" :min="0" :max="round(rows.total)" :step="0.1" :precision="2" controls-position="right" @change="(v) => v != null && update((d) => placeCue(d, c.cue.id, v))" />
            </label>
            <label>Hiện trong (giây)
              <el-input-number :model-value="round(c.cue.len / doc.cut.speed)" size="small" :min="0.1" :step="0.1" :precision="2" controls-position="right" @change="(v) => v && change(c.cue.id, { len: v * doc.cut.speed })" />
            </label>
          </div>
          <el-switch :model-value="c.cue.dub" size="small" active-text="Lồng giọng đọc cho câu này" @change="(v) => change(c.cue.id, { dub: v })" />
          <p v-if="c.overflow" class="cue-note">Giọng dài {{ c.cue.audio_sec.toFixed(1) }} giây, chỗ trống chỉ {{ c.slot.toFixed(1) }} giây. Khi xuất, giọng được đọc nhanh tối đa 1,6 lần; nên rút gọn câu.</p>
          <div class="cue-actions">
            <el-button size="small" type="primary" plain :loading="!!tasks.voices" @click="makeVoices([c.cue]).catch(() => {})">Tạo giọng</el-button>
            <el-button size="small" :disabled="!c.cue.audio_path" @click="listen(c.cue)">{{ listening === c.cue.id ? 'Dừng' : 'Nghe' }}</el-button>
            <el-button size="small" :loading="shortening" :disabled="!c.cue.text.trim()" @click="shorten(c)">Rút gọn bằng AI</el-button>
            <el-button size="small" @click="split(c.cue.id)">Tách đôi</el-button>
            <el-button size="small" @click="merge(c.cue.id)">Gộp câu sau</el-button>
            <el-button size="small" type="danger" plain @click="remove(c.cue.id)">Xoá</el-button>
          </div>
        </div>
      </li>
      <li v-if="!shown.length" class="cues-empty">
        {{ rows.cues.length ? 'Không có câu nào khớp bộ lọc.' : 'Chưa có câu nào. Đưa đầu phát tới chỗ cần rồi bấm Thêm câu.' }}
      </li>
    </ol>
  </section>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import VoiceSelect from './VoiceSelect.vue'
import { videoEditAPI } from '@/api/videoEdits'
import { mediaSrc } from '@/utils/videoEditStyle'
import { addCue, formatTime, mergeCue, patchCue, placeCue, removeCue, splitCue, voiceOf } from '@/utils/videoEditTimeline'

const { episodeId, doc, rows, time, playing, selectedCue, tasks, select, update, retime, makeVoices } = inject('videoEditor')

const search = ref('')
const onlyOverflow = ref(false)
const listEl = ref(null)
const listening = ref('')
const shortening = ref(false)
const retiming = ref(false)
let audio = null

const overflowCount = computed(() => rows.value.cues.filter((c) => c.overflow).length)
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  return rows.value.cues.filter((c) => (!onlyOverflow.value || c.overflow)
    && (!q || `${c.cue.speaker} ${c.cue.text}`.toLowerCase().includes(q)))
})

const round = (n) => Math.round(n * 100) / 100
const inheritedVoice = (cue) => voiceOf(doc.value, { ...cue, voice: '' }) || 'Theo Cấu hình AI'

function change(id, patch, field) {
  update((d) => patchCue(d, id, patch), field && `cue:${id}:${field}`)
}

function add() {
  const known = new Set(doc.value.cues.map((q) => q.id))
  update((d) => addCue(d, time.value))
  search.value = ''
  onlyOverflow.value = false
  const made = doc.value.cues.find((q) => !known.has(q.id))
  if (made) select('cue', made.id)
}

const canRetime = computed(() => {
  const voiced = new Set(doc.value.clips.filter((c) => c.has_audio).map((c) => c.id))
  return doc.value.cues.some((q) => q.line && !q.dub && voiced.has(q.clip_id))
})

async function matchSpeech() {
  retiming.value = true
  try {
    if (await retime()) ElMessage.success('Đã khớp mốc câu theo tiếng nói')
    else ElMessage.info('Mốc câu đã khớp với tiếng nói')
  } catch (_) {
    // request.js đã báo lỗi
  } finally {
    retiming.value = false
  }
}

function split(id) {
  if (!update((d) => splitCue(d, id))) ElMessage.info('Câu cần ít nhất hai tiếng mới tách được')
}

function merge(id) {
  if (!update((d) => mergeCue(d, id))) ElMessage.info('Không có câu nào phía sau trong cùng cảnh để gộp')
}

function remove(id) {
  update((d) => removeCue(d, id))
  select(null)
}

function stopListening() {
  audio?.pause()
  audio = null
  listening.value = ''
}

function listen(cue) {
  const again = listening.value === cue.id
  stopListening()
  if (again) return
  playing.value = false
  audio = new Audio(mediaSrc(cue.audio_path))
  audio.onended = stopListening
  listening.value = cue.id
  audio.play().catch(() => { stopListening(); ElMessage.error('Không phát được tệp giọng') })
}

async function shorten(c) {
  shortening.value = true
  try {
    const before = c.cue.text
    const { text } = await videoEditAPI.shorten(episodeId, before, c.slot)
    if (doc.value.cues.find((q) => q.id === c.cue.id)?.text !== before) return ElMessage.warning('Câu đã được sửa trong lúc chờ nên giữ nguyên')
    update((d) => patchCue(d, c.cue.id, { text }))
  } catch (_) {
    // request.js đã báo lỗi
  } finally {
    shortening.value = false
  }
}

const liveId = computed(() => (playing.value ? rows.value.cues.find((c) => time.value >= c.start && time.value < c.end)?.cue.id : null))
watch([liveId, () => selectedCue.value?.id], async ([live, chosen], [oldLive, oldChosen]) => {
  const id = chosen !== oldChosen ? chosen : live !== oldLive ? live : null
  if (!id) return
  await nextTick()
  listEl.value?.querySelector(`[data-cue="${id}"]`)?.scrollIntoView({ block: 'nearest' })
})
onBeforeUnmount(stopListening)
</script>

<style scoped>
.cues { display: flex; flex-direction: column; min-height: 0; background: var(--bg-card); border-right: 2px solid var(--ink-line); }
.cues-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 8px; }
.cues-actions { display: flex; }
.cues-count { color: var(--text-muted); font-size: 13px; }
.cues-count b { color: var(--text-bright); }
.cues-tools { display: flex; gap: 10px; align-items: center; padding: 0 12px 10px; border-bottom: 1px solid var(--border-color); }
.cues-tools .el-checkbox { margin: 0; flex: none; }
.cues-list { flex: 1; min-height: 0; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
.cue { border-bottom: 1px solid var(--border-color); }
.cue.live { box-shadow: inset 3px 0 0 var(--info); }
.cue.on { background: var(--bg-inner); box-shadow: inset 3px 0 0 var(--accent); }
.cue-row { display: flex; gap: 10px; align-items: baseline; width: 100%; padding: 9px 12px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.cue-row:hover { background: var(--bg-hover); }
.cue-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.cue-time { flex: none; color: var(--text-subtle); font-size: 12px; font-variant-numeric: tabular-nums; }
.cue-main { flex: 1; min-width: 0; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.cue-who { margin-right: 6px; color: var(--info); font-weight: 600; }
.cue-tag { flex: none; color: var(--ok); font-size: 11px; }
.cue-tag.dim { color: var(--warn); }
.cue-tag.bad { color: var(--danger); font-weight: 600; }
.cue-edit { display: grid; gap: 10px; padding: 2px 12px 14px; }
.cue-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cue-fields label { display: grid; gap: 3px; min-width: 0; color: var(--text-muted); font-size: 12px; }
.cue-fields .el-input-number { width: 100%; }
.cue-note { margin: 0; color: var(--danger); font-size: 12px; line-height: 1.45; }
.cue-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.cue-actions .el-button { margin: 0; }
.cues-empty { padding: 24px 16px; color: var(--text-muted); font-size: 13px; line-height: 1.5; }
</style>
