<template>
  <div
    class="canvas-add-node"
    :class="'kind-' + data.assetType"
    @click.stop="onClick"
  >
    <span class="add-icon">+</span>
    <span class="add-label">{{ data.label || defaultLabel }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useCanvasContext } from '@/composables/useCanvasContext'

const props = defineProps({
  data: { type: Object, required: true },
})

const ctx = useCanvasContext()

const defaultLabel = computed(() => {
  const map = { character: 'Tạo nhân vật', scene: 'Tạo bối cảnh', prop: 'Tạo đạo cụ', storyboard: 'Tạo phân cảnh' }
  return map[props.data.assetType] || 'Tạo mới'
})

function onClick() {
  ctx?.openCreateDialog?.(props.data.assetType)
}
</script>

<style scoped>
.canvas-add-node {
  width: 176px;
  padding: 14px 12px;
  border-radius: 3px;
  border: 1px dashed color-mix(in srgb, var(--info) 45%, transparent);
  background: var(--bg-card);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: border-color 0.15s, background 0.15s;
  border-width: 2px;
}
.canvas-add-node:hover {
  border-color: color-mix(in srgb, var(--accent) 70%, transparent);
  background: color-mix(in srgb, var(--info) 12%, transparent);
}
.add-icon {
  width: 22px;
  height: 22px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--info) 20%, transparent);
  color: var(--info);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 700;
  flex-shrink: 0;
}
.add-label {
  font-size: 12px;
  color: var(--text-muted);
}
.kind-character { border-color: var(--ok); }
.kind-character .add-icon { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
.kind-scene { border-color: var(--info); }
.kind-scene .add-icon { background: color-mix(in srgb, var(--info) 18%, transparent); color: var(--info); }
.kind-prop { border-color: var(--warn); }
.kind-prop .add-icon { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); }
.kind-storyboard { border-color: var(--info); width: 200px; }
</style>
