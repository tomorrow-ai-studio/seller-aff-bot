<template>
  <div class="film-list">
    <header class="header">
      <div class="header-inner">
        <h1 class="logo">
          <span class="logo-main">Video Bán Hàng</span>
        </h1>
        <!-- Vùng thao tác bên phải -->
        <div class="header-actions">
          <el-button text title="Nhân vật trong kho" @click="showCharLibrary = true">Kho nhân vật</el-button>
          <!-- Tạm ẩn, chức năng chờ hoàn thiện -->
          <!-- <el-button text title="Sáng tác tự do" @click="$router.push('/free-create')">Sáng tác tự do</el-button>
          <el-button text title="Kho tư liệu media" @click="$router.push('/media-library')">Kho tư liệu</el-button> -->
          <el-button text class="btn-theme" :title="isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'" @click="toggleTheme">
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
            <span class="btn-theme-label">{{ isDark ? 'Sáng' : 'Tối' }}</span>
          </el-button>
          <el-button text @click="showAiConfigDialog = true">Cấu hình AI</el-button>
          <el-button v-if="loginEnabled" text @click="logout">Đăng xuất</el-button>
          <el-button :loading="importing" @click="triggerImport">Nhập dự án</el-button>
          <input ref="importFileInput" type="file" accept=".zip" style="display:none" @change="onImportFile" />
          <el-button type="primary" @click="goNewProject">
            <el-icon><Plus /></el-icon>Dự án mới
          </el-button>
        </div>
      </div>
    </header>

    <main class="main">
      <ProductImport ref="productImport" @open-config="showAiConfigDialog = true" @approved="loadList" @loaded="(list) => { products = list }" />
      <div class="page-head">
        <h2 class="page-title">Dự án của bạn</h2>
        <el-button @click="$router.push('/studio')">Canvas tự do</el-button>
      </div>
      <div v-loading="loading" class="projects-wrap">
        <div class="project-list">
          <p v-if="!loading && dramas.length === 0" class="empty">Chưa có dự án nào. Bấm “Dự án mới” để bắt đầu.</p>
          <article
            v-for="d in dramas"
            :key="d.id"
            class="project-card"
            @click="openProject(d.id)"
          >
            <div v-if="storyboardFrames(d).length" class="frames">
              <img v-for="src in storyboardFrames(d)" :key="src" :src="src" class="frame" alt="" />
            </div>
            <div class="project-card-body">
              <div class="project-title-row">
                <h3 class="project-title">{{ d.title || 'Dự án chưa đặt tên' }}</h3>
                <span class="status" :class="'status--' + (d.status || 'draft')">{{ formatStatus(d.status) }}</span>
              </div>
              <p class="project-desc">{{ d.description || 'Chưa có mô tả' }}</p>
              <div v-if="d.episodes?.length" class="progress">
                <i :style="{ width: (doneEpisodes(d) / d.episodes.length) * 100 + '%' }"></i>
              </div>
              <p class="project-meta">{{ projectMeta(d) }}</p>
            </div>
            <div class="project-card-actions" @click.stop>
              <el-button type="primary" @click="openProject(d.id)">Mở dự án</el-button>
              <div class="project-card-minor">
                <el-button text size="small" title="Xuất dự án" :loading="exportingId === d.id" @click="onExport(d)">Xuất</el-button>
                <el-button text size="small" @click="openEditDialog(d)">Sửa</el-button>
                <el-button text size="small" type="danger" @click="onDelete(d)">Xoá</el-button>
              </div>
            </div>
          </article>

          <!-- Dự án mẫu -->
          <article v-for="ex in exampleList" :key="ex.filename" class="project-card project-card--example">
            <div class="project-card-body">
              <h3 class="project-title">Dự án mẫu: {{ ex.name }}</h3>
              <p class="project-meta">Người mới? Thử nhập dự án mẫu để trải nghiệm nhanh</p>
            </div>
            <div class="project-card-actions">
              <el-button :loading="importingExample === ex.filename" @click="onImportExample(ex)">Nhập dự án mẫu</el-button>
            </div>
          </article>
        </div>
      </div>
    </main>

    <!-- Dự án mới: điền tiêu đề và mô tả trước -->
    <el-dialog
      v-model="showNewDialog"
      title="Dự án mới"
      width="480px"
      :close-on-click-modal="false"
      @closed="resetNewForm"
    >
      <el-form :model="newForm" label-width="80px" label-position="top">
        <el-form-item label="Tiêu đề" required>
          <el-input v-model="newForm.title" placeholder="Nhập tiêu đề dự án" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="newForm.description" type="textarea" :rows="3" placeholder="Nhập mô tả dự án (không bắt buộc)" />
        </el-form-item>
        <el-form-item label="Tỉ lệ khung hình">
          <el-select v-model="newForm.aspect_ratio" style="width: 100%">
            <el-option label="16:9 ngang (mặc định)" value="16:9" />
            <el-option label="9:16 dọc (video ngắn)" value="9:16" />
            <el-option label="3:4 dọc" value="3:4" />
            <el-option label="1:1 vuông" value="1:1" />
            <el-option label="4:3 ngang truyền thống" value="4:3" />
            <el-option label="21:9 màn rộng" value="21:9" />
          </el-select>
          <p style="margin: 4px 0 0; font-size: 12px; color: var(--text-subtle);">Ảnh hưởng tỉ lệ tạo ảnh phân cảnh và video, video ngắn chọn 9:16</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showNewDialog = false">Huỷ</el-button>
        <el-button type="primary" :loading="newSaving" :disabled="!newForm.title?.trim()" @click="submitNew">Đồng ý</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại cấu hình AI -->
    <el-dialog v-model="showAiConfigDialog" title="Cấu hình AI" width="min(640px, 94vw)" destroy-on-close @closed="productImport?.refresh()">
      <AIConfigContent v-if="showAiConfigDialog" />
    </el-dialog>

    <!-- Kho nhân vật chung -->
    <el-dialog v-model="showCharLibrary" title="Kho tư liệu · Nhân vật" width="720px" destroy-on-close class="library-dialog" @open="loadCharLibraryList">
      <div class="library-toolbar">
        <el-input v-model="charLibraryKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadCharLibrary()" />
      </div>
      <div v-loading="charLibraryLoading" class="library-list">
        <div v-for="item in charLibraryList" :key="item.id" class="library-item">
          <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
            <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
            <span v-else class="library-item-placeholder">Chưa có ảnh</span>
          </div>
          <div class="library-item-info">
            <div class="library-item-name">{{ item.name || 'Chưa đặt tên' }}</div>
            <div class="library-item-desc">{{ (item.description || '').slice(0, 60) }}{{ (item.description || '').length > 60 ? '…' : '' }}</div>
            <div class="library-item-actions">
              <el-button size="small" @click="openEditCharLibrary(item)">Sửa</el-button>
              <el-button size="small" type="danger" plain @click="onDeleteCharLibrary(item)">Xoá</el-button>
            </div>
          </div>
        </div>
        <div v-if="!charLibraryLoading && charLibraryList.length === 0" class="library-empty">{{ charLibraryKeyword ? 'Không tìm thấy nhân vật nào' : 'Kho chưa có nhân vật. Ở trang làm video, bấm “Lưu vào kho nhân vật” để thêm.' }}</div>
      </div>
      <div class="library-pagination">
        <el-pagination v-model:current-page="charLibraryPage" v-model:page-size="charLibraryPageSize" :total="charLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadCharLibraryList" @size-change="loadCharLibraryList" />
      </div>
      <template #footer><el-button @click="showCharLibrary = false">Đóng</el-button></template>
    </el-dialog>
    <!-- Sửa nhân vật dùng chung -->
    <el-dialog v-model="showEditCharLibrary" title="Sửa nhân vật trong kho" width="480px" @close="editCharLibraryForm = null">
      <el-form v-if="editCharLibraryForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openImagePreview(assetImageUrl(editCharLibraryForm))">
              <img v-if="editCharLibraryForm.image_url || editCharLibraryForm.local_path" :src="assetImageUrl(editCharLibraryForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editCharLibraryForm.imgUploading" @click="charLibFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editCharLibraryForm.imgGenerating" @click="doGenerateLibImg(editCharLibraryForm, (editCharLibraryForm.name + (editCharLibraryForm.description ? ', ' + editCharLibraryForm.description : '')), characterLibraryAPI, loadCharLibraryList)">AI tạo</el-button>
            </div>
          </div>
          <input ref="charLibFileRef" type="file" accept="image/*" style="display:none" @change="uploadLibChar" />
        </el-form-item>
        <el-form-item label="Tên"><el-input v-model="editCharLibraryForm.name" placeholder="Tên nhân vật" /></el-form-item>
        <el-form-item label="Phân loại"><el-input v-model="editCharLibraryForm.category" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="editCharLibraryForm.description" type="textarea" :rows="5" placeholder="Tuỳ chọn" />
          <el-button v-if="editCharLibraryForm.image_url || editCharLibraryForm.local_path" class="describe-btn" size="small" :loading="editCharLibraryForm.describing" @click="describeLibChar(editCharLibraryForm)">Mô tả theo ảnh</el-button>
        </el-form-item>
        <el-form-item label="Nhãn"><el-input v-model="editCharLibraryForm.tags" placeholder="Không bắt buộc, phân cách bằng dấu phẩy" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditCharLibrary = false">Huỷ</el-button>
        <el-button type="primary" :loading="editCharLibrarySaving" :disabled="editCharLibraryForm?.describing" @click="submitEditCharLibrary">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Xem phóng to ảnh -->
    <Teleport to="body">
      <div v-if="previewImageUrl" class="image-preview-overlay" @click="previewImageUrl = null">
        <img :src="previewImageUrl" alt="" class="image-preview-img" @click.stop="previewImageUrl = null" />
      </div>
    </Teleport>

    <!-- Sửa dự án: đổi tiêu đề và cốt truyện -->
    <el-dialog
      v-model="showEditDialog"
      title="Sửa dự án"
      width="480px"
      :close-on-click-modal="false"
      @closed="resetEditForm"
    >
      <el-form :model="editForm" label-width="80px" label-position="top">
        <el-form-item label="Tiêu đề" required>
          <el-input v-model="editForm.title" placeholder="Nhập tiêu đề dự án" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="Cốt truyện">
          <el-input v-model="editForm.description" type="textarea" :rows="3" placeholder="Nhập tóm tắt cốt truyện (không bắt buộc)" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditDialog = false">Huỷ</el-button>
        <el-button type="primary" :loading="editSaving" :disabled="!editForm.title?.trim()" @click="submitEdit">Lưu</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { imageLocalPath } from '@/utils/mediaUrl'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, PictureFilled, Sunny, Moon } from '@element-plus/icons-vue'
import { useTheme } from '@/composables/useTheme'
import request from '@/utils/request'
import { dramaAPI } from '@/api/drama'
import { characterLibraryAPI } from '@/api/characterLibrary'
import AIConfigContent from '@/components/AIConfigContent.vue'
import ProductImport from '@/components/ProductImport.vue'
import { productLink } from '@/utils/productReview'
import { uploadAPI } from '@/api/upload'
import { describePerson } from '@/utils/describeImage'
import { aiAPI } from '@/api/ai'
import { imagesAPI } from '@/api/images'
import { taskAPI } from '@/api/task'
import { getStyleLabel } from '@/constants/styleOptions'

const router = useRouter()
const { isDark, toggle: toggleTheme } = useTheme()

// Chỉ hiện nút đăng xuất khi app đang bật đăng nhập (mở qua tên miền)
const loginEnabled = ref(false)
request.get('/auth/status').then((s) => { loginEnabled.value = s.enabled }).catch(() => {})
async function logout() {
  await request.post('/auth/logout')
  window.location.assign('/login')
}

// Sửa ảnh trong kho – refs ô chọn file
const charLibFileRef  = ref(null)

// Dùng chung: tải ảnh lên
async function doUploadLibImg(event, form, api, reloadFn) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file)
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await api.update(form.id, { image_url: url, local_path: form.local_path })
    reloadFn()
    ElMessage.success('Đã cập nhật ảnh')
  } catch (e) { ElMessage.error(e.message || 'Tải lên thất bại') }
  finally { form.imgUploading = false }
}

// Dùng chung: AI tạo ảnh
async function doGenerateLibImg(form, prompt, api, reloadFn) {
  if (!prompt?.trim()) { ElMessage.warning('Vui lòng điền tên hoặc mô tả trước'); return }
  form.imgGenerating = true
  try {
    const res = await imagesAPI.create({ prompt: prompt.trim(), drama_id: null })
    const imgData = res?.data ?? res
    const taskId = imgData?.task_id
    if (!taskId) throw new Error('Không trả về ID tác vụ')
    let task = null
    for (let i = 0; i < 300; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const tr = await taskAPI.get(taskId)
      task = tr?.data ?? tr
      if (task.status === 'completed') break
      if (task.status === 'failed') throw new Error(task.error || 'Tạo thất bại')
    }
    if (!task || task.status !== 'completed') throw new Error('Tạo quá thời gian')
    const result = task.result
    const imageUrl = result?.image_url
    const localPath = result?.local_path ?? null
    if (!imageUrl && !localPath) throw new Error('Không lấy được địa chỉ ảnh')
    form.image_url = imageUrl || ''
    form.local_path = localPath
    await api.update(form.id, { image_url: imageUrl || null, local_path: localPath })
    reloadFn()
    ElMessage.success('Đã tạo ảnh AI')
  } catch (e) { ElMessage.error(e.message || 'Tạo thất bại') }
  finally { form.imgGenerating = false }
}

const loading = ref(false)
const dramas = ref([])
const products = ref([])
const total = ref(0)

const showAiConfigDialog = ref(false)
const productImport = ref(null)
const vendorLockEnabled = ref(false)

// Xem trước ảnh
const previewImageUrl = ref(null)
function assetImageUrl(item) {
  if (!item) return ''
  if (typeof item === 'string') return item.startsWith('http') ? item : item
  const localPath = imageLocalPath(item)
  if (localPath) return '/static/' + localPath.replace(/^\//, '')
  return item.image_url || ''
}
function openImagePreview(url) {
  if (url) previewImageUrl.value = url
}

// Kho nhân vật chung
const showCharLibrary = ref(false)
const charLibraryList = ref([])
const charLibraryLoading = ref(false)
const charLibraryPage = ref(1)
const charLibraryPageSize = ref(20)
const charLibraryTotal = ref(0)
const charLibraryKeyword = ref('')
const showEditCharLibrary = ref(false)
const editCharLibraryForm = ref(null)
const editCharLibrarySaving = ref(false)
let charLibraryKeywordTimer = null

async function loadCharLibraryList() {
  charLibraryLoading.value = true
  try {
    const res = await characterLibraryAPI.list({ page: charLibraryPage.value, page_size: charLibraryPageSize.value, keyword: charLibraryKeyword.value || undefined, global: 1 })
    charLibraryList.value = res?.items ?? []
    const p = res?.pagination ?? {}
    charLibraryTotal.value = p.total ?? 0
    if (p.page != null) charLibraryPage.value = p.page
    if (p.page_size != null) charLibraryPageSize.value = p.page_size
  } catch { charLibraryList.value = [] } finally { charLibraryLoading.value = false }
}
function debouncedLoadCharLibrary() {
  if (charLibraryKeywordTimer) clearTimeout(charLibraryKeywordTimer)
  charLibraryKeywordTimer = setTimeout(() => { charLibraryPage.value = 1; loadCharLibraryList() }, 300)
}
function openEditCharLibrary(item) {
  editCharLibraryForm.value = { id: item.id, name: item.name ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false, describing: false }
  showEditCharLibrary.value = true
}
/** AI viết mô tả theo ảnh đang có; chỉ điền vào ô, bấm Lưu mới ghi vào kho */
async function describeLibChar(form) {
  form.describing = true
  try {
    form.description = await describePerson(assetImageUrl(form))
    ElMessage.success('Đã viết mô tả theo ảnh, bấm Lưu để giữ')
  } catch (_) { /* đã báo lỗi, giữ mô tả cũ */ } finally { form.describing = false }
}
/** Đổi ảnh thì mô tả cũ không còn đúng, viết lại theo ảnh mới */
async function uploadLibChar(e) {
  const form = editCharLibraryForm.value
  const before = form?.local_path || form?.image_url
  await doUploadLibImg(e, form, characterLibraryAPI, loadCharLibraryList)
  if (form && (form.local_path || form.image_url) !== before) await describeLibChar(form)
}
async function submitEditCharLibrary() {
  if (!editCharLibraryForm.value?.id) return
  editCharLibrarySaving.value = true
  try {
    await characterLibraryAPI.update(editCharLibraryForm.value.id, { name: editCharLibraryForm.value.name, category: editCharLibraryForm.value.category || null, description: editCharLibraryForm.value.description || null, tags: editCharLibraryForm.value.tags || null, image_url: editCharLibraryForm.value.image_url || null, local_path: editCharLibraryForm.value.local_path ?? null })
    ElMessage.success('Đã lưu')
    showEditCharLibrary.value = false
    loadCharLibraryList()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') } finally { editCharLibrarySaving.value = false }
}
async function onDeleteCharLibrary(item) {
  try { await ElMessageBox.confirm(`Xác nhận xoá nhân vật công khai “${(item.name || 'Chưa đặt tên').slice(0, 20)}”?`, 'Xác nhận xoá', { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' }) } catch { return }
  try { await characterLibraryAPI.delete(item.id); ElMessage.success('Đã xoá'); loadCharLibraryList() } catch (e) { ElMessage.error(e.message || 'Xoá thất bại') }
}

const showNewDialog = ref(false)
const newForm = ref({ title: '', description: '', aspect_ratio: '16:9' })
const newSaving = ref(false)
const exportingId = ref(null)
const importing = ref(false)
const importFileInput = ref(null)

const exampleList = ref([])
const importingExample = ref(null)

function loadExamples() {
  dramaAPI.listExamples()
    .then(res => { exampleList.value = Array.isArray(res) ? res : (res?.data ?? []) })
    .catch(() => { exampleList.value = [] })
}

async function onImportExample(ex) {
  importingExample.value = ex.filename
  try {
    const data = await dramaAPI.importExample(ex.filename)
    ElMessage.success(`Nhập dự án mẫu thành công: ${data?.title || ex.name}`)
    loadList()
  } catch (e) {
    const msg = e.response?.data?.message || e.message || 'Nhập thất bại'
    ElMessage.error(msg)
  } finally {
    importingExample.value = null
  }
}

const showEditDialog = ref(false)
const editForm = ref({ id: null, title: '', description: '' })
const editSaving = ref(false)

function loadList() {
  loading.value = true
  dramaAPI
    .list({ page: 1, page_size: 50 })
    .then((res) => {
      dramas.value = res?.items ?? []
      total.value = res?.pagination?.total ?? 0
    })
    .catch(() => {
      dramas.value = []
    })
    .finally(() => {
      loading.value = false
    })
}

function formatDate(val) {
  if (!val) return ''
  const d = new Date(val)
  return d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatStatus(status) {
  const map = { draft: 'Bản nháp', published: 'Đã phát hành', archived: 'Đã lưu trữ', generating: 'Đang tạo' }
  return map[status] || status || 'Bản nháp'
}

function formatStyle(style) {
  const aliases = { anime: 'anime style', sci_fi: 'sci-fi' }
  const key = aliases[style] || style
  return getStyleLabel(key)
}

function formatGenre(genre) {
  const map = { drama: 'Chính kịch', comedy: 'Hài', adventure: 'Phiêu lưu', romance: 'Tình cảm', thriller: 'Trinh thám', action: 'Hành động', horror: 'Kinh dị' }
  return map[genre] || genre
}

function totalStoryboards(d) {
  return (d.episodes || []).reduce((sum, ep) => sum + (ep.storyboards?.length || 0), 0)
}

// Tập chỉ chuyển sang "completed" khi xuất phim xong
function doneEpisodes(d) {
  return (d.episodes || []).filter((ep) => ep.status === 'completed').length
}

// Tối đa 3 ảnh phân cảnh có sẵn trong dữ liệu danh sách
function storyboardFrames(d) {
  const frames = []
  for (const ep of d.episodes || []) {
    for (const sb of ep.storyboards || []) {
      const src = assetImageUrl(sb)
      if (src && !frames.includes(src)) frames.push(src)
      if (frames.length === 3) return frames
    }
  }
  return frames
}

function projectMeta(d) {
  const episodes = d.episodes?.length || 0
  return [
    episodes && `Xong ${doneEpisodes(d)} trong ${episodes} tập`,
    totalStoryboards(d) && `${totalStoryboards(d)} phân cảnh`,
    d.metadata?.aspect_ratio && `khung ${d.metadata.aspect_ratio}`,
    d.style && formatStyle(d.style),
    d.genre && formatGenre(d.genre),
    formatDate(d.updated_at),
  ].filter(Boolean).join(', ')
}

function goNewProject() {
  showNewDialog.value = true
}

function resetNewForm() {
  newForm.value = { title: '', description: '', aspect_ratio: '16:9' }
}

async function submitNew() {
  const title = newForm.value.title?.trim()
  if (!title) return
  newSaving.value = true
  try {
    const drama = await dramaAPI.create({ title, description: newForm.value.description?.trim() || undefined, metadata: { aspect_ratio: newForm.value.aspect_ratio || '16:9' } })
    showNewDialog.value = false
    ElMessage.success('Đã tạo dự án')
    loadList()
    router.push('/film/' + drama.id)
  } catch (e) {
    ElMessage.error(e.message || 'Tạo thất bại')
  } finally {
    newSaving.value = false
  }
}

function openEditDialog(d) {
  editForm.value = { id: d.id, title: d.title || '', description: d.description || '' }
  showEditDialog.value = true
}

function resetEditForm() {
  editForm.value = { id: null, title: '', description: '' }
}

async function submitEdit() {
  const title = editForm.value.title?.trim()
  if (!title || editForm.value.id == null) return
  editSaving.value = true
  try {
    await dramaAPI.update(editForm.value.id, { title, description: editForm.value.description?.trim() || undefined })
    showEditDialog.value = false
    ElMessage.success('Đã lưu')
    loadList()
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  } finally {
    editSaving.value = false
  }
}

function openProject(id) {
  // Dự án của sản phẩm mở phần làm video, dự án khác mở như cũ
  const product = products.value.find((p) => p.status === 'approved' && p.drama_id === id)
  router.push(product ? productLink(product) : '/drama/' + id)
}

function onExport(d) {
  if (exportingId.value) return
  exportingId.value = d.id
  try {
    // ZIP lớn thì tải bằng trình duyệt, tránh axios blob bị đệm cả gói qua dev proxy gây ERR_FAILED
    const a = document.createElement('a')
    a.href = `/api/v1/dramas/${d.id}/export`
    a.download = `${d.title || 'drama'}.zip`
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    ElMessage.success('Bắt đầu tải xuống')
  } catch (e) {
    ElMessage.error(e.message || 'Xuất thất bại')
  } finally {
    exportingId.value = null
  }
}

function triggerImport() {
  importFileInput.value?.click()
}

async function onImportFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  e.target.value = ''
  if (!file.name.endsWith('.zip')) {
    ElMessage.error('Vui lòng chọn file định dạng .zip')
    return
  }
  importing.value = true
  try {
    const data = await dramaAPI.importDrama(file)
    ElMessage.success(`Nhập thành công: ${data?.title || 'Dự án'}`) 
    loadList()
  } catch (e) {
    const msg = e.response?.data?.message || e.message || 'Nhập thất bại'
    ElMessage.error(msg)
  } finally {
    importing.value = false
  }
}

async function onDelete(d) {
  try {
    await ElMessageBox.confirm(
      `Bạn chắc chắn muốn xoá dự án “${(d.title || 'Chưa đặt tên').slice(0, 20)}${(d.title && d.title.length > 20) ? '…' : ''}”? Không thể khôi phục.`,
      'Xác nhận xoá',
      { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' }
    )
  } catch {
    return
  }
  try {
    await dramaAPI.delete(d.id)
    ElMessage.success('Đã xoá')
    loadList()
  } catch (e) {
    ElMessage.error(e.message || 'Xoá thất bại')
  }
}

onMounted(async () => {
  loadList()
  loadExamples()
  try {
    const lock = await aiAPI.getVendorLock()
    vendorLockEnabled.value = !!lock?.enabled
  } catch (_) {}
})
</script>

<style scoped>
.film-list {
  min-height: 100vh;
  background: var(--bg-page);
  color: var(--text-primary);
}
.header {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  padding: 10px 24px;
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-inner {
  max-width: 1400px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.header .el-button .el-icon {
  margin-right: 4px;
}
.header .btn-theme-label { margin-left: 0; }
.header .el-button {
  margin: 0;
  padding-left: 10px;
  padding-right: 10px;
}
.logo {
  margin: 0 12px 0 0;
  font-size: 17px;
  line-height: 1;
}
.logo-main {
  font-weight: 700;
  color: var(--text-bright);
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.main {
  max-width: 1088px;
  margin: 0 auto;
  padding: 24px 24px 48px;
}
.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.page-title {
  margin: 0;
  font-size: 22px;
}
.projects-wrap {
  min-height: 200px;
}
.empty {
  margin: 0;
  padding: 24px 0;
  color: var(--text-muted);
}
.project-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.project-card {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 16px;
  background: var(--bg-card);
  cursor: pointer;
}
.project-card:hover {
  background: var(--bg-inner);
}
.project-card--example {
  cursor: default;
}
.project-card--example:hover {
  background: var(--bg-card);
}
.frames {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.frame {
  width: 56px;
  aspect-ratio: 9 / 16;
  object-fit: cover;
  border: 2px solid var(--ink-line);
}
.project-card-body {
  flex: 1;
  min-width: 0;
}
.project-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.project-title {
  margin: 0;
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.status {
  flex-shrink: 0;
  font-size: 12px;
  line-height: 1.5;
  padding: 0 8px;
  border: 1px solid var(--border-muted);
  border-radius: 2px;
  color: var(--text-muted);
}
.status--published {
  color: var(--ok);
  border-color: var(--ok);
}
.status--generating {
  color: var(--warn);
  border-color: var(--warn);
}
.status--archived {
  color: var(--info);
  border-color: var(--info);
}
.project-desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--text-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.progress {
  height: 4px;
  max-width: 360px;
  margin-top: 10px;
  background: var(--border-color);
  border-radius: 2px;
}
.progress i {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: 2px;
}
.project-meta {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-subtle);
}
.project-card-actions {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.project-card-minor {
  display: flex;
}
.project-card-minor .el-button {
  margin: 0;
}

@media (max-width: 940px) {
  .header { padding-left: 16px; padding-right: 16px; }
  .btn-theme-label { display: none; }
  .logo { margin-right: 4px; }
}
@media (max-width: 600px) {
  .header-actions { margin-left: 0; flex-wrap: wrap; }
  .project-card { flex-direction: column; align-items: stretch; gap: 12px; }
  .project-card-actions { flex-direction: row; justify-content: flex-start; align-items: center; }
}

/* Hộp thoại thư viện chung */
:global(.library-dialog .el-dialog__body) { padding-top: 8px; }

/* Vùng ảnh trong hộp thoại sửa */
.lib-img-editor { display: flex; align-items: center; gap: 14px; }
.lib-img-thumb { width: 88px; height: 88px; border-radius: 3px; overflow: hidden; cursor: zoom-in; background: var(--bg-inner, #1c1c1e); border: 1px solid var(--border-color, #27272a); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.lib-img-thumb img { width: 100%; height: 100%; object-fit: cover; }
.lib-img-empty { color: var(--text-faint, #52525b); font-size: 26px; }
.describe-btn { margin-top: 8px; }
.lib-img-btns { display: flex; flex-direction: column; gap: 8px; }
.lib-img-btns .el-button + .el-button { margin-left: 0; }
.library-toolbar { margin-bottom: 12px; }
.library-list {
  min-height: 200px;
  max-height: 420px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.library-item {
  display: flex;
  gap: 12px;
  padding: 10px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 3px;
}
.library-item-cover {
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  border-radius: 3px;
  overflow: hidden;
  background: var(--bg-hover);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.library-item-cover img { width: 100%; height: 100%; object-fit: cover; }
.library-item-placeholder { font-size: 0.8rem; color: var(--text-subtle); }
.library-item-info { flex: 1; min-width: 0; }
.library-item-name { font-weight: 500; margin-bottom: 4px; color: var(--text-bright); }
.library-item-desc { font-size: 0.85rem; color: var(--text-muted); margin-bottom: 8px; }
.library-item-actions { display: flex; gap: 8px; }
.library-empty { text-align: center; color: var(--text-subtle); padding: 40px 20px; }
.library-pagination { margin-top: 12px; display: flex; justify-content: center; }

/* ===== Tương thích chế độ sáng ===== */

/* ===== Xem phóng to ảnh ===== */
.image-preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  cursor: zoom-out;
}
.image-preview-img {
  max-width: 90vw;
  max-height: 90vh;
  border-radius: 3px;
  object-fit: contain;
}
</style>
