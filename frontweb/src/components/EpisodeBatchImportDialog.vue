<template>
  <div class="episode-batch-import-trigger">
    <el-button size="small" @click="openDialog">
      <el-icon><Upload /></el-icon>Nhập tập hàng loạt
    </el-button>

    <el-dialog
      v-model="visible"
      title="Nhập tập hàng loạt"
      width="min(920px, 94vw)"
      append-to-body
      destroy-on-close
      @close="resetState"
    >
      <div class="batch-import-dialog">
        <el-tabs v-model="activeTab" class="batch-import-tabs">
          <el-tab-pane label="1. Cài đặt nhập" name="config">
            <div class="batch-import-panel">
              <div class="batch-import-toolbar">
                <input ref="fileInputRef" type="file" accept=".txt,text/plain" style="display:none" @change="onFileChange" />
                <el-button @click="fileInputRef?.click()">
                  <el-icon><Upload /></el-icon>Chọn file TXT
                </el-button>
                <span class="batch-import-file" :class="{ 'is-empty': !fileName }">
                  {{ fileName || 'Chưa chọn file' }}
                </span>
              </div>

              <el-form label-width="150px" class="batch-import-form">
                <el-form-item label="Regex chương">
                  <el-input v-model="chapterPattern" placeholder="Ví dụ: ^\s*(Chương\s*\d+[^\n]*)" />
                </el-form-item>
                <el-form-item label="Số chương mỗi tập">
                  <el-input-number v-model="chaptersPerEpisode" :min="1" :max="100" />
                </el-form-item>
              </el-form>

              <div class="batch-import-tip-block">
                <div class="batch-import-tip">Nhập file .txt chứa nguyên văn tiểu thuyết hoặc kịch bản đã chuẩn bị vào hệ thống</div>
                <div class="batch-import-tip">Vui lòng nhập đúng biểu thức chính quy để khớp tiêu đề chương.</div>
                <div class="batch-import-tip">Ví dụ: <code class="batch-import-code">^\s*(Chương\s*\d+[^\n]*)</code></div>
                <div class="batch-import-tip">Bấm “Xác nhận cấu hình nhập” sẽ phân tích chương rồi chuyển sang trang xem trước.</div>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="2. Xem trước và xác nhận" name="preview" :disabled="!previewReady">
            <div class="batch-import-panel">
              <template v-if="previewEpisodes.length">
                <div class="batch-import-preview-header">
                  <span>Nhận diện được {{ previewChapters.length }} chương, dự kiến nhập {{ previewEpisodes.length }} tập</span>
                </div>
                <el-table :data="previewEpisodes" border stripe height="420" class="batch-import-preview-table">
                  <el-table-column prop="episode_number" label="Số tập" width="80" align="center" />
                  <el-table-column prop="title" label="Tiêu đề tập" min-width="220" show-overflow-tooltip />
                  <el-table-column label="Gồm các chương" min-width="260" show-overflow-tooltip>
                    <template #default="scope">
                      {{ scope.row.chapter_titles.join(',') || 'Tiêu đề chương không nhận diện được' }}
                    </template>
                  </el-table-column>
                  <el-table-column label="Xem trước nội dung" min-width="320" show-overflow-tooltip>
                    <template #default="scope">
                      <div class="batch-import-preview-cell batch-import-preview-cell--single-line">
                        {{ scope.row.script_content || 'Chưa có nội dung' }}
                      </div>
                    </template>
                  </el-table-column>
                </el-table>
              </template>
              <div v-else class="batch-import-empty">Vui lòng xác nhận cấu hình nhập ở bước trước</div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
      <template #footer>
        <el-button @click="visible = false">Huỷ</el-button>
        <el-button v-if="activeTab === 'preview'" @click="activeTab = 'config'">Bước trước</el-button>
        <el-button
          v-if="activeTab === 'config'"
          type="primary"
          :disabled="!rawText.trim()"
          @click="confirmConfig"
        >Xác nhận cấu hình nhập</el-button>
        <el-button
          v-else
          type="primary"
          :disabled="!previewEpisodes.length"
          :loading="importing"
          @click="confirmImport"
        >Xác nhận nhập số tập</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Upload } from '@element-plus/icons-vue'

const props = defineProps({
  startEpisodeNumber: {
    type: Number,
    default: 1,
  },
})

const emit = defineEmits(['import'])

const visible = ref(false)
const activeTab = ref('config')
const previewReady = ref(false)
const importing = ref(false)
const fileInputRef = ref(null)
const fileName = ref('')
const rawText = ref('')
const DEFAULT_CHAPTER_PATTERN = '^\\s*((?:(?:Chương|Tập)\\s*\\d+|Hồi\\s*\\d+(?=\\s*(?:$|[:\uff1a.\\-–—|])))[^\\n\\r]*)'
const chapterPattern = ref(DEFAULT_CHAPTER_PATTERN)
const chaptersPerEpisode = ref(1)
const previewChapters = ref([])
const previewEpisodes = ref([])

function openDialog() {
  visible.value = true
  activeTab.value = 'config'
}

defineExpose({
  openDialog,
})

function resetState() {
  visible.value = false
  activeTab.value = 'config'
  previewReady.value = false
  importing.value = false
  fileName.value = ''
  rawText.value = ''
  chapterPattern.value = DEFAULT_CHAPTER_PATTERN
  chaptersPerEpisode.value = 1
  previewChapters.value = []
  previewEpisodes.value = []
  if (fileInputRef.value) fileInputRef.value.value = ''
}

function onFileChange(event) {
  const file = event.target?.files?.[0]
  if (!file) return
  fileName.value = file.name
  previewReady.value = false
  previewChapters.value = []
  previewEpisodes.value = []
  const reader = new FileReader()
  reader.onload = (ev) => {
    rawText.value = String(ev.target?.result || '')
  }
  reader.onerror = () => {
    ElMessage.error('Đọc file thất bại')
  }
  reader.readAsText(file, 'utf-8')
}

function createChapterRegex(pattern) {
  const source = String(pattern || '').trim()
  if (!source) throw new Error('Vui lòng nhập regex chương')
  try {
    return new RegExp(source, 'gmi')
  } catch {
    throw new Error('Regex chương sai định dạng')
  }
}

function splitNovelChapters(text, pattern) {
  const normalized = String(text || '').normalize('NFC').replace(/\r\n/g, '\n').trim()
  if (!normalized) return []
  const regex = createChapterRegex(pattern)
  const matches = [...normalized.matchAll(regex)]
  if (!matches.length) throw new Error('Không khớp chương nào, hãy chỉnh regex chương')
  return matches.map((match, index) => {
    const title = String(match[1] || match[0] || '').trim()
    const titleStart = match.index ?? 0
    const contentStart = titleStart + String(match[0] || '').length
    const nextTitleStart = index + 1 < matches.length
      ? (matches[index + 1].index ?? normalized.length)
      : normalized.length
    const content = normalized.slice(contentStart, nextTitleStart).trim()
    return {
      title: title || `Chương ${index + 1}`,
      content,
    }
  }).filter((chapter) => chapter.title || chapter.content)
}

function buildEpisodesFromChapters(chapters, sizeValue) {
  const size = Math.max(1, Number(sizeValue) || 1)
  return chapters.reduce((list, chapter, index) => {
    const groupIndex = Math.floor(index / size)
    if (!list[groupIndex]) {
      list[groupIndex] = {
        title: '',
        script_content: '',
        chapter_titles: [],
      }
    }
    list[groupIndex].chapter_titles.push(chapter.title)
    list[groupIndex].script_content = [list[groupIndex].script_content, `${chapter.title}\n${chapter.content}`].filter(Boolean).join('\n\n')
    return list
  }, []).map((episode, index) => ({
    episode_number: props.startEpisodeNumber + index,
    title: episode.chapter_titles.length === 1
      ? episode.chapter_titles[0]
      : `${episode.chapter_titles[0]} - ${episode.chapter_titles[episode.chapter_titles.length - 1]}`,
    script_content: episode.script_content,
    chapter_titles: episode.chapter_titles,
  }))
}

function confirmConfig() {
  if (!rawText.value.trim()) {
    ElMessage.warning('Vui lòng chọn file TXT trước')
    return
  }
  try {
    const chapters = splitNovelChapters(rawText.value, chapterPattern.value)
    const episodes = buildEpisodesFromChapters(chapters, chaptersPerEpisode.value)
    if (!episodes.length) {
      ElMessage.warning('Chưa tạo được tập nào để nhập')
      return
    }
    previewChapters.value = chapters
    previewEpisodes.value = episodes
    previewReady.value = true
    activeTab.value = 'preview'
    ElMessage.success(`Đã nhận diện ${chapters.length} chương, có thể nhập ${episodes.length} tập`)
  } catch (e) {
    previewReady.value = false
    previewChapters.value = []
    previewEpisodes.value = []
    ElMessage.error(e.message || 'Xem trước chương thất bại')
  }
}

async function confirmImport() {
  if (!previewEpisodes.value.length) {
    ElMessage.warning('Vui lòng hoàn tất xem trước')
    return
  }
  importing.value = true
  try {
    await emit('import', previewEpisodes.value.map((episode) => ({
      episode_number: episode.episode_number,
      title: episode.title,
      script_content: episode.script_content,
      description: null,
      duration: 0,
    })))
    ElMessage.success(`Đã nhập ${previewEpisodes.value.length} tập`)
    resetState()
  } catch (e) {
    ElMessage.error(e.message || 'Nhập hàng loạt thất bại')
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.episode-batch-import-trigger { display: inline-flex; }
.batch-import-dialog { display: flex; flex-direction: column; }
.batch-import-tabs { width: 100%; }
.batch-import-panel { display: flex; flex-direction: column; gap: 16px; min-height: 420px; }
.batch-import-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.batch-import-file { font-size: 0.85rem; color: var(--text-muted); }
.batch-import-file.is-empty { color: var(--text-subtle); }
.batch-import-form { margin-bottom: 0; }
.batch-import-tip-block { display: flex; flex-direction: column; gap: 8px; }
.batch-import-tip { font-size: 0.82rem; color: var(--text-subtle); }
.batch-import-code { color: var(--info); font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace; }
.batch-import-empty { min-height: 320px; display: flex; align-items: center; justify-content: center; color: var(--text-subtle); border: 1px dashed var(--border-muted); border-radius: 3px; }
.batch-import-preview-header { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-bottom: 12px; color: var(--info); font-size: 0.85rem; flex-wrap: wrap; }
.batch-import-preview-table :deep(.el-table) { color: var(--text-primary); }
.batch-import-preview-table :deep(.el-table__inner-wrapper::before) { display: none; }
.batch-import-preview-table :deep(th.el-table__cell) { color: var(--text-bright); }
.batch-import-preview-table :deep(td.el-table__cell) { vertical-align: top; }
.batch-import-preview-cell { line-height: 1.6; white-space: pre-wrap; color: var(--text-primary); }
.batch-import-preview-cell--single-line { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; }
</style>
