<template>
  <div class="join">
    <el-radio-group :model-value="value.type" size="small" :aria-label="label" @update:model-value="(type) => $emit('change', { ...value, type })">
      <el-radio-button v-for="t in TYPES" :key="t.key" :value="t.key">{{ t.label }}</el-radio-button>
    </el-radio-group>
    <p class="note">{{ TYPES.find((t) => t.key === value.type)?.note }}</p>
    <SliderField v-if="value.type !== 'cut'" label="Độ dài" :value="value.sec" :min="0.1" :max="Math.max(1, value.sec)" :step="0.05" :text="`${Number(value.sec.toFixed(2)).toLocaleString('vi-VN')} giây`" @input="(sec) => $emit('change', { ...value, sec })" />
  </div>
</template>

<script setup>
import SliderField from './SliderField.vue'

defineProps({ value: { type: Object, required: true }, label: { type: String, default: 'Kiểu nối' } })
defineEmits(['change'])

const TYPES = [
  { key: 'cut', label: 'Cắt thẳng', note: 'Chuyển ngay sang cảnh sau, không gối hình hay tiếng.' },
  { key: 'mix', label: 'Hoà', note: 'Hình và tiếng cảnh trước tan dần vào cảnh sau.' },
  { key: 'sound', label: 'Chỉ tiếng', note: 'Hình cắt thẳng, tiếng cảnh trước nhỏ dần sang cảnh sau.' },
  { key: 'black', label: 'Qua đen', note: 'Hình tối dần rồi sáng lại ở cảnh sau.' },
]
</script>

<style scoped>
.join { display: grid; gap: 8px; container-type: inline-size; }
.join :deep(.el-radio-group) { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; }
.join :deep(.el-radio-button__inner) { width: 100%; padding-inline: 4px; border: 1px solid var(--ink-line); border-radius: 0; box-shadow: none; }
@container (min-width: 280px) { .join :deep(.el-radio-group) { grid-template-columns: repeat(4, 1fr); } }
.note { margin: 0; color: var(--text-subtle); font-size: 12px; line-height: 1.5; }
</style>
