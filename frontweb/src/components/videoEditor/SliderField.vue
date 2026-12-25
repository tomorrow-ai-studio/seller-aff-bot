<template>
  <div class="slider">
    <div class="top"><span>{{ label }}</span><b>{{ text }}</b></div>
    <el-slider :model-value="value" :min="min" :max="max" :step="step" :disabled="disabled" :show-tooltip="false" :aria-label="label" @input="(v) => $emit('input', v)" />
  </div>
</template>

<script setup>
defineProps({ label: String, text: String, value: Number, min: Number, max: Number, step: { type: Number, default: 1 }, disabled: Boolean })
defineEmits(['input'])
</script>

<style scoped>
.top { display: flex; justify-content: space-between; gap: 8px; color: var(--text-muted); font-size: 13px; }
.top b { flex: none; color: var(--text-bright); font-weight: 600; font-variant-numeric: tabular-nums; }
.slider { padding: 0 7px 0 0; }
.slider .el-slider { padding-left: 7px; }
</style>
