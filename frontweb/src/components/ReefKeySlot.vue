<template>
  <section class="slot" aria-labelledby="slot-reef">
    <div class="head">
      <h3 id="slot-reef">Lấy sản phẩm</h3>
      <el-text v-if="hasKey !== null" size="small" :type="hasKey ? 'success' : 'warning'">{{ hasKey ? 'Đã có khóa' : 'Chưa có khóa' }}</el-text>
    </div>
    <p class="use">ReefAPI lấy ảnh và mô tả từ TikTok Shop, 2 điểm mỗi sản phẩm. <a href="https://reefapi.com/signup" target="_blank" rel="noopener">Tạo khóa ở ReefAPI</a></p>
    <form v-if="hasKey === false || editing" @submit.prevent="save">
      <label for="reef-key">Khóa ReefAPI</label>
      <div class="row">
        <el-input id="reef-key" v-model="key" type="password" autocomplete="off" />
        <el-button native-type="submit" :loading="saving" :disabled="!key.trim()">Lưu khóa</el-button>
        <el-button v-if="hasKey" text @click="editing = false; key = ''">Huỷ</el-button>
      </div>
    </form>
    <el-button v-else-if="hasKey" @click="editing = true">Đổi khóa ReefAPI</el-button>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { productAPI } from '@/api/products'

const hasKey = ref(null)
const editing = ref(false)
const key = ref('')
const saving = ref(false)

onMounted(() => {
  productAPI.source().then((r) => { hasKey.value = r.has_key }).catch(() => {})
})

async function save() {
  saving.value = true
  try {
    const r = await productAPI.saveKey(key.value)
    key.value = ''
    hasKey.value = true
    editing.value = false
    ElMessage.success(r.remaining == null ? 'Đã lưu khóa' : `Đã lưu khóa, còn ${r.remaining} điểm`)
  } catch (_) { /* request đã báo lỗi */ } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
h3 { margin: 0; font-size: 16px; }
.use { margin: 4px 0 14px; font-size: 13px; color: var(--text-muted); }
label { display: block; margin-bottom: 4px; font-size: 12px; color: var(--text-muted); }
.row { display: flex; gap: 8px; }
.row .el-button { margin: 0; }
</style>
