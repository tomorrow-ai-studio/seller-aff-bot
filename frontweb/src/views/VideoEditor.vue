<template>
  <div class="editor">
    <header class="top">
      <el-button :icon="ArrowLeft" text aria-label="Về trang phim" @click="back">Trang phim</el-button>
      <h1>Dựng phim<template v-if="episode.number"><span>Tập {{ episode.number }}: {{ episode.title }}</span></template></h1>
      <template v-if="doc">
        <span class="state" :class="saveState" role="status">
          {{ STATES[saveState] }}
          <button v-if="saveState === 'error'" type="button" @click="save().catch(() => {})">Lưu lại</button>
          <button v-if="saveState === 'conflict'" type="button" @click="reload">Tải lại trang</button>
        </span>
        <span class="grow" />
        <el-button :icon="RefreshLeft" :disabled="!canUndo" title="Ctrl/Cmd + Z, tối đa 20 bước gần nhất" @click="undo">Hoàn tác</el-button>
        <el-button :icon="RefreshRight" :disabled="!canRedo" title="Ctrl/Cmd + Shift + Z" @click="redo">Làm lại</el-button>
        <el-dropdown trigger="click" @command="refresh">
          <el-button :loading="syncing">Nạp lại từ phân cảnh<template v-if="changed.length"> ({{ changed.length }})</template></el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="merge" :disabled="!changed.length">Lấy {{ changed.length }} cảnh mới, tạo lại hoặc đổi lời, giữ chỉnh sửa</el-dropdown-item>
              <el-dropdown-item command="reset">Dựng lại từ đầu</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <div v-if="tasks.export" class="exporting">
          <el-progress :percentage="tasks.export.progress" :stroke-width="8" />
          <el-button size="small" @click="cancelTask('export')">Dừng</el-button>
        </div>
        <el-button v-else type="primary" :loading="starting" :disabled="!doc.clips.length" @click="startExport">Xuất phim</el-button>
      </template>
    </header>

    <div v-if="!doc" class="wait">
      <template v-if="loadError"><p>{{ loadError }}</p><el-button @click="back">Về trang phim</el-button></template>
      <p v-else v-loading="true" class="loading">Đang đọc các video phân cảnh</p>
    </div>
    <template v-else>
      <main class="work">
        <CueList />
        <EditorPlayer />
        <EditorInspector @remove="removeSelected" />
      </main>
      <EditorTimeline ref="timeline" @remove="removeSelected" />
    </template>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, RefreshLeft, RefreshRight } from '@element-plus/icons-vue'
import CueList from '@/components/videoEditor/CueList.vue'
import EditorPlayer from '@/components/videoEditor/EditorPlayer.vue'
import EditorInspector from '@/components/videoEditor/EditorInspector.vue'
import EditorTimeline from '@/components/videoEditor/EditorTimeline.vue'
import { useVideoEditor } from '@/composables/useVideoEditor'
import { removeClip, removeCue } from '@/utils/videoEditTimeline'

const route = useRoute()
const router = useRouter()
const editor = useVideoEditor(Number(route.query.episode))
provide('videoEditor', editor)
const {
  doc, episode, changed, issues, loadError, saveState, canUndo, canRedo, playing, time, selection, tasks,
  load, save, undo, redo, sync, update, select, seek, clearRange, exportFilm, cancelTask,
} = editor

const STATES = { saved: 'Đã lưu', dirty: 'Đang chờ lưu', saving: 'Đang lưu', error: 'Chưa lưu được', conflict: 'Bản dựng đã được sửa ở nơi khác' }
const timeline = ref(null)
const syncing = ref(false)
const starting = ref(false)

function back() {
  router.push({ path: `/film/${route.params.id}`, query: { episode: route.query.episode } })
}
const reload = () => window.location.reload()

function removeSelected() {
  const chosen = selection.value
  if (!chosen) return
  if (chosen.type === 'clip' && doc.value.clips.length === 1) return ElMessage.info('Phim cần ít nhất một cảnh')
  update((d) => (chosen.type === 'cue' ? removeCue(d, chosen.id) : removeClip(d, chosen.id)))
  select(null)
}

async function refresh(command) {
  if (command === 'reset') {
    try {
      await ElMessageBox.confirm('Cảnh và câu thoại trở về như ban đầu. Kiểu phụ đề, hình và tiếng được giữ. Có thể bấm Hoàn tác để lấy lại.', 'Dựng lại từ đầu', { confirmButtonText: 'Dựng lại', cancelButtonText: 'Huỷ', closeOnClickModal: false })
    } catch (_) { return }
  }
  syncing.value = true
  try {
    clearRange()
    await sync(command === 'reset')
    ElMessage.success('Đã nạp lại từ phân cảnh')
  } catch (_) {
    // request.js đã báo lỗi
  } finally {
    syncing.value = false
  }
}

async function startExport() {
  if (issues.value.length) {
    try {
      await ElMessageBox.confirm(`${issues.value.length === 1 ? issues.value[0].message : `Mục Kiểm tra còn ${issues.value.length} vấn đề, đầu tiên là: ${issues.value[0].message}`}. Vẫn xuất phim?`, 'Xuất phim', { confirmButtonText: 'Vẫn xuất', cancelButtonText: 'Xem lại', closeOnClickModal: false })
    } catch (_) { return }
  }
  starting.value = true
  try { await exportFilm() } catch (_) { /* request.js đã báo lỗi */ } finally { starting.value = false }
}

function onKey(e) {
  if (!doc.value || e.target.closest?.('input, textarea, select, [contenteditable], .el-overlay, .el-popper')) return
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()
  let act = null
  if (mod && key === 'z') act = e.shiftKey ? redo : undo
  else if (mod && key === 'y') act = redo
  else if (mod || e.altKey) return
  else if (key === ' ') act = e.target.closest?.('button, a') ? null : () => { playing.value = !playing.value }
  else if (key === 's') act = () => timeline.value.split()
  else if (key === 'i') act = () => timeline.value.mark('from')
  else if (key === 'o') act = () => timeline.value.mark('to')
  else if (key === 'delete' || key === 'backspace') act = removeSelected
  else if ((key === 'arrowleft' || key === 'arrowright') && !e.target.closest?.('[role=slider]')) act = () => { playing.value = false; seek(time.value + (key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30)) }
  if (!act) return
  e.preventDefault()
  act()
}

onBeforeRouteLeave(async () => {
  if (!doc.value || saveState.value === 'saved') return true
  try {
    await save()
    return true
  } catch (_) {
    return ElMessageBox.confirm('Chưa lưu được các thay đổi cuối. Vẫn rời trang?', 'Rời trang dựng phim', { confirmButtonText: 'Rời trang', cancelButtonText: 'Ở lại', closeOnClickModal: false }).then(() => true, () => false)
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKey)
  load()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.editor { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; height: 100vh; height: 100dvh; background: var(--bg-page); color: var(--text-primary); }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; padding: 8px 12px; background: var(--bg-card); border-bottom: 2px solid var(--ink-line); }
.top .el-button { margin: 0; }
h1 { margin: 0; color: var(--text-bright); font-size: 16px; font-weight: 700; }
h1 span { margin-left: 10px; color: var(--text-muted); font-size: 14px; font-weight: 400; }
.grow { flex: 1; }
.state { color: var(--text-subtle); font-size: 12px; }
.state.error, .state.conflict { color: var(--danger); }
.state button { padding: 0 4px; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
.exporting { display: flex; align-items: center; gap: 10px; width: 230px; }
.exporting .el-progress { flex: 1; }
.work { display: grid; grid-template-columns: 320px minmax(0, 1fr) 320px; min-height: 0; }
.wait { display: grid; align-content: center; justify-items: center; gap: 14px; color: var(--text-muted); }
.loading { padding: 70px 40px 0; }
@media (max-width: 1150px) { .work { grid-template-columns: 260px minmax(0, 1fr) 270px; } }
@media (max-width: 820px) {
  .editor { display: block; height: auto; min-height: 100vh; }
  .work { display: flex; flex-direction: column; }
  .work > :nth-child(2) { order: -1; height: 60vh; }
  .work > :nth-child(1), .work > :nth-child(3) { max-height: 70vh; border: 0; border-top: 2px solid var(--ink-line); }
}
</style>
