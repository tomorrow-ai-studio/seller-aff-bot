<template>
  <section class="chatgpt-plan" aria-labelledby="chatgpt-plan-title">
    <div>
      <h2 id="chatgpt-plan-title">Gói ChatGPT</h2>
      <p>Đăng nhập để dùng hạn mức ChatGPT cho trợ lý, kịch bản, phân cảnh và prompt.</p>
    </div>
    <p v-if="account.connected">
      Đang dùng gói ChatGPT<span v-if="account.email"> · {{ account.email }}</span>
    </p>
    <p v-else-if="account.enabled">Cần kết nối lại tài khoản ChatGPT.</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div v-if="account.connected" class="actions">
      <el-select
        :model-value="account.model || models[0]?.slug"
        aria-label="Mô hình ChatGPT"
        placeholder="Mô hình ChatGPT"
        :disabled="busy || !models.length"
        @change="selectModel"
      >
        <el-option v-for="model in models" :key="model.slug" :label="model.name" :value="model.slug" />
      </el-select>
      <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">Quản lý mức sử dụng</a>
    </div>
    <template v-if="account.pending">
      <p>Nếu sau khi cấp quyền, trình duyệt báo không mở được trang 127.0.0.1, hãy sao chép toàn bộ địa chỉ của trang đó và dán vào đây.</p>
      <div class="actions">
        <el-input
          v-model="callbackUrl" placeholder="http://127.0.0.1:…/auth/callback?…" aria-label="Địa chỉ trang 127.0.0.1"
          autocomplete="off" @keyup.enter="submitCallback"
        />
        <el-button type="primary" :loading="submitting" :disabled="!callbackUrl.trim()" @click="submitCallback">Xác nhận</el-button>
      </div>
    </template>
    <div class="actions">
      <template v-if="account.pending">
        <a v-if="authorizationUrl" :href="authorizationUrl" target="_blank" rel="noopener noreferrer" data-oai-siwc-button>
          Mở trang cấp quyền ChatGPT
        </a>
        <span v-else>Đang chờ cấp quyền trên trang ChatGPT.</span>
        <el-button :disabled="busy" @click="cancel">Huỷ đăng nhập</el-button>
      </template>
      <template v-else>
        <el-button type="primary" data-oai-siwc-button :loading="busy" @click="start(false)">
          {{ account.connected ? 'Kết nối lại ChatGPT' : 'Tiếp tục với ChatGPT' }}
        </el-button>
        <el-button v-if="account.registered" :disabled="busy" @click="start(true)">Dùng tài khoản khác</el-button>
        <el-button v-if="account.enabled" :disabled="busy" @click="signOut">Đăng xuất</el-button>
      </template>
    </div>
  </section>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { chatgptAPI } from '@/api/chatgpt'

const emit = defineEmits(['status-change'])

const account = ref({})
const authorizationUrl = ref('')
const callbackUrl = ref('')
const submitting = ref(false)
const models = ref([])
const busy = ref(false)
const error = ref('')
let timer
let stopped = false

async function refresh() {
  clearTimeout(timer)
  const previous = account.value
  account.value = await chatgptAPI.status()
  if (stopped) return
  emit('status-change', account.value)
  if (account.value.pending) {
    timer = setTimeout(() => perform(refresh, false), 1500)
    return
  }
  authorizationUrl.value = ''
  callbackUrl.value = ''
  error.value = account.value.error
  if (!account.value.connected) models.value = []
  else if (previous.pending || !models.value.length) models.value = await chatgptAPI.models()
}

async function perform(action, resetError = true) {
  if (busy.value) {
    if (!resetError && !stopped) timer = setTimeout(() => perform(action, false), 1500)
    return
  }
  busy.value = true
  if (resetError) error.value = ''
  try {
    await action()
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}

function start(newAccount) {
  return perform(async () => {
    const result = await chatgptAPI.start(newAccount)
    authorizationUrl.value = result.authorizationUrl
    await refresh()
  })
}

function selectModel(model) {
  return perform(async () => {
    account.value = await chatgptAPI.select(model)
    if (!stopped) emit('status-change', account.value)
  })
}

async function submitCallback() {
  if (submitting.value || !callbackUrl.value.trim()) return
  submitting.value = true
  // Đợi lượt hỏi trạng thái đang chạy, nếu không perform sẽ bỏ qua lần bấm này
  while (busy.value) await new Promise((resolve) => setTimeout(resolve, 100))
  await perform(async () => {
    await chatgptAPI.submitCallback(callbackUrl.value)
    await refresh()
  })
  submitting.value = false
}

function cancel() {
  return perform(async () => {
    await chatgptAPI.cancel()
    await refresh()
  })
}

function signOut() {
  return perform(async () => {
    const { revoked } = await chatgptAPI.signOut()
    await refresh()
    if (!revoked) error.value = 'Đã đăng xuất trên máy. Bạn có thể thu hồi quyền ứng dụng trong cài đặt ChatGPT.'
  })
}

onMounted(() => perform(refresh))
onUnmounted(() => {
  stopped = true
  clearTimeout(timer)
})
</script>

<style scoped>
.chatgpt-plan {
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
.el-input { width: min(420px, 100%); }
a { color: var(--el-color-primary); }
.error { color: var(--el-color-danger); }
</style>
