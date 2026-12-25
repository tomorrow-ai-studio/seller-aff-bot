<template>
  <section class="tl" aria-label="Dòng thời gian">
    <div class="tl-bar">
      <el-button size="small" title="Phím S" @click="split">Chia cảnh</el-button>
      <el-button size="small" title="Phím Delete" :disabled="!selection" @click="$emit('remove')">Xoá {{ selection?.type === 'cue' ? 'câu' : 'cảnh' }} đang chọn</el-button>
      <span class="sep" />
      <el-button size="small" title="Phím I. Đặt điểm vào và điểm ra để cắt hoặc xuất một đoạn" @click="mark('from')">Điểm vào</el-button>
      <el-button size="small" title="Phím O. Đặt điểm vào và điểm ra để cắt hoặc xuất một đoạn" @click="mark('to')">Điểm ra</el-button>
      <template v-if="hasRange">
        <span class="tl-range">{{ formatTime(range.from) }} đến {{ formatTime(range.to) }}</span>
        <el-button size="small" type="danger" plain @click="cut(removeRange)">Xoá đoạn</el-button>
        <el-button size="small" @click="cut(keepRange)">Chỉ giữ đoạn</el-button>
        <el-button size="small" :disabled="!!tasks.export" @click="exportFilm({ from: range.from, to: range.to }).catch(() => {})">Xuất riêng đoạn</el-button>
        <el-button size="small" text @click="clearRange">Bỏ chọn đoạn</el-button>
      </template>
      <span v-else class="tl-hint">Lăn chuột để phóng to, giữ Shift để trượt ngang</span>
      <span class="grow" />
      <el-button size="small" @click="fit">Vừa khung</el-button>
      <el-slider v-model="zoomLevel" class="tl-zoom" :min="0" :max="100" :show-tooltip="false" aria-label="Phóng to dòng thời gian" />
    </div>

    <div class="tl-body">
      <div class="tl-names" aria-hidden="true"><span /><span>Phân cảnh</span><span>Tiếng gốc</span><span>Lồng tiếng</span><span>Phụ đề</span></div>
      <div ref="scroller" class="tl-scroll" @wheel="wheel">
        <div class="tl-canvas" :style="{ width: `${width}px` }" @pointerdown.self="scrub">
          <div class="ruler" @pointerdown="scrub">
            <span v-for="t in ticks" :key="t" class="tick" :style="{ left: `${t * zoom}px` }">{{ formatTime(t).replace('.0', '') }}</span>
          </div>

          <div class="row scenes" @pointerdown.self="scrub">
            <div
              v-for="c in view.clips"
              :key="c.clip.id"
              class="clip"
              :class="{ on: isOn('clip', c.clip.id), moving: moving === c.clip.id }"
              :style="box(c.start, c.dur)"
              :title="`Phân cảnh ${c.clip.number}${c.clip.title ? `: ${c.clip.title}` : ''}, ${c.dur.toFixed(1)} giây`"
              @pointerdown="dragClip($event, c)"
            >
              <i class="grip left" title="Kéo để cắt đầu cảnh" @pointerdown.stop="trim($event, c, 'in')" />
              <span>{{ c.clip.number }}<template v-if="c.dur * zoom > 90"> {{ c.clip.title }}</template></span>
              <i class="grip right" title="Kéo để cắt cuối cảnh" @pointerdown.stop="trim($event, c, 'out')" />
            </div>
            <button
              v-for="j in joints"
              :key="`noi-${j.id}`"
              type="button"
              class="joint"
              :class="[j.join.type, { on: joint?.id === j.id }]"
              :style="{ left: `${j.at * zoom}px` }"
              :aria-label="`Kiểu nối từ phân cảnh ${j.from} sang ${j.to}`"
              :title="`Chỗ nối phân cảnh ${j.from} sang ${j.to}: bấm để chọn kiểu`"
              @click="openJoint($event, j)"
            ><i /></button>
          </div>

          <div class="row waves" @pointerdown.self="scrub">
            <div v-for="c in view.clips" :key="c.clip.id" class="wave-box" :style="box(c.start, c.dur)" @pointerdown="scrub">
              <WaveStrip v-if="c.clip.has_audio && !c.clip.muted" :peaks="peaks[c.clip.src]" :from="c.clip.in" :to="c.clip.out" :width="c.dur * zoom" :gain="c.clip.volume" />
              <small v-else-if="c.dur * zoom > 60">{{ c.clip.muted ? 'Đã tắt tiếng' : 'Không có tiếng' }}</small>
            </div>
          </div>

          <div class="row dubs" @pointerdown.self="scrub">
            <div
              v-for="c in dubs"
              :key="c.cue.id"
              class="chip dub"
              :class="{ on: isOn('cue', c.cue.id), bad: c.overflow, empty: !c.cue.audio_path }"
              :style="box(c.start, c.cue.audio_path ? c.cue.audio_sec / c.tempo : c.end - c.start)"
              :title="c.cue.audio_path ? c.cue.text : 'Chưa tạo giọng'"
              @pointerdown="dragCue($event, c, 'move')"
            >{{ c.cue.audio_path ? c.cue.text : 'Chưa tạo giọng' }}</div>
          </div>

          <div class="row subs" @pointerdown.self="scrub">
            <div
              v-for="c in view.cues"
              :key="c.cue.id"
              class="chip sub"
              :class="{ on: isOn('cue', c.cue.id) }"
              :style="box(c.start, c.end - c.start)"
              :title="c.cue.text"
              @pointerdown="dragCue($event, c, 'move')"
            >
              <i class="grip left" @pointerdown.stop="dragCue($event, c, 'left')" />
              <span>{{ c.cue.text }}</span>
              <i class="grip right" @pointerdown.stop="dragCue($event, c, 'right')" />
            </div>
          </div>

          <div v-if="range.from != null || range.to != null" class="range" :style="box(range.from ?? range.to, hasRange ? range.to - range.from : 0)" />
          <div class="head" :style="{ transform: `translateX(${time * zoom}px)` }" />
        </div>
      </div>
    </div>

    <el-popover :visible="!!joint" virtual-triggering :virtual-ref="jointEl" placement="top" :width="330">
      <div v-if="joint" ref="jointBox" class="joint-box">
        <b>Phân cảnh {{ joint.from }} sang {{ joint.to }}</b>
        <JoinPicker :value="joint.join" @change="(join) => update((d) => setJoin(d, joint.id, join), `noi:${joint.id}`)" />
        <p v-if="joint.noTail">Cảnh trước đã dùng hết video nên không còn tiếng để gối{{ joint.join.type === 'mix' ? '; hình cuối được giữ lại lúc hoà' : '' }}.</p>
        <div>
          <el-button size="small" type="primary" @click="tryJoint">Xem thử</el-button>
          <el-button size="small" @click="update((d) => setAllJoins(d, joint.join))">Áp dụng cho mọi chỗ nối</el-button>
        </div>
      </div>
    </el-popover>
  </section>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import JoinPicker from './JoinPicker.vue'
import WaveStrip from './WaveStrip.vue'
import { follows, formatTime, joinSetting, keepRange, layout, moveClip, patchCue, placeCue, removeRange, setAllJoins, setJoin, splitAt, trimClip, wheelZoom, MAX_ZOOM } from '@/utils/videoEditTimeline'

defineEmits(['remove'])
const { doc, rows, peaks, time, playing, selection, range, hasRange, zoom, tasks, seek, select, update, clearRange, exportFilm } = inject('videoEditor')

const scroller = ref(null)
const moving = ref('')
/** Bản nháp lúc đang kéo; thả tay mới ghi thành một bước hoàn tác */
const draft = shallowRef(null)
const view = computed(() => (draft.value ? layout(draft.value) : rows.value))
const width = computed(() => Math.max(200, view.value.total * zoom.value + 60))
const dubs = computed(() => view.value.cues.filter((c) => c.cue.dub))
const ticks = computed(() => {
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => s * zoom.value >= 60) || 600
  return Array.from({ length: Math.floor(view.value.total / step) + 1 }, (_, i) => i * step)
})
const box = (start, dur) => ({ left: `${start * zoom.value}px`, width: `${Math.max(2, dur * zoom.value)}px` })
const isOn = (type, id) => selection.value?.type === type && selection.value.id === id

// ── Chỗ nối ──
const allJoints = computed(() => {
  const { clips } = view.value
  // Các khúc liền nhau của cùng video tính là một cảnh, để một mẩu ngắn ở mép không làm mất dấu nối
  const span = (i, step) => {
    let sum = clips[i].dur
    for (let k = i; clips[k + step] && follows(clips[Math.min(k, k + step)].clip, clips[Math.max(k, k + step)].clip); k += step) sum += clips[k + step].dur
    return sum
  }
  return clips.slice(0, -1).flatMap((c, i) => {
    const next = clips[i + 1]
    if (follows(c.clip, next.clip)) return []
    const soft = c.join?.type === 'mix' || c.join?.type === 'sound'
    return [{
      id: c.clip.id, from: c.clip.number, to: next.clip.number, at: next.start,
      room: Math.min(span(i, -1), span(i + 1, 1)), join: joinSetting(doc.value, c.clip.id), noTail: soft && c.join.tail < 0.08,
    }]
  })
})
/** Cảnh hẹp quá thì dấu nối che mất cảnh, phóng to mới hiện */
const joints = computed(() => allJoints.value.filter((j) => j.room * zoom.value >= 28))
const openId = ref('')
const jointEl = shallowRef(null)
const jointBox = ref(null)
const joint = computed(() => joints.value.find((j) => j.id === openId.value) || null)

function openJoint(e, j) {
  leaveInput()
  jointEl.value = e.currentTarget
  openId.value = openId.value === j.id ? '' : j.id
  if (!openId.value) return
  playing.value = false
  seek(j.at)
}

async function tryJoint() {
  playing.value = false
  await nextTick()
  seek(joint.value.at - 1.2)
  playing.value = true
}

const outside = (e) => {
  if (joint.value && !jointBox.value?.parentElement?.contains(e.target) && !jointEl.value?.contains(e.target)) openId.value = ''
}
const escape = (e) => { if (e.key === 'Escape') openId.value = '' }
window.addEventListener('pointerdown', outside, true)
window.addEventListener('keydown', escape)
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('keydown', escape)
})

const timeAt = (e) => (e.clientX - scroller.value.getBoundingClientRect().left + scroller.value.scrollLeft) / zoom.value

/** Chốt ô đang gõ dở trước khi chọn thứ khác, để chữ vào đúng câu và không bị bản đang kéo đè mất */
function leaveInput() {
  document.activeElement?.blur()
}

/** Theo dõi một lần kéo; onMove chỉ chạy khi chuột đã đi quá 3px để bấm chọn không thành kéo */
function track(e, onMove, onEnd = () => {}) {
  if (e.button !== 0) return
  e.preventDefault()
  const origin = timeAt(e)
  let dragged = false
  const move = (m) => {
    if (!dragged && Math.abs(m.clientX - e.clientX) < 3) return
    dragged = true
    onMove(timeAt(m) - origin, timeAt(m))
  }
  const end = (ok) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    if (ok && draft.value) update(draft.value)
    draft.value = null
    moving.value = ''
    onEnd(dragged)
  }
  const up = () => end(true)
  const cancel = () => end(false)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
}

function scrub(e) {
  if (e.button !== 0) return
  leaveInput()
  playing.value = false
  seek(timeAt(e))
  track(e, (_, t) => seek(t))
}

function dragClip(e, c) {
  leaveInput()
  const at = timeAt(e)
  select('clip', c.clip.id)
  const base = doc.value
  const others = rows.value.clips.filter((x) => x.clip.id !== c.clip.id)
  track(e, (_, t) => {
    moving.value = c.clip.id
    draft.value = moveClip(base, c.clip.id, others.filter((x) => x.start + x.dur / 2 < t).length)
  }, (dragged) => { if (!dragged) seek(at) })
}

function trim(e, c, edge) {
  leaveInput()
  select('clip', c.clip.id)
  const base = doc.value
  track(e, (dt) => { draft.value = trimClip(base, c.clip.id, { [edge]: c.clip[edge] + dt * base.cut.speed }) })
}

function dragCue(e, c, part) {
  leaveInput()
  const { id } = c.cue
  select('cue', id)
  const base = doc.value
  const { at, len } = base.cues.find((q) => q.id === id)
  track(e, (dt) => {
    const d = dt * base.cut.speed
    if (part === 'move') draft.value = placeCue(base, id, c.start + dt)
    if (part === 'right') draft.value = patchCue(base, id, { len: Math.max(0.2, len + d) })
    if (part === 'left') {
      const start = Math.max(0, Math.min(at + len - 0.2, at + d))
      draft.value = patchCue(base, id, { at: start, len: at + len - start })
    }
  }, (dragged) => { if (!dragged) seek(c.start + 0.01) })
}

function split() {
  if (!update((d) => splitAt(d, time.value))) ElMessage.info('Đưa đầu phát vào giữa một cảnh rồi chia')
}

function mark(side) {
  range[side] = time.value
  if (range.from != null && range.to != null && range.to <= range.from) range[side === 'from' ? 'to' : 'from'] = null
}

function cut(action) {
  const { from, to } = range
  if (!update((d) => action(d, from, to))) return ElMessage.warning('Đoạn này là toàn bộ phim nên không xoá được')
  clearRange()
  seek(action === removeRange ? from : 0)
}

const fitZoom = (total) => Math.min(MAX_ZOOM, Math.max(1, (scroller.value.clientWidth - 70) / Math.max(1, total)))
function fit() {
  zoom.value = fitZoom(rows.value.total)
  scroller.value.scrollLeft = 0
}

/** Thanh trượt đi theo tỉ lệ, để đoạn đầu không nhảy quá nhanh */
const zoomLevel = computed({
  get: () => (Math.log(zoom.value) / Math.log(MAX_ZOOM)) * 100,
  set: (v) => { zoom.value = MAX_ZOOM ** (v / 100) },
})

/** Chỗ đang trỏ chuột khi lăn. Giữ nguyên mốc suốt một lượt lăn để sai số làm tròn không làm hình trôi dần */
let anchor = null
let wheelFrame = 0
function wheel(e) {
  // Vuốt ngang hoặc giữ Shift thì để trình duyệt trượt như thường
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  e.preventDefault()
  if (!anchor || anchor.clientX !== e.clientX || e.timeStamp - anchor.last > 400) {
    anchor = { clientX: e.clientX, t: Math.min(timeAt(e), view.value.total), x: 0 }
    anchor.x = anchor.t * zoom.value - scroller.value.scrollLeft
  }
  anchor.last = e.timeStamp
  anchor.zoom = wheelZoom(anchor.zoom || zoom.value, e, fitZoom(view.value.total))
  // Bàn di gửi rất nhiều lần lăn một lúc, mỗi khung hình chỉ vẽ lại một lần
  wheelFrame ||= requestAnimationFrame(() => {
    wheelFrame = 0
    if (anchor.zoom === zoom.value) return
    anchor.live = true
    zoom.value = anchor.zoom
  })
}
onBeforeUnmount(() => cancelAnimationFrame(wheelFrame))

// Lăn chuột thì giữ chỗ đang trỏ, kéo thanh trượt thì giữ đầu phát ở chỗ cũ trên màn hình
watch(zoom, (now, old) => {
  const el = scroller.value
  if (anchor?.live) {
    const { t, x } = anchor
    anchor.live = false
    nextTick(() => { el.scrollLeft = t * now - x })
    return
  }
  anchor = null
  const x = time.value * old - el.scrollLeft
  if (x < 0 || x > el.clientWidth) return
  nextTick(() => { el.scrollLeft = time.value * now - x })
})
watch(time, (t) => {
  if (draft.value) return
  const el = scroller.value
  const x = t * zoom.value - el.scrollLeft
  if (playing.value ? x > el.clientWidth - 40 || x < 0 : x > el.clientWidth || x < 0) el.scrollLeft = Math.max(0, t * zoom.value - 80)
})
// Đang xem vừa khung thì phim dài ngắn thế nào cũng giữ vừa khung; đã tự phóng to thì để nguyên.
watch(() => rows.value.total, (now, old) => {
  if (scroller.value && Math.abs(zoom.value - fitZoom(old)) < 0.05) fit()
})
onMounted(fit)
defineExpose({ split, mark })
</script>

<style scoped>
.tl { display: flex; flex-direction: column; min-height: 0; background: var(--bg-card); border-top: 2px solid var(--ink-line); }
.tl-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; }
.tl-bar .el-button { margin: 0; }
.sep { width: 1px; height: 18px; margin: 0 4px; background: var(--border-muted); }
.grow { flex: 1; }
.tl-range { color: var(--accent); font-size: 13px; font-variant-numeric: tabular-nums; }
.tl-hint { color: var(--text-subtle); font-size: 12px; }
.tl-zoom { width: 140px; margin: 0 8px; }
.tl-body { flex: 1; display: flex; min-height: 0; border-top: 1px solid var(--border-color); overflow-y: auto; }
.tl-names { flex: none; width: 88px; border-right: 1px solid var(--border-color); color: var(--text-muted); font-size: 12px; }
.tl-names span { display: flex; align-items: center; height: 40px; padding-left: 12px; }
.tl-names span:first-child { height: 22px; }
.tl-scroll { flex: 1; min-width: 0; overflow-x: scroll; overflow-y: hidden; }
.tl-canvas { position: relative; height: 182px; user-select: none; }
.ruler { position: relative; height: 22px; border-bottom: 1px solid var(--border-color); cursor: ew-resize; touch-action: none; }
.tick { position: absolute; bottom: 0; padding-left: 4px; border-left: 1px solid var(--border-muted); color: var(--text-subtle); font-size: 11px; line-height: 15px; pointer-events: none; }
.row { position: relative; height: 40px; border-bottom: 1px solid var(--border-color); }
.clip, .chip, .wave-box { position: absolute; top: 3px; bottom: 3px; overflow: hidden; box-sizing: border-box; font-size: 12px; white-space: nowrap; touch-action: none; }
.clip { display: flex; align-items: center; padding: 0 9px; border: 1px solid var(--ink-line); border-radius: 2px; background: var(--bg-hover); color: var(--text-bright); cursor: grab; }
.joint { position: absolute; bottom: -8px; z-index: 2; width: 18px; height: 18px; margin-left: -9px; padding: 0; display: grid; place-items: center; border: 1px solid var(--ink-line); border-radius: 50%; background: var(--bg-card); color: var(--text-bright); cursor: pointer; }
.joint:hover, .joint.on { border-color: var(--accent); color: var(--accent); }
.joint:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.joint i { width: 10px; height: 8px; background: currentColor; }
.joint.mix i { clip-path: polygon(0 0, 50% 50%, 100% 0, 100% 100%, 50% 50%, 0 100%); }
.joint.sound i { clip-path: polygon(0 35%, 15% 35%, 15% 65%, 30% 65%, 30% 0, 45% 0, 45% 100%, 60% 100%, 60% 20%, 75% 20%, 75% 65%, 100% 65%, 100% 35%, 85% 35%, 85% 80%, 60% 80%, 45% 100%, 30% 100%, 30% 65%, 0 65%); }
.joint.black i { width: 8px; border-radius: 50%; }
.joint.cut i { width: 2px; height: 10px; }
.joint-box { display: grid; gap: 10px; }
.joint-box > b { color: var(--text-bright); font-size: 13px; }
.joint-box > p { margin: 0; color: var(--text-subtle); font-size: 12px; line-height: 1.5; }
.clip.moving { opacity: .75; cursor: grabbing; }
.clip.on, .chip.on { outline: 2px solid var(--accent); outline-offset: -2px; }
.wave-box { background: var(--bg-inner); border-right: 1px solid var(--border-color); }
.wave-box small { padding-left: 6px; color: var(--text-faint); line-height: 34px; }
.chip { padding: 0 7px; border-radius: 2px; line-height: 33px; text-overflow: ellipsis; cursor: grab; }
.dub { background: color-mix(in srgb, var(--ok) 22%, var(--bg-card)); color: var(--text-bright); }
.dub.empty { background: none; border: 1px dashed var(--warn); color: var(--warn); line-height: 31px; }
.dub.bad { background: color-mix(in srgb, var(--danger) 26%, var(--bg-card)); }
.sub { background: color-mix(in srgb, var(--info) 22%, var(--bg-card)); color: var(--text-bright); }
.grip { position: absolute; top: 0; bottom: 0; z-index: 1; width: 7px; cursor: ew-resize; touch-action: none; }
.grip.left { left: 0; } .grip.right { right: 0; }
.clip:hover .grip, .clip.on .grip, .sub:hover .grip { background: color-mix(in srgb, var(--accent) 60%, transparent); }
.range { position: absolute; top: 0; bottom: 0; border: solid var(--accent); border-width: 0 2px; background: color-mix(in srgb, var(--accent) 14%, transparent); pointer-events: none; }
.head { position: absolute; top: 0; bottom: 0; left: -1px; width: 2px; background: var(--accent); pointer-events: none; }
</style>
