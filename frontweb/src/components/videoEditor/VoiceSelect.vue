<template>
  <el-select
    v-if="ttsProvider === 'vieneu'"
    :model-value="modelValue"
    size="small"
    filterable
    clearable
    :placeholder="placeholder"
    @update:model-value="(v) => $emit('update:modelValue', v || '')"
  >
    <el-option-group v-for="group in VIENEU_VOICES" :key="group.label" :label="group.label">
      <el-option v-for="v in group.voices" :key="v" :label="v" :value="v" />
    </el-option-group>
  </el-select>
  <el-input
    v-else
    :model-value="modelValue"
    size="small"
    clearable
    :placeholder="`${placeholder} (hoặc nhập mã giọng)`"
    @change="(v) => $emit('update:modelValue', v.trim())"
  />
</template>

<script setup>
import { inject } from 'vue'
import { VIENEU_VOICES } from '@/utils/vieneuVoices'

defineProps({ modelValue: { type: String, default: '' }, placeholder: { type: String, default: 'Giọng chung' } })
defineEmits(['update:modelValue'])
const { ttsProvider } = inject('videoEditor')
</script>
