<template>
  <div class="canvas-episode-node">
    <Handle type="target" :position="Position.Left" />
    <span class="badge">Tập {{ data.episode?.episode_number ?? '?' }}</span>
    <span class="title">{{ data.episode?.title || 'Tập chưa đặt tên' }}</span>
    <span class="count">{{ (data.episode?.storyboards || []).length }} cảnh</span>
  </div>
</template>

<script setup>
import { Handle, Position } from '@vue-flow/core'

defineProps({
  data: { type: Object, required: true },
})
</script>

<style scoped>
.canvas-episode-node {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 2px;
  border: 2px solid var(--ink-line);
  background: var(--bg-card);
  color: var(--text-bright);
  font-size: 13px;
  white-space: nowrap;
  border-left: 6px solid var(--info);
}
.badge {
  font-weight: 700;
  color: var(--info);
}
.title {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.count {
  font-size: 11px;
  opacity: 1;
  color: var(--text-muted);
}
</style>
