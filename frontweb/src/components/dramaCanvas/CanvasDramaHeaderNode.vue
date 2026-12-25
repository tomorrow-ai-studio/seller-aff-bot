<template>
  <div class="canvas-drama-header">
    <div class="title">{{ data.drama?.title || 'Dự án chưa đặt tên' }}</div>
    <div class="meta">
      <span v-if="data.drama?.style">Phong cách {{ data.drama.style }}</span>
      <span>{{ (data.drama?.episodes || []).length }} tập</span>
      <span>{{ assetCount }} Tư liệu</span>
      <span>{{ storyboardCount }} Phân cảnh</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  data: { type: Object, required: true },
})

const assetCount = computed(() => {
  const d = props.data.drama || {}
  return (d.characters?.length || 0) + (d.scenes?.length || 0) + (d.props?.length || 0)
})

const storyboardCount = computed(() =>
  (props.data.drama?.episodes || []).reduce((n, ep) => n + (ep.storyboards?.length || 0), 0)
)
</script>

<style scoped>
.canvas-drama-header {
  min-width: 280px;
  padding: 14px 18px;
  border-radius: 2px;
  border: 2px solid var(--ink-line);
  background: var(--bg-card);
  box-shadow: var(--shadow);
  border-top: 6px solid var(--info);
}
.title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-bright);
  margin-bottom: 6px;
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: var(--text-muted);
}
</style>
