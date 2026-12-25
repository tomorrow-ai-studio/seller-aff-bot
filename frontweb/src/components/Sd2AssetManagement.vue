<template>
  <div class="sd2-asset-mgmt">
    <el-alert type="info" :closable="false" class="sd2-intro" show-icon>
      <template #title>
        <span>
          Kết nối BytePlus ModelArk / Volcengine Ark <strong>Kho tài sản riêng</strong> (tư liệu <code>Asset://</code> mà Seedance 2.0… sử dụng).
          Cấu hình xong hãy bấm nút bên dưới <strong>“Lưu vào Cấu hình AI”</strong>, “Xác thực SD2” ở trang sáng tác sẽ ưu tiên dùng “Xác thực nhân vật Jimeng 2”; nếu chưa cấu hình thì dùng kho tài sản chính thức lưu ở đây.
          Quy trình chính thức: <a href="https://docs.byteplus.com/en/docs/ModelArk/2318270" target="_blank" rel="noopener">CreateAssetGroup</a>
          → CreateAsset → List / Get / Update / Delete.
          có <code>?Action=</code> API là <strong>OpenAPI mặt phẳng điều khiển</strong>, phải dùng
          <a href="https://console.volcengine.com/iam/keymanage" target="_blank" rel="noopener">khoá truy cập (AK/SK) trên bảng điều khiển</a> để ký, không dùng được ARK API Key suy luận làm Bearer, nếu không sẽ báo Invalid Authorization (xem
          <a href="https://docs.byteplus.com/en/docs/ModelArk/1298459" target="_blank" rel="noopener">hướng dẫn xác thực</a>).
          Nếu đã gọi được API nhưng trả về <strong>403</strong> và có <code>not authorized</code> / <code>ark:CreateAssetGroup</code>, nghĩa là người dùng IAM của AK đó <strong>thiếu chính sách</strong>: hãy gán cho người dùng này quyền quản lý tài sản/nhóm tài sản riêng ModelArk trên bảng điều khiển (xem
          <a href="https://docs.byteplus.com/en/docs/ModelArk/1263493" target="_blank" rel="noopener">Kiểm soát truy cập IAM</a>), đừng chỉ cấp quyền tối thiểu “chỉ suy luận”.
        </span>
      </template>
    </el-alert>

    <el-form label-position="top" class="sd2-form">
      <el-form-item label="Base URL">
        <el-input
          v-model="baseUrl"
          placeholder="Phải có /api/v3, ví dụ https://ark.ap-southeast-1.byteplusapi.com/api/v3 (chỉ có tên miền thì backend sẽ thử tự bổ sung)"
          clearable
        />
        <p class="field-hint">OpenAPI và suy luận thường dùng chung tiền tố <code>/api/v3</code>; chỉ điền tên miền có thể làm sai định tuyến, tên dự án không có tác dụng.</p>
      </el-form-item>
      <el-form-item label="Cách xác thực">
        <el-radio-group v-model="authMode">
          <el-radio-button value="volc_sign">Chữ ký AK/SK (OpenAPI chính thức)</el-radio-button>
          <el-radio-button value="bearer">Bearer Key suy luận</el-radio-button>
        </el-radio-group>
        <p class="field-hint">Khi chọn đường dẫn “OpenAPI chính thức”, hãy dùng mục này và điền AK/SK; “Bearer” chỉ hợp với <code>/asset/…</code> và trạm trung chuyển tương tự.</p>
      </el-form-item>
      <el-form-item v-if="authMode === 'bearer'" label="API Key">
        <el-input v-model="apiKey" type="password" show-password placeholder="ARK suy luận / API Key trung chuyển" clearable />
      </el-form-item>
      <template v-else>
        <el-form-item label="Access Key ID">
          <el-input v-model="accessKeyId" placeholder="IAM Access Key ID trên bảng điều khiển" clearable />
        </el-form-item>
        <el-form-item label="Secret Key">
          <el-input v-model="secretAccessKey" type="password" show-password placeholder="Secret Access Key" clearable />
        </el-form-item>
        <el-form-item label="Region">
          <el-input v-model="signRegion" placeholder="Có thể trống: ark Trung Quốc thường là cn-beijing; BytePlus quốc tế thường là ap-southeast-1" clearable />
        </el-form-item>
      </template>
      <el-form-item label="Kiểu đường dẫn">
        <el-select v-model="pathMode" style="width: 100%">
          <el-option label="OpenAPI chính thức: POST {Base}?Action=…&Version=… (mặc định Volcengine/BytePlus)" value="open_api_query" />
          <el-option label="Đường dẫn: POST {Base}/asset/{Action} (một số trạm trung chuyển)" value="asset_subpath" />
          <el-option label="Phẳng: POST {Base}/{Action}" value="flat" />
        </el-select>
        <p class="field-hint">API chính thức bắt buộc có trong Query <code>Action</code>; nếu dùng đường dẫn tự dựng như AnyFast thì chọn chế độ trung chuyển.</p>
      </el-form-item>
      <el-form-item label="API Version">
        <el-input v-model="apiVersion" placeholder="Mặc định 2024-01-01 (chỉ dùng cho chế độ OpenAPI chính thức)" clearable />
      </el-form-item>
      <el-form-item v-if="pathMode === 'open_api_query'" label="Tên công trình / dự án">
        <el-input
          v-model="projectName"
          placeholder="Giống hệt định danh dự án trên bảng điều khiển (phân biệt hoa thường, gạch dưới…)"
          clearable
        />
        <p class="field-hint">
          Sẽ được ghi vào <strong>Query</strong> và <strong>JSON Body</strong> của <code>ProjectName</code> (được ký cùng Action).
          Nếu vẫn báo 403 và nội dung là <code>project/*</code>, thường do IAM chưa cấp quyền cho hành động đó; hãy kiểm tra tài nguyên trong chính sách có gồm dự án của bạn (hoặc <code>project/*</code>), thông báo lỗi không nhất thiết nêu tên dự án cụ thể.
        </p>
      </el-form-item>
      <el-form-item label="Mô hình (tuỳ chọn)">
        <el-input v-model="billingModel" placeholder="Một số trạm trung chuyển yêu cầu mô hình tính phí, như volc-asset; kết nối chính thức có thể để trống" clearable />
      </el-form-item>
      <el-form-item label="Điền từ cấu hình">
        <el-select
          v-model="fillConfigId"
          filterable
          clearable
          placeholder="Chọn cấu hình video đã lưu (Volcengine, v.v.)"
          style="width: 100%"
          @change="onFillFromSaved"
        >
          <el-option
            v-for="c in videoLikeConfigs"
            :key="c.id"
            :label="`${c.name} · ${c.base_url || ''}`"
            :value="c.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="Id nhóm tài sản mặc định">
        <el-input
          v-model="assetGroupIdForCert"
          placeholder="Xác thực SD2 ở trang sáng tác ghi vào nhóm này; có thể bấm chọn nhóm ở bảng Nhóm tài sản để tự điền"
          clearable
        />
        <p class="field-hint">Bắt buộc khi lưu vào Cấu hình AI. Phải trùng Id nhóm dùng cho danh sách “Tài sản” bên dưới.</p>
      </el-form-item>
      <el-form-item>
        <div class="sd2-save-row">
          <el-button type="primary" :loading="savingConfig" @click="saveToAiConfig">
            Lưu vào Cấu hình AI
          </el-button>
          <span v-if="savedConfigId" class="sd2-saved-hint">
            Đã liên kết cấu hình #{{ savedConfigId }} (xác thực SD2 ở trang sáng tác dùng khi chưa cấu hình “Xác thực nhân vật Jimeng 2”)
          </span>
        </div>
      </el-form-item>
    </el-form>

    <div class="sd2-panels">
      <div class="sd2-panel">
        <div class="panel-title">Nhóm tài sản</div>
        <div class="panel-actions">
          <el-button :loading="loadingGroups" @click="refreshGroups">Làm mới danh sách</el-button>
          <el-button type="primary" plain @click="openCreateGroup">Tạo nhóm</el-button>
        </div>
        <el-table
          :data="groupRows"
          size="small"
          stripe
          highlight-current-row
          max-height="320"
          @current-change="onGroupRowChange"
        >
          <el-table-column prop="Id" label="Id" min-width="120" show-overflow-tooltip />
          <el-table-column prop="Name" label="Tên" min-width="100" show-overflow-tooltip />
          <el-table-column label="Thao tác" width="168" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="getGroupDetail(row)">Chi tiết</el-button>
              <el-button link type="primary" size="small" @click="openEditGroup(row)">Sửa</el-button>
              <el-button link type="danger" size="small" @click="deleteGroup(row)">Xoá</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="sd2-panel">
        <div class="panel-title">Tài sản (cần Id nhóm)</div>
        <div class="panel-actions row-gap">
          <el-input v-model="assetGroupIdInput" placeholder="Id nhóm, hoặc bấm chọn một dòng ở bảng Nhóm tài sản" clearable style="flex: 1; min-width: 140px" />
          <el-button :loading="loadingAssets" @click="refreshAssets">Làm mới</el-button>
          <el-button type="primary" plain @click="openCreateAsset">Tạo tài sản</el-button>
        </div>
        <el-table :data="assetRows" size="small" stripe max-height="320">
          <el-table-column prop="Id" label="Id" min-width="120" show-overflow-tooltip />
          <el-table-column prop="Name" label="Tên" min-width="90" show-overflow-tooltip />
          <el-table-column prop="AssetType" label="Loại" width="88" />
          <el-table-column label="Thao tác" width="168" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="getAssetDetail(row)">Chi tiết</el-button>
              <el-button link type="primary" size="small" @click="openEditAsset(row)">Sửa</el-button>
              <el-button link type="danger" size="small" @click="deleteAsset(row)">Xoá</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <div class="panel-title" style="margin-top: 16px">Phản hồi gần nhất (gỡ lỗi)</div>
    <el-input v-model="lastRawJson" type="textarea" :rows="6" readonly class="mono" />

    <!-- Tạo nhóm tài sản -->
    <el-dialog v-model="dlgGroupCreate" title="CreateAssetGroup" width="min(480px, 94vw)" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="Name" required>
          <el-input v-model="formGroupName" placeholder="Tên nhóm tài sản" />
        </el-form-item>
        <el-form-item label="JSON mở rộng">
          <el-input v-model="formGroupExtraJson" type="textarea" :rows="3" placeholder='Tuỳ chọn, gộp vào thân yêu cầu, ví dụ {"Description":"..."}' />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlgGroupCreate = false">Huỷ</el-button>
        <el-button type="primary" :loading="dlgLoading" @click="submitCreateGroup">Gửi</el-button>
      </template>
    </el-dialog>

    <!-- Sửa nhóm tài sản -->
    <el-dialog v-model="dlgGroupEdit" title="UpdateAssetGroup" width="min(520px, 94vw)" destroy-on-close>
      <el-alert type="warning" :closable="false" title="Điền các trường cần cập nhật theo tài liệu chính thức; dưới đây là sửa tên thường dùng." style="margin-bottom: 12px" />
      <el-form label-position="top">
        <el-form-item label="Id" required>
          <el-input v-model="editGroupId" disabled />
        </el-form-item>
        <el-form-item label="Name">
          <el-input v-model="editGroupName" />
        </el-form-item>
        <el-form-item label="JSON đầy đủ">
          <el-input v-model="editGroupFullJson" type="textarea" :rows="6" placeholder='Nếu điền thì ưu tiên dùng cả đoạn làm thân yêu cầu (phải có Id)' />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlgGroupEdit = false">Huỷ</el-button>
        <el-button type="primary" :loading="dlgLoading" @click="submitUpdateGroup">Gửi</el-button>
      </template>
    </el-dialog>

    <!-- Tạo tài sản -->
    <el-dialog v-model="dlgAssetCreate" title="CreateAsset" width="min(520px, 94vw)" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="GroupId" required>
          <el-input v-model="formAssetGroupId" placeholder="Id nhóm tài sản" />
        </el-form-item>
        <el-form-item label="Name" required>
          <el-input v-model="formAssetName" />
        </el-form-item>
        <el-form-item label="AssetType">
          <el-select v-model="formAssetType" style="width: 100%">
            <el-option label="Image" value="Image" />
            <el-option label="Video" value="Video" />
            <el-option label="Audio" value="Audio" />
          </el-select>
        </el-form-item>
        <el-form-item label="model">
          <el-input v-model="formAssetModel" placeholder="Video nên dùng volc-asset-video; âm thanh volc-asset-audio; ảnh để trống được" clearable />
        </el-form-item>
        <el-form-item label="URL">
          <el-input v-model="formAssetUrl" type="textarea" :rows="2" placeholder="URL công khai / data:image/...;base64,..." />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlgAssetCreate = false">Huỷ</el-button>
        <el-button type="primary" :loading="dlgLoading" @click="submitCreateAsset">Gửi</el-button>
      </template>
    </el-dialog>

    <!-- Sửa tài sản -->
    <el-dialog v-model="dlgAssetEdit" title="UpdateAsset" width="min(520px, 94vw)" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="Id" required>
          <el-input v-model="editAssetId" disabled />
        </el-form-item>
        <el-form-item label="Name">
          <el-input v-model="editAssetName" />
        </el-form-item>
        <el-form-item label="JSON đầy đủ">
          <el-input v-model="editAssetFullJson" type="textarea" :rows="6" placeholder="Nếu điền thì cả đoạn làm thân yêu cầu (phải có Id)" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlgAssetEdit = false">Huỷ</el-button>
        <el-button type="primary" :loading="dlgLoading" @click="submitUpdateAsset">Gửi</el-button>
      </template>
    </el-dialog>

    <!-- JSON chi tiết -->
    <el-dialog v-model="dlgDetail" title="Chi tiết" width="min(640px, 94vw)" destroy-on-close>
      <el-input :model-value="detailJson" type="textarea" :rows="16" readonly class="mono" />
      <template #footer>
        <el-button type="primary" @click="dlgDetail = false">Đóng</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { aiAPI } from '@/api/ai'

const props = defineProps({
  /** Danh sách cấu hình AI (cùng nguồn với trang Cấu hình AI), để điền nhanh Base / Key */
  configs: { type: Array, default: () => [] },
})

const emit = defineEmits(['saved'])

const baseUrl = ref('')
const apiKey = ref('')
const pathMode = ref('open_api_query')
const apiVersion = ref('2024-01-01')
/** Tham số truy vấn tuỳ chọn ProjectName của OpenAPI (ứng với dự án trên bảng điều khiển, giúp IAM giới hạn tới project/tên dự án thay vì project/*) */
const projectName = ref('')
const authMode = ref('volc_sign')
const accessKeyId = ref('')
const secretAccessKey = ref('')
const signRegion = ref('')
/** Chỉ gộp vào yêu cầu List / Create, tránh ảnh hưởng Get/Update/Delete */
const billingModel = ref('')
const fillConfigId = ref(null)
const savedConfigId = ref(null)
const savingConfig = ref(false)
/** Nhóm tài sản mặc định mà xác thực SD2 ở trang sáng tác ghi vào */
const assetGroupIdForCert = ref('')
const loadingGroups = ref(false)
const loadingAssets = ref(false)
const dlgLoading = ref(false)
const lastRawJson = ref('')
const assetGroupIdInput = ref('')
const lastListGroupsPayload = ref(null)
const lastListAssetsPayload = ref(null)

const dlgGroupCreate = ref(false)
const formGroupName = ref('')
const formGroupExtraJson = ref('')

const dlgGroupEdit = ref(false)
const editGroupId = ref('')
const editGroupName = ref('')
const editGroupFullJson = ref('')

const dlgAssetCreate = ref(false)
const formAssetGroupId = ref('')
const formAssetName = ref('')
const formAssetType = ref('Image')
const formAssetModel = ref('')
const formAssetUrl = ref('')

const dlgAssetEdit = ref(false)
const editAssetId = ref('')
const editAssetName = ref('')
const editAssetFullJson = ref('')

const dlgDetail = ref(false)
const detailJson = ref('')

const videoLikeConfigs = computed(() => {
  const rows = props.configs || []
  return rows.filter((c) => {
    if (c.service_type !== 'video') return false
    const u = (c.base_url || '').toLowerCase()
    const p = (c.api_protocol || '').toLowerCase()
    return (
      p.includes('volc') ||
      u.includes('volces.com') ||
      u.includes('byteplus') ||
      u.includes('byteplustech') ||
      u.includes('/ark')
    )
  })
})

const savedModelArkConfigs = computed(() => {
  return (props.configs || []).filter((c) => c.service_type === 'model_ark_asset')
})

function parseSettingsJson(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (_) {
    return {}
  }
}

function loadFromSavedRow(row) {
  if (!row) return
  savedConfigId.value = row.id
  baseUrl.value = (row.base_url || '').replace(/\/$/, '')
  apiKey.value = row.api_key || ''
  const s = parseSettingsJson(row.settings)
  authMode.value = s.auth_mode || 'volc_sign'
  pathMode.value = s.path_mode || 'open_api_query'
  apiVersion.value = s.api_version || '2024-01-01'
  projectName.value = s.project_name || ''
  billingModel.value = s.billing_model || ''
  assetGroupIdForCert.value = s.asset_group_id || ''
  accessKeyId.value = s.access_key_id || ''
  secretAccessKey.value = s.secret_access_key || ''
  signRegion.value = s.sign_region || ''
  if (assetGroupIdForCert.value) assetGroupIdInput.value = assetGroupIdForCert.value
}

function applyDefaultSavedConfig() {
  const rows = savedModelArkConfigs.value
  if (!rows.length) return
  const pick = rows.find((c) => c.is_default) || rows[0]
  loadFromSavedRow(pick)
}

watch(
  () => props.configs,
  () => {
    if (!savedConfigId.value) applyDefaultSavedConfig()
    else {
      const row = (props.configs || []).find((c) => c.id === savedConfigId.value)
      if (row) loadFromSavedRow(row)
    }
  },
  { immediate: true }
)

onMounted(() => {
  applyDefaultSavedConfig()
})

async function saveToAiConfig() {
  const w = connWarn()
  if (!connReady() || w) {
    ElMessage.warning(w || 'Vui lòng hoàn tất thông tin kết nối')
    return
  }
  if (!assetGroupIdForCert.value.trim()) {
    ElMessage.warning('Vui lòng điền Id nhóm tài sản mặc định (xác thực SD2 ở trang sáng tác cần)')
    return
  }
  const settings = {
    auth_mode: authMode.value,
    path_mode: pathMode.value,
    api_version: apiVersion.value.trim() || '2024-01-01',
    project_name: projectName.value.trim(),
    billing_model: billingModel.value.trim(),
    asset_group_id: assetGroupIdForCert.value.trim(),
  }
  if (authMode.value === 'volc_sign') {
    settings.access_key_id = accessKeyId.value.trim()
    settings.secret_access_key = secretAccessKey.value.trim()
    if (signRegion.value.trim()) settings.sign_region = signRegion.value.trim()
  }
  const payload = {
    service_type: 'model_ark_asset',
    name: 'Kho tài sản SD2',
    provider: 'model_ark',
    base_url: baseUrl.value.trim(),
    api_key: authMode.value === 'bearer' ? apiKey.value : '',
    model: ['-'],
    default_model: '-',
    priority: 10,
    is_default: true,
    settings: JSON.stringify(settings),
  }
  savingConfig.value = true
  try {
    if (savedConfigId.value) {
      await aiAPI.update(savedConfigId.value, payload)
      ElMessage.success('Đã cập nhật Cấu hình AI')
    } else {
      const created = await aiAPI.create(payload)
      savedConfigId.value = created?.id ?? null
      ElMessage.success('Đã lưu vào Cấu hình AI')
    }
    emit('saved')
  } catch (_) {
    /* request đã báo lỗi chung */
  } finally {
    savingConfig.value = false
  }
}

function setLastJson(obj) {
  try {
    lastRawJson.value = JSON.stringify(obj, null, 2)
  } catch (_) {
    lastRawJson.value = String(obj)
  }
}

function extractRows(resp) {
  if (!resp) return []
  if (Array.isArray(resp)) return resp
  const keys = [
    'Items',
    'List',
    'AssetGroups',
    'Assets',
    'Groups',
    'Data',
  ]
  for (const k of keys) {
    if (Array.isArray(resp[k])) return resp[k]
  }
  const r = resp.Result || resp.result
  if (r && typeof r === 'object') {
    for (const k of keys) {
      if (Array.isArray(r[k])) return r[k]
    }
  }
  return []
}

const groupRows = computed(() => extractRows(lastListGroupsPayload.value))
const assetRows = computed(() => extractRows(lastListAssetsPayload.value))

function onFillFromSaved(id) {
  if (id == null || id === '') return
  const c = (props.configs || []).find((x) => x.id === id)
  if (!c) return
  baseUrl.value = (c.base_url || '').replace(/\/$/, '')
  apiKey.value = c.api_key || ''
  ElMessage.success('Đã điền Base URL và API Key của cấu hình đã chọn')
}

function onGroupRowChange(row) {
  if (row && row.Id) {
    assetGroupIdInput.value = row.Id
    if (!assetGroupIdForCert.value.trim()) assetGroupIdForCert.value = row.Id
  }
}

function mergeBillingModel(payload, withModel) {
  const p = { ...(payload || {}) }
  if (withModel && billingModel.value.trim() && !String(p.model || '').trim()) {
    p.model = billingModel.value.trim()
  }
  return p
}

function connReady() {
  if (!baseUrl.value.trim()) return false
  if (authMode.value === 'volc_sign') {
    return !!(accessKeyId.value.trim() && secretAccessKey.value.trim())
  }
  return !!apiKey.value.trim()
}

function connWarn() {
  if (!baseUrl.value.trim()) return 'Vui lòng điền Base URL trước'
  if (authMode.value === 'volc_sign') {
    if (!accessKeyId.value.trim() || !secretAccessKey.value.trim()) {
      return 'OpenAPI chính thức cần Access Key ID và Secret Access Key (IAM trên bảng điều khiển, không phải API Key suy luận)'
    }
  } else if (!apiKey.value.trim()) {
    return 'Vui lòng điền API Key trước'
  }
  if (authMode.value === 'volc_sign' && pathMode.value !== 'open_api_query') {
    return 'Chữ ký AK/SK cần dùng cùng kiểu đường dẫn “OpenAPI chính thức”'
  }
  return ''
}

async function call(action, payload, opts = {}) {
  const { withBillingModel = false } = opts
  const body = {
    base_url: baseUrl.value.trim(),
    action,
    path_mode: pathMode.value,
    api_version: apiVersion.value.trim() || undefined,
    auth_mode: authMode.value,
    payload: mergeBillingModel(payload, withBillingModel),
  }
  if (pathMode.value === 'open_api_query' && projectName.value.trim()) {
    body.project_name = projectName.value.trim()
  }
  if (authMode.value === 'bearer') {
    body.api_key = apiKey.value
  } else {
    body.access_key_id = accessKeyId.value.trim()
    body.secret_access_key = secretAccessKey.value.trim()
    if (signRegion.value.trim()) body.sign_region = signRegion.value.trim()
  }
  return aiAPI.modelArkAsset(body)
}

async function refreshGroups() {
  const w = connWarn()
  if (!connReady() || w) {
    ElMessage.warning(w || 'Vui lòng hoàn tất thông tin kết nối')
    return
  }
  loadingGroups.value = true
  try {
    const body = {
      PageNumber: 1,
      PageSize: 50,
      /** Filter và Filter.GroupType đều bắt buộc với ListAssetGroups chính thức; AIGC là loại thường dùng của kho tài sản riêng */
      Filter: {
        GroupType: 'AIGC',
      },
    }
    const data = await call('ListAssetGroups', body, { withBillingModel: true })
    lastListGroupsPayload.value = data
    setLastJson(data)
  } catch (e) {
    lastListGroupsPayload.value = null
  } finally {
    loadingGroups.value = false
  }
}

async function refreshAssets() {
  const gid = assetGroupIdInput.value.trim()
  const w = connWarn()
  if (!connReady() || w) {
    ElMessage.warning(w || 'Vui lòng hoàn tất thông tin kết nối')
    return
  }
  if (!gid) {
    ElMessage.warning('Vui lòng điền hoặc chọn Id nhóm tài sản')
    return
  }
  loadingAssets.value = true
  try {
    const body = {
      PageNumber: 1,
      PageSize: 50,
      Filter: {
        GroupType: 'AIGC',
        GroupIds: [gid],
      },
    }
    const data = await call('ListAssets', body, { withBillingModel: true })
    lastListAssetsPayload.value = data
    setLastJson(data)
  } catch (e) {
    lastListAssetsPayload.value = null
  } finally {
    loadingAssets.value = false
  }
}

function openCreateGroup() {
  formGroupName.value = ''
  formGroupExtraJson.value = ''
  dlgGroupCreate.value = true
}

async function submitCreateGroup() {
  if (!formGroupName.value.trim()) {
    ElMessage.warning('Vui lòng điền Name')
    return
  }
  dlgLoading.value = true
  try {
    let extra = {}
    if (formGroupExtraJson.value.trim()) {
      try {
        extra = JSON.parse(formGroupExtraJson.value)
      } catch (_) {
        ElMessage.error('JSON mở rộng sai định dạng')
        return
      }
    }
    const payload = { Name: formGroupName.value.trim(), ...extra }
    const data = await call('CreateAssetGroup', payload, { withBillingModel: true })
    setLastJson(data)
    ElMessage.success('Đã tạo')
    dlgGroupCreate.value = false
    await refreshGroups()
  } finally {
    dlgLoading.value = false
  }
}

async function getGroupDetail(row) {
  dlgLoading.value = true
  try {
    const data = await call('GetAssetGroup', { Id: row.Id })
    detailJson.value = JSON.stringify(data, null, 2)
    dlgDetail.value = true
    setLastJson(data)
  } finally {
    dlgLoading.value = false
  }
}

function openEditGroup(row) {
  editGroupId.value = row.Id
  editGroupName.value = row.Name || ''
  editGroupFullJson.value = ''
  dlgGroupEdit.value = true
}

async function submitUpdateGroup() {
  dlgLoading.value = true
  try {
    let payload
    if (editGroupFullJson.value.trim()) {
      try {
        payload = JSON.parse(editGroupFullJson.value)
      } catch (_) {
        ElMessage.error('JSON đầy đủ không hợp lệ')
        return
      }
    } else {
      payload = { Id: editGroupId.value, Name: editGroupName.value }
    }
    const data = await call('UpdateAssetGroup', payload)
    setLastJson(data)
    ElMessage.success('Đã cập nhật')
    dlgGroupEdit.value = false
    await refreshGroups()
  } finally {
    dlgLoading.value = false
  }
}

async function deleteGroup(row) {
  try {
    await ElMessageBox.confirm(`Xác nhận xoá nhóm tài sản “${row.Name || row.Id}”?`, 'DeleteAssetGroup', {
      type: 'warning',
    })
  } catch (_) {
    return
  }
  dlgLoading.value = true
  try {
    const data = await call('DeleteAssetGroup', { Id: row.Id })
    setLastJson(data)
    ElMessage.success('Đã xoá')
    if (assetGroupIdInput.value === row.Id) assetGroupIdInput.value = ''
    await refreshGroups()
  } finally {
    dlgLoading.value = false
  }
}

function openCreateAsset() {
  formAssetGroupId.value = assetGroupIdInput.value.trim()
  formAssetName.value = ''
  formAssetType.value = 'Image'
  formAssetModel.value = ''
  formAssetUrl.value = ''
  dlgAssetCreate.value = true
}

async function submitCreateAsset() {
  if (!formAssetGroupId.value.trim() || !formAssetName.value.trim()) {
    ElMessage.warning('Vui lòng điền GroupId và Name')
    return
  }
  dlgLoading.value = true
  try {
    const payload = {
      GroupId: formAssetGroupId.value.trim(),
      Name: formAssetName.value.trim(),
      AssetType: formAssetType.value,
    }
    if (formAssetUrl.value.trim()) payload.URL = formAssetUrl.value.trim()
    if (formAssetModel.value.trim()) payload.model = formAssetModel.value.trim()
    const data = await call('CreateAsset', payload, { withBillingModel: true })
    setLastJson(data)
    ElMessage.success('Đã tạo')
    dlgAssetCreate.value = false
    await refreshAssets()
  } finally {
    dlgLoading.value = false
  }
}

async function getAssetDetail(row) {
  dlgLoading.value = true
  try {
    const data = await call('GetAsset', { Id: row.Id })
    detailJson.value = JSON.stringify(data, null, 2)
    dlgDetail.value = true
    setLastJson(data)
  } finally {
    dlgLoading.value = false
  }
}

function openEditAsset(row) {
  editAssetId.value = row.Id
  editAssetName.value = row.Name || ''
  editAssetFullJson.value = ''
  dlgAssetEdit.value = true
}

async function submitUpdateAsset() {
  dlgLoading.value = true
  try {
    let payload
    if (editAssetFullJson.value.trim()) {
      try {
        payload = JSON.parse(editAssetFullJson.value)
      } catch (_) {
        ElMessage.error('JSON đầy đủ không hợp lệ')
        return
      }
    } else {
      payload = { Id: editAssetId.value, Name: editAssetName.value }
    }
    const data = await call('UpdateAsset', payload)
    setLastJson(data)
    ElMessage.success('Đã cập nhật')
    dlgAssetEdit.value = false
    await refreshAssets()
  } finally {
    dlgLoading.value = false
  }
}

async function deleteAsset(row) {
  try {
    await ElMessageBox.confirm(`Xác nhận xoá tài sản “${row.Name || row.Id}”?`, 'DeleteAsset', { type: 'warning' })
  } catch (_) {
    return
  }
  dlgLoading.value = true
  try {
    const data = await call('DeleteAsset', { Id: row.Id })
    setLastJson(data)
    ElMessage.success('Đã xoá')
    await refreshAssets()
  } finally {
    dlgLoading.value = false
  }
}
</script>

<style scoped>
.sd2-asset-mgmt {
  max-width: 1100px;
}
.sd2-intro {
  margin-bottom: 14px;
}
.sd2-asset-mgmt a {
  color: var(--info);
}
.sd2-intro code {
  font-size: 12px;
}
.sd2-form {
  margin-bottom: 8px;
  max-width: 720px;
}
.field-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
}
.field-hint code {
  font-size: 11px;
}
.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 8px;
}
.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
  align-items: center;
}
.panel-actions .el-button {
  margin: 0;
}
.sd2-panels {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
  gap: 16px;
}
.sd2-panel {
  min-width: 0;
}
.mono :deep(textarea) {
  font-family: Menlo, Consolas, monospace;
  font-size: 12px;
}
.sd2-save-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}
.sd2-saved-hint {
  font-size: 12px;
  color: var(--ok);
  line-height: 1.5;
}
</style>
