<template>
  <div class="canvas-node-stack">
    <div
      class="canvas-script-node"
      :class="{
        focused: showPanel,
        empty: !hasScript,
        processing: isNodeBusy,
      }"
    >
      <Handle type="source" :position="Position.Right" />
      <CanvasNodeStatusOverlay :node-id="id" />
      <div class="head">
        <span class="badge">📜 Kịch bản</span>
        <span class="ep">Tập {{ data.episode?.episode_number ?? '?' }}</span>
      </div>
      <div class="preview">{{ previewText }}</div>
      <div class="meta">
        <span>{{ charCount }} Nhân vật</span>
        <span>{{ sceneCount }} Bối cảnh</span>
        <span>{{ propCount }} Đạo cụ</span>
      </div>
      <div class="hint">{{ showPanel ? 'Sửa và trích xuất ở bên dưới' : 'Bấm để mở · điểm bắt đầu sáng tác' }}</div>
    </div>
    <CanvasScriptPanel
      v-if="showPanel"
      :episode="data.episode"
      :node-id="id"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { useCanvasContext } from '@/composables/useCanvasContext'
import CanvasScriptPanel from './CanvasScriptPanel.vue'
import CanvasNodeStatusOverlay from './CanvasNodeStatusOverlay.vue'

const props = defineProps({
  id: { type: String, required: true },
  data: { type: Object, required: true },
})

const ctx = useCanvasContext()
const showPanel = computed(() => ctx?.focusedNodeId?.value === props.id)

const hasScript = computed(() => !!(props.data.episode?.script_content || '').trim())
const previewText = computed(() => {
  if (props.data.summary) return props.data.summary
  return hasScript.value ? '(đã điền kịch bản)' : 'Chưa có kịch bản, bấm để sửa'
})

const charCount = computed(() => (ctx?.drama?.value?.characters || []).length)
const sceneCount = computed(() => (ctx?.drama?.value?.scenes || []).length)
const propCount = computed(() => (ctx?.drama?.value?.props || []).length)

const isNodeBusy = computed(() => {
  const map = ctx?.nodeStatus?.map
  return map ? !!map[props.id] : false
})
</script>

<style scoped>
.canvas-node-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.canvas-script-node {
  position: relative;
  width: 220px;
  padding: 12px 14px;
  border-radius: 2px;
  border: 2px solid var(--ink-line);
  background: var(--bg-card);
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
  border-top: 6px solid var(--warn);
}
.canvas-script-node.focused {
  border-color: var(--accent);
  box-shadow: none;
}
.canvas-script-node.empty {
  border-style: dashed;
  opacity: 0.92;
}
.canvas-script-node.processing {
  border-color: var(--accent);
  animation: script-pulse 1.4s ease-in-out infinite;
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.badge {
  font-size: 12px;
  font-weight: 700;
  color: var(--warn);
}
.ep {
  font-size: 11px;
  color: var(--text-primary);
}
.preview {
  font-size: 11px;
  line-height: 1.45;
  color: var(--text-primary);
  max-height: 56px;
  overflow: hidden;
  margin-bottom: 8px;
}
.meta {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.meta span {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  color: var(--text-muted);
}
.hint {
  font-size: 10px;
  color: var(--text-subtle);
}
@keyframes script-pulse {
  0%, 100% { box-shadow: none; }
  50% { box-shadow: none; }
}
</style>
