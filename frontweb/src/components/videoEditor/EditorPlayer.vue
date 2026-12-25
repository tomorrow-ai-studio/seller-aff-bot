<template>
  <section class="player" aria-label="Xem trước">
    <div ref="areaEl" class="area" :class="{ split: view === 'compare' }">
      <div v-show="view !== 'final'" ref="frameEl" class="frame" :style="frameStyle">
        <canvas v-show="doc.picture.fit === 'blur'" ref="blurEl" class="blur" :class="{ mirror: doc.picture.mirror }" width="96" height="96" />
        <div class="films">
          <video
            v-for="i in 2"
            :key="i"
            :ref="(el) => { videos[i - 1] = el }"
            class="film"
            :class="{ hide: !rows.clips.length || (active !== i - 1 && !ghost), mirror: doc.picture.mirror }"
            :style="{ objectFit: doc.picture.fit === 'cover' ? 'cover' : 'contain', ...(active === i - 1 ? {} : { opacity: ghost, zIndex: 1 }) }"
            preload="auto"
            playsinline
            @loadeddata="drawBlur"
            @seeked="drawBlur"
          />
        </div>
        <div class="fade" :style="{ opacity: fade }" />
        <template v-if="doc.subtitle.enabled">
          <div
            v-for="c in liveCues"
            :key="c.cue.id"
            class="sub"
            :class="{ dragging: subDrag }"
            :style="{ left: `${sub.x * 100}%`, top: `${sub.y * 100}%` }"
            title="Kéo để đổi vị trí phụ đề"
            @pointerdown="startSubDrag"
          >
            <span :class="{ pop: sub.preset === 'pop' }" :style="css">
              <template v-if="sub.preset === 'karaoke'"><span v-for="(w, n) in words(c)" :key="n" :style="{ color: w.read ? sub.highlight : sub.color }">{{ w.text }}</span></template>
              <template v-else>{{ c.cue.text }}</template>
            </span>
          </div>
        </template>
        <div v-if="doc.picture.watermark" class="mark" :class="doc.picture.watermark_pos" :style="{ fontSize: `${shortSide * 0.0313}px`, margin: `${shortSide * 0.03}px` }">{{ doc.picture.watermark }}</div>
        <p v-if="!rows.clips.length" class="none">Bản dựng không còn cảnh nào. Bấm hoàn tác hoặc dựng lại từ đầu.</p>
        <p v-else-if="broken" class="none">Không phát được video của phân cảnh {{ current?.clip.number }}.</p>
      </div>
      <video
        v-if="view !== 'preview' && finalUrl"
        ref="finalEl"
        class="final"
        :src="finalUrl"
        :controls="view === 'final'"
        :muted="view === 'compare'"
        playsinline
      />
    </div>

    <div class="bar">
      <el-button circle type="primary" :icon="playing ? VideoPause : VideoPlay" :aria-label="playing ? 'Dừng' : 'Phát'" :disabled="view === 'final' || !rows.clips.length" @click="toggle" />
      <span class="clock">{{ formatTime(time) }} / {{ formatTime(rows.total) }}</span>
      <span v-if="current" class="scene">Phân cảnh {{ current.clip.number }}</span>
      <span class="grow" />
      <el-radio-group v-model="view" size="small">
        <el-radio-button value="preview">Bản dựng</el-radio-button>
        <el-radio-button value="final" :disabled="!finalUrl">Bản đã xuất</el-radio-button>
        <el-radio-button value="compare" :disabled="!finalUrl">So sánh</el-radio-button>
      </el-radio-group>
      <el-button size="small" :icon="FullScreen" @click="fullscreen">Toàn màn hình</el-button>
    </div>
  </section>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { FullScreen, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import { mediaSrc, subtitleCss } from '@/utils/videoEditStyle'
import { follows, formatTime, locate } from '@/utils/videoEditTimeline'

const { doc, rows, time, playing, episode, exported, update, patch } = inject('videoEditor')

const view = ref('preview')
const areaEl = ref(null)
const frameEl = ref(null)
const blurEl = ref(null)
const finalEl = ref(null)
/** Hai thẻ video thay nhau: một thẻ phát, thẻ kia nạp sẵn cảnh kế tiếp để nối không khựng */
const videos = []
const active = ref(0)
const current = shallowRef(null)
const broken = ref(false)
const subDrag = ref(null)

const speed = computed(() => doc.value.cut.speed)

// ── Khung hình ──
const area = ref({ w: 0, h: 0 })
const firstSize = ref({ w: 16, h: 9 })
const ratio = computed(() => {
  const [w, h] = doc.value.picture.aspect === 'auto' ? [firstSize.value.w, firstSize.value.h] : doc.value.picture.aspect.split(':').map(Number)
  return w / h
})
const frame = computed(() => {
  const maxW = Math.max(40, (view.value === 'compare' ? (area.value.w - 12) / 2 : area.value.w))
  const w = Math.min(maxW, area.value.h * ratio.value)
  return { w, h: w / ratio.value }
})
const frameStyle = computed(() => ({ width: `${frame.value.w}px`, height: `${frame.value.h}px` }))
const shortSide = computed(() => Math.min(frame.value.w, frame.value.h))

let probe = null
watch(() => rows.value.clips[0]?.clip.src, (src) => {
  if (!src) return
  probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.onloadedmetadata = (e) => { firstSize.value = { w: e.target.videoWidth || 16, h: e.target.videoHeight || 9 } }
  probe.src = mediaSrc(src)
}, { immediate: true })

function drawBlur() {
  if (doc.value.picture.fit !== 'blur') return
  const v = videos[active.value]
  if (!v?.videoWidth || !blurEl.value) return
  blurEl.value.getContext('2d').drawImage(v, 0, 0, 96, 96)
}
watch(() => doc.value.picture.fit, () => nextTick(drawBlur))

const fade = computed(() => {
  const row = current.value
  if (!row) return 0
  const half = (join) => (join?.type === 'black' ? join.sec / 2 : 0)
  const t = time.value - row.start
  const before = half(rows.value.clips[rows.value.clips.indexOf(row) - 1]?.join)
  const after = half(row.join)
  if (t < before) return 1 - Math.max(0, t) / before
  if (t > row.dur - after) return Math.min(1, 1 - (row.dur - t) / after)
  return 0
})

/** Đang ở phần gối đầu cảnh: cảnh trước còn hiện mờ dần hoặc còn nghe nhỏ dần trên thẻ video kia */
const overlap = computed(() => {
  const prev = current.value && rows.value.clips[rows.value.clips.indexOf(current.value) - 1]
  if (!prev?.join || prev.join.type === 'black') return null
  const into = Math.max(0, time.value - current.value.start)
  return into < prev.join.sec ? { clip: prev.clip, join: prev.join, into } : null
})
const ghost = computed(() => (overlap.value?.join.type === 'mix' ? 1 - overlap.value.into / overlap.value.join.sec : 0))

// ── Phụ đề ──
const sub = computed(() => (subDrag.value ? { ...doc.value.subtitle, ...subDrag.value } : doc.value.subtitle))
const css = computed(() => subtitleCss(doc.value.subtitle, shortSide.value))
const liveCues = computed(() => rows.value.cues.filter((c) => time.value >= c.start && time.value < c.end && c.cue.text.trim()))

function words(c) {
  const list = c.cue.text.split(/\s+/).filter(Boolean)
  const done = ((time.value - c.start) / Math.max(0.01, c.end - c.start)) * list.length
  return list.map((w, i) => ({ text: i < list.length - 1 ? `${w} ` : w, read: i < done }))
}

function startSubDrag(e) {
  e.preventDefault()
  const box = frameEl.value.getBoundingClientRect()
  const from = { x: doc.value.subtitle.x, y: doc.value.subtitle.y }
  const limit = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000
  const move = (m) => {
    let x = limit(from.x + (m.clientX - e.clientX) / box.width, 0.05, 0.95)
    if (Math.abs(x - 0.5) < 0.015) x = 0.5
    subDrag.value = { x, y: limit(from.y + (m.clientY - e.clientY) / box.height, 0.08, 0.98) }
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (subDrag.value) patch('subtitle', subDrag.value)
    subDrag.value = null
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

// ── Âm thanh: dùng WebAudio vì âm lượng có thể vượt 100% ──
let ctx = null
const sceneGains = []
const voices = new Map()

function startAudio() {
  if (!ctx) {
    ctx = new AudioContext()
    videos.forEach((v, i) => {
      sceneGains[i] = ctx.createGain()
      ctx.createMediaElementSource(v).connect(sceneGains[i]).connect(ctx.destination)
    })
  }
  ctx.resume()
}

function updateSound(t, stalled) {
  if (!ctx) return
  const live = new Set()
  let speaking = false
  for (const c of rows.value.cues) {
    if (!c.cue.dub || !c.cue.audio_path) continue
    const into = t - c.start
    if (into < -1.5 || into > c.cue.audio_sec / c.tempo) continue
    const key = `${c.cue.id}|${c.cue.audio_path}`
    live.add(key)
    let v = voices.get(key)
    if (!v) {
      const el = new Audio(mediaSrc(c.cue.audio_path))
      v = { el, gain: ctx.createGain() }
      ctx.createMediaElementSource(el).connect(v.gain).connect(ctx.destination)
      voices.set(key, v)
    }
    v.gain.gain.value = doc.value.audio.dub
    v.el.playbackRate = c.tempo
    if (into < 0 || stalled || !playing.value) { v.el.pause(); continue }
    speaking = true
    if (Math.abs(v.el.currentTime - into * c.tempo) > 0.25) v.el.currentTime = into * c.tempo
    if (v.el.paused && !v.el.ended) v.el.play().catch(() => {})
  }
  for (const [key, v] of voices) if (!live.has(key)) { v.el.pause(); voices.delete(key) }
  const level = (clip) => (!clip || clip.muted ? 0 : clip.volume * doc.value.audio.original * (speaking && doc.value.audio.duck ? 0.25 : 1))
  const o = overlap.value
  const late = o && o.into < o.join.tail && level(o.clip)
  const turn = late ? (o.into / o.join.tail) * (Math.PI / 2) : 0
  const own = level(current.value?.clip) * (late ? Math.sin(turn) : 1)
  sceneGains.forEach((g, i) => g.gain.setTargetAtTime(i === active.value ? own : late ? late * Math.cos(turn) : 0, ctx.currentTime, late ? 0.01 : 0.04))
}

// ── Phát nối các cảnh ──
const loaded = ['', '']
let raf = 0
let ownTime = null

function attach(i, clip, source, tolerance) {
  const v = videos[i]
  if (loaded[i] !== clip.src) {
    loaded[i] = clip.src
    v.src = mediaSrc(clip.src)
    v.currentTime = source
  } else if (Math.abs(v.currentTime - source) > tolerance) v.currentTime = source
  v.defaultPlaybackRate = speed.value
  v.playbackRate = speed.value
}

/** Thẻ kia còn bận phát phần gối thì chưa nạp cảnh sau */
let waiting = false

function preloadNext() {
  waiting = !!overlap.value
  if (waiting) return
  const next = rows.value.clips[rows.value.clips.indexOf(current.value) + 1]
  if (!next || follows(current.value.clip, next.clip)) return
  attach(1 - active.value, next.clip, next.clip.in, 0.02)
}

function run() {
  videos[active.value].play().catch((e) => { if (e.name !== 'AbortError') { broken.value = true; playing.value = false } })
  runLate()
}

/** Phần gối của cảnh trước: chạy hết đoạn video còn dư rồi đứng ở hình cuối */
function runLate() {
  const o = overlap.value
  const v = videos[1 - active.value]
  if (!playing.value || !o || o.into >= o.join.tail) v.pause()
  else if (v.paused && !v.ended) v.play().catch(() => {})
}

/** Đưa hình về đúng mốc time hiện tại */
function place() {
  const at = locate(doc.value, time.value, rows.value)
  broken.value = false
  current.value = at?.row || null
  if (!at) { videos.forEach((v) => v?.pause()); return }
  const other = 1 - active.value
  if (loaded[active.value] !== at.row.clip.src && loaded[other] === at.row.clip.src) active.value = other
  attach(active.value, at.row.clip, at.source, playing.value ? 0.2 : 0.01)
  const o = overlap.value
  if (o) attach(1 - active.value, o.clip, Math.max(o.clip.in, Math.min(o.clip.out + Math.min(o.into, o.join.tail) * speed.value, o.clip.duration - 0.05)), playing.value ? 0.2 : 0.01)
  if (playing.value) run()
  preloadNext()
  updateSound(time.value, false)
}

function setTime(t) {
  ownTime = t
  time.value = t
}

function tick() {
  if (!playing.value) return
  raf = requestAnimationFrame(tick)
  const row = current.value
  const v = videos[active.value]
  if (!row || !v || v.seeking) return
  if (v.error) { broken.value = true; playing.value = false; return }
  if (v.currentTime < row.clip.out - 0.01 && !v.ended) {
    setTime(Math.min(row.start + row.dur, row.start + Math.max(0, v.currentTime - row.clip.in) / speed.value))
  } else {
    const next = rows.value.clips[rows.value.clips.indexOf(row) + 1]
    if (!next) { setTime(rows.value.total); playing.value = false; return }
    current.value = next
    setTime(next.start)
    if (!follows(row.clip, next.clip)) {
      active.value = 1 - active.value
      attach(active.value, next.clip, next.clip.in, 0.05)
      run()
    }
    preloadNext()
  }
  runLate()
  if (waiting && !overlap.value) preloadNext()
  updateSound(time.value, v.readyState < 3)
  drawBlur()
  if (view.value === 'compare') syncFinal()
}

function toggle() { playing.value = !playing.value }

watch(playing, (on) => {
  cancelAnimationFrame(raf)
  if (on && view.value === 'final') { playing.value = false; return }
  if (on) {
    if (time.value >= rows.value.total - 0.05) setTime(0)
    startAudio()
    place()
    raf = requestAnimationFrame(tick)
  } else {
    videos.forEach((v) => v?.pause())
    updateSound(time.value, true)
  }
  syncFinal()
})
watch(time, (t) => { if (t !== ownTime) { place(); syncFinal() } })
watch(rows, () => place())
watch(() => doc.value.audio, () => updateSound(time.value, false))

// ── Bản đã xuất ──
const finalUrl = computed(() => {
  const path = exported.value?.video_url || episode.value.video_url
  return path ? mediaSrc(path) : ''
})
function syncFinal() {
  const v = finalEl.value
  if (view.value !== 'compare' || !v) return
  if (Math.abs(v.currentTime - time.value) > 0.25) v.currentTime = time.value
  v.playbackRate = 1
  if (playing.value && v.paused) v.play().catch(() => {})
  if (!playing.value) v.pause()
}
watch(view, async (v) => {
  if (v === 'final') playing.value = false
  await nextTick()
  if (v !== 'final') finalEl.value?.pause()
  syncFinal()
})

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else (view.value === 'final' ? finalEl.value : areaEl.value)?.requestFullscreen()
}

const observer = new ResizeObserver(([e]) => { area.value = { w: e.contentRect.width, h: e.contentRect.height } })
onMounted(() => {
  observer.observe(areaEl.value)
  place()
})
onBeforeUnmount(() => {
  playing.value = false
  cancelAnimationFrame(raf)
  observer.disconnect()
  voices.forEach((v) => v.el.pause())
  ctx?.close()
})
</script>

<style scoped>
.player { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--bg-page); }
.area { flex: 1; min-height: 0; margin: 12px; display: flex; align-items: center; justify-content: center; gap: 12px; overflow: hidden; }
.area:fullscreen { margin: 0; background: #000; }
.frame { position: relative; flex: none; overflow: hidden; background: #000; }
.films { position: absolute; inset: 0; isolation: isolate; }
.film, .blur { position: absolute; inset: 0; width: 100%; height: 100%; }
.blur { filter: blur(18px) brightness(.7); transform: scale(1.12); }
.blur.mirror { transform: scale(-1.12, 1.12); }
.film.hide { visibility: hidden; }
.film.mirror { transform: scaleX(-1); }
.fade { position: absolute; inset: 0; background: #000; pointer-events: none; }
.sub { position: absolute; width: 88%; transform: translate(-50%, -100%); text-align: center; text-wrap: balance; cursor: move; user-select: none; touch-action: none; }
.sub:hover, .sub.dragging { outline: 1px dashed rgba(255, 255, 255, .7); outline-offset: 4px; }
.sub > span { display: inline; white-space: pre-line; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.sub > .pop { display: inline-block; animation: pop .2s linear; transform-origin: bottom center; }
@keyframes pop { from { transform: scale(.7); } 60% { transform: scale(1.08); } to { transform: none; } }
.mark { position: absolute; color: rgba(255, 255, 255, .82); font-family: Arial, sans-serif; text-shadow: 0 0 2px #000; pointer-events: none; }
.mark.br { right: 0; bottom: 0; } .mark.bl { left: 0; bottom: 0; } .mark.tr { right: 0; top: 0; } .mark.tl { left: 0; top: 0; }
.none { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 20px; color: #fff; text-align: center; }
.final { min-width: 0; max-width: 100%; max-height: 100%; background: #000; }
.split .final { flex: 1; max-width: calc(50% - 6px); }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid var(--border-color); background: var(--bg-card); }
.clock { color: var(--text-bright); font-variant-numeric: tabular-nums; }
.scene { color: var(--text-muted); font-size: 13px; }
.grow { flex: 1; }
</style>
