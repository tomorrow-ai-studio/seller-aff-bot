<template>
  <div class="item">
    <div class="frame">
      <video v-if="path" :src="staticUrl(path)" controls playsinline preload="metadata" :aria-label="`Video: ${title}`"></video>
      <span v-else><BusyIcon v-if="working" />{{ status.label }}</span>
    </div>
    <div class="line">
      <strong>Video {{ s.seconds }} giây</strong>
      <span v-if="status.kind" class="status" :class="'status--' + status.kind"><BusyIcon v-if="working" />{{ status.label }}</span>
    </div>
    <template v-if="busy">
      <div class="bar" role="progressbar" :aria-label="`Tiến độ xuất: ${title}`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="exportPercent(item)"><i :style="{ width: exportPercent(item) + '%' }"></i></div>
      <p v-if="item.message" class="hint">{{ item.message }}</p>
    </template>
    <p v-else-if="s.video?.stale" class="hint">Nội dung hoặc ảnh đã đổi sau khi tạo video.</p>
    <p v-else-if="item?.path && item.stale" class="hint">Lời hoặc cài đặt đã đổi. Bấm Xuất lại để cập nhật.</p>
    <p v-for="x in problems" :key="x" class="problem">{{ x }}</p>
    <div v-if="path || canRecover" class="actions">
      <el-button v-if="canRecover" size="small" :disabled="locked" @click="$emit('recover', s.video)">Lấy lại kết quả</el-button>
      <el-button v-if="needsExport(s) && !isMaking(s.video)" size="small" :disabled="locked || exportLocked" @click="$emit('export')">{{ item ? 'Xuất lại' : 'Xuất' }}</el-button>
      <a v-if="path" :href="staticUrl(path)" :download="downloadName(title, path)">Tải về</a>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import BusyIcon from '@/components/BusyIcon.vue'
import { downloadName, exportPercent, finalPath, finalStatus, isExporting, needsExport, staticUrl } from '@/utils/productExport'
import { isMaking } from '@/utils/productReview'

const props = defineProps({
  s: { type: Object, required: true },
  locked: Boolean,
  exportLocked: Boolean, // giọng đọc trên máy đang hỏng nên chưa xuất được
})
defineEmits(['export', 'recover'])
const item = computed(() => props.s.export)
const title = computed(() => props.s.script.title)
const path = computed(() => finalPath(props.s))
const status = computed(() => finalStatus(props.s))
const busy = computed(() => isExporting(item.value))
const working = computed(() => busy.value || isMaking(props.s.video))
const canRecover = computed(() => props.s.video?.retry === 'poll' && !isMaking(props.s.video))
const problems = computed(() => [props.s.video?.error_msg, item.value?.error_msg, item.value?.warning].filter(Boolean))
</script>

<style scoped>
.item { min-width: 0; }
.frame { display: flex; align-items: center; justify-content: center; aspect-ratio: 9 / 16; background: var(--bg-inner); color: var(--text-muted); font-size: 13px; text-align: center; }
.frame video { display: block; width: 100%; height: 100%; object-fit: cover; }
.line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; margin-top: 8px; font-size: 13px; }
.status { font-size: 12px; color: var(--text-muted); }
.status--done { color: var(--ok); }
.status--error, .problem { color: var(--warn); }
.bar { height: 4px; margin-top: 8px; background: var(--bg-inner); }
.bar i { display: block; height: 100%; background: var(--accent); }
.hint, .problem { margin: 4px 0 0; font-size: 12px; overflow-wrap: anywhere; }
.hint { color: var(--text-muted); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; }
.actions a { color: var(--text-muted); font-size: 13px; }
</style>
