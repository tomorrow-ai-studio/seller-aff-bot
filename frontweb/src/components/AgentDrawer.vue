<template>
  <el-drawer :model-value="open" title="Trợ lý" direction="rtl" size="min(400px, 100%)" @close="emit('update:open', false)">
    <div class="agent-drawer">
      <div>
        <span v-if="assistantSource">{{ assistantSource }} · </span>
        <router-link :to="{ name: 'ai-config' }">
          Cấu hình AI
        </router-link>
      </div>
      <el-select
        v-if="showEpisodePicker"
        :model-value="agent.episodeId"
        class="episode-picker"
        placeholder="Tập hiện tại"
        clearable
        @change="agent.setEpisodeId"
      >
        <el-option
          v-for="episode in agent.episodes"
          :key="episode.id"
          :label="episode.title || ('Tập ' + (episode.episode_number || ''))"
          :value="episode.id"
        />
      </el-select>

      <div ref="logRef" class="log">
        <p v-if="!messages.length && !errorText" class="empty">Để tôi xem dự án này, hoặc sửa kịch bản, nhân vật, bối cảnh và phân cảnh.</p>
        <article v-for="(message, index) in messages" :key="index" class="bubble" :class="message.role">
          <p v-if="message.text">{{ message.text }}</p>
          <p v-if="message.summary" class="summary">{{ message.summary }}</p>
          <img v-if="thumb(message)" :src="thumb(message)" alt="" />
          <div v-if="message.approval && message.approval.pending" class="approval">
            <span>Xoá {{ message.approval.label || 'Mục này' }}?</span>
            <el-button size="small" type="danger" @click="decide(message, true)">Cho phép</el-button>
            <el-button size="small" @click="decide(message, false)">Từ chối</el-button>
          </div>
        </article>
        <p v-if="errorText" class="error">{{ errorText }}</p>
      </div>

      <form class="composer" @submit.prevent="send">
        <el-input v-model="draft" type="textarea" :rows="3" placeholder="Bạn muốn sửa gì" :disabled="busy" />
        <el-button type="primary" native-type="submit" :loading="busy" :disabled="!draft.trim()">Gửi</el-button>
      </form>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { agentAPI } from '@/api/agent'
import { chatgptAPI } from '@/api/chatgpt'
import { taskAPI } from '@/api/task'
import { useAgentContext } from '@/stores/agentContext'
import { createTaskWatcher } from '@/utils/taskWatcher'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaId: { type: Number, required: true },
})
const emit = defineEmits(['update:open'])

const route = useRoute()
const agent = useAgentContext()
const messages = ref([])
const assistantSource = ref('')
const draft = ref('')
const busy = ref(false)
const errorText = ref('')
const logRef = ref(null)
const taskWatcher = createTaskWatcher({
  getTask: (taskId) => taskAPI.get(taskId),
})
const showEpisodePicker = computed(() => route.name === 'drama-detail')

function thumb(message) {
  if (message.localPath) return `/static/${String(message.localPath).replace(/^\//, '')}`
  return message.imageUrl || ''
}

function scrollDown() {
  nextTick(() => {
    if (logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight
  })
}

function notifyChanged(toolName) {
  if (toolName === 'get_current_project' || toolName === 'get_task') return
  window.dispatchEvent(new CustomEvent('lmd-agent-changed', { detail: { dramaId: props.dramaId } }))
}

function taskResult(data) {
  const raw = data?.result
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch (_) {
    return {}
  }
}

function watchTask(taskId, message) {
  taskWatcher.watch(taskId, ({ status, task }) => {
    if (status === 'timeout') {
      message.summary = 'Việc tạo vẫn chạy nền, đã ngừng tự kiểm tra; xong sẽ xem được kết quả trong thư viện media'
      return
    }
    const result = taskResult(task)
    message.imageUrl = result.image_url || message.imageUrl
    message.localPath = result.local_path || message.localPath
    if (status === 'failed') {
      message.summary = task.error || task.message || 'Tạo thất bại'
    } else if (result.count != null) {
      message.summary = `Đã xong, tổng ${result.count} mục`
    } else {
      message.summary = 'Đã xong'
    }
    notifyChanged('generate_image')
  })
}

function onEvent(event) {
  if (!event || !event.type) return
  if (event.type === 'text-delta') {
    const last = messages.value[messages.value.length - 1]
    if (last && last.role === 'assistant' && last.streaming) last.text += event.text || ''
    else messages.value.push({ role: 'assistant', text: event.text || '', streaming: true })
  } else if (event.type === 'tool-call') {
    messages.value.push({ role: 'assistant', text: '', summary: `Đang dùng ${event.toolName || 'Công cụ'}` })
  } else if (event.type === 'tool-result') {
    const message = {
      role: 'assistant',
      text: '',
      summary: event.summary || '',
      imageUrl: event.imageUrl,
      localPath: event.localPath,
      taskId: event.taskId,
    }
    messages.value.push(message)
    if (event.ok) notifyChanged(event.toolName)
    if (event.taskId) watchTask(event.taskId, message)
  } else if (event.type === 'tool-call-approval') {
    messages.value.push({
      role: 'assistant',
      text: '',
      approval: {
        pending: true,
        runId: event.runId,
        toolCallId: event.toolCallId,
        label: event.label || '',
      },
    })
  } else if (event.type === 'error') {
    errorText.value = event.message || 'Hội thoại thất bại'
  }
  scrollDown()
}

function chatBody(extra) {
  const body = { dramaId: props.dramaId, ...extra }
  if (agent.episodeId) body.episodeId = agent.episodeId
  return body
}

async function send() {
  const message = draft.value.trim()
  if (!message || busy.value) return
  draft.value = ''
  errorText.value = ''
  messages.value.push({ role: 'user', text: message })
  busy.value = true
  scrollDown()
  try {
    await agentAPI.chat(chatBody({ message }), onEvent)
  } catch (err) {
    errorText.value = err.message || 'Hội thoại thất bại'
  } finally {
    busy.value = false
    for (const item of messages.value) item.streaming = false
  }
}

async function decide(message, approved) {
  const card = message.approval
  if (!card || !card.pending) return
  card.pending = false
  errorText.value = ''
  busy.value = true
  try {
    const call = approved ? agentAPI.approve : agentAPI.decline
    await call(chatBody({ runId: card.runId, toolCallId: card.toolCallId }), onEvent)
  } catch (err) {
    errorText.value = err.message || 'Xác nhận thất bại'
    card.pending = true
  } finally {
    busy.value = false
  }
}

async function loadHistory() {
  errorText.value = ''
  try {
    const data = await agentAPI.history(props.dramaId)
    messages.value = (data?.messages || []).map((item) => ({ role: item.role || 'assistant', text: item.text || '' }))
    for (const pending of data?.pendingApprovals || []) {
      messages.value.push({
        role: 'assistant',
        text: '',
        approval: { pending: true, runId: pending.runId, toolCallId: pending.toolCallId, label: pending.label || '' },
      })
    }
    scrollDown()
  } catch (err) {
    errorText.value = err.message || 'Trợ lý chưa sẵn sàng'
  }
}

watch(() => props.open, (open) => {
  if (!open) return
  chatgptAPI.textProvider().then(({ source }) => {
    assistantSource.value = { chatgpt: 'Đang dùng gói ChatGPT', claude: 'Đang dùng gói Claude' }[source] || ''
  }).catch(() => { assistantSource.value = '' })
  loadHistory()
})

watch(() => props.dramaId, () => {
  messages.value = []
  if (props.open) loadHistory()
})

onBeforeUnmount(() => {
  taskWatcher.stopAll()
})
</script>

<style scoped>
.agent-drawer {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 12px;
}
.episode-picker { width: 100%; }
.log {
  flex: 1;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.empty, .summary, .error { margin: 0; color: var(--text-muted); font-size: 13px; }
.error { color: var(--danger); }
.bubble {
  padding: 8px 10px;
  border-radius: 3px;
  background: var(--bg-inner);
  border: 1px solid var(--border-color);
}
.bubble.user { align-self: flex-end; background: var(--bg-hover); }
.bubble p { margin: 0; white-space: pre-wrap; }
.bubble img { display: block; width: 100%; margin-top: 8px; border-radius: 3px; }
.approval .el-button { margin: 0; }
.approval { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
.composer { display: flex; flex-direction: column; gap: 8px; }
</style>
