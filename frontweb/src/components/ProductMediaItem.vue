<template>
  <div class="item">
    <div class="frame" :class="{ 'frame--sheet': sheet }">
      <a v-if="item?.path" :href="src" target="_blank" rel="noopener"><img :src="src" :alt="label" loading="lazy" /></a>
      <span v-else><BusyIcon v-if="isMaking(item)" />{{ isMaking(item) ? MEDIA_STATUS[item.status] : 'Chưa có' }}</span>
    </div>
    <div class="line">
      <strong>{{ label }}</strong>
      <span v-if="item?.status" class="status" :class="'status--' + item.status"><BusyIcon v-if="isMaking(item)" />{{ item.stale ? 'Bản cũ' : MEDIA_STATUS[item.status] }}</span>
    </div>
    <p v-if="item?.stale" class="hint">Nội dung hoặc ảnh mẫu đã đổi sau khi tạo.</p>
    <p v-if="item?.error_msg" class="problem">{{ item.error_msg }}</p>
    <div v-if="item?.id && !isMaking(item)" class="actions">
      <el-button v-if="item.retry === 'poll'" size="small" @click="$emit('recover', item)">Lấy lại kết quả</el-button>
      <el-button size="small" @click="$emit('redo', item, label)">{{ item.path ? 'Tạo lại' : 'Thử lại' }}</el-button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import BusyIcon from '@/components/BusyIcon.vue'
import { MEDIA_STATUS, isMaking } from '@/utils/productReview'
import { staticUrl } from '@/utils/productExport'

const props = defineProps({ item: { type: Object, default: null }, label: { type: String, required: true }, sheet: Boolean })
defineEmits(['redo', 'recover'])
const src = computed(() => staticUrl(props.item.path))
</script>

<style scoped>
.item { min-width: 0; }
.frame { display: flex; align-items: center; justify-content: center; aspect-ratio: 9 / 16; background: var(--bg-inner); color: var(--text-muted); font-size: 13px; }
.frame a { display: block; width: 100%; height: 100%; }
.frame img { display: block; width: 100%; height: 100%; object-fit: cover; }
/* Bảng nhân vật nhiều góc: khổ ngang, hiện đủ cả ảnh */
.frame--sheet { aspect-ratio: 3 / 2; }
.frame--sheet img { object-fit: contain; }
.line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; margin-top: 8px; font-size: 13px; }
.status { font-size: 12px; color: var(--text-muted); }
.status--done { color: var(--ok); }
.status--error, .problem { color: var(--warn); }
.hint, .problem { margin: 4px 0 0; font-size: 12px; overflow-wrap: anywhere; }
.hint { color: var(--text-muted); }
.actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.actions .el-button { margin: 0; }
</style>
