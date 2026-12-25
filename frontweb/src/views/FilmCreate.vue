<template>
  <div class="film-create" :class="{ 'sidebar-collapsed': navCollapsed }">
    <!-- Thanh trên -->
    <header class="header">
      <div class="header-inner">
        <h1 class="logo" @click="goList">
          <span class="logo-main">Video Bán Hàng</span>
        </h1>
        <span class="breadcrumb-sep">›</span>
        <span class="page-title">{{ dramaId ? (store.drama?.title || 'Dự án') : 'Truyện mới' }}</span>
        <el-select
          v-if="dramaId"
          v-model="selectedEpisodeId"
          class="header-episode-select"
          placeholder="Chọn tập"
          clearable
          size="small"
          style="width: 130px"
          @change="onEpisodeSelect"
        >
          <el-option
            v-for="ep in (store.drama?.episodes || [])"
            :key="ep.id"
            :label="ep.title || 'Tập ' + (ep.episode_number || 0)"
            :value="ep.id"
          />
        </el-select>
        <div class="header-actions">
          <el-button v-if="dramaId" text class="btn-back-drama" title="Về phim" aria-label="Về phim" @click="router.push('/drama/' + dramaId)">
            <el-icon><ArrowLeft /></el-icon><span class="btn-label">Về phim</span>
          </el-button>
          <el-button v-if="dramaId" text class="btn-canvas-mode" title="Chế độ canvas" aria-label="Chế độ canvas" @click="goCanvasMode">
            <el-icon><Grid /></el-icon><span class="btn-label">Chế độ canvas</span>
          </el-button>
          <el-button text class="btn-theme" :title="isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'" @click="toggleTheme">
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon><span class="btn-label">{{ isDark ? 'Sáng' : 'Tối' }}</span>
          </el-button>
          <el-button class="btn-ai-config" title="Cấu hình AI" aria-label="Cấu hình AI" @click="showAiConfigDialog = true">
            <el-icon><Setting /></el-icon><span class="btn-label">Cấu hình AI</span>
          </el-button>
        </div>
      </div>
    </header>

    <!-- Thanh bên cố định bên trái -->
    <nav class="quick-nav" :class="{ collapsed: navCollapsed }" aria-label="Điều hướng nhanh">
      <div class="nav-sidebar-header">
        <span v-if="!navCollapsed" class="nav-sidebar-title">Điều hướng</span>
        <div class="nav-toggle" :title="navCollapsed ? 'Mở điều hướng' : 'Thu điều hướng'" @click="toggleNav()">
          <el-icon><Expand v-if="navCollapsed" /><Fold v-else /></el-icon>
        </div>
      </div>

      <!-- Danh sách bước -->
      <div class="nav-steps">
        <div
          v-for="(step, idx) in navSteps"
          :key="step.key"
          class="nav-step"
          :class="['status-' + step.status]"
          @click="scrollToAnchor(step.anchor)"
        >
          <!-- Đường nối bên trái -->
          <div class="step-connector-wrap">
            <div v-if="idx > 0" class="step-line step-line-top" :class="{ filled: navSteps[idx - 1].status === 'done' }" />
            <div
              class="step-dot"
              :class="['dot-' + step.status]"
            >
              <el-icon v-if="step.status === 'done'" class="dot-icon"><Check /></el-icon>
              <el-icon v-else-if="step.status === 'generating'" class="dot-icon spin"><Loading /></el-icon>
              <span v-else class="dot-num">{{ idx + 1 }}</span>
            </div>
            <div v-if="idx < navSteps.length - 1" class="step-line step-line-bottom" :class="{ filled: step.status === 'done' }" />
          </div>

          <!-- Chữ + huy hiệu trạng thái bên phải -->
          <div class="step-body">
            <span class="step-label">{{ step.label }}</span>
            <span v-if="step.count > 0 && step.status !== 'done'" class="step-count">{{ step.count }}</span>
            <span v-if="step.status === 'partial'" class="step-badge partial-badge" :title="step.count ? `Còn ${step.count} mục chưa có ảnh` : 'Hoàn thành một phần'">
              <el-icon><WarningFilled /></el-icon>
            </span>
            <span v-else-if="step.status === 'generating'" class="step-badge gen-badge" title="Đang tạo">
              <el-icon class="spin"><Loading /></el-icon>
            </span>
          </div>
        </div>
      </div>

      <!-- Danh sách con phân cảnh -->
      <div v-if="!navCollapsed && storyboards.length > 0" class="nav-group">
        <div class="nav-sub-toggle" @click="storyboardMenuExpanded = !storyboardMenuExpanded">
          <el-icon><Minus v-if="storyboardMenuExpanded" /><Plus v-else /></el-icon>
          <span>Danh sách phân cảnh</span>
        </div>
        <div v-show="storyboardMenuExpanded" class="nav-sub-list">
          <template v-for="(sb, i) in storyboards" :key="sb.id">
            <!-- Dòng tiêu đề đoạn -->
            <div
              v-if="sb.segment_title && (i === 0 || sb.segment_index !== storyboards[i - 1].segment_index)"
              class="nav-segment-label"
            >
              <span class="nav-segment-dot" />
              {{ sb.segment_title }}
            </div>
            <div
              class="nav-sub-item"
              :title="sb.title || 'Phân cảnh ' + (i + 1)"
              @click="scrollToStoryboard(sb.id)"
            >
              {{ i + 1 }}. {{ sb.title || 'Phân cảnh' }}
            </div>
          </template>
        </div>
      </div>

      <!-- Bảng tác vụ hiện tại -->
      <div v-if="allActiveTaskItems.length > 0" class="atp-panel">
        <!-- Thu gọn: chỉ hiện chấm xoay và số lượng -->
        <div v-if="navCollapsed" class="atp-collapsed-badge" :title="allActiveTaskLabels.join('\n')">
          <span class="atp-spin-dot" />
          <span class="atp-collapsed-count">{{ allActiveTaskItems.length }}</span>
        </div>
        <!-- Mở rộng: tiêu đề + danh sách tác vụ -->
        <template v-else>
          <div class="atp-header">
            <span class="atp-spin-dot" />
            <span class="atp-title">Đang chạy</span>
            <span class="atp-count-badge">{{ allActiveTaskItems.length }}</span>
          </div>
          <div class="atp-list">
            <div
              v-for="item in allActiveTaskItems.slice(0, 8)"
              :key="item.id"
              class="atp-item"
            >
              <span class="atp-item-dot" />
              <el-tooltip :content="item.label" placement="right" :show-after="300" :enterable="false">
                <span class="atp-item-label">{{ item.label }}</span>
              </el-tooltip>
              <button
                type="button"
                class="atp-item-close"
                title="Huỷ tác vụ"
                aria-label="Huỷ tác vụ"
                @click.stop="cancelActiveTask(item)"
              >
                <el-icon :size="12"><Close /></el-icon>
              </button>
            </div>
            <el-tooltip
              v-if="allActiveTaskItems.length > 8"
              :content="allActiveTaskItems.slice(8).map((t) => t.label).join('\n')"
              placement="right"
              :show-after="200"
            >
              <div class="atp-more">
                Còn {{ allActiveTaskItems.length - 8 }} tác vụ...
              </div>
            </el-tooltip>
          </div>
        </template>
      </div>
    </nav>

    <main class="main">
      <!-- Dùng để tải ảnh nhân vật/đạo cụ/bối cảnh, đặt một bản ở ngoài tránh v-for biến ref thành mảng -->
      <input
        ref="resourceImageFileInput"
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        style="display: none"
        @change="onResourceImageFileChange"
      />
      <!-- Dùng để tải ảnh phân cảnh, đặt một bản ở ngoài tránh v-for biến ref thành mảng -->
      <input
        ref="sbImageFileInput"
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        style="display: none"
        @change="onSbImageFileChange"
      />
      <!-- Bàn làm việc kịch bản: một thẻ + tab (sáng tác / chọn) -->
      <section class="section card script-workbench-unified">
        <el-tabs v-model="scriptWorkbenchMode" class="script-workbench-tabs">
          <el-tab-pane label="Sáng tác kịch bản" name="create">
            <div class="script-pane-inner">
              <div class="script-sub-block">
                <h2 class="section-title">Tạo truyện</h2>
                <p class="section-desc">Nhập tóm tắt truyện để AI viết thành kịch bản hoàn chỉnh, hoặc nhập thẳng các chương tiểu thuyết</p>
                <el-input
                  v-model="storyInput"
                  type="textarea"
                  :rows="4"
                  placeholder="Ví dụ: một cô gái gặp con cáo biết nói trong rừng, cùng đi tìm viên đá quý thất lạc..."
                  class="story-textarea"
                />
                <div class="row gap" style="margin-top: 10px; flex-wrap: wrap;">
                  <el-select v-model="storyStyle" placeholder="Phong cách truyện" clearable style="width: 180px" @change="() => saveProjectSettings(false)">
                    <el-option label="Hiện đại" value="modern" />
                    <el-option label="Cổ phong" value="ancient" />
                    <el-option label="Giả tưởng" value="fantasy" />
                    <el-option label="Đời thường" value="daily" />
                  </el-select>
                  <el-select v-model="storyType" placeholder="Thể loại kịch bản" clearable style="width: 180px" @change="() => saveProjectSettings(false)">
                    <el-option label="Chính kịch" value="drama" />
                    <el-option label="Hài" value="comedy" />
                    <el-option label="Phiêu lưu" value="adventure" />
                  </el-select>
                  <div style="display:flex;align-items:center;gap:6px;font-size:13px">
                    <span>Số tập</span>
                    <el-input-number
                      v-model="storyEpisodeCount"
                      :min="1"
                      :step="1"
                      :precision="0"
                      controls-position="right"
                      style="width: 100px"
                    />
                  </div>
                  <el-button type="primary" :loading="isStoryGenRunning" @click="onGenerateStory">
                    Tạo kịch bản
                  </el-button>
                  <el-button plain @click="showNovelImport = true">
                    <el-icon><DocumentAdd /></el-icon>
                    Nhập tiểu thuyết
                  </el-button>
                </div>
              </div>
              <div class="script-sub-divider" />
              <div id="anchor-script" class="script-sub-block">
                <h2 class="section-title">Kịch bản</h2>
                <div class="row gap" style="margin-bottom: 10px; flex-wrap: wrap;">
                  <el-select
                    v-model="selectedEpisodeId"
                    placeholder="Chọn tập"
                    clearable
                    style="width: 130px"
                    :disabled="!dramaId"
                    @change="onEpisodeSelect"
                  >
                    <el-option
                      v-for="ep in (store.drama?.episodes || [])"
                      :key="ep.id"
                      :label="ep.title || 'Tập ' + (ep.episode_number || 0)"
                      :value="ep.id"
                    />
                  </el-select>
                  <el-input v-model="scriptTitle" placeholder="Tiêu đề tập" style="width: 150px" />
                  <el-button v-if="dramaId" style="margin-left: auto" @click="onAddEpisode">
                    <el-icon><Plus /></el-icon>Thêm tập
                  </el-button>
                </div>
                <el-input
                  v-model="scriptContent"
                  type="textarea"
                  :rows="8"
                  placeholder="Nội dung kịch bản hiện ở đây, có thể sửa trực tiếp..."
                  class="story-textarea"
                />
                <div class="row gap" style="margin-top: 8px; flex-wrap: wrap;">
                  <el-button
                    :loading="scriptGenerating"
                    :disabled="!!dramaId && (store.drama?.episodes?.length > 0) && !currentEpisodeId"
                    @click="onGenerateScript"
                  >
                    Lưu tập này
                  </el-button>
                </div>
              </div>
            </div>
          </el-tab-pane>
          <el-tab-pane label="Chọn kịch bản" name="select">
            <p class="section-desc script-mode-hint">
              Chọn từ thư viện kịch bản chỉ ghi “tóm tắt truyện” và “nội dung kịch bản các tập” vào dự án hiện tại, không nhập nhân vật, phân cảnh, ảnh hay video.
            </p>
            <el-button type="primary" @click="openSelectScriptDialog">
              <el-icon><Document /></el-icon>
              Chọn từ kịch bản đã có…
            </el-button>
            <div v-if="dramaId && (store.drama?.episodes?.length || storyInput)" class="script-preview-wrap">
              <h3 class="preview-block-title">Tóm tắt truyện</h3>
              <el-input
                :model-value="storyInput"
                type="textarea"
                :rows="3"
                readonly
                class="story-textarea"
              />
              <template v-if="(store.drama?.episodes || []).length > 1">
                <h3 class="preview-block-title">Kịch bản theo tập</h3>
                <el-tabs v-model="selectPreviewEpisodeId" class="preview-ep-tabs">
                  <el-tab-pane
                    v-for="ep in (store.drama?.episodes || [])"
                    :key="ep.id"
                    :label="ep.title || ('Tập ' + (ep.episode_number || 0))"
                    :name="String(ep.id)"
                  >
                    <el-input
                      :model-value="ep.script_content || ''"
                      type="textarea"
                      :rows="12"
                      readonly
                      class="story-textarea"
                    />
                  </el-tab-pane>
                </el-tabs>
              </template>
              <template v-else>
                <h3 class="preview-block-title">Nội dung kịch bản</h3>
                <el-input
                  :model-value="scriptContent"
                  type="textarea"
                  :rows="12"
                  readonly
                  class="story-textarea"
                />
              </template>
              <div class="preview-actions">
                <el-button type="primary" plain @click="scriptWorkbenchMode = 'create'">Chuyển sang Sáng tác kịch bản để sửa</el-button>
              </div>
            </div>
            <p v-else class="script-select-empty">Chưa chọn kịch bản, hãy bấm nút phía trên</p>
          </el-tab-pane>
        </el-tabs>
      </section>

      <el-dialog
        v-model="showSelectScriptDialog"
        title="Nhập từ thư viện kịch bản"
        width="640px"
        destroy-on-close
        @open="loadSelectScriptList"
      >
        <div v-loading="selectScriptLoading || selectScriptImporting" class="select-script-list">
          <div
            v-for="d in selectableScriptDramas"
            :key="d.id"
            class="select-script-item"
            :class="{ disabled: selectScriptImporting }"
            @click="!selectScriptImporting && onPickScriptFromDialog(d.id)"
          >
            <div class="select-script-title">{{ d.title || 'Chưa đặt tên' }}</div>
            <div class="select-script-desc">{{ (d.description || 'Chưa có giới thiệu').slice(0, 200) }}{{ (d.description && d.description.length > 200) ? '…' : '' }}</div>
          </div>
          <div v-if="!selectScriptLoading && selectScriptDramas.length === 0" class="select-script-empty">Thư viện kịch bản trống, hãy tạo kịch bản ở “Quản lý kịch bản” trước</div>
          <div v-else-if="!selectScriptLoading && selectableScriptDramas.length === 0" class="select-script-empty">Không có kịch bản khác để nhập</div>
        </div>
      </el-dialog>

      <!-- Tạo toàn bộ quy trình một chạm -->
      <section class="section card pipeline-section">
        <div class="one-click-actions">
          <span class="one-click-label">🚀 Chạy toàn quy trình</span>
          <el-select v-model="projectAspectRatio" style="width: 130px" @change="() => saveProjectSettings(false)">
            <el-option label="16:9 ngang" value="16:9" />
            <el-option label="9:16 dọc" value="9:16" />
            <el-option label="3:4 dọc" value="3:4" />
            <el-option label="1:1 vuông" value="1:1" />
            <el-option label="4:3" value="4:3" />
            <el-option label="21:9 màn rộng" value="21:9" />
          </el-select>
          <el-select v-model="videoClipDuration" style="width: 105px" @change="() => saveProjectSettings(false)">
            <el-option label="4 giây/đoạn" :value="4" />
            <el-option label="5 giây/đoạn" :value="5" />
            <el-option label="8 giây/đoạn" :value="8" />
            <el-option label="10 giây/đoạn" :value="10" />
            <el-option label="12 giây/đoạn" :value="12" />
            <el-option label="15 giây/đoạn" :value="15" />
          </el-select>
          <el-select v-model="scriptLanguage" placeholder="Ngôn ngữ phân cảnh" clearable style="width: 105px">
            <el-option label="Tiếng Việt" value="zh" />
            <el-option label="Tiếng Anh" value="en" />
          </el-select>
          <StylePickerButton
            v-model="generationStyle"
            v-model:custom-prompt="customStylePrompt"
            :options="generationStyleOptions"
            @change="() => saveProjectSettings(true)"
          />
          <el-button
            type="primary"
            :loading="pipelineRunning && !pipelinePaused"
            :disabled="!currentEpisodeId || pipelineRunning"
            @click="startOneClickPipeline"
          >
            Làm video một chạm gồm ảnh và video
          </el-button>
          <el-button
            :loading="pipelineRunning && !pipelinePaused"
            :disabled="!currentEpisodeId || pipelineRunning"
            title="Chỉ trích nhân vật, bối cảnh, đạo cụ và tạo chữ phân cảnh, không tạo ảnh và video"
            @click="startTextFrameworkPipeline"
          >
            Tạo khung văn bản
          </el-button>
          <template v-if="pipelineRunning">
            <el-button v-if="!pipelinePaused" type="warning" @click="pipelinePaused = true">⏸ Tạm dừng</el-button>
            <el-button v-else type="success" @click="onPipelineResume">▶ Tiếp tục</el-button>
          </template>
        </div>
        <div v-if="pipelineRunning || pipelineErrorLog.length > 0" class="pipeline-status">
          <div v-if="pipelineCurrentStep" class="pipeline-current-step">
            <span v-if="pipelineStepIndex > 0" class="pipeline-step-badge">{{ pipelineStepIndex }}/{{ pipelineStepTotal }}</span>
            {{ pipelineCurrentStep.replace(/^\[(?:Bước) \d+\/\d+\] /, '') }}
          </div>
          <!-- Đếm ngược giữa các giai đoạn -->
          <div v-if="pipelineCountdown > 0" class="pipeline-countdown">
            <div class="pipeline-countdown-ring">
              <span class="pipeline-countdown-num">{{ pipelineCountdown }}</span>
              <span class="pipeline-countdown-unit">giây</span>
            </div>
            <div class="pipeline-countdown-body">
              <p class="pipeline-countdown-msg">{{ pipelineCountdownMsg }}</p>
              <div class="pipeline-countdown-actions">
                <el-button size="small" type="success" @click="skipPipelineCountdown">⚡ Bắt đầu giai đoạn tiếp ngay</el-button>
                <el-button v-if="!pipelinePaused" size="small" type="warning" @click="pipelinePaused = true">⏸ Tạm dừng đếm ngược</el-button>
                <span v-else class="pipeline-countdown-paused">Đã tạm dừng — bấm “Tiếp tục” ở góc trên bên phải để chạy tiếp</span>
              </div>
            </div>
          </div>
          <div v-if="pipelineActiveTasks.size > 0" class="pipeline-active-tasks">
            <span
              v-for="label in Array.from(pipelineActiveTasks)"
              :key="label"
              class="pipeline-task-chip"
            >
              <span class="pipeline-task-dot" />{{ label }}
            </span>
          </div>
          <div v-if="pipelineErrorLog.length > 0" class="pipeline-error-log">
            <div class="pipeline-error-title">Lỗi trong quá trình chạy:</div>
            <div v-for="(entry, idx) in pipelineErrorLog" :key="idx" class="pipeline-error-line">
              [{{ entry.step }}] {{ entry.message }}
            </div>
          </div>
        </div>
      </section>

      <!-- Quản lý tài nguyên: nhân vật / đạo cụ / bối cảnh -->
      <section class="section card resource-panel">
        <div class="collapse-header" @click="resourcePanelCollapsed = !resourcePanelCollapsed">
          <h2 class="section-title">Quản lý tài nguyên</h2>
          <el-icon class="collapse-icon"><ArrowUp v-if="!resourcePanelCollapsed" /><ArrowDown v-else /></el-icon>
        </div>
        <div v-show="!resourcePanelCollapsed" class="resource-panel-body">
          <!-- Tạo nhân vật -->
          <div id="anchor-characters" class="resource-block card">
            <div class="collapse-header resource-block-header" @click="charactersBlockCollapsed = !charactersBlockCollapsed">
              <h3 class="resource-block-title">Tạo nhân vật</h3>
              <el-icon class="collapse-icon"><ArrowUp v-if="!charactersBlockCollapsed" /><ArrowDown v-else /></el-icon>
            </div>
            <div v-show="!charactersBlockCollapsed" class="resource-block-body">
              <div class="asset-actions">
                <el-button type="primary" size="small" :loading="charactersGenerating" :disabled="!dramaId" @click="onGenerateCharacters">
                  Tự trích nhân vật từ kịch bản
                </el-button>
                <el-button size="small" :disabled="!dramaId" @click="openAddCharacter">Thêm nhân vật</el-button>
                <el-button size="small" @click="showCharLibrary = true">Thư viện nhân vật của phim</el-button>
              </div>
              <div class="asset-list asset-list-two">
                <div v-for="char in characters" :key="char.id" class="asset-item asset-item-left-right">
                  <div class="asset-info">
                    <div class="asset-name">
                      <span style="display:inline-flex;align-items:center;gap:4px;flex:1;min-width:0;overflow:hidden">
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{ char.name }}</span>
                        <el-tag v-if="char.role" size="small" effect="plain" :type="char.role === 'main' ? 'danger' : char.role === 'supporting' ? 'warning' : 'info'" style="flex-shrink:0;padding:0 5px;font-size:11px;height:18px;line-height:18px">{{ charRoleLabel(char.role) }}</el-tag>
                      </span>
                      <el-button type="danger" text size="small" class="btn-delete-icon" title="Xoá" @click="onDeleteCharacter(char)">
                        <el-icon><Delete /></el-icon>
                      </el-button>
                    </div>
                    <div class="asset-desc-full">{{ char.appearance || char.description || 'Chưa có mô tả' }}</div>
                    <div class="asset-btns">
                      <el-button size="small" @click="editCharacter(char)">Sửa</el-button>
                      <el-button size="small" :loading="addingCharToLibraryId === char.id" :disabled="!hasAssetImage(char)" @click="onAddCharacterToLibrary(char)">
                        Thêm vào kho phim
                      </el-button>
                      <el-button size="small" :loading="addingCharToMaterialId === char.id" :disabled="!hasAssetImage(char)" @click="onAddCharacterToMaterialLibrary(char)">
                        Thêm vào kho tư liệu
                      </el-button><el-button
                        size="small"
                        :type="char.seedance2_asset?.status === 'active' ? 'success' : 'warning'"
                        plain
                        :loading="sd2CertifyingId === char.id"
                        :disabled="!hasAssetImage(char)"
                        @click="onSd2PrimaryAction(char)"
                      >
                        {{ sd2ActionLabel(char) }}
                      </el-button>
                    </div>

                    <!-- Giọng tham chiếu Seedance 2.0 (chỉ có tác dụng với model này) -->
                    <div class="sd2-voice-row" style="margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <template v-if="char.seedance2_voice_asset?.status === 'active'">
                        <!-- Đã đặt giọng tham chiếu: hiện nghe thử + đổi -->
                        <el-button
                          size="small"
                          type="success"
                          plain
                          @click="playSd2Voice(char)"
                        >
                          <el-icon><VideoPlay /></el-icon>
                          <span style="margin-left:4px">Nghe thử</span>
                        </el-button>
                        <el-button
                          size="small"
                          type="primary"
                          plain
                          :loading="sd2VoiceUploadingId === char.id"
                          @click="onSd2VoiceReplace(char)"
                        >
                          Đổi
                        </el-button>
                        <span style="font-size:11px;color:var(--ok)">Đã đặt giọng</span>
                      </template>
                      <template v-else>
                        <el-button
                          size="small"
                          :type="char.seedance2_voice_asset?.status === 'stale' ? 'warning' : 'info'"
                          plain
                          :loading="sd2VoiceUploadingId === char.id"
                          @click="onSd2VoicePrimaryAction(char)"
                        >
                          {{ sd2VoiceActionLabel(char) }}
                        </el-button>
                        <span v-if="char.seedance2_voice_asset?.status === 'stale'" style="font-size:11px;color:var(--warn)">Cần làm mới</span>
                      </template>
                      <span style="font-size:10px;color:var(--text-muted)">Chỉ có tác dụng với mô hình Seedance 2.0</span>
                    </div>
                    <div v-if="getCharAffectedStoryboards(char.id).length" class="asset-storyboard-link">
                      <span class="asl-label">Phân cảnh bị ảnh hưởng:</span>
                      <span
                        v-for="sb in getCharAffectedStoryboards(char.id)"
                        :key="sb.id"
                        class="asl-chip"
                        title="Bấm để chuyển tới phân cảnh đó"
                        @click="scrollToStoryboard(sb.id)"
                      >#{{ sb.storyboard_number }}</span>
                      <span v-if="regenSbImagesForAsset.has('char-' + char.id) && regenSbImagesProgress['char-' + char.id]" class="asl-progress">
                        {{ regenSbImagesProgress['char-' + char.id].current }}/{{ regenSbImagesProgress['char-' + char.id].total }}
                      </span>
                      <el-button
                        size="small"
                        class="asl-regen-btn"
                        :loading="regenSbImagesForAsset.has('char-' + char.id)"
                        @click="onRegenAffectedSbImages('char-' + char.id, getCharAffectedStoryboards(char.id))"
                      >
                        <span v-if="!regenSbImagesForAsset.has('char-' + char.id)">↻ Tạo lại ảnh phân cảnh</span>
                      </el-button>
                    </div>
                  </div>
                  <div class="asset-cover-wrap">
                    <div
                      class="asset-cover"
                      :class="{ 'asset-cover--clickable': hasAssetImage(char), 'asset-cover--dragover': dragOverResourceKey === 'char-' + char.id }"
                      role="button"
                      tabindex="0"
                      @click="hasAssetImage(char) && openImagePreview(assetImageUrl(char))"
                      @dragover="onResourceDragOver($event, 'character', char.id)"
                      @dragleave="onResourceDragLeave($event, 'char-' + char.id)"
                      @drop="onResourceDrop($event, 'character', char.id)"
                    >
                      <img v-if="hasAssetImage(char)" :src="assetImageUrl(char)" class="cover-img" alt="" />
                      <div v-else-if="char.error_msg || char.errorMsg" class="cover-placeholder error" :title="char.error_msg || char.errorMsg">{{ char.error_msg || char.errorMsg }}</div>
                      <div v-else class="cover-placeholder">Chưa có ảnh</div>
                      <div v-if="dragOverResourceKey === 'char-' + char.id" class="asset-cover-drop-hint">Thả để tải lên</div>
                    </div>
                    <!-- Dải ảnh tham chiếu phụ -->
                    <div v-if="parseExtraImages(char).length" class="extra-images-strip">
                      <div v-for="ep in parseExtraImages(char)" :key="ep" class="extra-thumb" :title="'Bấm để đặt làm ảnh chính (rê góc trên trái để phóng to)'">
                        <img :src="localPathToUrl(ep)" alt="" @click="onSetPrimaryImage('character', char, ep)" />
                        <button class="thumb-preview-btn" title="Phóng to" @click.stop="openImagePreview(localPathToUrl(ep))">
                          <el-icon :size="10"><ZoomIn /></el-icon>
                        </button>
                        <button class="extra-thumb-remove" title="Gỡ" @click.stop="onRemoveExtraImage('character', char, ep)">×</button>
                      </div>
                    </div>
                    <div class="asset-cover-actions">
                      <el-button type="primary" size="small" :loading="generatingCharIds.has(char.id)" @click="onGenerateCharacterImage(char)">
                        <el-icon v-if="!generatingCharIds.has(char.id)"><MagicStick /></el-icon>
                        AI tạo
                      </el-button>
                      <el-button size="small" :loading="uploadingResourceId === 'char-' + char.id" @click="onUploadResourceClick('character', char.id)">
                        <el-icon v-if="uploadingResourceId !== 'char-' + char.id"><Upload /></el-icon>
                        Tải lên
                      </el-button>
                      <el-button size="small" title="Lấy ảnh có sẵn trong phim hoặc trong kho tư liệu" @click="openImagePicker('character', char)">
                        Từ kho
                      </el-button>
                    </div>
                  </div>
                </div>
                <div v-if="characters.length === 0" class="empty-tip">Chưa có nhân vật, hãy “AI tạo nhân vật” hoặc lưu kịch bản ở bước trước rồi trích</div>
              </div>
            </div>
          </div>

          <!-- Tạo đạo cụ -->
          <div id="anchor-props" class="resource-block card">
            <div class="collapse-header resource-block-header" @click="propsBlockCollapsed = !propsBlockCollapsed">
              <h3 class="resource-block-title">Tạo đạo cụ</h3>
              <el-icon class="collapse-icon"><ArrowUp v-if="!propsBlockCollapsed" /><ArrowDown v-else /></el-icon>
            </div>
            <div v-show="!propsBlockCollapsed" class="resource-block-body">
              <div class="asset-actions">
                <el-button type="primary" size="small" :loading="propsExtracting" :disabled="!currentEpisodeId" @click="onExtractProps">Trích đạo cụ từ kịch bản</el-button>
                <el-button size="small" :disabled="!dramaId" @click="showAddProp = true">Thêm đạo cụ</el-button>
                <el-button size="small" @click="showPropLibrary = true">Thư viện đạo cụ của phim</el-button>
              </div>
              <div class="prop-gen-mode" style="margin: 8px 0; font-size: 13px;">
                <el-checkbox v-model="propUseQuadGrid">Tạo đạo cụ bốn góc nhìn (mặc định một ảnh, nền trơn liền mạch)</el-checkbox>
              </div>
              <div class="asset-list asset-list-two">
                <div v-for="prop in props" :key="prop.id" class="asset-item asset-item-left-right">
                  <div class="asset-info">
                    <div class="asset-name">
                      <span>{{ prop.name }}</span>
                      <el-button type="danger" text size="small" class="btn-delete-icon" title="Xoá" @click="onDeleteProp(prop)">
                        <el-icon><Delete /></el-icon>
                      </el-button>
                    </div>
                    <div class="asset-desc-full">{{ prop.description || prop.prompt || 'Chưa có mô tả' }}</div>
                    <div class="asset-btns">
                      <el-button size="small" @click="editProp(prop)">Sửa</el-button>
                      <el-button size="small" :loading="addingPropToLibraryId === prop.id" :disabled="!hasAssetImage(prop)" @click="onAddPropToLibrary(prop)">
                        Thêm vào kho phim
                      </el-button>
                      <el-button size="small" :loading="addingPropToMaterialId === prop.id" :disabled="!hasAssetImage(prop)" @click="onAddPropToMaterialLibrary(prop)">
                        Thêm vào kho tư liệu
                      </el-button></div>
                    <div v-if="getPropAffectedStoryboards(prop.id).length" class="asset-storyboard-link">
                      <span class="asl-label">Phân cảnh bị ảnh hưởng:</span>
                      <span
                        v-for="sb in getPropAffectedStoryboards(prop.id)"
                        :key="sb.id"
                        class="asl-chip"
                        title="Bấm để chuyển tới phân cảnh đó"
                        @click="scrollToStoryboard(sb.id)"
                      >#{{ sb.storyboard_number }}</span>
                      <span v-if="regenSbImagesForAsset.has('prop-' + prop.id) && regenSbImagesProgress['prop-' + prop.id]" class="asl-progress">
                        {{ regenSbImagesProgress['prop-' + prop.id].current }}/{{ regenSbImagesProgress['prop-' + prop.id].total }}
                      </span>
                      <el-button
                        size="small"
                        class="asl-regen-btn"
                        :loading="regenSbImagesForAsset.has('prop-' + prop.id)"
                        @click="onRegenAffectedSbImages('prop-' + prop.id, getPropAffectedStoryboards(prop.id))"
                      >
                        <span v-if="!regenSbImagesForAsset.has('prop-' + prop.id)">↻ Tạo lại ảnh phân cảnh</span>
                      </el-button>
                    </div>
                  </div>
                  <div class="asset-cover-wrap">
                    <div
                      class="asset-cover"
                      :class="{ 'asset-cover--clickable': hasAssetImage(prop), 'asset-cover--dragover': dragOverResourceKey === 'prop-' + prop.id }"
                      role="button"
                      tabindex="0"
                      @click="hasAssetImage(prop) && openImagePreview(assetImageUrl(prop))"
                      @dragover="onResourceDragOver($event, 'prop', prop.id)"
                      @dragleave="onResourceDragLeave($event, 'prop-' + prop.id)"
                      @drop="onResourceDrop($event, 'prop', prop.id)"
                    >
                      <img v-if="hasAssetImage(prop)" :src="assetImageUrl(prop)" class="cover-img" alt="" />
                      <div v-else-if="prop.error_msg || prop.errorMsg" class="cover-placeholder error" :title="prop.error_msg || prop.errorMsg">{{ prop.error_msg || prop.errorMsg }}</div>
                      <div v-else class="cover-placeholder">Chưa có ảnh</div>
                      <div v-if="dragOverResourceKey === 'prop-' + prop.id" class="asset-cover-drop-hint">Thả để tải lên</div>
                    </div>
                    <div v-if="parseExtraImages(prop).length" class="extra-images-strip">
                      <div v-for="ep in parseExtraImages(prop)" :key="ep" class="extra-thumb" title="Bấm để đặt làm ảnh chính (rê góc trên trái để phóng to)">
                        <img :src="localPathToUrl(ep)" alt="" @click="onSetPrimaryImage('prop', prop, ep)" />
                        <button class="thumb-preview-btn" title="Phóng to" @click.stop="openImagePreview(localPathToUrl(ep))">
                          <el-icon :size="10"><ZoomIn /></el-icon>
                        </button>
                        <button class="extra-thumb-remove" title="Gỡ" @click.stop="onRemoveExtraImage('prop', prop, ep)">×</button>
                      </div>
                    </div>
                    <div class="asset-cover-actions">
                      <el-tooltip :content="propUseQuadGrid ? 'Đạo cụ bốn góc nhìn (trước/bên/sau/trên, nền trơn liền mạch)' : 'Đạo cụ một ảnh (nền trơn liền mạch)'" placement="top">
                        <el-button type="primary" size="small" :loading="generatingPropIds.has(prop.id)" @click="onGeneratePropImage(prop, propUseQuadGrid)">
                          <el-icon v-if="!generatingPropIds.has(prop.id)"><MagicStick /></el-icon>
                          AI tạo
                        </el-button>
                      </el-tooltip>
                      <el-button size="small" :loading="uploadingResourceId === 'prop-' + prop.id" @click="onUploadResourceClick('prop', prop.id)">
                        <el-icon v-if="uploadingResourceId !== 'prop-' + prop.id"><Upload /></el-icon>
                        Tải lên
                      </el-button>
                      <el-button size="small" title="Lấy ảnh có sẵn trong phim hoặc trong kho tư liệu" @click="openImagePicker('prop', prop)">
                        Từ kho
                      </el-button>
                    </div>
                  </div>
                </div>
                <div v-if="props.length === 0" class="empty-tip">Chưa có đạo cụ, có thể trích từ kịch bản hoặc thêm</div>
              </div>
            </div>
          </div>

          <!-- Tạo bối cảnh -->
          <div id="anchor-scenes" class="resource-block card">
            <div class="collapse-header resource-block-header" @click="scenesBlockCollapsed = !scenesBlockCollapsed">
              <h3 class="resource-block-title">Tạo bối cảnh</h3>
              <el-icon class="collapse-icon"><ArrowUp v-if="!scenesBlockCollapsed" /><ArrowDown v-else /></el-icon>
            </div>
            <div v-show="!scenesBlockCollapsed" class="resource-block-body">
              <div class="asset-actions">
                <el-button type="primary" size="small" :loading="scenesExtracting" :disabled="!currentEpisodeId" @click="onExtractScenes">
                  Trích bối cảnh từ kịch bản
                </el-button>
                <el-button size="small" :disabled="!dramaId" @click="openAddScene">Thêm bối cảnh</el-button>
                <el-button size="small" @click="showSceneLibrary = true">Thư viện bối cảnh của phim</el-button>
              </div>
              <div class="scene-gen-mode" style="margin: 8px 0; font-size: 13px;">
                <el-checkbox v-model="sceneUseQuadGrid">Tạo bối cảnh 4 ô (mặc định một ảnh)</el-checkbox>
              </div>
              <div class="asset-list asset-list-two">
                <div v-for="scene in scenes" :key="scene.id" class="asset-item asset-item-left-right">
                  <div class="asset-info">
                    <div class="asset-name">
                      <span>{{ scene.location }}</span>
                      <el-button type="danger" text size="small" class="btn-delete-icon" title="Xoá" @click="onDeleteScene(scene)">
                        <el-icon><Delete /></el-icon>
                      </el-button>
                    </div>
                    <div class="asset-desc-full">{{ scene.description || scene.prompt || scene.time || 'Chưa có mô tả' }}</div>
                    <div class="asset-btns">
                      <el-button size="small" @click="editScene(scene)">Sửa</el-button>
                      <el-button size="small" :loading="addingSceneToLibraryId === scene.id" :disabled="!hasAssetImage(scene)" @click="onAddSceneToLibrary(scene)">
                        Thêm vào kho phim
                      </el-button>
                      <el-button size="small" :loading="addingSceneToMaterialId === scene.id" :disabled="!hasAssetImage(scene)" @click="onAddSceneToMaterialLibrary(scene)">
                        Thêm vào kho tư liệu
                      </el-button></div>
                    <div v-if="getSceneAffectedStoryboards(scene.id).length" class="asset-storyboard-link">
                      <span class="asl-label">Phân cảnh bị ảnh hưởng:</span>
                      <span
                        v-for="sb in getSceneAffectedStoryboards(scene.id)"
                        :key="sb.id"
                        class="asl-chip"
                        title="Bấm để chuyển tới phân cảnh đó"
                        @click="scrollToStoryboard(sb.id)"
                      >#{{ sb.storyboard_number }}</span>
                      <span v-if="regenSbImagesForAsset.has('scene-' + scene.id) && regenSbImagesProgress['scene-' + scene.id]" class="asl-progress">
                        {{ regenSbImagesProgress['scene-' + scene.id].current }}/{{ regenSbImagesProgress['scene-' + scene.id].total }}
                      </span>
                      <el-button
                        size="small"
                        class="asl-regen-btn"
                        :loading="regenSbImagesForAsset.has('scene-' + scene.id)"
                        @click="onRegenAffectedSbImages('scene-' + scene.id, getSceneAffectedStoryboards(scene.id))"
                      >
                        <span v-if="!regenSbImagesForAsset.has('scene-' + scene.id)">↻ Tạo lại ảnh phân cảnh</span>
                      </el-button>
                    </div>
                  </div>
                  <div class="asset-cover-wrap">
                    <div
                      class="asset-cover"
                      :class="{ 'asset-cover--clickable': hasAssetImage(scene), 'asset-cover--dragover': dragOverResourceKey === 'scene-' + scene.id }"
                      role="button"
                      tabindex="0"
                      @click="hasAssetImage(scene) && openImagePreview(assetImageUrl(scene))"
                      @dragover="onResourceDragOver($event, 'scene', scene.id)"
                      @dragleave="onResourceDragLeave($event, 'scene-' + scene.id)"
                      @drop="onResourceDrop($event, 'scene', scene.id)"
                    >
                      <img v-if="hasAssetImage(scene)" :src="assetImageUrl(scene)" class="cover-img" alt="" />
                      <div v-else-if="scene.error_msg || scene.errorMsg" class="cover-placeholder error" :title="scene.error_msg || scene.errorMsg">{{ scene.error_msg || scene.errorMsg }}</div>
                      <div v-else class="cover-placeholder">Chưa có ảnh</div>
                      <div v-if="dragOverResourceKey === 'scene-' + scene.id" class="asset-cover-drop-hint">Thả để tải lên</div>
                    </div>
                    <div v-if="parseExtraImages(scene).length" class="extra-images-strip">
                      <div v-for="ep in parseExtraImages(scene)" :key="ep" class="extra-thumb" title="Bấm để đặt làm ảnh chính (rê góc trên trái để phóng to)">
                        <img :src="localPathToUrl(ep)" alt="" @click="onSetPrimaryImage('scene', scene, ep)" />
                        <button class="thumb-preview-btn" title="Phóng to" @click.stop="openImagePreview(localPathToUrl(ep))">
                          <el-icon :size="10"><ZoomIn /></el-icon>
                        </button>
                        <button class="extra-thumb-remove" title="Gỡ" @click.stop="onRemoveExtraImage('scene', scene, ep)">×</button>
                      </div>
                    </div>
                    <div class="asset-cover-actions">
                      <el-tooltip :content="sceneUseQuadGrid ? 'Bối cảnh 4 ô (chính/bên/từ trên/từ dưới)' : 'Bối cảnh một ảnh'" placement="top">
                        <el-button type="primary" size="small" :loading="generatingSceneIds.has(scene.id)" @click="onGenerateSceneImage(scene, sceneUseQuadGrid)">
                          <el-icon v-if="!generatingSceneIds.has(scene.id)"><MagicStick /></el-icon>
                          AI tạo
                        </el-button>
                      </el-tooltip>
                      <el-button size="small" :loading="uploadingResourceId === 'scene-' + scene.id" @click="onUploadResourceClick('scene', scene.id)">
                        <el-icon v-if="uploadingResourceId !== 'scene-' + scene.id"><Upload /></el-icon>
                        Tải lên
                      </el-button>
                      <el-button size="small" title="Lấy ảnh có sẵn trong phim hoặc trong kho tư liệu" @click="openImagePicker('scene', scene)">
                        Từ kho
                      </el-button>
                    </div>
                  </div>
                </div>
                <div v-if="scenes.length === 0" class="empty-tip">Chưa có bối cảnh, hãy trích từ kịch bản</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 6. Tạo phân cảnh -->
      <section id="anchor-storyboard" class="section card">
        <h2 class="section-title">
          <span>5. Tạo phân cảnh</span>
          <span class="step-desc">Tự tạo kịch bản phân cảnh từ kịch bản, nhân vật, bối cảnh</span>
        </h2>
        <div class="sb-config-row">
          <label class="sb-config-item">
            <span class="sb-config-label">Số phân cảnh</span>
            <el-input-number v-model="storyboardCount" :min="1" :max="200" :step="5" placeholder="Tự động" class="sb-config-input" />
            <span class="sb-config-hint sb-config-hint--estimate" :title="scriptEstimateStoryboardTitle">Để trống cho AI quyết định {{ scriptEstimateStoryboardHint }}</span>
          </label>
          <span class="sb-config-divider">|</span>
          <label class="sb-config-item">
            <span class="sb-config-label">Tổng thời lượng video (giây)</span>
            <el-input-number v-model="videoDuration" :min="10" :max="600" :step="5" placeholder="Tự động" class="sb-config-input" />
            <span class="sb-config-hint sb-config-hint--estimate" :title="scriptEstimateVideoDurationTitle">Để trống cho AI quyết định {{ scriptEstimateVideoDurationHint }}</span>
          </label>
          <span class="sb-config-divider">|</span>
          <label class="sb-config-item">
            <span class="sb-config-label">Chế độ ảnh chuỗi</span>
            <el-select v-model="gridMode" size="small" style="width:110px" :disabled="storyboardUseFirstLastFrame">
              <el-option label="Một ảnh" value="single" />
              <el-option label="4 ô" value="quad_grid" />
              <el-option label="9 ô" value="nine_grid" />
            </el-select>
            <span class="sb-config-hint">4/9 ô tự tách theo góc nhìn</span>
          </label>
          <span class="sb-config-divider">|</span>
          <label class="sb-config-item">
            <span class="sb-config-label">Độ phân giải video phân cảnh</span>
            <el-select v-model="videoResolution" size="small" style="width:90px">
              <el-option label="480p" value="480p" />
              <el-option label="720p" value="720p" />
              <el-option label="1080p" value="1080p" />
            </el-select>
          </label>
        </div>
        <div class="sb-config-row sb-narration-export-row" style="margin-top:10px;flex-wrap:wrap;align-items:center;gap:12px">
          <el-checkbox v-model="storyboardUseFirstLastFrame" @change="onStoryboardUseFirstLastFrameChange">
            Ảnh tham chiếu khung đầu cuối (chế độ cổ điển hai ô; trước khi tạo ảnh đi qua mô-đun prompt khung chuyên dụng first/last rồi mới tạo; video gắn first/last_frame_url)
          </el-checkbox>
          <el-checkbox v-model="storyboardUniversalOmni" @change="() => saveProjectSettings(false)">
            Chế độ phân cảnh toàn năng (mỗi cảnh xuất universal_segment_text dạng đoạn nhiều phân cảnh con, cùng bố cục với “Tạo/Trau chuốt prompt toàn năng”)
          </el-checkbox>
          <el-checkbox v-model="storyboardIncludeNarration" @change="() => saveProjectSettings(false)">
            Tạo lời dẫn thuyết minh khi tạo phân cảnh (narration, tách khỏi lời thoại để làm TTS sau)
          </el-checkbox>
          <el-button
            v-if="storyboards.length > 0"
            class="sb-export-srt-btn"
            size="small"
            plain
            type="primary"
            :disabled="!currentEpisodeId"
            :loading="exportingStoryboardSheet"
            @click="onExportStoryboardSheet"
          >
            Xuất bảng phân cảnh Excel
          </el-button>
          <el-button
            v-if="storyboards.length > 0"
            class="sb-export-srt-btn"
            size="small"
            plain
            type="primary"
            :disabled="!currentEpisodeId"
            @click="onExportNarrationSrt"
          >
            Tải SRT thuyết minh
          </el-button>
        </div>
        <div id="anchor-sb-video" class="asset-actions sb-batch-actions">
          <div class="flex">
            <el-button
              type="primary"
              size="large"
              :loading="storyboardGenerating || universalOmniPolishRunning"
              :disabled="!currentEpisodeId || batchImageRunning || batchVideoRunning || pipelineRunning || storyboardGenerating || universalOmniPolishRunning"
              @click="onGenerateStoryboard"
            >
              {{ storyboards.length > 0 ? 'Tạo lại phân cảnh' : 'AI tạo phân cảnh' }}
            </el-button>
            <ElButton type="info" plain size="large" @click="onAddSingleStoryboard">
            Thêm một phân cảnh
            </ElButton>
            <el-button
              v-if="storyboardVersions.length > 0"
              plain
              size="large"
              :disabled="batchImageRunning || batchVideoRunning || pipelineRunning || storyboardGenerating || universalOmniPolishRunning"
              title="Lấy lại phân cảnh, ảnh và video của những lần tạo trước"
              @click="showStoryboardVersions = true"
            >
              Khôi phục bản trước
            </el-button>
          </div>
          <template v-if="storyboards.length > 0">
            <div class="sb-batch-right">
              <el-button
                type="success"
                plain
                size="large"
                :loading="batchImageRunning"
                :disabled="!currentEpisodeId || batchImageRunning || batchVideoRunning || pipelineRunning || storyboardGenerating || universalOmniPolishRunning"
                title="Tạo ảnh cho các phân cảnh còn thiếu ảnh"
                @click="startBatchImageGeneration"
              >
                Tạo ảnh phân cảnh hàng loạt
              </el-button>
              <el-button
                type="warning"
                plain
                size="large"
                :loading="batchVideoRunning"
                :disabled="!currentEpisodeId || batchImageRunning || batchVideoRunning || pipelineRunning || storyboardGenerating || universalOmniPolishRunning"
                title="Tạo video cho các phân cảnh đã có ảnh, theo Cấu hình AI"
                @click="startBatchVideoGeneration"
              >
                Tạo video phân cảnh hàng loạt
              </el-button>
              <el-button v-if="batchImageRunning" size="large" type="danger" plain @click="batchImageStopping = true">Dừng ảnh</el-button>
              <el-button v-if="batchVideoRunning" size="large" type="danger" plain @click="batchVideoStopping = true">Dừng video</el-button>
            </div>
            <!-- UI chế độ khung liền mạch tạm ẩn (giữ biến và logic tạo hàng loạt để khôi phục nhanh) -->
            <div v-if="false" class="batch-video-options" style="margin-top:8px;display:flex;align-items:center;gap:8px;font-size:13px;">
              <el-checkbox v-model="videoFrameContiguity" size="small">
                Chế độ khung liền mạch (tự nối khung giữa các video liền kề)
              </el-checkbox>
              <el-tooltip placement="top" :show-after="100">
                <template #content>
                  <div style="max-width:320px;line-height:1.7">
                    <div style="font-weight:600;margin-bottom:4px">Giải thích chế độ khung liền mạch</div>
                    <div>Khi bật, video hàng loạt tạo tuần tự, <b>khung cuối</b> của mỗi video được tự cắt và dùng làm <b>ảnh tham chiếu khung đầu</b> cho video kế tiếp, giảm cảm giác giật khi chuyển cảnh.</div>
                    <div style="margin-top:8px;font-weight:600">⚠️ Cần mô hình hỗ trợ ảnh tạo video (i2v)</div>
                    <div style="margin-top:4px">
                      ✅ Hỗ trợ: kling-video, kling-omni-video, wan2.2-kf2v-flash, wan2.6-i2v-flash<br/>
                      ❌ Không hỗ trợ (khung cuối bị bỏ qua): các mô hình thuần văn bản tạo video như wan2.6-t2v, wan2.6-r2v-flash, wanx2.1-vace-plus
                    </div>
                    <div style="margin-top:8px;color:var(--warn)">Nếu mô hình video hiện tại không hỗ trợ i2v, bật tuỳ chọn này không báo lỗi nhưng nối khung cuối sẽ không có tác dụng.</div>
                  </div>
                </template>
                <el-icon style="color:var(--text-subtle);cursor:help"><QuestionFilled /></el-icon>
              </el-tooltip>
            </div>
          </template>
        </div>
        <!-- Tiến độ tạo hàng loạt -->
        <div v-if="batchImageRunning || batchVideoRunning || batchImageErrors.length || batchVideoErrors.length" class="batch-status">
          <div v-if="batchImageRunning" class="batch-progress">
            <el-icon class="is-loading"><Loading /></el-icon>
            <span>Tạo ảnh phân cảnh hàng loạt: {{ batchImageProgress.current }}/{{ batchImageProgress.total }}</span>
            <span v-if="batchImageProgress.failed > 0" class="batch-failed">{{ batchImageProgress.failed }} mục thất bại</span>
            <span v-if="batchImageStopping" class="batch-stopping">(đang dừng...)</span>
          </div>
          <div v-if="batchVideoRunning" class="batch-progress">
            <el-icon class="is-loading"><Loading /></el-icon>
            <span>Tạo video phân cảnh hàng loạt: {{ batchVideoProgress.current }}/{{ batchVideoProgress.total }}</span>
            <span v-if="batchVideoProgress.failed > 0" class="batch-failed">{{ batchVideoProgress.failed }} mục thất bại</span>
            <span v-if="batchVideoStopping" class="batch-stopping">(đang dừng...)</span>
          </div>
          <div v-if="batchImageErrors.length > 0" class="batch-error-log">
            <div class="batch-error-title">Nhật ký lỗi tạo ảnh phân cảnh:</div>
            <div v-for="(e, i) in batchImageErrors" :key="i" class="batch-error-line">{{ e }}</div>
          </div>
          <div v-if="batchVideoErrors.length > 0" class="batch-error-log">
            <div class="batch-error-title">Nhật ký lỗi tạo video phân cảnh:</div>
            <div v-for="(e, i) in batchVideoErrors" :key="i" class="batch-error-line">{{ e }}</div>
          </div>
        </div>
        <div v-if="storyboardGenerating || universalOmniPolishRunning" class="storyboard-generating-tip">
          <el-icon class="is-loading"><Loading /></el-icon>
          <span v-if="universalOmniPolishRunning">
            Đang trau chuốt prompt toàn năng: cảnh {{ universalOmniPolishProgress.current }} / {{ universalOmniPolishProgress.total }} cảnh
            <template v-if="universalOmniPolishProgress.label">({{ universalOmniPolishProgress.label }})</template>
            …
          </span>
          <span v-else>Đang phân tích kịch bản và chia phân cảnh, vui lòng chờ...</span>
        </div>
        <div v-if="sbTruncatedWarning && !sbTruncatedDismissed && storyboards.length > 0" class="sb-truncated-warning">
          <el-icon><WarningFilled /></el-icon>
          <span>Phân cảnh có thể chưa đầy đủ (đầu ra AI bị cắt), hãy kiểm tra số phân cảnh có đúng mong đợi không, nếu cần hãy tạo lại.</span>
          <el-button size="small" text @click="sbTruncatedDismissed = true">Đóng</el-button>
        </div>
        <div v-if="storyboards.length > 0" class="sb-list-bar">
          <span>{{ storyboards.length }} phân cảnh. Bấm vào một cảnh để xem và sửa.</span>
          <el-button size="small" plain @click="toggleAllStoryboards">{{ allSbExpanded ? 'Thu gọn tất cả' : 'Mở tất cả' }}</el-button>
        </div>
        <template v-if="storyboards.length > 0">
          <template v-for="(sb, i) in storyboards" :key="sb.id">
            <!-- Tiêu đề phân đoạn: hiện khi có segment_title và là cảnh đầu của đoạn mới -->
            <div
              v-if="sb.segment_title && (i === 0 || sb.segment_index !== storyboards[i - 1].segment_index)"
              class="segment-header"
            >
              <div class="segment-header-inner">
                <span class="segment-index-badge">Hồi {{ (sb.segment_index ?? 0) + 1 }}</span>
                <span class="segment-title-text">{{ sb.segment_title }}</span>
                <span class="segment-shot-range">
                  Cảnh {{ i + 1 }}–{{ (() => {
                    let end = i
                    while (end + 1 < storyboards.length && storyboards[end + 1].segment_index === sb.segment_index) end++
                    return end + 1
                  })() }}
                </span>
              </div>
            </div>
          <!-- Thanh điều khiển phân cảnh (ngoài thẻ, thụt lề để thể hiện thuộc hồi hiện tại) -->
          <div :id="'sb-' + sb.id" class="sb-ctrl-bar" :class="{ 'is-collapsed': !expandedSbIds.has(sb.id) }" @click="toggleStoryboard(sb.id)">
            <button
              type="button"
              class="sb-ctrl-toggle"
              :aria-expanded="expandedSbIds.has(sb.id)"
              :aria-label="`${expandedSbIds.has(sb.id) ? 'Thu gọn' : 'Mở'} phân cảnh ${i + 1}`"
              @click.stop="toggleStoryboard(sb.id)"
            >
              <el-icon><ArrowDown v-if="expandedSbIds.has(sb.id)" /><ArrowRight v-else /></el-icon>
            </button>
            <span class="sb-ctrl-num">{{ i + 1 }}</span>
            <span v-if="!expandedSbIds.has(sb.id)" class="sb-ctrl-thumb">
              <img v-if="sbThumbUrl(sb)" :src="sbThumbUrl(sb)" alt="" loading="lazy" />
              <el-icon v-else><Picture /></el-icon>
            </span>
            <span class="sb-ctrl-title" :title="sb.title || ''">{{ sb.title || 'Phân cảnh chưa đặt tên' }}</span>
            <el-tag v-if="sb.movement" size="small" effect="plain" type="info" class="sb-movement-tag">{{ getMovementLabel(sb.movement) }}</el-tag>
            <span class="sb-ctrl-status">
              <span
                v-for="st in sbStatusItems(sb)"
                :key="st.key"
                class="sb-status"
                :class="'is-' + st.state"
                :title="`${st.label}: ${SB_STATE_TEXT[st.state]}`"
              >
                <el-icon :class="{ 'is-loading': st.state === 'busy' }">
                  <Check v-if="st.state === 'done'" />
                  <Loading v-else-if="st.state === 'busy'" />
                  <WarningFilled v-else-if="st.state === 'error'" />
                  <Minus v-else />
                </el-icon>{{ st.label }}<span class="sb-sr-only">: {{ SB_STATE_TEXT[st.state] }}</span>
              </span>
            </span>
            <span class="sb-ctrl-tools" @click.stop>
              <el-dropdown trigger="click" @command="(cmd) => onSbBarCommand(sb, cmd)">
                <el-button size="small" plain class="sb-ctrl-btn" title="Thao tác khác với phân cảnh" :aria-label="`Thao tác khác với phân cảnh ${i + 1}`">⋯</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="config">Cấu hình phân cảnh</el-dropdown-item>
                    <el-dropdown-item command="mode">{{ isSbUniversalMode(sb.id) ? 'Chuyển sang phân cảnh cổ điển' : 'Chuyển sang chế độ toàn năng' }}</el-dropdown-item>
                    <el-dropdown-item command="insert">Thêm phân cảnh trước cảnh này</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              <el-button
                class="sb-ctrl-delete"
                type="danger"
                text
                size="small"
                :title="`Xoá phân cảnh ${i + 1}`"
                :aria-label="`Xoá phân cảnh ${i + 1}`"
                @click="onDeleteSingleStoryboard(sb.id)"
              >
                <el-icon><Delete /></el-icon>
              </el-button>
            </span>
          </div>
          <div v-if="expandedSbIds.has(sb.id)" class="storyboard-row">
            <!-- Trái: kịch bản phân cảnh -->
            <div class="sb-panel sb-script">
              <div class="sb-script-row sb-script-selects">
                <el-select
                  :model-value="getSbCharacterIds(sb.id)"
                  placeholder="Chọn nhân vật"
                  multiple
                  collapse-tags
                  collapse-tags-tooltip
                  size="small"
                  class="sb-select"
                  @update:model-value="(v) => setSbCharacterIds(sb.id, v)"
                >
                  <el-option
                    v-for="c in (characters || [])"
                    :key="String(c.id)"
                    :label="c.name || 'Chưa đặt tên'"
                    :value="c.id"
                  />
                  <template v-if="!(characters || []).length" #empty>
                    <span class="sb-select-empty">Hãy thêm nhân vật ở “Tạo nhân vật” trước</span>
                  </template>
                </el-select>
                <el-select
                  v-model="sbSceneId[sb.id]"
                  placeholder="Chọn bối cảnh"
                  clearable
                  size="small"
                  class="sb-select"
                  @change="() => onStoryboardSceneChange(sb.id)"
                >
                  <el-option
                    v-for="s in (scenes || [])"
                    :key="s.id"
                    :label="s.location"
                    :value="s.id"
                  />
                </el-select>
                <el-select
                  :model-value="getSbPropIds(sb.id)"
                  placeholder="Chọn vật phẩm"
                  multiple
                  collapse-tags
                  collapse-tags-tooltip
                  size="small"
                  class="sb-select"
                  @update:model-value="(v) => setSbPropIds(sb.id, v)"
                >
                  <el-option
                    v-for="p in (props || [])"
                    :key="String(p.id)"
                    :label="p.name || 'Chưa đặt tên'"
                    :value="p.id"
                  />
                  <template v-if="!(props || []).length" #empty>
                    <span class="sb-select-empty">Hãy thêm vật phẩm ở “Tạo đạo cụ” trước</span>
                  </template>
                </el-select>
              </div>
              <!-- Đang chọn: ảnh thu nhỏ bối cảnh / nhân vật / vật phẩm -->
              <div v-if="getSbSelectedScene(sb.id) || getSbSelectedCharacters(sb.id).length || getSbSelectedProps(sb.id).length || (characters || []).length" class="sb-selected-thumbs">
                <div v-if="getSbSelectedScene(sb.id)" class="sb-thumb-row">
                  <span class="sb-thumb-label">Bối cảnh</span>
                  <div class="sb-thumb-list">
                    <div
                      v-for="s in [getSbSelectedScene(sb.id)]"
                      :key="s.id"
                      class="sb-thumb-item sb-thumb-scene"
                      :class="{ 'sb-thumb-clickable': hasAssetImage(s) }"
                      :title="s.location"
                      role="button"
                      @click="hasAssetImage(s) && openImagePreview(assetImageUrl(s))"
                    >
                      <img v-if="hasAssetImage(s)" :src="assetImageUrl(s)" alt="" />
                      <span v-else class="sb-thumb-placeholder">{{ (s.location || '')[0] }}</span>
                    </div>
                  </div>
                </div>
                <div v-if="(characters || []).length" class="sb-thumb-row">
                  <span class="sb-thumb-label">Nhân vật</span>
                  <div class="sb-thumb-list">
                    <div
                      v-for="c in getSbSelectedCharacters(sb.id)"
                      :key="c.id"
                      class="sb-thumb-item sb-thumb-avatar"
                      :class="{ 'sb-thumb-clickable': hasAssetImage(c) }"
                      :title="c.name"
                      role="button"
                      @click="hasAssetImage(c) && openImagePreview(assetImageUrl(c))"
                    >
                      <img v-if="hasAssetImage(c)" :src="assetImageUrl(c)" alt="" />
                      <span v-else class="sb-thumb-placeholder">{{ (c.name || '')[0] }}</span>
                    </div>
                    <el-dropdown trigger="click" @command="(cmd) => onSbAddCharacterCommand(sb.id, cmd)">
                      <div
                        class="sb-thumb-item sb-thumb-avatar sb-thumb-add-char"
                        title="Thêm nhân vật"
                        role="button"
                        @click.stop
                      >
                        <el-icon><Plus /></el-icon>
                      </div>
                      <template #dropdown>
                        <el-dropdown-menu class="sb-char-add-dropdown">
                          <el-dropdown-item
                            v-for="c in charactersAvailableToAddToSb(sb.id)"
                            :key="c.id"
                            :command="c.id"
                          >
                            {{ c.name || 'Chưa đặt tên' }}
                          </el-dropdown-item>
                          <el-dropdown-item v-if="!charactersAvailableToAddToSb(sb.id).length" disabled>
                            Đã thêm hết hoặc không có nhân vật
                          </el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </div>
                <div v-if="getSbSelectedProps(sb.id).length" class="sb-thumb-row">
                  <span class="sb-thumb-label">Vật phẩm</span>
                  <div class="sb-thumb-list">
                    <div
                      v-for="p in getSbSelectedProps(sb.id)"
                      :key="p.id"
                      class="sb-thumb-item sb-thumb-prop"
                      :class="{ 'sb-thumb-clickable': hasAssetImage(p) }"
                      :title="p.name"
                      role="button"
                      @click="hasAssetImage(p) && openImagePreview(assetImageUrl(p))"
                    >
                      <img v-if="hasAssetImage(p)" :src="assetImageUrl(p)" alt="" />
                      <span v-else class="sb-thumb-placeholder">{{ (p.name || '')[0] }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <!-- Chế độ khung đầu cuối ẩn lối vào “prompt ảnh”, gom về “xem prompt” của ô khung đầu/cuối -->
              <el-button size="small" link type="primary" class="sb-prompt-toggle" @click="toggleSbPrompts(sb.id)">
                {{ shownPromptSbIds.has(sb.id) ? 'Ẩn prompt' : 'Xem prompt' }}
              </el-button>
              <template v-if="!storyboardUseFirstLastFrame && shownPromptSbIds.has(sb.id)">
                <div class="sb-prompt-label">
                  <span class="sb-dot"></span>
                  <span>Prompt ảnh</span>
                </div>
                <div class="sb-prompt-row">
                  <span class="sb-prompt-text">{{ sb.image_prompt || 'Chưa có prompt ảnh' }}</span>
                  <el-button size="small" link type="primary" @click="onOpenSbPromptDialog(sb)">Sửa</el-button>
                </div>
              </template>
              <template v-if="storyboardIncludeNarration || (sbNarration[sb.id] || '').trim() || (sb.narration || '').trim()">
                <div class="sb-prompt-label">
                  <span class="sb-dot"></span>
                  <span>Lời dẫn thuyết minh</span>
                </div>
                <el-input
                  v-model="sbNarration[sb.id]"
                  type="textarea"
                  :autosize="{ minRows: 2, maxRows: 12 }"
                  placeholder="Lời thuyết minh của cảnh này (lồng tiếng ngoài hình / lời dẫn kiểu tài liệu, cho TTS hoặc xuất SRT)"
                  class="sb-narration-input"
                  @blur="() => onSaveSbNarrationField(sb)"
                />
                <div v-if="(sbNarration[sb.id] || sb.narration || '').toString().trim()" class="sb-narration-actions">
                  <el-tooltip content="Lồng tiếng lời dẫn (TTS)" placement="top">
                    <el-button size="small" :loading="ttsSbNarrationIds.has(sb.id)" @click="onTtsSbNarration(sb)">
                      Lồng tiếng thuyết minh
                    </el-button>
                  </el-tooltip>
                  <el-tooltip v-if="sbNarrationAudioRelPath(sb)" content="Phát lồng tiếng lời dẫn" placement="top">
                    <el-button size="small" @click="playSbNarrationTts(sb)">
                      <el-icon><VideoPlay /></el-icon>
                    </el-button>
                  </el-tooltip>
                </div>
              </template>
            </div>
            <!-- Giữa: chế độ cổ điển = ảnh tham chiếu phân cảnh; toàn năng = mô tả đoạn (trường riêng, song song ảnh tham chiếu) -->
            <div class="sb-panel sb-image" :class="{ 'sb-image--universal': isSbUniversalMode(sb.id) }">
              <template v-if="isSbUniversalMode(sb.id)">
                <div class="sb-prompt-label sb-universal-label-row">
                  <div class="sb-universal-label-left">
                    <span class="sb-dot"></span>
                    <span>Mô tả đoạn</span>
                    <el-tooltip placement="top" :show-after="280" :show-arrow="false" popper-class="sb-universal-tooltip-popper">
                      <template #content>
                        <div class="sb-universal-tooltip">
                          Luồng tạo video toàn năng (<strong>Cấu hình AI · Video</strong>: chuẩn giao tiếp <code>kling_omni</code> / <code>volcengine_omni</code>, hoặc nhà cung cấp “Seedance2 giá rẻ”, hoặc tích “Xác nhận hỗ trợ chế độ toàn năng”): đây là prompt chính khi gửi; hễ ô này có nội dung thì khi tạo video <strong>chỉ</strong> gửi đoạn này, không ghép hành động/lời thoại/lời dẫn ở “Prompt video” bên dưới. Thứ tự ảnh tham chiếu thường là: bối cảnh → nhân vật (nhiều ảnh) → vật phẩm (<strong>không gồm</strong> ảnh chính ở giữa của phân cảnh cổ điển); hãy dùng <strong>@ảnh1</strong>, <strong>@ảnh2</strong>… (<strong>sau @ảnhN nên thêm một dấu cách</strong>) để chỉ ảnh tham chiếu, đừng dùng @tên để trỏ ảnh; khi có ảnh bối cảnh <strong>@ảnh1</strong> chỉ thể hiện môi trường, nhân vật bắt đầu từ <strong>@ảnh2</strong> . Nếu ảnh tham chiếu bối cảnh là <strong>ảnh ghép 4 ô/nhiều góc nhìn</strong>, chỉ mượn không gian và không khí, phải ghi rõ trong lời <strong>một khung hình trọn vẹn, cấm chia màn hình dạng ô</strong>, tránh video bắt chước bố cục ghép. Lệnh “Tạo” trong menu prompt toàn năng sẽ theo <strong>tổng thời lượng phân cảnh này</strong> cùng kịch bản tập, thứ tự cảnh, thông tin cảnh kề, tự quyết số phân cảnh con M (dòng 2 “Gồm M phân cảnh sau…”), từ dòng 4 là nhiều dòng “Phân cảnh 1: T1 giây:”, tổng số giây các đoạn bằng thời lượng cảnh; dòng 3 vẫn là ràng buộc môi trường/ảnh tham chiếu; “Tạo” và “Trau chuốt” đều <strong>xuất dạng luồng</strong> vào ô này; “Trau chuốt” nâng cấp trên nền đó. Nếu để trống ô này thì chỉ dùng “Prompt video”.
                        </div>
                      </template>
                      <el-icon class="sb-universal-hint-icon" tabindex="0" role="img" aria-label="Giải thích đoạn">
                        <QuestionFilled />
                      </el-icon>
                    </el-tooltip>
                  </div>
                  <el-dropdown
                    trigger="click"
                    class="sb-universal-prompt-dd"
                    @command="(cmd) => onUniversalSegmentPromptMenu(sb, cmd)"
                  >
                    <el-button
                      type="primary"
                      link
                      size="small"
                      class="sb-universal-gen-btn"
                      :loading="generatingUniversalSegmentIds.has(sb.id)"
                    >
                      Prompt toàn năng
                      <el-icon class="sb-universal-dd-caret"><ArrowDown /></el-icon>
                    </el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item command="generate">Tạo prompt toàn năng</el-dropdown-item>
                        <el-dropdown-item command="generate-force">Vẫn tạo, bỏ qua kiểm tra ảnh</el-dropdown-item>
                        <el-dropdown-item command="polish" :disabled="!sbUniversalSegmentTrimmed(sb)">
                          Trau chuốt prompt toàn năng
                        </el-dropdown-item>
                        <el-dropdown-item command="polish-force" :disabled="!sbUniversalSegmentTrimmed(sb)">
                          Vẫn trau chuốt, bỏ qua kiểm tra ảnh
                        </el-dropdown-item>
                        <el-dropdown-item
                          command="to-grok-video-tags"
                          divided
                          :disabled="!sbUniversalSegmentTrimmed(sb)"
                        >
                          Đổi sang định dạng video Grok
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
                <div v-if="sbTailFrameUrl(sb)" class="sb-tail-link">
                  <img :src="sbTailFrameUrl(sb)" alt="Khung cuối của cảnh trước" />
                  <span>Bắt đầu từ khung cuối cảnh trước</span>
                  <el-button link size="small" @click="onUnlinkTailFrame(sb)">Bỏ nối</el-button>
                </div>
                <UniversalSegmentOmniAtEditor
                  v-if="!generatingUniversalSegmentIds.has(sb.id)"
                  v-model="sbUniversalSegmentText[sb.id]"
                  :slots="getSbUniversalOmniRefSlots(sb)"
                  class="sb-universal-textarea"
                  @blur="() => onSaveUniversalSegmentField(sb)"
                />
                <el-input
                  v-else
                  v-model="sbUniversalSegmentText[sb.id]"
                  type="textarea"
                  :rows="10"
                  :autosize="{ minRows: 10, maxRows: 22 }"
                  placeholder="Ví dụ: @ảnh1 là phố đêm, @ảnh2 lao ra khỏi nhà hàng rồi dừng trong vùng sáng, cúi đầu bấm điện thoại…"
                  class="sb-universal-textarea"
                  @blur="() => onSaveUniversalSegmentField(sb)"
                />
              </template>
              <template v-else>
              <div
                class="sb-image-area"
                :class="{
                  'sb-image-area--dragover': dragOverSbId === sb.id,
                  'sb-image-area--has-quad': !storyboardUseFirstLastFrame && getStripItems(sb.id).length > 0,
                  'sb-image-area--first-last': storyboardUseFirstLastFrame,
                }"
                @dragover="onSbImageDragOver($event, sb.id)"
                @dragleave="onSbImageDragLeave($event, sb.id)"
                @drop="onSbImageDrop($event, sb)"
              >
                <!-- Hai ô khung đầu cuối -->
                <template v-if="storyboardUseFirstLastFrame">
                  <div class="sb-fl-dual">
                    <div class="sb-fl-slot">
                      <div class="sb-fl-slot-label">Khung đầu</div>
                      <div class="sb-fl-slot-body">
                        <template v-if="getSbFirstImage(sb.id)">
                          <img
                            :src="assetImageUrl(getSbFirstImage(sb.id))"
                            class="sb-generated-img"
                            alt=""
                            @click="openImagePreview(assetImageUrl(getSbFirstImage(sb.id)))"
                          />
                        </template>
                        <template v-else-if="sb.image_url || sb.composed_image">
                          <img
                            :src="imageUrl(sb.composed_image || sb.image_url)"
                            class="sb-generated-img"
                            alt=""
                            @click="openImagePreview(imageUrl(sb.composed_image || sb.image_url))"
                          />
                        </template>
                        <template v-else>
                          <span class="sb-fl-empty">Đứng yên trước hành động</span>
                        </template>
                      </div>
                      <div v-if="getSbFirstImage(sb.id)?.prompt" class="sb-fl-slot-prompt" :title="getSbFirstImage(sb.id).prompt">
                        {{ getSbFirstImage(sb.id).prompt }}
                      </div>
                      <div class="sb-fl-slot-actions">
                        <el-button type="primary" size="small" :loading="generatingSbFirstImageIds.has(sb.id)" @click="onGenerateSbFrameImage(sb, 'first')">Tạo</el-button>
                        <el-tooltip v-if="canUsePrevTailAsFirst(sb)" content="Thay khung đầu này bằng ảnh khung cuối của phân cảnh trước (ảnh gốc độ nét cao) cho hình rõ hơn" placement="top">
                          <el-button size="small" :loading="usingPrevTailAsFirstIds.has(sb.id)" @click="onUsePrevTailAsFirst(sb)">Khung cuối cảnh trước</el-button>
                        </el-tooltip>
                        <el-button size="small" :loading="uploadingSbImageSlot(sb.id) === 'first'" @click="onUploadSbImageClick(sb, 'first')">Tải lên</el-button>
                        <el-button type="primary" link size="small" @click="showSbFramePromptPreview(sb, 'first')">Xem prompt</el-button>
                      </div>
                    </div>
                    <div class="sb-fl-arrow" aria-hidden="true">→</div>
                    <div class="sb-fl-slot">
                      <div class="sb-fl-slot-label">Khung cuối</div>
                      <div class="sb-fl-slot-body">
                        <template v-if="getSbLastImage(sb.id)">
                          <img
                            :src="assetImageUrl(getSbLastImage(sb.id))"
                            class="sb-generated-img"
                            alt=""
                            :title="getSbLastImage(sb.id).prompt || ''"
                            @click="openImagePreview(assetImageUrl(getSbLastImage(sb.id)))"
                          />
                        </template>
                        <template v-else>
                          <span class="sb-fl-empty">Kết quả sau hành động</span>
                        </template>
                      </div>
                      <div v-if="getSbLastImage(sb.id)?.prompt" class="sb-fl-slot-prompt" :title="getSbLastImage(sb.id).prompt">
                        {{ getSbLastImage(sb.id).prompt }}
                      </div>
                      <div class="sb-fl-slot-actions">
                        <el-button type="primary" size="small" :loading="generatingSbLastImageIds.has(sb.id)" @click="onGenerateSbFrameImage(sb, 'last')">Tạo</el-button>
                        <el-checkbox
                          v-model="lastFrameUseFirstLayoutLock"
                          class="sb-fl-first-lock-opt"
                          title="Khi tích, tạo khung cuối sẽ kèm ảnh khung đầu để tham chiếu bố cục và vị trí trái phải; bỏ tích thì chỉ tham chiếu bối cảnh/nhân vật/đạo cụ, tiện chỉnh người xuất hiện"
                          @change="onLastFrameLayoutLockChange"
                        >
                          Vị trí đứng khung đầu
                        </el-checkbox>
                        <el-button size="small" :loading="uploadingSbImageSlot(sb.id) === 'last'" @click="onUploadSbImageClick(sb, 'last')">Tải lên</el-button>
                        <el-button type="primary" link size="small" @click="showSbFramePromptPreview(sb, 'last')">Xem prompt</el-button>
                      </div>
                    </div>
                  </div>
                  <div v-if="getStripItems(sb.id).length" class="sb-imgs-strip">
                    <el-tooltip content="Ảnh lịch sử: bấm để đặt làm khung đầu hoặc cuối, phóng to ở góc trên trái, xoá ở góc trên phải" placement="top" :show-arrow="false">
                      <el-icon class="sb-strip-hint-icon"><InfoFilled /></el-icon>
                    </el-tooltip>
                    <div
                      v-for="item in getStripItems(sb.id)"
                      :key="item.key"
                      class="sb-img-thumb"
                      :title="stripItemTitle(sb.id, item)"
                      @click="onStripItemClick(sb, item)"
                    >
                      <img :src="item.src" alt="" />
                      <span v-if="item.frameBadge" class="sb-img-thumb-label">{{ item.frameBadge }}</span>
                      <span v-else-if="item.label" class="sb-img-thumb-label">{{ item.label }}</span>
                      <button class="thumb-preview-btn" title="Phóng to" @click.stop="openImagePreview(item.src)">
                        <el-icon :size="10"><ZoomIn /></el-icon>
                      </button>
                      <button v-if="item.img?.id" class="extra-thumb-remove" title="Xoá ảnh lịch sử" @click.stop="onRemoveSbHistoryImage(sb.id, item.img.id)">×</button>
                    </div>
                  </div>
                </template>
                <!-- Một ảnh chính (không tích khung đầu cuối) -->
                <template v-else>
                <div class="sb-main-image-wrap">
                  <template v-if="getSbImage(sb.id)">
                    <img
                      :src="assetImageUrl(getSbImage(sb.id))"
                      class="sb-generated-img"
                      alt=""
                      :title="getSbImage(sb.id).prompt || ''"
                      @click="openImagePreview(assetImageUrl(getSbImage(sb.id)))"
                    />
                    <div v-if="getSbImage(sb.id).prompt && shownPromptSbIds.has(sb.id)" class="sb-main-img-prompt">{{ getSbImage(sb.id).prompt }}</div>
                  </template>
                  <template v-else-if="sb.composed_image || sb.image_url">
                    <img
                      :src="imageUrl(sb.composed_image || sb.image_url)"
                      class="sb-generated-img"
                      alt=""
                      @click="openImagePreview(imageUrl(sb.composed_image || sb.image_url))"
                    />
                  </template>
                  <template v-else-if="sb.error_msg || sb.errorMsg">
                    <div class="sb-image-error" :title="sb.error_msg || sb.errorMsg">{{ sb.error_msg || sb.errorMsg }}</div>
                    <el-button type="primary" size="small" class="sb-gen-btn" :loading="generatingSbImageIds.has(sb.id)" @click="onGenerateSbImage(sb)">
                      <el-icon><Refresh /></el-icon>
                      Thử lại
                    </el-button>
                    <el-button size="small" :loading="uploadingSbImageId === sb.id" @click="onUploadSbImageClick(sb)">Tải lên</el-button>
                  </template>
                  <template v-else>
                    <el-button type="primary" size="small" class="sb-gen-btn" :loading="generatingSbImageIds.has(sb.id)" @click="onGenerateSbImage(sb)">
                      <el-icon><MagicStick /></el-icon>
                      Tạo ảnh tham chiếu phân cảnh
                    </el-button>
                    <el-button size="small" :loading="uploadingSbImageId === sb.id" @click="onUploadSbImageClick(sb)">Tải lên</el-button>
                  </template>
                </div>
                <div v-if="getStripItems(sb.id).length" class="sb-imgs-strip">
                  <el-tooltip content="Ảnh lịch sử: bấm để đặt làm ảnh chính, phóng to ở góc trên trái, xoá ở góc trên phải" placement="top" :show-arrow="false">
                    <el-icon class="sb-strip-hint-icon"><InfoFilled /></el-icon>
                  </el-tooltip>
                  <div
                    v-for="item in getStripItems(sb.id)"
                    :key="item.key"
                    class="sb-img-thumb"
                    :title="[item.label, item.prompt].filter(Boolean).join('\n\n') || 'Bấm để đặt làm ảnh chính'"
                    @click="onSelectStripItem(sb, item)"
                  >
                    <img :src="item.src" alt="" />
                    <span v-if="item.label" class="sb-img-thumb-label">{{ item.label }}</span>
                    <button class="thumb-preview-btn" title="Phóng to" @click.stop="openImagePreview(item.src)">
                      <el-icon :size="10"><ZoomIn /></el-icon>
                    </button>
                    <button v-if="item.img?.id" class="extra-thumb-remove" title="Xoá ảnh lịch sử" @click.stop="onRemoveSbHistoryImage(sb.id, item.img.id)">×</button>
                  </div>
                </div>
                </template>
                <div v-if="dragOverSbId === sb.id" class="sb-image-area-drop-hint">Thả để tải lên khung đầu</div>
              </div>
              <div v-if="hasSbImage(sb) || storyboardUseFirstLastFrame" class="sb-image-actions">
                <template v-if="storyboardUseFirstLastFrame">
                  <el-button size="small" :loading="generatingSbFirstImageIds.has(sb.id) || generatingSbLastImageIds.has(sb.id)" @click="onGenerateSbFramePair(sb)">{{ hasSbFirstLastPair(sb) ? 'Tạo lại khung đầu cuối' : 'Tạo khung đầu cuối một chạm' }}</el-button>
                </template>
                <el-button v-else size="small" :loading="generatingSbImageIds.has(sb.id)" @click="onGenerateSbImage(sb)">Tạo lại</el-button>
                <el-dropdown trigger="click" max-height="360" @command="(cmd) => onSbImageCommand(sb, cmd)">
                  <el-button size="small" :loading="isSbImageMenuBusy(sb)" title="Thao tác khác với ảnh" aria-label="Thao tác khác với ảnh">⋯</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-if="!storyboardUseFirstLastFrame" command="upload">Tải ảnh lên</el-dropdown-item>
                      <el-dropdown-item command="upscale" :disabled="!getSbLocalImage(sb)">Nâng độ nét 2x{{ storyboardUseFirstLastFrame ? ' (khung đầu)' : '' }}</el-dropdown-item>
                      <el-dropdown-item command="film:scene" divided :disabled="!hasSbImage(sb)">Thêm vào kho phim: Bối cảnh</el-dropdown-item>
                      <el-dropdown-item command="film:character" :disabled="!hasSbImage(sb)">Thêm vào kho phim: Nhân vật</el-dropdown-item>
                      <el-dropdown-item command="film:prop" :disabled="!hasSbImage(sb)">Thêm vào kho phim: Đạo cụ</el-dropdown-item>
                      <el-dropdown-item command="material:scene" divided :disabled="!hasSbImage(sb)">Thêm vào kho tư liệu: Bối cảnh</el-dropdown-item>
                      <el-dropdown-item command="material:character" :disabled="!hasSbImage(sb)">Thêm vào kho tư liệu: Nhân vật</el-dropdown-item>
                      <el-dropdown-item command="material:prop" :disabled="!hasSbImage(sb)">Thêm vào kho tư liệu: Đạo cụ</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
              </template>
            </div>
            <!-- Phải: video phân cảnh (lấy từ /videos?storyboard_id); có video vẫn hiện nút prompt và tạo để chỉnh rồi tạo lại -->
            <div class="sb-panel sb-video">
              <div v-if="getSbVideo(sb.id)" class="sb-video-area">
                <video
                  v-if="assetVideoUrl(getSbVideo(sb.id))"
                  :key="sbMainVideoPlayerKey(sb.id)"
                  :src="assetVideoUrl(getSbVideo(sb.id))"
                  controls
                  class="sb-video-player"
                  preload="metadata"
                />
                <div
                  v-else
                  class="sb-video-error"
                  :title="getSbVideoError(sb.id) || 'Địa chỉ video không hợp lệ'"
                >
                  <span>{{ getSbVideoError(sb.id) || 'Địa chỉ video không hợp lệ, hãy tạo lại' }}</span>
                  <el-button
                    v-if="getSbResumableFailedVideo(sb.id)"
                    type="warning"
                    link
                    size="small"
                    class="sb-resume-poll-btn"
                    :loading="isSbVideoGenerating(sb.id)"
                    @click="onResumeSbVideoPoll(sb)"
                  >
                    Kiểm tra lại kết quả
                  </el-button>
                </div>
              </div>
              <div v-else class="sb-video-area sb-video-placeholder">
                <span v-if="isSbVideoGenerating(sb.id)" class="sb-video-generating-text">
                  <el-icon class="is-loading"><Loading /></el-icon>
                  Đang tạo video...
                </span>
                <template v-else>
                  <div v-if="getSbVideoError(sb.id)" class="sb-video-error">
                    <span>{{ getSbVideoError(sb.id) }}</span>
                    <el-button
                      v-if="getSbResumableFailedVideo(sb.id)"
                      type="warning"
                      link
                      size="small"
                      class="sb-resume-poll-btn"
                      :loading="isSbVideoGenerating(sb.id)"
                      @click="onResumeSbVideoPoll(sb)"
                    >
                      Kiểm tra lại kết quả
                    </el-button>
                  </div>
                  <el-button
                    type="primary"
                    size="small"
                    class="sb-generate-video-btn"
                    :loading="isSbVideoGenerating(sb.id)"
                    :disabled="!sbCanSubmitVideo(sb) || isSbVideoGenerating(sb.id)"
                    @click="onGenerateSbVideo(sb)"
                  >
                    Tạo video phân cảnh
                  </el-button>
                </template>
              </div>
              <!-- Dải lịch sử video: hiện khi có nhiều bản, bấm để đổi -->
              <div v-if="getVideoStripItems(sb.id).length" class="sb-videos-strip">
                <el-tooltip content="Video lịch sử: bấm để đổi làm video hiện tại" placement="top" :show-arrow="false">
                  <el-icon class="sb-strip-hint-icon"><InfoFilled /></el-icon>
                </el-tooltip>
                <div
                  v-for="item in getVideoStripItems(sb.id)"
                  :key="item.key"
                  class="sb-video-thumb"
                  :title="`${item.label} (bấm để đổi)`"
                  @click="onSelectSbMainVideo(sb, item.video)"
                >
                  <video :src="item.src" preload="metadata" class="sb-video-thumb-player" />
                  <span class="sb-video-thumb-label">{{ item.label }}</span>
                </div>
              </div>
              <div v-if="getSbVideo(sb.id)" class="sb-video-actions">
                <el-button size="small" :loading="isSbVideoGenerating(sb.id)" :disabled="!sbCanSubmitVideo(sb) || isSbVideoGenerating(sb.id)" @click="onGenerateSbVideo(sb)">Tạo lại</el-button>
                <el-dropdown v-if="hasSbVideoMenu(sb)" trigger="click" @command="(cmd) => onSbVideoCommand(sb, cmd)">
                  <el-button size="small" :loading="linkingTailFrameIds.has(sb.id) || ttsSbIds.has(sb.id)" title="Thao tác khác với video" aria-label="Thao tác khác với video">⋯</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-if="getNextStoryboard(sb.id)" command="linkTail" title="Trích khung cuối của video này, đặt làm khung đầu của phân cảnh sau">Nối khung cuối sang cảnh sau</el-dropdown-item>
                      <el-dropdown-item v-if="sb.dialogue" command="ttsDialogue">Lồng tiếng lời thoại</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-tooltip v-if="sb.dialogue && sbDialogueAudioRelPath(sb)" content="Phát lồng tiếng lời thoại" placement="top">
                  <el-button size="small" @click="playSbDialogueTts(sb)">
                    <el-icon><VideoPlay /></el-icon>
                  </el-button>
                </el-tooltip>
              </div>
              <template v-if="shownPromptSbIds.has(sb.id)">
                <div class="sb-video-prompt-label">
                  <span class="sb-dot"></span>
                  <span>Prompt video</span>
                </div>
                <div class="sb-video-params-bar">
                  <span class="sb-video-prompt-text sb-video-prompt-text--preview">{{ sb.video_prompt || 'Chưa có prompt video (tự tạo sau khi lưu ở “Cấu hình video”)' }}</span>
                  <el-button size="small" link type="primary" @click="onOpenSbPromptDialog(sb)">Sửa tay</el-button>
                </div>
              </template>
            </div>
          </div>
          </template>
        </template>
        <!-- Thanh báo đang tạo phân cảnh -->
        <div v-if="storyboardGenerating || universalOmniPolishRunning" class="sb-generating-tip">
          <span class="sb-gen-dot" /><span class="sb-gen-dot" /><span class="sb-gen-dot" />
          <span v-if="universalOmniPolishRunning" class="sb-gen-text">
            Đang trau chuốt đoạn toàn năng {{ universalOmniPolishProgress.current }}/{{ universalOmniPolishProgress.total }}
            <template v-if="universalOmniPolishProgress.label"> · {{ universalOmniPolishProgress.label }}</template>
          </span>
          <span v-else class="sb-gen-text">Phân cảnh đang được tạo, vui lòng chờ chút…</span>
        </div>
        <div v-else-if="storyboards.length === 0" class="empty-tip">Vui lòng tạo phân cảnh trước</div>
      </section>

      <!-- 8. Ghép & dựng phim -->
      <section id="anchor-video" class="section card">
        <h2 class="section-title">
          <span>8. Ghép & dựng phim</span>
          <span class="step-desc">Mở studio để chỉnh cảnh, giọng đọc, phụ đề, âm thanh rồi xuất phim của tập</span>
        </h2>
        <div class="merge-actions">
          <el-button type="primary" size="large" :disabled="!sceneVideoCount" @click="openVideoEditor">Mở studio</el-button>
          <span class="merge-hint">{{ sceneVideoCount
            ? `${sceneVideoCount}/${storyboards.length} phân cảnh đã có video.`
            : 'Cần ít nhất một video phân cảnh mới mở được studio.' }}</span>
        </div>
        <p v-if="episodeExporting" class="merge-hint">Đang xuất phim của tập, xong sẽ tự hiện ở đây.</p>
        <div v-if="currentEpisodeVideoUrl" class="video-preview-wrap">
          <p class="video-preview-label">Phim đã xuất của tập</p>
          <video
            :src="currentEpisodeVideoUrl"
            controls
            class="video-preview-player"
            preload="metadata"
          />
        </div>
      </section>
    </main>

    <!-- Hộp thoại khôi phục phân cảnh của lần tạo trước -->
    <el-dialog v-model="showStoryboardVersions" title="Khôi phục bản phân cảnh trước" width="620px">
      <p class="config-tip">Khôi phục sẽ lấy lại cả ảnh và video của bản đó. Bản đang dùng được cất vào danh sách này, đổi lại lúc nào cũng được.</p>
      <el-table :data="storyboardVersions">
        <el-table-column label="Bị thay lúc" min-width="150">
          <template #default="{ row }">{{ new Date(row.deleted_at).toLocaleString('vi-VN') }}</template>
        </el-table-column>
        <el-table-column prop="scene_count" label="Phân cảnh" width="100" />
        <el-table-column prop="image_count" label="Có ảnh" width="80" />
        <el-table-column prop="video_count" label="Có video" width="90" />
        <el-table-column width="120" align="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" plain :loading="restoringVersion === row.deleted_at" :disabled="!!restoringVersion" @click="onRestoreStoryboardVersion(row)">Khôi phục</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <!-- Hộp thoại thêm đạo cụ -->
    <el-dialog v-model="showAddProp" title="Thêm đạo cụ" width="600px" @close="() => { addPropForm = { name: '', type: '', description: '', prompt: '' }; addPropAddRefImage = null }">
      <el-form label-width="90px">
        <el-form-item label="Ảnh tham chiếu">
          <div class="ref-image-zone">
            <div class="ref-image-box" @click="addPropAddRefFileInput?.click()" @drop.prevent="onRefImageDrop2('addProp', $event)" @dragover.prevent>
              <img v-if="addPropAddRefImage" :src="addPropAddRefImage.dataUrl" class="ref-preview-img" />
              <div v-else class="ref-upload-hint"><span class="ref-upload-icon">🖼</span><span>Bấm hoặc kéo ảnh tham chiếu vào</span></div>
            </div>
            <div v-if="addPropAddRefImage" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingPropAddDesc" @click="doExtractFromRef2('addProp')">Trích mô tả đặc điểm</el-button>
              <el-button size="small" @click="addPropAddRefImage = null">Gỡ</el-button>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="Tên" required>
          <el-input v-model="addPropForm.name" placeholder="Tên đạo cụ" />
        </el-form-item>
        <el-form-item label="Loại">
          <el-input v-model="addPropForm.type" placeholder="Ví dụ: vật phẩm, công trình" />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="addPropForm.description" type="textarea" :rows="3" placeholder="Mô tả" />
        </el-form-item>
        <el-form-item label="Prompt tạo ảnh">
          <el-input v-model="addPropForm.prompt" type="textarea" :rows="2" placeholder="Prompt để AI tạo ảnh" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showAddProp = false">Huỷ</el-button>
        <el-button type="primary" :loading="addPropSaving" :disabled="!addPropForm.name.trim()" @click="submitAddProp">Đồng ý</el-button>
      </template>
    </el-dialog>

    <!-- Ô chọn file ẩn (đặt ngoài hộp thoại để el-form-item không can thiệp) -->
    <input ref="addCharRefFileInput" type="file" accept="image/*" style="display:none" @change="onRefImageFileChange('character', $event)" />
    <input ref="addSceneRefFileInput" type="file" accept="image/*" style="display:none" @change="onRefImageFileChange('scene', $event)" />
    <input ref="addPropRefFileInput" type="file" accept="image/*" style="display:none" @change="onRefImageFileChange('prop', $event)" />
    <input ref="addPropAddRefFileInput" type="file" accept="image/*" style="display:none" @change="onRefImageFileChange2('addProp', $event)" />

    <!-- Hộp thoại thêm/sửa nhân vật -->
    <el-dialog v-model="showEditCharacter" :title="editCharacterForm?.id ? 'Sửa nhân vật' : 'Thêm nhân vật'" width="75%" @close="onCloseCharDialog">
      <el-form v-if="editCharacterForm" label-width="90px">
        <!-- Vùng tải ảnh tham chiếu (hiện cả khi thêm/sửa) -->
        <el-form-item label="Ảnh tham chiếu">
          <div class="ref-image-zone">
            <div class="ref-image-box" @click="addCharRefFileInput?.click()" @drop.prevent="onRefImageDrop('character', $event)" @dragover.prevent>
              <!-- Ưu tiên: ảnh tham chiếu mới vừa tải -->
              <img v-if="addCharRefImage" :src="addCharRefImage.dataUrl" class="ref-preview-img" />
              <!-- Tiếp theo: ảnh tham chiếu đã lưu -->
              <img v-else-if="editCharacterForm.ref_image"
                :src="editCharacterForm.ref_image.startsWith('http') ? editCharacterForm.ref_image : '/static/' + editCharacterForm.ref_image"
                class="ref-preview-img" />
              <!-- Cuối cùng: ảnh chính (mờ, gợi ý có thể tải ảnh tham chiếu thay) -->
              <img v-else-if="editCharacterForm.id && (editCharacterForm.image_url || editCharacterForm.local_path)"
                :src="assetImageUrl(editCharacterForm)"
                class="ref-preview-img" style="opacity:0.5" />
              <div v-else class="ref-upload-hint"><span class="ref-upload-icon">🖼</span><span>Bấm hoặc kéo ảnh tham chiếu vào</span></div>
            </div>
            <div v-if="addCharRefImage" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingCharAppearance" @click="doExtractFromRef('character')">Trích mô tả đặc điểm</el-button>
              <el-button size="small" @click="addCharRefImage = null">Gỡ</el-button>
            </div>
            <div v-else-if="editCharacterForm.ref_image" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingCharAppearance" @click="doExtractCharFromImage">Trích mô tả từ ảnh tham chiếu</el-button>
              <el-button size="small" @click="clearCharRefImage">Gỡ ảnh tham chiếu</el-button>
            </div>
            <div v-else-if="editCharacterForm.id && (editCharacterForm.image_url || editCharacterForm.local_path) && !editCharacterForm.appearance" class="ref-actions">
              <el-button size="small" :loading="extractingCharAppearance" @click="doExtractCharFromImage">Trích mô tả từ ảnh chính</el-button>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="Tên" required>
          <el-input v-model="editCharacterForm.name" placeholder="Tên nhân vật" />
        </el-form-item>
        <el-form-item label="Thân phận/vai trò">
          <el-select v-model="editCharacterForm.role" placeholder="Vui lòng chọn loại nhân vật" style="width:200px">
            <el-option value="main" label="Nhân vật chính" />
            <el-option value="supporting" label="Nhân vật phụ" />
            <el-option value="minor" label="Nhân vật phụ nhỏ" />
          </el-select>
        </el-form-item>
        <el-form-item label="Mô tả ngoại hình">
          <el-input v-model="editCharacterForm.appearance" type="textarea" :autosize="{ minRows: 4, maxRows: 10 }" placeholder="Mô tả ngoại hình để AI tạo ảnh, càng chi tiết càng tốt" />
        </el-form-item>
        <el-form-item label="Giới thiệu">
          <el-input v-model="editCharacterForm.description" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" placeholder="Giới thiệu lai lịch nhân vật, tham khảo cho tạo kịch bản" />
        </el-form-item>
        <el-form-item v-if="editCharacterForm.id">
          <template #label>
            <span style="font-size:12px;line-height:1.4;white-space:normal;word-break:break-all;display:inline-block;width:90px">Prompt tạo ảnh</span>
          </template>
          <div style="width:100%">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text-muted)">Prompt cuối cùng sau khi AI trau chuốt, dùng thẳng khi tạo ảnh bốn góc nhìn; sửa tay được</span>
              <el-button
                size="small"
                :loading="editCharacterPromptGenerating"
                @click="doGenerateCharacterPrompt"
              >Tạo lại prompt</el-button>
            </div>
            <el-input
              v-model="editCharacterForm.polished_prompt"
              type="textarea"
              :autosize="{ minRows: 5, maxRows: 16 }"
              :placeholder="editCharacterPromptGenerating ? 'AI đang tạo prompt, vui lòng chờ…' : 'Bấm “Tạo lại prompt” để AI tự tạo, hoặc nhập thẳng ở đây'"
              :disabled="editCharacterPromptGenerating"
              style="font-size:12px"
            />
          </div>
        </el-form-item>
        <!-- P0-2: điểm neo hình ảnh (identity_anchors) -->
        <el-form-item v-if="editCharacterForm.id" label="Đặc điểm nhận dạng">
          <div style="width:100%">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text-muted)">6 lớp đặc trưng hình ảnh do AI trích từ mô tả ngoại hình, để giữ nhân vật nhất quán trong ảnh tạo ra</span>
              <el-button
                size="small"
                :loading="extractingAnchors"
                :disabled="!editCharacterForm.appearance"
                @click="extractIdentityAnchors"
              >Trích đặc điểm nhận dạng</el-button>
            </div>
            <el-input
              v-if="editCharacterForm.identity_anchors"
              :value="typeof editCharacterForm.identity_anchors === 'string'
                ? editCharacterForm.identity_anchors
                : JSON.stringify(editCharacterForm.identity_anchors, null, 2)"
              type="textarea"
              :rows="4"
              readonly
              style="font-size:11px;font-family:monospace"
              placeholder="Bấm “Trích đặc điểm nhận dạng” để tạo"
            />
            <div v-else style="font-size:12px;color:var(--text-subtle);padding:4px 0">Chưa có đặc điểm nhận dạng, bấm “Trích đặc điểm nhận dạng” để trích tự động</div>
          </div>
        </el-form-item>
        <!-- P1-3: tạo hình nhiều giai đoạn (stages) -->
        <el-form-item v-if="editCharacterForm.id" label="Tạo hình nhiều giai đoạn">
          <div style="width:100%">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">
              Thay đổi tạo hình nhân vật giữa các tập, định dạng: mảng JSON [{"episode_range":[1,3],"appearance":"..."}]
            </div>
            <el-input
              v-model="editCharacterForm.stages"
              type="textarea"
              :rows="4"
              placeholder='Ví dụ:[{"episode_range":[1,5],"appearance":"Thiếu niên áo trắng"},{"episode_range":[6,10],"appearance":"Võ giả áo đen"}]'
              style="font-size:12px;font-family:monospace"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditCharacter = false">Huỷ</el-button>
        <el-button type="primary" :loading="editCharacterSaving" :disabled="!editCharacterForm?.name?.trim()" @click="submitEditCharacter">{{ editCharacterForm?.id ? 'Lưu' : 'Thêm' }}</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="showCharSd2Cert"
      title="Chi tiết xác thực SD2"
      width="min(720px, 92vw)"
      destroy-on-close
      class="sd2-cert-dialog"
    >
      <template v-if="charSd2CertPayload">
        <el-descriptions :column="1" border size="small" class="sd2-cert-desc">
          <el-descriptions-item label="ID tư liệu">
            <span class="sd2-cert-value">{{ charSd2CertPayload.hub_asset_id || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="asset_url">
            <code class="sd2-cert-value">{{ charSd2CertPayload.asset_url || '—' }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="Trạng thái">
            <span class="sd2-cert-value">{{ charSd2CertPayload.status || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="URL ảnh đăng ký">
            <span class="sd2-cert-value">{{ charSd2CertPayload.source_image_url || '—' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="charSd2CertPayload.sd2_provider" label="Bên cung cấp xác thực">
            <span class="sd2-cert-value">{{ charSd2CertPayload.sd2_provider }}</span>
          </el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <el-button @click="showCharSd2Cert = false">Đóng</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại sửa đạo cụ -->
    <el-dialog v-model="showEditProp" :title="editPropForm?.id ? 'Sửa đạo cụ' : 'Thêm đạo cụ'" width="75%" @close="onClosePropDialog">
      <el-form v-if="editPropForm" label-width="90px">
        <!-- Vùng tải ảnh tham chiếu (hiện cả khi thêm/sửa) -->
        <el-form-item label="Ảnh tham chiếu">
          <div class="ref-image-zone">
            <div class="ref-image-box" @click="addPropRefFileInput?.click()" @drop.prevent="onRefImageDrop('prop', $event)" @dragover.prevent>
              <img v-if="addPropRefImage" :src="addPropRefImage.dataUrl" class="ref-preview-img" />
              <img v-else-if="editPropForm.ref_image"
                :src="editPropForm.ref_image.startsWith('http') ? editPropForm.ref_image : '/static/' + editPropForm.ref_image"
                class="ref-preview-img" />
              <img v-else-if="editPropForm.id && (editPropForm.image_url || editPropForm.local_path)"
                :src="assetImageUrl(editPropForm)" class="ref-preview-img" style="opacity:0.5" />
              <div v-else class="ref-upload-hint"><span class="ref-upload-icon">🖼</span><span>Bấm hoặc kéo ảnh tham chiếu vào</span></div>
            </div>
            <div v-if="addPropRefImage" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingPropDesc" @click="doExtractFromRef('prop')">Trích mô tả đặc điểm</el-button>
              <el-button size="small" @click="addPropRefImage = null">Gỡ</el-button>
            </div>
            <div v-else-if="editPropForm.ref_image" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingPropDesc" @click="doExtractPropFromImage">Trích mô tả từ ảnh tham chiếu</el-button>
              <el-button size="small" @click="clearPropRefImage">Gỡ ảnh tham chiếu</el-button>
            </div>
            <div v-else-if="editPropForm.id && (editPropForm.image_url || editPropForm.local_path) && !editPropForm.description" class="ref-actions">
              <el-button size="small" :loading="extractingPropDesc" @click="doExtractPropFromImage">Trích mô tả từ ảnh chính</el-button>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="Tên" required>
          <el-input v-model="editPropForm.name" placeholder="Tên đạo cụ" />
        </el-form-item>
        <el-form-item label="Loại">
          <el-input v-model="editPropForm.type" placeholder="Ví dụ: vật phẩm, công trình" />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="editPropForm.description" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" placeholder="Mô tả đạo cụ" />
        </el-form-item>
        <el-form-item label="Prompt tạo ảnh">
          <div style="width:100%">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text-muted)">Prompt ảnh sau khi AI trau chuốt, dùng thẳng khi tạo ảnh; sửa tay được</span>
              <el-button size="small" :loading="editPropPromptGenerating" @click="doGeneratePropPrompt">Tạo lại prompt</el-button>
            </div>
            <el-input
              v-model="editPropForm.prompt"
              type="textarea"
              :autosize="{ minRows: 5, maxRows: 16 }"
              :placeholder="editPropPromptGenerating ? 'AI đang tạo prompt, vui lòng chờ…' : 'Bấm “Tạo lại prompt” để AI tự tạo, hoặc nhập thẳng ở đây'"
              :disabled="editPropPromptGenerating"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditProp = false">Huỷ</el-button>
        <el-button type="primary" :loading="editPropSaving" :disabled="!editPropForm?.name?.trim()" @click="submitEditProp">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại thêm/sửa bối cảnh -->
    <el-dialog v-model="showEditScene" :title="editSceneForm?.id ? 'Sửa bối cảnh' : 'Thêm bối cảnh'" width="75%" @close="onCloseSceneDialog">
      <el-form v-if="editSceneForm" label-width="90px">
        <!-- Vùng tải ảnh tham chiếu (hiện cả khi thêm/sửa) -->
        <el-form-item label="Ảnh tham chiếu">
          <div class="ref-image-zone">
            <div class="ref-image-box" @click="addSceneRefFileInput?.click()" @drop.prevent="onRefImageDrop('scene', $event)" @dragover.prevent>
              <img v-if="addSceneRefImage" :src="addSceneRefImage.dataUrl" class="ref-preview-img" />
              <img v-else-if="editSceneForm.ref_image"
                :src="editSceneForm.ref_image.startsWith('http') ? editSceneForm.ref_image : '/static/' + editSceneForm.ref_image"
                class="ref-preview-img" />
              <img v-else-if="editSceneForm.id && (editSceneForm.image_url || editSceneForm.local_path)"
                :src="assetImageUrl(editSceneForm)" class="ref-preview-img" style="opacity:0.5" />
              <div v-else class="ref-upload-hint"><span class="ref-upload-icon">🖼</span><span>Bấm hoặc kéo ảnh tham chiếu vào</span></div>
            </div>
            <div v-if="addSceneRefImage" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingSceneDesc" @click="doExtractFromRef('scene')">Trích mô tả đặc điểm</el-button>
              <el-button size="small" @click="addSceneRefImage = null">Gỡ</el-button>
            </div>
            <div v-else-if="editSceneForm.ref_image" class="ref-actions">
              <el-button type="primary" size="small" :loading="extractingSceneDesc" @click="doExtractSceneFromImage">Trích mô tả từ ảnh tham chiếu</el-button>
              <el-button size="small" @click="clearSceneRefImage">Gỡ ảnh tham chiếu</el-button>
            </div>
            <div v-else-if="editSceneForm.id && (editSceneForm.image_url || editSceneForm.local_path) && !editSceneForm.prompt" class="ref-actions">
              <el-button size="small" :loading="extractingSceneDesc" @click="doExtractSceneFromImage">Trích mô tả từ ảnh chính</el-button>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="Địa điểm" required>
          <el-input v-model="editSceneForm.location" placeholder="Ví dụ: rừng, lớp học" />
        </el-form-item>
        <el-form-item label="Thời gian">
          <el-input v-model="editSceneForm.time" placeholder="VD: ban ngày, chiều tối" />
        </el-form-item>
        <el-form-item label="Mô tả bối cảnh">
          <el-input v-model="editSceneForm.prompt" type="textarea" :autosize="{ minRows: 3, maxRows: 8 }" placeholder="Mô tả ngắn về bối cảnh, để AI tham khảo khi tạo ảnh bốn góc nhìn" />
        </el-form-item>
        <el-form-item v-if="editSceneForm.id">
          <template #label>
            <span style="font-size:12px;line-height:1.4;white-space:normal;word-break:break-all;display:inline-block;width:90px">Prompt ảnh đơn</span>
          </template>
          <div style="width:100%">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text-muted)">Prompt ảnh đầy đủ cho bối cảnh ảnh đơn (không gồm bố cục lưới bốn ô), dùng trực tiếp khi tạo ảnh; có thể sửa tay</span>
              <el-button size="small" :loading="editScenePromptGenerating" @click="doGenerateSceneSinglePrompt">Tạo lại prompt</el-button>
            </div>
            <el-input
              v-model="editSceneForm.polished_prompt_single"
              type="textarea"
              :autosize="{ minRows: 5, maxRows: 16 }"
              placeholder="Prompt bối cảnh ảnh đơn, tự tạo sau khi bấm nút “AI tạo” ở danh sách bối cảnh (không tích lưới bốn ô)"
              style="font-size:12px"
            />
          </div>
        </el-form-item>
        <el-form-item v-if="editSceneForm.id">
          <template #label>
            <span style="font-size:12px;line-height:1.4;white-space:normal;word-break:break-all;display:inline-block;width:90px">Prompt bốn góc nhìn</span>
          </template>
          <div style="width:100%">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text-muted)">Prompt ảnh bốn góc nhìn đầy đủ do AI tạo, dùng trực tiếp khi tạo ảnh; có thể sửa tay</span>
              <el-button size="small" :loading="editScenePromptGenerating" @click="doGenerateScenePrompt">Tạo lại prompt</el-button>
            </div>
            <el-input
              v-model="editSceneForm.polished_prompt"
              type="textarea"
              :autosize="{ minRows: 5, maxRows: 16 }"
              :placeholder="editScenePromptGenerating ? 'AI đang tạo prompt bốn góc nhìn, vui lòng đợi…' : 'Bấm “Tạo lại prompt” để AI tự tạo, hoặc nhập thẳng ở đây'"
              :disabled="editScenePromptGenerating"
              style="font-size:12px"
            />
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditScene = false">Huỷ</el-button>
        <el-button type="primary" :loading="editSceneSaving" :disabled="!editSceneForm?.location?.trim()" @click="submitEditScene">{{ editSceneForm?.id ? 'Lưu' : 'Thêm' }}</el-button>
      </template>
    </el-dialog>

    <!-- Thư viện nhân vật (thư viện của phim / mọi nhân vật của phim / thư viện nhóm) -->
    <el-dialog v-model="showCharLibrary" title="Thư viện nhân vật" width="720px" destroy-on-close class="library-dialog" @open="onCharLibraryDialogOpen">
      <el-tabs v-model="charLibraryTab" class="char-library-tabs" @tab-change="onCharLibraryTabChange">
        <el-tab-pane label="Thư viện nhân vật của phim" name="library">
          <div class="library-toolbar">
            <el-input v-model="charLibraryKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadCharLibrary()" />
          </div>
          <div v-loading="charLibraryLoading" class="library-list">
            <div v-for="item in charLibraryList" :key="'lib-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">{{ item.name || 'Chưa đặt tên' }}</div>
                <div class="library-item-desc">{{ (item.description || '').slice(0, 60) }}{{ (item.description || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isCharAddToEpisodeLoading('library', item.id)" :disabled="!currentEpisodeId" @click="onAddCharFromLibrary(item)">Thêm vào tập này</el-button>
                  <el-button size="small" @click="openEditCharLibrary(item)">Sửa</el-button>
                  <el-button size="small" type="danger" plain @click="onDeleteCharLibrary(item)">Xoá</el-button>
                </div>
              </div>
            </div>
            <div v-if="!charLibraryLoading && charLibraryList.length === 0" class="library-empty">Chưa có nhân vật nào trong thư viện của phim; hãy “Thêm vào thư viện phim” rồi xem tại đây</div>
          </div>
          <div class="library-pagination">
            <el-pagination
              v-model:current-page="charLibraryPage"
              v-model:page-size="charLibraryPageSize"
              :total="charLibraryTotal"
              :page-sizes="[10, 20, 50]"
              layout="total, sizes, prev, pager, next"
              @current-change="loadCharLibraryList"
              @size-change="loadCharLibraryList"
            />
          </div>
        </el-tab-pane>

        <el-tab-pane label="Mọi nhân vật của phim" name="drama">
          <div class="library-toolbar">
            <el-input v-model="dramaAllCharKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadDramaAllCharList()" />
          </div>
          <div v-loading="dramaAllCharLoading" class="library-list">
            <div v-for="item in dramaAllCharList" :key="'drama-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">
                  {{ item.name || 'Chưa đặt tên' }}
                  <el-tag v-if="item.role" size="small" type="info" style="margin-left: 6px">{{ charRoleLabel(item.role) }}</el-tag>
                </div>
                <div class="library-item-desc">{{ (item.description || item.appearance || '').slice(0, 60) }}{{ (item.description || item.appearance || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isCharAddToEpisodeLoading('drama', item.id)" :disabled="!currentEpisodeId" @click="onAddDramaCharToEpisode(item)">Thêm vào tập này</el-button>
                </div>
              </div>
            </div>
            <div v-if="!dramaAllCharLoading && dramaAllCharList.length === 0" class="library-empty">Phim chưa có nhân vật, hãy tạo ở bảng Nhân vật trước</div>
          </div>
          <div class="library-pagination">
            <el-pagination
              v-model:current-page="dramaAllCharPage"
              v-model:page-size="dramaAllCharPageSize"
              :total="dramaAllCharTotal"
              :page-sizes="[10, 20, 50]"
              layout="total, sizes, prev, pager, next"
              @current-change="loadDramaAllCharList"
              @size-change="loadDramaAllCharList"
            />
          </div>
        </el-tab-pane>

      </el-tabs>
      <template #footer>
        <el-button @click="showCharLibrary = false">Đóng</el-button>
      </template>
    </el-dialog>
    <!-- Sửa nhân vật dùng chung -->
    <el-dialog v-model="showEditCharLibrary" title="Sửa nhân vật dùng chung" width="440px" @close="editCharLibraryForm = null">
      <el-form v-if="editCharLibraryForm" label-width="80px">
        <el-form-item label="Tên">
          <el-input v-model="editCharLibraryForm.name" placeholder="Tên nhân vật" />
        </el-form-item>
        <el-form-item label="Phân loại">
          <el-input v-model="editCharLibraryForm.category" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="editCharLibraryForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Nhãn">
          <el-input v-model="editCharLibraryForm.tags" placeholder="Không bắt buộc, phân cách bằng dấu phẩy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditCharLibrary = false">Huỷ</el-button>
        <el-button type="primary" :loading="editCharLibrarySaving" @click="submitEditCharLibrary">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Chọn ảnh từ kho cho nhân vật, bối cảnh, đạo cụ -->
    <el-dialog v-model="showPropImagePicker" :title="'Chọn ảnh cho ' + PICKER_KINDS[pickerTargetType].label + ': ' + (propPickerTarget?.name || propPickerTarget?.location || '')" width="720px" class="library-dialog">
      <div class="prop-picker-toolbar">
        <el-radio-group v-model="propPickerKind" @change="loadPropPicker">
          <el-radio-button value="prop">Đạo cụ</el-radio-button>
          <el-radio-button value="scene">Bối cảnh</el-radio-button>
          <el-radio-button value="character">Nhân vật</el-radio-button>
        </el-radio-group>
        <el-radio-group v-model="propPickerSource" @change="loadPropPicker">
          <el-radio-button value="drama">Trong phim</el-radio-button>
          <el-radio-button value="material">Kho tư liệu</el-radio-button>
        </el-radio-group>
        <el-input v-model="propPickerKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 220px" @change="loadPropPicker" />
      </div>
      <div v-loading="propPickerLoading" class="prop-picker-grid">
        <button v-for="item in propPickerItems" :key="item.key" type="button" class="prop-picker-item" :title="item.description || item.name || item.location" @click="onPickPropImage(item)">
          <img :src="assetImageUrl(item)" alt="" />
          <span>{{ item.name || item.location }}</span>
        </button>
        <div v-if="!propPickerLoading && propPickerItems.length === 0" class="library-empty">
          {{ propPickerSource === 'drama' ? 'Phim này' : 'Kho tư liệu' }} chưa có ảnh {{ PICKER_KINDS[propPickerKind].label }} nào.
        </div>
      </div>
      <template #footer>
        <el-button @click="showPropImagePicker = false">Đóng</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showPropLibrary" title="Thư viện đạo cụ" width="720px" destroy-on-close class="library-dialog" @open="onPropLibraryDialogOpen">
      <el-tabs v-model="propLibraryTab" class="char-library-tabs" @tab-change="onPropLibraryTabChange">
        <el-tab-pane label="Thư viện đạo cụ của phim" name="library">
          <div class="library-toolbar">
            <el-input v-model="propLibraryKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadPropLibrary()" />
          </div>
          <div v-loading="propLibraryLoading" class="library-list">
            <div v-for="item in propLibraryList" :key="'plib-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">{{ item.name || 'Chưa đặt tên' }}</div>
                <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isPropAddToEpisodeLoading('library', item.id)" :disabled="!currentEpisodeId" @click="onAddPropFromLibrary(item)">Thêm vào tập này</el-button>
                  <el-button size="small" @click="openEditPropLibrary(item)">Sửa</el-button>
                  <el-button size="small" type="danger" plain @click="onDeletePropLibrary(item)">Xoá</el-button>
                </div>
              </div>
            </div>
            <div v-if="!propLibraryLoading && propLibraryList.length === 0" class="library-empty">Chưa có đạo cụ nào trong thư viện của phim; hãy “Thêm vào thư viện phim” rồi xem tại đây</div>
          </div>
          <div class="library-pagination">
            <el-pagination v-model:current-page="propLibraryPage" v-model:page-size="propLibraryPageSize" :total="propLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadPropLibraryList" @size-change="loadPropLibraryList" />
          </div>
        </el-tab-pane>
        <el-tab-pane label="Mọi đạo cụ của phim" name="drama">
          <div class="library-toolbar">
            <el-input v-model="dramaAllPropKeyword" placeholder="Tìm tên hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadDramaAllPropList()" />
          </div>
          <div v-loading="dramaAllPropLoading" class="library-list">
            <div v-for="item in dramaAllPropList" :key="'pdr-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">{{ item.name || 'Chưa đặt tên' }}</div>
                <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isPropAddToEpisodeLoading('drama', item.id)" :disabled="!currentEpisodeId" @click="onAddDramaPropToEpisode(item)">Thêm vào tập này</el-button>
                </div>
              </div>
            </div>
            <div v-if="!dramaAllPropLoading && dramaAllPropList.length === 0" class="library-empty">Phim chưa có đạo cụ, hãy tạo ở bảng Đạo cụ trước</div>
          </div>
          <div class="library-pagination">
            <el-pagination v-model:current-page="dramaAllPropPage" v-model:page-size="dramaAllPropPageSize" :total="dramaAllPropTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadDramaAllPropList" @size-change="loadDramaAllPropList" />
          </div>
        </el-tab-pane>
      </el-tabs>
      <template #footer>
        <el-button @click="showPropLibrary = false">Đóng</el-button>
      </template>
    </el-dialog>
    <!-- Sửa đạo cụ dùng chung -->
    <el-dialog v-model="showEditPropLibrary" title="Sửa đạo cụ dùng chung" width="440px" @close="editPropLibraryForm = null">
      <el-form v-if="editPropLibraryForm" label-width="80px">
        <el-form-item label="Tên">
          <el-input v-model="editPropLibraryForm.name" placeholder="Tên đạo cụ" />
        </el-form-item>
        <el-form-item label="Phân loại">
          <el-input v-model="editPropLibraryForm.category" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="editPropLibraryForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Nhãn">
          <el-input v-model="editPropLibraryForm.tags" placeholder="Không bắt buộc, phân cách bằng dấu phẩy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditPropLibrary = false">Huỷ</el-button>
        <el-button type="primary" :loading="editPropLibrarySaving" @click="submitEditPropLibrary">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Thư viện bối cảnh -->
    <el-dialog v-model="showSceneLibrary" title="Thư viện bối cảnh" width="720px" destroy-on-close class="library-dialog" @open="onSceneLibraryDialogOpen">
      <el-tabs v-model="sceneLibraryTab" class="char-library-tabs" @tab-change="onSceneLibraryTabChange">
        <el-tab-pane label="Thư viện bối cảnh của phim" name="library">
          <div class="library-toolbar">
            <el-input v-model="sceneLibraryKeyword" placeholder="Tìm địa điểm hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadSceneLibrary()" />
          </div>
          <div v-loading="sceneLibraryLoading" class="library-list">
            <div v-for="item in sceneLibraryList" :key="'slib-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">{{ item.location || item.time || 'Chưa đặt tên' }}</div>
                <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isSceneAddToEpisodeLoading('library', item.id)" :disabled="!currentEpisodeId" @click="onAddSceneFromLibrary(item)">Thêm vào tập này</el-button>
                  <el-button size="small" @click="openEditSceneLibrary(item)">Sửa</el-button>
                  <el-button size="small" type="danger" plain @click="onDeleteSceneLibrary(item)">Xoá</el-button>
                </div>
              </div>
            </div>
            <div v-if="!sceneLibraryLoading && sceneLibraryList.length === 0" class="library-empty">Chưa có bối cảnh nào trong thư viện của phim; hãy “Thêm vào thư viện phim” rồi xem tại đây</div>
          </div>
          <div class="library-pagination">
            <el-pagination v-model:current-page="sceneLibraryPage" v-model:page-size="sceneLibraryPageSize" :total="sceneLibraryTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadSceneLibraryList" @size-change="loadSceneLibraryList" />
          </div>
        </el-tab-pane>
        <el-tab-pane label="Mọi bối cảnh của phim" name="drama">
          <div class="library-toolbar">
            <el-input v-model="dramaAllSceneKeyword" placeholder="Tìm địa điểm hoặc mô tả" clearable style="width: 200px" @input="debouncedLoadDramaAllSceneList()" />
          </div>
          <div v-loading="dramaAllSceneLoading" class="library-list">
            <div v-for="item in dramaAllSceneList" :key="'sdr-' + item.id" class="library-item">
              <div class="library-item-cover" @click="openImagePreview(assetImageUrl(item))">
                <img v-if="item.image_url || item.local_path" :src="assetImageUrl(item)" alt="" />
                <span v-else class="library-item-placeholder">Chưa có ảnh</span>
              </div>
              <div class="library-item-info">
                <div class="library-item-name">{{ item.location || 'Chưa đặt tên' }}<span v-if="item.time" class="library-item-sub"> · {{ item.time }}</span></div>
                <div class="library-item-desc">{{ (item.description || item.prompt || '').slice(0, 60) }}{{ (item.description || item.prompt || '').length > 60 ? '…' : '' }}</div>
                <div class="library-item-actions">
                  <el-button size="small" type="primary" :loading="isSceneAddToEpisodeLoading('drama', item.id)" :disabled="!currentEpisodeId" @click="onAddDramaSceneToEpisode(item)">Thêm vào tập này</el-button>
                </div>
              </div>
            </div>
            <div v-if="!dramaAllSceneLoading && dramaAllSceneList.length === 0" class="library-empty">Phim chưa có bối cảnh, hãy tạo ở bảng Bối cảnh trước</div>
          </div>
          <div class="library-pagination">
            <el-pagination v-model:current-page="dramaAllScenePage" v-model:page-size="dramaAllScenePageSize" :total="dramaAllSceneTotal" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next" @current-change="loadDramaAllSceneList" @size-change="loadDramaAllSceneList" />
          </div>
        </el-tab-pane>
      </el-tabs>
      <template #footer>
        <el-button @click="showSceneLibrary = false">Đóng</el-button>
      </template>
    </el-dialog>
    <!-- Sửa bối cảnh dùng chung -->
    <el-dialog v-model="showEditSceneLibrary" title="Sửa bối cảnh dùng chung" width="440px" @close="editSceneLibraryForm = null">
      <el-form v-if="editSceneLibraryForm" label-width="80px">
        <el-form-item label="Địa điểm">
          <el-input v-model="editSceneLibraryForm.location" placeholder="Địa điểm bối cảnh" />
        </el-form-item>
        <el-form-item label="Thời gian">
          <el-input v-model="editSceneLibraryForm.time" placeholder="Ví dụ: tông sáng / ban đêm" />
        </el-form-item>
        <el-form-item label="Phân loại">
          <el-input v-model="editSceneLibraryForm.category" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Mô tả">
          <el-input v-model="editSceneLibraryForm.description" type="textarea" :rows="3" placeholder="Tuỳ chọn" />
        </el-form-item>
        <el-form-item label="Nhãn">
          <el-input v-model="editSceneLibraryForm.tags" placeholder="Không bắt buộc, phân cách bằng dấu phẩy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditSceneLibrary = false">Huỷ</el-button>
        <el-button type="primary" :loading="editSceneLibrarySaving" @click="submitEditSceneLibrary">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại sửa prompt phân cảnh -->
    <el-dialog
      v-model="showSbPromptDialog"
      :title="`Phân cảnh ${sbPromptTarget?.storyboard_number ?? ''} · Sửa prompt`"
      width="700px"
      @close="sbPromptTarget = null"
    >
      <el-form v-if="sbPromptTarget" label-width="0" class="sb-prompt-dialog-form">
        <!-- Khu ảnh -->
        <div class="sb-prompt-section-title">🖼 Prompt ảnh</div>
        <el-form-item label="">
          <div style="width:100%">
            <div style="font-size:12px; color:var(--text-muted); margin-bottom:4px;">Prompt gốc (ghi khi tạo phân cảnh, chỉ để tham khảo)</div>
            <el-input
              v-model="sbPromptImageText"
              type="textarea"
              :rows="4"
              placeholder="Mô tả gốc do AI ghi khi tạo phân cảnh"
            />
          </div>
        </el-form-item>
        <el-form-item label="">
          <div style="width:100%">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span style="font-size:12px; color:var(--text-muted);">Prompt tối ưu chung (chỉ cập nhật trường này, không ảnh hưởng prompt riêng của khung đầu/cuối/khung chính)</span>
              <el-button
                size="small"
                type="warning"
                plain
                :loading="sbPromptPolishing"
                @click="onPolishSbPrompt"
              >{{ sbPromptPolishedText ? 'Tạo lại' : 'Tạo ngay' }}</el-button>
            </div>
            <el-input
              v-model="sbPromptPolishedText"
              type="textarea"
              :rows="5"
              placeholder="Bấm “Tạo ngay” để trau chuốt prompt tối ưu chung (chỉ cập nhật trường này, không ảnh hưởng prompt riêng của khung đầu/cuối)"
            />
          </div>
        </el-form-item>
        <!-- Khu video -->
        <div class="sb-prompt-section-title" style="margin-top:12px;">🎬 Prompt video</div>
        <el-form-item label="">
          <el-input
            v-model="sbPromptVideoText"
            type="textarea"
            :rows="12"
            placeholder="Prompt tạo video (không bắt buộc, để trống thì hệ thống tự tạo)"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSbPromptDialog = false">Huỷ</el-button>
        <el-button type="primary" :loading="sbPromptSaving" @click="onSaveSbPromptDialog">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Trình sửa prompt khung đầu/cuối (hiện prompt đầy đủ gửi cho AI, sửa và lưu được) -->
    <el-dialog
      v-model="showFramePromptEditor"
      :title="`${editingFramePromptSlot === 'last' ? 'Khung cuối' : 'Khung đầu'} Prompt tạo ảnh · Sửa`"
      width="720px"
      destroy-on-close
    >
      <div class="frame-prompt-editor-body">
        <div class="frame-prompt-editor-hint">
          Prompt này được gửi thẳng cho AI để tạo ảnh khung đầu/cuối. Có thể sửa rồi lưu, sau đó bấm “Tạo” để dùng prompt mới.
        </div>

        <!-- Neo bố cục không gian (hợp đồng vị trí ưu tiên cao nhất do AI xuất khi tạo phân cảnh) -->
        <div v-if="editingFramePromptSb?.layout_description" class="frame-layout-anchor">
          <div class="frame-layout-anchor-label">Neo bố cục không gian của phân cảnh này (ràng buộc nhất quán khung đầu/cuối, ưu tiên cao nhất)</div>
          <div class="frame-layout-anchor-text">{{ editingFramePromptSb.layout_description }}</div>
          <div class="frame-layout-anchor-note">Khung đầu phải tạo vị trí ban đầu đúng theo đây; khung cuối giữ nguyên trái phải, khoảng cách, bố cục, chỉ thay đổi tư thế/biểu cảm/kết quả.</div>
        </div>

        <el-input
          v-model="editingFramePromptText"
          type="textarea"
          :rows="14"
          placeholder="Sửa tại đây prompt đầy đủ sẽ gửi cho AI tạo ảnh..."
          class="frame-prompt-editor-textarea"
        />
      </div>
      <template #footer>
        <el-button @click="showFramePromptEditor = false">Đóng</el-button>
        <el-button :loading="editingFramePromptRegenerating" @click="regenerateEditingFramePrompt">Tạo lại</el-button>
        <el-button type="primary" :loading="editingFramePromptSaving" @click="saveEditingFramePrompt">Lưu</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại sửa tham số video phân cảnh -->
    <el-dialog
      v-model="showVideoParamsDialog"
      :title="`Phân cảnh ${videoParamsTarget?.storyboard_number ?? ''} · Tham số video`"
      width="860px"
      destroy-on-close
      @close="onVideoParamsDialogClosed"
    >
      <el-form v-if="videoParamsTarget" label-width="115px" size="small" class="vp-dialog-form">
        <el-form-item label="Chế độ sáng tác">
          <el-radio-group
            :model-value="sbCreationMode[videoParamsTarget.id] === 'universal' ? 'universal' : 'classic'"
            size="small"
            @change="(v) => setSbCreationModeId(videoParamsTarget.id, v)"
          >
            <el-radio-button value="classic">Phân cảnh cổ điển</el-radio-button>
            <el-radio-button value="universal">Chế độ toàn năng</el-radio-button>
          </el-radio-group>
          <div class="vp-mode-hint">Chế độ toàn năng: ô giữa là mô tả đoạn; dùng khi tạo video <strong>Video đang bật trong Cấu hình AI</strong> (chuẩn giao tiếp <code>kling_omni</code> / <code>volcengine_omni</code>, hoặc “Seedance2 giá rẻ”, hoặc tích “Xác nhận hỗ trợ chế độ toàn năng”) và ghép ảnh tham chiếu bối cảnh/nhân vật/đạo cụ (không gồm ảnh chính của phân cảnh cổ điển). Các trường cổ điển vẫn giữ, chuyển lại lúc nào cũng được.</div>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="Tiêu đề">
              <el-input v-model="sbTitle[videoParamsTarget.id]" placeholder="Tiêu đề cảnh" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="Địa điểm">
              <el-input v-model="sbLocation[videoParamsTarget.id]" placeholder="Địa điểm bối cảnh" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="Thời gian">
              <el-input v-model="sbTime[videoParamsTarget.id]" placeholder="Sáng sớm/Buổi chiều" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="6">
            <el-form-item label="Thời lượng (giây)">
              <el-input-number v-model="sbDuration[videoParamsTarget.id]" :min="1" :max="60" style="width:100%" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="Cỡ cảnh">
              <el-select v-model="sbShotType[videoParamsTarget.id]" placeholder="Cỡ cảnh" style="width:100%">
                <el-option label="Toàn cảnh rộng" value="Toàn cảnh rộng" />
                <el-option label="Toàn cảnh" value="Toàn cảnh" />
                <el-option label="Trung cảnh" value="Trung cảnh" />
                <el-option label="Cận cảnh" value="Cận cảnh" />
                <el-option label="Đặc tả" value="Đặc tả" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="Chuyển động máy">
              <el-select v-model="sbMovement[videoParamsTarget.id]" placeholder="Chuyển động máy (khuyên dùng động)" style="width:100%" clearable filterable>
                <el-option-group label="Chuyển động cơ bản">
                  <el-option label="Cố định (ít dùng)" value="static" />
                  <el-option label="Đẩy máy vào" value="push" />
                  <el-option label="Kéo máy ra" value="pull" />
                  <el-option label="Lia ngang (trái/phải)" value="pan" />
                  <el-option label="Lia dọc (lên/xuống)" value="tilt" />
                  <el-option label="Máy bám theo/theo dõi" value="tracking" />
                  <el-option label="Nâng máy (cẩu lên)" value="crane_up" />
                  <el-option label="Hạ máy (cẩu xuống)" value="crane_dn" />
                  <el-option label="Quay vòng quanh" value="orbit" />
                  <el-option label="Cầm tay/rung lắc" value="handheld" />
                </el-option-group>
                <el-option-group label="Chuyển động nâng cao">
                  <el-option label="Đổi tiêu cự (zoom in/out)" value="zoom" />
                  <el-option label="Xoay/lộn ống kính (roll)" value="roll" />
                  <el-option label="Vẩy máy/lia nhanh" value="whip_pan" />
                  <el-option label="Xoắn ốc đi lên/xuống" value="spiral" />
                </el-option-group>
                <el-option-group label="Cảnh quay điện ảnh kết hợp">
                  <el-option label="Góc máy Hitchcock (đẩy + zoom)" value="hitchcock_zoom" />
                  <el-option label="Bullet time (quay vòng + slow motion)" value="bullet_time" />
                  <el-option label="Góc nghiêng Hà Lan + chuyển động" value="dutch_angle_move" />
                  <el-option label="Dolly kết hợp (dolly+track)" value="dolly_track" />
                  <el-option label="Quay vòng slow motion (slow-mo orbit)" value="slowmo_orbit" />
                </el-option-group>
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="Không khí">
              <el-input v-model="sbAtmosphere[videoParamsTarget.id]" placeholder="Không khí/cảm xúc" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="Góc nhìn ống kính">
              <div style="display:flex;gap:4px;flex-wrap:wrap">
                <el-select v-model="sbAngleS[videoParamsTarget.id]" placeholder="Cỡ cảnh" style="width:76px">
                  <el-option label="Đặc tả" value="close_up" />
                  <el-option label="Trung cảnh" value="medium" />
                  <el-option label="Toàn cảnh" value="wide" />
                </el-select>
                <el-select v-model="sbAngleV[videoParamsTarget.id]" placeholder="Độ ngẩng" style="width:86px">
                  <el-option label="Ngang tầm mắt" value="eye_level" />
                  <el-option label="Góc thấp ngước lên" value="low" />
                  <el-option label="Góc cao nhìn xuống" value="high" />
                  <el-option label="Góc sát đất ngước lên" value="worm" />
                </el-select>
                <el-select v-model="sbAngleH[videoParamsTarget.id]" placeholder="Hướng" style="width:80px">
                  <el-option label="Chính diện" value="front" />
                  <el-option label="Trước trái 45°" value="front_left" />
                  <el-option label="Bên trái" value="left" />
                  <el-option label="Sau trái 135°" value="back_left" />
                  <el-option label="Phía sau" value="back" />
                  <el-option label="Sau phải 135°" value="back_right" />
                  <el-option label="Bên phải" value="right" />
                  <el-option label="Trước phải 45°" value="front_right" />
                </el-select>
                <span v-if="sbAngleS[videoParamsTarget.id] && sbAngleV[videoParamsTarget.id] && sbAngleH[videoParamsTarget.id]"
                      style="font-size:11px;color:var(--text-muted);background:var(--bg-hover);padding:2px 6px;border-radius:4px;white-space:nowrap">
                  {{ angleToPromptFragment(sbAngleH[videoParamsTarget.id], sbAngleV[videoParamsTarget.id], sbAngleS[videoParamsTarget.id]).label }}
                </span>
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="Ánh sáng">
              <el-select v-model="sbLighting[videoParamsTarget.id]" placeholder="Phong cách ánh sáng" style="width:100%" clearable>
                <el-option label="Ánh sáng tự nhiên" value="natural" />
                <el-option label="Sáng thuận" value="front" />
                <el-option label="Sáng bên" value="side" />
                <el-option label="Ngược sáng" value="backlit" />
                <el-option label="Sáng đỉnh" value="top" />
                <el-option label="Sáng từ dưới" value="under" />
                <el-option label="Ánh sáng dịu" value="soft" />
                <el-option label="Ánh sáng kịch tính" value="dramatic" />
                <el-option label="Giờ vàng" value="golden_hour" />
                <el-option label="Giờ xanh" value="blue_hour" />
                <el-option label="Cảnh đêm" value="night" />
                <el-option label="Đèn neon" value="neon" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="Độ sâu trường ảnh">
              <el-select v-model="sbDof[videoParamsTarget.id]" placeholder="Độ sâu trường ảnh" style="width:100%" clearable>
                <el-option label="Độ sâu rất nông" value="extreme_shallow" />
                <el-option label="Độ sâu nông" value="shallow" />
                <el-option label="Độ sâu trung bình" value="medium" />
                <el-option label="Độ sâu lớn (nét toàn bộ)" value="deep" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <!-- Neo bố cục không gian: hợp đồng vị trí nhân vật ưu tiên cao nhất do AI xuất khi tạo phân cảnh (cốt lõi nhất quán khung đầu/cuối) -->
        <el-form-item label="Neo bố cục không gian (ràng buộc vị trí nhân vật ở khung đầu/cuối)">
          <div style="display:flex; gap:8px; align-items:flex-start; width:100%">
            <el-input
              v-model="sbLayoutDescription[videoParamsTarget.id]"
              type="textarea"
              :rows="3"
              placeholder="VD: nữ chính đứng ở một phần ba bên trái, nhìn thẳng ống kính; nam chính đứng phía sau bên phải, nghiêng người nhìn nữ chính; trung cảnh, bố cục hai người, cân bằng ổn định"
              style="flex:1"
            />
            <el-button
              size="small"
              :loading="regeneratingLayoutSbIds.has(videoParamsTarget.id)"
              @click="onRegenerateLayoutDescription(videoParamsTarget)"
              style="margin-top:4px; white-space:nowrap"
            >
              AI tạo lại/tối ưu
            </el-button>
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;line-height:1.35">
            Ràng buộc không gian ưu tiên cao nhất (khoá vị trí ở khung đầu/cuối). AI có thể tham khảo phân cảnh trước sau để tạo lại/tối ưu khi bấm nút bên phải.
          </div>
        </el-form-item>

        <el-form-item label="Hành động">
          <el-input v-model="sbAction[videoParamsTarget.id]" type="textarea" :rows="2" placeholder="Mô tả hành động" />
        </el-form-item>
        <el-form-item label="Lời thoại">
          <el-input v-model="sbDialogue[videoParamsTarget.id]" type="textarea" :rows="2" placeholder="Lời thoại nhân vật" />
        </el-form-item>
        <el-form-item label="Lời dẫn thuyết minh">
          <el-input v-model="sbNarration[videoParamsTarget.id]" type="textarea" :rows="2" class="sb-narration-input" placeholder="Lời dẫn ngoài hình / thuyết minh kiểu phim tài liệu (tách khỏi thoại)" />
        </el-form-item>
        <el-form-item v-if="canSplitSbByAudio(videoParamsTarget)" label="Thoại nhiều nhân vật">
          <div class="sb-split-audio-row">
            <p class="sb-split-audio-tip">
              Cảnh này có nhiều câu thoại hoặc “thoại + lời dẫn”, Seedance dễ lẫn giọng trong cùng cảnh. Có thể tách thành nhiều phân cảnh (mỗi cảnh chỉ một người nói hoặc chỉ lời dẫn) rồi tạo video riêng.
            </p>
            <el-button
              type="warning"
              plain
              :loading="splitByAudioLoading"
              @click="onSplitSbByAudio(videoParamsTarget)"
            >
              Tách cảnh theo thoại
            </el-button>
          </div>
        </el-form-item>
        <el-form-item label="Kết quả hình ảnh">
          <el-input v-model="sbResult[videoParamsTarget.id]" type="textarea" :rows="2" placeholder="Hình ảnh sau khi hành động hoàn tất" />
        </el-form-item>
        <el-form-item label="Prompt video">
          <div class="vp-video-prompt-hint">Sau khi lưu, hệ thống tự tạo theo quy tắc mới nhất từ các trường trên (gồm neo giọng nhân vật).</div>
          <el-input
            v-if="videoParamsTarget?.video_prompt"
            :model-value="videoParamsTarget.video_prompt"
            type="textarea"
            :rows="3"
            readonly
            style="color:var(--text-muted);margin-top:8px"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showVideoParamsDialog = false">Huỷ</el-button>
        <el-button type="primary" :loading="videoParamsSaving" @click="onSaveVideoParams">Lưu và cập nhật</el-button>
      </template>
    </el-dialog>

    <!-- P1-2: Hộp thoại nhập tiểu thuyết -->
    <el-dialog v-model="showNovelImport" title="Nhập tiểu thuyết/văn bản dài" width="600px" @close="novelImportReset">
      <div class="novel-import-dialog">
        <p style="color:var(--text-muted);font-size:13px;margin-bottom:12px">Hỗ trợ dán văn bản tiểu thuyết hoặc tải file txt, AI tự nhận chương và chuyển thành các tập kịch bản</p>
        <el-tabs v-model="novelImportMode">
          <el-tab-pane label="Dán văn bản" name="text">
            <el-input
              v-model="novelText"
              type="textarea"
              :rows="10"
              placeholder="Dán nội dung tiểu thuyết, AI sẽ tự nhận diện chương..."
            />
          </el-tab-pane>
          <el-tab-pane label="Tải file lên" name="file">
            <el-upload
              drag
              :auto-upload="false"
              :on-change="onNovelFileChange"
              accept=".txt,.md"
              :show-file-list="false"
            >
              <el-icon class="el-icon--upload"><DocumentAdd /></el-icon>
              <div class="el-upload__text">Kéo file .txt / .md vào đây, hoặc <em>Bấm để tải lên</em></div>
            </el-upload>
            <div v-if="novelFileName" style="margin-top:8px;font-size:13px;color:var(--info)">Đã chọn: {{ novelFileName }}</div>
          </el-tab-pane>
        </el-tabs>
        <div class="novel-import-options" style="margin-top:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:6px;font-size:13px">
            <span>Số tập nhập tối đa:</span>
            <el-input-number v-model="novelMaxChapters" :min="1" :max="20" size="small" style="width:100px" />
          </div>
          <el-checkbox v-model="novelAiSummarize" size="small">AI chuyển sang định dạng kịch bản (tốn Token)</el-checkbox>
        </div>
      </div>
      <template #footer>
        <el-button @click="showNovelImport = false">Huỷ</el-button>
        <el-button type="primary" :loading="novelImporting" @click="onImportNovel">Bắt đầu nhập</el-button>
      </template>
    </el-dialog>

    <!-- Hộp thoại cấu hình AI (không chuyển trang, tránh mất nội dung) -->
    <el-dialog v-model="showAiConfigDialog" title="Cấu hình AI" width="90%" destroy-on-close class="ai-config-dialog">
      <AIConfigContent v-if="showAiConfigDialog" />
    </el-dialog>

    <!-- Phóng to ảnh: bấm lớp phủ hoặc ảnh để đóng -->
    <Teleport to="body">
      <div
        v-if="previewImageUrl"
        class="image-preview-overlay"
        @click="closeImagePreview"
      >
        <img :src="previewImageUrl" alt="" class="image-preview-img" @click.stop="closeImagePreview" />
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { imageLocalPath } from '@/utils/mediaUrl'
import { imageStepProgress, storyboardStatus } from '@/utils/storyboardStatus'
import { ref, computed, onMounted, onBeforeUnmount, watch, reactive, nextTick } from 'vue'
import { useAgentContext } from '@/stores/agentContext'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Setting, Plus, Minus, Sunny, Moon, MagicStick, Upload, Delete, Check, Loading, WarningFilled, User, Box, Picture, Film, VideoCamera, Document, InfoFilled, Refresh, ZoomIn, QuestionFilled, DocumentAdd, Expand, Fold, VideoPlay, Grid, Close } from '@element-plus/icons-vue'
import { useTheme } from '@/composables/useTheme'
import { useFilmStore } from '@/stores/film'
import { useGenerationTaskStore, GEN_RESOURCE } from '@/stores/generationTaskStore'
import { syncGeneratingSetsFromStore, buildEpisodeContext, buildExtractTaskMeta, isEpisodeExtractRunning } from '@/composables/useGenerationTaskSync'
import { dramaAPI } from '@/api/drama'
import { generationAPI } from '@/api/generation'
import { aiAPI } from '@/api/ai'
import { characterAPI } from '@/api/characters'
import { propAPI } from '@/api/props'
import { sceneAPI } from '@/api/scenes'
import { taskAPI } from '@/api/task'
import { imagesAPI } from '@/api/images'
import { videosAPI } from '@/api/videos'
import { exportEpisode } from '@/utils/studioExport'
import { narrationSrt } from '@/utils/videoEditTimeline'
import { videoEditAPI } from '@/api/videoEdits'
import { defaultVideoResolution } from '@/utils/videoResolution'
import { storyboardsAPI } from '@/api/storyboards'
import { uploadAPI } from '@/api/upload'
import { characterLibraryAPI } from '@/api/characterLibrary'
import { sceneLibraryAPI } from '@/api/sceneLibrary'
import { propLibraryAPI } from '@/api/propLibrary'
import { mergePickerImages } from '@/utils/mergePickerImages'
import { storyboardLibraryPayload } from '@/utils/storyboardLibraryPayload'
import { generationSettingsAPI } from '@/api/prompts'
import { parseScriptIntoEpisodes, episodesListToPlainScript } from '@/utils/scriptEpisodes'
import { canUseUniversalOmniVideoApi } from '@/utils/videoOmniSupport'
import { linkedTailFrame, omniVideoInput } from '@/utils/omniTailFrame'
import { exportStoryboardSheet } from '@/utils/exportStoryboardSheet'
import StylePickerButton from '@/components/StylePickerButton.vue'
import AIConfigContent from '@/components/AIConfigContent.vue'
import UniversalSegmentOmniAtEditor from '@/components/UniversalSegmentOmniAtEditor.vue'
import {
  generationStyleOptions,
  getStylePromptEn,
  getStylePromptZh,
  stylePromptMetadataForSave,
  backfillDramaStylePromptMetadataIfNeeded,
  CUSTOM_STYLE_VALUE,
} from '@/constants/styleOptions'
import { useNavigation } from '@/composables/filmCreate/useNavigation'
import { runGenerateStoryFromPremise } from '@/composables/useStoryGeneration'
import { useCharacters } from '@/composables/filmCreate/useCharacters'
import { useProps as usePropsComposable } from '@/composables/filmCreate/useProps'
import { useScenes } from '@/composables/filmCreate/useScenes'

const route = useRoute()
const router = useRouter()
const store = useFilmStore()
const genStore = useGenerationTaskStore()
const { isDark, toggle: toggleTheme } = useTheme()
const { videoResolution: storeVideoResolution } = storeToRefs(store)

// ── Composable: Navigation ─────────────────────────────
const { navCollapsed, storyboardMenuExpanded, toggleNav, scrollToTop, scrollToAnchor } = useNavigation()

function goList() {
  router.push('/')
}

function goCanvasMode() {
  if (!dramaId.value) return
  const query = selectedEpisodeId.value ? { episode: String(selectedEpisodeId.value) } : {}
  router.push({ path: `/film/${dramaId.value}/canvas`, query })
}


const showAiConfigDialog = ref(false)
/** Cấu hình video mặc định là "Video từ ảnh": mọi nút tạo video đều dựng từ ảnh, không gọi AI */
const localImageVideoDefault = ref(false)
async function refreshLocalImageVideoDefault() {
  const cfg = await getActiveVideoAiConfig()
  localImageVideoDefault.value = cfg?.provider === 'local_image'
  return localImageVideoDefault.value
}
watch(showAiConfigDialog, (open) => {
  if (!open) {
    invalidateActiveVideoAiConfigCache()
    refreshLocalImageVideoDefault()
  }
})
const storyInput = ref('')
const storyStyle = ref('')
const storyType = ref('')
const storyEpisodeCount = ref(1)
const storyGenerating = ref(false)
/** Bàn làm việc kịch bản: create sáng tác | select chọn xem trước */
const scriptWorkbenchMode = ref('create')
const showSelectScriptDialog = ref(false)
const selectScriptLoading = ref(false)
const selectScriptImporting = ref(false)
const selectScriptDramas = ref([])
/** Danh sách hộp thoại chọn kịch bản: loại dự án đang mở, tránh bấm “Nhập” vào chính nó */
const selectableScriptDramas = computed(() => {
  const cur = store.dramaId
  const list = selectScriptDramas.value || []
  if (cur == null) return list
  return list.filter((d) => Number(d.id) !== Number(cur))
})
const selectPreviewEpisodeId = ref('')
// P1-2: Nhập tiểu thuyết
const showNovelImport = ref(false)
const novelImportMode = ref('text')
const novelText = ref('')
const novelFileName = ref('')
const novelFileContent = ref('')
const novelMaxChapters = ref(10)
const novelAiSummarize = ref(false)
const novelImporting = ref(false)
const scriptTitle = ref('')
const selectedEpisodeId = ref(null)
/** Dùng để khôi phục tập đang chọn sau khi lưu (backend chèn lại nên id đổi, khớp theo episode_number) */
const savedCurrentEpisodeNumber = ref(1)
const scriptLanguage = ref('zh')
const scriptStoryboardStyle = ref('')
const scriptGenerating = ref(false)
const isStoryGenRunning = computed(() => {
  if (storyGenerating.value || scriptGenerating.value) return true
  return genStore.getAllRunningTasks().some(
    (t) => Number(t.dramaId) === Number(dramaId.value) && t.resourceType === GEN_RESOURCE.GENERATE_STORY
  )
})
const generationStyle = ref('')
const customStylePrompt = ref('')
const projectAspectRatio = ref('16:9')
const videoClipDuration = ref(5)

/** Tìm đối tượng phong cách theo value */
function _findStyleOption(val) {
  for (const group of generationStyleOptions) {
    const found = group.options.find(o => o.value === val)
    if (found) return found
  }
  return null
}

/** Prompt tiếng Anh gửi cho AI ảnh/video (hiệu quả nhất);
 *  không có promptEn thì dùng prompt, rồi đến giá trị gốc;
 *  khi là custom trả về mô tả người dùng nhập, tránh ghi nguyên chữ "custom" vào prompt */
function getSelectedStylePrompt() {
  const val = (generationStyle.value || '').toString().trim()
  if (!val) return undefined
  if (val === CUSTOM_STYLE_VALUE) {
    const text = (customStylePrompt.value || '').toString().trim()
    return text || undefined
  }
  const opt = _findStyleOption(val)
  if (opt) return opt.promptEn || opt.prompt || val
  return val
}

/** Mô tả phong cách tiếng Việt (để hiển thị hoặc ghép prompt bối cảnh) */
function getSelectedStylePromptZh() {
  const val = (generationStyle.value || '').toString().trim()
  if (!val) return undefined
  if (val === CUSTOM_STYLE_VALUE) {
    const text = (customStylePrompt.value || '').toString().trim()
    return text || undefined
  }
  const opt = _findStyleOption(val)
  if (opt) return opt.prompt || opt.promptEn || val
  return val
}

function projectStylePromptMetadata() {
  return stylePromptMetadataForSave(generationStyle.value, customStylePrompt.value)
}

const scriptContent = computed({
  get: () => store.scriptContent,
  set: (v) => store.setScriptContent(v)
})
/** Lựa chọn của dự án; chưa chọn thì theo loại video đang dùng. Đổi là lưu ngay vào dự án. */
const videoResolution = computed({
  get: () => storeVideoResolution.value || defaultVideoResolution(localImageVideoDefault.value ? 'local_image' : ''),
  set: (v) => {
    storeVideoResolution.value = v
    saveProjectSettings(false)
  },
})

const dramaId = computed(() => store.dramaId)
const characters = computed(() => store.characters)
const scenes = computed(() => store.scenes)
const props = computed(() => store.props)
const storyboards = computed(() => store.storyboards)
const currentEpisode = computed(() => store.currentEpisode)
const currentEpisodeId = computed(() => store.currentEpisode?.id ?? null)

function trackFilmCreateAction(_action, _payload = {}) {
  // Bản đơn máy: không gửi số liệu theo dõi
}
/** Địa chỉ phát phim đã xuất của tập hiện tại (xem trước ở bước 8) */
const currentEpisodeVideoUrl = computed(() => {
  const url = currentEpisode.value?.video_url
  if (!url || !String(url).trim()) return ''
  const s = String(url).trim()
  if (s.startsWith('http://') || s.startsWith('https://')) return s
  return '/static/' + s.replace(/^\//, '')
})

const storyboardGenerating = computed(() =>
  isEpisodeExtractRunning(genStore, dramaId.value, currentEpisodeId.value, GEN_RESOURCE.GENERATE_STORYBOARD)
)
/** Sau khi tạo phân cảnh hàng loạt, trau chuốt lần lượt từng đoạn toàn năng theo thứ tự cảnh (chỉ khi tích chế độ toàn năng, cảnh là universal và có nội dung) */
const universalOmniPolishRunning = ref(false)
const universalOmniPolishAbort = ref(false)
const universalOmniPolishProgress = ref({ current: 0, total: 0, label: '' })
const sbTruncatedWarning = ref(false)
const sbTruncatedDismissed = ref(false)
// Quy trình một chạm toàn bộ
const pipelineRunning = ref(false)
const pipelinePaused = ref(false)
const pipelineAbortRequested = ref(false)
const pipelineErrorLog = ref([])
const pipelineCurrentStep = ref('')
const pipelineStepIndex = ref(0)    // số bước hiện tại (bắt đầu từ 1)
/** Toàn quy trình 10 bước; khung văn bản chỉ gồm 4 bước đầu */
const pipelineStepTotal = ref(10)
let pipelineResolveResume = null
// Đếm ngược (khoảng chờ xác nhận giữa hai giai đoạn tạo)
const pipelineCountdown = ref(0)      // số giây còn lại, 0 là không đếm ngược
const pipelineCountdownMsg = ref('')  // Chú thích đếm ngược
const pipelineConcurrency = ref(3)
const pipelineVideoConcurrency = ref(3)
const pipelineActiveTasks = reactive(new Set())

async function loadPipelineConcurrency() {
  try {
    const res = await generationSettingsAPI.get()
    pipelineConcurrency.value = Math.max(1, Number(res?.concurrency) || 3)
    pipelineVideoConcurrency.value = Math.max(1, Number(res?.video_concurrency) || 3)
  } catch (_) {}
}

/**
 * Bộ chạy hàng loạt có giới hạn song song.
 * @param {Array} items - danh sách mục cần xử lý
 * @param {number} concurrency - số luồng song song tối đa
 * @param {Function} fn - async (item, index) => void, bên trong có thể throw hoặc return {paused}
 * @param {{ getLabel?: (item) => string }} options
 * @returns {Promise<{paused: boolean}>}
 */
async function runConcurrently(items, concurrency, fn, options = {}) {
  let index = 0
  let anyPaused = false
  const getLabel = options.getLabel || (() => null)

  async function worker() {
    while (index < items.length) {
      const i = index++
      const item = items[i]
      const label = getLabel(item)
      if (label) pipelineActiveTasks.add(label)
      try {
        const result = await fn(item, i)
        if (result && typeof result === 'object' && result.paused) {
          anyPaused = true
          return
        }
      } finally {
        if (label) pipelineActiveTasks.delete(label)
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  await Promise.allSettled(workers)
  return { paused: anyPaused }
}
// ── Composable: Characters ────────────────────────────
const {
  showEditCharacter, editCharacterForm, editCharacterSaving, editCharacterPromptGenerating,
  extractingCharAppearance, extractingAnchors, addCharRefImage, addCharRefFileInput,
  charactersGenerating, generatingCharIds, sd2CertifyingId, showCharSd2Cert, charSd2CertPayload,
  sd2VoiceUploadingId,
  showCharLibrary, charLibraryList, charLibraryLoading, charLibraryPage, charLibraryPageSize,
  charLibraryTotal, charLibraryKeyword, charLibraryTab,
  dramaAllCharList, dramaAllCharLoading, dramaAllCharPage, dramaAllCharPageSize, dramaAllCharTotal, dramaAllCharKeyword,
  showEditCharLibrary, editCharLibraryForm,
  editCharLibrarySaving, addingCharToLibraryId, addingCharToMaterialId, addingCharFromLibraryId,
  charRoleLabel, onGenerateCharacters: onGenerateCharactersRaw, openAddCharacter, stopCharacterPromptPoll, editCharacter,
  saveCharRefImageIfAny, submitEditCharacter, doGenerateCharacterPrompt, doExtractCharFromImage,
  extractIdentityAnchors, clearCharRefImage, onCloseCharDialog, onDeleteCharacter, onGenerateCharacterImage, onSd2CertifyCharacter, onSd2CertifyRefresh, sd2ActionLabel, onSd2PrimaryAction, openCharSd2CertDialog,
  onSd2VoicePrimaryAction, onSd2VoiceReplace, sd2VoiceActionLabel, playSd2Voice,
  loadCharLibraryList, debouncedLoadCharLibrary, loadDramaAllCharList, debouncedLoadDramaAllCharList,
  onCharLibraryDialogOpen, onCharLibraryTabChange, isCharAddToEpisodeLoading,
  openEditCharLibrary, submitEditCharLibrary,
  onDeleteCharLibrary, onAddCharacterToLibrary, onAddCharacterToMaterialLibrary,
  onAddCharFromLibrary, onAddDramaCharToEpisode,
} = useCharacters({ store, dramaId, currentEpisodeId, getSelectedStyle, loadDrama, pollTask, pollUntilResourceHasImage, hasAssetImage })

// ── Composable: Props ──────────────────────────────────
const {
  showAddProp, addPropSaving, addPropForm,
  showEditProp, editPropForm, editPropSaving, editPropPromptGenerating,
  extractingPropDesc, addPropRefImage, addPropRefFileInput,
  addPropAddRefImage, addPropAddRefFileInput, extractingPropAddDesc,
  propsExtracting, generatingPropIds,
  showPropLibrary, propLibraryList, propLibraryLoading, propLibraryPage, propLibraryPageSize,
  propLibraryTotal, propLibraryKeyword, propLibraryTab,
  dramaAllPropList, dramaAllPropLoading, dramaAllPropPage, dramaAllPropPageSize, dramaAllPropTotal, dramaAllPropKeyword,
  showEditPropLibrary, editPropLibraryForm,
  editPropLibrarySaving, addingPropToLibraryId, addingPropToMaterialId, addingPropFromLibraryId,
  onExtractProps: onExtractPropsRaw, stopPropPromptPoll, editProp, doGeneratePropPrompt, savePropRefImageIfAny,
  clearPropRefImage, doExtractPropFromImage, submitEditProp, submitAddProp,
  onClosePropDialog, onDeleteProp, onGeneratePropImage,
  loadPropLibraryList, debouncedLoadPropLibrary, loadDramaAllPropList, debouncedLoadDramaAllPropList,
  onPropLibraryDialogOpen, onPropLibraryTabChange, isPropAddToEpisodeLoading,
  openEditPropLibrary, submitEditPropLibrary,
  onDeletePropLibrary, onAddPropToLibrary, onAddPropToMaterialLibrary,
  onAddPropFromLibrary, onAddDramaPropToEpisode,
  doExtractFromRef2,
} = usePropsComposable({ store, dramaId, currentEpisodeId, getSelectedStyle, loadDrama, pollTask, pollUntilResourceHasImage, hasAssetImage })

// ── Composable: Scenes ─────────────────────────────────
const {
  showEditScene, editSceneForm, editSceneSaving, editScenePromptGenerating,
  extractingSceneDesc, addSceneRefImage, addSceneRefFileInput,
  scenesExtracting, generatingSceneIds,
  // State bổ sung cho bối cảnh nhiều góc nhìn (do FilmCreate quản lý)
  showSceneLibrary, sceneLibraryList, sceneLibraryLoading, sceneLibraryPage, sceneLibraryPageSize,
  sceneLibraryTotal, sceneLibraryKeyword, sceneLibraryTab,
  dramaAllSceneList, dramaAllSceneLoading, dramaAllScenePage, dramaAllScenePageSize, dramaAllSceneTotal, dramaAllSceneKeyword,
  showEditSceneLibrary, editSceneLibraryForm,
  editSceneLibrarySaving, addingSceneToLibraryId, addingSceneToMaterialId, addingSceneFromLibraryId,
  onExtractScenes: onExtractScenesRaw, openAddScene, stopScenePromptPoll, editScene, doGenerateScenePrompt, doGenerateSceneSinglePrompt,
  saveSceneRefImageIfAny, clearSceneRefImage, doExtractSceneFromImage, submitEditScene,
  onCloseSceneDialog, onDeleteScene, onGenerateSceneImage,
  loadSceneLibraryList, debouncedLoadSceneLibrary, loadDramaAllSceneList, debouncedLoadDramaAllSceneList,
  onSceneLibraryDialogOpen, onSceneLibraryTabChange, isSceneAddToEpisodeLoading,
  openEditSceneLibrary, submitEditSceneLibrary,
  onDeleteSceneLibrary, onAddSceneToLibrary, onAddSceneToMaterialLibrary,
  onAddSceneFromLibrary, onAddDramaSceneToEpisode,
} = useScenes({ store, dramaId, currentEpisodeId, getSelectedStyle, scriptLanguage, loadDrama, pollTask, pollUntilResourceHasImage, hasAssetImage, dramaAPI })

async function onGenerateCharacters() {
  trackFilmCreateAction('generate_characters_click')
  const beforeCount = (store.currentEpisode?.characters || []).length
  try {
    await onGenerateCharactersRaw()
    const afterCount = (store.currentEpisode?.characters || []).length
    trackFilmCreateAction('generate_characters_complete', {
      extra: { before_count: beforeCount, after_count: afterCount },
    })
  } catch (e) {
    trackFilmCreateAction('generate_characters_failed', {
      extra: { message: String(e?.message || 'failed').slice(0, 120) },
    })
    throw e
  }
}

async function onExtractProps() {
  trackFilmCreateAction('extract_props_click')
  const beforeCount = (store.props || []).length
  try {
    await onExtractPropsRaw()
    const afterCount = (store.props || []).length
    trackFilmCreateAction('extract_props_complete', {
      extra: { before_count: beforeCount, after_count: afterCount },
    })
  } catch (e) {
    trackFilmCreateAction('extract_props_failed', {
      extra: { message: String(e?.message || 'failed').slice(0, 120) },
    })
    throw e
  }
}

async function onExtractScenes() {
  trackFilmCreateAction('extract_scenes_click')
  const beforeCount = (store.currentEpisode?.scenes || []).length
  try {
    await onExtractScenesRaw()
    const afterCount = (store.currentEpisode?.scenes || []).length
    trackFilmCreateAction('extract_scenes_complete', {
      extra: { before_count: beforeCount, after_count: afterCount },
    })
  } catch (e) {
    trackFilmCreateAction('extract_scenes_failed', {
      extra: { message: String(e?.message || 'failed').slice(0, 120) },
    })
    throw e
  }
}



// Trạng thái thu gọn của bảng quản lý tài nguyên và các khối con
const resourcePanelCollapsed = ref(false)
const charactersBlockCollapsed = ref(false)
const propsBlockCollapsed = ref(false)
const scenesBlockCollapsed = ref(false)
const sceneUseQuadGrid = ref(false)
const propUseQuadGrid = ref(false)  // bốn góc nhìn đạo cụ (cùng cấp với lưới bốn ô của bối cảnh)

// Trạng thái sửa trong dòng của phân cảnh (lưu theo storyboard id)
// navCollapsed/storyboardMenuExpanded/toggleNav → đã chuyển sang composable useNavigation

/** Trạng thái các bước ở thanh điều hướng trái */
const navSteps = computed(() => {
  const epRunning = genStore.getRunningForEpisode(dramaId.value, currentEpisodeId.value)
  // Kịch bản
  const hasScript = !!(scriptContent?.value?.trim())
  const scriptStatus = isStoryGenRunning.value
    ? 'generating'
    : hasScript ? 'done' : 'pending'

  // Nhân vật
  const charList = characters.value || []
  const charGen = charactersGenerating.value || generatingCharIds.size > 0
    || epRunning.some((t) => t.resourceType === GEN_RESOURCE.CHAR_IMAGE || t.resourceType === GEN_RESOURCE.EXTRACT_CHARACTERS)
  const charStep = imageStepProgress(charList, hasAssetImage, charGen)

  // Đạo cụ
  const propList = props.value || []
  const propGen = propsExtracting.value || generatingPropIds.size > 0
    || epRunning.some((t) => t.resourceType === GEN_RESOURCE.PROP_IMAGE || t.resourceType === GEN_RESOURCE.EXTRACT_PROPS)
  const propStep = imageStepProgress(propList, hasAssetImage, propGen)

  // Bối cảnh
  const sceneList = scenes.value || []
  const sceneGen = scenesExtracting.value || generatingSceneIds.size > 0
    || epRunning.some((t) => t.resourceType === GEN_RESOURCE.SCENE_IMAGE || t.resourceType === GEN_RESOURCE.EXTRACT_SCENES)
  const sceneStep = imageStepProgress(sceneList, hasAssetImage, sceneGen)

  // Kịch bản phân cảnh
  const sbList = storyboards.value || []
  const sbScriptDone = sbList.length > 0
  const sbScriptGen = storyboardGenerating.value || universalOmniPolishRunning.value
    || epRunning.some((t) => t.resourceType === GEN_RESOURCE.GENERATE_STORYBOARD)
  const sbScriptStatus = sbScriptGen ? 'generating' : sbScriptDone ? 'done' : 'pending'

  // Ảnh phân cảnh: cảnh toàn năng không cần, trừ khi video được dựng từ chính ảnh phân cảnh
  const sbImgReady = (sb) => hasSbImage(sb) || (!localImageVideoDefault.value && isSbUniversalMode(sb.id))
  const sbImgGen = generatingSbImageIds.size > 0 || batchImageRunning.value || epRunning.some((t) =>
    t.resourceType === GEN_RESOURCE.SB_IMAGE
    || t.resourceType === GEN_RESOURCE.SB_FIRST_IMAGE
    || t.resourceType === GEN_RESOURCE.SB_LAST_IMAGE
  )
  const sbImgStep = imageStepProgress(sbList, sbImgReady, sbImgGen)

  // Video
  const sbVideoGen = batchVideoRunning.value || generatingSbVideoIds.size > 0
    || epRunning.some((t) => t.resourceType === GEN_RESOURCE.SB_VIDEO)
  const sbVideoStep = imageStepProgress(sbList, (sb) => getSbAllVideos(sb.id).length > 0, sbVideoGen)

  // Ghép & dựng phim
  const mergeStatus = episodeExporting.value ? 'generating' : currentEpisodeVideoUrl.value ? 'done' : 'pending'

  return [
    { key: 'script',   label: 'Kịch bản truyện',   anchor: 'anchor-script',     status: scriptStatus,    count: hasScript ? 1 : 0 },
    { key: 'chars',    label: 'Nhân vật',        anchor: 'anchor-characters', ...charStep },
    { key: 'props',    label: 'Đạo cụ',        anchor: 'anchor-props',      ...propStep },
    { key: 'scenes',   label: 'Bối cảnh',        anchor: 'anchor-scenes',     ...sceneStep },
    { key: 'sb',       label: 'Kịch bản phân cảnh',   anchor: 'anchor-storyboard', status: sbScriptStatus,  count: sbList.length },
    { key: 'sbimg',    label: 'Ảnh phân cảnh',      anchor: 'anchor-storyboard', ...sbImgStep },
    { key: 'video',    label: 'Video phân cảnh',   anchor: 'anchor-sb-video',   ...sbVideoStep },
    { key: 'merge',    label: 'Ghép & dựng phim',  anchor: 'anchor-video',      status: mergeStatus,     count: 0 },
  ]
})

const episodeExporting = computed(() => genStore.getRunningForEpisode(dramaId.value, currentEpisodeId.value)
  .some((t) => t.resourceType === GEN_RESOURCE.EPISODE_EXPORT))
const sceneVideoCount = computed(() => storyboards.value.filter((sb) => getSbAllVideos(sb.id).length > 0).length)

function openVideoEditor() {
  router.push({ path: `/film/${dramaId.value}/dung-phim`, query: { episode: currentEpisodeId.value } })
}

/** Gom mọi tác vụ đang chạy cho bảng tác vụ nổi (gồm cả khác phim, khác tập) */
const allActiveTaskItems = computed(() => {
  const items = []
  const seen = new Set()
  function addItem(item) {
    const id = item.id || item.label
    if (!id || seen.has(id)) return
    seen.add(id)
    items.push(item)
  }
  for (const t of genStore.getAllRunningTasks()) {
    addItem({
      id: `gen:${t.key || t.taskId || t.label}`,
      label: t.label || 'Tác vụ đang chạy...',
      kind: 'genStore',
      task: t,
    })
  }
  if (pipelineRunning.value) {
    const step = pipelineCurrentStep.value
    addItem({
      id: 'pipeline',
      label: step ? step.replace(/^\[(?:Bước) \d+\/\d+\] /, '') : 'Đang chạy quy trình một chạm...',
      kind: 'pipeline',
    })
  }
  if (isStoryGenRunning.value && !genStore.getAllRunningTasks().some((t) => t.resourceType === GEN_RESOURCE.GENERATE_STORY)) {
    addItem({ id: 'story-gen-local', label: 'Tạo kịch bản...', kind: 'storyGenLocal' })
  }
  if (universalOmniPolishRunning.value) {
    const p = universalOmniPolishProgress.value
    addItem({
      id: 'universal-omni-polish',
      label: `Trau chuốt phân cảnh toàn năng ${p.current}/${p.total}${p.label ? ' ' + p.label : ''}`,
      kind: 'universalOmniPolish',
    })
  }
  if (batchImageRunning.value) {
    addItem({ id: 'batch-image', label: 'Tạo hàng loạt ảnh phân cảnh...', kind: 'batchImage' })
  }
  if (batchVideoRunning.value) {
    const p = batchVideoProgress.value
    const suffix = p?.total ? ` ${p.current}/${p.total}` : ''
    addItem({ id: 'batch-video', label: `Tạo video phân cảnh hàng loạt ${suffix}...`, kind: 'batchVideo' })
  }
  return items
})

const allActiveTaskLabels = computed(() => allActiveTaskItems.value.map((t) => t.label))

async function cancelActiveTask(item) {
  if (!item) return
  try {
    if (item.kind === 'genStore' && item.task) {
      await genStore.cancelTask(item.task)
      ElMessage.success('Đã huỷ tác vụ')
      return
    }
    if (item.kind === 'pipeline') {
      pipelineAbortRequested.value = true
      pipelineRunning.value = false
      pipelinePaused.value = false
      for (const t of genStore.getAllRunningTasks()) {
        if (t.taskId) await genStore.cancelTask(t)
      }
      ElMessage.success('Đã dừng toàn bộ quy trình')
      return
    }
    if (item.kind === 'storyGenLocal') {
      storyGenerating.value = false
      scriptGenerating.value = false
      const storyTask = genStore.getAllRunningTasks().find((t) => t.resourceType === GEN_RESOURCE.GENERATE_STORY)
      if (storyTask) await genStore.cancelTask(storyTask)
      ElMessage.success('Đã huỷ tạo kịch bản')
      return
    }
    if (item.kind === 'universalOmniPolish') {
      universalOmniPolishAbort.value = true
      ElMessage.success('Đang dừng trau chuốt...')
      return
    }
    if (item.kind === 'batchImage') {
      batchImageStopping.value = true
      ElMessage.info('Đang dừng tạo ảnh hàng loạt...')
      return
    }
    if (item.kind === 'batchVideo') {
      batchVideoStopping.value = true
      ElMessage.info('Đang dừng tạo video hàng loạt...')
      return
    }
  } catch (e) {
    ElMessage.error(e?.message || 'Huỷ thất bại')
  }
}
const sbCharacterIds = ref({})  // sbId -> number[] nhân vật chọn nhiều
const sbPropIds = ref({})       // sbId -> number[] vật phẩm chọn nhiều
const sbSceneId = ref({})
const sbDialogue = ref({})
const sbNarration = ref({})
const sbShotType = ref({})
/** Thành phần prompt video (sửa được), key là id phân cảnh */
const sbTitle = ref({})
const sbLocation = ref({})
const sbTime = ref({})
const sbDuration = ref({})
const sbAction = ref({})
const sbResult = ref({})
const sbAtmosphere = ref({})
const sbAngle = ref({})
const sbAngleH = ref({})   // Góc nhìn có cấu trúc: hướng ngang
const sbAngleV = ref({})   // Góc nhìn có cấu trúc: độ ngẩng
const sbAngleS = ref({})   // Góc nhìn có cấu trúc: cỡ cảnh
const sbMovement = ref({})
const sbLighting = ref({})   // Phong cách ánh sáng
const sbDof = ref({})        // Độ sâu trường ảnh
const sbLayoutDescription = ref({})  // Mô tả bố cục không gian và vị trí nhân vật (ràng buộc ưu tiên cao nhất do AI xuất khi tạo phân cảnh, giữ nhất quán khung đầu/cuối)
const regeneratingLayoutSbIds = reactive(new Set())  // tập id phân cảnh đang được AI tạo lại mô tả bố cục
/** Chế độ sáng tác phân cảnh: classic | universal (mặc định classic, lưu ở storyboards.creation_mode) */
const sbCreationMode = ref({})
/** Mô tả đoạn chế độ toàn năng (lưu ở universal_segment_text, độc lập với trường ảnh tham chiếu cổ điển) */
const sbUniversalSegmentText = ref({})
// Danh sách ảnh/video phân cảnh (lấy từ /images?storyboard_id=xx và /videos?storyboard_id=xx)
const sbImages = ref({})
const sbVideos = ref({})
const sbVideoErrors = ref({})
const generatingSbImageIds = reactive(new Set())
const generatingSbVideoIds = reactive(new Set())
const generatingUniversalSegmentIds = reactive(new Set())
// loading set khi tạo lại ảnh phân cảnh liên quan nhân vật/bối cảnh/đạo cụ, key: 'char-{id}' | 'scene-{id}' | 'prop-{id}'
const regenSbImagesForAsset = reactive(new Set())
const regenSbImagesProgress = ref({})
// Tạo ảnh phân cảnh hàng loạt
const batchImageRunning = ref(false)
const batchImageStopping = ref(false)
const batchImageProgress = ref({ current: 0, total: 0, failed: 0 })
const inferringParams = ref(false)
const showVideoParamsDialog = ref(false)
const videoParamsTarget = ref(null)
const videoParamsSaving = ref(false)
const splitByAudioLoading = ref(false)
const batchImageErrors = ref([])
// Tạo video phân cảnh hàng loạt
const batchVideoRunning = ref(false)
const batchVideoStopping = ref(false)
const batchVideoProgress = ref({ current: 0, total: 0, failed: 0 })
const batchVideoErrors = ref([])
// P0-1: chế độ khung liền mạch
const videoFrameContiguity = ref(false)
// P0-3: loading set nâng độ phân giải phân cảnh
const upscalingSbIds = reactive(new Set())
// P2-4: trạng thái TTS
const ttsSbIds = reactive(new Set())
const ttsSbNarrationIds = reactive(new Set())
// Trạng thái loading nối khung cuối
const linkingTailFrameIds = reactive(new Set())
// Trạng thái loading “khung cuối cảnh trước” (đặt ảnh khung cuối cảnh trước làm khung đầu hiện tại)
const usingPrevTailAsFirstIds = reactive(new Set())
/** Cache đường dẫn TTS thoại (khớp storyboards.audio_local_path) */
const sbDialogueAudioPaths = ref({})
/** Cache đường dẫn TTS lời dẫn (khớp storyboards.narration_audio_local_path) */
const sbNarrationAudioPaths = ref({})
/** Nghe thử TTS phân cảnh: tránh phát chồng nhiều tiếng */
let sbTtsPreviewAudio = null
/** id phân cảnh đang sửa prompt video; khi sửa hiện ô văn bản và nút lưu/huỷ */
const editingSbVideoPromptId = ref(null)
const editingSbVideoPromptText = ref('')
/** id phân cảnh đang sửa prompt ảnh (sửa trong dòng, giữ cho onSaveSbImagePrompt dùng) */
const editingSbImagePromptId = ref(null)
const editingSbImagePromptText = ref('')
/** Hộp thoại prompt phân cảnh */
const showSbPromptDialog = ref(false)
const sbPromptTarget = ref(null)
const sbPromptImageText = ref('')       // image_prompt gốc
const sbPromptPolishedText = ref('')    // polished_prompt sau khi AI tối ưu
const sbPromptVideoText = ref('')       // video_prompt
const sbPromptSaving = ref(false)
const sbPromptPolishing = ref(false)
/** Trình sửa prompt khung đầu/cuối */
const showFramePromptEditor = ref(false)
const editingFramePromptSb = ref(null)
const editingFramePromptSlot = ref('first') // 'first' | 'last'
const editingFramePromptText = ref('')
const editingFramePromptSaving = ref(false)
const editingFramePromptRegenerating = ref(false)
const uploadingSbImageId = ref(null)
const sbImageFileInput = ref(null)
const sbImageUploadForId = ref(null)
// Tải ảnh lên cho nhân vật/đạo cụ/bối cảnh
const resourceImageFileInput = ref(null)
const resourceUploadType = ref(null) // 'character' | 'prop' | 'scene'
const resourceUploadId = ref(null)
const uploadingResourceId = ref(null) // 'char-1' | 'prop-2' | 'scene-3'
const dragOverResourceKey = ref(null) // 'char-1' | 'prop-2' | 'scene-3'
const dragOverSbId = ref(null)
// Trạng thái hộp thoại thư viện chung đã chuyển sang các composable
const storyboardCount = ref(null) // số phân cảnh
const videoDuration = ref(null) // tổng độ dài video
/** Khi tạo phân cảnh có yêu cầu AI xuất narration (lời dẫn) hay không */
const storyboardIncludeNarration = ref(false)
/** Tạo phân cảnh có dùng chế độ toàn năng không (universal_segment_text, nối với Seedance / Kling Omni) */
const storyboardUniversalOmni = ref(false)
const storyboardUseFirstLastFrame = ref(false)
const exportingStoryboardSheet = ref(false)

/** Khi tạo khung cuối có đưa khung đầu làm tham chiếu vị trí/bố cục không (mặc định bật) */
const lastFrameUseFirstLayoutLock = ref(true)
const gridMode = ref('single') // Chế độ ảnh chuỗi: single / quad_grid / nine_grid

// ── Độ dài kịch bản → ước tính tổng thời lượng; số cảnh tự động khớp với “số giây mỗi đoạn” (videoClipDuration) của dự án ──

/** Số giây mỗi đoạn dùng để ước tính, khớp với “X giây/đoạn” của quy trình một chạm */
function clipSecondsForStoryboardEstimate() {
  const c = Number(videoClipDuration.value)
  return Math.max(2, Math.min(60, Number.isFinite(c) && c > 0 ? c : 5))
}

/** Từ tổng thời lượng và số giây mỗi đoạn suy ra số cảnh trung tâm và khoảng tham khảo rộng (±1 cảnh) */
function shotCountEstimateFromDurationSec(sec) {
  const s = Math.max(10, Math.min(600, Math.round(Number(sec) || 0)))
  const clip = clipSecondsForStoryboardEstimate()
  const ideal = s / clip
  const locked = Math.max(1, Math.min(200, Math.round(ideal)))
  const minR = Math.max(1, locked - 1)
  const maxR = Math.min(200, locked + 1)
  const range = minR >= maxR ? { min: locked, max: locked } : { min: minR, max: maxR }
  return { locked, range, clip }
}

/** Ước tính thô tổng thời lượng theo số ký tự kịch bản (phim ngắn thiên cảnh dài): giây = round(10 + (số chữ/600)×60), kẹp trong 10–600s */
function estimateVideoDurationSecFromCharLen(charLen) {
  const len = Math.max(0, Math.floor(Number(charLen) || 0))
  if (len < 1) return null
  const raw = Math.round(10 + (len / 600) * 60)
  return Math.min(600, Math.max(10, raw))
}

/** Ước tính theo kịch bản hiện tại: tổng giây, số cảnh trung tâm, khoảng số cảnh, số giây mỗi đoạn */
const scriptStoryboardEstimate = computed(() => {
  const script = (scriptContent.value || '').toString().trim()
  const len = script.length
  if (!len) return null
  const sec = estimateVideoDurationSecFromCharLen(len)
  if (sec == null) return null
  const { locked, range, clip } = shotCountEstimateFromDurationSec(sec)
  return { sec, locked, range, clip, len }
})

const scriptEstimateVideoDurationHint = computed(() => {
  const e = scriptStoryboardEstimate.value
  if (!e) return ''
  return `(khoảng ${e.sec}s)`
})

const scriptEstimateVideoDurationTitle = computed(() => {
  const e = scriptStoryboardEstimate.value
  if (!e) return ''
  return `Theo kịch bản hiện tại khoảng ${e.len} ký tự (gồm dấu câu; trình duyệt tính mỗi chữ là một, không nhân theo byte UTF-8), công thức phim ngắn round(10+(ký tự/600)×60) ước tính tổng khoảng ${e.sec} giây; khi không điền ô nhập, giá trị này được gửi làm ràng buộc cho API tạo. Chỉ để tham khảo`
})

const scriptEstimateStoryboardHint = computed(() => {
  const e = scriptStoryboardEstimate.value
  if (!e) return ''
  if (e.range && e.range.min !== e.range.max) {
    return `(khoảng ${e.locked} cảnh, tham khảo ${e.range.min}–${e.range.max})`
  }
  return `(khoảng ${e.locked} cảnh)`
})

const scriptEstimateStoryboardTitle = computed(() => {
  const e = scriptStoryboardEstimate.value
  if (!e) return ''
  return `Theo thời lượng ước tính ${e.sec}s ÷ “mỗi đoạn ${e.clip} giây” của dự án, làm tròn được khoảng ${e.locked} cảnh; khoảng tham khảo kèm theo là ±1 cảnh. Đổi “X giây/đoạn” thì ước tính này đổi theo.`
})

function scriptTextTrimmedForEstimate() {
  return (scriptContent.value || '').toString().trim()
}

function userFilledStoryboardCount() {
  const v = storyboardCount.value
  return v != null && Number.isFinite(Number(v)) && Number(v) >= 1
}

function userFilledVideoDuration() {
  const v = videoDuration.value
  return v != null && Number.isFinite(Number(v)) && Number(v) >= 10
}

/** Tổng thời lượng video gửi backend: chỉ gửi ước tính kịch bản khi không điền tay */
function getVideoDurationForApi() {
  if (userFilledVideoDuration()) return Math.round(Number(videoDuration.value))
  const len = scriptTextTrimmedForEstimate().length
  if (len < 1) return undefined
  return estimateVideoDurationSecFromCharLen(len) ?? undefined
}

/** Số phân cảnh gửi backend: chỉ khi không điền tay mới tính từ “tổng thời lượng ước tính ÷ số giây mỗi đoạn”, khớp với X giây/đoạn của dự án */
function getStoryboardCountForApi() {
  if (userFilledStoryboardCount()) return Math.round(Number(storyboardCount.value))
  const sec = getVideoDurationForApi()
  if (sec == null || !Number.isFinite(sec)) return undefined
  return shotCountEstimateFromDurationSec(sec).locked
}

function getFirstImageFile(dataTransfer) {
  if (!dataTransfer?.files?.length) return null
  const file = Array.from(dataTransfer.files).find((f) => f.type.startsWith('image/'))
  return file || null
}

// ── Công cụ đọc file ảnh tham chiếu ──────────────────────────────────
function readFileAsRefImage(file) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (ev) => resolve({ dataUrl: ev.target.result, filename: file.name })
    reader.readAsDataURL(file)
  })
}

/**
 * Xử lý chọn file ảnh tham chiếu nhân vật/đạo cụ/bối cảnh (<input type="file"> sự kiện change)
 * type: 'character' | 'prop' | 'scene'
 */
async function onRefImageFileChange(type, event) {
  const file = event.target?.files?.[0]
  if (!file) return
  const result = await readFileAsRefImage(file)
  if (type === 'character') addCharRefImage.value = result
  else if (type === 'prop') addPropRefImage.value = result
  else if (type === 'scene') addSceneRefImage.value = result
  event.target.value = ''
}

/**
 * Xử lý kéo thả ảnh tham chiếu nhân vật/đạo cụ/bối cảnh (sự kiện drop)
 * type: 'character' | 'prop' | 'scene'
 */
async function onRefImageDrop(type, event) {
  const file = getFirstImageFile(event.dataTransfer)
  if (!file) return
  const result = await readFileAsRefImage(file)
  if (type === 'character') addCharRefImage.value = result
  else if (type === 'prop') addPropRefImage.value = result
  else if (type === 'scene') addSceneRefImage.value = result
}

/**
 * Xử lý"Thêm đạo cụ"chọn file ảnh tham chiếu của hộp thoại đơn giản
 * type: 'addProp'
 */
async function onRefImageFileChange2(type, event) {
  const file = event.target?.files?.[0]
  if (!file) return
  const result = await readFileAsRefImage(file)
  if (type === 'addProp') addPropAddRefImage.value = result
  event.target.value = ''
}

/**
 * Xử lý"Thêm đạo cụ"Kéo thả ảnh tham chiếu của hộp thoại đơn giản
 * type: 'addProp'
 */
async function onRefImageDrop2(type, event) {
  const file = getFirstImageFile(event.dataTransfer)
  if (!file) return
  const result = await readFileAsRefImage(file)
  if (type === 'addProp') addPropAddRefImage.value = result
}

/**
 * Trích mô tả đặc điểm từ ảnh tham chiếu chọn trong máy (chưa lưu lên máy chủ)
 * type: 'character' | 'prop' | 'scene'
 */
async function doExtractFromRef(type) {
  if (type === 'character') {
    const refImage = addCharRefImage.value
    if (!refImage) return
    extractingCharAppearance.value = true
    try {
      const name = editCharacterForm.value?.name || ''
      const res = await uploadAPI.extractDescriptionFromImage('character', refImage.dataUrl, name)
      if (res?.description && editCharacterForm.value) {
        editCharacterForm.value.appearance = res.description
        ElMessage.success('Đã trích mô tả ngoại hình từ ảnh tham chiếu')
      }
    } catch (e) {
      ElMessage.error(e.message || 'Trích xuất thất bại, hãy kiểm tra trong Cấu hình AI có mô hình hỗ trợ thị giác không')
    } finally {
      extractingCharAppearance.value = false
    }
  } else if (type === 'prop') {
    const refImage = addPropRefImage.value
    if (!refImage) return
    extractingPropDesc.value = true
    try {
      const name = editPropForm.value?.name || ''
      const res = await uploadAPI.extractDescriptionFromImage('prop', refImage.dataUrl, name)
      if (res?.description && editPropForm.value) {
        editPropForm.value.description = res.description
        ElMessage.success('Đã trích mô tả đặc điểm từ ảnh tham chiếu')
      }
    } catch (e) {
      ElMessage.error(e.message || 'Trích xuất thất bại, hãy kiểm tra trong Cấu hình AI có mô hình hỗ trợ thị giác không')
    } finally {
      extractingPropDesc.value = false
    }
  } else if (type === 'scene') {
    const refImage = addSceneRefImage.value
    if (!refImage) return
    extractingSceneDesc.value = true
    try {
      const name = editSceneForm.value?.name || ''
      const res = await uploadAPI.extractDescriptionFromImage('scene', refImage.dataUrl, name)
      if (res?.description && editSceneForm.value) {
        editSceneForm.value.description = res.description
        ElMessage.success('Đã trích mô tả bối cảnh từ ảnh tham chiếu')
      }
    } catch (e) {
      ElMessage.error(e.message || 'Trích xuất thất bại, hãy kiểm tra trong Cấu hình AI có mô hình hỗ trợ thị giác không')
    } finally {
      extractingSceneDesc.value = false
    }
  }
}

function onResourceDragOver(e, type, id) {
  e.preventDefault()
  e.stopPropagation()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  const key = type === 'character' ? 'char-' : type === 'prop' ? 'prop-' : 'scene-'
  dragOverResourceKey.value = key + id
}
function onResourceDragLeave(e, key) {
  e.preventDefault()
  if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return
  if (key && dragOverResourceKey.value !== key) return
  dragOverResourceKey.value = null
}
function onResourceDrop(e, type, id) {
  e.preventDefault()
  e.stopPropagation()
  dragOverResourceKey.value = null
  const file = getFirstImageFile(e.dataTransfer)
  if (file) doUploadResourceImage(type, id, file)
}
function onSbImageDragOver(e, sbId) {
  e.preventDefault()
  e.stopPropagation()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  dragOverSbId.value = sbId
}
function onSbImageDragLeave(e, sbId) {
  e.preventDefault()
  if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return
  if (sbId != null && dragOverSbId.value !== sbId) return
  dragOverSbId.value = null
}
function onSbImageDrop(e, sb) {
  e.preventDefault()
  e.stopPropagation()
  dragOverSbId.value = null
  const file = getFirstImageFile(e.dataTransfer)
  if (file && sb?.id) doUploadSbImage(sb.id, file)
}

const baseUrl = ref('')
const previewImageUrl = ref(null)
function imageUrl(url) {
  if (!url) return ''
  if (url.startsWith('http')) return url
  const base = (baseUrl.value || '').replace(/\/$/, '')
  return base ? base + '/' + url.replace(/^\//, '') : url
}
/** Ưu tiên địa chỉ cục bộ để tránh ảnh từ xa bị hỏng. item là { image_url, local_path } hoặc chuỗi url */
function assetImageUrl(item) {
  if (!item) return ''
  if (typeof item === 'string') return imageUrl(item)
  const localPath = imageLocalPath(item)
  if (localPath) {
    const p = localPath.replace(/^\//, '')
    return '/static/' + p
  }
  if (item.image_url) return imageUrl(item.image_url)
  return ''
}
function hasAssetImage(item) {
  if (!item) return false
  return !!(item.image_url || item.local_path)
}
function getSelectedStyle() {
  return getSelectedStylePrompt()
}
function openImagePreview(url) {
  previewImageUrl.value = url
}
function closeImagePreview() {
  previewImageUrl.value = null
}
/** Địa chỉ video: ưu tiên local_path (/static/), không có thì video_url */
function assetVideoUrl(item) {
  if (!item) return ''
  const localPath = item.local_path && String(item.local_path).trim()
  if (localPath) return '/static/' + localPath.replace(/^\//, '')
  if (item.video_url) return imageUrl(item.video_url)
  return ''
}
/** Video từ xa phải là http(s), tránh ghi nội dung lỗi vào video_url khi phía trên FAILURE */
function isHttpVideoUrl(url) {
  if (!url || typeof url !== 'string') return false
  const t = url.trim()
  return t.startsWith('http://') || t.startsWith('https://')
}
/** Mục trong danh sách có địa chỉ phát được không (tránh local_path toàn khoảng trắng làm ngoài có thẻ, trong không có <video>) */
function recordHasPlayableVideoUrl(i) {
  if (!i) return false
  const lp = i.local_path && String(i.local_path).trim()
  if (lp) return true
  return isHttpVideoUrl(i.video_url)
}
/** Trình phát chính buộc dựng lại theo bản ghi/địa chỉ, tránh sau khi tạo lại <video> vẫn giữ src cũ */
function sbMainVideoPlayerKey(sbId) {
  const v = getSbVideo(sbId)
  if (!v) return ''
  const src = assetVideoUrl(v)
  return `${v.id}:${v.updated_at || ''}:${src.slice(0, 160)}`
}
function onStoryboardUseFirstLastFrameChange() {
  if (storyboardUseFirstLastFrame.value && gridMode.value !== 'single') {
    gridMode.value = 'single'
    ElMessage.info('Đã bật chế độ khung đầu/cuối, ảnh chuỗi chuyển về ảnh đơn')
  }
  saveProjectSettings(false)
}

function uploadingSbImageSlot(sbId) {
  return sbImageUploadSlotById.value[sbId] || null
}

function frameTypeForSlot(slot) {
  return slot === 'last' ? 'storyboard_last' : 'storyboard_first'
}

function resolveSbImageById(storyboardId, imageId) {
  if (imageId == null) return null
  const images = getSbAllImages(storyboardId)
  return images.find((i) => i.id === imageId) || null
}

/** Ảnh khung đầu (ở chế độ khung đầu/cuối ưu tiên tuyệt đối first_frame_image_id máy chủ đã gắn) */
function getSbFirstImage(storyboardId) {
  const images = getSbAllImages(storyboardId)
  const sb = (store.storyboards || []).find((b) => b.id === storyboardId)

  // Ưu tiên cao nhất: khung đầu máy chủ đã gắn
  if (sb?.first_frame_image_id != null) {
    const bound = resolveSbImageById(storyboardId, sb.first_frame_image_id)
    if (bound) return bound
  }

  const sel = sbSelectedImgId.value[storyboardId]
  if (sel != null) {
    const found = images.find((i) => i.id === sel)
    if (found) return found
  }

  const typed = images.find((i) => i.frame_type === 'storyboard_first')
  if (typed) return typed
  // Không lùi về images[0] nữa, tránh hiện nhầm ảnh khung cuối thành khung đầu
  return null
}

/** Ảnh khung cuối (ở chế độ khung đầu/cuối ưu tiên tuyệt đối last_frame_image_id máy chủ đã gắn) */
function getSbLastImage(storyboardId) {
  const images = getSbAllImages(storyboardId)
  const sb = (store.storyboards || []).find((b) => b.id === storyboardId)

  // Ưu tiên cao nhất: khung cuối máy chủ đã gắn (last_frame_image_id do backend bindStoryboardFrameImage ghi đúng)
  if (sb?.last_frame_image_id != null) {
    const bound = resolveSbImageById(storyboardId, sb.last_frame_image_id)
    if (bound) return bound
  }

  // Chỉ xét chọn tay khi máy chủ chưa gắn (sau khi tạo khung đầu/cuối ta chủ động xoá lựa chọn tay)
  const sel = sbSelectedLastImgId.value[storyboardId]
  if (sel != null) {
    const found = images.find((i) => i.id === sel)
    if (found) return found
  }

  const typed = images.find((i) => i.frame_type === 'storyboard_last')
  if (typed) return typed

  if (sb?.last_frame_image_url || sb?.last_frame_local_path) {
    return {
      id: sb.last_frame_image_id,
      image_url: sb.last_frame_image_url,
      local_path: sb.last_frame_local_path,
      frame_type: 'storyboard_last',
    }
  }
  return null
}

/** Phân cảnh có ảnh không (lấy từ API hoặc composed_image) */
function hasSbImage(sb) {
  if (storyboardUseFirstLastFrame.value && !isSbUniversalMode(sb.id)) {
    return !!(getSbFirstImage(sb.id) || (sb && (sb.composed_image || sb.image_url)))
  }
  return !!(getSbImage(sb.id) || (sb && (sb.composed_image || sb.image_url)))
}

function hasSbFirstLastPair(sb) {
  return !!(getSbFirstImage(sb.id) && getSbLastImage(sb.id))
}
/** Lấy mọi ảnh đã hoàn thành, không phải lưới bốn ô, của phân cảnh */
function getSbAllImages(storyboardId) {
  const list = sbImages.value[storyboardId]
  if (!Array.isArray(list)) return []
  return list.filter((i) => i.status === 'completed' && i.frame_type !== 'quad_grid' && i.frame_type !== 'nine_grid' && (i.image_url || i.local_path))
}
/** Lấy ảnh chính hiện tại (ở chế độ khung đầu/cuối chính là khung đầu) */
function getSbImage(storyboardId) {
  if (storyboardUseFirstLastFrame.value) return getSbFirstImage(storyboardId)
  const images = getSbAllImages(storyboardId)
  if (!images.length) return null
  const selectedId = sbSelectedImgId.value[storyboardId]
  if (selectedId != null) {
    const found = images.find((i) => i.id === selectedId)
    if (found) return found
  }
  return images[0]
}
/** Lấy bản ghi ảnh lưới bốn ô của phân cảnh */
/** Lấy bản ghi ảnh lưới bốn ô của phân cảnh */
function getQuadGridImage(storyboardId) {
  const list = sbImages.value[storyboardId]
  if (!Array.isArray(list)) return null
  return list.find((i) => i.status === 'completed' && (i.frame_type === 'quad_grid' || i.frame_type === 'nine_grid') && (i.image_url || i.local_path)) || null
}
/** Lấy mọi bản ghi video đã hoàn thành của phân cảnh */
function getSbAllVideos(storyboardId) {
  const list = sbVideos.value[storyboardId]
  if (!Array.isArray(list)) return []
  return list.filter((i) => i.status === 'completed' && recordHasPlayableVideoUrl(i))
}
/** Lấy video đang chọn của phân cảnh (theo sbSelectedVideoId, không có thì bản đầu) */
function getSbVideo(storyboardId) {
  const all = getSbAllVideos(storyboardId)
  if (all.length === 0) return null
  const selectedId = sbSelectedVideoId.value[storyboardId]
  if (selectedId != null) {
    const found = all.find((v) => v.id === selectedId)
    if (found) return found
  }
  return all[0]
}
/** Lấy phân cảnh kế tiếp (theo thứ tự storyboard_number) */
function getNextStoryboard(storyboardId) {
  const list = store.storyboards || []
  const idx = list.findIndex((s) => s.id === storyboardId)
  if (idx === -1 || idx === list.length - 1) return null
  return list[idx + 1]
}

/** Lấy phân cảnh trước (theo storyboard_number, dùng nối nhanh “khung cuối cảnh trước”) */
function getPrevStoryboard(storyboardId) {
  const list = store.storyboards || []
  const idx = list.findIndex((s) => s.id === storyboardId)
  if (idx === -1 || idx === 0) return null
  return list[idx - 1]
}

/** Phụ trợ: cảnh hiện tại có “khung cuối cảnh trước” để thay nhanh khung đầu không */
function canUsePrevTailAsFirst(sb) {
  const p = getPrevStoryboard(sb?.id)
  return !!(p && getSbLastImage(p.id))
}

/** Dải lịch sử video: trả về các video đã hoàn thành chưa được chọn */
function getVideoStripItems(storyboardId) {
  const all = getSbAllVideos(storyboardId)
  const current = getSbVideo(storyboardId)
  return all
    .filter((v) => !current || v.id !== current.id)
    .map((v, idx) => ({
      key: `vid-${v.id}`,
      video: v,
      src: assetVideoUrl(v),
      label: `Lịch sử ${idx + 2}`,
    }))
}
/** Chọn một video lịch sử làm video hiện tại và lưu vào phân cảnh để dùng khi ghép */
function onSelectSbMainVideo(sb, video) {
  sbSelectedVideoId.value = { ...sbSelectedVideoId.value, [sb.id]: video.id }
  storyboardsAPI.update(sb.id, {
    video_url: video.video_url || null,
    local_path: video.local_path || undefined,
  }).catch(e => console.warn('[Video chính] Lưu lên backend thất bại', e))
}
/** Lấy lỗi của lần tạo video gần nhất (từ bản ghi API hoặc lỗi tức thời tại máy) */
function getSbVideoError(storyboardId) {
  if (sbVideoErrors.value[storyboardId]) return sbVideoErrors.value[storyboardId]
  const list = sbVideos.value[storyboardId]
  if (!Array.isArray(list) || list.length === 0) return ''
  const hasCompleted = list.some((i) => i.status === 'completed' && recordHasPlayableVideoUrl(i))
  if (hasCompleted) return ''
  const bogusCompleted = list.find(
    (i) => i.status === 'completed' && i.video_url && !recordHasPlayableVideoUrl(i)
  )
  if (bogusCompleted) {
    const u = String(bogusCompleted.video_url || '').trim()
    if (u) return u
    if (bogusCompleted.error_msg) return bogusCompleted.error_msg
  }
  const failed = list.filter((i) => i.status === 'failed' && i.error_msg)
  if (failed.length === 0) return ''
  return failed[0].error_msg
}

/** Bản ghi lỗi có thể “Truy vấn tiếp”: có task phía trên và backend đánh dấu can_resume_poll */
function getSbResumableFailedVideo(storyboardId) {
  const list = sbVideos.value[storyboardId]
  if (!Array.isArray(list) || list.length === 0) return null
  return list.find((i) => i.status === 'failed' && i.can_resume_poll) || null
}

async function loadStoryboardMedia() {
  const boards = store.storyboards || []
  if (boards.length === 0) {
    sbImages.value = {}
    sbVideos.value = {}
    return
  }
  const nextImages = { ...sbImages.value }
  const nextVideos = { ...sbVideos.value }
  await Promise.all(
    boards.map(async (sb) => {
      try {
        const [imgRes, vidRes] = await Promise.all([
          imagesAPI.list({ storyboard_id: sb.id, page: 1, page_size: 100 }),
          videosAPI.list({ storyboard_id: sb.id, page: 1, page_size: 50 })
        ])
        nextImages[sb.id] = (imgRes && imgRes.items) ? imgRes.items : []
        nextVideos[sb.id] = (vidRes && vidRes.items) ? vidRes.items : []
      } catch (_) {
        nextImages[sb.id] = []
        nextVideos[sb.id] = []
      }
    })
  )
  sbImages.value = nextImages
  sbVideos.value = nextVideos
  // Khôi phục lựa chọn ảnh chính từ backend
  restoreSelectionsFromBackend()
}

function getGeneratingSetsBag() {
  return {
    generatingCharIds,
    generatingPropIds,
    generatingSceneIds,
    generatingSbImageIds,
    generatingSbFirstImageIds,
    generatingSbLastImageIds,
    generatingSbVideoIds,
  }
}

function buildSbGenMeta(sb, resourceType, labelPrefix) {
  const num = sb?.storyboard_number ?? sb?.id
  const epNum = store.currentEpisode?.episode_number
  const dramaTitle = store.drama?.title || ''
  const epLabel = dramaTitle ? `${dramaTitle} · tập ${epNum ?? ''}` : `Tập ${epNum ?? ''}`
  return {
    dramaId: dramaId.value,
    episodeId: currentEpisodeId.value,
    dramaTitle,
    episodeNumber: epNum,
    resourceType,
    resourceId: sb.id,
    label: `${epLabel} ${labelPrefix} #${num}`,
  }
}

/** Video phân cảnh có đang tạo không (gồm bấm từng cái, hàng loạt, một chạm, khôi phục tác vụ) */
function isSbVideoGenerating(sbId) {
  if (generatingSbVideoIds.has(sbId)) return true
  if (sbId == null || dramaId.value == null || currentEpisodeId.value == null) return false
  return genStore.isRunning({
    dramaId: dramaId.value,
    episodeId: currentEpisodeId.value,
    resourceType: GEN_RESOURCE.SB_VIDEO,
    resourceId: sbId,
  })
}

async function recoverAndSyncEpisodeTasks(epId) {
  const did = dramaId.value
  const eid = epId ?? currentEpisodeId.value
  if (!did || !eid) return
  const ctx = buildEpisodeContext(store, did, eid)
  await genStore.recoverPendingForEpisode({
    ...ctx,
    ElMessage,
    callbacks: {
      onStoryboardMedia: (sbId) => loadSingleStoryboardMedia(sbId),
      onDramaRefresh: () => loadDrama(),
    },
  })
  syncGeneratingSetsFromStore(genStore, did, eid, getGeneratingSetsBag())
}

/** Chỉ làm mới ảnh/video của một phân cảnh, tránh mỗi thao tác lại tải toàn bộ */
async function loadSingleStoryboardMedia(sbId) {
  if (!sbId) return
  try {
    const [imgRes, vidRes] = await Promise.all([
      imagesAPI.list({ storyboard_id: sbId, page: 1, page_size: 100 }),
      videosAPI.list({ storyboard_id: sbId, page: 1, page_size: 50 })
    ])
    sbImages.value = {
      ...sbImages.value,
      [sbId]: (imgRes && imgRes.items) ? imgRes.items : []
    }
    sbVideos.value = {
      ...sbVideos.value,
      [sbId]: (vidRes && vidRes.items) ? vidRes.items : []
    }
    restoreSelectionsFromBackend()
  } catch (_) {
    // Bỏ qua im lặng, không ảnh hưởng hiển thị phân cảnh khác
  }
}

// ── Chọn ảnh chính ─────────────────────────────────────────────────────────

const sbSelectedImgId = ref({})   // sbId → image_generation.id của khung đầu/ảnh chính đã chọn
const sbSelectedLastImgId = ref({}) // sbId → image_generation.id của khung cuối đã chọn
const sbSelectedVideoId = ref({}) // sbId → video_generation.id đã chọn
const generatingSbFirstImageIds = reactive(new Set())
const generatingSbLastImageIds = reactive(new Set())
/** sbId → 'first' | 'last', ô đích khi tải lên */
const sbImageUploadSlotById = ref({})

/**
 * Khôi phục trạng thái chọn ảnh chính từ storyboard.image_url / local_path của backend.
 * Đối chiếu với bản ghi image_generation, tìm bản khớp và khôi phục sbSelectedImgId.
 */
function restoreSelectionsFromBackend() {
  const boards = store.storyboards || []
  for (const sb of boards) {
    const images = getSbAllImages(sb.id)
    if (sbSelectedImgId.value[sb.id] == null) {
      if (sb.first_frame_image_id != null) {
        sbSelectedImgId.value = { ...sbSelectedImgId.value, [sb.id]: sb.first_frame_image_id }
      } else {
        const sbPath = (sb.local_path || '').trim()
        const sbUrl = (sb.image_url || '').trim()
        if (sbPath || sbUrl) {
          const matched = images.find(
            (img) =>
              (sbPath && img.local_path && img.local_path === sbPath) ||
              (sbUrl && img.image_url && img.image_url === sbUrl)
          )
          if (matched) {
            sbSelectedImgId.value = { ...sbSelectedImgId.value, [sb.id]: matched.id }
          }
        }
      }
    }
    if (sbSelectedLastImgId.value[sb.id] == null && sb.last_frame_image_id != null) {
      sbSelectedLastImgId.value = { ...sbSelectedLastImgId.value, [sb.id]: sb.last_frame_image_id }
    }
  }
}

/** Lấy dữ liệu dải ảnh thu nhỏ: ảnh lịch sử ngoài khung đầu/cuối đã gắn */
function getStripItems(storyboardId) {
  const allImgs = getSbAllImages(storyboardId)
  const firstImg = storyboardUseFirstLastFrame.value ? getSbFirstImage(storyboardId) : getSbImage(storyboardId)
  const lastImg = storyboardUseFirstLastFrame.value ? getSbLastImage(storyboardId) : null
  const boundIds = new Set([firstImg?.id, lastImg?.id].filter((x) => x != null))
  return allImgs
    .filter((img) => !boundIds.has(img.id))
    .map((img) => ({
      key: `img-${img.id}`,
      src: assetImageUrl(img),
      type: 'img',
      img,
      label: quadPanelLabel(img.frame_type),
      frameBadge: img.frame_type === 'storyboard_first' ? 'Đầu' : img.frame_type === 'storyboard_last' ? 'Cuối' : null,
      prompt: img.prompt || '',
    }))
}

function stripItemTitle(sbId, item) {
  const lines = [item.label, item.prompt].filter(Boolean)
  if (storyboardUseFirstLastFrame.value) {
    lines.unshift('Bấm: đặt làm khung đầu hoặc khung cuối')
  } else {
    lines.unshift('Bấm để đặt làm ảnh chính')
  }
  return lines.join('\n\n')
}

async function onStripItemClick(sb, item) {
  if (!storyboardUseFirstLastFrame.value) {
    onSelectStripItem(sb, item)
    return
  }
  try {
    await ElMessageBox.confirm('Gắn ảnh này vào ô nào?', 'Đặt khung tham chiếu', {
      confirmButtonText: 'Đặt làm khung đầu',
      cancelButtonText: 'Đặt làm khung cuối',
      distinguishCancelAndClose: true,
      type: 'info',
    })
    onSelectSbFrameImage(sb, item.img, 'first')
    ElMessage.success('Đã đặt làm khung đầu')
  } catch (action) {
    if (action === 'cancel') {
      onSelectSbFrameImage(sb, item.img, 'last')
      ElMessage.success('Đã đặt làm khung cuối')
    }
  }
}

/** Nhãn vị trí ảnh con trong lưới */
function quadPanelLabel(frameType) {
  const map = {
    quad_panel_0: 'Trên trái', quad_panel_1: 'Trên phải', quad_panel_2: 'Dưới trái', quad_panel_3: 'Dưới phải',
    nine_panel_0: 'Trên trái', nine_panel_1: 'Trên giữa', nine_panel_2: 'Trên phải',
    nine_panel_3: 'Giữa trái', nine_panel_4: 'Chính giữa', nine_panel_5: 'Giữa phải',
    nine_panel_6: 'Dưới trái', nine_panel_7: 'Dưới giữa', nine_panel_8: 'Dưới phải',
  }
  return map[frameType] || null
}

/** Bấm ảnh trong dải thu nhỏ để đổi ảnh chính */
function onSelectStripItem(sb, item) {
  onSelectSbMainImage(sb, item.img)
}

/** Chọn ảnh tham chiếu khung đầu hoặc khung cuối (lưu lên backend) */
function onSelectSbFrameImage(sb, img, slot) {
  if (!sb?.id || !img) return
  const isLast = slot === 'last'

  // Trạng thái chọn tại máy (cho một phần logic dự phòng)
  if (isLast) {
    sbSelectedLastImgId.value = { ...sbSelectedLastImgId.value, [sb.id]: img.id }
  } else {
    sbSelectedImgId.value = { ...sbSelectedImgId.value, [sb.id]: img.id }
  }

  // Quan trọng: cập nhật lạc quan trường gắn chính thức của phân cảnh trong store (mảng storyboards là nguồn chính của getSbFirst/LastImage)
  // Nhờ vậy bấm là có hiệu lực ngay, không cần tải lại trang; getStripItems cũng lọc ngay ảnh này khỏi dải lịch sử
  const list = store.currentEpisode?.storyboards
  if (Array.isArray(list)) {
    const row = list.find((x) => Number(x.id) === Number(sb.id))
    if (row) {
      const now = new Date().toISOString()
      if (isLast) {
        row.last_frame_image_id = img.id
        row.last_frame_image_url = img.image_url || null
        row.last_frame_local_path = img.local_path || null
      } else {
        row.first_frame_image_id = img.id
        row.image_url = img.image_url || null
        row.local_path = img.local_path || null
      }
      row.updated_at = now
    }
  }

  // Gửi backend lưu (im lặng, bên gọi tự báo nếu cần)
  const patch = { updated_at: new Date().toISOString() }
  if (isLast) {
    patch.last_frame_image_id = img.id
    patch.last_frame_image_url = img.image_url || null
    patch.last_frame_local_path = img.local_path || undefined
  } else {
    patch.image_url = img.image_url || null
    patch.local_path = img.local_path || undefined
    patch.first_frame_image_id = img.id
  }

  storyboardsAPI.update(sb.id, patch).catch((e) => console.warn('[Khung tham chiếu] Lưu thất bại', e))
}

/** Chọn một ảnh từ API làm ảnh chính (lưu lên backend) */
function onSelectSbMainImage(sb, img) {
  onSelectSbFrameImage(sb, img, 'first')
}

/** Xoá ảnh tham chiếu lịch sử của phân cảnh (ảnh chưa gắn trong strip, giống xoá ảnh extra của tài nguyên) */
async function onRemoveSbHistoryImage(storyboardId, imageGenId) {
  if (!storyboardId || !imageGenId) return
  try {
    await ElMessageBox.confirm('Xoá ảnh tham chiếu lịch sử này? Không thể khôi phục.', 'Xoá ảnh lịch sử', {
      confirmButtonText: 'Xoá',
      cancelButtonText: 'Huỷ',
      type: 'warning',
      distinguishCancelAndClose: true,
    })
    await imagesAPI.delete(imageGenId)
    await loadSingleStoryboardMedia(storyboardId)
    ElMessage.success('Đã xoá ảnh lịch sử')
  } catch (err) {
    if (err !== 'cancel' && err !== 'close') {
      ElMessage.error(err?.message || 'Xoá thất bại')
    }
  }
}

/** Prompt tạo ảnh khung đầu (giống nhánh khung đầu của onGenerateSbFrameImage) */
function buildFirstFrameImagePrompt(sbId) {
  const sbRow = (store.storyboards || []).find((b) => b.id === sbId)
  return (sbRow?.polished_prompt || sbRow?.image_prompt || sbRow?.description || '').toString().trim()
}

function buildLastFrameImagePrompt(sbId) {
  const parts = []
  const loc = (sbLocation.value[sbId] || '').toString().trim()
  const time = (sbTime.value[sbId] || '').toString().trim()
  if (loc) parts.push(time ? loc + ',' + time : loc)
  const shotType = (sbShotType.value[sbId] || '').toString().trim()
  if (shotType) parts.push(shotType)
  const angleH = sbAngleH.value[sbId] || ''
  const angleV = sbAngleV.value[sbId] || ''
  const angleS = sbAngleS.value[sbId] || ''
  if (angleH && angleV && angleS) {
    const { label } = angleToPromptFragment(angleH, angleV, angleS)
    parts.push(label)
  }
  const result = (sbResult.value[sbId] || '').toString().trim()
  const action = (sbAction.value[sbId] || '').toString().trim()
  if (result) parts.push(result)
  else if (action) parts.push(action)
  const atmosphere = (sbAtmosphere.value[sbId] || '').toString().trim()
  if (atmosphere) parts.push(atmosphere)
  const style = getSelectedStylePromptZh() || getSelectedStylePrompt() || ''
  if (style) parts.push(style)
  parts.push('Khung tĩnh cuối, thể hiện trạng thái sau cùng và dư âm cảm xúc khi hành động hoàn tất')
  return parts.join(',')
}

/** Đọc prompt khung chuyên nghiệp đã tạo từ bảng frame_prompts */
async function getCachedFramePromptFromDb(sbId, slot) {
  const frameType = slot === 'last' ? 'last' : 'first'
  try {
    const res = await storyboardsAPI.getFramePrompts(sbId)
    const row = (res?.frame_prompts || []).find((r) => r.frame_type === frameType)
    return row?.prompt?.trim() || ''
  } catch (_) {
    return ''
  }
}

/**
 * Chế độ khung đầu/cuối: ưu tiên framePromptService (system prompt riêng + AI văn bản), lỗi thì lùi về ghép trường.
 */
async function ensureProfessionalFramePrompt(sb, slot, { forceRegenerate = false } = {}) {
  const frameType = slot === 'last' ? 'last' : 'first'
  if (!forceRegenerate) {
    const cached = await getCachedFramePromptFromDb(sb.id, slot)
    if (cached) return cached
  }
  try {
    const genRes = await storyboardsAPI.generateFramePrompt(sb.id, { frame_type: frameType })
    if (!genRes?.task_id) throw new Error('Chưa tạo được tác vụ prompt khung')
    const pollRes = await pollTask(genRes.task_id)
    if (pollRes?.status !== 'completed') {
      throw new Error(pollRes?.error || 'Tạo prompt khung thất bại')
    }
    const fromTask = pollRes.result?.response?.single_frame?.prompt
    if (fromTask && String(fromTask).trim()) return String(fromTask).trim()
    const cached2 = await getCachedFramePromptFromDb(sb.id, slot)
    if (cached2) return cached2
  } catch (e) {
    console.warn('[Khung đầu/cuối] Tạo prompt khung chuyên nghiệp thất bại, dùng cách ghép dự phòng', e?.message)
  }
  return slot === 'last' ? buildLastFrameImagePrompt(sb.id) : buildFirstFrameImagePrompt(sb.id)
}

/** Mở trình sửa prompt khung đầu/cuối (hiện prompt đầy đủ gửi cho AI, sửa và lưu được) */
async function openFramePromptEditor(sb, slot) {
  if (!sb?.id) return
  editingFramePromptSb.value = sb
  editingFramePromptSlot.value = slot
  editingFramePromptText.value = ''
  showFramePromptEditor.value = true
  // Tải bất đồng bộ prompt thật gửi cho AI
  try {
    const pro = await ensureProfessionalFramePrompt(sb, slot)
    editingFramePromptText.value = pro || ''
  } catch (e) {
    editingFramePromptText.value = slot === 'last' ? buildLastFrameImagePrompt(sb.id) : buildFirstFrameImagePrompt(sb.id)
  }
}

/** Lưu prompt khung đã sửa vào bảng frame_prompts */
async function saveEditingFramePrompt() {
  const sb = editingFramePromptSb.value
  const slot = editingFramePromptSlot.value
  if (!sb?.id || !slot) return
  const text = (editingFramePromptText.value || '').trim()
  if (!text) {
    ElMessage.warning('Prompt không được để trống')
    return
  }
  editingFramePromptSaving.value = true
  try {
    const frameType = slot === 'last' ? 'last' : 'first'
    await storyboardsAPI.saveFramePrompt(sb.id, frameType, { prompt: text })
    ElMessage.success('Đã lưu prompt, các lần tạo sau sẽ dùng bản này')
    showFramePromptEditor.value = false
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  } finally {
    editingFramePromptSaving.value = false
  }
}

/** Tạo lại prompt khung chuyên nghiệp */
async function regenerateEditingFramePrompt() {
  const sb = editingFramePromptSb.value
  const slot = editingFramePromptSlot.value
  if (!sb?.id || !slot) return
  editingFramePromptRegenerating.value = true
  try {
    ElMessage.info('Đang tạo lại prompt khung chuyên nghiệp…')
    const fresh = await ensureProfessionalFramePrompt(sb, slot, { forceRegenerate: true })
    editingFramePromptText.value = fresh || ''
    ElMessage.success('Đã tạo lại, có thể sửa rồi lưu')
  } catch (e) {
    ElMessage.error(e.message || 'Tạo thất bại')
  } finally {
    editingFramePromptRegenerating.value = false
  }
}

// Tương thích lời gọi cũ
const showSbFramePromptPreview = openFramePromptEditor

async function onGenerateSbFrameImage(sb, slot) {
  if (!dramaId.value || !sb?.id) return
  const isLast = slot === 'last'
  const loadingSet = isLast ? generatingSbLastImageIds : generatingSbFirstImageIds
  const meta = buildSbGenMeta(
    sb,
    isLast ? GEN_RESOURCE.SB_LAST_IMAGE : GEN_RESOURCE.SB_FIRST_IMAGE,
    isLast ? 'Khung cuối' : 'Khung đầu'
  )
  sb.errorMsg = ''
  sb.error_msg = ''
  loadingSet.add(sb.id)
  genStore.markRunning(meta)
  try {
    let idsToSave = sbCharacterIds.value[sb.id]
    if (idsToSave === undefined) {
      const sbRowForChars = (store.storyboards || []).find((b) => b.id === sb.id)
      const charList = Array.isArray(sbRowForChars?.characters) ? sbRowForChars.characters : []
      idsToSave = charList
        .map((c) => Number(typeof c === 'object' && c != null ? c.id : c))
        .filter((n) => Number.isFinite(n))
    }
    const sbRow = (store.storyboards || []).find((b) => b.id === sb.id)
    let prompt = ''
    if (storyboardUseFirstLastFrame.value) {
      // Phải đọc cache trước update(character_ids): backend giữ frame_prompts khi nhân vật không đổi, nhưng đọc trước tránh bản cũ xoá nhầm
      prompt = await ensureProfessionalFramePrompt(sb, isLast ? 'last' : 'first')
    } else if (isLast) {
      prompt = buildLastFrameImagePrompt(sb.id) || sbRow?.image_prompt || sbRow?.description || ''
    } else {
      prompt = sbRow?.polished_prompt || sbRow?.image_prompt || sbRow?.description || ''
    }
    try {
      await storyboardsAPI.update(sb.id, { character_ids: Array.isArray(idsToSave) ? idsToSave : [] })
    } catch (e) {
      ElMessage.warning('Lưu nhân vật của phân cảnh thất bại')
      return
    }
    // Khung cuối có thể kèm khung đầu làm tham chiếu bố cục/vị trí (khi tích “vị trí khung đầu”; backend cũng dự phòng theo use_first_frame_layout_lock)
    let refImagesForCreate = undefined
    const useFirstLayoutLock = isLast && lastFrameUseFirstLayoutLock.value
    if (useFirstLayoutLock) {
      const firstImg = getSbFirstImage(sb.id)
      if (firstImg) {
        const firstUrl = assetImageUrl(firstImg) || firstImg.image_url || firstImg.local_path
        if (firstUrl) {
          refImagesForCreate = [firstUrl]
        }
      }
    }
    const res = await imagesAPI.create({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      prompt,
      model: undefined,
      style: getSelectedStyle(),
      frame_type: frameTypeForSlot(slot),
      aspect_ratio: projectAspectRatio.value || '16:9',
      reference_images: refImagesForCreate,
      use_first_frame_layout_lock: isLast ? !!lastFrameUseFirstLayoutLock.value : undefined,
    })
    ElMessage.success(isLast ? 'Đã gửi tác vụ tạo khung cuối' : 'Đã gửi tác vụ tạo khung đầu')
    if (res?.task_id) {
      const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
      if (pollRes?.status === 'failed') {
        sb.errorMsg = pollRes.error || 'Tạo thất bại'
      } else {
        await loadDrama()
        restoreSelectionsFromBackend()

        // Sửa lỗi quan trọng: sau khi tạo riêng khung đầu/cuối thành công, xoá ngay lựa chọn tay còn sót
        // để getSbLastImage / getSbFirstImage theo đúng sb.last_frame_image_id máy chủ đã cập nhật (tránh ảnh mới rơi vào dải lịch sử)
        if (storyboardUseFirstLastFrame.value) {
          if (isLast) {
            delete sbSelectedLastImgId.value[sb.id]
          } else {
            delete sbSelectedImgId.value[sb.id]
          }
        }
      }
    } else {
      await loadSingleStoryboardMedia(sb.id)
      restoreSelectionsFromBackend()

      if (storyboardUseFirstLastFrame.value) {
        if (isLast) {
          delete sbSelectedLastImgId.value[sb.id]
        } else {
          delete sbSelectedImgId.value[sb.id]
        }
      }
    }
  } catch (e) {
    sb.errorMsg = e.message || 'Tạo thất bại'
    ElMessage.error(e.message || 'Tạo thất bại')
  } finally {
    loadingSet.delete(sb.id)
    genStore.markDone(meta)
  }
}

async function onGenerateSbFramePair(sb) {
  const hasFirst = !!(getSbFirstImage(sb.id) || (sb.image_url || sb.composed_image))
  if (!hasFirst) {
    await onGenerateSbFrameImage(sb, 'first')
    if (!getSbFirstImage(sb.id) && !(sb.image_url || sb.composed_image)) return
  }
  await onGenerateSbFrameImage(sb, 'last')
}

// ──────────────────────────────────────────────────────────────────────

async function onGenerateSbImage(sb) {
  if (!dramaId.value || !sb?.id) return
  sb.errorMsg = ''
  sb.error_msg = ''
  const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_IMAGE, 'Ảnh phân cảnh')
  generatingSbImageIds.add(sb.id)
  genStore.markRunning(meta)
  try {
    let idsToSave = sbCharacterIds.value[sb.id]
    if (idsToSave === undefined) {
      const charList = Array.isArray(sb.characters) ? sb.characters : []
      idsToSave = charList
        .map((c) => Number(typeof c === 'object' && c != null ? c.id : c))
        .filter((n) => Number.isFinite(n))
    }
    try {
      await storyboardsAPI.update(sb.id, { character_ids: Array.isArray(idsToSave) ? idsToSave : [] })
    } catch (e) {
      console.warn('[Ảnh phân cảnh] Lưu lựa chọn nhân vật thất bại', e)
      ElMessage.warning('Lưu nhân vật của phân cảnh thất bại, vui lòng thử lại sau')
      return
    }
    const res = await imagesAPI.create({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      prompt: sb.polished_prompt || sb.image_prompt || sb.description || '',
      model: undefined,
      style: getSelectedStyle(),
      frame_type: gridMode.value !== 'single' ? gridMode.value : undefined,
      aspect_ratio: projectAspectRatio.value || '16:9',
    })
    ElMessage.success('Đã gửi tác vụ tạo ảnh phân cảnh')
    if (res?.task_id) {
      const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
      if (pollRes?.status === 'failed') {
        sb.errorMsg = pollRes.error || 'Tạo thất bại'
      } else {
        ElMessage.success('Đã tạo xong ảnh phân cảnh')
      }
    } else {
      await loadSingleStoryboardMedia(sb.id)
    }
  } catch (e) {
    console.error(e)
    sb.errorMsg = e.message || 'Tạo thất bại'
    ElMessage.error(e.message || 'Tạo thất bại')
  } finally {
    generatingSbImageIds.delete(sb.id)
    genStore.markDone(meta)
  }
}

function onUploadSbImageClick(sb, slot = 'first') {
  if (!sb?.id) return
  sbImageUploadForId.value = sb.id
  sbImageUploadSlotById.value = { ...sbImageUploadSlotById.value, [sb.id]: slot }
  if (sbImageFileInput.value) {
    sbImageFileInput.value.value = ''
    sbImageFileInput.value.click()
  }
}

async function doUploadSbImage(sbId, file, slot = 'first') {
  if (!file || !sbId || !dramaId.value) return
  const useSlot = storyboardUseFirstLastFrame.value ? slot : 'first'
  if (storyboardUseFirstLastFrame.value) {
    sbImageUploadSlotById.value = { ...sbImageUploadSlotById.value, [sbId]: useSlot }
  } else {
    uploadingSbImageId.value = sbId
  }
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId: dramaId.value })
    const url = res?.url || res?.path
    const localPath = res?.local_path
    if (!url && !localPath) {
      ElMessage.error('Tải lên không trả về địa chỉ')
      return
    }
    const uploaded = await imagesAPI.upload({
      storyboard_id: sbId,
      drama_id: dramaId.value,
      image_url: url || '',
      local_path: localPath || undefined,
      frame_type: storyboardUseFirstLastFrame.value ? frameTypeForSlot(useSlot) : undefined,
    })
    ElMessage.success(useSlot === 'last' ? 'Tải khung cuối lên thành công' : 'Tải khung đầu lên thành công')
    if (uploaded?.id) {
      const sb = (store.storyboards || []).find((b) => b.id === sbId)
      if (sb) onSelectSbFrameImage(sb, uploaded, useSlot)
    } else if (!storyboardUseFirstLastFrame.value) {
      const { [sbId]: _r, ...rest } = sbSelectedImgId.value
      sbSelectedImgId.value = rest
    }
    await loadSingleStoryboardMedia(sbId)
    restoreSelectionsFromBackend()
  } catch (e) {
    ElMessage.error(e.message || 'Tải lên thất bại')
  } finally {
    uploadingSbImageId.value = null
    const next = { ...sbImageUploadSlotById.value }
    delete next[sbId]
    sbImageUploadSlotById.value = next
  }
}

function onSbImageFileChange(ev) {
  const file = ev.target?.files?.[0]
  const sid = sbImageUploadForId.value
  if (!file || !sid) {
    ev.target.value = ''
    return
  }
  const slot = sbImageUploadSlotById.value[sid] || 'first'
  doUploadSbImage(sid, file, slot).finally(() => {
    sbImageUploadForId.value = null
    ev.target.value = ''
  })
}

function syncStoryboardStateFromEpisode(ep) {
  const boards = ep?.storyboards || []
  const nextCharIds = {}
  const nextPropIds = {}
  const nextScene = {}
  const nextDialogue = {}
  const nextNarration = {}
  const nextShot = {}
  const nextTitle = {}
  const nextLocation = {}
  const nextTime = {}
  const nextDuration = {}
  const nextAction = {}
  const nextResult = {}
  const nextAtmosphere = {}
  const nextAngle = {}
  const nextAngleH = {}
  const nextAngleV = {}
  const nextAngleS = {}
  const nextMovement = {}
  const nextLighting = {}
  const nextDof = {}
  const nextLayoutDescription = {}
  const nextCreationMode = {}
  const nextUniversalSegment = {}
  for (const sb of boards) {
    nextScene[sb.id] = sb.scene_id ?? null
    nextDialogue[sb.id] = sb.dialogue ?? ''
    nextNarration[sb.id] = sb.narration ?? ''
    nextShot[sb.id] = (sb.shot_type ?? '').toString() || ''
    nextTitle[sb.id] = (sb.title ?? '').toString()
    nextLocation[sb.id] = (sb.location ?? '').toString()
    nextTime[sb.id] = (sb.time ?? '').toString()
    nextDuration[sb.id] = sb.duration != null ? Number(sb.duration) : 5
    nextAction[sb.id] = (sb.action ?? '').toString()
    nextResult[sb.id] = (sb.result ?? '').toString()
    nextAtmosphere[sb.id] = (sb.atmosphere ?? '').toString()
    nextAngle[sb.id] = (sb.angle ?? '').toString()
    nextAngleH[sb.id] = sb.angle_h || ''
    nextAngleV[sb.id] = sb.angle_v || ''
    nextAngleS[sb.id] = sb.angle_s || ''
    nextMovement[sb.id] = (sb.movement ?? '').toString()
    nextLighting[sb.id] = sb.lighting_style || ''
    nextDof[sb.id] = sb.depth_of_field || ''
    nextLayoutDescription[sb.id] = (sb.layout_description ?? '').toString()
    const charList = Array.isArray(sb.characters) ? sb.characters : (sb.characters != null ? [sb.characters] : [])
    nextCharIds[sb.id] = charList.map((c) => (typeof c === 'object' && c != null ? Number(c.id) : Number(c))).filter((n) => Number.isFinite(n))
    nextPropIds[sb.id] = Array.isArray(sb.prop_ids) ? sb.prop_ids : []
    nextCreationMode[sb.id] = sb.creation_mode === 'universal' ? 'universal' : 'classic'
    nextUniversalSegment[sb.id] = (sb.universal_segment_text ?? '').toString()
  }
  sbCharacterIds.value = nextCharIds
  sbPropIds.value = nextPropIds
  sbSceneId.value = nextScene
  sbDialogue.value = nextDialogue
  sbNarration.value = nextNarration
  sbShotType.value = nextShot
  sbTitle.value = nextTitle
  sbLocation.value = nextLocation
  sbTime.value = nextTime
  sbDuration.value = nextDuration
  sbAction.value = nextAction
  sbResult.value = nextResult
  sbAtmosphere.value = nextAtmosphere
  sbAngle.value = nextAngle
  sbAngleH.value = nextAngleH
  sbAngleV.value = nextAngleV
  sbAngleS.value = nextAngleS
  sbMovement.value = nextMovement
  sbLighting.value = nextLighting
  sbDof.value = nextDof
  sbLayoutDescription.value = nextLayoutDescription
  sbCreationMode.value = nextCreationMode
  sbUniversalSegmentText.value = nextUniversalSegment
}

function onEpisodeSelect(epId) {
  if (epId == null) {
    store.setCurrentEpisode(null)
    store.setScriptContent('')
    scriptTitle.value = ''
    syncStoryboardStateFromEpisode(null)
    return
  }
  const list = store.drama?.episodes || []
  const ep = list.find((e) => Number(e.id) === Number(epId))
  if (!ep) return
  store.setCurrentEpisode(ep)
  store.setScriptContent(ep.script_content || '')
  scriptTitle.value = ep.title || 'Tập ' + (ep.episode_number || 0)
  syncStoryboardStateFromEpisode(ep)
  loadStoryboardMedia()
  recoverAndSyncEpisodeTasks(epId)
}

async function loadDrama() {
  if (!store.dramaId) return
  try {
    let d = await dramaAPI.get(store.dramaId)
    d = await backfillDramaStylePromptMetadataIfNeeded(dramaAPI, store.dramaId, d)
    store.setDrama(d)
    // Khôi phục tóm lược ở ô “Tạo truyện” (description của dự án lưu tóm lược truyện)
    storyInput.value = (d.description || '').toString().trim()
    storyStyle.value = (d.metadata && d.metadata.story_style) ? d.metadata.story_style : ''
    storyType.value = d.genre || ''
    generationStyle.value = d.style || ''
    if ((d.style || '') === CUSTOM_STYLE_VALUE) {
      customStylePrompt.value = (d.metadata?.style_prompt_zh || d.metadata?.style_prompt_en || '').toString()
    } else {
      customStylePrompt.value = ''
    }
    projectAspectRatio.value = (d.metadata && d.metadata.aspect_ratio) ? d.metadata.aspect_ratio : '16:9'
    storeVideoResolution.value = d.metadata?.video_resolution || ''
    videoClipDuration.value = (d.metadata && d.metadata.video_clip_duration) ? Number(d.metadata.video_clip_duration) : 5
    storyboardIncludeNarration.value = !!(d.metadata && d.metadata.storyboard_include_narration)
    storyboardUniversalOmni.value = !!(d.metadata && d.metadata.storyboard_universal_omni)
    storyboardUseFirstLastFrame.value = !!(d.metadata && d.metadata.storyboard_use_first_last_frame)
    lastFrameUseFirstLayoutLock.value = d.metadata?.last_frame_use_first_layout_lock !== false
    if (storyboardUseFirstLastFrame.value && gridMode.value !== 'single') {
      gridMode.value = 'single'
    }
    const list = d.episodes || []
    // Ưu tiên giữ tập đang chọn (tìm theo id trong danh sách mới), tránh nhảy sang tập khác sau thao tác như AI tạo nhân vật
    const currentId = selectedEpisodeId.value
    let ep = currentId != null ? list.find((e) => Number(e.id) === Number(currentId)) : null
    if (!ep) {
      const wantNum = savedCurrentEpisodeNumber.value
      ep = list.find((e) => Number(e.episode_number) === Number(wantNum)) || list[0] || null
    }
    store.setCurrentEpisode(ep)
    if (ep) {
      store.setScriptContent(ep.script_content || '')
      scriptTitle.value = ep.title || 'Tập ' + (ep.episode_number || 0)
      selectedEpisodeId.value = ep.id
    } else {
      store.setScriptContent('')
      scriptTitle.value = ''
      selectedEpisodeId.value = null
    }
    syncStoryboardStateFromEpisode(ep)
    await loadStoryboardMedia()
    await recoverAndSyncEpisodeTasks(ep?.id)
  } catch (e) {
    ElMessage.error(e.message || 'Tải thất bại')
  }
}

const EMPTY_ARR = []
/** Danh sách id nhân vật đã chọn của phân cảnh hiện tại (gắn cho el-select) */
function getSbCharacterIds(sbId) {
  const arr = sbCharacterIds.value[sbId]
  return Array.isArray(arr) && arr.length > 0 ? arr : EMPTY_ARR
}

/** Nhãn ngắn cho giá trị chuyển động máy (hiện ở thanh điều khiển phân cảnh) */
function getMovementLabel(m) {
  if (!m) return ''
  const map = {
    static: 'Cố định',
    push: 'Đẩy máy vào',
    pull: 'Kéo máy ra',
    pan: 'Lia ngang',
    tilt: 'Lia dọc',
    tracking: 'Bám theo',
    crane_up: 'Nâng máy',
    crane_dn: 'Hạ máy',
    orbit: 'Quay vòng',
    handheld: 'Cầm tay',
    zoom: 'Đổi tiêu cự',
    roll: 'Xoay',
    whip_pan: 'Vẩy máy',
    spiral: 'Xoắn ốc',
    hitchcock_zoom: 'Hitchcock',
    bullet_time: 'Bullet time',
    dutch_angle_move: 'Góc nghiêng Hà Lan',
    dolly_track: 'Dolly',
    slowmo_orbit: 'Quay vòng chậm'
  }
  return map[m] || m
}

function setSbCharacterIds(sbId, v) {
  const next = Array.isArray(v) ? v : []
  sbCharacterIds.value = { ...sbCharacterIds.value, [sbId]: next }
  onStoryboardCharacterChange(sbId)
}

/** Nhân vật chưa tích của phân cảnh hiện tại (cho menu “+” cạnh ảnh thu nhỏ) */
function charactersAvailableToAddToSb(sbId) {
  const all = characters.value ?? []
  const cur = new Set((getSbCharacterIds(sbId) || []).map((x) => Number(x)))
  return all.filter((c) => c && !cur.has(Number(c.id)))
}

function onSbAddCharacterCommand(sbId, charId) {
  const id = Number(charId)
  if (!Number.isFinite(id)) return
  const cur = [...(getSbCharacterIds(sbId) || [])]
  if (cur.some((x) => Number(x) === id)) return
  cur.push(id)
  setSbCharacterIds(sbId, cur)
}

/** Danh sách id vật phẩm đã chọn của phân cảnh hiện tại */
function getSbPropIds(sbId) {
  const arr = sbPropIds.value[sbId]
  return Array.isArray(arr) && arr.length > 0 ? arr : EMPTY_ARR
}

function setSbPropIds(sbId, v) {
  sbPropIds.value = { ...sbPropIds.value, [sbId]: Array.isArray(v) ? v : [] }
  onStoryboardPropChange(sbId)
}

function onStoryboardPropChange(sbId) {
  const ids = sbPropIds.value[sbId] || []
  storyboardsAPI.update(sbId, { prop_ids: ids }).catch(() => {})
}

/** Đối tượng bối cảnh đã chọn của phân cảnh hiện tại (cho ảnh thu nhỏ bên dưới) */
function getSbSelectedScene(sbId) {
  const sceneId = sbSceneId.value[sbId]
  if (sceneId == null) return null
  const list = scenes.value ?? []
  return list.find((s) => Number(s.id) === Number(sceneId)) || null
}

/** Danh sách đối tượng nhân vật đã chọn của phân cảnh hiện tại (cho ảnh thu nhỏ bên dưới) */
function getSbSelectedCharacters(sbId) {
  const ids = getSbCharacterIds(sbId)
  if (!ids.length) return []
  const list = characters.value ?? []
  return ids.map((id) => list.find((c) => Number(c.id) === Number(id))).filter(Boolean)
}

/** Danh sách đối tượng vật phẩm đã chọn của phân cảnh hiện tại (cho ảnh thu nhỏ bên dưới) */
function getSbSelectedProps(sbId) {
  const ids = getSbPropIds(sbId)
  if (!ids.length) return []
  const list = props.value ?? []
  return ids.map((id) => list.find((p) => Number(p.id) === Number(id))).filter(Boolean)
}

async function onStoryboardCharacterChange(sbId) {
  const ids = sbCharacterIds.value[sbId] || []
  try {
    await storyboardsAPI.update(sbId, { character_ids: ids })
    // Giữ prompt khung đầu/cuối (gồm bản người dùng lưu tay); khi tạo ảnh backend sẽ sanitize theo lựa chọn hiện tại
  } catch (e) {
    console.warn('[Phân cảnh] Lưu nhân vật thất bại', e)
  }
}

function onLastFrameLayoutLockChange() {
  saveProjectSettings()
}

function onStoryboardSceneChange(sbId) {
  const sceneId = sbSceneId.value[sbId] ?? null
  storyboardsAPI.update(sbId, { scene_id: sceneId }).catch(() => {})
}

/** Khi nhiều dòng cùng số cảnh chỉ giữ dòng id lớn nhất (khớp dedupe của backend, tránh #N lặp ở “phân cảnh bị ảnh hưởng”) */
function dedupeStoryboardsForAssetLink(list) {
  const byNum = new Map()
  const extras = []
  for (const sb of list || []) {
    const n = Number(sb?.storyboard_number)
    if (Number.isFinite(n) && n > 0) {
      const prev = byNum.get(n)
      if (!prev || Number(sb.id) > Number(prev.id)) byNum.set(n, sb)
    } else {
      extras.push(sb)
    }
  }
  return [...byNum.values(), ...extras].sort(
    (a, b) => (Number(a.storyboard_number) || 0) - (Number(b.storyboard_number) || 0)
  )
}

/** Trả về mọi phân cảnh chứa nhân vật chỉ định (đã sắp xếp) */
function getCharAffectedStoryboards(charId) {
  const matched = (storyboards.value || []).filter((sb) => {
    if (!sb.characters) return false
    const chars = Array.isArray(sb.characters) ? sb.characters : []
    return chars.some((c) => Number(typeof c === 'object' && c != null ? c.id : c) === Number(charId))
  })
  return dedupeStoryboardsForAssetLink(matched)
}

/** Trả về mọi phân cảnh gắn với bối cảnh chỉ định */
function getSceneAffectedStoryboards(sceneId) {
  const matched = (storyboards.value || []).filter(
    (sb) => sb.scene_id != null && Number(sb.scene_id) === Number(sceneId)
  )
  return dedupeStoryboardsForAssetLink(matched)
}

/** Trả về mọi phân cảnh chứa đạo cụ chỉ định (đã sắp xếp) */
function getPropAffectedStoryboards(propId) {
  const matched = (storyboards.value || []).filter((sb) => {
    if (!sb.prop_ids) return false
    const pids = Array.isArray(sb.prop_ids) ? sb.prop_ids : []
    return pids.some((pid) => Number(pid) === Number(propId))
  })
  return dedupeStoryboardsForAssetLink(matched)
}

// ── Thu gọn / mở rộng phân cảnh ─────────────────────────
const expandedSbIds = reactive(new Set())
const shownPromptSbIds = reactive(new Set())
const SB_STATE_TEXT = { done: 'đã có', missing: 'chưa có', busy: 'đang tạo', error: 'bị lỗi' }
const allSbExpanded = computed(() => storyboards.value.length > 0 && storyboards.value.every((sb) => expandedSbIds.has(sb.id)))

function toggleInSet(set, id) {
  if (!set.delete(id)) set.add(id)
}
function toggleStoryboard(sbId) {
  toggleInSet(expandedSbIds, sbId)
}
function toggleSbPrompts(sbId) {
  toggleInSet(shownPromptSbIds, sbId)
}
function toggleAllStoryboards() {
  if (allSbExpanded.value) expandedSbIds.clear()
  else storyboards.value.forEach((sb) => expandedSbIds.add(sb.id))
}

function sbThumbUrl(sb) {
  const image = getSbImage(sb.id)
  if (image) return assetImageUrl(image)
  const fallback = sb.composed_image || sb.image_url
  if (fallback) return imageUrl(fallback)
  // Cảnh toàn năng không có ảnh phân cảnh: cho xem ảnh bối cảnh đang dùng
  const scene = isSbUniversalMode(sb.id) ? getSbSelectedScene(sb.id) : null
  return scene && hasAssetImage(scene) ? assetImageUrl(scene) : ''
}

function sbStatusItems(sb) {
  return storyboardStatus({
    needsImage: !isSbUniversalMode(sb.id),
    hasImage: hasSbImage(sb),
    imageBusy: generatingSbImageIds.has(sb.id) || generatingSbFirstImageIds.has(sb.id) || generatingSbLastImageIds.has(sb.id),
    imageError: sb.error_msg || sb.errorMsg,
    hasVideo: !!assetVideoUrl(getSbVideo(sb.id)),
    videoBusy: isSbVideoGenerating(sb.id),
    videoError: getSbVideoError(sb.id),
    needsNarration: storyboardIncludeNarration.value,
    narration: sbNarration.value[sb.id] ?? sb.narration,
  })
}

function onSbBarCommand(sb, cmd) {
  if (cmd === 'config') onOpenVideoParamsDialog(sb)
  else if (cmd === 'mode') onToggleSbUniversalMode(sb)
  else if (cmd === 'insert') onInsertStoryboardBefore(sb)
}

function isSbImageMenuBusy(sb) {
  return uploadingSbImageId.value === sb.id || upscalingSbIds.has(sb.id) || savingSbImageKey.value.startsWith(sb.id + '-')
}
function onSbImageCommand(sb, cmd) {
  if (cmd === 'upload') return onUploadSbImageClick(sb)
  if (cmd === 'upscale') return onUpscaleSbImage(sb)
  const [library, kind] = cmd.split(':')
  onSaveSbImage(sb, kind, library)
}

function hasSbVideoMenu(sb) {
  return !!getNextStoryboard(sb.id) || !!sb.dialogue
}
function onSbVideoCommand(sb, cmd) {
  if (cmd === 'linkTail') onLinkTailFrameToNext(sb)
  else if (cmd === 'ttsDialogue') onTtsSbDialogue(sb)
}

/** Bấm tên phân cảnh → mở cảnh đó rồi cuộn tới */
async function scrollToStoryboard(sbId) {
  expandedSbIds.add(sbId)
  await nextTick()
  document.getElementById('sb-' + sbId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** Tải lại phim rồi mở sẵn các phân cảnh vừa thêm */
async function reloadAndExpandNewStoryboards() {
  const before = new Set(storyboards.value.map((sb) => sb.id))
  await loadDrama()
  storyboards.value.forEach((sb) => { if (!before.has(sb.id)) expandedSbIds.add(sb.id) })
}

/** Tạo lại ảnh hàng loạt cho các phân cảnh liên quan */
async function onRegenAffectedSbImages(assetKey, affectedBoards) {
  if (!affectedBoards.length || regenSbImagesForAsset.has(assetKey)) return
  try {
    await ElMessageBox.confirm(
      `Sẽ lần lượt tạo ảnh cho ${affectedBoards.length} phân cảnh liên quan (#${affectedBoards.map((s) => s.storyboard_number).join(', #')}), ảnh hiện có sẽ bị ghi đè, tiếp tục không?`,
      'Tạo lại ảnh phân cảnh liên quan',
      { confirmButtonText: 'Xác nhận tạo', cancelButtonText: 'Huỷ', type: 'warning' }
    )
  } catch {
    return
  }
  regenSbImagesForAsset.add(assetKey)
  // Dùng Map lưu tiến độ để cập nhật phản ứng
  if (!regenSbImagesProgress.value) regenSbImagesProgress.value = {}
  regenSbImagesProgress.value[assetKey] = { current: 0, total: affectedBoards.length }
  let failed = 0
  try {
    for (let i = 0; i < affectedBoards.length; i++) {
      regenSbImagesProgress.value[assetKey] = { current: i + 1, total: affectedBoards.length }
      const sb = affectedBoards[i]
      try {
        const useFirstLast = storyboardUseFirstLastFrame.value && !isSbUniversalMode(sb.id)
        let prompt = sb.polished_prompt || sb.image_prompt || sb.description || ''
        let frameTypeForCreate = undefined
        if (useFirstLast) {
          // Ở chế độ khung đầu/cuối, tạo lại hàng loạt do tài nguyên liên quan cũng phải dùng prompt khung đầu chuyên nghiệp
          prompt = await ensureProfessionalFramePrompt(sb, 'first')
          frameTypeForCreate = 'storyboard_first'
        }
        const res = await imagesAPI.create({
          storyboard_id: sb.id,
          drama_id: dramaId.value,
          prompt,
          style: getSelectedStyle(),
          frame_type: frameTypeForCreate,
          aspect_ratio: projectAspectRatio.value || '16:9',
        })
        if (res?.task_id) {
          const pollRes = await new Promise((resolve) => {
            const maxAttempts = 180
            let attempts = 0
            const tick = async () => {
              attempts++
              try {
                const t = await taskAPI.get(res.task_id)
                if (t.status === 'completed') { await loadSingleStoryboardMedia(sb.id); return resolve({ status: 'completed' }) }
                if (t.status === 'failed') return resolve({ status: 'failed', error: t.error || 'Tác vụ thất bại' })
              } catch (_) {}
              if (attempts < maxAttempts) setTimeout(tick, 2000)
              else resolve({ status: 'timeout' })
            }
            setTimeout(tick, 2000)
          })
          if (pollRes?.status !== 'completed') failed++
        } else {
          await loadSingleStoryboardMedia(sb.id)
        }
        if (useFirstLast) {
          delete sbSelectedImgId.value[sb.id]
        }
      } catch (_) {
        failed++
      }
      if (i < affectedBoards.length - 1) await new Promise((r) => setTimeout(r, 500))
    }
    if (failed === 0) ElMessage.success(`Đã tạo lại ${affectedBoards.length} ảnh phân cảnh liên quan`)
    else ElMessage.warning(`Hoàn tất, ${failed}/${affectedBoards.length} mục thất bại`)
  } finally {
    regenSbImagesForAsset.delete(assetKey)
    if (regenSbImagesProgress.value) delete regenSbImagesProgress.value[assetKey]
  }
}

function updateStoryboardDialogue(sbId) {
  // có thể debounce ở đây rồi gọi backend cập nhật dialogue
}

/** Lưu kịch bản hiện tại lên backend (tạo/cập nhật dự án và số tập), dùng chung cho “Lưu kịch bản” và tự lưu sau “AI tạo” */
async function saveScriptToBackend(content) {
  const trimmed = (content ?? '').toString().trim()
  if (!trimmed) return
  const parsed = parseScriptIntoEpisodes(trimmed)
  // Chỉ tự tách khi dự án chưa có nhiều tập, nếu không việc tách sẽ đè mất các tập khác
  const writtenEpisodes = (store.drama?.episodes || []).filter((e) => String(e.script_content || '').trim()).length
  const multiFromMarkers = parsed.split && parsed.episodes.length >= 2 && writtenEpisodes <= 1
  const toPayload = (list) =>
    list.map((e, i) => ({
      episode_number: i + 1,
      title: (e.title && String(e.title).trim()) || 'Tập ' + (i + 1),
      script_content: e.script_content ?? '',
      description: null,
      duration: 0,
    }))

  let dramaId = store.dramaId
  const curEp = store.currentEpisode
  if (!dramaId) {
    const drama = await dramaAPI.create({
      title: scriptTitle.value || 'Truyện mới',
      description: storyInput.value?.trim() || trimmed.slice(0, 200),
      genre: storyType.value || undefined,
      style: generationStyle.value || undefined,
      metadata: {
        ...projectStylePromptMetadata(),
        story_style: storyStyle.value || undefined,
        aspect_ratio: projectAspectRatio.value || '16:9',
      },
    })
    store.setDrama(drama)
    dramaId = drama.id
    savedCurrentEpisodeNumber.value = 1
    const first = parsed.episodes[0] || { title: '', script_content: trimmed }
    const episodes = multiFromMarkers
      ? toPayload(parsed.episodes)
      : [
          {
            episode_number: 1,
            title: scriptTitle.value || first.title || 'Tập 1',
            script_content: first.script_content || trimmed,
          },
        ]
    await dramaAPI.saveEpisodes(dramaId, episodes)
    await loadDrama()
    if (route.params.id === 'new') {
      router.replace('/film/' + dramaId)
    }
    if (multiFromMarkers) {
      ElMessage.success(`Đã tách theo “Tập/Chương N” thành ${episodes.length} tập`)
    }
    return { created: true }
  }
  if (multiFromMarkers) {
    savedCurrentEpisodeNumber.value = 1
    const payload = toPayload(parsed.episodes)
    await dramaAPI.saveEpisodes(dramaId, payload)
    if (storyInput.value?.trim()) {
      await dramaAPI.saveOutline(dramaId, {
        summary: storyInput.value.trim(),
        genre: storyType.value || undefined,
        style: generationStyle.value || undefined,
        metadata: {
          ...projectStylePromptMetadata(),
          story_style: storyStyle.value || undefined,
          aspect_ratio: projectAspectRatio.value || '16:9',
        },
      }).catch(() => {})
    }
    await loadDrama()
    ElMessage.success(`Đã tách theo “Tập/Chương N” thành ${payload.length} tập`)
    return { created: false, splitEpisodes: true }
  }
  const episodes = store.drama?.episodes || []
  savedCurrentEpisodeNumber.value = curEp?.episode_number ?? 1
  const updated = episodes.map((ep, i) => {
    const num = ep.episode_number ?? i + 1
    const isCurrent = curEp && Number(ep.id) === Number(curEp.id)
    const first = parsed.episodes[0]
    const singleBody = first?.script_content ?? trimmed
    const singleTitle = first?.title && String(first.title).trim()
    return {
      episode_number: num,
      title: isCurrent
        ? scriptTitle.value || singleTitle || 'Tập ' + num
        : ep.title || '',
      script_content: isCurrent ? (parsed.episodes.length === 1 && singleTitle ? singleBody : trimmed) : (ep.script_content || ''),
      description: ep.description,
      duration: ep.duration,
    }
  })
  if (updated.length === 0) {
    updated.push({ episode_number: 1, title: scriptTitle.value || 'Tập 1', script_content: trimmed })
  }
  await dramaAPI.saveEpisodes(dramaId, updated)
  if (storyInput.value?.trim()) {
    await dramaAPI.saveOutline(dramaId, {
      summary: storyInput.value.trim(),
      genre: storyType.value || undefined,
      style: generationStyle.value || undefined,
      metadata: {
        ...projectStylePromptMetadata(),
        story_style: storyStyle.value || undefined,
        aspect_ratio: projectAspectRatio.value || '16:9',
      },
    }).catch(() => {})
  }
  await loadDrama()
  return { created: false }
}

/**
 * @param {boolean} includeGenerationStyle - chỉ true khi chọn “Phong cách hình ảnh”: ghi dramas.style và style_prompt_*.
 * Các cài đặt dự án khác đặt false, tránh generationStyle cũ ghi đè phong cách đã cập nhật từ bên ngoài khi giao diện chưa làm mới (VD gọi thẳng API PUT outline).
 */
async function saveProjectSettings(includeGenerationStyle = false) {
  if (!store.dramaId) return
  const metadata = {
    story_style: storyStyle.value || undefined,
    aspect_ratio: projectAspectRatio.value || '16:9',
    video_resolution: storeVideoResolution.value || undefined,
    video_clip_duration: videoClipDuration.value || 5,
    storyboard_include_narration: !!storyboardIncludeNarration.value,
    storyboard_universal_omni: !!storyboardUniversalOmni.value,
    storyboard_use_first_last_frame: !!storyboardUseFirstLastFrame.value,
    last_frame_use_first_layout_lock: !!lastFrameUseFirstLayoutLock.value,
  }
  if (includeGenerationStyle) {
    Object.assign(metadata, projectStylePromptMetadata())
  }
  const payload = {
    genre: storyType.value || undefined,
    metadata,
  }
  if (includeGenerationStyle) {
    payload.style = generationStyle.value || undefined
  }
  dramaAPI.saveOutline(store.dramaId, payload).catch(e => console.error('Settings auto-save failed', e))
}

async function onGenerateStory() {
  trackFilmCreateAction('generate_script_click')
  await runGenerateStoryFromPremise({
    premise: storyInput.value,
    storyStyle: storyStyle.value,
    storyType: storyType.value,
    storyEpisodeCount: storyEpisodeCount.value,
    scriptTitle: scriptTitle.value,
    generationStyle: generationStyle.value,
    customStylePrompt: customStylePrompt.value,
    projectAspectRatio: projectAspectRatio.value,
    store,
    router,
    route,
    loadDrama,
    savedCurrentEpisodeNumber,
    selectedEpisodeId,
    onEpisodeSelect,
  storyGenerating,
  scriptGenerating,
  pollTask,
  replaceRouteWhenNew: true,
    skipPostLoad: false,
    onComplete: ({ episodeCount }) => {
      trackFilmCreateAction('generate_script_complete', {
        extra: { episode_count: episodeCount },
      })
    },
  })
}

function openSelectScriptDialog() {
  showSelectScriptDialog.value = true
}

async function loadSelectScriptList() {
  selectScriptLoading.value = true
  try {
    const res = await dramaAPI.list({ page: 1, page_size: 100 })
    const items = res?.items ?? []
    selectScriptDramas.value = items.filter((d) => d?.metadata?.script_template === true)
  } catch {
    selectScriptDramas.value = []
  } finally {
    selectScriptLoading.value = false
  }
}

/**
 * Ghi tóm lược + kịch bản các tập của kịch bản nguồn vào dự án hiện tại (không chuyển trang, không nhập nhân vật/phân cảnh/video).
 * Ở “Truyện mới” chưa lưu vào CSDL thì tạo dự án mới và chuyển tới.
 */
async function onPickScriptFromDialog(sourceId) {
  if (!sourceId || selectScriptImporting.value) return
  const srcNum = Number(sourceId)
  const routeId = route.params.id
  const targetFromRoute = routeId && routeId !== 'new' ? Number(routeId) : null
  const targetId = store.dramaId ?? targetFromRoute ?? null

  if (targetId != null && Number(targetId) === srcNum) {
    ElMessage.info('Đang mở chính dự án đó')
    return
  }

  if (targetId != null) {
    try {
      await ElMessageBox.confirm(
        'Sẽ ghi “Tóm lược truyện” và “Nội dung kịch bản từng tập” của kịch bản đã chọn vào dự án hiện tại. Không nhập nhân vật, bối cảnh, phân cảnh và video. Nếu kịch bản nguồn ít tập hơn, các tập thừa sẽ bị gỡ khỏi dự án (phân cảnh cũ có thể mất hiệu lực). Tiếp tục không?',
        'Nhập kịch bản vào dự án hiện tại',
        { type: 'warning', confirmButtonText: 'Nhập', cancelButtonText: 'Huỷ' }
      )
    } catch {
      return
    }
  }

  selectScriptImporting.value = true
  try {
    const src = await dramaAPI.get(srcNum)
    const rawEps = [...(src.episodes || [])].sort(
      (a, b) => (Number(a.episode_number) || 0) - (Number(b.episode_number) || 0)
    )
    const summary = (src.description || '').toString().trim()
    const episodesPayload = rawEps.map((ep, i) => ({
      episode_number: ep.episode_number != null ? Number(ep.episode_number) : i + 1,
      title: (ep.title || '').toString(),
      script_content: ep.script_content ?? '',
      description: ep.description ?? null,
      duration: ep.duration ?? 0,
    }))

    if (!targetId) {
      if (episodesPayload.length === 0 && !summary) {
        ElMessage.warning('Kịch bản đã chọn không có tóm lược hay nội dung tập nào để nhập')
        return
      }
      const title = (src.title || 'Truyện mới').toString().trim() || 'Truyện mới'
      const created = await dramaAPI.create({
        title,
        description: summary || undefined,
        metadata: {},
      })
      const workId = created.id
      store.setDrama({ id: workId })
      if (episodesPayload.length > 0) {
        await dramaAPI.saveEpisodes(workId, episodesPayload)
      }
      if (summary) {
        await dramaAPI.saveOutline(workId, { summary }).catch(() => {})
      }
      showSelectScriptDialog.value = false
      router.replace('/film/' + workId)
      ElMessage.success('Đã tạo dự án từ kịch bản đã chọn và nhập tóm lược cùng nội dung')
      scriptWorkbenchMode.value = 'select'
      return
    }

    if (summary) {
      await dramaAPI.saveOutline(targetId, { summary }).catch(() => {})
    }
    if (episodesPayload.length > 0) {
      await dramaAPI.saveEpisodes(targetId, episodesPayload)
    } else if (!summary) {
      ElMessage.warning('Kịch bản đã chọn không có tóm lược hay nội dung tập nào để nhập')
      return
    }

    showSelectScriptDialog.value = false
    await loadDrama()
    ElMessage.success('Đã nhập tóm lược truyện và kịch bản (dự án hiện tại không đổi)')
    scriptWorkbenchMode.value = 'select'
  } catch (e) {
    ElMessage.error(e.message || 'Nhập thất bại')
  } finally {
    selectScriptImporting.value = false
  }
}

watch(
  () => [store.drama?.episodes, selectedEpisodeId.value],
  () => {
    const eps = store.drama?.episodes || []
    if (eps.length > 1) {
      const cur = selectedEpisodeId.value
      const hit = cur != null && eps.some((e) => Number(e.id) === Number(cur))
      selectPreviewEpisodeId.value = hit ? String(cur) : String(eps[0].id)
    } else {
      selectPreviewEpisodeId.value = ''
    }
  },
  { deep: true, immediate: true }
)

function novelImportReset() {
  novelText.value = ''
  novelFileName.value = ''
  novelFileContent.value = ''
}

function onNovelFileChange(file) {
  novelFileName.value = file.name
  const reader = new FileReader()
  reader.onload = (ev) => { novelFileContent.value = ev.target.result }
  reader.readAsText(file.raw || file, 'utf-8')
}

async function onImportNovel() {
  const text = novelImportMode.value === 'file' ? novelFileContent.value : novelText.value
  if (!text?.trim()) {
    ElMessage.warning('Vui lòng nhập hoặc tải lên nội dung tiểu thuyết')
    return
  }
  novelImporting.value = true
  try {
    const formData = new FormData()
    if (novelImportMode.value === 'file' && novelFileContent.value) {
      const blob = new Blob([novelFileContent.value], { type: 'text/plain' })
      formData.append('file', blob, novelFileName.value || 'novel.txt')
    } else {
      formData.append('text', text)
    }
    formData.append('title', scriptTitle.value || 'Nhập tiểu thuyết')
    formData.append('max_chapters', String(novelMaxChapters.value))
    formData.append('ai_summarize', String(novelAiSummarize.value))
    const { default: axios } = await import('axios')
    const baseURL = (await import('@/utils/request')).default.defaults.baseURL || '/api/v1'
    const res = await axios.post(`${baseURL}/dramas/import-novel`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    let chapters = res.data?.data?.chapters || res.data?.chapters || []
    if (!chapters.length) {
      ElMessage.warning('Không nhận diện được chương nào')
      return
    }
    // Nếu backend chỉ nhận ra 1 chương mà nội dung có nhiều tiêu đề “Tập N” đầu dòng, tách lại bằng quy tắc frontend (giống khi lưu kịch bản)
    const clientParsed = parseScriptIntoEpisodes(text)
    if (clientParsed.split && clientParsed.episodes.length > chapters.length) {
      chapters = clientParsed.episodes.map((e, i) => ({
        index: i + 1,
        title: e.title,
        content: e.script_content,
        script: e.script_content,
      }))
    }
    const toEpisodeRow = (ch, i) => ({
      episode_number: i + 1,
      title: (ch.title && String(ch.title).trim()) || 'Tập ' + (i + 1),
      script_content: String(ch.script ?? ch.content ?? '').trimEnd(),
      description: null,
      duration: 0,
    })
    const rows = chapters.map(toEpisodeRow)
    const plainScript = episodesListToPlainScript(
      rows.map((r) => ({ title: r.title, script_content: r.script_content }))
    )
    if (store.dramaId && rows.length >= 2) {
      await dramaAPI.saveEpisodes(store.dramaId, rows)
      await loadDrama()
      ElMessage.success(`Đã nhập và tách thành ${rows.length} tập`)
    } else {
      store.setScriptContent(plainScript || rows[0]?.script_content || '')
      ElMessage.success(
        rows.length >= 2
          ? `Đã nhập ${rows.length} chương (khi lưu kịch bản sẽ ghi thành nhiều tập)`
          : `Đã nhập thành công ${rows.length} chương, hãy sửa tiếp kịch bản`
      )
    }
    showNovelImport.value = false
    novelImportReset()
  } catch (e) {
    ElMessage.error(e.message || 'Nhập thất bại')
  } finally {
    novelImporting.value = false
  }
}

async function onGenerateScript() {
  trackFilmCreateAction('save_script_click')
  const content = (scriptContent.value ?? store.scriptContent ?? '').toString().trim()
  if (!content) {
    ElMessage.warning('Hãy bấm AI tạo ở “Tạo truyện” trước, hoặc tự nhập nội dung kịch bản')
    return
  }
  scriptGenerating.value = true
  try {
    const result = await saveScriptToBackend(content)
    if (result?.created) {
      ElMessage.success('Đã tạo dự án, đã lưu kịch bản')
    } else {
      ElMessage.success('Đã lưu kịch bản')
    }
    trackFilmCreateAction('save_script_complete', {
      extra: { created_project: !!result?.created },
    })
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  } finally {
    scriptGenerating.value = false
  }
}

async function onAddEpisode() {
  if (!store.dramaId) return
  const list = store.drama?.episodes || []
  const nextNum = list.length > 0
    ? Math.max(...list.map((e) => Number(e.episode_number) || 0), 0) + 1
    : 1
  const updated = list.map((ep, i) => ({
    episode_number: ep.episode_number ?? i + 1,
    title: ep.title || 'Tập ' + (ep.episode_number ?? i + 1),
    script_content: ep.script_content || '',
    description: ep.description,
    duration: ep.duration
  }))
  updated.push({
    episode_number: nextNum,
    title: 'Tập ' + nextNum,
    script_content: '',
    description: null,
    duration: 0
  })
  try {
    await dramaAPI.saveEpisodes(store.dramaId, updated)
    savedCurrentEpisodeNumber.value = nextNum
    await loadDrama()
    ElMessage.success('Đã thêm tập ' + nextNum)
  } catch (e) {
    ElMessage.error(e.message || 'Thêm thất bại')
  }
}

function onUploadResourceClick(type, id) {
  resourceUploadType.value = type
  resourceUploadId.value = id
  resourceImageFileInput.value?.click()
}

// Phân tích JSON extra_images, trả về mảng local_path
function parseExtraImages(item) {
  if (!item?.extra_images) return []
  try {
    const arr = typeof item.extra_images === 'string' ? JSON.parse(item.extra_images) : item.extra_images
    return Array.isArray(arr) ? arr.filter(Boolean) : []
  } catch { return [] }
}

// Chuyển local_path thành URL truy cập được
function localPathToUrl(p) {
  if (!p) return ''
  if (p.startsWith('http')) return p
  return '/static/' + p.replace(/^\//, '')
}

// Tìm đối tượng hiện tại của nhân vật/đạo cụ/bối cảnh trong store
function findResource(type, id) {
  const list = type === 'character' ? (store.characters ?? [])
    : type === 'prop' ? (store.props ?? [])
    : (store.scenes ?? [])
  return list.find((x) => Number(x.id) === Number(id)) || null
}

// Gắn ảnh vào nhân vật/đạo cụ/bối cảnh: chưa có ảnh thì làm ảnh chính, có rồi thì thành ảnh phụ
async function attachResourceImage(type, id, url, uploadedLocalPath) {
  const current = findResource(type, id)
  const hasPrimary = !!(current?.local_path || current?.image_url)

  if (hasPrimary) {
    // Đã có ảnh chính → thêm vào extra_images
    const extras = parseExtraImages(current)
    const newPath = uploadedLocalPath || url
    if (!extras.includes(newPath)) extras.push(newPath)
    const extraJson = JSON.stringify(extras)
    if (type === 'character') {
      await characterAPI.putImage(id, { extra_images: extraJson })
    } else if (type === 'prop') {
      await propAPI.update(id, { extra_images: extraJson })
    } else if (type === 'scene') {
      await sceneAPI.update(id, { extra_images: extraJson })
    }
  } else {
    // Chưa có ảnh chính → đặt làm ảnh chính
    if (type === 'character') {
      await characterAPI.putImage(id, { image_url: url, local_path: uploadedLocalPath ?? null })
    } else if (type === 'prop') {
      await propAPI.update(id, { image_url: url, local_path: uploadedLocalPath ?? null })
    } else if (type === 'scene') {
      await sceneAPI.update(id, { image_url: url, local_path: uploadedLocalPath ?? null })
    }
  }
  await loadDrama()
}

const showPropImagePicker = ref(false)
const propPickerTarget = ref(null)
const propPickerSource = ref('drama')
const propPickerKind = ref('prop')
const pickerTargetType = ref('prop') // loại mục đang được gắn ảnh
const PICKER_KINDS = {
  prop: { api: propLibraryAPI, label: 'đạo cụ', field: 'props' },
  scene: { api: sceneLibraryAPI, label: 'bối cảnh', field: 'scenes' },
  character: { api: characterLibraryAPI, label: 'nhân vật', field: 'characters' },
}
const propPickerKeyword = ref('')
const propPickerItems = ref([])
const propPickerLoading = ref(false)

function openImagePicker(type, target) {
  pickerTargetType.value = type
  propPickerKind.value = type
  propPickerTarget.value = target
  propPickerKeyword.value = ''
  showPropImagePicker.value = true
  loadPropPicker()
}

async function loadPropPicker() {
  propPickerLoading.value = true
  try {
    const kind = PICKER_KINDS[propPickerKind.value]
    const inDrama = propPickerSource.value === 'drama'
    const [res, drama] = await Promise.all([
      kind.api.list({
        ...(inDrama ? { drama_id: dramaId.value } : { global: 1 }),
        keyword: propPickerKeyword.value || undefined,
        page_size: 100
      }),
      inDrama ? dramaAPI.get(dramaId.value) : null
    ])
    const own = (drama?.[kind.field] ?? []).filter((x) => !(propPickerKind.value === pickerTargetType.value && x.id === propPickerTarget.value?.id))
    propPickerItems.value = mergePickerImages(own, res?.items ?? [], propPickerKeyword.value, propPickerTarget.value)
  } catch (e) {
    propPickerItems.value = []
    ElMessage.error(e.message || 'Không tải được kho')
  } finally {
    propPickerLoading.value = false
  }
}

async function onPickPropImage(item) {
  const target = propPickerTarget.value
  if (!target) return
  showPropImagePicker.value = false
  try {
    await attachResourceImage(pickerTargetType.value, target.id, item.image_url || localPathToUrl(item.local_path), item.local_path || null)
    ElMessage.success('Đã lấy ảnh từ kho')
  } catch (e) {
    ElMessage.error(e.message || 'Lấy ảnh thất bại')
  }
}

async function doUploadResourceImage(type, id, file) {
  if (!file || !type || id == null) return
  const key = type === 'character' ? 'char-' : type === 'prop' ? 'prop-' : 'scene-'
  uploadingResourceId.value = key + id
  try {
    const res = await uploadAPI.uploadImage(file, { dramaId: dramaId.value })
    const data = res?.data ?? res
    const uploadedLocalPath = data?.local_path || data?.path || null
    const url = data?.url || uploadedLocalPath
    if (!url) { ElMessage.error('Tải lên không trả về địa chỉ'); return }

    await attachResourceImage(type, id, url, uploadedLocalPath)
    ElMessage.success('Tải lên thành công')
  } catch (e) {
    ElMessage.error(e.message || 'Tải lên thất bại')
  } finally {
    uploadingResourceId.value = null
  }
}

// Đặt một ảnh phụ làm ảnh chính (ảnh chính cũ xuống đầu extra_images)
async function onSetPrimaryImage(type, item, extraPath) {
  const extras = parseExtraImages(item)
  const oldPrimary = item.local_path || ''
  const newExtras = extras.filter((p) => p !== extraPath)
  if (oldPrimary) newExtras.unshift(oldPrimary)
  const extraJson = JSON.stringify(newExtras)
  try {
    if (type === 'character') {
      await characterAPI.putImage(item.id, { local_path: extraPath, image_url: '', extra_images: extraJson })
    } else if (type === 'prop') {
      await propAPI.update(item.id, { local_path: extraPath, image_url: '', extra_images: extraJson })
    } else if (type === 'scene') {
      await sceneAPI.update(item.id, { local_path: extraPath, image_url: '', extra_images: extraJson })
    }
    await loadDrama()
  } catch (e) {
    ElMessage.error(e.message || 'Thao tác thất bại')
  }
}

// Xoá một ảnh phụ
async function onRemoveExtraImage(type, item, extraPath) {
  const extras = parseExtraImages(item).filter((p) => p !== extraPath)
  const extraJson = extras.length ? JSON.stringify(extras) : null
  try {
    if (type === 'character') {
      await characterAPI.putImage(item.id, { extra_images: extraJson })
    } else if (type === 'prop') {
      await propAPI.update(item.id, { extra_images: extraJson })
    } else if (type === 'scene') {
      await sceneAPI.update(item.id, { extra_images: extraJson })
    }
    await loadDrama()
  } catch (e) {
    ElMessage.error(e.message || 'Xoá thất bại')
  }
}

function onResourceImageFileChange(ev) {
  const file = ev.target?.files?.[0]
  const type = resourceUploadType.value
  const id = resourceUploadId.value
  if (!file || !type || id == null) {
    ev.target.value = ''
    return
  }
  doUploadResourceImage(type, id, file).finally(() => {
    resourceUploadType.value = null
    resourceUploadId.value = null
    ev.target.value = ''
  })
}


const savingSbImageKey = ref('')
async function onSaveSbImage(sb, kind, scope) {
  const image = getSbImage(sb.id) || { image_url: sb.composed_image || sb.image_url, local_path: sb.local_path }
  if (!image.image_url && !image.local_path) return ElMessage.warning('Phân cảnh chưa có ảnh')
  const { api, label } = PICKER_KINDS[kind]
  const where = scope === 'film' ? 'kho phim' : 'kho tư liệu'
  savingSbImageKey.value = `${sb.id}-${scope}`
  try {
    const res = await api.list({ ...(scope === 'film' ? { drama_id: dramaId.value } : { global: 1 }), page_size: 100 })
    const same = (x) => (image.local_path ? x.local_path === image.local_path : x.image_url === image.image_url)
    if ((res?.items ?? []).some(same)) return ElMessage.info(`Ảnh này đã có trong ${where}, mục ${label}`)
    await api.create(storyboardLibraryPayload(kind, sb, image, scope === 'film' ? dramaId.value : null))
    ElMessage.success(`Đã thêm vào ${where}, mục ${label}`)
  } catch (e) {
    ElMessage.error(e.message || 'Thêm vào kho thất bại')
  } finally {
    savingSbImageKey.value = ''
  }
}

function getSbFirstFrameUrl(sb) {
  const img = storyboardUseFirstLastFrame.value ? getSbFirstImage(sb.id) : getSbImage(sb.id)
  if (img && (img.image_url || img.local_path)) return assetImageUrl(img)
  if (sb.composed_image || sb.image_url) return imageUrl(sb.composed_image || sb.image_url)
  return ''
}

function getSbLastFrameUrl(sb) {
  const img = getSbLastImage(sb.id)
  if (img && (img.image_url || img.local_path)) return assetImageUrl(img)
  if (sb.last_frame_image_url || sb.last_frame_local_path) {
    return assetImageUrl({ image_url: sb.last_frame_image_url, local_path: sb.last_frame_local_path })
  }
  return ''
}

/** Video chế độ cổ điển: URL khung đầu (khung liền mạch có thể ghi đè) + khung cuối tuỳ chọn */
function sbVideoFirstLastUrls(sb, universal, contiguityFirstFrameUrl) {
  let first =
    contiguityFirstFrameUrl ||
    (universal ? '' : toAbsoluteImageUrl(getSbFirstFrameUrl(sb) || ''))
  if (!first && !universal) {
    first = toAbsoluteImageUrl(getSbFirstFrameUrl(sb) || '')
  }
  let last = undefined
  if (storyboardUseFirstLastFrame.value && !universal) {
    const lu = getSbLastFrameUrl(sb)
    if (lu) last = toAbsoluteImageUrl(lu)
  }
  return { first: first || undefined, last }
}

/** Lấy đường dẫn cục bộ của ảnh chính phân cảnh (để xét nâng độ phân giải) */
function getSbLocalImage(sb) {
  const img = getSbImage(sb.id)
  return img?.local_path || sb.local_path || null
}

/** P0-3: nâng độ phân giải ảnh phân cảnh (2x) */
async function onUpscaleSbImage(sb) {
  if (!sb?.id || upscalingSbIds.has(sb.id)) return
  upscalingSbIds.add(sb.id)
  try {
    await storyboardsAPI.upscale(sb.id)
    ElMessage.success('Nâng độ phân giải xong, ảnh đã cập nhật bản nét cao')
    await loadSingleStoryboardMedia(sb.id)
  } catch (e) {
    ElMessage.error(e.message || 'Nâng độ phân giải thất bại')
  } finally {
    upscalingSbIds.delete(sb.id)
  }
}

function normalizeAudioRelPath(raw) {
  const s = String(raw != null ? raw : '').trim().replace(/^\//, '')
  return s
}

/** Đường dẫn tương đối TTS thoại */
function sbDialogueAudioRelPath(sb) {
  if (!sb?.id) return ''
  const fromCache = sbDialogueAudioPaths.value[sb.id]
  const fromRow = sb.audio_local_path
  const raw = (fromCache != null && String(fromCache).trim() !== '') ? fromCache : (fromRow != null ? fromRow : '')
  return normalizeAudioRelPath(raw)
}

/** Đường dẫn tương đối TTS lời dẫn */
function sbNarrationAudioRelPath(sb) {
  if (!sb?.id) return ''
  const fromCache = sbNarrationAudioPaths.value[sb.id]
  const fromRow = sb.narration_audio_local_path
  const raw = (fromCache != null && String(fromCache).trim() !== '') ? fromCache : (fromRow != null ? fromRow : '')
  return normalizeAudioRelPath(raw)
}

function playSbTtsFromRel(rel) {
  if (!rel) return
  const url = `/static/${rel}`
  try {
    if (sbTtsPreviewAudio) {
      sbTtsPreviewAudio.pause()
      sbTtsPreviewAudio = null
    }
    const a = new Audio(url)
    sbTtsPreviewAudio = a
    a.addEventListener('ended', () => {
      if (sbTtsPreviewAudio === a) sbTtsPreviewAudio = null
    })
    a.play().catch(() => {
      ElMessage.warning('Không phát được âm thanh, hãy kiểm tra file còn tồn tại không')
      if (sbTtsPreviewAudio === a) sbTtsPreviewAudio = null
    })
  } catch (_) {
    ElMessage.warning('Không phát được âm thanh')
  }
}

function playSbDialogueTts(sb) {
  playSbTtsFromRel(sbDialogueAudioRelPath(sb))
}

function playSbNarrationTts(sb) {
  playSbTtsFromRel(sbNarrationAudioRelPath(sb))
}

/** P2-4: Lồng tiếng TTS cho thoại của phân cảnh */
async function onTtsSbDialogue(sb) {
  if (!sb?.id || ttsSbIds.has(sb.id)) return
  if (!sb.dialogue?.trim()) {
    ElMessage.warning('Phân cảnh này không có thoại')
    return
  }
  ttsSbIds.add(sb.id)
  try {
    const res = await fetch('/api/v1/audio/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyboard_id: sb.id, text: sb.dialogue, tts_kind: 'dialogue' }),
    })
    const data = await res.json()
    const businessOk = data.success === true || Number(data.code) === 200
    if (!res.ok || !businessOk) {
      throw new Error(data.error?.message || data.message || 'Lồng tiếng thất bại')
    }
    if (data.data?.local_path) {
      sbDialogueAudioPaths.value = { ...sbDialogueAudioPaths.value, [sb.id]: data.data.local_path }
      sb.audio_local_path = data.data.local_path
      ElMessage.success('Đã tạo lồng tiếng')
    }
  } catch (e) {
    ElMessage.error(e.message || 'Lồng tiếng TTS thất bại')
  } finally {
    ttsSbIds.delete(sb.id)
  }
}

/** Tạo TTS cho lời dẫn phân cảnh (dùng chung API với thoại, khác văn bản) */
async function onTtsSbNarration(sb) {
  if (!sb?.id || ttsSbNarrationIds.has(sb.id)) return
  const text = ((sbNarration.value[sb.id] ?? sb.narration) || '').toString().trim()
  if (!text) {
    ElMessage.warning('Phân cảnh này không có lời dẫn')
    return
  }
  ttsSbNarrationIds.add(sb.id)
  try {
    const res = await fetch('/api/v1/audio/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyboard_id: sb.id, text, tts_kind: 'narration' }),
    })
    const data = await res.json()
    const businessOk = data.success === true || Number(data.code) === 200
    if (!res.ok || !businessOk) {
      throw new Error(data.error?.message || data.message || 'Lồng tiếng lời dẫn thất bại')
    }
    if (data.data?.local_path) {
      sbNarrationAudioPaths.value = { ...sbNarrationAudioPaths.value, [sb.id]: data.data.local_path }
      sb.narration_audio_local_path = data.data.local_path
      ElMessage.success('Đã tạo lồng tiếng lời dẫn')
    }
  } catch (e) {
    ElMessage.error(e.message || 'TTS lời dẫn thất bại')
  } finally {
    ttsSbNarrationIds.delete(sb.id)
  }
}

function formatSrtTimestamp(ms) {
  if (!Number.isFinite(ms) || ms < 0) ms = 0
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const z = Math.floor(ms % 1000)
  const p2 = (n) => String(n).padStart(2, '0')
  return `${p2(h)}:${p2(m)}:${p2(s)},${String(z).padStart(3, '0')}`
}

/** Xuất bảng phân cảnh của tập hiện tại (mỗi cảnh một dòng; chế độ khung đầu/cuối gồm prompt riêng từng khung) */
async function onExportStoryboardSheet() {
  const boards = storyboards.value || []
  if (!boards.length) {
    ElMessage.warning('Chưa có phân cảnh')
    return
  }
  const epNum = store.currentEpisode?.episode_number
  const dramaTitle = (store.drama?.title || 'project').replace(/[\\/:*?"<>|]/g, '_')
  const epLabel = epNum != null ? `Tập ${epNum}` : `ep${currentEpisodeId.value || '1'}`
  const filenameBase = `${dramaTitle}-${epLabel}-Bảng phân cảnh`
  const useFirstLast = !!storyboardUseFirstLastFrame.value

  exportingStoryboardSheet.value = true
  const framePromptBySbId = {}
  try {
    await Promise.all(
      boards.map(async (sb) => {
        try {
          const res = await storyboardsAPI.getFramePrompts(sb.id)
          const fps = res?.frame_prompts || []
          framePromptBySbId[sb.id] = {
            first: fps.find((r) => r.frame_type === 'first')?.prompt?.trim() || '',
            last: fps.find((r) => r.frame_type === 'last')?.prompt?.trim() || '',
          }
        } catch (_) {
          framePromptBySbId[sb.id] = { first: '', last: '' }
        }
      })
    )
  } finally {
    exportingStoryboardSheet.value = false
  }

  function resolveFirstFramePrompt(sbId) {
    const cached = framePromptBySbId[sbId]?.first
    if (cached) return cached
    const imgPrompt = getSbFirstImage(sbId)?.prompt?.trim()
    if (imgPrompt) return imgPrompt
    if (useFirstLast) return buildFirstFrameImagePrompt(sbId)
    return ''
  }

  function resolveLastFramePrompt(sbId) {
    const cached = framePromptBySbId[sbId]?.last
    if (cached) return cached
    const imgPrompt = getSbLastImage(sbId)?.prompt?.trim()
    if (imgPrompt) return imgPrompt
    if (useFirstLast) return buildLastFrameImagePrompt(sbId)
    return ''
  }

  const result = exportStoryboardSheet(
    {
      storyboards: boards,
      getScene: (sbId) => getSbSelectedScene(sbId),
      getCharacters: (sbId) => getSbSelectedCharacters(sbId),
      getProps: (sbId) => getSbSelectedProps(sbId),
      getMovementLabel,
      getFirstFramePrompt: resolveFirstFramePrompt,
      getLastFramePrompt: resolveLastFramePrompt,
      getField(sb, key) {
        const id = sb.id
        const map = {
          title: sbTitle.value[id],
          location: sbLocation.value[id],
          time: sbTime.value[id],
          duration: sbDuration.value[id] ?? sb.duration,
          dialogue: sbDialogue.value[id],
          narration: sbNarration.value[id],
          action: sbAction.value[id],
          result: sbResult.value[id],
          atmosphere: sbAtmosphere.value[id],
          shot_type: sbShotType.value[id],
          movement: sbMovement.value[id],
          layout_description: sbLayoutDescription.value[id],
          universal_segment_text: sbUniversalSegmentText.value[id],
        }
        if (Object.prototype.hasOwnProperty.call(map, key)) {
          const v = map[key]
          return v != null && v !== '' ? v : sb[key]
        }
        return sb[key]
      },
    },
    filenameBase
  )

  if (!result.ok) {
    ElMessage.warning('Phân cảnh hiện tại không có gì để xuất')
    return
  }
  ElMessage.success(`Đã xuất bảng phân cảnh (${result.count} cảnh quay)`)
}

function downloadSrt(text, episodeId) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  a.download = `narration-${episodeId}.srt`
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Có video phân cảnh thì lấy mốc của bản dựng trong studio; chưa có thì tính theo thời lượng dự kiến */
async function onExportNarrationSrt() {
  const epId = currentEpisodeId.value
  const boards = storyboards.value || []
  if (!epId || !boards.length) {
    ElMessage.warning('Chưa có phân cảnh')
    return
  }
  if (sceneVideoCount.value) {
    let doc
    try {
      doc = (await videoEditAPI.get(epId)).document
    } catch {
      return // interceptor đã báo lỗi
    }
    const text = narrationSrt(doc)
    if (!text) {
      ElMessage.warning('Bản dựng trong studio không có lời dẫn để xuất')
      return
    }
    downloadSrt(text, epId)
    ElMessage.success('Đã tải SRT lời dẫn, khớp với bản dựng trong studio')
    return
  }
  let tMs = 0
  const lines = []
  let idx = 1
  for (const sb of boards) {
    const durSec = Number(sbDuration.value[sb.id] ?? sb.duration)
    const sec = Number.isFinite(durSec) && durSec > 0 ? durSec : 5
    const durMs = Math.round(sec * 1000)
    const text = ((sbNarration.value[sb.id] ?? sb.narration) || '').toString().trim()
    if (text) {
      const start = formatSrtTimestamp(tMs)
      const end = formatSrtTimestamp(tMs + durMs)
      lines.push(String(idx++), `${start} --> ${end}`, text, '')
    }
    tMs += durMs
  }
  if (!lines.length) {
    ElMessage.warning('Phân cảnh hiện tại không có lời dẫn để xuất')
    return
  }
  downloadSrt(lines.join('\n'), epId)
  ElMessage.warning('Tập chưa có video phân cảnh, SRT vừa tải tính theo thời lượng dự kiến nên có thể lệch tiếng')
}

async function onSaveSbNarrationField(sb) {
  if (!sb?.id) return
  const next = (sbNarration.value[sb.id] || '').toString().trim()
  const prev = (sb.narration || '').toString().trim()
  if (next === prev) return
  try {
    await storyboardsAPI.update(sb.id, { narration: next || null })
    const list = store.currentEpisode?.storyboards
    if (Array.isArray(list)) {
      const row = list.find((x) => Number(x.id) === Number(sb.id))
      if (row) row.narration = next || null
    }
  } catch (_) { /* Lỗi im lặng, tránh ngắt lúc đang gõ */ }
}

function isSbUniversalMode(sbId) {
  return sbCreationMode.value[sbId] === 'universal'
}

function setSbCreationModeId(sbId, mode) {
  if (sbId == null) return
  const m = mode === 'universal' ? 'universal' : 'classic'
  sbCreationMode.value = { ...sbCreationMode.value, [sbId]: m }
}

async function onToggleSbUniversalMode(sb) {
  if (!sb?.id) return
  const cur = isSbUniversalMode(sb.id) ? 'universal' : 'classic'
  const next = cur === 'universal' ? 'classic' : 'universal'
  sbCreationMode.value = { ...sbCreationMode.value, [sb.id]: next }
  try {
    await storyboardsAPI.update(sb.id, { creation_mode: next })
    const list = store.currentEpisode?.storyboards
    if (Array.isArray(list)) {
      const row = list.find((x) => Number(x.id) === Number(sb.id))
      if (row) row.creation_mode = next
    }
  } catch (e) {
    sbCreationMode.value = { ...sbCreationMode.value, [sb.id]: cur }
    ElMessage.error(e.message || 'Lưu thất bại')
  }
}

async function onSaveUniversalSegmentField(sb) {
  if (!sb?.id) return
  const next = (sbUniversalSegmentText.value[sb.id] || '').toString()
  const prev = (sb.universal_segment_text || '').toString()
  if (next === prev) return
  try {
    await storyboardsAPI.update(sb.id, { universal_segment_text: next.trim() || null })
    const list = store.currentEpisode?.storyboards
    if (Array.isArray(list)) {
      const row = list.find((x) => Number(x.id) === Number(sb.id))
      if (row) row.universal_segment_text = next.trim() || null
    }
  } catch (_) { /* Lỗi im lặng, tránh ngắt lúc đang gõ */ }
}

function universalSegmentDurationSecForSb(sb) {
  const dUi = Number(sbDuration.value[sb?.id])
  const dRow = Number(sb?.duration)
  const dProj = Number(videoClipDuration.value)
  return Number.isFinite(dUi) && dUi > 0
    ? dUi
    : Number.isFinite(dRow) && dRow > 0
      ? dRow
      : Number.isFinite(dProj) && dProj > 0
        ? dProj
        : 5
}

/** Thời lượng khi gửi API video: ưu tiên cấu hình của cảnh, rồi đến “số giây mỗi đoạn” của dự án */
function getSbVideoDurationForApi(sb) {
  const perSb = Number(sbDuration.value[sb?.id] ?? sb?.duration)
  if (Number.isFinite(perSb) && perSb > 0) return perSb
  const clip = Number(videoClipDuration.value)
  if (Number.isFinite(clip) && clip > 0) return clip
  return undefined
}

/** Tạo/trau chuốt prompt toàn năng: gửi các trường phân cảnh đang ở ô sửa (tránh chưa bấm lưu mà dùng thoại cũ trong CSDL) */
function buildUniversalSegmentFieldOverrides(sb) {
  if (!sb?.id) return {}
  const id = sb.id
  const trimOrNull = (v) => {
    const s = (v ?? '').toString().trim()
    return s || null
  }
  return {
    title: trimOrNull(sbTitle.value[id] ?? sb.title),
    description: trimOrNull(sb.description),
    location: trimOrNull(sbLocation.value[id] ?? sb.location),
    time: trimOrNull(sbTime.value[id] ?? sb.time),
    action: trimOrNull(sbAction.value[id] ?? sb.action),
    dialogue: trimOrNull(sbDialogue.value[id] ?? sb.dialogue),
    narration: trimOrNull(sbNarration.value[id] ?? sb.narration),
    result: trimOrNull(sbResult.value[id] ?? sb.result),
    atmosphere: trimOrNull(sbAtmosphere.value[id] ?? sb.atmosphere),
    shot_type: trimOrNull(sbShotType.value[id] ?? sb.shot_type),
    movement: trimOrNull(sbMovement.value[id] ?? sb.movement),
    layout_description: trimOrNull(sbLayoutDescription.value[id] ?? sb.layout_description),
  }
}

/** Đoạn toàn năng: đổi @ảnhN sang placeholder Grok <IMAGE_N> */
function universalSegmentAtImageToGrokTags(text) {
  return (text || '').replace(/@ảnh(\d+)/g, '<IMAGE_$1>')
}

function onUniversalSegmentToGrokVideoTags(sb) {
  if (!sb?.id) return
  const raw = (sbUniversalSegmentText.value[sb.id] ?? '').toString()
  if (!raw.trim()) {
    ElMessage.warning('Hãy điền hoặc tạo mô tả đoạn trước')
    return
  }
  const next = universalSegmentAtImageToGrokTags(raw)
  if (next === raw) {
    ElMessage.info('Không thấy dấu @ảnhN, không cần chuyển đổi')
    return
  }
  sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: next }
  void onSaveUniversalSegmentField(sb)
  ElMessage.success('Đã đổi sang định dạng placeholder video của Grok (<IMAGE_N>)')
}

function onUniversalSegmentPromptMenu(sb, cmd) {
  if (cmd === 'generate') onGenerateUniversalSegmentPrompt(sb, {})
  else if (cmd === 'generate-force') onGenerateUniversalSegmentPrompt(sb, { forceWithoutReferenceImages: true })
  else if (cmd === 'polish') onPolishUniversalSegmentPromptStream(sb, {})
  else if (cmd === 'polish-force') onPolishUniversalSegmentPromptStream(sb, { forceWithoutReferenceImages: true })
  else if (cmd === 'to-grok-video-tags') onUniversalSegmentToGrokVideoTags(sb)
}

/** Chế độ toàn năng: tạo mô tả đoạn dạng luồng theo các trường có cấu trúc của phân cảnh (NDJSON) */
async function onGenerateUniversalSegmentPrompt(sb, opts = {}) {
  if (!sb?.id || generatingUniversalSegmentIds.has(sb.id)) return
  const force = !!opts.forceWithoutReferenceImages
  generatingUniversalSegmentIds.add(sb.id)
  let live = ''
  try {
    const durationSec = universalSegmentDurationSecForSb(sb)
    const data = await storyboardsAPI.generateUniversalSegmentPromptStream(
      sb.id,
      {
        duration: durationSec,
        field_overrides: buildUniversalSegmentFieldOverrides(sb),
        ...(force ? { force_without_reference_images: true } : {}),
      },
      (delta) => {
        live += delta
        sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: live }
      }
    )
    const text = (data?.universal_segment_text ?? '').toString().trim()
    if (!text) {
      ElMessage.warning('Chưa nhận đủ kết quả tạo, vui lòng thử lại')
      return
    }
    sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: text }
    const list = store.currentEpisode?.storyboards
    if (Array.isArray(list)) {
      const row = list.find((x) => Number(x.id) === Number(sb.id))
      if (row) row.universal_segment_text = text
    }
    ElMessage.success(force ? 'Đã tạo prompt đoạn toàn năng (bỏ qua kiểm tra ảnh)' : 'Đã tạo prompt đoạn toàn năng từ phân cảnh')
  } catch (e) {
    ElMessage.error(e.message || 'Tạo thất bại, hãy kiểm tra cấu hình mô hình văn bản')
  } finally {
    generatingUniversalSegmentIds.delete(sb.id)
  }
}

/** Chế độ toàn năng: trau chuốt mô tả đoạn dạng luồng theo kịch bản và cảnh lân cận (NDJSON phía máy chủ) */
async function onPolishUniversalSegmentPromptStream(sb, opts = {}) {
  if (!sb?.id || generatingUniversalSegmentIds.has(sb.id)) return
  const force = !!opts.forceWithoutReferenceImages
  const draft = sbUniversalSegmentTrimmed(sb)
  if (!draft) {
    ElMessage.warning('Hãy điền hoặc tạo mô tả đoạn rồi mới trau chuốt')
    return
  }
  generatingUniversalSegmentIds.add(sb.id)
  let live = ''
  try {
    const durationSec = universalSegmentDurationSecForSb(sb)
    const data = await storyboardsAPI.polishUniversalSegmentPromptStream(
      sb.id,
      {
        duration: durationSec,
        draft_universal_segment_text: draft,
        field_overrides: buildUniversalSegmentFieldOverrides(sb),
        ...(force ? { force_without_reference_images: true } : {}),
      },
      (delta) => {
        live += delta
        sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: live }
      }
    )
    const text = (data?.universal_segment_text ?? '').toString().trim()
    if (!text) {
      ElMessage.warning('Chưa nhận đủ kết quả trau chuốt, vui lòng thử lại')
      return
    }
    sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: text }
    const list = store.currentEpisode?.storyboards
    if (Array.isArray(list)) {
      const row = list.find((x) => Number(x.id) === Number(sb.id))
      if (row) row.universal_segment_text = text
    }
    ElMessage.success(force ? 'Đã trau chuốt và lưu đoạn toàn năng (bỏ qua kiểm tra ảnh)' : 'Đã trau chuốt và lưu prompt đoạn toàn năng')
  } catch (e) {
    ElMessage.error(e.message || 'Trau chuốt thất bại, hãy kiểm tra cấu hình mô hình văn bản')
  } finally {
    generatingUniversalSegmentIds.delete(sb.id)
  }
}

/**
 * Sau khi tạo xong kịch bản phân cảnh: trau chuốt lần lượt từng đoạn toàn năng dạng luồng theo thứ tự cảnh (máy chủ đã lưu).
 * @param {{ checkPause?: () => Promise<void>, onShotProgress?: (cur:number,total:number,sb:object)=>void, onShotError?: (sb:object,msg:string)=>void }} opts
 */
async function polishUniversalSegmentsAfterGeneration(opts = {}) {
  const checkPause = typeof opts.checkPause === 'function' ? opts.checkPause : async () => {}
  const onShotProgress = typeof opts.onShotProgress === 'function' ? opts.onShotProgress : null
  const onShotError = typeof opts.onShotError === 'function' ? opts.onShotError : null

  if (!storyboardUniversalOmni.value) return { polished: 0, skipped: true }

  const rawList = store.currentEpisode?.storyboards || []
  const list = rawList.slice().sort((a, b) => (Number(a.storyboard_number) || 0) - (Number(b.storyboard_number) || 0))
  const targets = list.filter((sb) => sb?.id && isSbUniversalMode(sb.id) && sbUniversalSegmentTrimmed(sb))

  if (!targets.length) return { polished: 0, skipped: true }

  universalOmniPolishRunning.value = true
  universalOmniPolishAbort.value = false
  universalOmniPolishProgress.value = { current: 0, total: targets.length, label: '' }
  let polished = 0
  try {
    for (let i = 0; i < targets.length; i++) {
      if (universalOmniPolishAbort.value) break
      await checkPause()
      const sb = targets[i]
      const cur = i + 1
      const label = '#' + (sb.storyboard_number ?? cur) + (sb.title ? ' ' + String(sb.title).slice(0, 20) : '')
      universalOmniPolishProgress.value = { current: cur, total: targets.length, label }
      if (onShotProgress) onShotProgress(cur, targets.length, sb)

      const draft = sbUniversalSegmentTrimmed(sb)
      if (!draft) continue

      generatingUniversalSegmentIds.add(sb.id)
      let live = ''
      try {
        const durationSec = universalSegmentDurationSecForSb(sb)
        const data = await storyboardsAPI.polishUniversalSegmentPromptStream(
          sb.id,
          {
            duration: durationSec,
            draft_universal_segment_text: draft,
            field_overrides: buildUniversalSegmentFieldOverrides(sb),
            force_without_reference_images: true,
          },
          (delta) => {
            live += delta
            sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: live }
          }
        )
        const text = (data?.universal_segment_text ?? '').toString().trim()
        if (text) {
          polished += 1
          sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: text }
          const storyList = store.currentEpisode?.storyboards
          if (Array.isArray(storyList)) {
            const row = storyList.find((x) => Number(x.id) === Number(sb.id))
            if (row) row.universal_segment_text = text
          }
        }
      } catch (e) {
        const msg = e?.message || String(e)
        if (onShotError) onShotError(sb, msg)
        else ElMessage.warning(`Phân cảnh #${sb.storyboard_number ?? sb.id} trau chuốt toàn năng thất bại: ${msg}`)
      } finally {
        generatingUniversalSegmentIds.delete(sb.id)
      }
      await pipelineRest()
    }
  } finally {
    universalOmniPolishRunning.value = false
    universalOmniPolishProgress.value = { current: 0, total: 0, label: '' }
  }
  return { polished, skipped: false }
}

/** Lấy URL thật của ảnh tham chiếu để tạo video */
async function getMainImageUrlForVideo(sb) {
  return getSbFirstFrameUrl(sb)
}

/** Chuyển thành URL tuyệt đối để API video truy cập (backend/bên thứ ba phải truy cập được) */
function toAbsoluteImageUrl(url) {
  if (!url || !String(url).trim()) return ''
  const s = String(url).trim()
  if (s.startsWith('http://') || s.startsWith('https://')) return s
  const base = (baseUrl.value || '').replace(/\/$/, '') || (typeof window !== 'undefined' ? window.location.origin : '')
  return base ? base + (s.startsWith('/') ? s : '/' + s) : s
}

function sbUniversalSegmentTrimmed(sb) {
  if (!sb?.id) return ''
  return (sbUniversalSegmentText.value[sb.id] ?? sb.universal_segment_text ?? '').toString().trim()
}

function sbCanSubmitVideo(sb) {
  if (!sb) return false
  if (localImageVideoDefault.value) return !!getSbFirstFrameUrl(sb)
  const vp = (sb.video_prompt || '').toString().trim()
  if (vp) return true
  if (isSbUniversalMode(sb.id)) return !!sbUniversalSegmentTrimmed(sb)
  return false
}

/** Văn bản gửi API video: chế độ toàn năng có mô tả đoạn thì chỉ gửi đoạn đó (không ghép video_prompt, tránh hành động/lời dẫn lấn át sắp xếp @ảnh) */
function buildSbVideoPromptForApi(sb, { preferClassicPrompt = false } = {}) {
  const vp = (sb.video_prompt || '').toString().trim()
  const seg = sbUniversalSegmentTrimmed(sb)
  if (preferClassicPrompt) return vp || seg
  if (isSbUniversalMode(sb.id)) {
    if (seg) return seg
    return vp
  }
  return vp
}

/** Chế độ toàn năng: ô tham chiếu theo đúng số @ảnhN trong prompt (backend đánh số cùng thứ tự); ảnh trùng được gộp lúc gửi */
function getSbUniversalOmniRefSlots(sb) {
  if (!sb?.id) return []
  const out = []
  let idx = 1
  const scene = getSbSelectedScene(sb.id)
  if (scene && hasAssetImage(scene)) {
    out.push({
      index: idx++,
      kind: 'scene',
      name: (scene.name || 'Bối cảnh').toString(),
      thumbUrl: assetImageUrl(scene),
    })
  }
  for (const c of getSbSelectedCharacters(sb.id)) {
    if (hasAssetImage(c)) {
      out.push({
        index: idx++,
        kind: 'character',
        name: (c.name || 'Nhân vật').toString(),
        thumbUrl: assetImageUrl(c),
      })
    }
  }
  for (const p of getSbSelectedProps(sb.id)) {
    if (hasAssetImage(p)) {
      out.push({
        index: idx++,
        kind: 'prop',
        name: (p.name || 'Vật phẩm').toString(),
        thumbUrl: assetImageUrl(p),
      })
    }
  }
  return out
}

/** Địa chỉ khung cuối cảnh trước đang nối vào phân cảnh này; chưa nối thì rỗng */
function sbTailFrameUrl(sb) {
  const img = linkedTailFrame(sb, sbImages.value[sb?.id])
  return img ? assetImageUrl(img) : ''
}

/** Toàn năng: prompt + ảnh gửi đi; đã nối khung cuối cảnh trước thì mở đầu bằng đúng khung đó */
function buildSbOmniVideoInput(sb) {
  return omniVideoInput({
    slots: getSbUniversalOmniRefSlots(sb).map((slot) => ({ ...slot, url: toAbsoluteImageUrl(slot.thumbUrl) })),
    prompt: buildSbVideoPromptForApi(sb),
    tailUrl: toAbsoluteImageUrl(sbTailFrameUrl(sb)),
  })
}

/** Bỏ nối: trả khung đầu về ảnh gần nhất không phải khung nối, không có thì để trống */
async function onUnlinkTailFrame(sb) {
  const previous = getSbAllImages(sb.id).find((i) => i.provider !== 'tail-frame' && i.frame_type !== 'storyboard_last')
  try {
    await storyboardsAPI.update(sb.id, {
      first_frame_image_id: previous?.id ?? null,
      image_url: previous?.image_url || null,
      local_path: previous?.local_path || null,
    })
    delete sbSelectedImgId.value[sb.id]
    await refreshStoryboardsOnly()
    ElMessage.success('Đã bỏ nối khung cuối cảnh trước')
  } catch (e) {
    if (!e.response) ElMessage.error(e.message || 'Bỏ nối thất bại')
  }
}

/** Hạ cấp toàn năng không phải Seedance2: chỉ ảnh tham chiếu bối cảnh (nếu có) */
function collectSbSceneOnlyReferenceAbsoluteUrls(sb) {
  if (!sb?.id) return []
  const scene = getSbSelectedScene(sb.id)
  if (scene && hasAssetImage(scene)) {
    const abs = toAbsoluteImageUrl(assetImageUrl(scene))
    return abs ? [abs] : []
  }
  return []
}

let activeVideoAiConfigCache = null
let activeVideoAiConfigCacheAt = 0
const ACTIVE_VIDEO_AI_CONFIG_TTL_MS = 15000

function invalidateActiveVideoAiConfigCache() {
  activeVideoAiConfigCache = null
  activeVideoAiConfigCacheAt = 0
}

async function getActiveVideoAiConfig() {
  const now = Date.now()
  if (activeVideoAiConfigCache && now - activeVideoAiConfigCacheAt < ACTIVE_VIDEO_AI_CONFIG_TTL_MS) {
    return activeVideoAiConfigCache
  }
  try {
    const rows = await aiAPI.list('video')
    const list = Array.isArray(rows) ? rows : []
    const active = list.filter((c) => c.is_active !== false)
    activeVideoAiConfigCache = active.find((c) => c.is_default) || active[0] || null
  } catch {
    activeVideoAiConfigCache = null
  }
  activeVideoAiConfigCacheAt = now
  return activeVideoAiConfigCache
}

async function confirmUniversalNonSeedance2Video() {
  await ElMessageBox.confirm(
    'Mô hình video hiện tại không hỗ trợ nhiều ảnh tham chiếu, chế độ toàn năng sẽ hạ cấp: ưu tiên ảnh chính của phân cảnh, không có thì chỉ truyền ảnh bối cảnh. Tiếp tục không?',
    'Chế độ toàn năng không khớp mô hình',
    { confirmButtonText: 'Tiếp tục', cancelButtonText: 'Huỷ', type: 'warning' }
  )
}

function onEditSbImagePrompt(sb) {
  if (!sb?.id) return
  editingSbImagePromptId.value = sb.id
  editingSbImagePromptText.value = (sb.image_prompt || '').toString()
}

async function onOpenSbPromptDialog(sb) {
  if (!sb?.id) return
  sbPromptTarget.value = sb
  sbPromptImageText.value = (sb.image_prompt || '').toString()
  sbPromptPolishedText.value = (sb.polished_prompt || '').toString()
  const rawVideo = (sb.video_prompt || '').toString()
  sbPromptVideoText.value = formatVideoPromptForEdit(rawVideo)
  showSbPromptDialog.value = true
  try {
    const fresh = await storyboardsAPI.get(sb.id)
    if (fresh?.id) {
      sbPromptTarget.value = fresh
      sbPromptImageText.value = (fresh.image_prompt || '').toString()
      sbPromptPolishedText.value = (fresh.polished_prompt || '').toString()
      sbPromptVideoText.value = formatVideoPromptForEdit((fresh.video_prompt || '').toString())
    }
  } catch (_) {}
}

function formatVideoPromptForEdit(text) {
  if (!text) return ''
  // Xuống dòng theo các đoạn như “Chủ thể: ”, “Chuyển động: ” cho dễ đọc
  return text
    .replace(/([\u3002\uff1b.;])\s*(Chủ thể|Chuyển động|Môi trường|Chuyển máy|Thẩm mỹ|Âm thanh|Thời lượng)([\uff1a:])/g, '$1\n$2$3')
    .replace(/^\s+|\s+$/g, '')
}

async function onPolishSbPrompt() {
  const sb = sbPromptTarget.value
  if (!sb?.id) return
  sbPromptPolishing.value = true
  try {
    const res = await storyboardsAPI.polishPrompt(sb.id)
    if (res?.polished_prompt) {
      sbPromptPolishedText.value = res.polished_prompt
      ElMessage.success('Đã tạo prompt tối ưu chung')
    }
  } catch (e) {
    ElMessage.error(e.message || 'Tạo thất bại, hãy kiểm tra cấu hình mô hình văn bản')
  } finally {
    sbPromptPolishing.value = false
  }
}

async function onSaveSbPromptDialog() {
  const sb = sbPromptTarget.value
  if (!sb?.id) return
  sbPromptSaving.value = true
  try {
    const normalizedVideo = (sbPromptVideoText.value || '').replace(/\s+/g, ' ').trim()
    await storyboardsAPI.update(sb.id, {
      image_prompt: sbPromptImageText.value.trim() || null,
      polished_prompt: sbPromptPolishedText.value.trim() || null,
      video_prompt: normalizedVideo || null,
    })
    await loadDrama()
    showSbPromptDialog.value = false
    ElMessage.success('Đã lưu prompt')
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  } finally {
    sbPromptSaving.value = false
  }
}

async function onSaveSbImagePrompt(sb) {
  if (!sb?.id) return
  try {
    await storyboardsAPI.update(sb.id, { image_prompt: (editingSbImagePromptText.value || '').toString().trim() || null })
    await loadDrama()
    editingSbImagePromptId.value = null
    ElMessage.success('Đã lưu prompt ảnh')
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  }
}

function onEditSbVideoPrompt(sb) {
  if (!sb?.id) return
  editingSbVideoPromptId.value = sb.id
  editingSbVideoPromptText.value = (sb.video_prompt || '').toString()
}

/** Chuyển bộ ba góc nhìn có cấu trúc thành đoạn mô tả tiếng Anh + nhãn tiếng Việt (khớp angleService.js) */
function angleToPromptFragment(h, v, s) {
  const hDesc = { front:'shooting from the front', front_left:'shooting from front-left at 45-degree angle', left:'shooting from the left side, profile view', back_left:'shooting from back-left at 135-degree angle', back:"shooting from behind, character's back to camera", back_right:'shooting from back-right at 135-degree angle', right:'shooting from the right side, profile view', front_right:'shooting from front-right at 45-degree angle' }
  const vDesc = { worm:"extreme low-angle worm's eye view, camera near ground pointing sharply upward, strong upward perspective distortion, background shows sky/ceiling", low:'low-angle upward shot, camera below eye-line, slight upward tilt, empowering perspective', eye_level:'eye-level shot, neutral perspective, natural horizontal framing', high:"high-angle bird's eye view, camera above looking down, background shows floor/ground with downward perspective distortion" }
  const sDesc = { close_up:'close-up shot (face/bust framing), subject fills most of frame, shallow depth of field, background softly blurred', medium:'medium shot (waist-up to full body), character and immediate surroundings visible, moderate depth of field', wide:'wide shot (full body with environment), subject small relative to scene, deep depth of field, environment context prominent' }
  const hLabel = { front:'Chính diện', front_left:'Trước trái', left:'Bên trái', back_left:'Sau trái', back:'Phía sau', back_right:'Sau phải', right:'Bên phải', front_right:'Trước phải' }
  const vLabel = { worm:'Sát đất ngước lên', low:'Góc thấp', eye_level:'Ngang tầm mắt', high:'Góc cao' }
  const sLabel = { close_up:'Đặc tả', medium:'Trung cảnh', wide:'Toàn cảnh' }
  const fragment = [sDesc[s] || sDesc.medium, vDesc[v] || vDesc.eye_level, hDesc[h] || hDesc.front].join(', ')
  const label = `${sLabel[s] || 'Trung cảnh'}·${vLabel[v] || 'Ngang tầm mắt'}·${hLabel[h] || 'Chính diện'}`
  return { fragment, label }
}

async function onSaveSbVideoFields(sb) {
  if (!sb?.id) return
  try {
    await storyboardsAPI.update(sb.id, {
      title: (sbTitle.value[sb.id] || '').toString().trim() || null,
      location: (sbLocation.value[sb.id] || '').toString().trim() || null,
      time: (sbTime.value[sb.id] || '').toString().trim() || null,
      duration: Number(sbDuration.value[sb.id]) || 5,
      action: (sbAction.value[sb.id] || '').toString().trim() || null,
      dialogue: (sbDialogue.value[sb.id] || '').toString().trim() || null,
      narration: (sbNarration.value[sb.id] || '').toString().trim() || null,
      atmosphere: (sbAtmosphere.value[sb.id] || '').toString().trim() || null,
      result: (sbResult.value[sb.id] || '').toString().trim() || null,
      angle: (sbAngle.value[sb.id] || '').toString().trim() || null,
      angle_h: sbAngleH.value[sb.id] || null,
      angle_v: sbAngleV.value[sb.id] || null,
      angle_s: sbAngleS.value[sb.id] || null,
      movement: (sbMovement.value[sb.id] || '').toString().trim() || null,
      lighting_style: sbLighting.value[sb.id] || null,
      depth_of_field: sbDof.value[sb.id] || null,
      shot_type: (sbShotType.value[sb.id] || '').toString().trim() || null,
      layout_description: (sbLayoutDescription.value[sb.id] || '').toString().trim() || null,
      creation_mode: sbCreationMode.value[sb.id] === 'universal' ? 'universal' : 'classic',
      universal_segment_text: (sbUniversalSegmentText.value[sb.id] || '').toString().trim() || null,
    })
    const rebuilt = await storyboardsAPI.rebuildVideoPrompt(sb.id)
    const newVp = (rebuilt?.video_prompt && String(rebuilt.video_prompt).trim()) || ''
    if (newVp) {
      videoParamsTarget.value = { ...sb, video_prompt: newVp }
    }
    await loadDrama()
    ElMessage.success('Đã lưu, prompt video đã tự tạo theo quy tắc mới nhất')
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  }
}

async function onSaveSbVideoPrompt(sb) {
  if (!sb?.id) return
  try {
    await storyboardsAPI.update(sb.id, { video_prompt: (editingSbVideoPromptText.value || '').toString().trim() || null })
    await loadDrama()
    editingSbVideoPromptId.value = null
    ElMessage.success('Đã lưu prompt video')
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  }
}

function onOpenVideoParamsDialog(sb) {
  videoParamsTarget.value = sb
  showVideoParamsDialog.value = true
}

/** Khi huỷ đóng hộp thoại, đồng bộ chế độ sáng tác và mô tả đoạn với máy chủ (tránh đổi nút chọn mà chưa lưu làm lệch cục bộ) */
function onVideoParamsDialogClosed() {
  const sb = videoParamsTarget.value
  if (!sb?.id) return
  const row = (storyboards.value || []).find((x) => Number(x.id) === Number(sb.id))
  if (!row) return
  sbCreationMode.value = { ...sbCreationMode.value, [sb.id]: row.creation_mode === 'universal' ? 'universal' : 'classic' }
  sbUniversalSegmentText.value = { ...sbUniversalSegmentText.value, [sb.id]: (row.universal_segment_text ?? '').toString() }
}

function countDialogueLinesInSb(sb) {
  const raw = ((sbDialogue.value[sb.id] ?? sb.dialogue) || '').toString().trim()
  if (!raw) return 0
  const matches = raw.normalize('NFC').match(/[\p{L}\p{M}0-9·]{1,16}[\uff1a:]/gu)
  return matches?.length || (raw ? 1 : 0)
}

function canSplitSbByAudio(sb) {
  if (!sb?.id) return false
  const dialogueCount = countDialogueLinesInSb(sb)
  const hasNarration = !!((sbNarration.value[sb.id] ?? sb.narration) || '').toString().trim()
  return dialogueCount + (hasNarration ? 1 : 0) >= 2
}

async function onSplitSbByAudio(sb) {
  if (!sb?.id) return
  try {
    await ElMessageBox.confirm(
      'Sẽ tách cảnh này thành nhiều phân cảnh theo “mỗi câu thoại một cảnh + lời dẫn một cảnh riêng”, cảnh gốc thành cảnh đầu. Video đã tạo sẽ không giữ lại. Tiếp tục không?',
      'Tách cảnh theo thoại',
      { type: 'warning', confirmButtonText: 'Tách cảnh', cancelButtonText: 'Huỷ' }
    )
  } catch {
    return
  }
  splitByAudioLoading.value = true
  try {
    if (showVideoParamsDialog.value && videoParamsTarget.value?.id === sb.id) {
      await onSaveSbVideoFields(sb)
    }
    const res = await storyboardsAPI.splitByAudio(sb.id)
    const n = res?.storyboard_ids?.length ?? 0
    const summary = res?.plans_summary || ''
    showVideoParamsDialog.value = false
    await loadDrama()
    ElMessage.success(summary ? `Đã tách thành ${n} mục: ${summary}` : `Đã tách thành ${n} phân cảnh`)
  } catch (e) {
    ElMessage.error(e.message || 'Tách cảnh thất bại')
  } finally {
    splitByAudioLoading.value = false
  }
}

async function onSaveVideoParams() {
  const sb = videoParamsTarget.value
  if (!sb?.id) return
  videoParamsSaving.value = true
  try {
    await onSaveSbVideoFields(sb)
    showVideoParamsDialog.value = false
  } catch (e) {
    ElMessage.error(e.message || 'Lưu thất bại')
  } finally {
    videoParamsSaving.value = false
  }
}

async function onBatchInferParams() {
  if (!currentEpisodeId.value) return
  inferringParams.value = true
  try {
    const res = await storyboardsAPI.batchInferParams(currentEpisodeId.value, false)
    await loadDrama()
    ElMessage.success(`Đã tự chọn xong thông số quay, đã cập nhật ${res?.updated ?? 0} phân cảnh`)
  } catch (e) {
    ElMessage.error(e.message || 'Không tự chọn được thông số quay')
  } finally {
    inferringParams.value = false
  }
}

/** Một chạm dùng AI tạo lại/tối ưu mô tả bố cục của cảnh này (tự tham khảo cảnh trước sau để liền mạch) */
async function onRegenerateLayoutDescription(sb) {
  if (sb && typeof sb === 'object' && sb.__v_isRef) sb = sb.value
  if (!sb?.id) return
  regeneratingLayoutSbIds.add(sb.id)
  try {
    const res = await storyboardsAPI.regenerateLayoutDescription(sb.id)
    const newText = res?.layout_description || res?.data?.layout_description
    if (newText) {
      // Cập nhật trạng thái sửa cục bộ bằng chính kết quả AI vừa trả (phản hồi đã có văn bản mới)
      sbLayoutDescription.value = { ...sbLayoutDescription.value, [sb.id]: newText }

      // Làm mới nhẹ danh sách phân cảnh (chỉ cập nhật storyboards gốc trong store, không gọi syncStoryboardStateFromEpisode,
      // tránh ghi đè các trường cục bộ như sbLayoutDescription vừa ghi)
      try { await refreshStoryboardsOnly() } catch (_) {}

      ElMessage.success('AI đã tối ưu lại và lưu mô tả bố cục (đã tham khảo cảnh trước sau để liền mạch)')
      // Lưu ý: không gọi loadDrama() nữa, vì nó dựng lại toàn bộ map sbXxx, có thể ghi đè kết quả này bằng dữ liệu cũ.
      // Khi backend rowToStoryboard bổ sung trường layout_description, đóng rồi mở lại hộp thoại sẽ thấy giá trị đã lưu.
    } else {
      ElMessage.warning('AI không trả về mô tả bố cục hợp lệ')
    }
  } catch (e) {
    ElMessage.error(e.message || 'Tạo lại mô tả bố cục thất bại')
  } finally {
    regeneratingLayoutSbIds.delete(sb.id)
  }
}

/** Dựng video một phân cảnh từ ảnh (ffmpeg trên máy). Trả chuỗi lỗi, rỗng nếu thành công. */
async function runSbImageMotion(sb) {
  generatingSbVideoIds.add(sb.id)
  const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Video từ ảnh')
  genStore.markRunning(meta)
  sbVideoErrors.value[sb.id] = ''
  if (sbSelectedVideoId.value[sb.id] != null) {
    const next = { ...sbSelectedVideoId.value }
    delete next[sb.id]
    sbSelectedVideoId.value = next
  }
  try {
    // Chờ xoá video chỉ định xong rồi mới dựng: dựng rất nhanh, tránh ghi đè ngược kết quả mới
    await storyboardsAPI.update(sb.id, { video_url: null }).catch(() => {})
    const res = await videosAPI.fromStoryboard({
      drama_id: dramaId.value,
      storyboard_id: sb.id,
      image_url: toAbsoluteImageUrl(getSbFirstFrameUrl(sb)),
      aspect_ratio: projectAspectRatio.value || '16:9',
      resolution: storeVideoResolution.value || defaultVideoResolution('local_image'),
      duration: getSbVideoDurationForApi(sb),
    })
    const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
    if (pollRes?.status === 'failed') sbVideoErrors.value[sb.id] = pollRes.error || 'Dựng video thất bại'
  } catch (e) {
    sbVideoErrors.value[sb.id] = e.message || 'Gửi thất bại'
  } finally {
    generatingSbVideoIds.delete(sb.id)
    genStore.markDone(meta)
    await loadSingleStoryboardMedia(sb.id)
  }
  return sbVideoErrors.value[sb.id]
}

async function onMakeSbVideoFromImage(sb) {
  if (!dramaId.value || !sb?.id || isSbVideoGenerating(sb.id)) return
  if (!getSbFirstFrameUrl(sb)) {
    ElMessage.warning('Phân cảnh chưa có ảnh, hãy tạo hoặc tải ảnh lên trước')
    return
  }
  const error = await runSbImageMotion(sb)
  if (error) ElMessage.error(error)
  else ElMessage.success('Đã dựng video từ ảnh')
}

/** Chỉ dựng cho phân cảnh có ảnh và chưa có video, nên không đè video AI đã tạo */
async function startBatchImageMotion() {
  if (!currentEpisodeId.value || batchVideoRunning.value || pipelineRunning.value) return
  batchVideoErrors.value = []
  batchVideoStopping.value = false
  batchVideoRunning.value = true
  try {
    await loadStoryboardMedia()
    const todo = (store.storyboards || []).filter((sb) => {
      const vidList = sbVideos.value[sb.id] || []
      if (vidList.some((v) => v.status === 'completed' && recordHasPlayableVideoUrl(v))) return false
      return !!getSbFirstFrameUrl(sb)
    })
    if (todo.length === 0) {
      ElMessage.info('Không có phân cảnh nào cần dựng video (phân cảnh thiếu ảnh, hoặc đã có video)')
      return
    }
    batchVideoProgress.value = { current: 0, total: todo.length, failed: 0 }
    let index = 0
    let done = 0
    const worker = async () => {
      while (index < todo.length && !batchVideoStopping.value) {
        const sb = todo[index++]
        const error = await runSbImageMotion(sb)
        if (error) {
          batchVideoErrors.value.push(`#${sb.storyboard_number ?? sb.id}: ${error}`)
          batchVideoProgress.value = { ...batchVideoProgress.value, failed: batchVideoProgress.value.failed + 1 }
        }
        done++
        batchVideoProgress.value = { ...batchVideoProgress.value, current: done }
      }
    }
    await Promise.all([worker(), worker()])
    if (batchVideoStopping.value) ElMessage.info('Đã dừng dựng hàng loạt')
    else if (batchVideoProgress.value.failed === 0) ElMessage.success(`Đã dựng xong video từ ảnh (tổng ${todo.length} mục)`)
    else ElMessage.warning(`Hoàn tất hàng loạt, ${batchVideoProgress.value.failed}/${todo.length} mục thất bại`)
  } finally {
    batchVideoRunning.value = false
  }
}

async function onGenerateSbVideo(sb) {
  if (!dramaId.value || !sb?.id) return
  if (await refreshLocalImageVideoDefault()) return onMakeSbVideoFromImage(sb)
  if (!sbCanSubmitVideo(sb)) return
  const universal = isSbUniversalMode(sb.id)
  let universalOmniApi = universal
  // Đã nối khung cuối thì chỉ gửi một khung đầu, mô hình không nhận nhiều ảnh cũng làm được
  if (universal && !sbTailFrameUrl(sb)) {
    const videoCfg = await getActiveVideoAiConfig()
    if (!canUseUniversalOmniVideoApi(videoCfg)) {
      try {
        await confirmUniversalNonSeedance2Video()
      } catch {
        return
      }
      universalOmniApi = false
    }
  }
  const omniInput = universalOmniApi ? buildSbOmniVideoInput(sb) : null
  const sceneOnlyRefs = universal && !universalOmniApi ? collectSbSceneOnlyReferenceAbsoluteUrls(sb) : []
  const hasClassicFrame = !!getSbFirstFrameUrl(sb)
  let hasAnyImage = false
  if (universalOmniApi) {
    hasAnyImage = !!(omniInput.images.first_frame_url || omniInput.images.reference_image_urls)
  } else if (universal) {
    hasAnyImage = hasClassicFrame || sceneOnlyRefs.length > 0
  } else {
    hasAnyImage = hasClassicFrame
  }
  if (!hasAnyImage) {
    if (!universal) {
      await ElMessageBox.alert(
        'Đang ở chế độ truyền thống, tạo video cần ảnh tham chiếu phân cảnh. Hãy tạo hoặc tải lên ảnh phân cảnh trước rồi thử lại.',
        'Chế độ truyền thống thiếu ảnh phân cảnh',
        { confirmButtonText: 'Đã hiểu', type: 'warning' }
      )
      return
    }
    try {
      await ElMessageBox.confirm(
        universalOmniApi
          ? 'Hiện không có ảnh tham chiếu khả dụng (bối cảnh/nhân vật/đạo cụ v.v.; không gồm ảnh chính phân cảnh kiểu cổ điển), sẽ gửi Omni-Video chỉ bằng văn bản (mô hình theo cấu hình AI), kết quả có thể không ổn định. Vẫn tiếp tục?'
          : 'Hiện không có ảnh chính phân cảnh và không có ảnh tham chiếu bối cảnh, video sẽ chỉ được tạo theo prompt văn bản, kết quả có thể không ổn định. Vẫn tiếp tục?',
        universalOmniApi ? 'Chế độ toàn năng không có ảnh tham chiếu' : 'Hạ cấp chế độ toàn năng, không có ảnh tham chiếu',
        { confirmButtonText: 'Tiếp tục tạo', cancelButtonText: 'Huỷ', type: 'warning' }
      )
    } catch {
      return
    }
  }
  generatingSbVideoIds.add(sb.id)
  const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Video phân cảnh')
  genStore.markRunning(meta)
  sbVideoErrors.value[sb.id] = ''
  // Xoá trạng thái chọn ở frontend + xoá video_url chỉ định thủ công ở backend, để khi ghép tự lấy video mới tạo nhất
  if (sbSelectedVideoId.value[sb.id] != null) {
    const next = { ...sbSelectedVideoId.value }
    delete next[sb.id]
    sbSelectedVideoId.value = next
  }
  storyboardsAPI.update(sb.id, { video_url: null }).catch(() => {})
  try {
    let absoluteUrl = ''
    let referenceUrls = undefined
    if (universal && !universalOmniApi) {
      const firstFrameUrl = await getMainImageUrlForVideo(sb)
      absoluteUrl = toAbsoluteImageUrl(firstFrameUrl)
      if (absoluteUrl) {
        referenceUrls = sceneOnlyRefs.length ? sceneOnlyRefs : [absoluteUrl]
      } else {
        referenceUrls = sceneOnlyRefs.length ? sceneOnlyRefs : undefined
        absoluteUrl = sceneOnlyRefs[0] || ''
      }
    } else if (!universal) {
      const firstFrameUrl = await getMainImageUrlForVideo(sb)
      absoluteUrl = toAbsoluteImageUrl(firstFrameUrl)
      referenceUrls = absoluteUrl ? [absoluteUrl] : undefined
    }
    const { first: vFirst, last: vLast } = sbVideoFirstLastUrls(sb, universalOmniApi, null)
    if (!universalOmniApi && vLast && referenceUrls && !referenceUrls.includes(vLast)) {
      referenceUrls = [...referenceUrls, vLast]
    }
    const preferClassicPrompt = universal && !universalOmniApi
    const res = await videosAPI.create({
      drama_id: dramaId.value,
      storyboard_id: sb.id,
      prompt: omniInput?.prompt ?? buildSbVideoPromptForApi(sb, { preferClassicPrompt }),
      ...(omniInput?.images || {
        image_url: vFirst || absoluteUrl || undefined,
        first_frame_url: vFirst || absoluteUrl || undefined,
        last_frame_url: vLast,
        reference_image_urls: referenceUrls,
      }),
      style: getSelectedStyle(),
      aspect_ratio: projectAspectRatio.value || '16:9',
      resolution: videoResolution.value || undefined,
      duration: getSbVideoDurationForApi(sb),
    })
    if (res?.task_id) {
      const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
      if (pollRes?.status === 'failed') {
        sbVideoErrors.value[sb.id] = pollRes.error || 'Tạo video thất bại'
      } else if (pollRes?.status === 'completed') {
        sbVideoErrors.value[sb.id] = ''
        ElMessage.success('Tạo video xong')
      }
    } else {
      await loadSingleStoryboardMedia(sb.id)
      ElMessage.success('Đã gửi yêu cầu tạo video, vui lòng xem lại sau')
    }
  } catch (e) {
    sbVideoErrors.value[sb.id] = e.message || 'Gửi thất bại'
    ElMessage.error(e.message || 'Gửi thất bại')
  } finally {
    generatingSbVideoIds.delete(sb.id)
    genStore.markDone(meta)
    await loadSingleStoryboardMedia(sb.id)
  }
}

/** Sau khi thất bại, tiếp tục truy vấn tác vụ phía nhà cung cấp (dùng lại provider_task_id, không gửi lại) */
async function onResumeSbVideoPoll(sb) {
  if (!sb?.id || isSbVideoGenerating(sb.id)) return
  const failed = getSbResumableFailedVideo(sb.id)
  if (!failed?.id) {
    ElMessage.warning('Bản ghi thất bại này không thể kiểm tra lại kết quả, vui lòng tạo lại')
    return
  }
  generatingSbVideoIds.add(sb.id)
  const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Kiểm tra lại kết quả')
  genStore.markRunning(meta)
  sbVideoErrors.value[sb.id] = ''
  try {
    const res = await videosAPI.resumePoll(failed.id)
    const taskId = res?.task_id
    if (!taskId) {
      throw new Error('Không trả về ID tác vụ')
    }
    const pollRes = await pollTask(taskId, () => loadSingleStoryboardMedia(sb.id), meta)
    if (pollRes?.status === 'failed') {
      sbVideoErrors.value[sb.id] = pollRes.error || 'Không kiểm tra lại được kết quả'
    } else if (pollRes?.status === 'completed') {
      sbVideoErrors.value[sb.id] = ''
      ElMessage.success('Đã lấy được kết quả video')
    }
  } catch (e) {
    sbVideoErrors.value[sb.id] = e.message || 'Không kiểm tra lại được kết quả'
    ElMessage.error(e.message || 'Không kiểm tra lại được kết quả')
  } finally {
    generatingSbVideoIds.delete(sb.id)
    genStore.markDone(meta)
    await loadSingleStoryboardMedia(sb.id)
  }
}

/** Nối khung cuối: trích khung hình cuối của video hiện tại, đặt làm khung đầu của phân cảnh tiếp theo */
async function onLinkTailFrameToNext(sb) {
  if (!dramaId.value || !sb?.id) return
  const nextSb = getNextStoryboard(sb.id)
  if (!nextSb) {
    ElMessage.warning('Đã là phân cảnh cuối, không có phân cảnh tiếp theo để nối')
    return
  }
  const video = getSbVideo(sb.id)
  if (!video) {
    ElMessage.warning('Phân cảnh hiện tại không có video')
    return
  }
  try {
    await ElMessageBox.confirm(
      `Xác nhận đặt khung cuối của video #${sb.storyboard_number ?? sb.id} làm khung đầu của #${nextSb.storyboard_number ?? nextSb.id}?\nKhung đầu cũ sẽ tự động chuyển vào lịch sử.${isSbUniversalMode(nextSb.id) ? ' Cảnh sau đang ở chế độ toàn năng: video sẽ mở đầu bằng khung này, còn ảnh bối cảnh, nhân vật và đạo cụ sẽ không được gửi kèm. Bấm “Bỏ nối” ở cảnh sau nếu muốn dùng lại các ảnh đó.' : ''}`,
      'Nối khung cuối',
      { confirmButtonText: 'Xác nhận thực hiện', cancelButtonText: 'Huỷ', type: 'warning' }
    )
  } catch {
    return
  }
  linkingTailFrameIds.add(sb.id)
  try {
    const data = await storyboardsAPI.linkTailFrame(sb.id, { drama_id: dramaId.value, video_id: video.id })
    if (data?.error) {
      throw new Error(data.error)
    }
    ElMessage.success(`Đã đặt khung cuối làm khung đầu của #${nextSb.storyboard_number ?? nextSb.id}`)
    // Làm mới khung đầu đang gắn và media của hai phân cảnh
    delete sbSelectedImgId.value[nextSb.id]
    await Promise.all([
      refreshStoryboardsOnly(),
      loadSingleStoryboardMedia(sb.id),
      loadSingleStoryboardMedia(nextSb.id)
    ])
  } catch (e) {
    ElMessage.error(e.message || 'Nối khung cuối thất bại')
  } finally {
    linkingTailFrameIds.delete(sb.id)
  }
}

/** Khung cuối cảnh trước: đặt trực tiếp ảnh khung cuối (ảnh gốc độ nét cao) của phân cảnh trước làm khung đầu của phân cảnh hiện tại, không cần ffmpeg trích khung video, hình ảnh rõ nét hơn */
async function onUsePrevTailAsFirst(sb) {
  if (!dramaId.value || !sb?.id) return
  const prevSb = getPrevStoryboard(sb.id)
  if (!prevSb) {
    ElMessage.warning('Đã là phân cảnh đầu tiên, không có phân cảnh trước để lấy khung cuối')
    return
  }
  const prevLastImg = getSbLastImage(prevSb.id)
  if (!prevLastImg) {
    ElMessage.warning(`Phân cảnh trước #${prevSb.storyboard_number ?? prevSb.id} chưa có ảnh khung cuối`)
    return
  }

  // Thực hiện ngay, không hiện hộp xác nhận nữa (người dùng đã thể hiện rõ ý định qua nút + tooltip)
  usingPrevTailAsFirstIds.add(sb.id)
  try {
    // Qua API upload, tạo một bản ghi image dưới “phân cảnh hiện tại” (dùng lại đường dẫn/URL file vật lý của khung cuối cảnh trước), frame_type kích hoạt backend tự động bind
    const uploaded = await imagesAPI.upload({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      image_url: prevLastImg.image_url || '',
      local_path: prevLastImg.local_path || undefined,
      prompt: `Khung cuối cảnh trước (dùng lại trực tiếp #${prevSb.storyboard_number ?? prevSb.id} ảnh gốc khung cuối độ nét cao)`,
      frame_type: 'storyboard_first'
    })
    if (uploaded?.id) {
      // Đặt lựa chọn cục bộ thủ công để hiển thị chuyển ngay; đồng thời gọi onSelect để patch server một lần (bổ trợ cho bind trong upload)
      onSelectSbFrameImage(sb, uploaded, 'first')
    }
    ElMessage.success(`Đã đặt #${prevSb.storyboard_number ?? prevSb.id} (khung cuối) làm khung đầu của phân cảnh này (ảnh gốc độ nét cao)`)

    // Làm mới metadata phân cảnh (lấy lại first_frame_image_id mới nhất từ server) + danh sách media
    await Promise.all([
      refreshStoryboardsOnly(),
      loadSingleStoryboardMedia(sb.id)
    ])
    // Xoá lựa chọn thủ công còn sót (để id bind chính thức của server có hiệu lực)
    delete sbSelectedImgId.value[sb.id]
  } catch (e) {
    ElMessage.error(e.message || 'Đặt khung cuối cảnh trước thất bại')
  } finally {
    usingPrevTailAsFirstIds.delete(sb.id)
  }
}

/** Làm mới nhẹ danh sách phân cảnh trong lúc tạo (chỉ cập nhật storyboards của tập chỉ định, không tải lại toàn bộ drama) */
async function refreshStoryboardsForEpisode(episodeId) {
  if (!episodeId) return
  try {
    const res = await dramaAPI.getStoryboards(episodeId)
    const list = Array.isArray(res) ? res : (res?.storyboards ?? null)
    if (!Array.isArray(list)) return
    if (Number(store.currentEpisode?.id) === Number(episodeId)) {
      store.currentEpisode.storyboards = list
    }
    const epInDrama = store.drama?.episodes?.find((e) => Number(e.id) === Number(episodeId))
    if (epInDrama) {
      epInDrama.storyboards = list
    }
  } catch (_) { /* Bỏ qua im lặng, không ảnh hưởng luồng chính */ }
}

/** @deprecated dùng refreshStoryboardsForEpisode */
async function refreshStoryboardsOnly() {
  return refreshStoryboardsForEpisode(currentEpisodeId.value)
}

/** Các bản phân cảnh bị thay ở những lần tạo trước của tập đang chọn */
const storyboardVersions = ref([])
const showStoryboardVersions = ref(false)
const restoringVersion = ref('')

async function loadStoryboardVersions() {
  const epId = currentEpisodeId.value
  const list = epId ? await dramaAPI.storyboardVersions(epId).catch(() => []) : []
  if (epId === currentEpisodeId.value) storyboardVersions.value = list || []
}
watch([currentEpisodeId, storyboardGenerating], () => {
  if (!storyboardGenerating.value) loadStoryboardVersions()
}, { immediate: true })

async function onRestoreStoryboardVersion(version) {
  restoringVersion.value = version.deleted_at
  try {
    const { restored } = await dramaAPI.restoreStoryboardVersion(currentEpisodeId.value, version.deleted_at)
    showStoryboardVersions.value = false
    await Promise.all([loadDrama(), loadStoryboardVersions()])
    ElMessage.success(`Đã khôi phục ${restored} phân cảnh`)
  } catch (e) {
    if (!e.response) ElMessage.error(e.message || 'Khôi phục thất bại')
  } finally {
    restoringVersion.value = ''
  }
}

/** Tạo lại sẽ thay toàn bộ phân cảnh đang có nên phải hỏi trước */
async function confirmReplaceStoryboards() {
  const boards = storyboards.value || []
  if (!boards.length) return true
  const images = boards.filter((sb) => hasSbImage(sb)).length
  const videos = boards.filter((sb) => (sbVideos.value[sb.id] || []).some((v) => v.status === 'completed')).length
  try {
    await ElMessageBox.confirm(
      `Tập này đang có ${boards.length} phân cảnh (${images} cảnh có ảnh, ${videos} cảnh có video). Tạo lại sẽ thay toàn bộ bằng phân cảnh mới, chưa có ảnh và video. Bản hiện tại được cất lại, lấy về bằng nút “Khôi phục bản trước”.`,
      'Tạo lại phân cảnh?',
      { type: 'warning', confirmButtonText: 'Tạo lại', cancelButtonText: 'Giữ bản hiện tại' }
    )
    return true
  } catch {
    return false
  }
}

async function onGenerateStoryboard() {
  const epId = currentEpisodeId.value
  if (!epId || !(await confirmReplaceStoryboards())) return
  trackFilmCreateAction('generate_storyboard_click')
  const meta = buildExtractTaskMeta(store, dramaId.value, epId, GEN_RESOURCE.GENERATE_STORYBOARD, 'AI tạo phân cảnh')
  genStore.markRunning(meta)
  // Trong lúc tạo, cứ 2 giây làm mới danh sách phân cảnh của tập đó để các phân cảnh đã phân tích hiện dần (chuyển tập vẫn cập nhật cache tập gốc)
  const refreshTimer = setInterval(() => refreshStoryboardsForEpisode(epId), 2000)
  try {
    const res = await dramaAPI.generateStoryboard(epId, {
      model: undefined,
      style: getSelectedStyle(),
      storyboard_count: getStoryboardCountForApi(),
      video_duration: getVideoDurationForApi(),
      aspect_ratio: projectAspectRatio.value || '16:9',
      include_narration: !!storyboardIncludeNarration.value,
      universal_omni_storyboard: !!storyboardUniversalOmni.value,
    })
    const taskId = res?.task_id ?? (typeof res === 'string' ? res : null)
    if (taskId) {
      const pollRes = await pollTask(taskId, () => loadDrama(), meta)
      // failed / timeout: pollTask đã hiện thông báo tương ứng, trả về luôn, không hiện “hoàn tất”
      if (pollRes?.status !== 'completed') return
      if (pollRes?.result?.truncated) {
        sbTruncatedWarning.value = true
        sbTruncatedDismissed.value = false
      }
    }
    await loadDrama()
    // Sau khi tạo xong, âm thầm bổ sung các tham số quay phim còn trống (chỉ điền trường trống, không ghi đè giá trị AI đã điền)
    storyboardsAPI.batchInferParams(epId, false).catch(() => {})
    const polishRes = await polishUniversalSegmentsAfterGeneration({})
    const polishedN = polishRes?.polished ?? 0
    ElMessage.success(
      storyboardUniversalOmni.value
        ? polishedN > 0
          ? `Đã tạo xong phân cảnh toàn năng, đã tự động trau chuốt ${polishedN} đoạn`
          : 'Đã tạo xong phân cảnh toàn năng'
        : 'Đã tạo xong phân cảnh'
    )
    trackFilmCreateAction('generate_storyboard_complete', {
      extra: { storyboard_count: (store.storyboards || []).length },
    })
  } catch (e) {
    // Lỗi HTTP do interceptor của request hiển thị chung, ở đây chỉ xử lý ngoại lệ interceptor chưa bao quát
    if (!e.response) ElMessage.error(e.message || 'Tạo thất bại')
  } finally {
    clearInterval(refreshTimer)
    genStore.markDone(meta)
  }
}

async function onAddSingleStoryboard(){
  if (!currentEpisodeId.value) {
    ElMessage.warning('Vui lòng chọn tập trước')
    return
  }
  try {
    // Lấy số thứ tự lớn nhất hiện tại (chỉ tính phân cảnh của tập này)
    const maxNum = (store.storyboards || [])
      .filter(sb => sb.episode_id === currentEpisodeId.value)
      .reduce((max, sb) => Math.max(max, sb.storyboard_number || 0), 0)
    await storyboardsAPI.create({
      episode_id: currentEpisodeId.value,
      storyboard_number: maxNum + 1,
      title: `Cảnh ${maxNum + 1}`,
      description: '',
    })
    ElMessage.success('Thêm thành công')
    await reloadAndExpandNewStoryboards()
  } catch (e) {
    ElMessage.error(e.message || 'Thêm thất bại')
  }
}

async function onDeleteSingleStoryboard(id){
  try {
    await ElMessageBox.confirm('Bạn chắc chắn muốn xoá phân cảnh này?', 'Prompt', {
      confirmButtonText: 'Xoá',
      cancelButtonText: 'Huỷ',
      type: 'warning'
    })
    await storyboardsAPI.delete(id)
    ElMessage.success('Xoá thành công')
    await loadDrama() // làm mới danh sách
  } catch (e) {
    if (e !== 'cancel') {
      ElMessage.error(e.message || 'Xoá thất bại')
    }
  }
}

async function onInsertStoryboardBefore(sb) {
  try {
    await storyboardsAPI.insertBefore(sb.id)
    ElMessage.success('Đã thêm phân cảnh trống trước vị trí này')
    await reloadAndExpandNewStoryboards()
  } catch (e) {
    ElMessage.error(e.message || 'Thêm thất bại')
  }
}

async function startBatchImageGeneration() {
  if (!currentEpisodeId.value || batchImageRunning.value || pipelineRunning.value) return
  batchImageErrors.value = []
  batchImageStopping.value = false
  batchImageRunning.value = true
  try {
    // Chỉ tải toàn bộ khi dữ liệu media chưa được tải, tránh gây nhiều request thừa khi bấm
    if (Object.keys(sbImages.value).length === 0) {
      await loadStoryboardMedia()
    }
    const boards = store.storyboards || []
    const todo = boards.filter((sb) => !hasSbImage(sb))
    if (todo.length === 0) {
      ElMessage.info('Phân cảnh nào cũng đã có ảnh')
      return
    }
    batchImageProgress.value = { current: 0, total: todo.length, failed: 0 }
    const concurrency = pipelineConcurrency.value || 3
    let doneCount = 0

    // Chạy song song, dùng cùng mô hình song song với pipeline
    let queueIdx = 0
    const worker = async () => {
      while (queueIdx < todo.length) {
        if (batchImageStopping.value) break
        const sb = todo[queueIdx++]
        const useFirstLast = storyboardUseFirstLastFrame.value && !isSbUniversalMode(sb.id)
        try {
          let prompt = sb.polished_prompt || sb.image_prompt || sb.description || ''
          let frameTypeForCreate = gridMode.value !== 'single' ? gridMode.value : undefined
          if (useFirstLast) {
            // Ở chế độ khung đầu-cuối, tạo ảnh phân cảnh hàng loạt cũng phải dùng prompt khung đầu chuyên nghiệp (gồm hợp đồng không gian layout_description, system prompt riêng v.v.)
            prompt = await ensureProfessionalFramePrompt(sb, 'first')
            frameTypeForCreate = 'storyboard_first'
          }
          const res = await imagesAPI.create({
            storyboard_id: sb.id,
            drama_id: dramaId.value,
            prompt,
            style: getSelectedStyle(),
            frame_type: frameTypeForCreate,
            aspect_ratio: projectAspectRatio.value || '16:9',
          })
          if (res?.task_id) {
            const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id))
            if (pollRes?.status === 'failed') {
              batchImageErrors.value.push(`#${sb.storyboard_number ?? sb.id}: ${pollRes.error || 'Tạo thất bại'}`)
              batchImageProgress.value = { ...batchImageProgress.value, failed: batchImageProgress.value.failed + 1 }
            }
          } else {
            await loadSingleStoryboardMedia(sb.id)
          }
          // Thành công thì xoá lựa chọn thủ công, để first_frame_image_id của server là chính thức (giống logic dọn khi tạo khung đầu đơn lẻ)
          if (useFirstLast) {
            delete sbSelectedImgId.value[sb.id]
          }
        } catch (e) {
          batchImageErrors.value.push(`#${sb.storyboard_number ?? sb.id}: ${e.message || 'Gửi thất bại'}`)
          batchImageProgress.value = { ...batchImageProgress.value, failed: batchImageProgress.value.failed + 1 }
        }
        doneCount++
        batchImageProgress.value = { ...batchImageProgress.value, current: doneCount }
      }
    }
    await Promise.allSettled(Array.from({ length: Math.min(concurrency, todo.length) }, () => worker()))
    if (!batchImageStopping.value) {
      // Cuối cùng khôi phục đồng bộ trạng thái chọn, bảo đảm bind của server có hiệu lực ngay sau khi tạo xong mọi khung đầu (nhất quán với tạo đơn lẻ)
      restoreSelectionsFromBackend()
      if (batchImageProgress.value.failed === 0) ElMessage.success(`Đã tạo xong ảnh phân cảnh hàng loạt (tổng ${todo.length} mục)`)
      else ElMessage.warning(`Hoàn tất hàng loạt, ${batchImageProgress.value.failed}/${todo.length} mục thất bại`)
    } else {
      ElMessage.info('Đã dừng tạo hàng loạt')
    }
  } finally {
    batchImageRunning.value = false
  }
}

async function startBatchVideoGeneration() {
  if (!currentEpisodeId.value || batchVideoRunning.value || pipelineRunning.value) return
  if (await refreshLocalImageVideoDefault()) return startBatchImageMotion()
  batchVideoErrors.value = []
  batchVideoStopping.value = false
  batchVideoRunning.value = true
  try {
    // Chỉ tải toàn bộ khi dữ liệu media chưa được tải, tránh gây nhiều request thừa khi bấm
    if (Object.keys(sbVideos.value).length === 0) {
      await loadStoryboardMedia()
    }
    const boards = store.storyboards || []
    // Chỉ xử lý phân cảnh: có ảnh tham chiếu (cổ điển = ảnh chính phân cảnh; toàn năng = bối cảnh/nhân vật/đạo cụ, không gồm ảnh chính cổ điển) và chưa có video hoàn tất
    const todo = boards.filter((sb) => {
      const vidList = sbVideos.value[sb.id] || []
      if (vidList.some((v) => v.status === 'completed' && recordHasPlayableVideoUrl(v))) return false
      if (!localImageVideoDefault.value && isSbUniversalMode(sb.id)) {
        if (!sbCanSubmitVideo(sb)) return false
        return getSbUniversalOmniRefSlots(sb).length > 0 || !!sbTailFrameUrl(sb)
      }
      return !!getSbFirstFrameUrl(sb)
    })
    if (todo.length === 0) {
      ElMessage.info('Không có phân cảnh nào cần tạo video (phân cảnh thiếu ảnh, hoặc video đã tạo hết)')
      return
    }
    batchVideoProgress.value = { current: 0, total: todo.length, failed: 0 }
    const contiguity = videoFrameContiguity.value
    // Chế độ khung liền mạch bắt buộc tuần tự (concurrency=1), chế độ thường chạy song song
    const videoConcurrency = contiguity ? 1 : (pipelineVideoConcurrency.value || 2)
    let videoDoneCount = 0
    let prevVideoItem = null  // Khung liền mạch: lưu bản ghi video đã hoàn tất trước đó

    let videoQueueIdx = 0
    const videoWorker = async () => {
      while (videoQueueIdx < todo.length) {
        if (batchVideoStopping.value) break
        const sb = todo[videoQueueIdx++]
        const universal = isSbUniversalMode(sb.id)
        const omniInput = universal ? buildSbOmniVideoInput(sb) : null
        if (!universal && !getSbFirstFrameUrl(sb)) {
          videoDoneCount++
          batchVideoProgress.value = { ...batchVideoProgress.value, current: videoDoneCount }
          continue
        }
        if (universal && !omniInput.images.first_frame_url && !omniInput.images.reference_image_urls) {
          videoDoneCount++
          batchVideoProgress.value = { ...batchVideoProgress.value, current: videoDoneCount }
          continue
        }
        try {
          generatingSbVideoIds.add(sb.id)
          // Khi tạo hàng loạt, xoá video chỉ định thủ công để khi ghép dùng bản ghi tạo mới nhất
          storyboardsAPI.update(sb.id, { video_url: null }).catch(() => {})
          if (sbSelectedVideoId.value[sb.id] != null) {
            const next = { ...sbSelectedVideoId.value }
            delete next[sb.id]
            sbSelectedVideoId.value = next
          }
          const firstFrameUrl = await getMainImageUrlForVideo(sb)
          const absoluteUrl = universal ? '' : toAbsoluteImageUrl(firstFrameUrl)
          // Khung liền mạch: trích khung cuối của video trước làm tham chiếu (cảnh toàn năng tự lấy khung đã nối trong omniInput)
          let contiguityFirstFrameUrl = absoluteUrl
          if (contiguity && prevVideoItem && !universal) {
            try {
              const { local_path } = await videosAPI.lastFrame(prevVideoItem.id)
              contiguityFirstFrameUrl = toAbsoluteImageUrl('/static/' + local_path)
            } catch (_) {}
          }
          const { first: vFirst, last: vLast } = sbVideoFirstLastUrls(sb, universal, contiguityFirstFrameUrl || undefined)
          let refUrls = absoluteUrl ? [absoluteUrl] : undefined
          if (!universal && vLast && refUrls && !refUrls.includes(vLast)) {
            refUrls = [...refUrls, vLast]
          }
          const res = await videosAPI.create({
            drama_id: dramaId.value,
            storyboard_id: sb.id,
            prompt: omniInput?.prompt ?? buildSbVideoPromptForApi(sb),
            ...(omniInput?.images || {
              image_url: vFirst,
              first_frame_url: vFirst,
              last_frame_url: vLast,
              reference_image_urls: refUrls,
            }),
            style: getSelectedStyle(),
            aspect_ratio: projectAspectRatio.value || '16:9',
            resolution: videoResolution.value || undefined,
            duration: getSbVideoDurationForApi(sb),
          })
          if (res?.task_id) {
            const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Video phân cảnh')
            const pollRes = await pollTask(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
            if (pollRes?.status === 'failed') {
              batchVideoErrors.value.push(`#${sb.storyboard_number ?? sb.id}: ${pollRes.error || 'Tạo thất bại'}`)
              batchVideoProgress.value = { ...batchVideoProgress.value, failed: batchVideoProgress.value.failed + 1 }
              prevVideoItem = null
            } else if (contiguity && pollRes?.status === 'completed') {
              // Khung liền mạch: lưu video này cho mục tiếp theo
              const vList = sbVideos.value[sb.id] || []
              prevVideoItem = vList.find((v) => v.status === 'completed') || null
            }
          } else {
            await loadSingleStoryboardMedia(sb.id)
            if (contiguity) {
              const vList = sbVideos.value[sb.id] || []
              prevVideoItem = vList.find((v) => v.status === 'completed') || null
            }
          }
        } catch (e) {
          batchVideoErrors.value.push(`#${sb.storyboard_number ?? sb.id}: ${e.message || 'Gửi thất bại'}`)
          batchVideoProgress.value = { ...batchVideoProgress.value, failed: batchVideoProgress.value.failed + 1 }
          if (contiguity) prevVideoItem = null
        } finally {
          generatingSbVideoIds.delete(sb.id)
        }
        videoDoneCount++
        batchVideoProgress.value = { ...batchVideoProgress.value, current: videoDoneCount }
      }
    }
    await Promise.allSettled(Array.from({ length: Math.min(videoConcurrency, todo.length) }, () => videoWorker()))
    if (!batchVideoStopping.value) {
      if (batchVideoProgress.value.failed === 0) ElMessage.success(`Đã tạo xong video phân cảnh hàng loạt (tổng ${todo.length} mục)`)
      else ElMessage.warning(`Hoàn tất hàng loạt, ${batchVideoProgress.value.failed}/${todo.length} mục thất bại`)
    } else {
      ElMessage.info('Đã dừng tạo hàng loạt')
    }
  } finally {
    batchVideoRunning.value = false
  }
}

/** Chờ tác vụ của luồng một chạm: tạm dừng rồi chạy tiếp, hoặc xuất phim dài, vẫn chờ đúng tác vụ đó */
async function waitPipelineTask(taskId, onDone, meta) {
  for (;;) {
    const result = await pollTaskWithPause(taskId, onDone, meta)
    if (result.paused) await waitForResume()
    else if (result.status !== 'timeout') return result
  }
}

/** Bước cuối của luồng một chạm: xuất phim bằng bản dựng trong studio */
async function exportForPipeline(episodeId) {
  const label = 'Xuất phim của tập'
  try {
    const result = await exportEpisode({
      episodeId,
      api: videoEditAPI,
      waitTask: (taskId) => waitPipelineTask(taskId, null, exportMeta(episodeId)),
      includeNarration: !!storyboardIncludeNarration.value,
      writeNarration: (id) => storyboardsAPI.writeNarration(id),
      onNote: addPipelineError,
    })
    if (result.status !== 'completed') addPipelineError(label, result.error || 'Chưa xuất được phim')
    await loadDrama()
    await pipelineRest()
  } catch (e) {
    if (e.pipelineAborted) throw e
    addPipelineError(label, e.message || String(e))
  }
}

function exportMeta(episodeId) {
  const dramaTitle = store.drama?.title || ''
  const episodeNumber = store.currentEpisode?.episode_number
  return {
    dramaId: dramaId.value,
    episodeId,
    dramaTitle,
    episodeNumber,
    resourceType: GEN_RESOURCE.EPISODE_EXPORT,
    resourceId: episodeId,
    label: `${dramaTitle ? `${dramaTitle} · tập` : 'Tập'} ${episodeNumber ?? ''} Xuất phim`,
  }
}

/** Khi không có task_id, lặp làm mới đến khi tài nguyên có ảnh hoặc hết thời gian (dùng cho tạo ảnh nhân vật/đạo cụ/bối cảnh) */
async function pollUntilResourceHasImage(checker, maxAttempts = 20, intervalMs = 3000) {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, intervalMs))
    await loadDrama()
    if (checker()) return
  }
}

function resolvePollMeta(meta = {}) {
  return {
    dramaId: meta.dramaId ?? dramaId.value,
    episodeId: meta.episodeId ?? currentEpisodeId.value,
    dramaTitle: meta.dramaTitle ?? store.drama?.title,
    episodeNumber: meta.episodeNumber ?? store.currentEpisode?.episode_number,
    resourceType: meta.resourceType || 'unknown',
    resourceId: meta.resourceId,
    label: meta.label,
    ...meta,
  }
}

function pollTask(taskId, onDone, meta = {}) {
  return genStore.pollTask(taskId, resolvePollMeta(meta), onDone, { ElMessage })
}

/** Tạo video một chạm: chờ khi tạm dừng, trả về { paused: true } nghĩa là bị tạm dừng ngắt */
function pollTaskWithPause(taskId, onDone, meta = {}) {
  const resolvedMeta = resolvePollMeta(meta)
  const trackInStore = resolvedMeta.resourceType !== 'unknown' && resolvedMeta.resourceId != null
  if (trackInStore && taskId) {
    genStore.markRunning({ ...resolvedMeta, taskId })
  }
  const maxAttempts = 450  // 450 × 2s = 15 phút
  const interval = 2000
  let attempts = 0
  return new Promise((resolve, reject) => {
    const finishStore = (status, error) => {
      if (!trackInStore || !taskId) return
      if (status === 'completed') genStore.markDone({ ...resolvedMeta, taskId })
      else genStore.markFailed({ ...resolvedMeta, taskId }, error || 'Tác vụ thất bại')
    }
    const tick = async () => {
      if (pipelineAbortRequested.value) {
        finishStore('failed', 'Đã huỷ toàn bộ quy trình')
        reject(Object.assign(new Error('Đã huỷ toàn bộ quy trình'), { pipelineAborted: true }))
        return
      }
      if (pipelinePaused.value) {
        resolve({ paused: true })
        return
      }
      attempts++
      try {
        const t = await taskAPI.get(taskId)
        if (pipelineAbortRequested.value) {
          finishStore('failed', 'Đã huỷ toàn bộ quy trình')
          reject(Object.assign(new Error('Đã huỷ toàn bộ quy trình'), { pipelineAborted: true }))
          return
        }
        if (t.status === 'completed') {
          if (onDone) await onDone()
          finishStore('completed')
          resolve({ status: 'completed', result: t.result })
          return
        }
        if (t.status === 'failed') {
          const errMsg = (t.error || t.message || 'Tác vụ thất bại').trim()
          finishStore('failed', errMsg)
          resolve({ status: 'failed', error: errMsg })
          return
        }
      } catch (pollErr) {
        console.warn('[pollTaskWithPause] poll attempt failed:', pollErr?.message)
      }
      if (attempts < maxAttempts) setTimeout(tick, interval)
      else {
        const timeoutMsg = 'Chờ kết quả quá lâu (hơn 15 phút)'
        finishStore('failed', timeoutMsg)
        resolve({ status: 'timeout', error: timeoutMsg })
      }
    }
    setTimeout(tick, interval)
  })
}

function waitForResume() {
  return new Promise((resolve) => {
    pipelineResolveResume = resolve
  })
}

function onPipelineResume() {
  pipelinePaused.value = false
  if (pipelineResolveResume) {
    pipelineResolveResume()
    pipelineResolveResume = null
  }
}

function addPipelineError(step, message) {
  const time = new Date().toLocaleTimeString('vi-VN')
  pipelineErrorLog.value = [...pipelineErrorLog.value, { time, step, message }]
}

async function checkPause() {
  if (pipelineAbortRequested.value) {
    throw Object.assign(new Error('Đã huỷ toàn bộ quy trình'), { pipelineAborted: true })
  }
  while (pipelinePaused.value) {
    if (pipelineAbortRequested.value) {
      throw Object.assign(new Error('Đã huỷ toàn bộ quy trình'), { pipelineAborted: true })
    }
    await waitForResume()
  }
}

/** Nghỉ sau mỗi ảnh hoặc nội dung tạo xong, tránh hàng đợi tác vụ quá dày */
function pipelineRest() {
  return new Promise((r) => setTimeout(r, 1000))
}

/** Bỏ đếm ngược, vào ngay giai đoạn tiếp theo */
function skipPipelineCountdown() {
  pipelineCountdown.value = 0
}

/** Đếm ngược giữa các giai đoạn, hỗ trợ đóng băng khi tạm dừng + bỏ qua ngay */
async function runPipelineCountdown(totalSeconds, msg) {
  pipelineCountdown.value = totalSeconds
  pipelineCountdownMsg.value = msg
  try {
    while (pipelineCountdown.value > 0) {
      await checkPause()                              // đứng ở đây khi tạm dừng
      await new Promise((r) => setTimeout(r, 1000))  // đợi 1 giây
      if (pipelineCountdown.value > 0) pipelineCountdown.value--
    }
  } finally {
    pipelineCountdown.value = 0
    pipelineCountdownMsg.value = ''
  }
}

/** Chạy bước có thể thất bại, thất bại thì thử lại tối đa maxRetries lần; fn trả về { paused: true } nghĩa là tạm dừng, không thử lại; trả về true là thành công; ném lỗi sẽ kích hoạt thử lại */
async function pipelineWithRetry(stepName, fn, maxRetries = 3) {
  let lastErr
  for (let r = 0; r < maxRetries; r++) {
    try {
      const result = await fn()
      if (result && result.paused === true) return result
      return true
    } catch (e) {
      lastErr = e
      if (r < maxRetries - 1) await pipelineRest()
    }
  }
  addPipelineError(stepName, 'Thử lại 3 lần đều thất bại: ' + (lastErr?.message || String(lastErr)))
  return false
}

async function startOneClickPipeline() {
  if (!currentEpisodeId.value || pipelineRunning.value) return
  trackFilmCreateAction('one_click_generate_start')
  pipelineErrorLog.value = []
  pipelineCurrentStep.value = ''
  pipelineStepIndex.value = 0
  pipelineActiveTasks.clear()
  pipelineStepTotal.value = 10
  pipelineRunning.value = true
  pipelinePaused.value = false
  pipelineAbortRequested.value = false
  try {
    await runOneClickPipeline(false)
  } catch (e) {
    if (!e?.pipelineAborted) throw e
  } finally {
    pipelineRunning.value = false
    pipelineActiveTasks.clear()
  }
}

async function startTextFrameworkPipeline() {
  if (!currentEpisodeId.value || pipelineRunning.value) return
  pipelineErrorLog.value = []
  pipelineCurrentStep.value = ''
  pipelineStepIndex.value = 0
  pipelineActiveTasks.clear()
  pipelineStepTotal.value = 4
  pipelineRunning.value = true
  pipelinePaused.value = false
  pipelineAbortRequested.value = false
  try {
    await runOneClickPipeline(true)
  } catch (e) {
    if (!e?.pipelineAborted) throw e
  } finally {
    pipelineRunning.value = false
    pipelineActiveTasks.clear()
  }
}

function setPipelineStep(idx, text) {
  pipelineStepIndex.value = idx
  pipelineCurrentStep.value = `[Bước ${idx}/${pipelineStepTotal.value}] ${text}`
}

async function runOneClickPipeline(textOnly = false) {
  await refreshLocalImageVideoDefault()
  const episodeId = currentEpisodeId.value
  const dramaIdVal = dramaId.value
  if (!episodeId || !dramaIdVal) return
  const style = getSelectedStyle()

  try {
    // ════════════════════════════════════════════════════════
    // Giai đoạn 1: Trích xuất nội dung & tạo phân cảnh (nhanh, chi phí thấp)
    // ════════════════════════════════════════════════════════

    // Bước 1: Trích xuất nhân vật
    await checkPause()
    let chars = store.currentEpisode?.characters ?? []
    if (chars.length === 0) {
      setPipelineStep(1, 'Đang trích xuất nhân vật...')
      try {
        const outline = (store.scriptContent || '').toString().trim() || (storyInput.value || '').toString().trim() || undefined
        const res = await generationAPI.generateCharacters(dramaIdVal, { episode_id: store.currentEpisode?.id ?? undefined, outline: outline || undefined })
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Trích nhân vật', result.error); return }
        } else {
          await loadDrama()
        }
        await pipelineRest()
      } catch (e) {
        addPipelineError('Trích nhân vật', e.message || String(e))
        return
      }
      chars = store.currentEpisode?.characters ?? []
    } else {
      setPipelineStep(1, `Đã có ${chars.length} nhân vật, bỏ qua trích xuất`)
    }

    // Bước 2: Trích xuất bối cảnh
    await checkPause()
    let sceneList = store.currentEpisode?.scenes ?? []
    if (sceneList.length === 0) {
      setPipelineStep(2, 'Đang trích xuất bối cảnh...')
      try {
        const res = await dramaAPI.extractBackgrounds(episodeId, { model: undefined, style, language: scriptLanguage.value })
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Trích bối cảnh', result.error); return }
        } else {
          await loadDrama()
        }
        await pipelineRest()
      } catch (e) {
        addPipelineError('Trích bối cảnh', e.message || String(e))
        return
      }
      sceneList = store.currentEpisode?.scenes ?? []
    } else {
      setPipelineStep(2, `Đã có ${sceneList.length} bối cảnh, bỏ qua trích xuất`)
    }

    // Bước 3: Trích xuất đạo cụ
    await checkPause()
    let propList = store.props ?? []
    if (propList.length === 0) {
      setPipelineStep(3, 'Đang trích xuất đạo cụ...')
      try {
        const res = await propAPI.extractFromScript(episodeId)
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Trích đạo cụ', result.error); return }
        } else {
          await loadDrama()
        }
        await pipelineRest()
      } catch (e) {
        addPipelineError('Trích đạo cụ', e.message || String(e))
        // Trích xuất đạo cụ thất bại không làm dừng quy trình
      }
      propList = store.props ?? []
    } else {
      setPipelineStep(3, `Đã có ${propList.length} đạo cụ, bỏ qua trích xuất`)
    }

    // Bước 4: Tạo kịch bản phân cảnh
    await checkPause()
    await loadStoryboardMedia()
    let boards = store.storyboards || []
    const hadBoardsBeforeStep4 = boards.length > 0
    if (boards.length === 0) {
      setPipelineStep(4, 'Đang tạo kịch bản phân cảnh...')
      // Giống tạo thủ công, cứ 2 giây làm mới danh sách phân cảnh để các phân cảnh đã phân tích hiện dần
      const sbRefreshTimer = setInterval(refreshStoryboardsOnly, 2000)
      try {
        const res = await dramaAPI.generateStoryboard(episodeId, {
          style,
          aspect_ratio: projectAspectRatio.value || '16:9',
          storyboard_count: getStoryboardCountForApi(),
          video_duration: getVideoDurationForApi(),
          include_narration: !!storyboardIncludeNarration.value,
          universal_omni_storyboard: !!storyboardUniversalOmni.value,
        })
        const taskId = res?.task_id ?? (typeof res === 'string' ? res : null)
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { clearInterval(sbRefreshTimer); await waitForResume(); return }
          if (result?.error) {
            // Tác vụ thất bại, nhưng backend có thể đã lưu một phần phân cảnh, bảo đảm hiển thị trạng thái mới nhất rồi mới dừng
            await loadDrama()
            addPipelineError('Tạo phân cảnh', result.error)
            clearInterval(sbRefreshTimer)
            return
          }
          if (result?.result?.truncated) {
            sbTruncatedWarning.value = true
            sbTruncatedDismissed.value = false
          }
        }
        await loadDrama()
        await pipelineRest()
      } catch (e) {
        addPipelineError('Tạo phân cảnh', e.message || String(e))
        clearInterval(sbRefreshTimer)
        return
      }
      clearInterval(sbRefreshTimer)
      await loadStoryboardMedia()
      boards = store.storyboards || []
    } else {
      setPipelineStep(4, `Đã có ${boards.length} phân cảnh, bỏ qua tạo`)
    }

    const generatedSbThisPipeline = !hadBoardsBeforeStep4
    if (generatedSbThisPipeline && storyboardUniversalOmni.value) {
      await checkPause()
      await polishUniversalSegmentsAfterGeneration({
        checkPause,
        onShotProgress: (cur, total, sb) =>
          setPipelineStep(
            4,
            `Trau chuốt phân cảnh toàn năng (${cur}/${total}) #${sb.storyboard_number ?? cur} ${(sb.title || '').slice(0, 16)}`
          ),
        onShotError: (sb, msg) =>
          addPipelineError('Trau chuốt phân cảnh toàn năng', `cảnh #${sb.storyboard_number ?? sb.id}: ${msg}`),
      })
      await loadDrama()
      await loadStoryboardMedia()
    }

    if (textOnly) {
      pipelineCurrentStep.value = 'Khung văn bản đã sẵn sàng (chưa tạo ảnh và video)'
      ElMessage.success('Đã tạo khung văn bản: nhân vật, bối cảnh, đạo cụ và kịch bản phân cảnh đã sẵn sàng')
      return
    }

    // ════════════════════════════════════════════════════════
    // ⏱ Đếm ngược 20 giây: hãy xem nội dung phân cảnh, xác nhận xong sẽ bắt đầu tạo ảnh nhân vật/bối cảnh/đạo cụ
    // ════════════════════════════════════════════════════════
    await runPipelineCountdown(20, 'Đã tạo xong kịch bản phân cảnh, hãy xem và xác nhận nội dung. Hết đếm ngược sẽ bắt đầu tạo ảnh nhân vật, bối cảnh, đạo cụ.')
    await checkPause()

    // ════════════════════════════════════════════════════════
    // Giai đoạn 2: Tạo ảnh nhân vật / bối cảnh / đạo cụ (tiêu hao trung bình)
    // ════════════════════════════════════════════════════════

    // Bước 5: Tạo ảnh nhân vật
    {
      const charsWithoutImage = chars.filter((c) => !hasAssetImage(c))
      const concurrency = pipelineConcurrency.value
      setPipelineStep(5, `Đang tạo ảnh nhân vật (${charsWithoutImage.length} mục, song song ${concurrency})...`)
      const { paused } = await runConcurrently(charsWithoutImage, concurrency, async (char) => {
        await checkPause()
        generatingCharIds.add(char.id)
        try {
          const stepName = 'Ảnh nhân vật ' + (char.name || char.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const res = await characterAPI.generateImage(char.id, undefined, style)
            const taskId = res?.image_generation?.task_id ?? res?.task_id
            if (taskId) {
              const result = await pollTaskWithPause(taskId, () => loadDrama())
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else {
              await loadDrama()
              await pollUntilResourceHasImage(() => {
                const list = store.currentEpisode?.characters ?? []
                const c = list.find((x) => Number(x.id) === Number(char.id))
                return !!(c && (c.image_url || c.local_path))
              })
            }
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingCharIds.delete(char.id)
        }
      }, { getLabel: (char) => 'Ảnh nhân vật ' + (char.name || char.id) })
      if (paused) { await waitForResume() }
    }

    // Bước 6: Tạo ảnh bối cảnh
    {
      const scenesWithoutImage = sceneList.filter((s) => !hasAssetImage(s))
      const concurrency = pipelineConcurrency.value
      setPipelineStep(6, `Đang tạo ảnh bối cảnh (${scenesWithoutImage.length} mục, song song ${concurrency})...`)
      await checkPause()
      const { paused } = await runConcurrently(scenesWithoutImage, concurrency, async (scene) => {
        await checkPause()
        generatingSceneIds.add(scene.id)
        try {
          const stepName = 'Ảnh bối cảnh ' + (scene.location || scene.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const useQuad = !!sceneUseQuadGrid.value
            const res = await sceneAPI.generateImage({ scene_id: scene.id, model: undefined, style, use_quad_grid: useQuad })
            const taskId = res?.image_generation?.task_id ?? res?.task_id
            if (taskId) {
              const result = await pollTaskWithPause(taskId, () => loadDrama())
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else {
              await loadDrama()
              await pollUntilResourceHasImage(() => {
                const list = store.currentEpisode?.scenes ?? []
                const s = list.find((x) => Number(x.id) === Number(scene.id))
                return !!(s && (s.image_url || s.local_path))
              })
            }
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingSceneIds.delete(scene.id)
        }
      }, { getLabel: (scene) => 'Ảnh bối cảnh ' + (scene.location || scene.id) })
      if (paused) { await waitForResume() }
    }

    // Bước 7: Tạo ảnh đạo cụ
    {
      const propsWithoutImage = propList.filter((p) => !hasAssetImage(p))
      const concurrency = pipelineConcurrency.value
      setPipelineStep(7, `Đang tạo ảnh đạo cụ (${propsWithoutImage.length} mục, song song ${concurrency})...`)
      await checkPause()
      const { paused } = await runConcurrently(propsWithoutImage, concurrency, async (prop) => {
        await checkPause()
        generatingPropIds.add(prop.id)
        try {
          const stepName = 'Ảnh đạo cụ ' + (prop.name || prop.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const res = await propAPI.generateImage(prop.id, undefined, style)
            const taskId = res?.image_generation?.task_id ?? res?.task_id
            if (taskId) {
              const result = await pollTaskWithPause(taskId, () => loadDrama())
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else {
              await loadDrama()
              await pollUntilResourceHasImage(() => {
                const list = store.props ?? []
                const p = list.find((x) => Number(x.id) === Number(prop.id))
                return !!(p && (p.image_url || p.local_path))
              })
            }
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingPropIds.delete(prop.id)
        }
      }, { getLabel: (prop) => 'Ảnh đạo cụ ' + (prop.name || prop.id) })
      if (paused) { await waitForResume() }
    }

    // ════════════════════════════════════════════════════════
    // ⏱ Đếm ngược 30 giây: hãy xem ảnh nhân vật/bối cảnh/đạo cụ, xác nhận xong sẽ bắt đầu tạo ảnh phân cảnh
    // ════════════════════════════════════════════════════════
    await runPipelineCountdown(30, 'Đã tạo xong ảnh nhân vật, bối cảnh, đạo cụ, hãy xem và xác nhận. Hết đếm ngược sẽ bắt đầu tạo ảnh phân cảnh (tiêu hao nhiều Token).')
    await checkPause()

    // ════════════════════════════════════════════════════════
    // Giai đoạn 3: Tạo ảnh phân cảnh (tiêu hao khá cao)
    // ════════════════════════════════════════════════════════

    // Bước 8: Tạo ảnh phân cảnh
    {
      await loadStoryboardMedia()
      boards = store.storyboards || []
      const boardsWithoutImg = boards.filter((sb) => !hasSbImage(sb))
      const concurrency = pipelineConcurrency.value
      setPipelineStep(8, `Đang tạo ảnh phân cảnh (${boardsWithoutImg.length} mục, song song ${concurrency})...`)
      const { paused } = await runConcurrently(boardsWithoutImg, concurrency, async (sb) => {
        await checkPause()
        generatingSbImageIds.add(sb.id)
        try {
          const stepName = 'Ảnh phân cảnh #' + (sb.storyboard_number ?? sb.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const useFirstLast = storyboardUseFirstLastFrame.value && !isSbUniversalMode(sb.id)
            let prompt = sb.polished_prompt || sb.image_prompt || sb.description || ''
            let frameTypeForCreate = undefined
            if (useFirstLast) {
              prompt = await ensureProfessionalFramePrompt(sb, 'first')
              frameTypeForCreate = 'storyboard_first'
            }
            const res = await imagesAPI.create({
              storyboard_id: sb.id,
              drama_id: dramaIdVal,
              prompt,
              model: undefined,
              style,
              frame_type: frameTypeForCreate,
              aspect_ratio: projectAspectRatio.value || '16:9',
            })
            if (res?.task_id) {
              const result = await pollTaskWithPause(res.task_id, () => loadSingleStoryboardMedia(sb.id))
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else await loadSingleStoryboardMedia(sb.id)
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingSbImageIds.delete(sb.id)
        }
      }, { getLabel: (sb) => 'Ảnh phân cảnh #' + (sb.storyboard_number ?? sb.id) })
      if (paused) { await waitForResume() }
    }

    // ════════════════════════════════════════════════════════
    // ⏱ Đếm ngược 20 giây: hãy xem ảnh phân cảnh, xác nhận xong sẽ bắt đầu tạo video phân cảnh
    // ════════════════════════════════════════════════════════
    await runPipelineCountdown(20, 'Đã tạo xong ảnh phân cảnh, hãy xem và xác nhận. Hết đếm ngược sẽ bắt đầu tạo video phân cảnh (tiêu hao Token nhiều nhất).')
    await checkPause()

    // ════════════════════════════════════════════════════════
    // Giai đoạn 4: Video phân cảnh & video tổng (tiêu hao cao nhất)
    // ════════════════════════════════════════════════════════

    // Bước 9: Tạo video phân cảnh
    {
      await loadStoryboardMedia()
      const boards2 = (store.storyboards || []).filter((sb) => {
        const vidList = sbVideos.value[sb.id] || []
        if (vidList.some((v) => v.status === 'completed' && recordHasPlayableVideoUrl(v))) return false
        if (!localImageVideoDefault.value && isSbUniversalMode(sb.id)) {
          if (!sbCanSubmitVideo(sb)) return false
          return getSbUniversalOmniRefSlots(sb).length > 0 || !!sbTailFrameUrl(sb)
        }
        return !!getSbFirstFrameUrl(sb)
      })
      const concurrency = pipelineVideoConcurrency.value
      setPipelineStep(9, `Đang tạo video phân cảnh (${boards2.length} mục, song song ${concurrency})...`)
      const { paused } = await runConcurrently(boards2, concurrency, async (sb) => {
        await checkPause()
        generatingSbVideoIds.add(sb.id)
        try {
          const stepName = 'Video phân cảnh #' + (sb.storyboard_number ?? sb.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const universal = !localImageVideoDefault.value && isSbUniversalMode(sb.id)
            const omniInput = universal ? buildSbOmniVideoInput(sb) : null
            const firstFrameUrl = await getMainImageUrlForVideo(sb)
            const absoluteUrl = universal ? '' : toAbsoluteImageUrl(firstFrameUrl)
            const { first: vFirst, last: vLast } = sbVideoFirstLastUrls(sb, universal, null)
            let refUrls = absoluteUrl ? [absoluteUrl] : undefined
            if (!universal && vLast && refUrls && !refUrls.includes(vLast)) {
              refUrls = [...refUrls, vLast]
            }
            const res = await videosAPI.create({
              drama_id: dramaIdVal,
              storyboard_id: sb.id,
              prompt: omniInput?.prompt ?? buildSbVideoPromptForApi(sb),
              ...(omniInput?.images || {
                image_url: vFirst,
                first_frame_url: vFirst,
                last_frame_url: vLast,
                reference_image_urls: refUrls,
              }),
              style,
              aspect_ratio: projectAspectRatio.value || '16:9',
              resolution: videoResolution.value || undefined,
              duration: getSbVideoDurationForApi(sb),
            })
            if (res?.task_id) {
              const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Video phân cảnh')
              const result = await pollTaskWithPause(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else await loadSingleStoryboardMedia(sb.id)
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingSbVideoIds.delete(sb.id)
        }
      }, { getLabel: (sb) => 'Video phân cảnh #' + (sb.storyboard_number ?? sb.id) })
      if (paused) { await waitForResume() }
    }

    // Bước 10: Xuất phim của tập
    await checkPause()
    setPipelineStep(10, 'Đang xuất phim của tập...')
    await exportForPipeline(episodeId)

    pipelineCurrentStep.value = 'Quy trình tạo video một chạm đã chạy xong'
    ElMessage.success('Quy trình tạo video một chạm đã chạy xong')
    trackFilmCreateAction('one_click_generate_complete', {
      extra: { error_count: pipelineErrorLog.value.length },
    })
  } catch (e) {
    addPipelineError('Quy trình', e.message || String(e))
    trackFilmCreateAction('one_click_generate_failed', {
      extra: { message: String(e?.message || 'failed').slice(0, 120) },
    })
  }
}

async function startRepairPipeline() {
  if (!currentEpisodeId.value || pipelineRunning.value) return
  pipelineErrorLog.value = []
  pipelineCurrentStep.value = ''
  pipelineActiveTasks.clear()
  pipelineRunning.value = true
  pipelinePaused.value = false
  try {
    await runRepairPipeline()
  } finally {
    pipelineRunning.value = false
    pipelineActiveTasks.clear()
  }
}

/** Bổ sung phần thiếu: bước nào chưa có thì tạo bước đó, đã có ảnh/nội dung thì bỏ qua */
async function runRepairPipeline() {
  await refreshLocalImageVideoDefault()
  const episodeId = currentEpisodeId.value
  const dramaIdVal = dramaId.value
  if (!episodeId || !dramaIdVal) return
  const style = getSelectedStyle()

  try {
    pipelineCurrentStep.value = 'Đang tải dữ liệu...'
    await loadDrama()

    // 1. Nhân vật: chưa có thì tạo nhân vật; rồi tạo ảnh cho từng nhân vật chưa có ảnh
    let chars = store.currentEpisode?.characters ?? []
    if (chars.length === 0) {
      await checkPause()
      pipelineCurrentStep.value = 'Đang tạo danh sách nhân vật...'
      try {
        const outline = (store.scriptContent || '').toString().trim() || (storyInput.value || '').toString().trim() || undefined
        const res = await generationAPI.generateCharacters(dramaIdVal, { episode_id: store.currentEpisode?.id ?? undefined, outline: outline || undefined })
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Tạo nhân vật', result.error); return }
        } else await loadDrama()
        await pipelineRest()
      } catch (e) {
        addPipelineError('Tạo nhân vật', e.message || String(e))
        return
      }
      chars = store.currentEpisode?.characters ?? []
    }
    const charsWithoutImage = chars.filter((c) => !hasAssetImage(c))
    {
      const concurrency = pipelineConcurrency.value
      pipelineCurrentStep.value = `Đang tạo ảnh nhân vật (song song ${concurrency})...`
      const { paused } = await runConcurrently(charsWithoutImage, concurrency, async (char) => {
        await checkPause()
        const stepName = 'Ảnh nhân vật ' + (char.name || char.id)
        const ok = await pipelineWithRetry(stepName, async () => {
          const res = await characterAPI.generateImage(char.id, undefined, style)
          const taskId = res?.image_generation?.task_id ?? res?.task_id
          if (taskId) {
            const result = await pollTaskWithPause(taskId, () => loadDrama())
            if (result?.paused) return { paused: true }
            if (result?.error) throw new Error(result.error)
          } else {
            await loadDrama()
            await pollUntilResourceHasImage(() => {
              const list = store.currentEpisode?.characters ?? []
              const c = list.find((x) => Number(x.id) === Number(char.id))
              return !!(c && (c.image_url || c.local_path))
            })
          }
        })
        if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
      }, { getLabel: (char) => 'Ảnh nhân vật ' + (char.name || char.id) })
      if (paused) { await waitForResume() }
    }

    // 2. Bối cảnh: chưa có thì trích xuất; rồi tạo ảnh cho từng bối cảnh chưa có ảnh
    let sceneList = store.currentEpisode?.scenes ?? []
    if (sceneList.length === 0) {
      await checkPause()
      pipelineCurrentStep.value = 'Đang trích xuất bối cảnh...'
      try {
        const res = await dramaAPI.extractBackgrounds(episodeId, { model: undefined, style, language: scriptLanguage.value })
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Trích bối cảnh', result.error); return }
        } else await loadDrama()
        await pipelineRest()
      } catch (e) {
        addPipelineError('Trích bối cảnh', e.message || String(e))
        return
      }
      sceneList = store.currentEpisode?.scenes ?? []
    }
    const scenesWithoutImage = sceneList.filter((s) => !hasAssetImage(s))
    {
      const concurrency = pipelineConcurrency.value
      pipelineCurrentStep.value = `Đang tạo ảnh bối cảnh (song song ${concurrency})...`
      const { paused } = await runConcurrently(scenesWithoutImage, concurrency, async (scene) => {
        await checkPause()
        const stepName = 'Ảnh bối cảnh ' + (scene.location || scene.id)
        const ok = await pipelineWithRetry(stepName, async () => {
          const useQuad = !!sceneUseQuadGrid.value
          const res = await sceneAPI.generateImage({ scene_id: scene.id, model: undefined, style, use_quad_grid: useQuad })
          const taskId = res?.image_generation?.task_id ?? res?.task_id
          if (taskId) {
            const result = await pollTaskWithPause(taskId, () => loadDrama())
            if (result?.paused) return { paused: true }
            if (result?.error) throw new Error(result.error)
          } else {
            await loadDrama()
            await pollUntilResourceHasImage(() => {
              const list = store.currentEpisode?.scenes ?? []
              const s = list.find((x) => Number(x.id) === Number(scene.id))
              return !!(s && (s.image_url || s.local_path))
            })
          }
        })
        if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
      }, { getLabel: (scene) => 'Ảnh bối cảnh ' + (scene.location || scene.id) })
      if (paused) { await waitForResume() }
    }

    // 2.5 Đạo cụ: chưa có thì trích xuất; rồi tạo ảnh cho từng đạo cụ chưa có ảnh
    let propList2 = store.props ?? []
    if (propList2.length === 0) {
      await checkPause()
      pipelineCurrentStep.value = 'Đang trích xuất đạo cụ...'
      try {
        const res = await propAPI.extractFromScript(episodeId)
        const taskId = res?.task_id
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Trích đạo cụ', result.error); /* không dừng */ }
        } else await loadDrama()
        await pipelineRest()
      } catch (e) {
        addPipelineError('Trích đạo cụ', e.message || String(e))
      }
      propList2 = store.props ?? []
    }
    const propsWithoutImage2 = propList2.filter((p) => !hasAssetImage(p))
    {
      const concurrency = pipelineConcurrency.value
      pipelineCurrentStep.value = `Đang tạo ảnh đạo cụ (song song ${concurrency})...`
      await checkPause()
      const { paused } = await runConcurrently(propsWithoutImage2, concurrency, async (prop) => {
        await checkPause()
        generatingPropIds.add(prop.id)
        try {
          const stepName = 'Ảnh đạo cụ ' + (prop.name || prop.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const res = await propAPI.generateImage(prop.id, undefined, style)
            const taskId = res?.image_generation?.task_id ?? res?.task_id
            if (taskId) {
              const result = await pollTaskWithPause(taskId, () => loadDrama())
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else {
              await loadDrama()
              await pollUntilResourceHasImage(() => {
                const list = store.props ?? []
                const p = list.find((x) => Number(x.id) === Number(prop.id))
                return !!(p && (p.image_url || p.local_path))
              })
            }
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingPropIds.delete(prop.id)
        }
      }, { getLabel: (prop) => 'Ảnh đạo cụ ' + (prop.name || prop.id) })
      if (paused) { await waitForResume() }
    }

    // 3. Phân cảnh: chưa có thì tạo; rồi kiểm tra từng ảnh phân cảnh, chưa có thì tạo; rồi kiểm tra từng video phân cảnh, chưa có thì tạo
    let boards = store.storyboards || []
    const hadBoardsBeforeRepairSb = boards.length > 0
    if (boards.length === 0) {
      await checkPause()
      pipelineCurrentStep.value = 'Đang tạo phân cảnh...'
      try {
        const res = await dramaAPI.generateStoryboard(episodeId, {
          aspect_ratio: projectAspectRatio.value || '16:9',
          storyboard_count: getStoryboardCountForApi(),
          video_duration: getVideoDurationForApi(),
          include_narration: !!storyboardIncludeNarration.value,
          universal_omni_storyboard: !!storyboardUniversalOmni.value,
        })
        const taskId = res?.task_id ?? (typeof res === 'string' ? res : null)
        if (taskId) {
          const result = await pollTaskWithPause(taskId, () => loadDrama())
          if (result?.paused) { await waitForResume(); return }
          if (result?.error) { addPipelineError('Tạo phân cảnh', result.error); return }
        }
        await loadDrama()
        await pipelineRest()
      } catch (e) {
        addPipelineError('Tạo phân cảnh', e.message || String(e))
        return
      }
      boards = store.storyboards || []
    }
    if (!hadBoardsBeforeRepairSb && storyboardUniversalOmni.value) {
      await checkPause()
      await polishUniversalSegmentsAfterGeneration({
        checkPause,
        onShotProgress: (cur, total, sb) => {
          pipelineCurrentStep.value = `Trau chuốt phân cảnh toàn năng (${cur}/${total}) #${sb.storyboard_number ?? cur} ${(sb.title || '').slice(0, 16)}`
        },
        onShotError: (sb, msg) =>
          addPipelineError('Trau chuốt phân cảnh toàn năng', `cảnh #${sb.storyboard_number ?? sb.id}: ${msg}`),
      })
      await loadDrama()
    }
    // Lấy danh sách ảnh/video phân cảnh trước, rồi tạo ảnh phân cảnh hàng loạt (song song)
    await loadStoryboardMedia()
    const boardsWithoutImg = boards.filter((sb) => !hasSbImage(sb))
    {
      const concurrency = pipelineConcurrency.value
      pipelineCurrentStep.value = `Đang tạo ảnh phân cảnh (song song ${concurrency})...`
      const { paused } = await runConcurrently(boardsWithoutImg, concurrency, async (sb) => {
        await checkPause()
        const stepName = 'Ảnh phân cảnh #' + (sb.storyboard_number ?? sb.id)
        const ok = await pipelineWithRetry(stepName, async () => {
          const useFirstLast = storyboardUseFirstLastFrame.value && !isSbUniversalMode(sb.id)
          let prompt = sb.polished_prompt || sb.image_prompt || sb.description || ''
          let frameTypeForCreate = undefined
          if (useFirstLast) {
            prompt = await ensureProfessionalFramePrompt(sb, 'first')
            frameTypeForCreate = 'storyboard_first'
          }
          const res = await imagesAPI.create({
            storyboard_id: sb.id,
            drama_id: dramaIdVal,
            prompt,
            model: undefined,
            style,
            frame_type: frameTypeForCreate,
            aspect_ratio: projectAspectRatio.value || '16:9',
          })
          if (res?.task_id) {
            const result = await pollTaskWithPause(res.task_id, () => loadSingleStoryboardMedia(sb.id))
            if (result?.paused) return { paused: true }
            if (result?.error) throw new Error(result.error)
          } else await loadSingleStoryboardMedia(sb.id)
        })
        if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
      }, { getLabel: (sb) => 'Ảnh phân cảnh #' + (sb.storyboard_number ?? sb.id) })
      if (paused) { await waitForResume() }
    }
    await loadStoryboardMedia()
    const boards2 = (store.storyboards || []).filter((sb) => {
      const vidList = sbVideos.value[sb.id] || []
      if (vidList.some((v) => v.status === 'completed' && recordHasPlayableVideoUrl(v))) return false
      if (!localImageVideoDefault.value && isSbUniversalMode(sb.id)) {
        if (!sbCanSubmitVideo(sb)) return false
        return getSbUniversalOmniRefSlots(sb).length > 0 || !!sbTailFrameUrl(sb)
      }
      return !!getSbFirstFrameUrl(sb)
    })
    {
      const concurrency = pipelineVideoConcurrency.value
      pipelineCurrentStep.value = `Đang tạo video phân cảnh (song song ${concurrency})...`
      const { paused } = await runConcurrently(boards2, concurrency, async (sb) => {
        await checkPause()
        generatingSbVideoIds.add(sb.id)
        try {
          const stepName = 'Video phân cảnh #' + (sb.storyboard_number ?? sb.id)
          const ok = await pipelineWithRetry(stepName, async () => {
            const universal = !localImageVideoDefault.value && isSbUniversalMode(sb.id)
            const omniInput = universal ? buildSbOmniVideoInput(sb) : null
            const firstFrameUrl = await getMainImageUrlForVideo(sb)
            const absoluteUrl = universal ? '' : toAbsoluteImageUrl(firstFrameUrl)
            const { first: vFirst, last: vLast } = sbVideoFirstLastUrls(sb, universal, null)
            let refUrls = absoluteUrl ? [absoluteUrl] : undefined
            if (!universal && vLast && refUrls && !refUrls.includes(vLast)) {
              refUrls = [...refUrls, vLast]
            }
            const res = await videosAPI.create({
              drama_id: dramaIdVal,
              storyboard_id: sb.id,
              prompt: omniInput?.prompt ?? buildSbVideoPromptForApi(sb),
              ...(omniInput?.images || {
                image_url: vFirst,
                first_frame_url: vFirst,
                last_frame_url: vLast,
                reference_image_urls: refUrls,
              }),
              aspect_ratio: projectAspectRatio.value || '16:9',
              resolution: videoResolution.value || undefined,
              duration: getSbVideoDurationForApi(sb),
            })
            if (res?.task_id) {
              const meta = buildSbGenMeta(sb, GEN_RESOURCE.SB_VIDEO, 'Video phân cảnh')
              const result = await pollTaskWithPause(res.task_id, () => loadSingleStoryboardMedia(sb.id), meta)
              if (result?.paused) return { paused: true }
              if (result?.error) throw new Error(result.error)
            } else await loadSingleStoryboardMedia(sb.id)
          })
          if (ok && typeof ok === 'object' && ok.paused) return { paused: true }
        } finally {
          generatingSbVideoIds.delete(sb.id)
        }
      }, { getLabel: (sb) => 'Video phân cảnh #' + (sb.storyboard_number ?? sb.id) })
      if (paused) { await waitForResume() }
    }

    // 4. Xuất phim của tập
    await checkPause()
    pipelineCurrentStep.value = 'Đang xuất phim của tập...'
    await exportForPipeline(episodeId)

    pipelineCurrentStep.value = 'Quy trình bổ sung và tạo đã chạy xong'
    ElMessage.success('Quy trình bổ sung phần thiếu đã chạy xong')
  } catch (e) {
    addPipelineError('Quy trình', e.message || String(e))
  }
}


const agentContext = useAgentContext()
watch(currentEpisode, (episode) => {
  agentContext.setEpisodeId(episode?.id ?? null)
}, { immediate: true })

function onAgentChanged(event) {
  if (Number(event.detail?.dramaId) !== Number(dramaId.value)) return
  loadDrama()
}
window.addEventListener('lmd-agent-changed', onAgentChanged)

onBeforeUnmount(() => {
  window.removeEventListener('lmd-agent-changed', onAgentChanged)
  agentContext.clear()
})

function applyRouteToStore() {
  const id = route.params.id
  if (id && id !== 'new') {
    store.setDrama({ id: Number(id) })
    if (route.query.episode) {
      selectedEpisodeId.value = Number(route.query.episode)
    }
    loadDrama()
  } else {
    store.reset()
    storyInput.value = ''
    scriptTitle.value = ''
    selectedEpisodeId.value = null
    savedCurrentEpisodeNumber.value = 1
    storyStyle.value = ''
    storyType.value = ''
    scriptLanguage.value = 'zh'
    scriptStoryboardStyle.value = ''
    generationStyle.value = ''
    customStylePrompt.value = ''
  }
}

onMounted(async () => {
  refreshLocalImageVideoDefault()
  loadPipelineConcurrency()
  applyRouteToStore()
})

watch(() => route.params.id, () => {
  applyRouteToStore()
})

// Khi chuyển tập kịch bản, đồng bộ tham số query trên URL (?episode=<episode_id>), để làm mới/chia sẻ trang vẫn giữ tập đang chọn
// Đồng thời theo dõi thay đổi query, hỗ trợ tự chuyển tập khi bấm tiến/lùi của trình duyệt
watch(
  () => selectedEpisodeId.value,
  (newId) => {
    if (!dramaId.value) return
    const currentInQuery = route.query.episode != null ? Number(route.query.episode) : null
    const desired = newId != null ? Number(newId) : null
    if (currentInQuery !== desired) {
      const newQuery = { ...route.query }
      if (desired != null) {
        newQuery.episode = String(desired)
      } else {
        delete newQuery.episode
      }
      router.replace({ query: newQuery }).catch(() => {})
    }
  },
  { flush: 'post' }
)

watch(
  () => route.query.episode,
  (newEp) => {
    if (!dramaId.value) return
    const newVal = newEp != null ? Number(newEp) : null
    const currentSel = selectedEpisodeId.value != null ? Number(selectedEpisodeId.value) : null
    if (currentSel !== newVal) {
      onEpisodeSelect(newVal)
    }
  }
)
</script>

<style scoped>
.script-workbench-unified {
  margin-bottom: 0;
}
.script-workbench-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}
.script-workbench-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
}
.script-workbench-tabs :deep(.el-tabs__item) {
  font-size: 15px;
  font-weight: 600;
}
.script-pane-inner {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.script-sub-block {
  padding-top: 4px;
}
.script-sub-divider {
  margin: 20px 0;
  border-top: 1px solid var(--border-color);
}
.script-mode-hint {
  margin-top: 0;
  margin-bottom: 12px;
}
.script-preview-wrap {
  margin-top: 20px;
}
.preview-block-title {
  margin: 16px 0 8px;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-muted);
}
.preview-block-title:first-of-type {
  margin-top: 0;
}
.preview-actions {
  margin-top: 16px;
}
.script-select-empty {
  margin-top: 16px;
  color: var(--text-subtle);
  font-size: 14px;
}
.select-script-list {
  min-height: 120px;
  max-height: 420px;
  overflow-y: auto;
}
.select-script-item {
  padding: 12px 14px;
  border-radius: 3px;
  border: 1px solid var(--border-color);
  margin-bottom: 8px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.select-script-item:hover {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border-color: color-mix(in srgb, var(--info) 35%, transparent);
}
.select-script-item.disabled,
.select-script-item.disabled:hover {
  cursor: not-allowed;
  opacity: 0.55;
  border-color: var(--border-color);
  background: transparent;
}
.select-script-title {
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 6px;
}
.select-script-desc {
  font-size: 13px;
  color: var(--text-muted);
  line-height: 1.45;
}
.select-script-empty {
  text-align: center;
  color: var(--text-subtle);
  padding: 24px;
}
.preview-ep-tabs {
  margin-top: 4px;
}

.film-create {
  min-height: 100vh;
  background: var(--bg-card);
  background-image:
    none;
  color: var(--text-primary);
}
.header {
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-color);
  padding: 10px 28px;
  position: sticky;
  top: 0;
  z-index: 200;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.15), 0 4px 20px rgba(0, 0, 0, 0.2);
  margin-left: 180px;
  transition: margin-left 0.25s cubic-bezier(.4,0,.2,1);
}
.sidebar-collapsed .header {
  margin-left: 48px;
}
.header-inner {
  display: flex;
  align-items: center;
  gap: 16px;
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
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-bright);
  letter-spacing: -0.01em;
}
.logo-sub {
  font-size: 0.65rem;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: var(--text-subtle);
  -webkit-text-fill-color: var(--text-subtle);
  text-transform: uppercase;
}
.breadcrumb-sep {
  color: var(--text-muted);
  font-size: 0.9rem;
  font-weight: 300;
  flex-shrink: 0;
  user-select: none;
}
.page-title {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--text-muted);
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border: 1px solid var(--border-color);
  border-radius: 3px;
  padding: 4px 12px;
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-episode-select {
  flex-shrink: 0;
}
.btn-back-drama {
  flex-shrink: 0;
}
.header-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.btn-theme {
  transition: all 0.2s ease;
}
/* ===== Thanh bên cố định bên trái ===== */
.quick-nav {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 210;
  display: flex;
  flex-direction: column;
  padding: 14px 0 10px;
  background: var(--bg-inner);
  border-right: 1px solid var(--border-color);
  box-shadow: 1px 0 0 rgba(255,255,255,0.02), 4px 0 24px rgba(0, 0, 0, 0.4);
  width: 180px;
  overflow-y: auto;
  overflow-x: hidden;
  transition: width 0.25s cubic-bezier(.4,0,.2,1), padding 0.25s cubic-bezier(.4,0,.2,1);
}
.quick-nav::-webkit-scrollbar { width: 4px; }
.quick-nav::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--text-primary) 10%, transparent); border-radius: 3px; }
.quick-nav::-webkit-scrollbar-track { background: transparent; }
.quick-nav.collapsed {
  width: 48px;
  padding: 12px 0;
}
.quick-nav.collapsed .nav-steps,
.quick-nav.collapsed .nav-group {
  display: none;
}
@media (max-width: 768px) {
  .quick-nav { width: 48px; padding: 12px 0; }
  .quick-nav .nav-steps, .quick-nav .nav-group { display: none; }
  .quick-nav .nav-sidebar-title { display: none; }
  .quick-nav .nav-sidebar-header { justify-content: center; padding: 0 4px 8px; }
  .header, .main { margin-left: 48px !important; }
  .main { padding: 16px 12px 48px; }
  .asset-list-two { grid-template-columns: 1fr; }
}
/* Bảng tác vụ hiện tại */
.atp-panel {
  margin-top: 6px;
  border-top: 1px solid var(--border-color);
  padding: 6px 0 4px;
}
.atp-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px 4px;
}
.atp-title {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--info);
  letter-spacing: 0.03em;
  flex: 1;
}
.atp-count-badge {
  font-size: 0.68rem;
  background: color-mix(in srgb, var(--info) 25%, transparent);
  color: var(--info);
  border-radius: 3px;
  padding: 1px 5px;
  min-width: 16px;
  text-align: center;
}
.atp-spin-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
  animation: atp-pulse 1.2s ease-in-out infinite;
}
@keyframes atp-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.75); }
}
.atp-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.atp-list :deep(.el-tooltip__trigger) {
  display: block;
  width: 100%;
  min-width: 0;
}
.atp-item {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 3px;
  transition: background 0.15s;
  min-width: 0;
  cursor: default;
}
.atp-item:hover { background: color-mix(in srgb, var(--text-primary) 8%, transparent); }
.atp-item-dot {
  display: inline-block;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
  animation: atp-pulse 1.6s ease-in-out infinite;
}
.atp-item-label {
  font-size: 0.72rem;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}
.atp-item-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--text-subtle);
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s, background 0.15s, color 0.15s;
}
.atp-item:hover .atp-item-close,
.atp-item-close:focus-visible {
  opacity: 1;
}
.atp-item-close:hover {
  background: color-mix(in srgb, var(--danger) 15%, transparent);
  color: var(--danger);
}
.atp-more {
  font-size: 0.68rem;
  color: var(--text-subtle);
  padding: 2px 10px 2px 19px;
}
/* Huy hiệu tác vụ khi thu gọn */
.atp-collapsed-badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 4px 0;
  cursor: default;
}
.atp-collapsed-count {
  font-size: 0.65rem;
  color: var(--info);
  font-weight: 700;
  line-height: 1;
}
.nav-sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px 8px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 8px;
  flex-shrink: 0;
}
.quick-nav.collapsed .nav-sidebar-header {
  justify-content: center;
  padding: 0 4px 8px;
}
.nav-sidebar-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
}
.nav-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  cursor: pointer;
  color: var(--text-subtle);
  transition: color 0.15s, background 0.15s;
  border-radius: 3px;
  flex-shrink: 0;
  font-size: 16px;
}
.nav-toggle:hover { color: var(--text-muted); background: color-mix(in srgb, var(--text-primary) 8%, transparent); }

/* ─── Steps ─── */
.nav-steps {
  display: flex;
  flex-direction: column;
  padding: 0 10px 0 10px;
}
.nav-step {
  display: flex;
  align-items: stretch;
  gap: 8px;
  cursor: pointer;
  border-radius: 3px;
  padding: 3px 6px 3px 0;
  transition: background 0.2s ease;
  user-select: none;
}
.nav-step:hover { background: color-mix(in srgb, var(--text-primary) 8%, transparent); }

/* connector column */
.step-connector-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 20px;
  flex-shrink: 0;
}
.step-line {
  width: 2px;
  flex: 1;
  min-height: 6px;
  background: color-mix(in srgb, var(--text-primary) 10%, transparent);
  border-radius: 1px;
  transition: background 0.3s;
}
.step-line.filled { background: color-mix(in srgb, var(--ok) 50%, transparent); }

/* dot */
.step-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  transition: all 0.25s;
  border: 2px solid transparent;
}
.dot-pending {
  background: var(--bg-hover);
  border-color: var(--border-muted);
  color: var(--text-subtle);
}
.dot-partial {
  background: color-mix(in srgb, var(--warn) 12%, transparent);
  border-color: color-mix(in srgb, var(--warn) 45%, transparent);
  color: var(--warn);
}
.dot-generating {
  background: color-mix(in srgb, var(--info) 15%, transparent);
  border-color: color-mix(in srgb, var(--info) 50%, transparent);
  color: var(--info);
  box-shadow: none;
}
.dot-done {
  background: color-mix(in srgb, var(--ok) 12%, transparent);
  border-color: color-mix(in srgb, var(--ok) 50%, transparent);
  color: var(--ok);
  box-shadow: none;
}
.dot-icon { font-size: 13px; }
.dot-num { font-size: 11px; line-height: 1; }

/* step body */
.step-body {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  padding: 3px 0;
  min-width: 0;
}
.step-label {
  flex: 1;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-subtle);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s ease;
}
.nav-step:hover .step-label { color: var(--text-primary); }
.status-done .step-label { color: var(--ok); }
.status-generating .step-label { color: var(--info); }
.status-partial .step-label { color: var(--warn); }

.step-count {
  font-size: 10px;
  color: var(--text-subtle);
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border-radius: 3px;
  padding: 1px 5px;
  flex-shrink: 0;
  font-weight: 500;
}

.step-badge {
  display: flex;
  align-items: center;
  font-size: 11px;
  flex-shrink: 0;
}
.partial-badge { color: var(--warn); }
.gen-badge { color: var(--info); }

/* spin animation */
@keyframes navSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.spin { animation: navSpin 1s linear infinite; display: inline-flex; }

/* sub-toggle & sub-list */
.nav-group { margin-top: 4px; }
.nav-sub-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  font-size: 12px;
  color: var(--text-subtle);
  cursor: pointer;
  transition: color 0.15s;
  border-top: 1px solid var(--border-color);
}
.nav-sub-toggle:hover { color: var(--text-primary); }
.nav-sub-list {
  background: rgba(0,0,0,0.15);
  padding: 4px 0;
  border-radius: 0 0 3px 3px;
}
.nav-sub-item {
  padding: 4px 10px 4px 26px;
  font-size: 11.5px;
  color: var(--text-subtle);
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.15s, background 0.15s;
  border-radius: 3px;
  margin: 0 4px;
}
.nav-sub-item:hover { color: var(--text-primary); background: color-mix(in srgb, var(--text-primary) 8%, transparent); }

.main {
  margin-left: 180px;
  margin-right: 0;
  padding: 24px 32px 48px;
  transition: margin-left 0.25s cubic-bezier(.4,0,.2,1);
}
.sidebar-collapsed .main {
  margin-left: 48px;
}
.section {
  margin-bottom: 24px;
}
.card {
  background: var(--bg-card);
  border-radius: 3px;
  padding: 22px;
  border: 1px solid var(--border-color);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.15);
  transition: border-color 0.3s ease, box-shadow 0.3s ease, transform 0.3s ease;
}
.card:hover {
  border-color: var(--border-color);
  box-shadow: 0 6px 28px rgba(0, 0, 0, 0.25);
}
.section-title {
  font-size: 1.05rem;
  margin: 0 0 4px;
  color: var(--text-bright);
  font-weight: 600;
  letter-spacing: -0.01em;
}
.section-title .step-desc {
  margin-left: 10px;
  color: var(--text-muted);
  font-size: 0.85rem;
  font-weight: 400;
  letter-spacing: 0;
}
.pipeline-section {
  padding: 12px 16px !important;
}
.one-click-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.one-click-label {
  font-size: 14px;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  font-weight: 600;
}
.pipeline-status {
  margin-top: 12px;
  padding: 12px;
  background: var(--el-fill-color-light);
  border-radius: 3px;
  font-size: 13px;
}
.pipeline-current-step {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  color: var(--el-text-color-primary);
  font-weight: 500;
  font-size: 13px;
}
.pipeline-step-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  padding: 1px 7px;
  border-radius: 3px;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}
.pipeline-active-tasks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.pipeline-task-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px 2px 6px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--info) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 30%, transparent);
  color: var(--el-color-primary);
  font-size: 12px;
  white-space: nowrap;
}
.pipeline-task-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--el-color-primary);
  flex-shrink: 0;
  animation: pipeline-dot-pulse 1.2s ease-in-out infinite;
}
@keyframes pipeline-dot-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.75); }
}
.pipeline-error-log {
  margin-top: 0;
  padding: 12px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  border-radius: 3px;
  font-size: 13px;
  color: var(--danger);
  max-height: 200px;
  overflow-y: auto;
}
.pipeline-status .pipeline-error-log {
  margin-top: 8px;
}
.pipeline-error-title {
  font-weight: 600;
  margin-bottom: 8px;
}
.pipeline-error-line {
  margin-bottom: 4px;
  word-break: break-all;
}
/* Đếm ngược giữa các giai đoạn */
.pipeline-countdown {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin: 10px 0 8px;
  padding: 12px 14px;
  background: color-mix(in srgb, var(--ok) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--ok) 35%, transparent);
  border-radius: 3px;
}
.pipeline-countdown-ring {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 54px;
  height: 54px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ok) 15%, transparent);
  border: 2px solid color-mix(in srgb, var(--ok) 60%, transparent);
  flex-shrink: 0;
}
.pipeline-countdown-num {
  font-size: 22px;
  font-weight: 700;
  color: var(--el-color-success);
  line-height: 1;
}
.pipeline-countdown-unit {
  font-size: 11px;
  color: var(--el-color-success);
  opacity: 0.8;
}
.pipeline-countdown-body {
  flex: 1;
  min-width: 0;
}
.pipeline-countdown-msg {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--el-text-color-primary);
  line-height: 1.5;
}
.pipeline-countdown-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.pipeline-countdown-paused {
  font-size: 12px;
  color: var(--el-color-warning);
}
/* Tạo ảnh/video phân cảnh hàng loạt */
.sb-batch-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.sb-batch-right {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.batch-status {
  margin-top: 12px;
  padding: 12px 16px;
  background: var(--el-fill-color-light);
  border-radius: 3px;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.batch-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-text-color-primary);
  font-weight: 500;
}
.batch-failed {
  color: var(--el-color-danger);
  font-size: 12px;
}
.batch-stopping {
  color: var(--el-color-warning);
  font-size: 12px;
}
.batch-error-log {
  padding: 10px 12px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  border-radius: 3px;
  font-size: 13px;
  color: var(--danger);
  max-height: 160px;
  overflow-y: auto;
}
.batch-error-title {
  font-weight: 600;
  margin-bottom: 6px;
  color: var(--danger);
}
.batch-error-line {
  margin-bottom: 3px;
  word-break: break-all;
}
/* Nhân vật/bối cảnh/đạo cụ → phân cảnh bị ảnh hưởng */
.asset-storyboard-link {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
  padding: 6px 8px;
  background: color-mix(in srgb, var(--info) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 30%, transparent);
  border-radius: 3px;
  min-height: 28px;
}
.asl-label {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}
.asl-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 3px;
  font-size: 11px;
  font-weight: 500;
  background: color-mix(in srgb, var(--info) 15%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 35%, transparent);
  color: var(--info);
  cursor: pointer;
  transition: background 0.15s, box-shadow 0.15s;
  white-space: nowrap;
}
.asl-chip:hover {
  background: color-mix(in srgb, var(--info) 28%, transparent);
  box-shadow: none;
  color: var(--info);
}
.asl-regen-btn {
  margin-left: auto !important;
  flex-shrink: 0;
  height: 22px !important;
  padding: 0 10px !important;
  font-size: 11px !important;
  font-weight: 500 !important;
  background: color-mix(in srgb, var(--warn) 15%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--warn) 50%, transparent) !important;
  color: var(--warn) !important;
  border-radius: 3px !important;
  transition: background 0.15s, box-shadow 0.15s !important;
}
.asl-regen-btn:not(.is-loading):hover {
  background: color-mix(in srgb, var(--warn) 28%, transparent) !important;
  box-shadow: none !important;
  color: var(--warn) !important;
}
.asl-progress {
  font-size: 11px;
  color: var(--warn);
  margin-left: 4px;
  flex-shrink: 0;
}
/* Vùng tải ảnh tham chiếu (đầu hộp thoại thêm nhân vật/đạo cụ/bối cảnh) */
.ref-image-zone {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ref-image-box {
  width: 120px;
  height: 120px;
  border: 2px dashed var(--border-muted);
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: hidden;
  background: var(--bg-card);
  flex-shrink: 0;
  transition: border-color 0.2s;
}
.ref-image-box:hover {
  border-color: color-mix(in srgb, var(--accent) 70%, transparent);
}
.ref-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.ref-upload-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
  padding: 8px;
}
.ref-upload-icon {
  font-size: 28px;
  line-height: 1;
}
.ref-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Bảng quản lý tài nguyên lớn + tiêu đề thu gọn được */
.resource-panel {
  padding: 0;
  overflow: hidden;
}
.collapse-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
}
.collapse-header:hover {
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
}
.resource-panel .collapse-header {
  border-bottom: 1px solid var(--border-color);
}
.resource-panel .collapse-header .section-title {
  margin: 0;
}
.collapse-icon {
  font-size: 1.1rem;
  color: var(--text-muted);
  flex-shrink: 0;
  margin-left: 8px;
}
.resource-panel-body {
  padding: 16px 20px 20px;
}
.resource-block {
  margin-bottom: 20px;
  padding: 0;
  overflow: hidden;
}
.resource-block:last-child {
  margin-bottom: 0;
}
.resource-block-header {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border-color);
}
.resource-block-header .collapse-icon {
  font-size: 1rem;
}
.resource-block-title {
  font-size: 1rem;
  font-weight: 600;
  margin: 0;
  color: var(--text-primary);
}
.resource-block-body {
  padding: 12px 14px 14px;
}
.resource-block-body .asset-actions {
  margin-bottom: 12px;
}
.resource-block-body .asset-list-two {
  gap: 16px;
}
.section-desc {
  color: var(--text-subtle);
  font-size: 0.82rem;
  margin: 0 0 14px;
  line-height: 1.5;
}
.story-textarea {
  margin-bottom: 12px;
}
.row { display: flex; flex-wrap: wrap; align-items: center; }
.gap { gap: 12px; }
.asset-actions { margin-bottom: 12px; }
.asset-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
.asset-list-two {
  grid-template-columns: repeat(auto-fill, minmax(460px, 1fr));
  gap: 20px;
}
.asset-item {
  background: var(--bg-hover);
  border-radius: 3px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.asset-item-left-right {
  flex-direction: row;
  align-items: stretch;
}
.asset-item-left-right .asset-info {
  flex: 1;
  min-width: 0;
  padding: 16px;
  display: flex;
  flex-direction: column;
}
.asset-item-left-right .asset-name {
  font-size: 1.05rem;
  margin-bottom: 8px;
}
.asset-item-left-right .asset-desc-full {
  flex: 1;
  font-size: 0.875rem;
  color: var(--text-muted);
  line-height: 1.5;
  margin-bottom: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}
.asset-item-left-right .asset-cover-wrap {
  flex-shrink: 0;
  align-self: flex-start;
}
.asset-item-left-right .asset-cover {
  width: 200px;
  height: 200px;
}
.asset-item-left-right .asset-cover.asset-cover--clickable {
  cursor: pointer;
}
.asset-cover {
  width: 100%;
  aspect-ratio: 1;
  background: var(--bg-hover);
  position: relative;
  overflow: hidden;
}
.asset-item-left-right .asset-cover .cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover-img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-subtle);
  font-size: 0.85rem;
}
.cover-placeholder.error {
  background: var(--bg-hover);
  color: var(--danger);
  font-size: 0.8rem;
  padding: 8px;
  line-height: 1.4;
  word-break: break-all;
  text-align: center;
}
.sb-image-error {
  width: 100%;
  flex: 1;
  background: var(--bg-hover);
  color: var(--danger);
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  text-align: center;
  font-size: 0.85rem;
  overflow: hidden;
  margin-bottom: 8px;
}
.asset-cover--dragover {
  outline: 2px dashed var(--el-color-primary);
  outline-offset: -2px;
  background: color-mix(in srgb, var(--info) 8%, transparent);
}
.asset-cover-drop-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 0.9rem;
  pointer-events: none;
}
.image-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: var(--bg-inner);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.image-preview-img {
  max-width: 90vw;
  max-height: 90vh;
  object-fit: contain;
  cursor: pointer;
  pointer-events: auto;
}
.asset-info { padding: 10px; }
.asset-name { font-weight: 600; margin-bottom: 4px; color: var(--text-primary); }
.asset-desc {
  font-size: 0.8rem;
  color: var(--text-muted);
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-desc-full {
  font-size: 0.875rem;
  color: var(--text-muted);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.asset-btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
.asset-item-left-right .asset-name {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.asset-item-left-right .asset-name span { flex: 1; min-width: 0; }
.btn-delete-icon { flex-shrink: 0; padding: 2px 4px !important; opacity: 0.45; transition: opacity 0.15s; }
.btn-delete-icon:hover { opacity: 1; }
/* Ảnh + nút thao tác bọc theo chiều dọc */
.asset-cover-wrap {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 200px;
}
.asset-cover-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 8px;
  border-top: 1px solid var(--border-color);
}
.asset-cover-actions .el-button { flex: 1; justify-content: center; margin-left: 0; }
/* Dải ảnh thu nhỏ tham chiếu bổ sung */
.extra-images-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px 8px;
  background: rgba(0,0,0,0.15);
}
.extra-thumb {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 3px;
  overflow: hidden;
  cursor: pointer;
  border: 1.5px solid transparent;
  transition: border-color 0.15s;
}
.extra-thumb:hover { border-color: color-mix(in srgb, var(--accent) 70%, transparent); }
.extra-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.extra-thumb-remove {
  position: absolute;
  top: 1px;
  right: 1px;
  width: 16px;
  height: 16px;
  background: var(--danger);
  color: #fff;
  border: none;
  border-radius: 50%;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  cursor: pointer;
  padding: 0;
  opacity: 0;
  transition: opacity 0.15s;
}
.thumb-preview-btn {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 16px;
  height: 16px;
  background: var(--accent);
  color: #fff;
  border: none;
  border-radius: 50%;
  font-size: 9px;
  line-height: 1;
  text-align: center;
  cursor: pointer;
  padding: 0;
  opacity: 0;
  transition: opacity 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
}
.thumb-preview-btn .el-icon,
.thumb-preview-btn svg {
  width: 10px;
  height: 10px;
}
.extra-thumb:hover .extra-thumb-remove,
.extra-thumb:hover .thumb-preview-btn { opacity: 1; }
.sb-img-thumb:hover .extra-thumb-remove,
.sb-img-thumb:hover .thumb-preview-btn { opacity: 1; }
.empty-tip {
  color: var(--text-subtle);
  font-size: 0.9rem;
  padding: 16px 0;
}

/* Chế độ sáng: thẻ tài nguyên */
html.light .asset-item:hover {
  transform: translateY(-2px);
  transition: box-shadow 0.25s, transform 0.2s, border-color 0.25s;
}

/* Phân cảnh: mỗi mục một hàng, bố cục ba cột */
@keyframes sb-fade-in {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}
/* ── Tiêu đề phân đoạn ─────────────────────────────── */
.segment-header {
  margin: 24px 0 14px;
  position: relative;
}
.segment-header:first-child { margin-top: 0; }
.segment-header-inner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px;
  background: color-mix(in srgb, var(--info) 12%, transparent);
  border-left: 3px solid color-mix(in srgb, var(--info) 60%, transparent);
  border-radius: 0 3px 3px 0;
}
.segment-index-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--info);
  background: color-mix(in srgb, var(--info) 15%, transparent);
  padding: 2px 8px;
  border-radius: 3px;
  letter-spacing: 0.3px;
  white-space: nowrap;
}
.segment-title-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  flex: 1;
  letter-spacing: -0.01em;
}
.segment-shot-range {
  font-size: 11px;
  color: var(--text-subtle);
  white-space: nowrap;
}

/* Nhãn đoạn điều hướng trái */
.nav-segment-label {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px 2px;
  font-size: 10px;
  font-weight: 700;
  color: var(--info);
  letter-spacing: 0.5px;
  text-transform: uppercase;
}
.nav-segment-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}

.storyboard-row {
  display: flex;
  align-items: flex-start;
  gap: 0;
  margin-bottom: 16px;
  background: var(--bg-card);
  border-radius: 3px;
  border: 1px solid var(--border-color);
  overflow: hidden;
  position: relative;
  transition: border-color 0.25s ease, box-shadow 0.25s ease, transform 0.25s ease;
  animation: sb-fade-in 0.35s ease both;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.15);
}
.storyboard-row:hover {
  border-color: var(--border-color);
  box-shadow: 0 6px 28px rgba(0, 0, 0, 0.25);
  transform: translateY(-1px);
}
html.light .storyboard-row:hover {
  transform: translateY(-1px);
}
.storyboard-row:last-child { margin-bottom: 0; }
/* ── Thanh điều khiển phân cảnh (ngoài thẻ, thụt lề) ── */
.sb-ctrl-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 32px;
  margin-bottom: 4px;
  height: 26px;
}
.sb-ctrl-num {
  background: var(--el-color-primary);
  color: var(--on-accent);
  border-radius: 2px;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}
.sb-ctrl-title {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-primary);
  max-width: 12em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sb-movement-tag.el-tag {
  height: 18px;
  line-height: 18px;
  padding: 0 6px;
  font-size: 11px;
  margin-left: 6px;
  flex-shrink: 0;
}
.sb-ctrl-btn.el-button {
  height: 22px;
  padding: 0 8px;
  font-size: 11px;
}
.sb-ctrl-delete {
  opacity: 0.4;
  transition: opacity 0.2s;
  height: 22px;
  padding: 0 4px;
}
.sb-ctrl-bar:hover .sb-ctrl-delete {
  opacity: 1;
}
.sb-panel {
  flex: 1;
  min-width: 0;
  padding: 14px 16px;
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
}
.sb-panel:last-child { border-right: none; }
.sb-panel-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 10px;
}
.sb-panel-title .el-icon { font-size: 1rem; color: var(--text-muted); }
.sb-panel-title-name {
  margin-left: 4px;
  color: var(--text-muted);
  font-weight: 500;
  max-width: 12em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sb-script { padding-top: 10px; }
.sb-script-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.sb-select { flex: 1; min-width: 0; }
.sb-select-empty { font-size: 0.8rem; color: var(--text-subtle); padding: 8px; }
.sb-selected-thumbs {
  margin: 10px 0;
  padding: 8px 0;
  border-top: 1px solid var(--border-color);
}
.sb-thumb-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.sb-thumb-row:last-child { margin-bottom: 0; }
.sb-thumb-label {
  font-size: 0.8rem;
  color: var(--text-subtle);
  flex-shrink: 0;
  width: 36px;
}
.sb-thumb-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.sb-thumb-item {
  flex-shrink: 0;
  border-radius: 3px;
  overflow: hidden;
  background: var(--bg-hover);
}
.sb-thumb-item.sb-thumb-clickable {
  cursor: pointer;
}
.sb-thumb-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
}
.sb-thumb-add-char {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 1.5px dashed var(--border-muted);
  background: transparent;
  color: var(--text-muted);
  transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.sb-thumb-add-char:hover {
  color: var(--text-primary);
  border-color: var(--border-muted);
  background: var(--bg-hover);
}
.sb-thumb-prop,
.sb-thumb-scene {
  width: 36px;
  height: 36px;
}
.sb-script-row.sb-script-selects {
  gap: 6px;
}
.sb-script-row.sb-script-selects .sb-select {
  min-width: 0;
}
.sb-script-row.sb-script-selects .el-select { flex: 1; min-width: 0; }
.sb-thumb-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.sb-thumb-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.75rem;
  color: var(--text-muted);
  background: var(--bg-hover);
}
.sb-script-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  color: var(--text-subtle);
  margin-bottom: 6px;
}
.sb-script-label .el-icon { font-size: 0.9rem; }
.sb-upload-icon { margin-left: auto; cursor: pointer; color: var(--text-muted); }
.sb-meta {
  font-size: 0.75rem;
  color: var(--text-subtle);
  display: flex;
  gap: 12px;
}
.sb-image-area {
  flex: 1;
  min-height: 200px;
  max-height: 320px;
  background: var(--bg-card);
  border: 1px dashed var(--border-color);
  border-radius: 3px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  overflow: hidden;
  position: relative;
  transition: border-color 0.2s, background 0.2s;
}
.sb-image-area:hover {
  border-color: var(--border-color);
}
.sb-image-area--dragover {
  outline: 2px dashed var(--el-color-primary);
  outline-offset: -2px;
  background: color-mix(in srgb, var(--info) 10%, transparent);
}
.sb-image-area-drop-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 0.9rem;
  border-radius: 3px;
  pointer-events: none;
}
.sb-generated-img {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 3px;
}
.sb-image-file-input { position: absolute; width: 0; height: 0; opacity: 0; pointer-events: none; }
.sb-gen-btn { margin-top: 4px; }
.sb-image-area img.sb-generated-img { cursor: pointer; }
.sb-panel.sb-image.sb-image--universal {
  min-height: 300px;
  justify-content: flex-start;
}
.sb-universal-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}
.sb-tail-link {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin: 6px 0;
  font-size: 12px;
  color: var(--text-muted);
}
.sb-tail-link img {
  width: 48px;
  height: 27px;
  object-fit: cover;
  border-radius: 3px;
}
.sb-universal-label-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.sb-universal-hint-icon {
  cursor: help;
  color: var(--text-muted);
  font-size: 16px;
  flex-shrink: 0;
}
.sb-universal-hint-icon:hover {
  color: var(--info);
}
.sb-universal-gen-btn {
  flex-shrink: 0;
}
.sb-universal-prompt-dd {
  flex-shrink: 0;
}
.sb-universal-dd-caret {
  margin-left: 2px;
  font-size: 12px;
  vertical-align: middle;
}
:global(.sb-universal-tooltip-popper.el-popper) {
  padding: 0 !important;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
}
.sb-universal-tooltip {
  max-width: 360px;
  font-size: 12px;
  line-height: 1.55;
  padding: 10px 12px;
  border-radius: 3px;
  color: var(--text-bright);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
}
.sb-universal-tooltip strong {
  font-weight: 600;
  color: var(--text-bright);
}
.sb-universal-textarea {
  flex: 1;
  min-height: 0;
}
.sb-universal-textarea :deep(.el-textarea__inner) {
  min-height: 220px !important;
  font-size: 13px;
  line-height: 1.55;
}
.vp-mode-hint {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.45;
  margin-top: 8px;
  max-width: 520px;
}
/* Khi có lưới bốn ô hoặc nhiều ảnh, image-area chuyển sang bố cục cuộn dọc */
.sb-image-area--first-last {
  min-height: 220px;
  max-height: none;
  padding: 8px;
  align-items: stretch;
  justify-content: flex-start;
}
.sb-fl-dual {
  display: flex;
  align-items: stretch;
  gap: 8px;
  width: 100%;
  flex: 1;
  min-height: 180px;
}
.sb-fl-slot {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sb-fl-slot-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--info);
  text-align: center;
}
.sb-fl-slot-body {
  flex: 1;
  min-height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 3px;
  overflow: hidden;
}
.sb-fl-slot-body .sb-generated-img {
  max-height: 160px;
}
.sb-fl-empty {
  font-size: 0.75rem;
  color: var(--text-subtle);
}
.sb-fl-arrow {
  flex-shrink: 0;
  align-self: center;
  font-size: 1.25rem;
  color: var(--info);
  opacity: 0.85;
}
.sb-fl-slot-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  align-items: center;
}
.sb-fl-first-lock-opt {
  margin: 0 2px;
  height: auto;
}
.sb-fl-first-lock-opt :deep(.el-checkbox__label) {
  font-size: 12px;
  padding-left: 4px;
}
.sb-fl-slot-prompt {
  font-size: 0.68rem;
  line-height: 1.35;
  color: var(--text-muted);
  max-height: 2.7em;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  padding: 0 4px;
  word-break: break-all;
}
.sb-image-area--has-quad {
  flex-direction: column;
  align-items: stretch;
  overflow-y: auto;
  max-height: 340px;
}
/* Dải ảnh thu nhỏ nhiều ảnh thường */
.sb-imgs-strip {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding: 6px 8px 4px;
  overflow-x: auto;
  border-top: 1px solid var(--el-border-color-lighter);
  flex-shrink: 0;
}
.sb-strip-hint-icon {
  font-size: 12px;
  color: var(--el-text-color-placeholder);
  cursor: default;
  transition: color 0.15s;
}
.sb-strip-hint-icon:hover {
  color: var(--el-color-primary);
}
.sb-img-thumb {
  position: relative;
  cursor: pointer;
  border-radius: 3px;
  overflow: hidden;
  border: 2px solid transparent;
  transition: border-color 0.2s;
  flex-shrink: 0;
  width: 52px;
  height: 52px;
}
.sb-img-thumb:hover { border-color: var(--el-color-primary); }
.sb-img-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.sb-img-thumb-label {
  position: absolute;
  bottom: 1px;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 10px;
  color: #fff;
  background: rgba(0,0,0,0.45);
  pointer-events: none;
}
/* Khung chứa ảnh chính */
.sb-main-image-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 80px;
}
/* Xem trước prompt dưới ảnh chính */
.sb-main-img-prompt {
  width: 100%;
  font-size: 10px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 4px 6px;
  line-height: 1.4;
  max-height: 48px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  word-break: break-all;
  cursor: default;
}
/* Thu nhỏ nhẹ khi ảnh lưới bốn ô nguyên vẹn làm xem trước phía trên */
.sb-quad-preview { max-height: 160px; }
/* Giữ chỗ khi đang tách lưới bốn ô */
.quad-splitting-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 8px;
}
.sb-image-actions {
  flex-wrap: wrap;
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-shrink: 0;
  padding-top: 6px;
}
.sb-video-area {
  flex: 1;
  min-height: 200px;
  background: var(--bg-card);
  border: 1px dashed var(--border-color);
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.2s;
}
.sb-video-placeholder {
  color: var(--text-subtle);
  font-size: 0.9rem;
  flex-direction: column;
  gap: 10px;
  text-align: center;
  padding: 16px;
}
.sb-video-generating-text {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--info);
  font-size: 0.85rem;
}
.sb-video-error {
  color: var(--danger);
  font-size: 0.75rem;
  line-height: 1.4;
  word-break: break-word;
  max-height: 80px;
  overflow-y: auto;
  padding: 4px 8px;
  background: color-mix(in srgb, var(--danger) 8%, transparent);
  border-radius: 3px;
  text-align: left;
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}
.sb-resume-poll-btn {
  flex-shrink: 0;
}
.sb-video-player {
  width: 100%;
  max-height: 240px;
  border-radius: 3px;
}
.sb-video-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-shrink: 0;
  padding-top: 6px;
}
.sb-videos-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.sb-video-thumb {
  position: relative;
  width: 72px;
  height: 48px;
  border-radius: 3px;
  overflow: hidden;
  cursor: pointer;
  border: 1.5px solid transparent;
  flex-shrink: 0;
  transition: border-color 0.15s;
}
.sb-video-thumb:hover {
  border-color: color-mix(in srgb, var(--accent) 70%, transparent);
}
.sb-video-thumb-player {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}
.sb-video-thumb-label {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  background: rgba(0,0,0,0.55);
  color: var(--text-primary);
  font-size: 0.65rem;
  text-align: center;
  padding: 1px 0;
  pointer-events: none;
}
.sb-video-prompt-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.sb-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}
.sb-video-prompt-label > span:not(.sb-dot) { font-size: 0.85rem; color: var(--text-primary); }
.sb-video-params-bar {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 4px 0;
}
.sb-video-params-bar .sb-video-prompt-text {
  flex: 1;
  min-width: 0;
}
.sb-video-prompt-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 4px;
}
.sb-video-prompt-row .sb-video-prompt-text {
  flex: 1;
  min-width: 0;
}
.vp-dialog-form .el-form-item {
  margin-bottom: 12px;
}
.sb-video-prompt-text {
  font-size: 0.85rem;
  color: var(--text-muted);
  line-height: 1.5;
  padding: 8px 0;
}
.sb-video-prompt-text--preview {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-all;
}
.sb-video-prompt-edit {
  margin-bottom: 8px;
}
.sb-video-prompt-edit .el-textarea { margin-bottom: 8px; }
.sb-video-prompt-edit-actions { display: flex; gap: 8px; }
.sb-generate-video-btn { margin-top: 8px; }
.sb-prompt-label { display: flex; align-items: center; gap: 8px; margin: 10px 0 6px; }
.sb-prompt-label .sb-dot { flex-shrink: 0; }
.sb-prompt-label > span:not(.sb-dot) { font-size: 0.85rem; color: var(--text-primary); }
.sb-prompt-row { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 6px; }
.sb-prompt-row .sb-prompt-text { flex: 1; min-width: 0; font-size: 0.85rem; color: var(--text-muted); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sb-image-prompt-edit .el-textarea { margin-bottom: 6px; }
.sb-prompt-edit-actions { display: flex; gap: 8px; }
.sb-video-fields-collapse { margin: 8px 0; }
.sb-video-fields-collapse .el-collapse-item__header { font-size: 0.9rem; }
.sb-prompt-section-title { font-size: 0.9rem; font-weight: 600; color: var(--text-primary); margin-bottom: 8px; }
.sb-prompt-section-title--row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.vp-video-prompt-hint { font-size: 12px; color: var(--text-muted); line-height: 1.5; }
.sb-split-audio-tip { font-size: 12px; color: var(--text-subtle); line-height: 1.45; margin: 0 0 8px; }
.sb-split-audio-row { display: flex; flex-direction: column; align-items: flex-start; }
.sb-prompt-dialog-form .el-form-item { margin-bottom: 10px; }
.sb-collapse-title { color: var(--text-muted); }
.sb-video-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; padding: 8px 0; }
.sb-field { display: flex; flex-direction: column; gap: 4px; }
.sb-field-full { grid-column: 1 / -1; }
.sb-field-label { font-size: 0.8rem; color: var(--text-muted); }
.sb-field-select { width: 100%; }
.sb-video-fields-actions { grid-column: 1 / -1; margin-top: 8px; }
.merge-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 18px 0 12px; }
.merge-actions .el-button { margin: 0; }
.merge-hint { color: var(--text-muted); font-size: 0.9rem; }
.config-tip {
  margin: 12px 0 0;
  font-size: 0.9rem;
  color: var(--text-muted);
}
.config-tip .el-link { font-size: inherit; }
.sb-truncated-warning {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  background: color-mix(in srgb, var(--warn) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
  border-radius: 3px;
  color: var(--warn);
  font-size: 0.875rem;
  line-height: 1.5;
}
.sb-truncated-warning .el-icon {
  flex-shrink: 0;
  font-size: 1rem;
  color: var(--warn);
}
.sb-truncated-warning span {
  flex: 1;
}
/* Thanh thông báo đang tạo phân cảnh */
.sb-generating-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 18px;
  margin-top: 10px;
  background: color-mix(in srgb, var(--info) 8%, transparent);
  border: 1px dashed color-mix(in srgb, var(--info) 35%, transparent);
  border-radius: 3px;
  color: var(--info);
  font-size: 0.9rem;
}
.sb-gen-text {
  flex: 1;
  letter-spacing: 0.03em;
}
.sb-gen-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  animation: sb-dot-bounce 1.2s infinite ease-in-out both;
}
.sb-gen-dot:nth-child(1) { animation-delay: 0s; }
.sb-gen-dot:nth-child(2) { animation-delay: 0.2s; }
.sb-gen-dot:nth-child(3) { animation-delay: 0.4s; }
@keyframes sb-dot-bounce {
  0%, 80%, 100% { transform: scale(0.6); opacity: 0.5; }
  40%            { transform: scale(1);   opacity: 1;   }
}
.sb-config-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.sb-config-item {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sb-config-label {
  font-size: 0.85rem;
  color: var(--text-muted);
  white-space: nowrap;
}
.sb-config-input {
  width: 110px;
}
.sb-config-hint {
  font-size: 0.78rem;
  color: var(--text-subtle);
  white-space: nowrap;
}
.sb-config-hint--estimate {
  white-space: normal;
  max-width: 220px;
  line-height: 1.35;
}
.sb-config-divider {
  color: var(--text-muted);
  font-size: 0.85rem;
  margin: 0 4px;
}
/* Hàng xuất lời dẫn: tránh chữ ô chọn thiếu tương phản với nền thẻ ở giao diện sáng */
.sb-narration-export-row :deep(.el-checkbox__label) {
  color: var(--text-primary);
  font-size: 0.875rem;
  line-height: 1.45;
}
.sb-narration-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
/* Ô nhập lời dẫn trong phân cảnh: ép tương phản chữ/nền, tránh xung đột biến giao diện và kế thừa trang làm “không thấy chữ” */
.sb-narration-input :deep(.el-textarea__inner) {
  color: var(--text-primary) !important;
  background-color: var(--bg-card) !important;
  border-color: var(--border-color) !important;
  box-shadow: none;
}
.sb-narration-input :deep(.el-textarea__inner::placeholder) {
  color: var(--text-subtle) !important;
}
.sub-title {
  font-size: 1rem;
  margin: 16px 0 8px;
  color: var(--text-primary);
}
.video-preview-wrap {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--border-color);
}
.video-preview-label {
  margin: 0 0 10px;
  font-size: 0.95rem;
  color: var(--text-muted);
}
.video-preview-player {
  display: block;
  max-width: 100%;
  max-height: 360px;
  border-radius: 3px;
  background: var(--bg-card);
}

/* Hộp thoại thư viện chung */
.library-dialog .el-dialog__body { padding-top: 8px; }
.sd2-cert-dialog .el-dialog__body { padding-top: 10px; }
.sd2-cert-desc :deep(.el-descriptions__cell) {
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.sd2-cert-value {
  display: inline-block;
  max-width: 100%;
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.library-toolbar { margin-bottom: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.library-team-hint { font-size: 12px; color: var(--el-text-color-secondary); }
.library-team-hint--warn { color: var(--el-color-warning); }
.char-library-tabs :deep(.el-tabs__header) { margin-bottom: 12px; }
.library-item-sub { font-size: 12px; color: var(--el-text-color-secondary); font-weight: normal; }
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
  align-items: center;
  padding: 10px;
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 3px;
}
.library-item-cover {
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  background: var(--bg-hover);
  border-radius: 3px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.library-item-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.library-item-placeholder {
  font-size: 0.8rem;
  color: var(--text-subtle);
}
.library-item-info { flex: 1; min-width: 0; }
.library-item-name { font-weight: 500; margin-bottom: 4px; }
.library-item-desc { font-size: 0.85rem; color: var(--text-muted); margin-bottom: 8px; }
.library-item-actions { display: flex; gap: 8px; }
.library-empty {
  text-align: center;
  color: var(--text-subtle);
  padding: 40px 20px;
}
.library-pagination {
  margin-top: 12px;
  display: flex;
  justify-content: center;
}
.library-placeholder {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-subtle);
}

/* Hộp thoại prompt khung chuyên nghiệp - bản gọn đẹp */
.sb-frame-prompt-clean .el-message-box__content {
  padding: 16px 20px 8px;
}
.sb-prompt-clean-body {
  max-width: 680px;
  min-width: 480px;
}
.sb-prompt-pre {
  margin: 0 0 12px 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 13px;
  line-height: 1.65;
  color: var(--text-primary);
  background: var(--bg-card);
  border: 1px solid var(--border-muted);
  border-radius: 3px;
  padding: 14px 16px;
  max-height: 420px;
  overflow-y: auto;
}
.sb-prompt-meta-line {
  font-size: 11px;
  color: var(--text-subtle);
  padding: 0 4px 8px;
  line-height: 1.4;
}

/* Trình sửa prompt khung đầu/cuối */
.frame-prompt-editor-body {
  padding: 4px 0;
}
.frame-prompt-editor-hint {
  font-size: 12px;
  color: var(--text-subtle);
  margin-bottom: 10px;
  line-height: 1.5;
}
.frame-prompt-editor-textarea :deep(.el-textarea__inner) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 13px;
  line-height: 1.65;
}

/* Hiển thị neo bố cục không gian (hợp đồng nhất quán khung đầu-cuối) */
.frame-layout-anchor {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 3px;
  padding: 8px 10px;
  margin-bottom: 10px;
}
.frame-layout-anchor-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.frame-layout-anchor-text {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-primary);
  background: var(--bg-card);
  padding: 6px 8px;
  border-radius: 3px;
  border: 1px solid var(--border-color);
  white-space: pre-wrap;
  word-break: break-word;
}
.frame-layout-anchor-note {
  font-size: 11px;
  color: var(--text-subtle);
  margin-top: 4px;
  line-height: 1.4;
}

/* ===== Giấy phân cảnh: đầu trang, tờ storyboard, màn hẹp ===== */
.film-create {
  --el-text-color-placeholder: var(--text-subtle);
}
.header {
  box-shadow: none;
  border-bottom: 2px solid var(--ink-line);
  padding: 8px 20px;
}
.header-inner { gap: 10px; min-width: 0; }
.logo, .header-episode-select { flex-shrink: 0; }
.page-title { min-width: 0; flex: 0 1 auto; }
.header-actions { gap: 4px; align-items: center; }
.header-actions .el-button { margin: 0; }
.header-actions .btn-label { margin-left: 6px; white-space: nowrap; }
.quick-nav { box-shadow: none; }

.sb-config-row :deep(.el-checkbox) {
  height: auto;
  max-width: 100%;
  white-space: normal;
  align-items: flex-start;
}
.sb-config-row :deep(.el-checkbox__input) { margin-top: 3px; }
.sb-config-row :deep(.el-checkbox__label) { line-height: 1.5; }

.el-button--success:not(.is-plain):not(.is-link):not(.is-text),
.el-button--warning:not(.is-plain):not(.is-link):not(.is-text) {
  --el-button-text-color: var(--bg-card);
  --el-button-hover-text-color: var(--bg-card);
  --el-button-active-text-color: var(--bg-card);
}

.asset-storyboard-link .asl-regen-btn { color: var(--text-bright) !important; border-color: var(--warn); }
.sb-script-row.sb-script-selects { flex-wrap: wrap; }
.sb-script-row.sb-script-selects .el-select { flex: 1 1 130px; }

/* Khung tiêu đề + ba ô của một phân cảnh liền thành một tờ */
.sb-ctrl-bar {
  flex-wrap: wrap;
  height: auto;
  margin: 0;
  padding: 6px 10px;
  background: var(--bg-hover);
  border: 2px solid var(--ink-line);
  border-bottom: 0;
  border-radius: 2px 2px 0 0;
  cursor: pointer;
  scroll-margin-top: 72px;
}
.sb-ctrl-bar.is-collapsed {
  margin-bottom: 8px;
  border-bottom: 2px solid var(--ink-line);
  border-radius: 2px;
}
.sb-ctrl-title { color: var(--text-bright); max-width: none; flex: 0 1 auto; min-width: 0; }
.sb-ctrl-toggle {
  display: inline-flex;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--text-primary);
  cursor: pointer;
}
.sb-ctrl-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 42px;
  flex-shrink: 0;
  overflow: hidden;
  background: var(--bg-inner);
  color: var(--text-subtle);
}
.sb-ctrl-thumb img { width: 100%; height: 100%; object-fit: cover; }
.sb-ctrl-status { display: flex; gap: 12px; margin-left: auto; flex-shrink: 0; }
.sb-status { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: var(--text-subtle); }
.sb-status.is-done { color: var(--el-color-success); }
.sb-status.is-busy { color: var(--info); }
.sb-status.is-error { color: var(--el-color-danger); }
.sb-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.sb-ctrl-tools { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; cursor: default; }
.sb-list-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0;
  font-size: 13px;
  color: var(--text-subtle);
}
.sb-video-actions + .sb-video-prompt-label { margin-top: 12px; }
.sb-prompt-toggle.el-button { display: flex; margin: 4px 0; justify-content: flex-start; align-self: flex-start; }
.sb-ctrl-delete { opacity: 0.8; }
.storyboard-row {
  border-radius: 0 0 2px 2px !important;
  box-shadow: none;
}
.storyboard-row:hover,
html.light .storyboard-row:hover {
  box-shadow: none;
  transform: none;
}
.sb-image-area,
.sb-video-area { border-radius: 0; }
.sb-fl-slot-body { background: var(--bg-inner); border: 1px solid var(--border-color); border-radius: 0; }
@media (max-width: 1100px) {
  .header .btn-label { display: none; }
  .storyboard-row { flex-wrap: wrap; align-items: stretch; }
  .storyboard-row > .sb-panel { flex: 1 1 300px; border-bottom: 1px solid var(--border-color); }
}
@media (max-width: 700px) {
  .header .logo { display: none; }
  .header .breadcrumb-sep { display: none; }
}
.prop-picker-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}
.prop-picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 12px;
  min-height: 160px;
  max-height: 50vh;
  overflow-y: auto;
  align-content: start;
}
.prop-picker-grid .library-empty {
  grid-column: 1 / -1;
}
.prop-picker-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: none;
  color: inherit;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  cursor: pointer;
}
.prop-picker-item:hover {
  border-color: var(--el-color-primary);
}
.prop-picker-item img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
}
</style>
