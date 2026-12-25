<template>
  <div class="ai-config">
    <header class="header">
      <div class="header-inner">
        <h1 class="logo" @click="goList">
          <span class="logo-main">Video Bán Hàng</span>
        </h1>
        <span class="page-title">Cấu hình AI</span>
        <el-button class="btn-back" @click="goList">
          <el-icon><ArrowLeft /></el-icon>
          Quay lại
        </el-button>
      </div>
    </header>

    <main class="main">
      <AIConfigContent :start-chatgpt="route.query.provider === 'chatgpt'" />
    </main>
  </div>
</template>

<script setup>
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@element-plus/icons-vue'
import AIConfigContent from '@/components/AIConfigContent.vue'

const route = useRoute()
const router = useRouter()

function goList() {
  router.push({ name: 'list' })
}
</script>

<style scoped>
.ai-config {
  min-height: 100vh;
  background: var(--bg-page);
}
.header {
  background: var(--bg-inner);
  border-bottom: 1px solid var(--border-color);
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 12px 24px;
  display: flex;
  align-items: center;
  gap: 16px;
}
.logo {
  margin: 0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1;
  transition: filter 0.3s;
}
.logo-main {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-bright);
}
.logo-sub {
  font-size: 0.68rem;
  font-weight: 400;
  letter-spacing: 0.02em;
  color: var(--text-subtle);
  -webkit-text-fill-color: var(--text-subtle);
}
.page-title {
  flex: 1;
  font-size: 16px;
  color: var(--text-muted);
}
.main {
  max-width: 1200px;
  margin: 24px auto;
  background: var(--bg-card);
  border-radius: 3px;
  padding: 20px 24px;
  border: 1px solid var(--border-muted);
  box-shadow: var(--shadow);
}
</style>
