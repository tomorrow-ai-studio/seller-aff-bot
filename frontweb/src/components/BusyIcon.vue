<template>
  <el-icon class="busy-icon" aria-hidden="true"><Loading /></el-icon>
</template>

<script setup>
import { Loading } from '@element-plus/icons-vue'
</script>

<style scoped>
.busy-icon { margin-right: 6px; vertical-align: -0.125em; animation: busy-icon-spin 1s linear infinite; }
@keyframes busy-icon-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .busy-icon { animation: none; }
}
</style>
