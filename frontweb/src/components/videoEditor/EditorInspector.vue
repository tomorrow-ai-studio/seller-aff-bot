<template>
  <aside class="insp" aria-label="Bảng chỉnh">
    <nav class="tabs" role="tablist">
      <button v-for="t in TABS" :key="t.key" type="button" role="tab" :aria-selected="tab === t.key" :class="{ on: tab === t.key }" @click="tab = t.key">
        {{ t.label }}<b v-if="t.key === 'check' && issues.length">{{ issues.length }}</b>
      </button>
    </nav>

    <div class="pane">
      <template v-if="tab === 'sub'">
        <el-switch :model-value="s.enabled" active-text="Ghi phụ đề lên hình" @change="(v) => patch('subtitle', { enabled: v })" />
        <fieldset :disabled="!s.enabled">
          <div class="presets">
            <button v-for="(p, key) in PRESETS" :key="key" type="button" :class="{ on: s.preset === key }" @click="patch('subtitle', { preset: key })">
              <span class="sample"><span :style="subtitleCss({ ...s, preset: key, size: 5 }, 330)"><template v-if="key === 'karaoke'"><span :style="{ color: s.highlight }">Xin chào</span> bạn</template><template v-else>Xin chào bạn</template></span></span>
              {{ p.label }}
            </button>
          </div>
          <label class="field">Font chữ
            <el-select :model-value="s.font" @change="(v) => patch('subtitle', { font: v })">
              <el-option v-for="(_, f) in FONTS" :key="f" :label="f" :value="f" :style="{ fontFamily: f }" />
            </el-select>
          </label>
          <SliderField label="Cỡ chữ" :value="s.size" :min="2" :max="14" :step="0.1" :text="`${s.size.toFixed(1)}%`" @input="(v) => patch('subtitle', { size: v })" />
          <div class="colors">
            <label>Màu chữ <input type="color" :value="s.color" @input="patch('subtitle', { color: $event.target.value })" /></label>
            <label v-if="s.preset === 'karaoke'">Màu chữ đang đọc <input type="color" :value="s.highlight" @input="patch('subtitle', { highlight: $event.target.value })" /></label>
          </div>
          <SliderField label="Vị trí ngang" :value="s.x * 100" :min="5" :max="95" :text="`${Math.round(s.x * 100)}%`" @input="(v) => patch('subtitle', { x: v / 100 })" />
          <SliderField label="Vị trí dọc" :value="s.y * 100" :min="8" :max="98" :text="`${Math.round(s.y * 100)}%`" @input="(v) => patch('subtitle', { y: v / 100 })" />
          <p class="hint">Có thể kéo phụ đề ngay trên hình.</p>
        </fieldset>
      </template>

      <template v-else-if="tab === 'edit'">
        <SliderField label="Tốc độ phim" :value="doc.cut.speed" :min="0.5" :max="2" :step="0.05" :text="`${doc.cut.speed.toFixed(2)}x`" @input="(v) => patch('cut', { speed: v })" />
        <div class="group">
          <h3>Chỗ nối giữa các cảnh</h3>
          <JoinPicker :value="commonJoin" label="Kiểu nối chung" @change="(join) => update((d) => setDefaultJoin(d, join), 'cut:join')" />
          <p class="hint">Muốn chỉnh riêng một chỗ, bấm dấu nối giữa hai cảnh trên dòng thời gian (phóng to nếu chưa thấy).</p>
          <template v-if="ownJoins">
            <p class="hint">{{ ownJoins }} chỗ đang chỉnh riêng, không theo kiểu chung này.</p>
            <el-button @click="update((d) => setAllJoins(d, commonJoin))">Áp dụng cho mọi chỗ nối</el-button>
          </template>
        </div>
        <div class="group">
          <h3>Khoảng lặng</h3>
          <SliderField label="Cắt khoảng lặng dài hơn" :value="gap" :min="0.3" :max="3" :step="0.1" :text="`${gap.toFixed(1)} giây`" @input="(v) => { gap = v }" />
          <el-button @click="trimSilence">Cắt khoảng lặng</el-button>
          <p class="hint">Chỉ bỏ chỗ không có tiếng gốc lẫn giọng đọc. Phụ đề không có tiếng nào bên dưới vẫn được giữ.</p>
        </div>
        <div class="group">
          <h3>{{ clip ? `Phân cảnh ${clip.number} đang chọn` : 'Cảnh đang chọn' }}</h3>
          <template v-if="clip">
            <div class="pair">
              <label class="field">Lấy từ giây
                <el-input-number :model-value="r2(clip.in)" size="small" :min="0" :max="r2(clip.out)" :step="0.1" :precision="2" controls-position="right" @change="(v) => v != null && update((d) => trimClip(d, clip.id, { in: v }))" />
              </label>
              <label class="field">Đến giây
                <el-input-number :model-value="r2(clip.out)" size="small" :min="0" :max="r2(clip.duration)" :step="0.1" :precision="2" controls-position="right" @change="(v) => v && update((d) => trimClip(d, clip.id, { out: v }))" />
              </label>
            </div>
            <SliderField label="Âm lượng cảnh này" :value="clip.volume * 100" :min="0" :max="200" :step="5" :text="`${Math.round(clip.volume * 100)}%`" :disabled="clip.muted || !clip.has_audio" @input="(v) => changeClip({ volume: v / 100 }, 'volume')" />
            <el-switch :model-value="clip.muted" :disabled="!clip.has_audio" :active-text="clip.has_audio ? 'Tắt tiếng cảnh này' : 'Cảnh này không có tiếng'" @change="(v) => changeClip({ muted: v })" />
            <div class="buttons">
              <el-button size="small" :disabled="clipIndex === 0" @click="update((d) => moveClip(d, clip.id, clipIndex - 1))">Lên trước</el-button>
              <el-button size="small" :disabled="clipIndex === doc.clips.length - 1" @click="update((d) => moveClip(d, clip.id, clipIndex + 1))">Lùi sau</el-button>
              <el-button size="small" type="danger" plain @click="$emit('remove')">Bỏ cảnh này</el-button>
            </div>
          </template>
          <p v-else class="hint">Bấm vào một cảnh trên dòng thời gian để chỉnh.</p>
        </div>
      </template>

      <template v-else-if="tab === 'voice'">
        <div class="group first">
          <h3>Giọng máy đọc</h3>
          <div v-for="k in DUB_KINDS" :key="k.key" class="dub">
            <el-switch :model-value="dubs[k.key].on > 0" :disabled="!dubs[k.key].total" :active-text="k.label" @change="(v) => update((d) => setDub(d, k.key, v))" />
            <span class="hint">{{ dubs[k.key].total ? `${dubs[k.key].on}/${dubs[k.key].total} câu` : 'Không có câu nào' }}</span>
          </div>
          <p v-if="doubled" class="hint warn">{{ doubled }} câu nằm trong cảnh đã có tiếng sẵn, giọng máy sẽ đọc chồng lên. Tắt tiếng gốc của cảnh ở mục Dựng nếu chỉ muốn nghe giọng máy.</p>
        </div>
        <label class="field">Giọng chung
          <VoiceSelect :model-value="doc.voice.default" placeholder="Theo Cấu hình AI" @update:model-value="(v) => patch('voice', { default: v })" />
        </label>
        <div v-if="speakers.length" class="group">
          <h3>Giọng theo nhân vật</h3>
          <label v-for="name in speakers" :key="name" class="field side"><span>{{ name }}</span>
            <VoiceSelect :model-value="doc.voice.by_speaker[name] || ''" @update:model-value="(v) => setSpeaker(name, v)" />
          </label>
        </div>
        <SliderField label="Tốc độ đọc" :value="doc.voice.speed" :min="0.5" :max="2" :step="0.05" :text="`${doc.voice.speed.toFixed(2)}x`" @input="(v) => patch('voice', { speed: v })" />
        <template v-if="tasks.voices">
          <el-progress :percentage="tasks.voices.progress" />
          <p class="hint">{{ tasks.voices.message }}</p>
          <el-button @click="cancelTask('voices')">Dừng tạo giọng</el-button>
        </template>
        <template v-else>
          <el-button type="primary" :disabled="!lacking.length" @click="makeVoices(lacking).catch(() => {})">{{ lacking.length ? `Tạo giọng (${lacking.length} câu)` : 'Đã đủ giọng' }}</el-button>
        </template>
        <p class="hint">Chỉ tạo câu chưa có giọng hoặc đã đổi lời, đổi giọng, đổi tốc độ. Dùng dịch vụ giọng đọc đang chọn trong Cấu hình AI.</p>
      </template>

      <template v-else-if="tab === 'picture'">
        <div class="field">Tỉ lệ khung hình
          <div class="aspects">
            <button v-for="a in ASPECTS" :key="a.value" type="button" :class="{ on: pic.aspect === a.value }" @click="patch('picture', { aspect: a.value })">{{ a.label }}</button>
          </div>
        </div>
        <label class="field">Khi cảnh khác tỉ lệ khung
          <el-select :model-value="pic.fit" @change="(v) => patch('picture', { fit: v })">
            <el-option label="Giữ trọn hình, viền đen" value="contain" />
            <el-option label="Giữ trọn hình, viền mờ" value="blur" />
            <el-option label="Phóng kín khung, cắt mép" value="cover" />
          </el-select>
        </label>
        <el-switch :model-value="pic.mirror" active-text="Lật gương" @change="(v) => patch('picture', { mirror: v })" />
        <label class="field">Chữ đóng dấu
          <el-input :model-value="pic.watermark" maxlength="100" placeholder="Ví dụ: tên kênh" @input="(v) => patch('picture', { watermark: v })" />
        </label>
        <label class="field">Góc đặt chữ
          <el-select :model-value="pic.watermark_pos" :disabled="!pic.watermark" @change="(v) => patch('picture', { watermark_pos: v })">
            <el-option label="Dưới phải" value="br" /><el-option label="Dưới trái" value="bl" /><el-option label="Trên phải" value="tr" /><el-option label="Trên trái" value="tl" />
          </el-select>
        </label>
      </template>

      <template v-else-if="tab === 'audio'">
        <SliderField label="Tiếng gốc của các cảnh" :value="doc.audio.original * 100" :min="0" :max="200" :step="5" :text="`${Math.round(doc.audio.original * 100)}%`" @input="(v) => patch('audio', { original: v / 100 })" />
        <SliderField label="Giọng lồng" :value="doc.audio.dub * 100" :min="0" :max="200" :step="5" :text="`${Math.round(doc.audio.dub * 100)}%`" @input="(v) => patch('audio', { dub: v / 100 })" />
        <el-switch :model-value="doc.audio.duck" active-text="Hạ tiếng gốc khi có giọng lồng" @change="(v) => patch('audio', { duck: v })" />
        <el-switch :model-value="doc.audio.normalize" active-text="Cân âm lượng chuẩn mạng xã hội" @change="(v) => patch('audio', { normalize: v })" />
        <p class="hint">Cân âm lượng chỉ nghe được ở bản đã xuất.</p>
      </template>

      <template v-else-if="tab === 'post'">
        <label class="field">Mô tả
          <el-input :model-value="doc.post.caption" type="textarea" :rows="5" @input="(v) => patch('post', { caption: v })" />
        </label>
        <label class="field">Hashtag
          <el-input :model-value="doc.post.hashtags" type="textarea" :rows="2" @input="(v) => patch('post', { hashtags: v })" />
        </label>
        <div class="buttons">
          <el-button :loading="writing" @click="writePost">Viết bằng AI</el-button>
          <el-button :disabled="!doc.post.caption && !doc.post.hashtags" @click="copyPost">Sao chép</el-button>
        </div>
        <div class="group">
          <h3>Tải về</h3>
          <a v-if="episode.video_url" class="link" :href="mediaSrc(episode.video_url)" :download="fileName()">Phim đã xuất gần nhất (MP4)</a>
          <p v-else class="hint">Chưa có phim. Bấm Xuất phim ở góc trên.</p>
          <a v-if="exported?.partial" class="link" :href="mediaSrc(exported.video_url)" :download="fileName('doan')">Đoạn vừa xuất riêng (MP4)</a>
          <button type="button" class="link" :disabled="!rows.cues.length" @click="downloadSrt">Phụ đề (SRT)</button>
        </div>
      </template>

      <template v-else>
        <p v-if="!issues.length" class="good">Không có vấn đề nào. Phim sẵn sàng để xuất.</p>
        <ul v-else class="issues">
          <li v-for="(i, n) in issues" :key="n">
            <button v-if="i.cue_id" type="button" @click="select('cue', i.cue_id, { jump: true })"><span>{{ formatTime(i.time) }}</span>{{ i.message }}</button>
            <p v-else>{{ i.message }}. Phim xuất ra sẽ không có phần này.</p>
          </li>
        </ul>
      </template>
    </div>
  </aside>
</template>

<script setup>
import { computed, inject, ref } from 'vue'
import { ElMessage } from 'element-plus'
import JoinPicker from './JoinPicker.vue'
import SliderField from './SliderField.vue'
import VoiceSelect from './VoiceSelect.vue'
import { videoEditAPI } from '@/api/videoEdits'
import { ASPECTS, FONTS, PRESETS, mediaSrc, subtitleCss } from '@/utils/videoEditStyle'
import { cutSilences, dubCount, formatTime, joinSetting, layout, moveClip, needVoice, patchClip, setAllJoins, setDefaultJoin, setDub, trimClip } from '@/utils/videoEditTimeline'

defineEmits(['remove'])
const {
  episodeId, doc, rows, peaks, episode, exported, issues, tasks, selectedClip: clip,
  patch, update, select, save, makeVoices, cancelTask,
} = inject('videoEditor')

const TABS = [
  { key: 'sub', label: 'Phụ đề' }, { key: 'edit', label: 'Dựng' }, { key: 'voice', label: 'Giọng' }, { key: 'picture', label: 'Hình' },
  { key: 'audio', label: 'Tiếng' }, { key: 'post', label: 'Đăng' }, { key: 'check', label: 'Kiểm tra' },
]
const tab = ref('sub')
const gap = ref(0.6)
const writing = ref(false)

const s = computed(() => doc.value.subtitle)
const pic = computed(() => doc.value.picture)
const commonJoin = computed(() => joinSetting(doc.value))
const ownJoins = computed(() => doc.value.clips.slice(0, -1).filter((c) => c.join).length)
const clipIndex = computed(() => doc.value.clips.findIndex((c) => c.id === clip.value?.id))
const speakers = computed(() => [...new Set(doc.value.cues.map((q) => q.speaker).filter(Boolean))])
const DUB_KINDS = [{ key: 'narration', label: 'Đọc lời dẫn' }, { key: 'dialogue', label: 'Đọc lời thoại' }]
const dubs = computed(() => ({ narration: dubCount(doc.value, 'narration'), dialogue: dubCount(doc.value, 'dialogue') }))
const lacking = computed(() => needVoice(doc.value))
const doubled = computed(() => {
  const spoken = new Set(doc.value.clips.filter((c) => c.has_audio && !c.muted).map((c) => c.id))
  return rows.value.cues.filter(({ cue }) => cue.dub && spoken.has(cue.clip_id)).length
})
const r2 = (n) => Math.round(n * 100) / 100

function changeClip(values, field) {
  const { id } = clip.value
  update((d) => patchClip(d, id, values), field && `clip:${id}:${field}`)
}

function trimSilence() {
  const before = rows.value.total
  const next = cutSilences(doc.value, peaks.value, { minGap: gap.value })
  const saved = next ? before - layout(next).total : 0
  if (saved < 0.05) return ElMessage.info('Không có khoảng lặng nào dài như vậy')
  update(next)
  ElMessage.success(`Đã bỏ ${saved.toFixed(1)} giây lặng`)
}

function setSpeaker(name, voice) {
  const by = { ...doc.value.voice.by_speaker }
  if (voice) by[name] = voice
  else delete by[name]
  patch('voice', { by_speaker: by })
}

async function writePost() {
  writing.value = true
  try {
    await save()
    patch('post', await videoEditAPI.caption(episodeId))
  } catch (_) {
    // request.js đã báo lỗi
  } finally {
    writing.value = false
  }
}

async function copyPost() {
  try {
    await navigator.clipboard.writeText([doc.value.post.caption, doc.value.post.hashtags].filter(Boolean).join('\n\n'))
    ElMessage.success('Đã sao chép')
  } catch (_) {
    ElMessage.error('Trình duyệt không cho sao chép. Hãy bôi đen rồi chép tay')
  }
}

const fileName = (suffix) => `${['tap', episode.value.number, suffix].filter(Boolean).join('-')}.mp4`

async function downloadSrt() {
  try { await save() } catch (_) { return }
  const a = document.createElement('a')
  a.href = videoEditAPI.srtUrl(episodeId)
  a.click()
}
</script>

<style scoped>
.insp { display: flex; flex-direction: column; min-height: 0; background: var(--bg-card); border-left: 2px solid var(--ink-line); }
.tabs { display: flex; flex-wrap: wrap; padding: 6px 8px 0; border-bottom: 1px solid var(--border-color); }
.tabs button { padding: 7px 8px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--text-muted); font: inherit; font-size: 13px; cursor: pointer; }
.tabs button:hover { color: var(--text-bright); }
.tabs button.on { border-color: var(--accent); color: var(--text-bright); font-weight: 600; }
.tabs b { margin-left: 5px; color: var(--danger); }
.pane { flex: 1; min-height: 0; padding: 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; align-items: stretch; }
.pane > .el-button { margin: 0; }
fieldset { display: grid; gap: 16px; min-width: 0; margin: 0; padding: 0; border: 0; }
fieldset:disabled { opacity: .5; pointer-events: none; }
.presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.presets button, .aspects button { border: 1px solid var(--border-muted); border-radius: 2px; background: var(--bg-inner); color: var(--text-primary); font: inherit; font-size: 12px; cursor: pointer; }
.presets button { display: grid; gap: 5px; padding: 0 0 6px; overflow: hidden; }
.sample { display: grid; place-items: center; height: 44px; background: #596273; }
.presets .on, .aspects .on { outline: 2px solid var(--accent); outline-offset: -1px; }
.aspects { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.aspects button { padding: 8px 4px; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.field { display: grid; gap: 5px; min-width: 0; color: var(--text-muted); font-size: 13px; }
.field.side { grid-template-columns: 90px 1fr; align-items: center; color: var(--text-primary); }
.field.side span { overflow: hidden; text-overflow: ellipsis; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pair .el-input-number { width: 100%; }
.colors { display: flex; flex-wrap: wrap; gap: 14px; color: var(--text-muted); font-size: 13px; }
.colors label { display: flex; align-items: center; gap: 8px; }
.colors input { width: 34px; height: 26px; padding: 0; border: 1px solid var(--border-muted); background: none; cursor: pointer; }
.group { display: grid; gap: 12px; padding-top: 14px; border-top: 1px solid var(--border-color); }
.group.first { padding-top: 0; border-top: 0; }
.dub { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.group h3 { margin: 0; color: var(--text-bright); font-size: 13px; font-weight: 600; }
.group > .el-button { justify-self: start; }
.buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.buttons .el-button { margin: 0; }
.hint { margin: 0; color: var(--text-subtle); font-size: 12px; line-height: 1.5; }
.hint.warn { color: var(--danger); }
.link { justify-self: start; padding: 0; border: 0; background: none; color: var(--info); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
.link:disabled { color: var(--text-faint); cursor: default; }
.good { margin: 0; color: var(--ok); font-size: 13px; }
.issues { margin: -4px 0 0; padding: 0; list-style: none; font-size: 13px; }
.issues li { border-bottom: 1px solid var(--border-color); }
.issues button, .issues p { display: flex; gap: 10px; width: 100%; margin: 0; padding: 9px 4px; border: 0; background: none; color: var(--text-primary); font: inherit; text-align: left; }
.issues button { cursor: pointer; }
.issues button:hover { background: var(--bg-hover); }
.issues span { color: var(--text-subtle); font-variant-numeric: tabular-nums; }
</style>
