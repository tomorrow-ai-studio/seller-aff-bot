<template>
  <section class="claude-plan" aria-labelledby="claude-plan-title">
    <div>
      <h2 id="claude-plan-title">Gói Claude</h2>
      <p>Dùng hạn mức gói Claude qua Claude Code trên máy này cho kịch bản, phân cảnh, prompt và đọc ảnh. Không tạo được ảnh, video, giọng nói; trợ lý trò chuyện chưa dùng được gói này.</p>
    </div>
    <p v-if="account.connected">
      {{ account.enabled ? 'Đang dùng gói Claude' : 'Đã đăng nhập Claude Code' }}<span v-if="account.email"> · {{ account.email }}</span>
    </p>
    <p v-else-if="account.installed === false">Không tìm thấy Claude Code trên máy này. Hãy cài đặt rồi bấm “Kiểm tra lại”.</p>
    <template v-else-if="account.installed">
      <template v-if="account.loginUrl">
        <p>Đăng nhập trong trang vừa mở (hoặc <a :href="account.loginUrl" target="_blank" rel="noopener noreferrer">mở trang đăng nhập Claude</a>). Nếu trang hiện một mã, hãy dán vào đây.</p>
        <div class="actions">
          <el-input v-model="code" aria-label="Mã đăng nhập Claude" placeholder="Dán mã đăng nhập" :disabled="busy" @keyup.enter="submitCode" />
          <el-button type="primary" :loading="busy" :disabled="!code.trim()" @click="submitCode">Xác nhận mã</el-button>
          <el-button :disabled="busy" @click="cancelLogin">Huỷ</el-button>
        </div>
      </template>
      <p v-else>Chưa đăng nhập gói Claude. Đăng nhập ở đây cũng là đăng nhập cho Claude Code trên máy này.</p>
    </template>
    <p v-if="account.enabled">Khi đang bật, Claude được dùng thay cho Gói ChatGPT và các cấu hình văn bản khác.</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div v-if="account.connected" class="actions">
      <el-select
        :model-value="account.model"
        aria-label="Mô hình Claude"
        :disabled="busy"
        @change="selectModel"
      >
        <el-option v-for="model in account.models" :key="model.slug" :label="model.name" :value="model.slug" />
      </el-select>
      <a href="https://claude.ai/settings/usage" target="_blank" rel="noopener noreferrer">Quản lý mức sử dụng</a>
    </div>
    <div class="actions">
      <el-button v-if="account.installed && !account.connected && !account.loginUrl" type="primary" :loading="busy" @click="startLogin">Đăng nhập Claude</el-button>
      <el-button v-if="account.connected && !account.enabled" type="primary" :loading="busy" @click="enable">Dùng gói Claude</el-button>
      <el-button v-if="account.enabled" :disabled="busy" @click="disable">Ngừng dùng</el-button>
      <el-button :disabled="busy" @click="refresh">Kiểm tra lại</el-button>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { claudeAPI } from '@/api/claude'

const account = ref({})
const selected = ref('')
const busy = ref(false)
const error = ref('')
const code = ref('')
let poll

async function perform(action) {
  busy.value = true
  error.value = ''
  try {
    account.value = await action()
  } catch (err) {
    error.value = err.message
    account.value = await claudeAPI.status().catch(() => account.value)
  } finally {
    busy.value = false
  }
}

function refresh() {
  return perform(claudeAPI.status)
}

function enable() {
  return perform(() => claudeAPI.enable(selected.value || account.value.model))
}

function disable() {
  return perform(claudeAPI.disable)
}

function selectModel(model) {
  selected.value = model
  if (account.value.enabled) return enable()
  account.value = { ...account.value, model }
}

function startLogin() {
  code.value = ''
  return perform(claudeAPI.login)
}

function submitCode() {
  if (busy.value || !code.value.trim()) return
  return perform(() => claudeAPI.submitCode(code.value))
}

function cancelLogin() {
  return perform(claudeAPI.cancelLogin)
}

onMounted(() => {
  refresh()
  // Trình duyệt có thể tự hoàn tất đăng nhập mà không cần dán mã.
  poll = setInterval(async () => {
    if (!account.value.loginUrl || busy.value) return
    account.value = await claudeAPI.status().catch(() => account.value)
  }, 3000)
})
onBeforeUnmount(() => clearInterval(poll))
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
