<template>
  <div class="drama-detail">
    <header class="header">
      <div class="header-inner">
        <h1 class="logo" @click="router.push('/')">
          <span class="logo-main">Video Bán Hàng</span>
        </h1>
        <span class="breadcrumb-sep">›</span>
        <span class="page-title">{{ drama?.title || 'Quản lý phim' }}</span>
        <el-button text class="btn-back-list" @click="router.push(route.query.sp ? `/anh-video?sp=${route.query.sp}` : '/')">
          <el-icon><ArrowLeft /></el-icon>{{ route.query.sp ? 'Về làm video' : 'Về danh sách' }}
        </el-button>
        <div class="header-actions">
          <el-button text class="btn-theme" :title="isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'" @click="toggleTheme">
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
            {{ isDark ? 'Sáng' : 'Tối' }}
          </el-button>
          <el-button @click="goCanvasMode">
            <el-icon><Grid /></el-icon>Chế độ canvas
          </el-button>
          <el-button type="primary" @click="goCreate">
            <el-icon><VideoPlay /></el-icon>Vào sản xuất
          </el-button>
        </div>
      </div>
    </header>

    <main class="main" v-loading="loading">
      <!-- Thông tin cơ bản + cài đặt -->
      <section class="section card">
        <div class="section-title">Thông tin phim</div>
        <el-form :model="infoForm" label-position="top" class="info-form">
          <el-row :gutter="24">
            <el-col :span="12">
              <el-form-item label="Tiêu đề">
                <el-input v-model="infoForm.title" placeholder="Tên phim" @blur="saveInfo" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="Phong cách ảnh/video">
                <StylePickerButton
                  v-model="infoForm.style"
                  v-model:custom-prompt="infoForm.customStylePrompt"
                  :options="generationStyleOptions"
                  placeholder="Chọn phong cách chung cho cả phim"
                  @change="saveInfo"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="Tỉ lệ khung hình">
                <el-select v-model="infoForm.aspect_ratio" style="width: 100%" @change="saveInfo">
                  <el-option label="16:9 ngang (mặc định)" value="16:9" />
                  <el-option label="9:16 dọc (video ngắn)" value="9:16" />
                  <el-option label="3:4 dọc" value="3:4" />
                  <el-option label="1:1 vuông" value="1:1" />
                  <el-option label="4:3 ngang truyền thống" value="4:3" />
                  <el-option label="21:9 màn rộng" value="21:9" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item label="Tóm tắt truyện">
                <el-input v-model="infoForm.description" type="textarea" :rows="3" placeholder="Tóm tắt truyện trong một câu" @blur="saveInfo" />
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>
      </section>

      <!-- Danh sách tập -->
      <section class="section card">
        <div class="section-header">
          <div class="section-title">Danh sách tập</div>
          <span class="section-count">Tổng {{ episodes.length }} tập</span>
          <EpisodeBatchImportDialog ref="episodeBatchImportDialogRef" :start-episode-number="nextEpisodeNumber" style="margin-left: auto" @import="onBatchImportEpisodes" />
          <el-button size="small" type="primary" :loading="addingEpisode" @click="onAddEpisode">
            <el-icon><Plus /></el-icon>Thêm tập
          </el-button>
        </div>
        <div v-if="episodes.length === 0" class="empty-tip">Chưa có tập, bấm “Thêm tập” để bắt đầu sáng tác</div>
        <div v-else class="episode-grid">
          <div
            v-for="ep in episodes"
            :key="ep.id"
            class="episode-card"
            title="Bấm để vào trang sản xuất"
            @click="goEpisode(ep.id)"
          >
            <div class="episode-card-header">
              <span class="episode-num">Tập {{ ep.episode_number ?? ep.number ?? '?' }}</span>
              <el-button
                size="small"
                type="danger"
                plain
                circle
                :icon="Delete"
                :loading="deletingEpisodeId === ep.id"
                @click.stop="onDeleteEpisode(ep)"
              />
            </div>
            <div class="episode-title">{{ ep.title || 'Chưa đặt tên' }}</div>
            <div class="episode-preview">{{ (ep.script_content || '').slice(0, 20) || 'Chưa có kịch bản' }}</div>
            <div class="episode-stats">
              <span class="ep-stat">
                <span class="ep-stat-num">{{ ep.storyboards?.length ?? 0 }}</span> Phân cảnh
              </span>
              <span v-if="ep.status" class="ep-stat ep-stat--status" :class="'ep-status--' + ep.status">{{ epStatusLabel(ep.status) }}</span>
            </div>
            <div class="episode-enter">
              <el-icon class="episode-enter-icon"><VideoPlay /></el-icon>
              Vào sản xuất
            </div>
          </div>
        </div>
      </section>

      <!-- Kho tài nguyên của phim (chuyển bằng Tab) -->
      <section class="section card res-section">
        <nav class="res-tabbar">
          <button
            v-for="t in [{v:'char',label:'Nhân vật'},{v:'scene',label:'Bối cảnh'},{v:'prop',label:'Đạo cụ'}]"
            :key="t.v"
            class="res-tab"
            :class="{ active: activeResTab === t.v }"
            @click="activeResTab = t.v"
          >{{ t.label }}</button>
        </nav>

        <div class="res-cols">
          <div class="res-col">
            <div class="res-col-title">Kho phim <span>chỉ dùng cho phim này</span></div>
            <div class="library-toolbar">
              <el-input v-model="resKw" placeholder="Tìm trong kho phim" clearable />
            </div>
            <div v-loading="libLoading" class="library-list">
              <div v-for="row in filmRows" :key="row.key" class="library-item">
                <div class="library-item-cover" @click="openPreview(assetImageUrl(row.item))">
                  <img v-if="row.item.image_url || row.item.local_path" :src="assetImageUrl(row.item)" alt="" />
                  <span v-else class="library-placeholder">Chưa có ảnh</span>
                </div>
                <div class="library-item-info">
                  <div class="library-item-name">{{ row.item.name || row.item.location || 'Chưa đặt tên' }}</div>
                  <div class="library-item-desc">{{ (row.item.description || row.item.prompt || '').slice(0, 60) }}</div>
                  <div class="library-item-actions">
                    <el-button size="small" @click="editRow(row)">Sửa</el-button>
                    <el-button size="small" type="danger" plain @click="deleteRow(row)">Xoá</el-button>
                  </div>
                </div>
              </div>
              <div v-if="!libLoading && filmRows.length === 0" class="library-empty">{{ resKw ? 'Không tìm thấy mục nào' : 'Kho phim chưa có mục nào' }}</div>
            </div>
          </div>

          <div class="res-col">
            <div class="res-col-title">Kho tư liệu <span>dùng chung mọi dự án</span></div>
            <div class="library-toolbar">
              <el-input v-model="importKw" placeholder="Tìm trong kho tư liệu" clearable @input="onImportKwInput" />
            </div>
            <div v-loading="importLoading" class="library-list">
              <div v-for="item in importList" :key="item.id" class="library-item">
                <div class="library-item-cover" @click="openPreview(assetImageUrl(item))">
                  <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                  <span v-else class="library-placeholder">Chưa có ảnh</span>
                </div>
                <div class="library-item-info">
                  <div class="library-item-name">{{ item.name || item.location || 'Chưa đặt tên' }}</div>
                  <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}</div>
                  <div class="library-item-actions">
                    <el-tag v-if="inFilm(item)" size="small" type="info">Đã có trong kho phim</el-tag>
                    <el-button v-else size="small" type="primary" :loading="importingId === item.id" @click="doImport(item)">Nhập vào kho phim</el-button>
                  </div>
                </div>
              </div>
              <div v-if="!importLoading && importList.length === 0" class="library-empty">{{ importKw ? 'Không tìm thấy mục nào' : 'Kho tư liệu chưa có mục nào' }}</div>
            </div>
            <div class="library-pagination">
              <el-pagination v-model:current-page="importPage" :page-size="importPageSize" :total="importTotal" layout="total, prev, pager, next" hide-on-single-page @current-change="loadImportList" />
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Sửa nhân vật sản xuất -->
    <el-dialog v-model="editDramaCharVisible" title="Sửa nhân vật sản xuất" width="500px" @close="editDramaCharForm = null">
      <el-form v-if="editDramaCharForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editDramaCharForm))">
              <img v-if="editDramaCharForm.image_url || editDramaCharForm.local_path" :src="assetImageUrl(editDramaCharForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editDramaCharForm.imgUploading" @click="dramaCharFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editDramaCharForm.imgGenerating" @click="generateDramaCharImg">AI tạo</el-button>
            </div>
          </div>
          <input ref="dramaCharFileRef" type="file" accept="image/*" style="display:none" @change="uploadDramaCharImg" />
        </el-form-item>
        <el-form-item label="Tên"><el-input v-model="editDramaCharForm.name" /></el-form-item>
        <el-form-item label="Loại nhân vật">
          <el-select v-model="editDramaCharForm.role" style="width:100%">
            <el-option label="Nhân vật chính" value="main" />
            <el-option label="Nhân vật phụ" value="supporting" />
            <el-option label="Nhân vật phụ nhỏ" value="minor" />
          </el-select>
        </el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editDramaCharForm.description" type="textarea" :rows="3" placeholder="Mô tả lai lịch nhân vật" /></el-form-item>
        <el-form-item label="Tính cách"><el-input v-model="editDramaCharForm.personality" placeholder="Đặc điểm tính cách" /></el-form-item>
        <el-form-item label="Ngoại hình"><el-input v-model="editDramaCharForm.appearance" type="textarea" :rows="2" placeholder="Đặc điểm ngoại hình (ảnh hưởng việc tạo ảnh)" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDramaCharVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editDramaCharSaving" @click="saveDramaChar">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Sửa bối cảnh sản xuất -->
    <el-dialog v-model="editDramaSceneVisible" title="Sửa bối cảnh sản xuất" width="500px" @close="editDramaSceneForm = null">
      <el-form v-if="editDramaSceneForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editDramaSceneForm))">
              <img v-if="editDramaSceneForm.image_url || editDramaSceneForm.local_path" :src="assetImageUrl(editDramaSceneForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editDramaSceneForm.imgUploading" @click="dramaSceneFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editDramaSceneForm.imgGenerating" @click="generateDramaSceneImg">AI tạo</el-button>
            </div>
          </div>
          <input ref="dramaSceneFileRef" type="file" accept="image/*" style="display:none" @change="uploadDramaSceneImg" />
        </el-form-item>
        <el-form-item label="Địa điểm"><el-input v-model="editDramaSceneForm.location" /></el-form-item>
        <el-form-item label="Thời gian"><el-input v-model="editDramaSceneForm.time" placeholder="Ví dụ: tông sáng / ban đêm" /></el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editDramaSceneForm.description" type="textarea" :rows="3" placeholder="Mô tả bối cảnh" /></el-form-item>
        <el-form-item label="Prompt ảnh"><el-input v-model="editDramaSceneForm.prompt" type="textarea" :rows="2" placeholder="Prompt chi tiết dùng để tạo ảnh" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDramaSceneVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editDramaSceneSaving" @click="saveDramaScene">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Sửa đạo cụ sản xuất -->
    <el-dialog v-model="editDramaPropVisible" title="Sửa đạo cụ sản xuất" width="500px" @close="editDramaPropForm = null">
      <el-form v-if="editDramaPropForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editDramaPropForm))">
              <img v-if="editDramaPropForm.image_url || editDramaPropForm.local_path" :src="assetImageUrl(editDramaPropForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editDramaPropForm.imgUploading" @click="dramaPropFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editDramaPropForm.imgGenerating" @click="generateDramaPropImg">AI tạo</el-button>
            </div>
          </div>
          <input ref="dramaPropFileRef" type="file" accept="image/*" style="display:none" @change="uploadDramaPropImg" />
        </el-form-item>
        <el-form-item label="Tên"><el-input v-model="editDramaPropForm.name" /></el-form-item>
        <el-form-item label="Loại"><el-input v-model="editDramaPropForm.type" placeholder="Ví dụ: đạo cụ quan trọng, vật trong nền" /></el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editDramaPropForm.description" type="textarea" :rows="3" placeholder="Mô tả đạo cụ" /></el-form-item>
        <el-form-item label="Prompt ảnh"><el-input v-model="editDramaPropForm.prompt" type="textarea" :rows="2" placeholder="Prompt chi tiết dùng để tạo ảnh" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDramaPropVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editDramaPropSaving" @click="saveDramaProp">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Sửa nhân vật -->
    <el-dialog v-model="editCharVisible" title="Sửa thư viện nhân vật" width="480px" @close="editCharForm = null">
      <el-form v-if="editCharForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editCharForm))">
              <img v-if="editCharForm.image_url || editCharForm.local_path" :src="assetImageUrl(editCharForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editCharForm.imgUploading" @click="charFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editCharForm.imgGenerating" @click="doGenerateLibImg(editCharForm, (editCharForm.name + (editCharForm.description ? ', ' + editCharForm.description : '')), characterLibraryAPI, loadCharList)">AI tạo</el-button>
            </div>
          </div>
          <input ref="charFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editCharForm, characterLibraryAPI, loadCharList)" />
        </el-form-item>
        <el-form-item label="Tên"><el-input v-model="editCharForm.name" /></el-form-item>
        <el-form-item label="Phân loại"><el-input v-model="editCharForm.category" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editCharForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Nhãn"><el-input v-model="editCharForm.tags" placeholder="Cách nhau bằng dấu phẩy" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editCharVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editCharSaving" @click="saveChar">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Sửa bối cảnh -->
    <el-dialog v-model="editSceneVisible" title="Sửa thư viện bối cảnh" width="480px" @close="editSceneForm = null">
      <el-form v-if="editSceneForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editSceneForm))">
              <img v-if="editSceneForm.image_url || editSceneForm.local_path" :src="assetImageUrl(editSceneForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editSceneForm.imgUploading" @click="sceneFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editSceneForm.imgGenerating" @click="doGenerateLibImg(editSceneForm, ([editSceneForm.location, editSceneForm.time, editSceneForm.description].filter(Boolean).join(', ')), sceneLibraryAPI, loadSceneList)">AI tạo</el-button>
            </div>
          </div>
          <input ref="sceneFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editSceneForm, sceneLibraryAPI, loadSceneList)" />
        </el-form-item>
        <el-form-item label="Địa điểm"><el-input v-model="editSceneForm.location" /></el-form-item>
        <el-form-item label="Thời gian"><el-input v-model="editSceneForm.time" placeholder="Ví dụ: tông sáng / ban đêm" /></el-form-item>
        <el-form-item label="Phân loại"><el-input v-model="editSceneForm.category" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editSceneForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Nhãn"><el-input v-model="editSceneForm.tags" placeholder="Cách nhau bằng dấu phẩy" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editSceneVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editSceneSaving" @click="saveScene">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Sửa đạo cụ -->
    <el-dialog v-model="editPropVisible" title="Sửa thư viện đạo cụ" width="480px" @close="editPropForm = null">
      <el-form v-if="editPropForm" label-width="80px">
        <el-form-item label="Ảnh">
          <div class="lib-img-editor">
            <div class="lib-img-thumb" @click="openPreview(assetImageUrl(editPropForm))">
              <img v-if="editPropForm.image_url || editPropForm.local_path" :src="assetImageUrl(editPropForm)" />
              <div v-else class="lib-img-empty"><el-icon><PictureFilled /></el-icon></div>
            </div>
            <div class="lib-img-btns">
              <el-button size="small" :loading="editPropForm.imgUploading" @click="propFileRef.click()">Tải ảnh lên</el-button>
              <el-button size="small" type="primary" :loading="editPropForm.imgGenerating" @click="doGenerateLibImg(editPropForm, (editPropForm.name + (editPropForm.description ? ', ' + editPropForm.description : '')), propLibraryAPI, loadPropList)">AI tạo</el-button>
            </div>
          </div>
          <input ref="propFileRef" type="file" accept="image/*" style="display:none" @change="e => doUploadLibImg(e, editPropForm, propLibraryAPI, loadPropList)" />
        </el-form-item>
        <el-form-item label="Tên"><el-input v-model="editPropForm.name" /></el-form-item>
        <el-form-item label="Phân loại"><el-input v-model="editPropForm.category" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Mô tả"><el-input v-model="editPropForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" /></el-form-item>
        <el-form-item label="Nhãn"><el-input v-model="editPropForm.tags" placeholder="Cách nhau bằng dấu phẩy" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editPropVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="editPropSaving" @click="saveProp">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Xem trước ảnh -->
    <Teleport to="body">
      <div v-if="previewUrl" class="image-preview-overlay" @click="previewUrl = null">
        <img :src="previewUrl" alt="" class="image-preview-img" @click.stop="previewUrl = null" />
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onBeforeUnmount, watch, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, VideoPlay, Plus, Delete, Sunny, Moon, PictureFilled, Grid } from '@element-plus/icons-vue'
import EpisodeBatchImportDialog from '@/components/EpisodeBatchImportDialog.vue'
import StylePickerButton from '@/components/StylePickerButton.vue'
import { useTheme } from '@/composables/useTheme'
import { useAgentContext } from '@/stores/agentContext'
import { dramaAPI } from '@/api/drama'
import { filmItems, filterResources, hasSameItem, sameItems, importPayload } from '@/utils/dramaResources'
import { characterLibraryAPI } from '@/api/characterLibrary'
import { sceneLibraryAPI } from '@/api/sceneLibrary'
import { propLibraryAPI } from '@/api/propLibrary'
import { uploadAPI } from '@/api/upload'
import { imagesAPI } from '@/api/images'
import { taskAPI } from '@/api/task'
import { characterAPI } from '@/api/characters'
import { sceneAPI } from '@/api/scenes'
import { propAPI } from '@/api/props'
import {
  generationStyleOptions,
  stylePromptMetadataForSave,
  backfillDramaStylePromptMetadataIfNeeded,
  CUSTOM_STYLE_VALUE,
} from '@/constants/styleOptions'

const route = useRoute()
const { isDark, toggle: toggleTheme } = useTheme()
const router = useRouter()
const dramaId = Number(route.params.id)

// Sửa ảnh – refs ô chọn file (riêng cho từng loại tài nguyên)
const charFileRef  = ref(null)
const sceneFileRef = ref(null)
const propFileRef  = ref(null)

// Sửa tài nguyên sản xuất
const dramaCharFileRef  = ref(null)
const dramaSceneFileRef = ref(null)
const dramaPropFileRef  = ref(null)

const editDramaCharVisible = ref(false)
const editDramaCharForm    = ref(null)
const editDramaCharSaving  = ref(false)

const editDramaSceneVisible = ref(false)
const editDramaSceneForm    = ref(null)
const editDramaSceneSaving  = ref(false)

const editDramaPropVisible = ref(false)
const editDramaPropForm    = ref(null)
const editDramaPropSaving  = ref(false)
const episodeBatchImportDialogRef = ref(null)

// Dùng chung: tải ảnh lên mục trong thư viện
async function doUploadLibImg(event, form, api, reloadFn) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId })
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await api.update(form.id, { image_url: url, local_path: null })
    reloadFn()
    ElMessage.success('Đã cập nhật ảnh')
  } catch (e) { ElMessage.error(e.message || 'Tải lên thất bại') }
  finally { form.imgUploading = false }
}

// Dùng chung: AI tạo ảnh cho mục trong thư viện
async function doGenerateLibImg(form, prompt, api, reloadFn) {
  if (!prompt?.trim()) { ElMessage.warning('Vui lòng điền tên hoặc mô tả trước'); return }
  form.imgGenerating = true
  try {
    const res = await imagesAPI.create({ prompt: prompt.trim(), drama_id: dramaId || null })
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

// ── Hàm sửa tài nguyên sản xuất ────────────────────────────────────────────────────────

function openEditDramaChar(item) {
  editDramaCharForm.value = {
    id: item.id, name: item.name ?? '', role: item.role ?? 'minor',
    description: item.description ?? '', personality: item.personality ?? '',
    appearance: item.appearance ?? '',
    image_url: item.image_url ?? '', local_path: item.local_path ?? null,
    imgUploading: false, imgGenerating: false
  }
  editDramaCharVisible.value = true
}
async function saveDramaChar() {
  if (!editDramaCharForm.value?.id) return
  editDramaCharSaving.value = true
  try {
    await characterAPI.update(editDramaCharForm.value.id, {
      name: editDramaCharForm.value.name,
      role: editDramaCharForm.value.role || null,
      description: editDramaCharForm.value.description || null,
      personality: editDramaCharForm.value.personality || null,
      appearance: editDramaCharForm.value.appearance || null,
    })
    ElMessage.success('Đã lưu')
    editDramaCharVisible.value = false
    loadDrama()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') }
  finally { editDramaCharSaving.value = false }
}
async function uploadDramaCharImg(event) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  const form = editDramaCharForm.value
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId })
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await characterAPI.putImage(form.id, { image_url: url, local_path: null })
    loadDrama()
    ElMessage.success('Đã cập nhật ảnh')
  } catch (e) { ElMessage.error(e.message || 'Tải lên thất bại') }
  finally { form.imgUploading = false }
}
async function generateDramaCharImg() {
  const form = editDramaCharForm.value
  if (!form?.id) return
  form.imgGenerating = true
  try {
    const res = await characterAPI.generateImage(form.id, null, null)
    const data = res?.data ?? res
    const taskId = data?.task_id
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
    form.image_url = task.result?.image_url || ''
    form.local_path = task.result?.local_path ?? null
    loadDrama()
    ElMessage.success('Đã tạo ảnh AI')
  } catch (e) { ElMessage.error(e.message || 'Tạo thất bại') }
  finally { form.imgGenerating = false }
}

function openEditDramaScene(item) {
  editDramaSceneForm.value = {
    id: item.id, location: item.location ?? '', time: item.time ?? '',
    description: item.description ?? '', prompt: item.prompt ?? '',
    image_url: item.image_url ?? '', local_path: item.local_path ?? null,
    imgUploading: false, imgGenerating: false
  }
  editDramaSceneVisible.value = true
}
async function saveDramaScene() {
  if (!editDramaSceneForm.value?.id) return
  editDramaSceneSaving.value = true
  try {
    await sceneAPI.update(editDramaSceneForm.value.id, {
      location: editDramaSceneForm.value.location,
      time: editDramaSceneForm.value.time || null,
      description: editDramaSceneForm.value.description || null,
      prompt: editDramaSceneForm.value.prompt || null,
    })
    ElMessage.success('Đã lưu')
    editDramaSceneVisible.value = false
    loadDrama()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') }
  finally { editDramaSceneSaving.value = false }
}
async function uploadDramaSceneImg(event) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  const form = editDramaSceneForm.value
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId })
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await sceneAPI.update(form.id, { image_url: url, local_path: null })
    loadDrama()
    ElMessage.success('Đã cập nhật ảnh')
  } catch (e) { ElMessage.error(e.message || 'Tải lên thất bại') }
  finally { form.imgUploading = false }
}
async function generateDramaSceneImg() {
  const form = editDramaSceneForm.value
  if (!form?.id) return
  const prompt = [form.location, form.time, form.description].filter(Boolean).join(', ')
  if (!prompt) { ElMessage.warning('Vui lòng điền địa điểm hoặc mô tả trước'); return }
  form.imgGenerating = true
  try {
    const res = await sceneAPI.generateImage({ scene_id: form.id, drama_id: dramaId, prompt })
    const data = res?.data ?? res
    const taskId = data?.task_id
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
    form.image_url = task.result?.image_url || ''
    form.local_path = task.result?.local_path ?? null
    loadDrama()
    ElMessage.success('Đã tạo ảnh AI')
  } catch (e) { ElMessage.error(e.message || 'Tạo thất bại') }
  finally { form.imgGenerating = false }
}

function openEditDramaProp(item) {
  editDramaPropForm.value = {
    id: item.id, name: item.name ?? '', type: item.type ?? '',
    description: item.description ?? '', prompt: item.prompt ?? '',
    image_url: item.image_url ?? '', local_path: item.local_path ?? null,
    imgUploading: false, imgGenerating: false
  }
  editDramaPropVisible.value = true
}
async function saveDramaProp() {
  if (!editDramaPropForm.value?.id) return
  editDramaPropSaving.value = true
  try {
    await propAPI.update(editDramaPropForm.value.id, {
      name: editDramaPropForm.value.name,
      type: editDramaPropForm.value.type || null,
      description: editDramaPropForm.value.description || null,
      prompt: editDramaPropForm.value.prompt || null,
    })
    ElMessage.success('Đã lưu')
    editDramaPropVisible.value = false
    loadDrama()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') }
  finally { editDramaPropSaving.value = false }
}
async function uploadDramaPropImg(event) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  const form = editDramaPropForm.value
  if (!file || !form?.id) return
  form.imgUploading = true
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId })
    const data = res?.data ?? res
    const url = data?.url || data?.path || data?.local_path
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }
    form.image_url = url
    form.local_path = data?.local_path ?? null
    await propAPI.update(form.id, { image_url: url, local_path: null })
    loadDrama()
    ElMessage.success('Đã cập nhật ảnh')
  } catch (e) { ElMessage.error(e.message || 'Tải lên thất bại') }
  finally { form.imgUploading = false }
}
async function generateDramaPropImg() {
  const form = editDramaPropForm.value
  if (!form?.id) return
  form.imgGenerating = true
  try {
    const res = await propAPI.generateImage(form.id, null, null)
    const data = res?.data ?? res
    const taskId = data?.task_id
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
    form.image_url = task.result?.image_url || ''
    form.local_path = task.result?.local_path ?? null
    loadDrama()
    ElMessage.success('Đã tạo ảnh AI')
  } catch (e) { ElMessage.error(e.message || 'Tạo thất bại') }
  finally { form.imgGenerating = false }
}

const loading = ref(false)
const drama = ref(null)
const episodes = ref([])
const nextEpisodeNumber = computed(() => (
  episodes.value.length > 0
    ? Math.max(...episodes.value.map((e) => Number(e.episode_number) || 0), 0) + 1
    : 1
))

const infoForm = reactive({ title: '', description: '', genre: '', style: '', customStylePrompt: '', aspect_ratio: '16:9' })

function assetImageUrl(item) {
  if (!item) return ''
  const lp = item.local_path && String(item.local_path).trim()
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return item.image_url || ''
}

function formatDate(val) {
  if (!val) return ''
  return new Date(val).toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

async function loadDrama() {
  loading.value = true
  try {
    let d = await dramaAPI.get(dramaId)
    d = await backfillDramaStylePromptMetadataIfNeeded(dramaAPI, dramaId, d)
    drama.value = d
    episodes.value = d.episodes || []
    useAgentContext().setEpisodes(episodes.value)
    infoForm.title = d.title || ''
    infoForm.description = d.description || ''
    infoForm.genre = d.genre || ''
    infoForm.style = d.style || ''
    if (infoForm.style === CUSTOM_STYLE_VALUE) {
      infoForm.customStylePrompt = (d.metadata?.style_prompt_zh || d.metadata?.style_prompt_en || '').toString()
    } else {
      infoForm.customStylePrompt = ''
    }
    infoForm.aspect_ratio = d.metadata?.aspect_ratio || '16:9'
  } catch (e) {
    ElMessage.error(e.message || 'Tải thất bại')
  } finally {
    loading.value = false
  }
}

let infoSaveTimer = null
function saveInfo() {
  if (infoForm.style === CUSTOM_STYLE_VALUE && !(infoForm.customStylePrompt || '').trim()) {
    ElMessage.warning('Vui lòng điền mô tả phong cách')
    return
  }
  if (infoSaveTimer) clearTimeout(infoSaveTimer)
  infoSaveTimer = setTimeout(async () => {
    try {
      await dramaAPI.update(dramaId, { title: infoForm.title, description: infoForm.description })
      await dramaAPI.saveOutline(dramaId, {
        genre: infoForm.genre || undefined,
        style: infoForm.style || undefined,
        metadata: {
          ...stylePromptMetadataForSave(infoForm.style, infoForm.customStylePrompt),
          aspect_ratio: infoForm.aspect_ratio || '16:9',
        },
      })
    } catch (e) {
      console.error('saveInfo failed', e)
    }
  }, 600)
}

function goCreate() {
  router.push(`/film/${dramaId}`)
}

function goCanvasMode() {
  router.push(`/film/${dramaId}/canvas`)
}

function goEpisode(epId) {
  router.push(`/film/${dramaId}?episode=${epId}`)
}

function epStatusLabel(status) {
  const map = { draft: 'Bản nháp', processing: 'Đang tạo', completed: 'Đã xong', failed: 'Thất bại' }
  return map[status] || status
}

async function onBatchImportEpisodes(importedEpisodes) {
  const current = episodes.value.map((ep, i) => ({
    episode_number: ep.episode_number ?? i + 1,
    title: ep.title || 'Tập ' + (ep.episode_number ?? i + 1),
    script_content: ep.script_content || '',
    description: ep.description ?? null,
    duration: ep.duration ?? 0,
  }))
  await dramaAPI.saveEpisodes(dramaId, [...current, ...importedEpisodes])
  await loadDrama()
}

const addingEpisode = ref(false)
const deletingEpisodeId = ref(null)

async function onDeleteEpisode(ep) {
  const label = `Tập ${ep.episode_number ?? '?'} “${ep.title || 'Chưa đặt tên'}”`
  try {
    await ElMessageBox.confirm(`Xác nhận xoá ${label}? Không thể khôi phục.`, 'Xác nhận xoá', {
      type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ'
    })
  } catch { return }
  deletingEpisodeId.value = ep.id
  try {
    const remaining = episodes.value
      .filter((e) => e.id !== ep.id)
      .map((e, i) => ({
        episode_number: e.episode_number ?? i + 1,
        title: e.title || 'Tập ' + (e.episode_number ?? i + 1),
        script_content: e.script_content || '',
        description: e.description ?? null,
        duration: e.duration ?? 0,
      }))
    await dramaAPI.saveEpisodes(dramaId, remaining)
    ElMessage.success(`${label} Đã xoá`)
    await loadDrama()
  } catch (e) {
    ElMessage.error(e.message || 'Xoá thất bại')
  } finally {
    deletingEpisodeId.value = null
  }
}

async function onAddEpisode() {
  addingEpisode.value = true
  try {
    const list = episodes.value
    const nextNum = list.length > 0
      ? Math.max(...list.map((e) => Number(e.episode_number) || 0), 0) + 1
      : 1
    const updated = list.map((ep, i) => ({
      episode_number: ep.episode_number ?? i + 1,
      title: ep.title || 'Tập ' + (ep.episode_number ?? i + 1),
      script_content: ep.script_content || '',
      description: ep.description ?? null,
      duration: ep.duration ?? 0
    }))
    updated.push({ episode_number: nextNum, title: 'Tập ' + nextNum, script_content: '', description: null, duration: 0 })
    await dramaAPI.saveEpisodes(dramaId, updated)
    ElMessage.success('Đã thêm tập ' + nextNum)
    await loadDrama()
  } catch (e) {
    ElMessage.error(e.message || 'Thêm thất bại')
  } finally {
    addingEpisode.value = false
  }
}

// ---------- Tab kho tài nguyên ----------
const activeResTab = ref('char') // char | scene | prop
const resKw = ref('')
const previewUrl = ref(null)
function openPreview(url) { if (url) previewUrl.value = url }

// Nhân vật
const charList = ref([]), charLoading = ref(false)
async function loadCharList() {
  charLoading.value = true
  try {
    const res = await characterLibraryAPI.list({ drama_id: dramaId, page: 1, page_size: 100 })
    charList.value = res?.items ?? []
  } catch { charList.value = [] } finally { charLoading.value = false }
}
const editCharVisible = ref(false), editCharForm = ref(null), editCharSaving = ref(false)
function openEditChar(item) {
  editCharForm.value = { id: item.id, name: item.name ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  editCharVisible.value = true
}
async function saveChar() {
  if (!editCharForm.value?.id) return; editCharSaving.value = true
  try {
    await characterLibraryAPI.update(editCharForm.value.id, { name: editCharForm.value.name, category: editCharForm.value.category || null, description: editCharForm.value.description || null, tags: editCharForm.value.tags || null, image_url: editCharForm.value.image_url || null, local_path: editCharForm.value.local_path ?? null })
    ElMessage.success('Đã lưu'); editCharVisible.value = false; loadCharList()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') } finally { editCharSaving.value = false }
}
async function deleteChar(item) {
  try { await ElMessageBox.confirm(`Xác nhận xoá “${(item.name || 'Chưa đặt tên').slice(0, 20)}”?`, 'Xác nhận xoá', { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' }) } catch { return }
  try { await characterLibraryAPI.delete(item.id); ElMessage.success('Đã xoá'); loadCharList() } catch (e) { ElMessage.error(e.message || 'Xoá thất bại') }
}

// Bối cảnh
const sceneList = ref([]), sceneLoading = ref(false)
async function loadSceneList() {
  sceneLoading.value = true
  try {
    const res = await sceneLibraryAPI.list({ drama_id: dramaId, page: 1, page_size: 100 })
    sceneList.value = res?.items ?? []
  } catch { sceneList.value = [] } finally { sceneLoading.value = false }
}
const editSceneVisible = ref(false), editSceneForm = ref(null), editSceneSaving = ref(false)
function openEditScene(item) {
  editSceneForm.value = { id: item.id, location: item.location ?? '', time: item.time ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  editSceneVisible.value = true
}
async function saveScene() {
  if (!editSceneForm.value?.id) return; editSceneSaving.value = true
  try {
    await sceneLibraryAPI.update(editSceneForm.value.id, { location: editSceneForm.value.location, time: editSceneForm.value.time || null, category: editSceneForm.value.category || null, description: editSceneForm.value.description || null, tags: editSceneForm.value.tags || null, image_url: editSceneForm.value.image_url || null, local_path: editSceneForm.value.local_path ?? null })
    ElMessage.success('Đã lưu'); editSceneVisible.value = false; loadSceneList()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') } finally { editSceneSaving.value = false }
}
async function deleteScene(item) {
  const n = (item.location || item.time || 'Chưa đặt tên').slice(0, 20)
  try { await ElMessageBox.confirm(`Xác nhận xoá “${n}”?`, 'Xác nhận xoá', { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' }) } catch { return }
  try { await sceneLibraryAPI.delete(item.id); ElMessage.success('Đã xoá'); loadSceneList() } catch (e) { ElMessage.error(e.message || 'Xoá thất bại') }
}

// Đạo cụ
const propList = ref([]), propLoading = ref(false)
async function loadPropList() {
  propLoading.value = true
  try {
    const res = await propLibraryAPI.list({ drama_id: dramaId, page: 1, page_size: 100 })
    propList.value = res?.items ?? []
  } catch { propList.value = [] } finally { propLoading.value = false }
}
const editPropVisible = ref(false), editPropForm = ref(null), editPropSaving = ref(false)
function openEditProp(item) {
  editPropForm.value = { id: item.id, name: item.name ?? '', category: item.category ?? '', description: item.description ?? '', tags: item.tags ?? '', image_url: item.image_url ?? '', local_path: item.local_path ?? null, imgUploading: false, imgGenerating: false }
  editPropVisible.value = true
}
async function saveProp() {
  if (!editPropForm.value?.id) return; editPropSaving.value = true
  try {
    await propLibraryAPI.update(editPropForm.value.id, { name: editPropForm.value.name, category: editPropForm.value.category || null, description: editPropForm.value.description || null, tags: editPropForm.value.tags || null, image_url: editPropForm.value.image_url || null, local_path: editPropForm.value.local_path ?? null })
    ElMessage.success('Đã lưu'); editPropVisible.value = false; loadPropList()
  } catch (e) { ElMessage.error(e.message || 'Lưu thất bại') } finally { editPropSaving.value = false }
}
async function deleteProp(item) {
  try { await ElMessageBox.confirm(`Xác nhận xoá “${(item.name || 'Chưa đặt tên').slice(0, 20)}”?`, 'Xác nhận xoá', { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' }) } catch { return }
  try { await propLibraryAPI.delete(item.id); ElMessage.success('Đã xoá'); loadPropList() } catch (e) { ElMessage.error(e.message || 'Xoá thất bại') }
}

// ---------- Nhập từ kho tư liệu ----------
const importList = ref([])
const importLoading = ref(false)
const importPage = ref(1)
const importPageSize = ref(20)
const importTotal = ref(0)
const importKw = ref('')
const importingId = ref(null)
let importKwTimer = null

async function loadImportList() {
  importLoading.value = true
  try {
    const api = KINDS[activeResTab.value].api
    // Không truyền drama_id để lấy kho tư liệu toàn cục (mọi bản ghi)
    const res = await api.list({ page: importPage.value, page_size: importPageSize.value, keyword: importKw.value || undefined, global: 1 })
    importList.value = res?.items ?? []
    importTotal.value = res?.pagination?.total ?? res?.total ?? 0
  } catch { importList.value = [] } finally { importLoading.value = false }
}

function onImportKwInput() {
  if (importKwTimer) clearTimeout(importKwTimer)
  importKwTimer = setTimeout(() => { importPage.value = 1; loadImportList() }, 300)
}

const KINDS = {
  char: { field: 'characters', dramaApi: characterAPI, api: characterLibraryAPI, list: charList, loading: charLoading, load: loadCharList, editDrama: openEditDramaChar, editLib: openEditChar, remove: deleteChar },
  scene: { field: 'scenes', dramaApi: sceneAPI, api: sceneLibraryAPI, list: sceneList, loading: sceneLoading, load: loadSceneList, editDrama: openEditDramaScene, editLib: openEditScene, remove: deleteScene },
  prop: { field: 'props', dramaApi: propAPI, api: propLibraryAPI, list: propList, loading: propLoading, load: loadPropList, editDrama: openEditDramaProp, editLib: openEditProp, remove: deleteProp },
}
const currentKind = computed(() => KINDS[activeResTab.value])
const allFilmRows = computed(() => filmItems(activeResTab.value, drama.value?.[currentKind.value.field], currentKind.value.list.value))
const filmRows = computed(() => filterResources(allFilmRows.value, resKw.value))
const libLoading = computed(() => currentKind.value.loading.value)
const inFilm = (item) => hasSameItem(activeResTab.value, allFilmRows.value.map((r) => r.item), item)
const editRow = (row) => currentKind.value[row.source === 'lib' ? 'editLib' : 'editDrama'](row.item)

async function deleteRow(row) {
  if (row.source === 'lib') return currentKind.value.remove(row.item)
  const kind = currentKind.value
  const name = (row.item.name || row.item.location || 'Chưa đặt tên').slice(0, 40)
  try {
    await ElMessageBox.confirm(`Xoá “${name}” khỏi phim này, kể cả ở các tập đang dùng? Kho tư liệu không bị ảnh hưởng.`, 'Xác nhận xoá', { type: 'warning', confirmButtonText: 'Xoá', cancelButtonText: 'Huỷ' })
  } catch { return }
  try {
    // Bản cùng tên trong thư viện của phim cũng xoá, nếu không nó sẽ hiện lại
    for (const copy of sameItems(activeResTab.value, kind.list.value, row.item)) await kind.api.delete(copy.id)
    await kind.dramaApi.delete(row.item.id)
    ElMessage.success('Đã xoá')
  } catch (e) {
    ElMessage.error(e.message || 'Xoá thất bại')
  }
  await Promise.all([loadDrama(), kind.load()])
}

async function doImport(item) {
  const kind = currentKind.value
  importingId.value = item.id
  try {
    await kind.api.create(importPayload(item, dramaId))
    await kind.load()
    ElMessage.success('Đã nhập vào kho phim')
  } catch (e) {
    ElMessage.error(e.message || 'Nhập thất bại')
  } finally {
    importingId.value = null
  }
}

watch(activeResTab, () => {
  resKw.value = ''
  importKw.value = ''
  importPage.value = 1
  importList.value = []
  currentKind.value.load()
  loadImportList()
})

function onAgentChanged(event) {
  if (Number(event.detail?.dramaId) !== dramaId) return
  loadDrama()
  loadCharList()
  loadSceneList()
}

onMounted(() => {
  window.addEventListener('lmd-agent-changed', onAgentChanged)
  loadDrama()
  loadCharList()
  loadImportList()
  if (route.query.importBatch) {
    setTimeout(() => {
      episodeBatchImportDialogRef.value?.openDialog?.()
    }, 0)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('lmd-agent-changed', onAgentChanged)
  useAgentContext().clear()
})
</script>

<style scoped>
.drama-detail {
  min-height: 100vh;
  background: var(--bg-inner);
  background-image:
    none;
  color: var(--text-primary);
}
.header {
  background: var(--bg-inner);
  border-bottom: 2px solid var(--ink-line);
  padding: 10px 24px;
  position: sticky;
  top: 0;
  z-index: 100;
  box-shadow: none;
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
.header-inner { max-width: min(1200px, 96vw); margin: 0 auto; display: flex; align-items: center; gap: 16px; }
.breadcrumb-sep {
  color: var(--text-muted);
  font-size: 1rem;
  font-weight: 300;
  flex-shrink: 0;
  user-select: none;
}
.page-title {
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--text-muted);
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border: 1px solid var(--border-color);
  border-radius: 3px;
  padding: 3px 10px;
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.btn-back-list {
  flex-shrink: 0;
}
.header-actions { margin-left: auto; display: flex; gap: 8px; flex-shrink: 0; }
.main { max-width: min(1200px, 96vw); margin: 0 auto; padding: 24px 16px 48px; display: flex; flex-direction: column; gap: 20px; }
.section.card {
  background: var(--bg-card);
  border: 1px solid var(--border-muted);
  border-radius: 3px;
  padding: 20px 24px;
  box-shadow: none;
  transition: box-shadow 0.3s, border-color 0.3s;
}
.section.card:hover {
  border-color: color-mix(in srgb, var(--info) 30%, transparent);
  box-shadow: none;
}
.section-title { font-size: 1rem; font-weight: 600; color: var(--text-bright); margin-bottom: 16px; }
.section-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.section-header .section-title { margin-bottom: 0; }
.section-count { color: var(--text-subtle); font-size: 0.85rem; }
.info-form { max-width: 100%; }
.empty-tip { color: var(--text-subtle); text-align: center; padding: 32px; }

/* Thẻ tập */
.episode-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
.episode-card {
  background: var(--bg-card);
  border: 1px solid var(--border-muted);
  border-radius: 3px;
  padding: 16px;
  cursor: pointer;
  transition: border-color 0.25s, transform 0.2s, box-shadow 0.25s, background 0.2s;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.episode-card::before {
  content: '';
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--info) 8%, transparent);
  opacity: 0;
  transition: opacity 0.25s;
}
.episode-card:hover {
  border-color: color-mix(in srgb, var(--info) 50%, transparent);
  background: var(--bg-hover);
  transform: translateY(-3px);
  box-shadow: none;
}
.episode-card:hover::before { opacity: 1; }
.episode-card:hover .episode-enter {
  color: var(--el-color-primary);
  opacity: 1;
}
.episode-card:hover .episode-enter-icon {
  transform: translateX(3px);
}
.episode-enter {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border-color);
  font-size: 0.78rem;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 4px;
  transition: color 0.2s, opacity 0.2s;
}
.episode-enter-icon {
  font-size: 0.85rem;
  transition: transform 0.2s;
}
.episode-card-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.episode-num { font-size: 0.8rem; color: var(--text-subtle); }
.episode-title { font-weight: 500; color: var(--text-bright); margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.episode-preview { font-size: 0.78rem; color: var(--text-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 8px; }
.episode-stats { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ep-stat { font-size: 0.72rem; color: var(--text-subtle); }
.ep-stat-num { color: var(--info); font-weight: 600; }
.ep-stat--status { padding: 1px 7px; border-radius: 3px; font-size: 0.7rem; }
.ep-status--draft { background: color-mix(in srgb, var(--text-muted) 15%, transparent); color: var(--text-muted); }
.ep-status--processing { background: color-mix(in srgb, var(--warn) 12%, transparent); color: var(--warn); }
.ep-status--completed { background: color-mix(in srgb, var(--ok) 12%, transparent); color: var(--ok); }
.ep-status--failed { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }

/* Kho tài nguyên: hai cột kho phim và kho tư liệu */
.res-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 12px 0; }
.res-col { min-width: 0; }
.res-col .library-list { max-height: none; overflow: visible; justify-content: flex-start; }
.res-col + .res-col { border-left: 1px solid var(--border-color); padding-left: 16px; }
.res-col-title { font-size: 14px; font-weight: 600; color: var(--text-primary); margin-bottom: 8px; }
.res-col-title span { font-size: 12px; font-weight: 400; color: var(--text-muted); margin-left: 6px; }
@media (max-width: 900px) {
  .res-cols { grid-template-columns: 1fr; }
  .res-col + .res-col { border-left: 0; padding-left: 0; }
}
.library-toolbar { margin-bottom: 12px; display: flex; align-items: center; gap: 10px; }
.import-tip { font-size: 0.8rem; color: var(--text-subtle); }
.import-list { max-height: 480px; }
.library-list { min-height: 120px; display: flex; flex-direction: column; gap: 10px; max-height: 400px; overflow-y: auto; }
.library-item { display: flex; gap: 12px; padding: 10px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 3px; }
.library-item-cover { width: 72px; height: 72px; flex-shrink: 0; border-radius: 3px; overflow: hidden; background: var(--bg-hover); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.library-item-cover img { width: 100%; height: 100%; object-fit: cover; }
.library-placeholder { font-size: 0.8rem; color: var(--text-subtle); }
.library-item-info { flex: 1; min-width: 0; }
.library-item-name { font-weight: 500; color: var(--text-bright); margin-bottom: 4px; }
.library-item-desc { font-size: 0.85rem; color: var(--text-muted); margin-bottom: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.library-item-actions { display: flex; gap: 8px; }
.library-empty { text-align: center; color: var(--text-subtle); padding: 40px 20px; }
.library-pagination { margin-top: 12px; display: flex; justify-content: center; }

/* ——— Thanh Tab kiểu trình soạn thảo ——— */
.res-section { padding-bottom: 0 !important; }
.res-tabbar {
  display: flex;
  align-items: center;
  gap: 0;
  border-bottom: 1px solid var(--border-color);
  padding: 0;
  overflow-x: auto;
  scrollbar-width: none;
  margin: -4px -20px 0;
  padding-left: 20px;
}
.res-tabbar::-webkit-scrollbar { display: none; }
.res-tab-spacer {
  flex: 1;
  min-width: 40px;
}
.res-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 9px 16px 8px;
  font-size: 13px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
  flex-shrink: 0;
  outline: none;
}
.res-tab::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: transparent;
  transition: background 0.15s;
}
.res-tab:first-child { padding-left: 0; }
.res-tab:hover { color: var(--text-primary); background: var(--bg-inner); }
.res-tab.active { color: var(--info); font-size: 14px; font-weight: 600; }
.res-tab.active::after { background: var(--accent); }

/* Danh sách tài nguyên sản xuất của phim */
.drama-res-list { display: flex; flex-wrap: wrap; gap: 12px; padding: 4px 0 8px; }
.drama-res-item { display: flex; gap: 12px; width: calc(50% - 6px); background: var(--bg-inner); border: 1px solid var(--border-color); border-radius: 3px; padding: 10px; box-sizing: border-box; }
.drama-res-cover { width: 72px; height: 72px; border-radius: 3px; overflow: hidden; flex-shrink: 0; cursor: zoom-in; background: var(--bg-page); display: flex; align-items: center; justify-content: center; }
.drama-res-cover img { width: 100%; height: 100%; object-fit: cover; }
.drama-res-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.drama-res-name { font-size: 14px; font-weight: 600; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.drama-res-meta { display: flex; gap: 4px; flex-wrap: wrap; }
.drama-res-desc { font-size: 12px; color: var(--text-muted); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.drama-res-actions { margin-top: 6px; }

/* Vùng ảnh trong hộp thoại sửa */
.lib-img-editor { display: flex; align-items: center; gap: 14px; }
.lib-img-thumb { width: 88px; height: 88px; border-radius: 3px; overflow: hidden; cursor: zoom-in; background: var(--bg-inner); border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.lib-img-thumb img { width: 100%; height: 100%; object-fit: cover; }
.lib-img-empty { color: var(--text-subtle); font-size: 26px; }
.lib-img-btns { display: flex; flex-direction: column; gap: 8px; }

/* Xem trước ảnh */
.image-preview-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.85); display: flex; align-items: center; justify-content: center; z-index: 9999; cursor: zoom-out; }
.image-preview-img { max-width: 90vw; max-height: 90vh; border-radius: 3px; object-fit: contain; }

/* Nút đổi giao diện */
.btn-theme {
  transition: all 0.2s;
}

/* Đầu trang gọn, không tràn ở màn hẹp */
.drama-detail { --el-text-color-placeholder: var(--text-subtle); }
.header-inner { gap: 10px; min-width: 0; }
.logo, .breadcrumb-sep { flex-shrink: 0; }
.page-title { min-width: 0; }
.btn-back-list, .header-actions .el-button { margin: 0; }
.header-actions { align-items: center; }
.info-form :deep(.el-form-item__label) { font-weight: 500; }
@media (max-width: 600px) {
  .header .logo, .header .breadcrumb-sep { display: none; }
}
</style>
