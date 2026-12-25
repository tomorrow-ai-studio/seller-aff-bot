<template>
  <div v-loading="loading" class="studio-list">
    <header class="studio-list-header">
      <div>
        <el-button text class="back-btn" @click="router.push('/')">Quay lại dự án</el-button>
        <h1>Canvas tự do</h1>
      </div>
      <el-button v-if="canvases.length" type="primary" :loading="creating" @click="onCreate">Canvas mới</el-button>
    </header>

    <p v-if="error" class="studio-list-error">{{ error }}</p>

    <div v-else-if="!loading && canvases.length === 0" class="studio-list-empty">
      <p>Chưa có canvas nào</p>
      <el-button type="primary" :loading="creating" @click="onCreate">Canvas mới</el-button>
    </div>

    <div v-else class="studio-list-grid">
      <button
        v-for="canvas in canvases"
        :key="canvas.id"
        type="button"
        class="studio-card"
        @click="router.push('/studio/' + canvas.id)"
      >
        <span class="studio-card-title">{{ canvas.title || 'Canvas chưa đặt tên' }}</span>
        <span class="studio-card-time">{{ formatTime(canvas.updated_at) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { create, list } from '@/api/freeCanvas'

const router = useRouter()
const loading = ref(true)
const creating = ref(false)
const error = ref('')
const canvases = ref([])

function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const rows = await list()
    canvases.value = Array.isArray(rows) ? rows : []
  } catch (err) {
    canvases.value = []
    error.value = err?.message || 'Tải danh sách canvas thất bại'
  } finally {
    loading.value = false
  }
}

async function onCreate() {
  if (creating.value) return
  creating.value = true
  try {
    const canvas = await create('Canvas chưa đặt tên')
    if (canvas?.id == null) return
    await router.push('/studio/' + canvas.id)
  } catch {
    // Interceptor đã thông báo
  } finally {
    creating.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.studio-list {
  min-height: 100vh;
  padding: 24px 20px 48px;
  background: var(--bg-page);
  color: var(--text-primary);
}
.studio-list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  max-width: 1080px;
  margin: 0 auto 24px;
}
.back-btn {
  padding-left: 0;
  padding-right: 0;
}
.studio-list-header h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}
.studio-list-error,
.studio-list-empty {
  max-width: 1080px;
  margin: 48px auto;
  text-align: center;
  color: var(--text-muted);
}
.studio-list-empty p {
  margin: 0 0 16px;
  font-size: 1rem;
}
.studio-list-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
  max-width: 1080px;
  margin: 0 auto;
}
.studio-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 18px 16px;
  text-align: left;
  border: 2px solid var(--ink-line);
  border-radius: 2px;
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
}
.studio-card:hover {
  background: var(--bg-inner);
}
.studio-card-title {
  font-size: 1rem;
  font-weight: 600;
}
.studio-card-time {
  font-size: 0.8rem;
  color: var(--text-muted);
}
</style>
