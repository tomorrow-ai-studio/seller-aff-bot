<template>
  <el-select v-model="length" class="length" aria-label="Thời lượng video">
    <template #prefix>Thời lượng</template>
    <el-option v-for="x in SCRIPT_LENGTHS" :key="x.value" :value="x.value" :label="x.label" />
  </el-select>
</template>

<script setup>
import { SCRIPT_LENGTHS } from '@/utils/productReview'

const length = defineModel({ type: Number, required: true })
</script>

<style scoped>
.length { width: 210px; }
</style>
