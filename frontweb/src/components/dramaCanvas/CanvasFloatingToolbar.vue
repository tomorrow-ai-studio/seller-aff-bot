<template>
  <div class="canvas-floating-toolbar nodrag nopan">
    <span class="toolbar-label">Tạo nhanh</span>
    <el-button size="small" @click="create('storyboard')">Phân cảnh</el-button>
    <el-button size="small" @click="create('character')">Nhân vật</el-button>
    <el-button size="small" @click="create('scene')">Bối cảnh</el-button>
    <el-button size="small" @click="create('prop')">Đạo cụ</el-button>
    <el-button size="small" @click="create('episode')">tập</el-button>
  </div>
</template>

<script setup>
import { useCanvasContext } from '@/composables/useCanvasContext'

const ctx = useCanvasContext()

function create(type) {
  ctx?.openCreateDialog?.(type)
}
</script>

<style scoped>
.canvas-floating-toolbar {
  position: absolute;
  left: 56px;
  bottom: 12px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 3px;
  border: 2px solid var(--ink-line);
  background: var(--bg-card);
  box-shadow: var(--shadow);
  flex-wrap: wrap;
  max-width: calc(100% - 180px);
}
.toolbar-label {
  font-size: 11px;
  color: var(--text-subtle);
  margin-right: 4px;
  white-space: nowrap;
}
</style>
