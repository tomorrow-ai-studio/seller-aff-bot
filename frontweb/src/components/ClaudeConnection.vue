<template>
  <section class="claude-plan" aria-labelledby="claude-connection-title">
    <div>
      <h2 id="claude-connection-title">Gói Claude</h2>
      <p>Đăng nhập để dùng hạn mức gói Claude cho kịch bản, phân cảnh và prompt.</p>
    </div>
    <p v-if="account.connected">
      {{ active ? 'Đang dùng gói Claude' : 'Đã đăng nhập gói Claude' }}<span v-if="account.email"> · {{ account.email }}</span>
    </p>
    <p v-else-if="account.installed === false">Không tìm thấy Claude Code trên máy này.</p>
    <p v-else-if="account.installed && !account.loginUrl">Chưa đăng nhập gói Claude.</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div v-if="account.connected" class="actions">
      <el-select
        :model-value="model || account.model"
        aria-label="Mô hình Claude"
        :disabled="busy"
        @change="$emit('select-model', $event)"
      >
        <el-option v-for="item in account.models" :key="item.slug" :label="item.name" :value="item.slug" />
      </el-select>
      <a href="https://claude.ai/settings/usage" target="_blank" rel="noopener noreferrer">Quản lý mức sử dụng</a>
    </div>
    <template v-if="account.loginUrl">
      <p><a :href="account.loginUrl" target="_blank" rel="noopener noreferrer">Mở trang đăng nhập Claude</a>. Nếu trang hiện một mã, hãy dán vào đây.</p>
      <div class="actions">
        <el-input
          v-model="code" placeholder="Mã đăng nhập Claude" aria-label="Mã đăng nhập Claude"
          :disabled="busy" @keyup.enter="submitCode"
        />
        <el-button type="primary" :loading="busy" :disabled="!code.trim()" @click="submitCode">Xác nhận mã</el-button>
        <el-button :disabled="busy" @click="run(claudeConnectionAPI.cancel)">Huỷ đăng nhập</el-button>
      </div>
    </template>
    <div v-else class="actions">
      <el-button v-if="account.installed" type="primary" :loading="busy" @click="run(claudeConnectionAPI.login)">
        {{ account.connected ? 'Kết nối lại Claude' : 'Đăng nhập Claude' }}
      </el-button>
      <el-button :disabled="busy" @click="run(claudeConnectionAPI.status)">Kiểm tra lại</el-button>
    </div>
  </section>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { claudeConnectionAPI } from '@/api/chatgpt'

defineProps({ model: { type: String, default: '' }, active: Boolean })
const emit = defineEmits(['status-change', 'select-model'])

const account = ref({})
const code = ref('')
const busy = ref(false)
const error = ref('')
let timer

async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const wasConnected = account.value.connected
    account.value = await action()
    if (account.value.connected !== wasConnected) emit('status-change')
    if (account.value.connected) code.value = ''
  } catch (failure) {
    error.value = failure.message
  } finally {
    busy.value = false
  }
}

function submitCode() {
  if (code.value.trim()) return run(() => claudeConnectionAPI.submit(code.value))
}

onMounted(() => {
  run(claudeConnectionAPI.status)
  timer = setInterval(() => {
    if (account.value.loginUrl) run(claudeConnectionAPI.status)
  }, 3000)
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.claude-plan {
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  border-radius: 3px;
  padding: 20px;
  margin-bottom: 20px;
}
h2 { margin: 0 0 6px; font-size: 18px; }
p { margin: 0 0 12px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 8px; }
.actions :deep(.el-button) { margin: 0; }
.el-select { width: min(270px, 100%); }
.el-input { width: min(320px, 100%); }
a { color: var(--el-color-primary); }
.error { color: var(--el-color-danger); }
</style>
