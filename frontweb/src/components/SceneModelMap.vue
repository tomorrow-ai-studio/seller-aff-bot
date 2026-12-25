<template>
  <div class="scene-model-map-page">
    <div class="page-header">
      <div class="header-left">
        <p class="page-desc">
          Chọn mô hình AI riêng cho từng công đoạn. Khi gọi generateText có truyền scene_key, hệ thống ưu tiên mô hình cấu hình ở đây.
        </p>
      </div>
      <div class="header-right">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon>
          Thêm cấu hình công đoạn AI
        </el-button>
      </div>
    </div>

    <div v-if="loading" v-loading="true" class="loading-wrap" />
    
    <template v-else>
      <el-table
        :data="list"
        stripe
        style="width: 100%"
        empty-text="Chưa có cấu hình mô hình theo công đoạn"
      >
        <el-table-column prop="key" label="Mã công đoạn (scene_key)" min-width="220">
          <template #default="{ row }">
            <code class="scene-key">{{ row.key }}</code>
            <div class="scene-key-label">{{ getSceneKeyLabel(row.key) }}</div>
            <el-tag :type="serviceTypeTagType(row.service_type)" size="small">
              {{ serviceTypeLabel(row.service_type) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="config_name" label="Cấu hình AI và mô hình" min-width="200">
          <template #default="{ row }">
            <div>
              <span v-if="row.config_id">{{ row.config_name || 'Cấu hình #' + row.config_id }}</span>
              <el-tag v-else type="info" size="small">Dùng cấu hình mặc định</el-tag>
            </div>
            <span v-if="row.model_override" class="model-override">{{ row.model_override }}</span>
            <span v-else class="text-muted">Dùng mô hình mặc định của cấu hình</span>
          </template>
        </el-table-column>
        <el-table-column prop="description" label="Mô tả" min-width="150" show-overflow-tooltip />
        <el-table-column label="Thao tác" width="110" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">Sửa</el-button>
            <el-button link type="danger" size="small" @click="onDelete(row)">Xoá</el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>

    <!-- Hộp thoại thêm/sửa -->
    <el-dialog
      v-model="dialogVisible"
      :title="editingKey ? 'Sửa ánh xạ công đoạn AI' : 'Thêm ánh xạ công đoạn AI'"
      width="min(560px, 94vw)"
      top="6vh"
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item prop="key" label="Mã công đoạn">
          <el-select
            v-model="form.key"
            filterable
            allow-create
            default-first-option
            placeholder="Chọn hoặc nhập mã công đoạn"
            style="width: 100%"
            :disabled="!!editingKey"
            @change="onKeyChange"
          >
            <el-option
              v-for="k in predefinedKeys"
              :key="k.value"
              :label="k.label"
              :value="k.value"
            />
          </el-select>
          <p class="field-tip">Dùng để định danh công đoạn AI trong mã, chọn xong sẽ tự đặt loại dịch vụ tương ứng</p>
        </el-form-item>

        <el-form-item prop="service_type" label="Loại dịch vụ">
          <el-select v-model="form.service_type" placeholder="Chọn loại dịch vụ" style="width: 100%" disabled>
            <el-option label="Văn bản/Hội thoại" value="text" />
            <el-option label="Tạo ảnh từ văn bản" value="image" />
            <el-option label="Tạo ảnh phân cảnh" value="storyboard_image" />
            <el-option label="Tạo video" value="video" />
            <el-option label="Giọng đọc TTS" value="tts" />
          </el-select>
          <p class="field-tip">Do mã công đoạn quyết định, không đổi được</p>
        </el-form-item>

        <el-form-item label="Cấu hình AI">
          <el-select
            v-model="form.config_id"
            clearable
            placeholder="Chọn cấu hình AI (để trống dùng mặc định)"
            style="width: 100%"
            @change="onConfigChange"
          >
            <el-option
              v-for="c in filteredConfigs"
              :key="c.id"
              :label="`${c.name} (${c.provider})`"
              :value="c.id"
            />
          </el-select>
          <p class="field-tip">Chỉ định cấu hình dịch vụ AI cụ thể, không chọn thì dùng cấu hình mặc định của loại đó</p>
        </el-form-item>

        <el-form-item label="Ghi đè mô hình">
          <el-select
            v-model="form.model_override"
            clearable
            placeholder="Chọn mô hình (để trống dùng mặc định của cấu hình)"
            style="width: 100%"
            :disabled="!selectedConfigModels.length"
          >
            <el-option
              v-for="m in selectedConfigModels"
              :key="m"
              :label="m"
              :value="m"
            />
          </el-select>
          <p class="field-tip">
            {{ selectedConfigModels.length ? 'Chọn trong các mô hình dùng được của cấu hình' : 'Vui lòng chọn cấu hình AI trước' }}
          </p>
        </el-form-item>
        <el-form-item prop="description" label="Mô tả">
          <el-input
            v-model="form.description"
            placeholder="Nhập mô tả công đoạn để dễ nhận biết"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="saving" @click="save">Lưu</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { sceneModelMapAPI } from '@/api/sceneModelMap'
import { aiAPI } from '@/api/ai'
import { getSelectableModels } from '@/utils/modelSelection'

const loading = ref(false)
const saving = ref(false)
const list = ref([])
const configs = ref([])
const dialogVisible = ref(false)
const editingKey = ref(null)
const formRef = ref(null)

const form = ref({
  key: '',
  description: '',
  service_type: 'text',
  config_id: null,
  model_override: ''
})

const rules = {
  key: [{ required: true, message: 'Vui lòng nhập mã công đoạn', trigger: 'blur' }],
  service_type: [{ required: true, message: 'Vui lòng chọn loại dịch vụ', trigger: 'change' }]
}

// Mã công đoạn định sẵn và loại dịch vụ tương ứng
const predefinedKeys = [
  { value: 'image_polish', label: 'image_polish - trau chuốt prompt ảnh phân cảnh', service_type: 'text' },
  // Hiện chương trình chỉ có sẵn một mã công đoạn: image_polish
  // Các mã công đoạn mới thêm dưới đây đã gắn vào API tương ứng
  { value: 'role_image_polish', label: 'role_image_polish - trau chuốt prompt ảnh nhân vật', service_type: 'text' },
  { value: 'prop_image_polish', label: 'prop_image_polish - trau chuốt prompt ảnh đạo cụ', service_type: 'text' },
  { value: 'scene_image_polish', label: 'scene_image_polish - trau chuốt prompt ảnh bối cảnh', service_type: 'text' },
  { value: 'role_extraction', label: 'role_extraction - trích xuất nhân vật', service_type: 'text' },
  { value: 'prop_extraction', label: 'prop_extraction - trích xuất đạo cụ', service_type: 'text' },
  { value: 'scene_extraction', label: 'scene_extraction - trích xuất bối cảnh', service_type: 'text' },
  { value: 'storyboard_extraction', label: 'storyboard_extraction - tạo phân cảnh', service_type: 'text' },
  { value: 'identity_anchors', label: 'identity_anchors - trích đặc điểm nhận dạng nhân vật', service_type: 'text' },
  { value: 'frame_prompt', label: 'frame_prompt - tạo prompt khung hình', service_type: 'text' },
  { value: 'novel_import', label: 'novel_import - viết lại khi nhập tiểu thuyết', service_type: 'text' },
  { value: 'story_generation', label: 'story_generation - tạo truyện', service_type: 'text' },
  //  Các loại dịch vụ khác bên dưới... chưa làm
  // Tạo ảnh
  // { value: 'role_image_gen', label: 'role_image_gen - tạo ảnh nhân vật', service_type: 'image' },
  // { value: 'prop_image_gen', label: 'prop_image_gen - tạo ảnh đạo cụ', service_type: 'image' },
  // { value: 'scene_image_gen', label: 'scene_image_gen - tạo ảnh bối cảnh', service_type: 'image' },
  // { value: 'storyboard_image_gen', label: 'storyboard_image_gen - tạo ảnh phân cảnh', service_type: 'image' },
  // { value: 'video_frame_gen', label: 'video_frame_gen - tạo khung video', service_type: 'video' },// Tạo video từ khung đầu và cuối
  // { value: 'video_full_gen', label: 'video_full_gen - tạo video toàn năng', service_type: 'video' },// Tạo video chế độ toàn năng
]

// Lọc cấu hình theo loại dịch vụ
const filteredConfigs = computed(() => {
  const currentServiceType = form.value.service_type
  console.log('filteredConfigs computed, service_type:', currentServiceType, 'configs:', configs.value.length)
  const filtered = configs.value.filter(c => {
    const match = c.service_type === currentServiceType && c.is_active
    console.log('  config:', c.name, 'service_type:', c.service_type, 'match:', match)
    return match
  })
  console.log('  filtered result:', filtered.length)
  return filtered
})

// Lấy danh sách mô hình dùng được của cấu hình đã chọn
const selectedConfigModels = computed(() => {
  return getSelectableModels(configs.value, form.value.service_type, form.value.config_id)
})

function serviceTypeLabel(type) {
  const map = {
    text: 'Văn bản/Hội thoại',
    image: 'Tạo ảnh từ văn bản',
    storyboard_image: 'Tạo ảnh phân cảnh',
    video: 'Tạo video',
    tts: 'Giọng đọc TTS'
  }
  return map[type] || type
}

function serviceTypeTagType(type) {
  const map = {
    text: 'primary',
    image: 'success',
    storyboard_image: 'warning',
    video: 'danger',
    tts: 'info'
  }
  return map[type] || ''
}

// Lấy label của mã công đoạn
function getSceneKeyLabel(key) {
  const matched = predefinedKeys.find(k => k.value === key)
  if (matched) {
    // Tách phần mô tả từ label (bỏ tiền tố key)
    return matched.label.replace(matched.value + ' - ', '')
  }
  return ''
}

// Tự đặt loại dịch vụ khi mã công đoạn đổi
function onKeyChange(key) {
  console.log('onKeyChange called with key:', key)
  const matched = predefinedKeys.find(k => k.value === key)
  console.log('matched predefined key:', matched)
  if (matched) {
    form.value.service_type = matched.service_type
    console.log('service_type set to:', form.value.service_type)
  }
  // Đặt lại cấu hình và model đã chọn
  form.value.config_id = null
  form.value.model_override = ''
}

// Đặt lại model khi cấu hình đổi
function onConfigChange(configId) {
  form.value.model_override = ''
}

async function load() {
  loading.value = true
  try {
    const [mapsData, configsData] = await Promise.all([
      sceneModelMapAPI.list(),
      aiAPI.list()
    ])
    configs.value = configsData || []
    console.log('Loaded configs:', configs.value.map(c => ({ id: c.id, name: c.name, service_type: c.service_type, is_active: c.is_active })))
    
    // Gộp tên cấu hình
    list.value = (mapsData || []).map(item => {
      const config = configs.value.find(c => c.id === item.config_id)
      return {
        ...item,
        config_name: config?.name || null
      }
    })
  } catch (err) {
    ElMessage.error('Tải mô hình theo công đoạn thất bại: ' + (err.message || 'Lỗi không xác định'))
  } finally {
    loading.value = false
  }
}

function openAdd() {
  editingKey.value = null
  form.value = {
    key: '',
    description: '',
    service_type: 'text',
    config_id: null,
    model_override: ''
  }
  dialogVisible.value = true
}

function openEdit(row) {
  editingKey.value = row.key
  form.value = {
    key: row.key,
    description: row.description || '',
    service_type: row.service_type || 'text',
    config_id: row.config_id || null,
    model_override: row.model_override || ''
  }
  dialogVisible.value = true
}

async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const body = {
      description: form.value.description,
      service_type: form.value.service_type,
      config_id: form.value.config_id || null,
      model_override: form.value.model_override || null
    }
    
    if (editingKey.value) {
      await sceneModelMapAPI.update(editingKey.value, body)
      ElMessage.success('Cập nhật thành công')
    } else {
      await sceneModelMapAPI.create({ ...body, key: form.value.key })
      ElMessage.success('Tạo thành công')
    }
    dialogVisible.value = false
    await load()
  } catch (err) {
    ElMessage.error('Lưu thất bại: ' + (err.message || 'Lỗi không xác định'))
  } finally {
    saving.value = false
  }
}

async function onDelete(row) {
  try {
    await ElMessageBox.confirm(
      `Xác nhận xoá công đoạn "${row.key}" và cấu hình mô hình đã gán cho nó?`,
      'Xác nhận xoá',
      { type: 'warning' }
    )
    await sceneModelMapAPI.delete(row.key)
    ElMessage.success('Xoá thành công')
    await load()
  } catch (err) {
    if (err !== 'cancel') {
      ElMessage.error('Xoá thất bại: ' + (err.message || 'Lỗi không xác định'))
    }
  }
}

function resetForm() {
  formRef.value?.resetFields()
}

onMounted(() => {
  load()
})
</script>

<style scoped>
.scene-model-map-page {
  padding: 0;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.header-left {
  flex: 1;
  min-width: 240px;
}

.page-desc {
  margin: 0;
  color: var(--text-subtle);
  font-size: 14px;
  line-height: 1.6;
}

.loading-wrap {
  padding: 40px;
}

.scene-key {
  background: var(--bg-card);
  padding: 2px 8px;
  border-radius: 3px;
  font-family: 'Courier New', monospace;
  font-size: 13px;
  color: var(--info);
  width: fit-content;
}

.scene-key-label {
  font-size: 12px;
  color: var(--text-subtle);
}

.model-override {
  background: var(--bg-inner);
  padding: 2px 8px;
  border-radius: 3px;
  font-family: 'Courier New', monospace;
  font-size: 13px;
  color: var(--info);
}

.text-muted {
  color: var(--text-muted);
  font-size: 13px;
}

.field-tip {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.4;
}
</style>
