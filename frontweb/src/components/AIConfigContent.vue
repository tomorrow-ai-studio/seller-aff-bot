<template>
  <div class="ai-config-content">
    <!-- Thanh thông báo chế độ khoá -->
    <div v-if="vendorLock.enabled" class="vendor-lock-bar">
      <el-alert
        type="info"
        :closable="false"
        class="vendor-lock-tip"
      >
        <template #title>
          <span>🔒 Đang ở chế độ khoá nhà cung cấp, dịch vụ AI do quản trị viên cấu hình thống nhất. Bạn chỉ có thể sửa <b>API Key</b> và <b>mô hình mặc định</b>.</span>
        </template>
      </el-alert>
      <el-button type="primary" class="vendor-bulk-key-btn" @click="openBulkKey">
        <el-icon><Key /></el-icon>
        Đổi Key một chạm
      </el-button>
    </div>
    <div v-loading="loading" class="slots">
      <section v-for="slot in slots" :key="slot.type" class="slot" :aria-labelledby="`slot-${slot.type}`">
        <div class="slot-head">
          <h3 :id="`slot-${slot.type}`">{{ slot.title }}</h3>
          <el-text v-if="slot.current?.planSource" size="small" :type="slot.current.connected ? 'success' : 'warning'">{{ slot.current.connectionLabel }}</el-text>
        </div>
        <p class="slot-use">{{ slot.use }}</p>
        <template v-if="slot.current">
          <div class="slot-fields">
            <div class="slot-field">
              <span class="slot-label">Nguồn</span>
              <el-select
                v-if="slot.options.length > 1"
                :model-value="slot.current.id"
                :aria-label="'Nguồn ' + slot.title"
                :disabled="switchingSource"
                @change="(id) => useRow(slot.options.find((r) => r.id === id))"
              >
                <el-option v-for="r in slot.options" :key="r.id" :label="r.name" :value="r.id" :disabled="r.connected === false" />
              </el-select>
              <span v-else class="slot-value">{{ slot.current.name }}</span>
            </div>
            <div class="slot-field">
              <span class="slot-label">Mô hình</span>
              <el-select
                v-if="modelOptions(slot.current).length > 1"
                :model-value="rowModel(slot.current)"
                :aria-label="'Mô hình ' + slot.title"
                :disabled="switchingSource"
                @change="changeModel(slot.current, $event)"
              >
                <el-option v-for="model in modelOptions(slot.current)" :key="model.slug" :label="model.name" :value="model.slug" />
              </el-select>
              <span v-else class="slot-value">{{ modelOptions(slot.current)[0]?.name || rowModel(slot.current) || '—' }}</span>
            </div>
          </div>
          <div class="slot-actions">
            <el-button @click="slot.current.planSource ? checkPlan(slot.current) : openTest(slot.current)">Kiểm tra</el-button>
            <el-button @click="slot.current.planSource ? openPlan(slot.current.id) : openEdit(slot.current)">{{ vendorLock.enabled && !slot.current.planSource ? 'Sửa Key' : 'Sửa' }}</el-button>
            <el-button v-if="!vendorLock.enabled" @click="openAdd(slot.type)">Thêm nguồn khác</el-button>
            <el-button v-if="!vendorLock.enabled && !slot.current.planSource" link type="danger" @click="onDelete(slot.current)">Xoá</el-button>
          </div>
        </template>
        <template v-else>
          <p class="slot-empty">Chưa có nguồn nào đang dùng.</p>
          <div v-if="!vendorLock.enabled" class="slot-actions">
            <el-button
              v-for="plan in slot.options.filter((r) => r.planSource && r.connected)"
              :key="plan.id"
              type="primary"
              :loading="switchingSource"
              @click="useRow(plan)"
            >Dùng {{ plan.name }}</el-button>
            <el-button :type="slot.options.some((r) => r.planSource && r.connected) ? '' : 'primary'" @click="openAdd(slot.type)">Thiết lập</el-button>
          </div>
        </template>
      </section>
      <ParallelSlot />
      <ReefKeySlot />
    </div>

    <!-- Thêm/Sửa -->
    <el-dialog
      v-model="dialogVisible"
      :title="isChatGPTSelected ? 'Gói ChatGPT' : isClaudeSelected ? 'Gói Claude' : vendorLock.enabled ? 'Sửa API Key / mô hình mặc định' : `${editingId ? 'Sửa' : 'Thêm'} nguồn ${serviceTypeLabel(form.service_type).toLowerCase()}`"
      width="min(560px, 94vw)"
      top="6vh"
      :close-on-click-modal="false"
      @closed="closeConfigDialog"
    >
      <!-- Chế độ khoá: chỉ hiện api_key và default_model -->
      <template v-if="vendorLock.enabled && !isPlanSelected && !isCodexImageSelected">
        <el-descriptions :column="1" border style="margin-bottom: 16px">
          <el-descriptions-item label="Tên">{{ form.name }}</el-descriptions-item>
          <el-descriptions-item label="Loại">{{ serviceTypeLabel(form.service_type) }}</el-descriptions-item>
          <el-descriptions-item label="Nhà cung cấp">{{ form.provider }}</el-descriptions-item>
        </el-descriptions>
        <el-form ref="formRef" :model="form" label-position="top">
          <el-form-item prop="api_key" :rules="[{ required: true, message: 'Vui lòng nhập API Key', trigger: 'blur' }]">
            <template #label><span class="form-label-tip">API Key</span></template>
            <el-input
              v-model="form.api_key"
              type="password"
              :placeholder="form.provider === 'jimeng_ai_api' ? 'Session Jimeng, nhiều giá trị cách nhau bằng dấu phẩy “,”' : 'Nhập API Key của bạn'"
              show-password
            />
          </el-form-item>
          <el-form-item>
            <template #label><span class="form-label-tip">mô hình mặc định</span></template>
            <el-select v-model="form.default_model" clearable style="width: 100%">
              <el-option v-for="m in formModelList" :key="m" :label="m" :value="m" />
            </el-select>
            <p class="field-tip">Mô hình dùng khi gọi thực tế, có thể chọn từ danh sách có sẵn.</p>
          </el-form-item>
          <el-form-item>
            <template #label>
              <span class="form-label-tip">Đặt làm mặc định
                <el-tooltip placement="top" popper-class="cfg-tip-popper">
                  <template #content>
                    <div class="cfg-tip-content">
                      Mỗi loại dịch vụ chỉ có một cấu hình “mặc định”.<br>
                      Khi tạo, hệ thống ưu tiên dùng cấu hình mặc định; nên đặt ít nhất một mặc định cho mỗi loại.
                    </div>
                  </template>
                  <el-icon class="tip-icon"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <el-switch v-model="form.is_default" />
          </el-form-item>
        </el-form>
      </template>

      <!-- Chế độ thường: biểu mẫu đầy đủ -->
      <el-form v-else ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item prop="provider">
          <template #label>
            <span class="form-label-tip">Nhà cung cấp
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    Chọn nhà cung cấp có sẵn trong danh sách, Base URL và danh sách mô hình sẽ tự điền.<br>
                    Cũng có thể nhập tên nhà cung cấp tuỳ chỉnh (cần tự điền các trường còn lại).<br>
                    <b>Khuyến nghị</b>: Tongyi Qianwen / Volcengine, truy cập ổn định tại Trung Quốc.
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-select
            v-model="form.provider"
            :disabled="vendorLock.enabled"
            placeholder="Chọn nhà cung cấp có sẵn (tự điền URL và mô hình)"
            clearable
            filterable
            allow-create
            default-first-option
            style="width: 100%"
            @change="onProviderChange"
          >
            <el-option
              v-for="p in availableProviderOptions"
              :key="p.id"
              :label="p.name"
              :value="p.id"
              :class="p.id === '__custom__' ? 'provider-custom-option' : ''"
            />
          </el-select>
        </el-form-item>
        <ChatGPTPlan v-if="dialogVisible && isChatGPTSelected" @status-change="onChatgptStatus" />
        <ClaudeConnection
          v-else-if="dialogVisible && isClaudeSelected"
          :model="draftClaudeModel"
          :active="textProviderStatus.source === 'claude'"
          @status-change="refreshTextProvider"
          @select-model="changeModel({ planSource: 'claude', is_default: textProviderStatus.source === 'claude' }, $event)"
        />
        <template v-else-if="dialogVisible && isCodexImageSelected">
          <el-form-item label="Tài khoản">
            <div>
              <p>Dùng ImageGen từ phiên Codex đăng nhập ChatGPT Plus trên máy này.</p>
              <el-button :loading="checkingCodexImage" @click="checkCodexImage">
                Kiểm tra kết nối Codex
              </el-button>
              <el-text v-if="codexImageReady" type="success"> Đã kết nối ChatGPT Plus</el-text>
              <p v-if="codexImageError" role="alert">{{ codexImageError }}</p>
            </div>
          </el-form-item>
          <el-form-item label="Đặt làm mặc định">
            <el-switch v-model="form.is_default" />
          </el-form-item>
        </template>
        <template v-else-if="!isPlanSelected && !isCodexImageSelected">
        <el-form-item v-if="form.service_type === 'video'">
          <template #label>
            <span class="form-label-tip">Đa ảnh toàn năng
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    Khi bật, tạo video phân cảnh ở chế độ toàn năng sẽ dùng nhiều ảnh tham chiếu (bối cảnh + nhân vật + đạo cụ), không còn hiện nhắc hạ cấp “mô hình không khớp”.<br>
                    “Seedance2 giá rẻ” bật sẵn, Frontie tự nhận theo mô hình; nhà cung cấp khác chỉ bật khi chắc chắn phía trên hỗ trợ nhiều ảnh tham chiếu.
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-tag v-if="omniAutoSupported" type="success">Mô hình mặc định hỗ trợ sẵn, không cần bật</el-tag>
          <el-switch
            v-else
            v-model="form.supports_universal_omni"
            active-text="Xác nhận hỗ trợ chế độ toàn năng (nhiều ảnh tham chiếu)"
            inactive-text="Chưa xác nhận (chế độ toàn năng sẽ bị hạ cấp)"
          />
        </el-form-item>
        <el-alert
          v-if="form.provider === 'cheap_seedance2'"
          type="success"
          :closable="false"
          show-icon
          class="cheap-seedance2-tip"
        >
          <template #title>
            <span>
              Phù hợp để luyện tay và làm phim số lượng lớn. Các mẫu có sẵn hiện đều hỗ trợ đa ảnh toàn năng; giá theo bảng điều khiển (H3 Fast khoảng 0,02 NDT/giây, 2.0 Fast khoảng 1 NDT/lần).
              Trang chủ:
              <a href="https://workbench.ohmybb.xyz/" target="_blank" rel="noopener noreferrer" class="cheap-seedance2-link">workbench.ohmybb.xyz</a>
            </span>
          </template>
        </el-alert>
        <!-- Chuẩn giao tiếp: chỉ hiện với loại ảnh/phân cảnh/video, nhà cung cấp có sẵn tự điền; tuỳ chỉnh thì bắt buộc chọn -->
        <el-form-item v-if="form.service_type !== 'text' && form.service_type !== 'tts' && form.service_type !== 'jimeng2_character_auth'">
          <template #label>
            <span class="form-label-tip">Chuẩn giao tiếp
              <el-icon class="tip-icon" @click="showProtocolHelp = true"><QuestionFilled /></el-icon>
            </span>
          </template>
          <el-select v-model="form.api_protocol" style="width: 100%" placeholder="Chọn chuẩn giao tiếp (bắt buộc với nhà cung cấp tuỳ chỉnh)" clearable>
            <el-option label="Tương thích OpenAI (mặc định của đa số trạm trung chuyển)" value="openai" />
            <el-option v-if="['image', 'storyboard_image', 'video'].includes(form.service_type)" label="Pixel Router (ảnh / video)" value="pixelrouter" />
            <el-option v-if="['image', 'storyboard_image', 'video'].includes(form.service_type)" label="MuseAI (ảnh / video)" value="museai" />
            <el-option v-if="['image', 'storyboard_image', 'video'].includes(form.service_type)" label="Frontie (ảnh / video)" value="frontie" />
            <el-option v-if="['image', 'storyboard_image'].includes(form.service_type)" label="Cloudflare Workers AI (ảnh FLUX)" value="cloudflare" />
            <el-option label="OpenRouter (gộp văn bản / ảnh / video / TTS)" value="openrouter" />
            <el-option label="Wanyou API / lxmone.xyz (Seedance 2.5 / 2.0 / Wan 3.0 / MiniMax H3 / GPT-Image-2)" value="wanyou" />
            <el-option label="Volcengine (Doubao Seedream / Seedance)" value="volcengine" />
            <el-option label="Volcengine Jimeng Seedance toàn năng (đa ảnh tham chiếu Ark, Seedance 2.0, v.v.)" value="volcengine_omni" />
            <el-option label="Tongyi Wanxiang DashScope" value="dashscope" />
            <el-option label="Google Gemini (ảnh / video Veo)" value="gemini" />
            <el-option label="Trạm trung chuyển Sora (multipart/form-data, seconds+size)" value="sora" />
            <el-option label="Tương thích Veo3 (JSON, images+enhance_prompt, tự dịch sang tiếng Anh)" value="veo3" />
            <el-option label="Video Vidu" value="vidu" />
            <el-option label="Kling Omni-Video (chính thức api-beijing / trung chuyển ffir, O1 toàn năng)" value="kling_omni" />
            <el-option label="xAI Grok Imagine (chính thức prompt + aspect_ratio, /v1/videos/generations)" value="xai" />
            <el-option label="MiniMax H3 (chính thức V2: /v2/video_generation, mô hình MiniMax-H3)" value="minimax_h3" />
            <el-option label="NanoBanana" value="nano_banana" />
          </el-select>
        </el-form-item>

        <!-- Hộp thoại trợ giúp chuẩn giao tiếp -->
        <el-dialog v-model="showProtocolHelp" title="Giải thích chuẩn giao tiếp" width="min(700px, 94vw)" top="5vh">
          <div class="protocol-help">
            <div class="ph-section-title">🖼 Giao thức ảnh / ảnh phân cảnh</div>
            <el-collapse accordion>
              <el-collapse-item name="openai-img">
                <template #title><span class="ph-tag ph-tag-img">Ảnh</span> Tương thích OpenAI — mặc định của đa số trạm trung chuyển</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> OpenAI chính thức và các trạm trung chuyển/proxy (ChatFire, SiliconFlow, v.v.)<br>
                  <b>Endpoint:</b><code>POST /v1/images/generations</code><br>
                  <pre>{ "model": "dall-e-3", "prompt": "...", "n": 1, "size": "1024x1024" }</pre>
                </div>
              </el-collapse-item>
              <el-collapse-item name="volcengine-img">
                <template #title><span class="ph-tag ph-tag-img">Ảnh</span> Volcengine — Doubao Seedream</template>
                <div class="ph-body">
                  <b>Endpoint:</b><code>POST /api/v3/images/generations</code><br>
                  <b>Base URL:</b><code>https://ark.cn-beijing.volces.com/api/v3</code><br>
                  <pre>{ "model": "doubao-seedream-5-0-flash-260915", "prompt": "...", "size": "1024x1024" }</pre>
                </div>
              </el-collapse-item>
              <el-collapse-item name="dashscope-img">
                <template #title><span class="ph-tag ph-tag-img">Ảnh</span> Tongyi Wanxiang DashScope</template>
                <div class="ph-body">
                  <b>Base URL:</b><code>https://dashscope.aliyuncs.com</code><br>
                  <b>Endpoint:</b><code>POST /api/v1/services/aigc/text2image/image-synthesis</code>
                </div>
              </el-collapse-item>
              <el-collapse-item name="gemini-img">
                <template #title><span class="ph-tag ph-tag-img">Ảnh</span> Google Gemini</template>
                <div class="ph-body">
                  <b>Xác thực:</b> Tham số URL <code>?key=API_KEY</code><br>
                  <b>Endpoint:</b><code>POST /v1beta/models/{model}:generateContent</code>
                </div>
              </el-collapse-item>
            </el-collapse>

            <div class="ph-section-title" style="margin-top:16px">🎬 Giao thức video</div>
            <el-collapse accordion>
              <el-collapse-item name="cheap-seedance2-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Seedance2 giá rẻ — tương thích Sora (ohmybb)</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> Để luyện tay, làm phim số lượng lớn. Các mô hình dưới đây đều dùng đa ảnh toàn năng (JSON <code>images</code>).<br>
                  <b>Nhà cung cấp:</b> Chọn “Seedance2 giá rẻ” là tự điền Base URL / giao thức / mô hình, và bật sẵn “Xác nhận hỗ trợ chế độ toàn năng”.<br>
                  <b>Base URL:</b><code>https://workbench.ohmybb.xyz/api/openai</code><br>
                  <b>Chuẩn giao tiếp:</b><code>sora</code> (khi tham chiếu nhiều ảnh dùng JSON <code>images</code>; đừng đổi sang MiniMax H3, nếu không sẽ lỗi 401)<br>
                  <b>Endpoint mặc định:</b><code>POST /v1/videos</code>, truy vấn <code>GET /v1/videos/{taskId}</code>; tải thành phẩm cần kèm Key <code>/v1/videos/{id}/content</code> (hệ thống này tự xử lý).<br>
                  <b>Mô hình:</b><code>mb-minimax-h3-f-fast-480p</code> (4–15 giây, tối đa 9 ảnh), <code>doubao-seedance-2-0-mini-480p</code> (4–15 giây, tối đa 9 ảnh), <code>wb-seedance-2-fast</code> (4–10 giây, tối đa 9 ảnh), <code>seedance2.5-full-480p</code> / <code>mb-seedance2.5-480p</code> (4–30 giây, tối đa 30 ảnh). Mô hình đã ngừng <code>wb-seedance-2.5</code>, <code>minimax-h3-1080p-15s</code> sẽ tự chuyển sang mô hình còn dùng được.<br>
                  <b>Trang chủ / nạp tiền:</b><a href="https://workbench.ohmybb.xyz/" target="_blank" rel="noopener noreferrer">https://workbench.ohmybb.xyz/</a>
                </div>
              </el-collapse-item>
              <el-collapse-item name="openai-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Tương thích OpenAI — định dạng mảng content</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> API video của các trạm trung chuyển (ChatFire, v.v.)<br>
                  <b>Endpoint:</b> Tuỳ chỉnh, ví dụ <code>POST /v1/video/create</code><br>
                  <pre>{ "model": "sora-2-pro",
  "content": [
    { "type": "text", "text": "..." },
    { "type": "image_url", "image_url": { "url": "https://..." }, "role": "reference_image" }
  ],
  "ratio": "9:16", "duration": 5, "watermark": false, "resolution": "720p" }</pre>
                </div>
              </el-collapse-item>
              <el-collapse-item name="sora-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Trạm trung chuyển Sora — multipart/form-data</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> Trạm trung chuyển theo định dạng Sora API<br>
                  <b>Endpoint mặc định:</b><code>POST /v1/videos</code> (tạo), <code>GET /v1/videos/{taskId}</code> (truy vấn)<br>
                  <b>Định dạng yêu cầu:</b> multipart/form-data (không phải JSON)<br>
                  <pre>model       = "sora-2"
prompt      = "..."
seconds     = "4" | "8" | "12"
size        = "720x1280" | "1280x720" | "1024x1792" | "1792x1024"
watermark   = "false"
private     = "false"
input_reference = (file ảnh, tuỳ chọn)</pre>
                  <b>Lưu ý:</b> Ảnh tham chiếu được tự đổi kích thước khớp size rồi mới tải lên.
                </div>
              </el-collapse-item>
              <el-collapse-item name="veo3-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Tương thích Veo3 — images + enhance_prompt</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> API định dạng JSON cho dòng mô hình Veo3<br>
                  <b>Endpoint mặc định:</b><code>POST /v1/video/create</code> (tạo), <code>GET /v1/video/query?id={taskId}</code> (truy vấn)<br>
                  <pre>{ "model": "veo3.1",
  "prompt": "...",
  "enhance_prompt": true,
  "images": ["data:image/jpeg;base64,..."]
}</pre>
                  <b>Lưu ý:</b><code>enhance_prompt: true</code> sẽ khiến API tự dịch prompt sang tiếng Anh. Ảnh localhost tự chuyển sang base64 nhúng kèm.
                </div>
              </el-collapse-item>
              <el-collapse-item name="volcengine-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Volcengine — Doubao Seedance</template>
                <div class="ph-body">
                  <b>Endpoint:</b><code>POST …/contents/generations/tasks</code> (giống backend)<br>
                  <b>Base URL:</b><code>https://ark.cn-beijing.volces.com/api/v3</code><br>
                  <pre>{ "model": "doubao-seedance-2-0-fast-260128",
  "content": [{ "type": "text", "text": "..." }],
  "ratio": "9:16", "duration": 5,
  "watermark": false, "resolution": "720p" }</pre>
                </div>
              </el-collapse-item>
              <el-collapse-item name="volcengine-omni-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Volcengine Jimeng Seedance toàn năng (đa ảnh tham chiếu)</template>
                <div class="ph-body">
                  <b>Áp dụng:</b> Luồng toàn năng hỗ trợ nhiều ảnh tham chiếu như Ark Seedance 2.0; dùng cùng phân cảnh “chế độ toàn năng”, <code>@ảnh1</code>… và prompt.<br>
                  <b>Endpoint:</b><code>POST {base}/contents/generations/tasks</code>, kiểm tra trạng thái <code>GET {base}/contents/generations/tasks/{taskId}</code><br>
                  <b>Nhà cung cấp:</b> vẫn chọn “Volcengine”, <b>Chuẩn giao tiếp</b> chọn mục này; mô hình điền điểm truy cập trên bảng điều khiển (như <code>doubao-seedance-2-0-260128</code>, theo bảng điều khiển).<br>
                  <pre>{ "model": "doubao-seedance-2-0-260128",
  "task_type": "i2v",
  "content": [
    { "type": "text", "text": "… @ảnh1 … @ảnh2 …" },
    { "type": "image_url", "image_url": { "url": "https://..." } },
    { "type": "image_url", "image_url": { "url": "https://..." }, "role": "reference_image" }
  ],
  "ratio": "9:16", "duration": 8, "watermark": false }</pre>
                  <b>Giải thích:</b> Ở chế độ toàn năng các ảnh đều là ảnh tham chiếu (bối cảnh, nhân vật…), mỗi ảnh đều <code>role: reference_image</code>; tối đa 9 ảnh, thời lượng Seedance 2.x làm tròn trong khoảng 4–15 giây.
                </div>
              </el-collapse-item>
              <el-collapse-item name="dashscope-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Tongyi Wanxiang DashScope</template>
                <div class="ph-body">
                  <b>Base URL:</b><code>https://dashscope.aliyuncs.com</code><br>
                  <b>Endpoint:</b><code>POST /api/v1/services/aigc/video-generation/video-synthesis</code><br>
                  <pre>{ "model": "wan2.2-kf2v-flash",
  "input": { "prompt": "...", "img_url": "https://..." },
  "parameters": { "size": "1280*720", "duration": 5 } }</pre>
                </div>
              </el-collapse-item>
              <el-collapse-item name="gemini-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Google Gemini — video Veo</template>
                <div class="ph-body">
                  <b>Xác thực:</b> Tham số URL <code>?key=API_KEY</code><br>
                  <b>Endpoint:</b><code>POST /v1beta/models/{model}:generateVideo</code>
                </div>
              </el-collapse-item>
              <el-collapse-item name="vidu-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Vidu</template>
                <div class="ph-body">
                  <b>Dùng cho:</b> Vidu chính thức và API tương thích<br>
                  <b>Xác thực:</b><code>Authorization: Token {api_key}</code> (không phải Bearer)<br>
                  <b>Endpoint mặc định:</b><code>POST /ent/v2/img2video</code> (tạo), <code>GET /ent/v2/tasks/{taskId}/creations</code> (truy vấn)<br>
                  <pre>{ "model": "viduq3-pro",
  "images": ["https://..."],
  "prompt": "...",
  "duration": 5,
  "resolution": "720p",
  "movement_amplitude": "auto",
  "audio": false,
  "watermark": false
}</pre>
                  <b>Lưu ý:</b> api.vidu.cn chính thức dùng <code>Token</code> để xác thực, trạm trung chuyển dùng <code>Bearer</code>, hệ thống tự nhận biết. Ảnh localhost tự tải lên kho ảnh.
                </div>
              </el-collapse-item>
              <el-collapse-item name="jimeng-ai-api-vid">
                <template #title><span class="ph-tag ph-tag-vid">Video</span> Jimeng AI API (dịch vụ tự dựng)</template>
                <div class="ph-body">
                  <b>Giải thích:</b> cần tự triển khai <code>jimeng-free-api-all</code> hoặc dịch vụ Jimeng tương thích OpenAI khác rồi khởi động (ví dụ <code>http://127.0.0.1:8000</code>). Hệ thống này chỉ chuyển tiếp yêu cầu như client.<br>
                  <b>Base URL:</b> điền địa chỉ gốc dịch vụ của bạn, không có dấu / cuối.<br>
                  <b>API Key:</b> điền giá trị trên web Jimeng <b>Session</b>; nhiều tài khoản dùng <b>dấu phẩy “,”</b> để phân tách, dịch vụ bên kia sẽ luân phiên sử dụng.<br>
                  <b>Đường dẫn mặc định:</b><code>POST /v1/videos/generations</code> (có thể ghi đè ở “Endpoint”). Seedance đa ảnh cần ảnh tham chiếu phân cảnh; phản hồi đồng bộ <code>data[0].url</code>.
                </div>
              </el-collapse-item>
            </el-collapse>
          </div>
          <template #footer>
            <el-button @click="showProtocolHelp = false">Đóng</el-button>
          </template>
        </el-dialog>
        <el-form-item prop="name">
          <template #label>
            <span class="form-label-tip">Tên
              <el-tooltip content="Tên hiển thị của cấu hình để phân biệt trong danh sách, có thể tự tạo sau khi chọn nhà cung cấp." placement="top" popper-class="cfg-tip-popper">
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-input v-model="form.name" placeholder="Ví dụ: OpenAI ảnh và chữ, có thể tự tạo" />
        </el-form-item>
        <el-form-item prop="base_url">
          <template #label>
            <span class="form-label-tip">{{ form.service_type === 'jimeng2_character_auth' ? 'URL cổng' : 'Base URL' }}
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    <template v-if="form.service_type === 'jimeng2_character_auth'">
                      Của cổng kho tư liệu nghiệp vụ Jimeng, <b>địa chỉ gốc</b> (không gồm <code>/api/business/v1</code> đường dẫn). Phải khớp với nơi kho tư liệu triển khai thực tế.
                    </template>
                    <template v-else>
                      Địa chỉ API, tự điền sau khi chọn nhà cung cấp có sẵn, thường không cần sửa.<br>
                      Ví dụ: https://dashscope.aliyuncs.com
                    </template>
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-input
            v-model="form.base_url"
            :placeholder="form.service_type === 'jimeng2_character_auth' ? 'Ví dụ https://your-gateway.com' : 'Tự điền sau khi chọn nhà cung cấp, có thể sửa'"
          />
          <div v-if="(form.base_url || '').includes('api.cloudflare.com')" class="field-tip">
            Thay ACCOUNT_ID bằng Account ID Cloudflare của bạn. API Key là API Token có quyền Workers AI.
          </div>
        </el-form-item>
        <el-form-item prop="api_key">
          <template #label>
            <span class="form-label-tip">{{ form.service_type === 'jimeng2_character_auth' ? 'Token' : 'API Key' }}
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    <template v-if="form.service_type === 'jimeng2_character_auth'">
                      Theo yêu cầu của kho tư liệu, <code>Authorization: Bearer …</code> Token do cổng hoặc phía Jimeng cấp.
                    </template>
                    <template v-else>
                      Khoá xin trên nền tảng AI tương ứng, dùng để xác thực.<br>
                      Tongyi: <b>dashscope.aliyuncs.com</b><br>
                      Volcengine: <b>console.volcengine.com/ark</b>
                    </template>
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <template v-if="form.provider === 'cloudflare' || form.api_protocol === 'cloudflare'">
            <el-input
              v-model="form.api_key"
              type="textarea"
              :autosize="{ minRows: 3, maxRows: 10 }"
              :class="{ 'secret-lines': !showApiKeyLines }"
              spellcheck="false"
              placeholder="Một token, hoặc mỗi dòng một tài khoản: ACCOUNT_ID:TOKEN"
            />
            <div class="field-tip">
              Nhiều tài khoản được dùng luân phiên; tài khoản hết hạn mức hoặc sai token sẽ tự chuyển sang tài khoản kế tiếp.
              <el-button link type="primary" @click="showApiKeyLines = !showApiKeyLines">{{ showApiKeyLines ? 'Ẩn token' : 'Hiện token' }}</el-button>
            </div>
          </template>
          <el-input
            v-else
            v-model="form.api_key"
            type="password"
            :placeholder="form.service_type === 'jimeng2_character_auth' ? 'Bearer Token' : (form.provider === 'jimeng_ai_api' ? 'Session Jimeng, nhiều giá trị cách nhau bằng dấu phẩy “,”' : 'API Key')"
            show-password
          />
        </el-form-item>
        <el-form-item v-if="form.service_type === 'jimeng2_character_auth'">
          <template #label><span class="form-label-tip">Danh sách tư liệu</span></template>
          <div class="jimeng2-assets-actions">
            <el-button type="primary" plain :loading="jimeng2AssetsLoading" @click="openJimeng2MaterialAssetsDialog">
              Liệt kê tư liệu
            </el-button>
            <span class="field-tip jimeng2-assets-tip">
              Gọi cổng
              <code>GET /api/business/v1/assets</code>
              , khớp với
              <a href="https://83zi.com/sd2realperson.html" target="_blank" rel="noopener noreferrer">tài liệu API quản lý tư liệu</a>
              (dùng URL cổng và Token trong biểu mẫu hiện tại, không cần lưu trước).
            </span>
          </div>
        </el-form-item>
        <el-alert
          v-if="form.service_type === 'jimeng2_character_auth'"
          type="info"
          :closable="false"
          show-icon
          style="margin-bottom: 12px"
          title="Dùng cho “Tạo nhân vật → Xác thực SD2” ở trang sáng tác"
          description="Sau khi lưu, hệ thống đọc cổng và Token ở đây để gọi POST /api/business/v1/assets đăng ký ảnh nhân vật; có thể dùng “Liệt kê tư liệu” để kiểm tra trạng thái. Ảnh chính của nhân vật phải là địa chỉ http(s) truy cập được từ internet (kho ảnh hoặc storage.base_url của dịch vụ này)."
        />
        <template v-if="form.service_type === 'video' && form.api_protocol === 'kling_omni'">
          <el-form-item>
            <template #label><span class="form-label-tip">AccessKey</span></template>
            <el-input
              v-model="form.kling_access_key"
              type="password"
              show-password
              placeholder="AccessKey nền tảng mở Kling (đi cặp với SecretKey, có thể không điền API Key ở trên)"
              autocomplete="off"
            />
            <p class="field-tip">
              Quy tắc JWT chính thức xem tại
              <a href="https://klingai.com/document-api/apiReference/commonInfo" target="_blank" rel="noopener noreferrer">commonInfo</a>
              (<a href="https://app.klingai.com/cn/dev/document-api/apiReference/commonInfo" target="_blank" rel="noopener noreferrer">bản tiếng Trung</a>).
              Backend dùng HS256 giống ví dụ chính thức (<code>iss</code>=AccessKey, <code>exp</code>, <code>nbf</code>) để tạo Token.
              Nếu API trả về <code>1000 Authorization signature is invalid</code>: hãy kiểm tra AccessKey/SecretKey không điền ngược, không thừa khoảng trắng; và thử tích “SecretKey là Base64” bên dưới;
              vùng của Base URL (<code>api-beijing.klingai.com</code> / <code>api-singapore.klingai.com</code>) phải trùng với vùng của khoá.
            </p>
          </el-form-item>
          <el-form-item>
            <template #label><span class="form-label-tip">SecretKey</span></template>
            <el-input
              v-model="form.kling_secret_key"
              type="password"
              show-password
              placeholder="SecretKey nền tảng mở Kling"
              autocomplete="off"
            />
            <el-checkbox v-model="form.kling_secret_key_base64" style="margin-top: 8px; display: block">
              SecretKey là chuỗi Base64 (giải mã ra nhị phân rồi dùng để ký; nếu vẫn báo chữ ký không hợp lệ có thể đổi tuỳ chọn này rồi thử lại)
            </el-checkbox>
            <p class="field-tip">
              Tên miền chính thức: <code>POST {base}/v1/videos/omni-video</code>, kiểm tra trạng thái
              <code>GET {base}/v1/videos/omni-video/{taskId}</code>; Fei’er và các trạm trung chuyển khác vẫn là
              <code>/kling/v1/videos/omni-video</code> và
              <code>/kling/v1/images/omni-image/{taskId}</code>. Xem chi tiết tại
              <a href="https://klingai.com/document-api/apiReference/model/OmniVideo" target="_blank" rel="noopener noreferrer">OmniVideo</a>.
            </p>
          </el-form-item>
        </template>
        <!-- Trường riêng cho TTS: ID giọng và MiniMax Group ID -->
        <template v-if="form.service_type === 'tts'">
          <el-form-item>
            <template #label>
              <span class="form-label-tip">ID giọng
                <el-tooltip placement="top" popper-class="cfg-tip-popper">
                  <template #content>
                    <div class="cfg-tip-content">
                      ID giọng dùng để tổng hợp TTS.<br>
                      <b>Giọng MiniMax thường dùng:</b><br>
                      female-shaonv (thiếu nữ), female-chengshu (trưởng thành)<br>
                      male-qingxin (nam trẻ trung), male-zhicheng (nam trí thức)<br>
                      audiobook_female_2 (nữ đọc sách), audiobook_male_1 (nam đọc sách)
                    </div>
                  </template>
                  <el-icon class="tip-icon"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <el-select
              v-model="form.voice_id"
              filterable
              allow-create
              default-first-option
              placeholder="Chọn hoặc nhập ID giọng"
              style="width: 100%"
            >
              <template v-if="form.provider === 'vieneu'">
                <el-option-group v-for="group in VIENEU_VOICES" :key="group.label" :label="group.label">
                  <el-option v-for="name in group.voices" :key="name" :label="name" :value="name" />
                </el-option-group>
              </template>
              <template v-else-if="form.provider !== 'museai'">
              <el-option-group label="Giọng nữ MiniMax">
                <el-option label="female-shaonv (thiếu nữ)" value="female-shaonv" />
                <el-option label="female-chengshu (trưởng thành)" value="female-chengshu" />
                <el-option label="female-tianmei (ngọt ngào)" value="female-tianmei" />
                <el-option label="audiobook_female_2 (đọc sách)" value="audiobook_female_2" />
              </el-option-group>
              <el-option-group label="Giọng nam MiniMax">
                <el-option label="male-qingxin (trẻ trung)" value="male-qingxin" />
                <el-option label="male-zhicheng (trí thức)" value="male-zhicheng" />
                <el-option label="audiobook_male_1 (đọc sách)" value="audiobook_male_1" />
              </el-option-group>
              </template>
            </el-select>
            <p v-if="form.provider === 'vieneu'" class="field-tip">
              Không điền thì dùng giọng Hải Đăng. Ô Base URL là thư mục chứa bộ cài VieNeu (đường dẫn đầy đủ); để “local” thì dùng backend-node/data.
            </p>
            <p v-else-if="form.provider === 'museai'" class="field-tip">
              Không điền thì dùng giọng mặc định của MuseAI. Muốn chọn giọng khác, nhập ID giọng lấy trên museai.vn. Khoá trả theo lượt không dùng được giọng đọc.
            </p>
            <p v-else class="field-tip">MiniMax bắt buộc; không điền thì mặc định female-shaonv.</p>
          </el-form-item>
          <el-form-item v-if="!['vieneu', 'museai'].includes(form.provider)">
            <template #label>
              <span class="form-label-tip">Group ID
                <el-tooltip placement="top" popper-class="cfg-tip-popper">
                  <template #content>
                    <div class="cfg-tip-content">
                      GroupId của tài khoản MiniMax, được gắn vào tham số URL khi gọi API T2A v2.<br>
                      Đăng nhập <b>platform.minimaxi.com</b> → Cài đặt tài khoản → là xem được GroupId.
                    </div>
                  </template>
                  <el-icon class="tip-icon"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <el-input v-model="form.group_id" placeholder="MiniMax GroupId, ví dụ 1234567890" />
            <p class="field-tip">Chỉ MiniMax T2A cần trường này.</p>
          </el-form-item>
        </template>

        <!-- Cấu hình endpoint: video bắt buộc (nhà cung cấp tuỳ chỉnh); ảnh/phân cảnh điền khi dùng proxy hoặc nhà cung cấp đặc biệt -->
        <template v-if="form.service_type !== 'text' && form.service_type !== 'tts' && form.service_type !== 'jimeng2_character_auth'">
          <el-form-item>
            <template #label>
              <span class="form-label-tip">Endpoint gửi tác vụ
                <el-tooltip placement="top" popper-class="cfg-tip-popper">
                  <template #content>
                    <div class="cfg-tip-content">
                      Đường dẫn API, nối sau Base URL.<br>
                      <b>Nhà cung cấp có sẵn</b> (Volcengine / Tongyi / NanoBanana) để trống, hệ thống tự xác định.<br>
                      <b>Nhà cung cấp video tuỳ chỉnh</b> bắt buộc điền, ví dụ /v1/videos/generations<br>
                      <b>Proxy NanoBanana</b> điền đường dẫn proxy, ví dụ /fal-ai/nano-banana
                    </div>
                  </template>
                  <el-icon class="tip-icon"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <el-input v-model="form.endpoint" :placeholder="form.service_type === 'video' ? 'Bắt buộc với nhà cung cấp video tuỳ chỉnh, ví dụ /v1/videos/generations; có sẵn thì để trống' : 'Điền khi dùng proxy hoặc nhà cung cấp đặc biệt, ví dụ /fal-ai/nano-banana; có sẵn thì để trống'" />
          </el-form-item>
          <el-form-item>
            <template #label>
              <span class="form-label-tip">Endpoint truy vấn
                <el-tooltip placement="top" popper-class="cfg-tip-popper">
                  <template #content>
                    <div class="cfg-tip-content">
                      Đường dẫn API truy vấn trạng thái tác vụ,{taskId} sẽ được thay bằng ID tác vụ thực tế.<br>
                      <b>Nhà cung cấp có sẵn</b> Để trống, hệ thống tự xác định.<br>
                      <b>Nhà cung cấp video tuỳ chỉnh</b> Bắt buộc điền, ví dụ /v1/video/tasks/{taskId}<br>
                      <b>Ảnh/NanoBanana</b> Proxy không hỗ trợ thăm dò thì có thể để trống
                    </div>
                  </template>
                  <el-icon class="tip-icon"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <el-input v-model="form.query_endpoint" placeholder="Bắt buộc với nhà cung cấp video tuỳ chỉnh, ví dụ /v1/video/tasks/{taskId}; nhà cung cấp có sẵn để trống" />
          </el-form-item>
        </template>

        <!-- Xem trước địa chỉ API: tự hiện sau khi chọn nhà cung cấp/giao thức để người dùng đối chiếu -->
        <div v-if="endpointPreviewInfo" class="endpoint-preview-box" :class="{ 'ep-box-gemini': endpointPreviewInfo.isGemini }">
          <div class="ep-preview-header">
            <span>📌 Hệ thống sẽ dùng các địa chỉ API sau</span>
            <span v-if="endpointPreviewInfo.isGemini" class="ep-auto-badge ep-badge-gemini">Chế độ cố định Gemini</span>
            <span v-else-if="endpointPreviewInfo.isJimeng2Auth" class="ep-auto-badge">Xác thực nhân vật Jimeng 2</span>
            <span v-else-if="endpointPreviewInfo.isAuto && form.service_type !== 'text'" class="ep-auto-badge">Tự xác định</span>
          </div>
          <div class="ep-row">
            <span class="ep-label">Địa chỉ gửi:</span>
            <code class="ep-url">{{ endpointPreviewInfo.submit }}</code>
          </div>
          <div v-if="endpointPreviewInfo.query" class="ep-row">
            <span class="ep-label">Địa chỉ truy vấn:</span>
            <code class="ep-url">{{ endpointPreviewInfo.query }}</code>
          </div>
          <p v-if="endpointPreviewInfo.isGemini" class="ep-tip ep-tip-warn">
            ⚠️ Endpoint Gemini do hệ thống tạo cố định theo tên mô hình; hai trường “Endpoint gửi tác vụ” và “Endpoint truy vấn” ở trên không có tác dụng với Gemini.
          </p>
          <p v-else-if="endpointPreviewInfo.isJimeng2Auth" class="ep-tip">“Xác thực SD2” của nhân vật sẽ gọi các địa chỉ trên để đăng ký tư liệu (POST tạo, GET truy vấn trạng thái).</p>
          <p v-else class="ep-tip">Trên đây là địa chỉ gọi thực tế do hệ thống xác định (có thể điền tay các trường endpoint ở trên để ghi đè)</p>
        </div>

        <template v-if="form.service_type !== 'jimeng2_character_auth'">
        <el-form-item>
          <template #label>
            <span class="form-label-tip">Danh sách mô hình
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    Các mô hình dùng được của nhà cung cấp này, nhiều mô hình cách nhau bằng dấu phẩy hoặc xuống dòng.<br>
                    Có thể thêm nhanh từ danh sách “Thêm mô hình có sẵn” ở trên, hoặc nhập tay.
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <div class="model-row" style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 8px">
            <el-select
              v-model="presetModelPick"
              placeholder="Thêm mô hình có sẵn"
              clearable
              filterable
              style="width: 220px"
              @change="onPresetModelSelect"
            >
              <el-option v-for="m in availableModels" :key="m" :label="m" :value="m" />
            </el-select>
            <el-button
              plain
              :loading="fetchingRemoteModels"
              :disabled="!form.base_url?.trim()"
              @click="fetchRemoteModels"
            >
              🔄 Lấy mô hình trực tuyến
            </el-button>
          </div>
          <el-input v-model="form.modelText" type="textarea" :rows="2" placeholder="Tự điền sau khi chọn nhà cung cấp, có thể sửa; nhiều mục cách nhau bằng dấu phẩy hoặc xuống dòng" />
        </el-form-item>
        <el-form-item>
          <template #label>
            <span class="form-label-tip">mô hình mặc định
              <el-tooltip content="Khi có nhiều mô hình, đây là mô hình thực sự được gọi để tạo. Nên chọn mô hình phản hồi nhanh, chất lượng tốt." placement="top" popper-class="cfg-tip-popper">
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-select
            v-model="form.default_model"
            :placeholder="formModelList.length ? 'Chọn một mô hình trong danh sách trên làm mặc định khi tạo' : 'Vui lòng điền danh sách mô hình ở trên trước'"
            clearable
            style="width: 100%"
          >
            <el-option v-for="m in formModelList" :key="m" :label="m" :value="m" />
          </el-select>
          <p class="field-tip">Khi cấu hình này được chọn làm “mặc định”, việc tạo truyện/ảnh/video sẽ dùng mô hình chỉ định ở đây.</p>
        </el-form-item>
        <el-form-item v-if="isDeepSeekOfficialForm">
          <template #label>
            <span class="form-label-tip">Chế độ suy luận
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    Mô hình chính thức DeepSeek V4 dùng tham số thinking để điều khiển chế độ suy luận.<br>
                    Tắt suy luận tương ứng deepseek-chat cũ; bật tương ứng deepseek-reasoner cũ.
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <div class="deepseek-settings">
            <el-radio-group v-model="form.deepseek_thinking">
              <el-radio-button label="disabled">Tắt suy luận</el-radio-button>
              <el-radio-button label="enabled">Bật suy luận</el-radio-button>
            </el-radio-group>
            <el-select
              v-if="form.deepseek_thinking === 'enabled'"
              v-model="form.deepseek_reasoning_effort"
              style="width: 140px"
            >
              <el-option label="high" value="high" />
              <el-option label="max" value="max" />
            </el-select>
          </div>
          <p class="field-tip">Tên mô hình cũ chính thức sẽ ngừng ngày 2026-07-24; cấu hình mới nên dùng deepseek-v4-flash hoặc deepseek-v4-pro.</p>
        </el-form-item>
        </template>
        <el-form-item>
          <template #label>
            <span class="form-label-tip">Độ ưu tiên
              <el-tooltip content="Khi một loại dịch vụ có nhiều cấu hình, số càng lớn càng được gọi trước. Mặc định 0, thường đặt 10 là đủ." placement="top" popper-class="cfg-tip-popper">
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-input-number v-model="form.priority" :min="0" :max="999" />
        </el-form-item>
        <el-form-item>
          <template #label>
            <span class="form-label-tip">Đặt làm mặc định
              <el-tooltip placement="top" popper-class="cfg-tip-popper">
                <template #content>
                  <div class="cfg-tip-content">
                    Mỗi loại dịch vụ chỉ có một cấu hình “mặc định”.<br>
                    Khi tạo, hệ thống ưu tiên dùng cấu hình mặc định; nên đặt ít nhất một mặc định cho mỗi loại.
                  </div>
                </template>
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </span>
          </template>
          <el-switch v-model="form.is_default" />
        </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">{{ isPlanSelected ? 'Về cấu hình' : 'Huỷ' }}</el-button>
        <el-button v-if="!isPlanSelected" type="primary" :loading="saving" :disabled="isCodexImageSelected && !codexImageReady" @click="submit">Lưu cấu hình</el-button>
      </template>
    </el-dialog>

    <!-- Xác thực nhân vật Jimeng 2: danh sách tư liệu -->
    <el-dialog
      v-model="jimeng2AssetsDialogVisible"
      title="Danh sách kho tư liệu (GET /api/business/v1/assets)"
      width="min(720px, 94vw)"
      class="jimeng2-assets-dialog"
      destroy-on-close
      @closed="onJimeng2AssetsDialogClosed"
    >
      <p class="field-tip" style="margin-top: 0">
        Tài liệu:
        <a href="https://83zi.com/sd2realperson.html" target="_blank" rel="noopener noreferrer">API quản lý tư liệu SilvaMux</a>
        ; chỉ <code>status=active</code> tư liệu ở trạng thái này mới dùng được cho tham chiếu video Seedance 2.0.
      </p>
      <el-table v-loading="jimeng2AssetsLoading" :data="jimeng2AssetsRows" stripe max-height="420" empty-text="Chưa có dữ liệu hoặc chưa tải">
        <el-table-column prop="id" label="ID tư liệu" min-width="120" show-overflow-tooltip />
        <el-table-column prop="name" label="Tên" width="100" show-overflow-tooltip />
        <el-table-column prop="asset_type" label="Loại" width="88" />
        <el-table-column prop="status" label="Trạng thái" width="96">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : row.status === 'failed' ? 'danger' : 'info'" size="small">
              {{ row.status || '—' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="asset_url" label="asset_url" min-width="160" show-overflow-tooltip />
        <el-table-column prop="url" label="URL gốc" min-width="120" show-overflow-tooltip />
        <el-table-column prop="created_at" label="Thời gian tạo" width="160" show-overflow-tooltip />
      </el-table>
      <div v-if="jimeng2AssetsHasMore" style="margin-top: 12px; text-align: center">
        <el-button :loading="jimeng2AssetsLoading" @click="loadMoreJimeng2MaterialAssets">Tải thêm</el-button>
      </div>
      <template #footer>
        <el-button @click="jimeng2AssetsDialogVisible = false">Đóng</el-button>
      </template>
    </el-dialog>

    <!-- Kiểm tra kết nối -->
    <el-dialog v-model="testVisible" title="Kiểm tra kết nối" width="420px">
      <p v-if="testResult === null">Đang kiểm tra…</p>
      <template v-else-if="testResult">
        <el-alert
          v-if="testProvider === 'local_image'"
          type="success"
          title="Kết nối thành công"
          description="Máy đã có ffmpeg, dựng được video từ ảnh. Không cần API key, không tốn phí."
          show-icon
          :closable="false"
        />
        <el-alert
          v-else-if="testServiceType === 'image' || testServiceType === 'storyboard_image' || testServiceType === 'video'"
          type="success"
          title="Kết nối thành công"
          description="API Key hợp lệ, mạng đã thông. Lưu ý: kiểm tra chỉ xác minh Key, không tạo ảnh/video thật; sai tên mô hình, tài khoản chưa mở tính năng hoặc hết hạn mức thì khi tạo vẫn có thể lỗi."
          show-icon
          :closable="false"
        />
        <el-alert
          v-else
          type="success"
          title="Kết nối thành công"
          description="API tạo văn bản đã phản hồi bình thường."
          show-icon
          :closable="false"
        />
      </template>
      <el-alert v-else type="error" :title="testError || 'Kết nối thất bại'" show-icon :closable="false" />
      <template #footer>
        <el-button @click="testVisible = false">Đóng</el-button>
      </template>
    </el-dialog>

    <!-- Đổi Key một chạm (chế độ khoá) -->
    <el-dialog v-model="bulkKeyVisible" title="Đổi Key một chạm" width="440px" :close-on-click-modal="false">
      <el-alert
        type="warning"
        :closable="false"
        style="margin-bottom: 16px"
        title="Thao tác này thay API Key của mọi cấu hình, hãy chắc chắn Key mới dùng được trước khi gửi."
        show-icon
      />
      <el-form label-position="top">
        <el-form-item label="API Key mới">
          <el-input
            v-model="bulkKeyInput"
            type="password"
            show-password
            placeholder="Dán API Key mới"
            clearable
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="bulkKeyVisible = false">Huỷ</el-button>
        <el-button type="primary" :loading="bulkKeySaving" :disabled="!bulkKeyInput.trim()" @click="submitBulkKey">Xác nhận thay</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { VIENEU_VOICES } from '@/utils/vieneuVoices'
import { aiSlots, planToActivate } from '@/utils/aiSlots'
import { canUseUniversalOmniVideoApi } from '@/utils/videoOmniSupport'
import { ref, computed, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { QuestionFilled, Key } from '@element-plus/icons-vue'
import { aiAPI } from '@/api/ai'
import { chatgptAPI } from '@/api/chatgpt'
import ChatGPTPlan from '@/components/ChatGPTPlan.vue'
import ParallelSlot from '@/components/ParallelSlot.vue'
import ReefKeySlot from '@/components/ReefKeySlot.vue'
import ClaudeConnection from '@/components/ClaudeConnection.vue'

const props = defineProps({
  startChatgpt: Boolean,
})

const loading = ref(false)
const list = ref([])
const chatgptStatus = ref({})
const textProviderStatus = ref({})
const switchingSource = ref(false)
const checkingCodexImage = ref(false)
const codexImageReady = ref(false)
const codexImageError = ref('')
const draftClaudeModel = ref('')
const chatgptModels = ref([])
const vendorLock = ref({ enabled: false, config_file: '' })
const dialogVisible = ref(false)
const editingId = ref(null)
const saving = ref(false)
const showProtocolHelp = ref(false)
const bulkKeyVisible = ref(false)
const bulkKeyInput = ref('')
const bulkKeySaving = ref(false)
const jimeng2AssetsDialogVisible = ref(false)
const jimeng2AssetsLoading = ref(false)
const jimeng2AssetsRows = ref([])
const jimeng2AssetsHasMore = ref(false)
const jimeng2AssetsNextCursor = ref(null)
const formRef = ref(null)
const form = ref({
  service_type: 'text',
  name: '',
  provider: '',
  api_protocol: '',
  base_url: '',
  api_key: '',
  endpoint: '',
  query_endpoint: '',
  modelText: '',
  default_model: '',
  deepseek_thinking: 'disabled',
  deepseek_reasoning_effort: 'high',
  priority: 0,
  is_default: false,
  // Xác nhận cấu hình video này hỗ trợ đa ảnh tham chiếu ở chế độ toàn năng (lưu ở settings.supports_universal_omni)
  supports_universal_omni: false,
  // AK/SK chính thức Kling Omni (lưu ở settings, backend tạo JWT)
  kling_access_key: '',
  kling_secret_key: '',
  kling_secret_key_base64: false,
  // Trường riêng cho TTS
  voice_id: '',
  group_id: '',
})
const presetModelPick = ref('')
const fetchingRemoteModels = ref(false)

const formModelList = computed(() => parseModelText(form.value.modelText))

/** Mô hình mặc định được nhận là hỗ trợ nhiều ảnh tham chiếu mà không cần xác nhận tay */
const omniAutoSupported = computed(() => canUseUniversalOmniVideoApi({
  provider: form.value.provider,
  api_protocol: form.value.api_protocol,
  default_model: form.value.default_model,
  model: formModelList.value,
}))

// Bảo đảm danh sách “mặc định khi tạo” có lựa chọn và giá trị đang chọn nằm trong danh sách, nếu không sẽ không hiện hoặc sửa không có tác dụng
watch(
  () => [formModelList.value, form.value.default_model],
  () => {
    const list = formModelList.value
    if (list.length === 0) return
    const current = form.value.default_model
    if (!current || !list.includes(current)) {
      form.value.default_model = list[0] || ''
    }
  },
  { immediate: true }
)

function onPresetModelSelect(value) {
  if (!value) return
  const listParsed = parseModelText(form.value.modelText)
  if (listParsed.includes(value)) {
    presetModelPick.value = ''
    return
  }
  const append = listParsed.length ? '\n' + value : value
  form.value.modelText = (form.value.modelText || '').trim() + append
  presetModelPick.value = ''
}

async function fetchRemoteModels() {
  if (!form.value.base_url?.trim()) {
    ElMessage.warning('Vui lòng điền Base URL trước')
    return
  }
  fetchingRemoteModels.value = true
  try {
    const res = await aiAPI.fetchModels({
      provider: form.value.provider,
      api_protocol: form.value.api_protocol,
      base_url: form.value.base_url.trim(),
      api_key: form.value.api_key || '',
      service_type: form.value.service_type,
    })
    const models = Array.isArray(res?.models) ? res.models : []
    if (!models.length) {
      ElMessage.warning('Không lấy được mô hình nào, hãy kiểm tra Base URL hoặc API Key')
      return
    }
    form.value.modelText = models.join('\n')
    if (!form.value.default_model || !models.includes(form.value.default_model)) {
      form.value.default_model = models[0]
    }
    ElMessage.success(`Đã đồng bộ ${models.length} mô hình trực tuyến dùng được`)
  } catch (_) {
    /* interceptor của request đã báo lỗi */
  } finally {
    fetchingRemoteModels.value = false
  }
}
const rules = computed(() => ({
  service_type: [{ required: true, message: 'Vui lòng chọn loại dịch vụ', trigger: 'change' }],
  name: [{ required: true, message: 'Vui lòng nhập tên', trigger: 'blur' }],
  provider: [{ required: true, message: 'Vui lòng chọn hoặc nhập nhà cung cấp', trigger: 'change' }],
  base_url: [{ required: true, message: 'Vui lòng nhập Base URL', trigger: 'blur' }],
  api_key: [
    {
      validator: (_rule, v, cb) => {
        const st = form.value.service_type
        if (st === 'jimeng2_character_auth') {
          if (v != null && String(v).trim()) return cb()
          return cb(new Error('Vui lòng điền Token'))
        }
        const proto = form.value.api_protocol
        const ak = (form.value.kling_access_key || '').trim()
        const sk = (form.value.kling_secret_key || '').trim()
        if (st === 'video' && proto === 'kling_omni' && ak && sk) return cb()
        if (v != null && String(v).trim()) return cb()
        cb(new Error('Vui lòng nhập API Key, hoặc dùng AccessKey + SecretKey chính thức (khi đó không cần API Key)'))
      },
      trigger: 'blur',
    },
  ],
}))
const testVisible = ref(false)
const testResult = ref(null)
const testProvider = ref('')
const testServiceType = ref('')
const testError = ref('')

/** Nhà cung cấp và model có sẵn (giống frontend tham chiếu) */
const providerConfigs = {
  text: [
    { id: 'openai', name: 'OpenAI', models: ['gpt-4o', 'gpt-4', 'gpt-3.5-turbo'] },
    { id: 'volcengine', name: 'Volcengine', models: ['deepseek-v4-flash-ga-260731', 'deepseek-v4-1-flash-260910', 'doubao-seed-2-1-lite-260915'] },
    // { id: 'chatfire', name: 'Chatfire', models: ['gemini-3-flash-preview', 'claude-sonnet-4-5-20250929', 'doubao-seed-1-8-251228'] },
    { id: 'gemini', name: 'Google Gemini', models: ['gemini-2.5-pro', 'gemini-3-flash-preview'] },
    { id: 'deepseek', name: 'DeepSeek', models: ['deepseek-v4-flash', 'deepseek-v4-pro'] },
    { id: 'qwen', name: 'Tongyi Qianwen', models: ['qwen-plus', 'qwen3.6-plus', 'qwen-flash'] },
    { id: 'agnes', name: 'Agnes AI', models: ['agnes-3.0-flash', 'agnes-2.5-flash', 'agnes-2.5-pro', 'agnes-2.0-flash'] },
    { id: 'museai', name: 'MuseAI (museai.vn)', models: ['muse-spark'] },
    { id: 'frontie', name: 'Frontie (frontie.stream)', models: ['deepseek/deepseek-v4.1-flash-economy', 'google/gemini-3.8-flash'] },
    { id: 'openrouter', name: 'OpenRouter', models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4', 'deepseek/deepseek-chat', 'google/gemini-2.5-flash'] },
    { id: 'wanyou', name: 'Wanyou API (lxmone.xyz)', models: ['deepseek-v4.1-flash', 'qwen3.8-max', 'glm-5.3', 'kimi-k3.1-pro', 'claude-sonnet-5-5'] }
  ],
  image: [
    { id: 'codex_imagegen', name: 'Codex ImageGen (ChatGPT Plus)', models: ['codex-imagegen'] },
    { id: 'volcengine', name: 'Volcengine', models: ['doubao-seedream-5-0-flash-260915', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-4-5-251128'] },
    { id: 'kling', name: 'Kling', models: ['kling-image', 'kling-omni-image'] },
    { id: 'nano_banana', name: 'NanoBanana', models: ['nano-banana-2', 'nano-banana-pro', 'nano-banana'] },
    // { id: 'chatfire', name: 'Chatfire', models: ['nano-banana-pro', 'doubao-seedream-4-5-251128', 'qwen-image'] },
    { id: 'gemini', name: 'Google Gemini', models: ['gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview', 'gemini-3.1-flash-image-preview', 'gemini-3-pro-image-preview'] },
    { id: 'openai', name: 'OpenAI', models: ['dall-e-3', 'dall-e-2'] },
    { id: 'dashscope', name: 'Tongyi Wanxiang', models: ['wan2.6-image', 'qwen-image-edit-plus-2026-01-09', 'qwen-image-edit-plus', 'qwen-image-edit-max'] },
    { id: 'qwen_image', name: 'Tongyi Qianwen', models: ['qwen-image-3.0', 'qwen-image-3.0-pro'] },
    { id: 'agnes', name: 'Agnes AI', models: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash', 'agnes-image-2.0-flash'] },
    { id: 'museai', name: 'MuseAI (museai.vn)', models: ['muse-image-native'] },
    { id: 'frontie', name: 'Frontie (frontie.stream)', models: ['google/gemini-3.1-flash-image', 'google/gemini-3-pro-image', 'openai/gpt-image-2', 'openai/gpt-image-2-economy', 'x-ai/grok-imagine-image-2.0'] },
    { id: 'pixelrouter', name: 'Pixel Router', models: ['bytedance/seedream-5-5', 'auto'] },
    { id: 'cloudflare', name: 'Cloudflare Workers AI (miễn phí theo ngày)', models: ['@cf/black-forest-labs/flux-2-klein-4b', '@cf/black-forest-labs/flux-1-schnell', '@cf/black-forest-labs/flux-2-klein-9b'] },
    { id: 'openrouter', name: 'OpenRouter', models: ['black-forest-labs/flux-3-image-klein', 'black-forest-labs/flux.2-klein-4b', 'google/gemini-3.1-flash-image-preview', 'bytedance-seed/seedream-5-0-lite'] },
    { id: 'wanyou', name: 'Wanyou API (lxmone.xyz)', models: ['gpt-image-2', 'gpt-image-2.6', 'seedream-5.0-pro', 'nano-banana-3', 'nana-banana-2.1'] }
  ],
  storyboard_image: [
    { id: 'codex_imagegen', name: 'Codex ImageGen (ChatGPT Plus)', models: ['codex-imagegen'] },
    { id: 'dashscope', name: 'Tongyi Wanxiang', models: ['wan2.6-image', 'qwen-image-edit-plus-2026-01-09', 'qwen-image-edit-plus', 'qwen-image-edit-max'] },
    { id: 'volcengine', name: 'Volcengine', models: ['doubao-seedream-5-0-flash-260915', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-4-5-251128'] },
    { id: 'kling', name: 'Kling', models: ['kling-image', 'kling-omni-image'] },
    { id: 'nano_banana', name: 'NanoBanana', models: ['nano-banana-2', 'nano-banana-pro', 'nano-banana'] },
    // { id: 'chatfire', name: 'Chatfire', models: ['nano-banana-pro', 'doubao-seedream-4-5-251128', 'qwen-image'] },
    { id: 'gemini', name: 'Google Gemini', models: ['gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview', 'gemini-3.1-flash-image-preview', 'gemini-3-pro-image-preview'] },
    { id: 'openai', name: 'OpenAI', models: ['dall-e-3', 'dall-e-2'] },
    { id: 'agnes', name: 'Agnes AI', models: ['agnes-image-2.5-flash', 'agnes-image-2.1-flash', 'agnes-image-2.0-flash'] },
    { id: 'museai', name: 'MuseAI (museai.vn)', models: ['muse-image-native'] },
    { id: 'frontie', name: 'Frontie (frontie.stream)', models: ['google/gemini-3.1-flash-image', 'google/gemini-3-pro-image', 'openai/gpt-image-2', 'openai/gpt-image-2-economy', 'x-ai/grok-imagine-image-2.0'] },
    { id: 'pixelrouter', name: 'Pixel Router', models: ['bytedance/seedream-5-5', 'auto'] },
    { id: 'cloudflare', name: 'Cloudflare Workers AI (miễn phí theo ngày)', models: ['@cf/black-forest-labs/flux-2-klein-4b', '@cf/black-forest-labs/flux-1-schnell', '@cf/black-forest-labs/flux-2-klein-9b'] },
    { id: 'openrouter', name: 'OpenRouter', models: ['black-forest-labs/flux-3-image-klein', 'black-forest-labs/flux.2-klein-4b', 'google/gemini-3.1-flash-image-preview', 'bytedance-seed/seedream-5-0-lite'] },
    { id: 'wanyou', name: 'Wanyou API (lxmone.xyz)', models: ['gpt-image-2', 'gpt-image-2.6', 'seedream-5.0-pro', 'nano-banana-3', 'nana-banana-2.1'] }
  ],
  video: [
    { id: 'local_image', name: 'Video từ ảnh (miễn phí, chạy trên máy)', models: ['image-motion'] },
    {
      id: 'cheap_seedance2',
      name: 'Seedance2 giá rẻ',
      models: ['mb-minimax-h3-f-fast-480p', 'doubao-seedance-2-0-mini-480p', 'wb-seedance-2-fast', 'seedance2.5-full-480p', 'mb-seedance2.5-480p', 'yk-seedance-mini', 'yk-seedance2.0-fast', 'yk-seedance2.0'],
    },
    { id: 'klingai', name: 'Kling Omni chính thức (api-beijing.klingai.com)', models: ['kling-video-o1', 'kling-v3-omni'] },
    { id: 'ffir', name: 'Fei’er API / Kling Omni-Video (ffir.cn)', models: ['kling-video-o1', 'kling-v3-omni'] },
    { id: 'kling', name: 'Kling', models: ['kling-omni-video', 'kling-video', 'kling-motion-control'] },
    { id: 'vidu', name: 'Vidu', models: ['viduq2', 'viduq2-pro', 'viduq2-turbo', 'viduq3-pro'] },
    { id: 'volces', name: 'Volcengine', models: ['doubao-seedance-2-0-fast-260128', 'doubao-seedance-2-0-260128', 'doubao-seedance-2-5-260628', 'doubao-seedance-1-0-pro-250528', 'doubao-seedance-1-0-pro-fast-251015'] },
    // { id: 'chatfire', name: 'Chatfire', models: ['doubao-seedance-1-5-pro-251215', 'doubao-seedance-1-0-lite-i2v-250428', 'doubao-seedance-1-0-lite-t2v-250428', 'doubao-seedance-1-0-pro-250528', 'doubao-seedance-1-0-pro-fast-251015', 'sora-2', 'sora-2-pro'] },
    { id: 'minimax_h3', name: 'MiniMax H3', models: ['MiniMax-H3'] },
    { id: 'minimax', name: 'MiniMax Hailuo', models: ['MiniMax-Hailuo-2.3', 'MiniMax-Hailuo-2.3-Fast', 'MiniMax-Hailuo-02'] },
    { id: 'gemini', name: 'Google Gemini (Veo)', models: ['veo-3.1-generate-preview', 'veo-3.0-generate-preview', 'veo-3.0-fast-generate-preview'] },
    { id: 'dashscope', name: 'Tongyi Wanxiang', models: ['wan2.6-r2v-flash', 'wan2.6-t2v', 'wan2.2-kf2v-flash', 'wan2.6-i2v-flash', 'wanx2.1-vace-plus'] },
    {
      id: 'jimeng_ai_api',
      name: 'Jimeng AI API (API Jimeng miễn phí tự dựng)',
      models: [
        'jimeng-video-seedance-2.0',
        'seedance-2.0',
        'jimeng-video-seedance-2.0-fast',
        'jimeng-video-3.0',
        'jimeng-video-3.0-pro',
        'jimeng-video-3.5-pro',
      ],
    },
    { id: 'openai', name: 'OpenAI', models: ['sora-2', 'sora-2-pro'] },
    { id: 'xai', name: 'xAI Grok Imagine', models: ['grok-imagine-video'] },
    { id: 'agnes', name: 'Agnes AI', models: ['agnes-video-2.5-flash', 'agnes-video-2.5', 'agnes-video-v2.0'] },
    { id: 'museai', name: 'MuseAI (museai.vn)', models: ['muse-video-10s', 'muse-video-2'] },
    { id: 'frontie', name: 'Frontie (frontie.stream)', models: ['meta/muse-video-2-economy', 'meta/muse-video-2', 'google/gemini-omni-1.2-flash-standard', 'x-ai/grok-imagine-video-1.5-standard', 'google/veo-3.1-lite', 'klingai/kling-4.0'] },
    { id: 'pixelrouter', name: 'Pixel Router', models: ['meta/muse-video-2', 'auto'] },
    { id: 'openrouter', name: 'OpenRouter', models: ['x-ai/grok-imagine-video-1.5-lite', 'x-ai/grok-imagine-video-1.5', 'google/veo-3.1-lite'] },
    { id: 'wanyou', name: 'Wanyou API (lxmone.xyz)', models: ['seedance2.5-720s', 'seedance2.5-480s', 'seedance-2.0', 'seedance-2.0-fast', 'seedance-2.0-mini', 'sd2.0-720p', 'wan3.0-video', 'minimax-h3-8s', 'minimax-h3-15s', 'minimax-h3-30s'] },
  ],
  tts: [
    { id: 'minimax', name: 'MiniMax T2A', models: ['speech-02-hd', 'speech-02-turbo'] },
    { id: 'openrouter', name: 'OpenRouter', models: ['hexgrad/kokoro-82m', 'openai/gpt-audio-mini'] },
    { id: 'museai', name: 'MuseAI (giọng Việt, museai.vn)', models: ['muse-tts-1'] },
    { id: 'vieneu', name: 'VieNeu (giọng Việt chạy trên máy, miễn phí)', models: ['vieneu-v3-turbo'] },
  ],
  jimeng2_character_auth: [
    { id: 'jimeng_material_api', name: 'API tư liệu nghiệp vụ Jimeng (/api/business/v1)', models: ['-'] },
  ],
}

/** id nhà cung cấp → chuẩn giao tiếp mặc định (api_protocol) */
const providerProtocolMap = {
  codex_imagegen: 'codex_imagegen',
  // image / storyboard_image
  volcengine: 'volcengine',
  volces: 'volcengine',
  volc: 'volcengine',
  nano_banana: 'nano_banana',
  dashscope: 'dashscope',
  qwen_image: 'dashscope',
  gemini: 'gemini',
  google: 'gemini',
  kling: 'kling',
  ffir: 'kling_omni',
  klingai: 'kling_omni',
  // video
  vidu: 'vidu',
  xai: 'xai',
  grok: 'xai',
  minimax: 'openai',
  minimax_h3: 'minimax_h3',
  openai: 'openai',
  cheap_seedance2: 'sora',
  chatfire: 'openai',
  qwen: 'openai',
  deepseek: 'openai',
  agnes: 'openai',
  pixelrouter: 'pixelrouter',
  museai: 'museai',
  frontie: 'frontie',
  openrouter: 'openrouter',
  cloudflare: 'cloudflare',
  wanyou: 'wanyou',
  jimeng_ai_api: 'jimeng_ai_api',
  jimeng_material_api: '',
}

/** id nhà cung cấp → Base URL mặc định (khớp AIConfigDialog 757-775 của frontend tham chiếu) */
function getBaseUrlForProvider(provider) {
  if (provider === 'codex_imagegen') return 'codex://local'
  if (!provider) return ''
  const p = String(provider).toLowerCase()
  if (p === 'gemini' || p === 'google') return 'https://generativelanguage.googleapis.com'
  if (p === 'minimax_h3') return 'https://api.minimaxi.com'
  if (p === 'minimax') return 'https://api.minimaxi.com/v1'
  if (p === 'volces' || p === 'volcengine') return 'https://ark.cn-beijing.volces.com/api/v3'
  if (p === 'openai') return 'https://api.openai.com/v1'
  if (p === 'cheap_seedance2') return 'https://workbench.ohmybb.xyz/api/openai'
  if (p === 'deepseek') return 'https://api.deepseek.com'
  if (p === 'dashscope') return 'https://dashscope.aliyuncs.com'
  if (p === 'qwen_image') return 'https://dashscope.aliyuncs.com'
  if (p === 'qwen') return 'https://dashscope.aliyuncs.com/compatible-mode/v1'
  if (p === 'nano_banana') return 'https://api.nanobananaapi.ai'
  if (p === 'vidu') return 'https://api.vidu.cn'
  if (p === 'kling') return 'https://api.klingai.com'
  if (p === 'klingai') return 'https://api-beijing.klingai.com'
  if (p === 'ffir') return 'https://ffir.cn'
  if (p === 'jimeng_ai_api') return 'http://127.0.0.1:8000'
  if (p === 'jimeng_material_api') return 'https://silvamux.tingyutech.com'
  if (p === 'xai' || p === 'grok') return 'https://api.x.ai'
  if (p === 'agnes') return 'https://apihub.agnes-ai.com/v1'
  if (p === 'pixelrouter') return 'https://pixelrouter.ai/v1'
  if (p === 'museai') return 'https://museai.vn/v1'
  if (p === 'frontie') return 'https://media.frontie.stream/v1'
  if (p === 'openrouter') return 'https://openrouter.ai/api/v1'
  if (p === 'cloudflare') return 'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai'
  if (p === 'vieneu' || p === 'local_image') return 'local'
  if (p === 'wanyou') return 'https://lxmone.xyz/v1'
  return 'https://api.chatfire.site/v1'
}

const CUSTOM_PROVIDER_SENTINEL = '__custom__'
const CHATGPT_PROVIDER = '__chatgpt_plan__'
const CLAUDE_PROVIDER = '__claude_plan__'
const planRows = computed(() => {
  const { source, claude } = textProviderStatus.value
  const chatgpt = chatgptStatus.value
  const selected = source || (chatgpt.enabled ? 'chatgpt' : 'api')
  const plans = []
  const chatgptModel = chatgpt.model || chatgptModels.value[0]?.slug || ''
  if (chatgpt.enabled || chatgpt.registered) {
    plans.push({
      id: CHATGPT_PROVIDER,
      planSource: 'chatgpt',
      name: 'Gói ChatGPT',
      provider: 'OpenAI',
      base_url: '—',
      default_model: chatgpt.model || (chatgpt.connected ? 'Tự động' : ''),
      service_type: 'text',
      is_default: selected === 'chatgpt',
      connected: chatgpt.connected,
      models: chatgptModels.value,
      savedModel: chatgptModel,
      draftModel: chatgptModel,
      connectionLabel: chatgpt.connected ? 'Đã kết nối' : (chatgpt.enabled ? 'Cần kết nối lại' : 'Chưa kết nối'),
    })
  }
  if (claude?.enabled || claude?.connected) {
    plans.push({
      id: CLAUDE_PROVIDER,
      planSource: 'claude',
      name: 'Gói Claude',
      provider: 'Anthropic',
      base_url: '—',
      default_model: claude?.model,
      service_type: 'text',
      is_default: selected === 'claude',
      connected: claude?.connected,
      models: claude?.models || [],
      savedModel: claude?.model || '',
      draftModel: draftClaudeModel.value,
      connectionLabel: claude?.connected ? 'Đã kết nối' : (claude?.enabled ? 'Cần kết nối lại' : 'Chưa kết nối'),
    })
  }
  return plans
})
const activePlan = computed(() => planRows.value.find((plan) => plan.is_default))
const displayRows = computed(() => [
  ...planRows.value,
  ...(activePlan.value
    ? list.value.map((row) => (row.service_type === 'text' ? { ...row, is_default: false } : row))
    : list.value),
])
const slots = computed(() => aiSlots(displayRows.value, textProviderStatus.value.source))
const isChatGPTSelected = computed(() => form.value.service_type === 'text' && form.value.provider === CHATGPT_PROVIDER)
const isClaudeSelected = computed(() => form.value.service_type === 'text' && form.value.provider === CLAUDE_PROVIDER)
const isPlanSelected = computed(() => isChatGPTSelected.value || isClaudeSelected.value)
// Đăng nhập gói xong là dùng được ngay, không bắt người dùng tự tìm chỗ chọn nguồn.
watch(() => dialogVisible.value && isPlanSelected.value && planToActivate(
  displayRows.value, textProviderStatus.value.source, isClaudeSelected.value ? 'claude' : 'chatgpt',
)?.id, async (id) => {
  if (!id) return
  const plan = planRows.value.find((row) => row.id === id)
  await useRow(plan)
  if (activePlan.value?.id === id) ElMessage.success('Đang dùng ' + plan.name + ' để viết kịch bản')
})
const isCodexImageSelected = computed(() => (
  form.value.provider === 'codex_imagegen' && ['image', 'storyboard_image'].includes(form.value.service_type)
))
watch(() => dialogVisible.value && isCodexImageSelected.value, (visible) => {
  if (visible) checkCodexImage()
})

function parseSettings(settings) {
  if (!settings) return {}
  if (typeof settings === 'object') return settings
  try {
    const parsed = JSON.parse(settings)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (_) {
    return {}
  }
}

function isDeepSeekOfficial(provider, baseUrl) {
  const p = String(provider || '').trim().toLowerCase()
  const base = String(baseUrl || '').trim().toLowerCase()
  return p === 'deepseek' || base.includes('api.deepseek.com')
}

function resolveDeepSeekFormSettings(row) {
  const s = parseSettings(row?.settings)
  const nested = s.deepseek && typeof s.deepseek === 'object' ? s.deepseek : {}
  let thinking = s.deepseek_thinking || s.thinking || nested.thinking || nested.type || ''
  const model = String(row?.default_model || '').toLowerCase()
  if (!thinking && model === 'deepseek-chat') thinking = 'disabled'
  if (!thinking && model === 'deepseek-reasoner') thinking = 'enabled'
  if (thinking !== 'enabled' && thinking !== 'disabled') thinking = 'disabled'

  let effort = s.deepseek_reasoning_effort || s.reasoning_effort || nested.reasoning_effort || nested.effort || 'high'
  effort = String(effort).toLowerCase() === 'max' ? 'max' : 'high'
  return { thinking, effort }
}

const isDeepSeekOfficialForm = computed(() => (
  form.value.service_type === 'text'
  && isDeepSeekOfficial(form.value.provider, form.value.base_url)
))

/** Danh sách nhà cung cấp có sẵn theo loại dịch vụ hiện tại (khi sửa, nếu provider không có trong danh sách thì bổ sung; cuối danh sách luôn có mục tuỳ chỉnh) */
const availableProviderOptions = computed(() => {
  const st = form.value.service_type || 'text'
  const listByType = providerConfigs[st] || []
  const current = form.value.provider
  let result = [...listByType]
  if (st === 'text' && !editingId.value) {
    result.unshift(
      { id: CHATGPT_PROVIDER, name: 'Gói ChatGPT (đăng nhập)' },
      { id: CLAUDE_PROVIDER, name: 'Gói Claude (đăng nhập)' },
    )
  }
  if (editingId.value && current && current !== CUSTOM_PROVIDER_SENTINEL && !listByType.some((p) => p.id === current)) {
    result = [{ id: current, name: current + ' (hiện tại)', models: [] }, ...result]
  }
  result.push({ id: CUSTOM_PROVIDER_SENTINEL, name: '✏️ Tuỳ chỉnh (nhập thẳng tên nhà cung cấp)', models: [] })
  return result
})

/** Danh sách model có sẵn của nhà cung cấp hiện tại (dùng để thêm model) */
const availableModels = computed(() => {
  const st = form.value.service_type
  const provider = form.value.provider
  if (!st || !provider) return []
  const p = (providerConfigs[st] || []).find((x) => x.id === provider)
  return p?.models || []
})

/** Suy ra địa chỉ API sẽ dùng theo nhà cung cấp/giao thức/base_url hiện tại để người dùng đối chiếu */
const endpointPreviewInfo = computed(() => {
  const { provider, api_protocol, base_url, service_type, endpoint, query_endpoint } = form.value
  const p = String(provider || '').toLowerCase()
  const proto = api_protocol || providerProtocolMap[p] || ''
  const base = (base_url || '').replace(/\/$/, '')

  if (service_type === 'jimeng2_character_auth') {
    const root = base || '(vui lòng điền URL cổng)'
    const hasReal = !root.startsWith('(')
    return {
      submit: `${root}/api/business/v1/assets`,
      query: hasReal ? `${root}/api/business/v1/assets/{assetId}` : null,
      isAuto: true,
      isJimeng2Auth: true,
    }
  }

  if (!base && !proto && !p) return null
  if (p === 'vieneu' || p === 'local_image') return null // chạy trên máy, không gọi địa chỉ API nào

  let submitPath = '', queryPath = ''

  if (service_type === 'text') {
    submitPath = '/chat/completions'
  } else if (service_type === 'tts') {
    if (p === 'minimax') {
      submitPath = '/t2a_v2?GroupId={group_id}'
    } else if (p === 'openrouter' || proto === 'openrouter' || p === 'museai') {
      submitPath = endpoint || '/audio/speech'
    } else {
      submitPath = endpoint || '/tts'
    }
  } else if (service_type === 'image' || service_type === 'storyboard_image') {
    if (endpoint && proto !== 'cloudflare') {
      submitPath = endpoint
    } else if (proto === 'pixelrouter' || p === 'pixelrouter') {
      submitPath = '/generations'
    } else if (proto === 'cloudflare' || p === 'cloudflare') {
      submitPath = '/run/' + (form.value.default_model || '{tên mô hình}')
    } else if (proto === 'openrouter' || p === 'openrouter') {
      submitPath = '/images'
    } else if (proto === 'volcengine' || p === 'volcengine' || p === 'volces') {
      submitPath = '/images/generations'
    } else if (proto === 'dashscope' || p === 'dashscope' || p === 'qwen_image') {
      submitPath = '/api/v1/services/aigc/multimodal-generation/generation'
    } else if (proto === 'gemini' || p === 'gemini') {
      const m = form.value.default_model || '{tên mô hình}'
      submitPath = `/v1beta/models/${m}:generateContent?key=***`
      return { submit: base + submitPath, query: null, isAuto: true, isGemini: true }
    } else if (proto === 'nano_banana' || p === 'nano_banana') {
      submitPath = '/v1/images/generations'  // nano_banana base_url không có /v1
    } else if (proto === 'kling' || p === 'kling' || p === 'klingai') {
      submitPath = '/v1/images/generations'
    } else {
      submitPath = '/images/generations'  // tương thích openai: base_url đã có /v1
    }
    } else if (service_type === 'video') {
    if (proto === 'museai' || p === 'museai') {
      // Việc tạo video gửi ở gốc trang, chỉ phần hỏi kết quả nằm dưới /v1
      return {
        submit: (base ? base.replace(/\/v1$/, '') : '(chưa điền Base URL)') + '/api/v2/jobs',
        query: (base || '(chưa điền Base URL)') + '/jobs/{taskId}',
        isAuto: true,
      }
    }
    if (proto === 'frontie' || p === 'frontie') {
      submitPath = '/videos'
    } else if (endpoint) {
      submitPath = endpoint
    } else if (proto === 'volcengine_omni') {
      submitPath = '/contents/generations/tasks'
    } else if (proto === 'volcengine' || p === 'volces' || p === 'volcengine') {
      submitPath = '/videos/generations'
    } else if (proto === 'dashscope' || p === 'dashscope') {
      submitPath = '/api/v1/services/aigc/video-generation/video-synthesis'
    } else if (proto === 'gemini' || p === 'gemini') {
      const m = form.value.default_model || '{tên mô hình}'
      return {
        submit: `${base}/v1beta/models/${m}:predictLongRunning  (API Key đặt ở header: x-goog-api-key)`,
        query: `${base}/v1beta/{operationName}  (operationName do phản hồi gửi tác vụ trả về)`,
        isAuto: true,
        isGemini: true
      }
    } else if (proto === 'vidu' || p === 'vidu') {
      submitPath = '/ent/v2/img2video'
    } else if (proto === 'sora') {
      submitPath = '/v1/videos'
    } else if (proto === 'agnes' || p === 'agnes') {
      submitPath = '/videos'
    } else if (proto === 'pixelrouter' || p === 'pixelrouter') {
      submitPath = '/generations'
    } else if (proto === 'openrouter' || p === 'openrouter') {
      submitPath = '/videos'
    } else if (proto === 'wanyou' || p === 'wanyou') {
      submitPath = '/videos'
    } else if (proto === 'minimax_h3' || p === 'minimax_h3') {
      submitPath = '/v2/video_generation'
    } else if (proto === 'xai') {
      submitPath = '/v1/videos/generations'
    } else if (proto === 'veo3') {
      submitPath = '/v1/video/create'
    } else if (proto === 'jimeng_ai_api' || p === 'jimeng_ai_api') {
      submitPath = endpoint || '/v1/videos/generations'
      return {
        submit: (base || '(vui lòng điền Base URL)') + submitPath + '  (Bearer là Session Jimeng, nhiều tài khoản cách nhau bằng dấu phẩy “,”; trả đồng bộ data[0].url)',
        query: null,
        isAuto: true,
      }
    } else if (proto === 'kling_omni' || p === 'ffir' || p === 'klingai') {
      const omniFfir = p === 'ffir' || /ffir\.cn/i.test(base)
      const omniKlingOfficial = p === 'klingai' || /api(-beijing|-singapore)?\.klingai\.com/i.test(base)
      submitPath = omniFfir ? '/kling/v1/videos/omni-video' : omniKlingOfficial ? '/v1/videos/omni-video' : '/kling/v1/videos/omni-video'
    } else if (proto === 'kling' || p === 'kling' || p === 'klingai') {
      submitPath = '/v1/videos/text2video (T2V) hoặc /v1/videos/image2video (I2V)'
    } else if (p === 'minimax') {
      submitPath = '/video_generation'  // minimax base_url đã có /v1
    } else {
      submitPath = '/v1/video/create'
    }

    if (proto === 'frontie' || p === 'frontie') {
      queryPath = '/videos/{taskId}'
    } else if (query_endpoint) {
      queryPath = query_endpoint
    } else if (proto === 'volcengine_omni') {
      queryPath = '/contents/generations/tasks/{taskId}'
    } else if (proto === 'volcengine' || p === 'volces' || p === 'volcengine') {
      queryPath = '/tasks/{taskId}/info'
    } else if (proto === 'dashscope' || p === 'dashscope') {
      queryPath = '/api/v1/tasks/{taskId}/info'
    } else if (proto === 'vidu' || p === 'vidu') {
      queryPath = '/ent/v2/tasks/{taskId}/creations'
    } else if (proto === 'sora') {
      queryPath = '/v1/videos/{taskId}'
    } else if (proto === 'agnes' || p === 'agnes') {
      const m = String(form.value.default_model || form.value.modelText || '').toLowerCase()
      queryPath = /agnes-video-2\.5/.test(m)
        ? '/agnesapi?video_id={videoId}&model_name={model}'
        : '/videos/{taskId}'
    } else if (proto === 'pixelrouter' || p === 'pixelrouter') {
      queryPath = '/generations/{taskId}'
    } else if (proto === 'openrouter' || p === 'openrouter') {
      queryPath = '/videos/{taskId}'
    } else if (proto === 'wanyou' || p === 'wanyou') {
      queryPath = '/videos/{taskId}'
    } else if (proto === 'minimax_h3' || p === 'minimax_h3') {
      queryPath = '/v2/query/video_generation/{taskId}'
    } else if (proto === 'xai') {
      queryPath = '/v1/videos/{taskId}'
    } else if (proto === 'veo3') {
      queryPath = '/v1/video/query?id={taskId}'
    } else if (proto === 'kling_omni' || p === 'ffir' || p === 'klingai') {
      const omniFfirQ = p === 'ffir' || /ffir\.cn/i.test(base)
      const omniKlingOfficialQ = p === 'klingai' || /api(-beijing|-singapore)?\.klingai\.com/i.test(base)
      queryPath = omniFfirQ
        ? '/kling/v1/images/omni-image/{taskId}'
        : omniKlingOfficialQ
          ? '/v1/videos/omni-video/{taskId}'
          : '/kling/v1/images/omni-image/{taskId}'
    } else if (proto === 'kling' || p === 'kling' || p === 'klingai') {
      queryPath = '/v1/videos/{videoType}/{taskId} (tự chọn theo loại tác vụ)'
    } else if (p === 'minimax') {
      queryPath = '/query/video_generation?task_id={taskId}'  // minimax base_url đã có /v1
    } else if (proto !== 'gemini' && p !== 'gemini') {
      queryPath = '/v1/video/query?id={taskId}'
    }
  }

  const submitUrl = base ? (base + submitPath) : ('(chưa điền Base URL)' + submitPath)
  const queryUrl = queryPath ? (base ? base + queryPath : '(chưa điền Base URL)' + queryPath) : null

  if (!submitPath) return null
  return {
    submit: submitUrl,
    query: queryUrl,
    isAuto: !endpoint  // endpoint được tự xác định (không phải người dùng điền)
  }
})

async function checkCodexImage() {
  if (checkingCodexImage.value) return
  checkingCodexImage.value = true
  codexImageReady.value = false
  codexImageError.value = ''
  try {
    await aiAPI.testConnection({ provider: 'codex_imagegen' })
    codexImageReady.value = true
  } catch (error) {
    codexImageError.value = error.message || 'Chưa kết nối được Codex ImageGen.'
  } finally {
    checkingCodexImage.value = false
  }
}

function onProviderChange(providerId) {
  if (providerId === CHATGPT_PROVIDER || providerId === CLAUDE_PROVIDER) return
  if (providerId === CUSTOM_PROVIDER_SENTINEL) {
    form.value.provider = ''
    form.value.api_protocol = ''
    form.value.base_url = ''
    form.value.modelText = ''
    form.value.default_model = ''
    return
  }
  const st = form.value.service_type || 'text'
  const p = (providerConfigs[st] || []).find((x) => x.id === providerId)
  if (!p) {
    form.value.base_url = ''
    form.value.modelText = ''
    form.value.default_model = ''
    return
  }
  form.value.base_url = getBaseUrlForProvider(providerId)
  if (providerId === 'codex_imagegen') {
    form.value.api_key = ''
    form.value.endpoint = ''
    form.value.query_endpoint = ''
  }
  if (st === 'tts') form.value.voice_id = providerId === 'vieneu' ? 'Hải Đăng' : ''
  // VieNeu và "Video từ ảnh" chạy trên máy nên không cần khoá; điền sẵn để qua kiểm tra bắt buộc
  if (providerId === 'vieneu' || providerId === 'local_image') form.value.api_key = 'local'
  form.value.modelText = (p.models || []).join('\n')
  form.value.default_model = (p.models && p.models[0]) || ''
  if (providerId === 'deepseek') {
    form.value.deepseek_thinking = 'disabled'
    form.value.deepseek_reasoning_effort = 'high'
  }
  // Tự điền chuẩn giao tiếp
  form.value.api_protocol = providerProtocolMap[providerId] || (st === 'text' ? '' : 'openai')
  if (['museai', 'frontie'].includes(providerId) || (st === 'video' && providerId === 'jimeng_ai_api')) {
    form.value.endpoint = ''
    form.value.query_endpoint = ''
  }
  if (st === 'video' && providerId === 'cheap_seedance2') {
    form.value.api_protocol = 'sora'
    form.value.endpoint = '/v1/videos'
    form.value.query_endpoint = '/v1/videos/{taskId}'
    form.value.supports_universal_omni = true
  }
  if (st === 'video' && (providerId === 'ffir' || providerId === 'klingai')) {
    if (providerId === 'ffir') {
      form.value.endpoint = '/kling/v1/videos/omni-video'
      form.value.query_endpoint = '/kling/v1/images/omni-image/{taskId}'
    } else {
      form.value.endpoint = '/v1/videos/omni-video'
      form.value.query_endpoint = '/v1/videos/omni-video/{taskId}'
    }
  }
  if (st === 'video' && providerId === 'agnes') {
    form.value.api_protocol = 'agnes'
    form.value.endpoint = '/videos'
    form.value.query_endpoint = '/agnesapi'
  }
  if (st === 'video' && providerId === 'minimax_h3') {
    form.value.api_protocol = 'minimax_h3'
    form.value.endpoint = '/v2/video_generation'
    form.value.query_endpoint = '/v2/query/video_generation/{taskId}'
  }
  if (st === 'video' && providerId === 'minimax') {
    form.value.api_protocol = 'openai'
    form.value.endpoint = '/video_generation'
    form.value.query_endpoint = '/query/video_generation?task_id={taskId}'
  }
  if (!editingId.value) {
    form.value.name = (p.name || providerId) + ' ' + serviceTypeLabel(st)
  }
}

function serviceTypeLabel(t) {
  const map = {
    text: 'Văn bản',
    image: 'Tạo ảnh từ văn bản',
    storyboard_image: 'Tạo ảnh phân cảnh',
    video: 'Video',
    tts: 'Giọng đọc TTS',
    jimeng2_character_auth: 'Xác thực nhân vật Jimeng 2',
    model_ark_asset: 'Kho tài sản SD2',
  }
  return map[t] || t
}

async function loadList() {
  loading.value = true
  try {
    list.value = await aiAPI.list()
  } catch (_) {
    list.value = []
  } finally {
    loading.value = false
  }
}

function parseModelText(text) {
  if (!text || !String(text).trim()) return []
  return String(text)
    .split(/[\n,\uff0c]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function resetForm() {
  editingId.value = null
  presetModelPick.value = ''
  form.value = {
    service_type: 'text',
    name: '',
    provider: '',
    api_protocol: '',
    base_url: '',
    api_key: '',
    endpoint: '',
    query_endpoint: '',
    modelText: '',
    default_model: '',
    deepseek_thinking: 'disabled',
    deepseek_reasoning_effort: 'high',
    priority: 0,
    is_default: true,  // khi thêm mới tích sẵn “Đặt làm mặc định” để dễ biết cấu hình nào sẽ được dùng
    supports_universal_omni: false,
    voice_id: '',
    group_id: '',
    kling_access_key: '',
    kling_secret_key: '',
    kling_secret_key_base64: false,
  }
  formRef.value?.resetFields?.()
}

function openPlan(provider) {
  resetForm()
  form.value.provider = provider
  dialogVisible.value = true
}

async function refreshTextProvider() {
  try {
    const status = await chatgptAPI.textProvider()
    const previous = textProviderStatus.value
    if (!draftClaudeModel.value || draftClaudeModel.value === previous.claude?.model) {
      draftClaudeModel.value = status.claude?.model || ''
    }
    textProviderStatus.value = status
    return true
  } catch (_) {
    return false
  }
}

function onChatgptStatus(status) {
  const changed = chatgptStatus.value.enabled !== status.enabled
  chatgptStatus.value = status
  if (changed) refreshTextProvider()
}

function closeConfigDialog() {
  const isPlan = [CHATGPT_PROVIDER, CLAUDE_PROVIDER].includes(form.value.provider)
  resetForm()
  if (isPlan) refreshTextProvider()
}

watch(() => chatgptStatus.value.connected, async (connected) => {
  chatgptModels.value = []
  if (!connected) return
  try {
    chatgptModels.value = await chatgptAPI.models()
  } catch (error) {
    ElMessage.error(error.message)
  }
})

function modelOptions(row) {
  if (row.planSource) return row.models
  return [...new Set([].concat(row.default_model || [], row.model || []).filter(Boolean))]
    .map((model) => ({ slug: model, name: model }))
}

function rowModel(row) {
  return row.planSource ? row.draftModel : (row.default_model || modelOptions(row)[0]?.slug || '')
}

async function switchSource(task) {
  if (switchingSource.value) return
  switchingSource.value = true
  try {
    await task()
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    switchingSource.value = false
  }
}

function changeModel(row, model) {
  if (row.planSource === 'claude') {
    draftClaudeModel.value = model
    if (!row.is_default) return
  }
  return switchSource(async () => {
    if (row.planSource === 'chatgpt') chatgptStatus.value = await chatgptAPI.select(model)
    else if (row.planSource === 'claude') textProviderStatus.value = await chatgptAPI.selectTextProvider('claude', model)
    else {
      await aiAPI.update(row.id, { default_model: model })
      await loadList()
    }
  })
}

async function checkPlan(row) {
  if (!(await refreshTextProvider())) return ElMessage.error(row.name + ': không kiểm tra được')
  const current = planRows.value.find(p => p.planSource === row.planSource)
  if (current?.connected) ElMessage.success(row.name + ': đã kết nối')
  else ElMessage.warning(row.name + ': chưa kết nối, bấm Sửa để đăng nhập')
}

function useRow(row) {
  return switchSource(async () => {
    if (row.planSource) {
      const model = row.planSource === 'claude' ? draftClaudeModel.value : undefined
      textProviderStatus.value = await chatgptAPI.selectTextProvider(row.planSource, model)
      return
    }
    await aiAPI.update(row.id, { is_default: true })
    await loadList()
    if (row.service_type === 'text' && activePlan.value) {
      textProviderStatus.value = await chatgptAPI.selectTextProvider('api')
    }
  })
}

function openAdd(type) {
  resetForm()
  form.value.service_type = type
  dialogVisible.value = true
}

function openEdit(row) {
  editingId.value = row.id
  const model = Array.isArray(row.model) ? row.model : (row.model ? [row.model] : [])
  const modelList = model.map((m) => String(m).trim()).filter(Boolean)
  const defaultInList = row.default_model && modelList.includes(row.default_model)
  // TTS / Kling Omni… được đọc từ settings
  let voice_id = row.voice_id || ''
  let group_id = row.group_id || ''
  let kling_access_key = ''
  let kling_secret_key = ''
  let kling_secret_key_base64 = false
  let supports_universal_omni = false
  const deepseekSettings = resolveDeepSeekFormSettings(row)
  if (row.settings) {
    try {
      const s = JSON.parse(row.settings)
      if (row.service_type === 'tts') {
        voice_id = s.voice_id || voice_id
        group_id = s.group_id || group_id
      }
      if (row.service_type === 'video' && row.api_protocol === 'kling_omni') {
        kling_access_key = s.kling_access_key || ''
        kling_secret_key = s.kling_secret_key || ''
        kling_secret_key_base64 = !!s.kling_secret_key_base64
      }
      if (row.service_type === 'video') {
        supports_universal_omni = !!(s.supports_universal_omni === true || s.supports_universal_omni === 1 || s.supports_universal_omni === 'true')
        if (String(row.provider || '').toLowerCase() === 'cheap_seedance2' && s.supports_universal_omni == null) {
          supports_universal_omni = true
        }
      }
    } catch (_) {}
  } else if (row.service_type === 'video' && String(row.provider || '').toLowerCase() === 'cheap_seedance2') {
    supports_universal_omni = true
  }
  form.value = {
    service_type: row.service_type,
    name: row.name,
    provider: row.provider,
    api_protocol: row.api_protocol || '',
    base_url: row.base_url,
    api_key: row.api_key,
    endpoint: row.endpoint || '',
    query_endpoint: row.query_endpoint || '',
    modelText: modelList.join('\n'),
    default_model: defaultInList ? row.default_model : (modelList[0] || ''),
    deepseek_thinking: deepseekSettings.thinking,
    deepseek_reasoning_effort: deepseekSettings.effort,
    priority: row.priority ?? 0,
    is_default: !!row.is_default,
    supports_universal_omni,
    voice_id,
    group_id,
    kling_access_key,
    kling_secret_key,
    kling_secret_key_base64,
  }
  dialogVisible.value = true
}

async function submit() {
  if (isPlanSelected.value) return
  await formRef.value?.validate?.().catch(() => {})
  saving.value = true
  try {
    let modelList = parseModelText(form.value.modelText)
    if (form.value.service_type === 'jimeng2_character_auth' && modelList.length === 0) {
      modelList = ['-']
    }
    const defaultModel = form.value.default_model && modelList.includes(form.value.default_model)
      ? form.value.default_model
      : modelList[0] || null
    // TTS / AKSK chính thức Kling Omni / DeepSeek V4 / công tắc đa ảnh toàn năng → settings
    let settings = undefined
    if (form.value.service_type === 'tts') {
      const s = {}
      if (form.value.voice_id) s.voice_id = form.value.voice_id
      if (form.value.group_id) s.group_id = form.value.group_id
      settings = Object.keys(s).length ? JSON.stringify(s) : null
    } else if (form.value.service_type === 'video') {
      let baseS = {}
      if (editingId.value) {
        const prev = list.value.find((r) => r.id === editingId.value)
        if (prev?.settings) {
          try {
            baseS = JSON.parse(prev.settings)
          } catch (_) {}
        }
      }
      if (form.value.api_protocol === 'kling_omni') {
        if ((form.value.kling_access_key || '').trim()) baseS.kling_access_key = form.value.kling_access_key.trim()
        else delete baseS.kling_access_key
        if ((form.value.kling_secret_key || '').trim()) baseS.kling_secret_key = form.value.kling_secret_key.trim()
        else delete baseS.kling_secret_key
        if (form.value.kling_secret_key_base64) baseS.kling_secret_key_base64 = true
        else delete baseS.kling_secret_key_base64
      }
      if (form.value.supports_universal_omni) baseS.supports_universal_omni = true
      else delete baseS.supports_universal_omni
      settings = Object.keys(baseS).length ? JSON.stringify(baseS) : null
    } else if (isDeepSeekOfficialForm.value) {
      const prev = editingId.value ? list.value.find((r) => r.id === editingId.value) : null
      const baseS = parseSettings(prev?.settings)
      baseS.deepseek_thinking = form.value.deepseek_thinking === 'enabled' ? 'enabled' : 'disabled'
      if (baseS.deepseek_thinking === 'enabled') {
        baseS.deepseek_reasoning_effort = form.value.deepseek_reasoning_effort === 'max' ? 'max' : 'high'
      } else {
        delete baseS.deepseek_reasoning_effort
      }
      settings = Object.keys(baseS).length ? JSON.stringify(baseS) : null
    }
    const payload = {
      service_type: form.value.service_type,
      name: form.value.name,
      provider: form.value.provider,
      api_protocol: form.value.api_protocol || '',
      base_url: form.value.base_url,
      api_key: form.value.api_key,
      endpoint: form.value.endpoint || '',
      query_endpoint: form.value.query_endpoint || '',
      model: modelList,
      default_model: defaultModel,
      priority: form.value.priority,
      is_default: form.value.is_default,
      ...(settings !== undefined ? { settings } : {}),
    }
    if (isCodexImageSelected.value) {
      if (!codexImageReady.value) return
      Object.assign(payload, {
        name: 'Codex ImageGen',
        api_protocol: 'codex_imagegen',
        base_url: 'codex://local',
        api_key: '',
        endpoint: '',
        query_endpoint: '',
        model: ['codex-imagegen'],
        default_model: 'codex-imagegen',
      })
    }
    if (editingId.value) {
      await aiAPI.update(editingId.value, payload)
      ElMessage.success('Lưu thành công')
    } else {
      await aiAPI.create(payload)
      // Thêm nguồn văn bản là để dùng ngay, thay cho gói đang đăng nhập
      if (payload.service_type === 'text' && payload.is_default && activePlan.value) {
        textProviderStatus.value = await chatgptAPI.selectTextProvider('api')
      }
      ElMessage.success('Thêm thành công')
    }
    dialogVisible.value = false
    await loadList()
  } catch (e) {
    // request đã báo lỗi chung
  } finally {
    saving.value = false
  }
}

function openBulkKey() {
  bulkKeyInput.value = ''
  bulkKeyVisible.value = true
}

async function submitBulkKey() {
  const key = bulkKeyInput.value.trim()
  if (!key) return
  bulkKeySaving.value = true
  try {
    const res = await aiAPI.bulkUpdateKey(key)
    ElMessage.success(res?.message || 'Đã cập nhật API Key của mọi cấu hình')
    bulkKeyVisible.value = false
    await loadList()
  } catch (_) {
  } finally {
    bulkKeySaving.value = false
  }
}

function onJimeng2AssetsDialogClosed() {
  jimeng2AssetsRows.value = []
  jimeng2AssetsNextCursor.value = null
  jimeng2AssetsHasMore.value = false
}

async function fetchJimeng2MaterialAssets(firstPage) {
  if (!form.value.base_url?.trim() || !form.value.api_key?.trim()) {
    ElMessage.warning('Vui lòng điền URL cổng và Token trước')
    return
  }
  if (firstPage) {
    jimeng2AssetsRows.value = []
    jimeng2AssetsNextCursor.value = null
    jimeng2AssetsHasMore.value = false
    jimeng2AssetsDialogVisible.value = true
  }
  jimeng2AssetsLoading.value = true
  try {
    const data = await aiAPI.listJimeng2MaterialAssets({
      base_url: form.value.base_url.trim(),
      api_key: form.value.api_key,
      limit: 20,
      cursor: firstPage ? undefined : jimeng2AssetsNextCursor.value || undefined,
    })
    const items = Array.isArray(data?.items) ? data.items : []
    if (firstPage) {
      jimeng2AssetsRows.value = items
    } else {
      jimeng2AssetsRows.value = [...jimeng2AssetsRows.value, ...items]
    }
    jimeng2AssetsNextCursor.value = data?.next_cursor ?? null
    jimeng2AssetsHasMore.value = !!data?.has_more
  } catch (_) {
    /* interceptor của request đã hiện ElMessage */
  } finally {
    jimeng2AssetsLoading.value = false
  }
}

function openJimeng2MaterialAssetsDialog() {
  fetchJimeng2MaterialAssets(true)
}

function loadMoreJimeng2MaterialAssets() {
  if (!jimeng2AssetsHasMore.value || !jimeng2AssetsNextCursor.value) return
  fetchJimeng2MaterialAssets(false)
}

async function openTest(row) {
  if (row.service_type === 'jimeng2_character_auth') {
    ElMessage.info('Xác thực nhân vật Jimeng 2 không cần thử ở đây; lưu xong hãy bấm “Xác thực SD2” ở mục “Tạo nhân vật” của trang sáng tác.')
    return
  }
  if (row.service_type === 'model_ark_asset') {
    ElMessage.info('Kho tài sản SD2: hãy dùng “Làm mới danh sách” ở tab “Tài sản SD2” để kiểm tra kết nối.')
    return
  }
  testVisible.value = true
  testResult.value = null
  testError.value = ''
  testServiceType.value = row.service_type || 'text'
  testProvider.value = row.provider || ''
  try {
    await aiAPI.testConnection({
      base_url: row.base_url,
      api_key: row.api_key,
      model: Array.isArray(row.model) ? row.model[0] : row.model,
      provider: row.provider,
      endpoint: row.endpoint,
      service_type: row.service_type,
      settings: row.settings
    })
    testResult.value = true
  } catch (e) {
    testResult.value = false
    testError.value = e?.message || 'Yêu cầu thất bại'
  }
}

async function onDelete(row) {
  await ElMessageBox.confirm(`Xác nhận xoá cấu hình “${row.name}”?`, 'Xác nhận xoá', {
    type: 'warning'
  })
  try {
    await aiAPI.delete(row.id)
    ElMessage.success('Đã xoá')
    await loadList()
  } catch (_) {}
}

const showApiKeyLines = ref(false)
async function loadVendorLock() {
  try {
    vendorLock.value = await aiAPI.getVendorLock()
  } catch (_) {
    vendorLock.value = { enabled: false, config_file: '' }
  }
}

onMounted(() => {
  loadVendorLock().then(() => {
    if (props.startChatgpt) openPlan(CHATGPT_PROVIDER)
  })
  loadList()
  chatgptAPI.status().then((status) => { chatgptStatus.value = status }).catch(() => {})
  refreshTextProvider()
})
</script>

<style>

.provider-custom-option {
  border-top: 1px solid var(--el-border-color-light);
  margin-top: 4px;
  padding-top: 4px;
  color: var(--el-color-primary) !important;
  font-style: italic;
}
</style>

<style scoped>
.ai-config-content {
  padding: 0;
}
/* Mỗi việc một khung */
.slots {
  display: grid;
  gap: 16px;
}
.slot {
  padding: 16px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
}
.slot-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.slot h3 {
  margin: 0;
  font-size: 16px;
}
.slot-use,
.slot-empty {
  margin: 4px 0 14px;
  font-size: 13px;
  color: var(--text-muted);
}
.slot-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px 16px;
}
.slot-field {
  display: grid;
  gap: 4px;
  align-content: start;
  min-width: 0;
}
.slot-label {
  font-size: 12px;
  color: var(--text-muted);
}
.slot-value {
  line-height: 32px;
  overflow-wrap: anywhere;
}
.slot-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.slot-actions .el-button {
  margin: 0;
}
.ai-config-content :deep(.el-dialog__body .el-form-item__label) {
  font-weight: 500;
}
.jimeng2-assets-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  width: 100%;
}
.jimeng2-assets-tip {
  flex: 1;
  min-width: 200px;
  margin: 0;
  line-height: 1.5;
}

code {
  background: var(--el-fill-color);
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 12px;
  font-family: monospace;
}
.cfg-tip-content code {
  background: none;
  padding: 0;
  border-radius: 0;
  font-size: inherit;
  font-family: monospace;
}
.vendor-lock-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.vendor-lock-bar .vendor-lock-tip {
  flex: 1;
  margin-bottom: 0;
}
.vendor-bulk-key-btn {
  white-space: nowrap;
  flex-shrink: 0;
}
.vendor-lock-tip {
  margin-bottom: 16px;
}
.model-row { margin-bottom: 4px; }
.deepseek-settings {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.field-tip {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.4;
}
.form-label-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.ph-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-subtle);
  padding: 4px 0 6px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 4px;
}
.ph-tag {
  display: inline-block;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 3px;
  margin-right: 6px;
  font-weight: 600;
  vertical-align: middle;
}
.ph-tag-img {
  background: var(--bg-inner);
  color: var(--info);
  border: 1px solid color-mix(in srgb, var(--accent) 70%, transparent);
}
.ph-tag-vid {
  background: var(--bg-inner);
  color: var(--ok);
  border: 1px solid color-mix(in srgb, var(--ok) 70%, transparent);
}
.cheap-seedance2-tip {
  margin: 0 0 16px;
}
.cheap-seedance2-link {
  color: var(--info);
  text-decoration: underline;
  font-weight: 600;
}
.cheap-seedance2-link:hover {
  color: var(--info);
}
.protocol-help .ph-body {
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-muted);
}
.protocol-help .ph-body pre {
  background: var(--bg-card);
  border-radius: 3px;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 1.6;
  overflow-x: auto;
  margin: 6px 0 2px;
  white-space: pre-wrap;
  word-break: break-all;
}
.protocol-help .ph-body code {
  background: var(--bg-inner);
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 12px;
}
.tip-icon {
  font-size: 13px;
  color: var(--text-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.15s;
}
.tip-icon:hover {
  color: var(--info);
}
.endpoint-preview-box {
  background: var(--bg-card);
  border: 1px solid color-mix(in srgb, var(--accent) 70%, transparent);
  border-radius: 3px;
  padding: 10px 14px;
  margin: -4px 0 14px;
  font-size: 12px;
}
.ep-preview-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: var(--info);
  margin-bottom: 8px;
  font-size: 12px;
}
.ep-auto-badge {
  background: var(--bg-inner);
  color: var(--info);
  border: 1px solid color-mix(in srgb, var(--accent) 70%, transparent);
  border-radius: 3px;
  padding: 0 5px;
  font-size: 11px;
  font-weight: 400;
}
.ep-row {
  display: flex;
  align-items: flex-start;
  margin-bottom: 5px;
  gap: 6px;
  line-height: 1.5;
}
.ep-row:last-of-type {
  margin-bottom: 0;
}
.ep-label {
  flex-shrink: 0;
  color: var(--text-subtle);
  min-width: 68px;
}
.ep-url {
  word-break: break-all;
  color: var(--text-muted);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 3px;
  padding: 1px 6px;
  font-family: 'Menlo', 'Consolas', monospace;
  font-size: 11.5px;
  line-height: 1.6;
}
.ep-tip {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.ep-tip-warn {
  color: var(--warn);
}
.ep-box-gemini {
  background: var(--bg-card);
  border-color: color-mix(in srgb, var(--warn) 70%, transparent);
}
.ep-box-gemini .ep-preview-header {
  color: var(--warn);
}
.ep-badge-gemini {
  background: var(--bg-hover);
  color: var(--warn);
  border-color: color-mix(in srgb, var(--warn) 70%, transparent);
}
</style>

<style>
/* Hộp thoại nằm ngoài cây component nên không dùng scoped */
.secret-lines textarea {
  -webkit-text-security: disc;
}
</style>
