<template><canvas ref="el" class="wave" /></template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { PEAKS_PER_SEC } from '@/utils/videoEditTimeline'

const props = defineProps({ peaks: { type: Array, default: () => [] }, from: Number, to: Number, width: Number, gain: Number })
const el = ref(null)
const HEIGHT = 34

function draw() {
  const canvas = el.value
  if (!canvas) return
  const w = Math.max(1, Math.min(8000, Math.round(props.width)))
  canvas.width = w
  canvas.height = HEIGHT
  const g = canvas.getContext('2d')
  g.fillStyle = getComputedStyle(canvas).color
  for (let x = 0; x < w; x += 2) {
    const a = Math.floor((props.from + ((props.to - props.from) * x) / w) * PEAKS_PER_SEC)
    const b = Math.max(a + 1, Math.floor((props.from + ((props.to - props.from) * (x + 2)) / w) * PEAKS_PER_SEC))
    const peak = Math.min(1, Math.max(0, ...props.peaks.slice(a, b)) * props.gain)
    const h = Math.max(1, peak * (HEIGHT - 4))
    g.fillRect(x, (HEIGHT - h) / 2, 1.4, h)
  }
}
onMounted(draw)
watch(props, draw, { flush: 'post' })
</script>

<style scoped>
.wave { display: block; width: 100%; height: 100%; color: var(--info); }
</style>
