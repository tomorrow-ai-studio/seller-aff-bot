<template>
  <section class="slot" aria-labelledby="slot-parallel">
    <h3 id="slot-parallel">Số việc cùng lúc</h3>
    <p class="use">Số ảnh hoặc video AI được tạo song song. Số cao thì làm nhiều sản phẩm một lúc nhanh hơn, giá mỗi video không đổi.</p>
    <el-select :model-value="parallel" class="pick" aria-label="Số việc cùng lúc" :disabled="parallel === null || saving" @change="save">
      <el-option v-for="n in 4" :key="n" :value="n" :label="String(n)" />
    </el-select>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { productAPI } from '@/api/products'

const parallel = ref(null)
const saving = ref(false)

onMounted(() => {
  productAPI.media().then((r) => { parallel.value = r.parallel }).catch(() => {})
})

async function save(n) {
  saving.value = true
  try {
    await productAPI.setParallel(n)
    parallel.value = n
    ElMessage.success('Đã lưu')
  } catch (_) { /* request đã báo lỗi */ } finally {
    saving.value = false
  }
}
</script>

<style scoped>
h3 { margin: 0; font-size: 16px; }
.use { margin: 4px 0 14px; font-size: 13px; color: var(--text-muted); }
.pick { width: 96px; }
</style>
