<template>
  <div class="media">
    <header class="head">
      <router-link to="/" class="logo">Video Bán Hàng</router-link>
      <span class="sep" aria-hidden="true">›</span>
      <h1 class="page-title" :title="store.product?.title">{{ store.product?.title || 'Làm video' }}</h1>
      <div class="head-actions">
        <el-button v-if="waiting" :disabled="working" @click="stopMedia">Dừng việc đang chờ</el-button>
        <el-button v-if="canExport" type="primary" :loading="working" :disabled="!!board.export.voice_error" @click="exportVideos([chosen])">Xuất video</el-button>
        <el-button text title="Về danh sách" aria-label="Về danh sách" @click="$router.push('/')"><el-icon><ArrowLeft /></el-icon></el-button>
        <el-button v-if="current?.script.drama_id" text title="Chế độ canvas" aria-label="Chế độ canvas" @click="openCanvas"><el-icon><Grid /></el-icon></el-button>
        <el-button text :title="themeLabel" :aria-label="themeLabel" @click="toggleTheme"><el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon></el-button>
        <el-button title="Cấu hình AI" aria-label="Cấu hình AI" @click="configuring = true"><el-icon><Setting /></el-icon></el-button>
      </div>
    </header>
    <ProductNav :product="store.product" :board="board" :script="chosen" />

    <main v-loading="!board && !failed" class="main">
      <p v-if="failed" class="hint">Không tải được dữ liệu. <el-button text @click="load">Thử lại</el-button></p>
      <template v-if="board">
        <p v-if="!board.video" class="alert">Chưa có mô hình video. <el-button link type="primary" @click="configuring = true">Mở Cấu hình AI</el-button></p>
        <ProductInfoStep id="thong-tin" class="step" :store="store" @approved="goTo('kich-ban')" />
        <ProductScriptStep id="kich-ban" ref="scriptStep" class="step" :product="store.product" :product-id="productId" @change="load" @approved="goTo('nhan-vat')" />

        <section id="nhan-vat" class="step">
          <h2>3. Nhân vật</h2>
          <p class="hint">Một người dẫn dùng chung cho mọi sản phẩm. {{ hasFace ? '' : 'Chưa có ảnh thì video dựng người theo mô tả, mỗi video có thể ra một gương mặt khác.' }}</p>
          <div class="presenter">
            <ProductMediaItem :item="board.presenter.item" label="Người dẫn" sheet v-on="handlers" />
            <div class="presenter-form">
              <label for="appearance">Ngoại hình</label>
              <el-input id="appearance" v-model="appearance" type="textarea" :rows="4" maxlength="500" />
              <div class="buttons">
                <el-button v-if="appearance.trim() !== board.presenter.appearance" :disabled="!appearance.trim()" @click="saveAppearance">Lưu mô tả</el-button>
                <el-button v-if="board.image && (board.plan.image.total || board.plan.image.recover)" :loading="working" :disabled="appearance.trim() !== board.presenter.appearance" @click="makeFace">{{ board.plan.image.total ? 'Tạo ảnh nhân vật' : 'Lấy lại ảnh nhân vật đã tạo' }}</el-button>
                <el-button :loading="working && !describing" :disabled="working" @click="fileInput.click()">Tải ảnh có sẵn lên</el-button>
                <el-button v-if="board.presenter.item?.path" :loading="describing" :disabled="working" @click="describeFace">Mô tả theo ảnh</el-button>
                <input ref="fileInput" type="file" accept="image/*" hidden @change="upload" />
                <el-button :disabled="working" @click="picking = true">Chọn từ kho nhân vật</el-button>
                <el-button v-if="board.presenter.item?.path" :disabled="working" @click="saveToLibrary">Lưu vào kho nhân vật</el-button>
              </div>
              <p v-if="board.presenter.uploaded" class="hint">Đang dùng ảnh có sẵn. Mô tả chỉ dùng khi tạo ảnh bằng AI.</p>
            </div>
          </div>
        </section>

        <ProductPropStep id="dao-cu" class="step" :store="store" />

        <section id="video" class="step">
          <h2>5. Làm video</h2>
          <p v-if="!current" class="hint">{{ chosen ? 'Kịch bản đang chọn chưa duyệt.' : 'Chưa có kịch bản.' }} Duyệt ở bước 2 rồi mới làm video được.</p>
          <!-- Bản không chọn chỉ ẩn đi, để phần đang gõ dở không mất -->
          <ProductVideoReview
            v-for="s in board.scripts" v-show="s === current" :key="s.script.id" :s="s" :model="board.video?.model" :locked="working" :reload="load"
            @create="createVideo(s)" @go="goTo" @revised="scriptStep?.refresh()"
          >
            <ProductExportItem :s="s" :locked="working" :export-locked="!!board.export.voice_error" @export="exportVideos([s.script.id])" @recover="handlers.recover" />
            <ProductCheckItem :s="s" :locked="working" @check="act(() => productAPI.check(s.script.id))" />
          </ProductVideoReview>
        </section>

        <section v-if="board.export" id="xuat" class="step">
          <h2>6. Chữ, nhạc và xuất</h2>
          <p class="hint">Video tạo xong được tự ghép chữ, nhạc và xuất thành tệp MP4 trên máy, không tốn phí. Cài đặt dùng chung cho mọi sản phẩm, đổi sau khi xuất thì bấm Xuất lại.</p>
          <p v-if="board.export.voice_error" class="alert export-alert" role="alert">Chưa xuất được: {{ board.export.voice_error }}</p>
          <div class="export-form">
            <label class="field">Chữ trên hình
              <el-switch :model-value="!!board.export.captions" :disabled="working" aria-label="Chữ trên hình" @change="(captions) => setExport({ captions })" />
            </label>
            <div class="field" role="group" aria-label="Nhạc nền">
              <span>Nhạc nền</span>
              <span class="music-name">{{ board.export.music?.name || 'Không dùng' }}</span>
              <el-button size="small" :disabled="working" @click="musicInput.click()">{{ board.export.music ? 'Đổi nhạc' : 'Chọn tệp nhạc' }}</el-button>
              <el-button v-if="board.export.music" size="small" text :disabled="working" @click="act(() => productAPI.removeMusic())">Bỏ nhạc</el-button>
              <input ref="musicInput" type="file" accept="audio/*" aria-label="Tệp nhạc nền" hidden @change="uploadMusic" />
            </div>
            <div v-if="board.export.music" class="field">
              <span>Âm lượng nhạc</span>
              <el-slider v-model="volume" class="volume" :disabled="working" :format-tooltip="(n) => `${n}%`" aria-label="Âm lượng nhạc" @change="(n) => setExport({ music_volume: n / 100 })" />
              <span>{{ volume }}%</span>
            </div>
            <label class="field">Giọng đọc
              <el-select :model-value="board.export.voice || ''" class="voice" filterable :empty-values="[null, undefined]" :disabled="working" aria-label="Giọng đọc" @change="(voice) => setExport({ voice })">
                <el-option value="" label="Tiếng có sẵn trong video" />
                <el-option-group label="Đọc lại bằng giọng trên máy">
                  <template v-for="g in VIENEU_VOICES" :key="g.label">
                    <el-option v-for="v in g.voices" :key="v" :label="`${v} (${g.label.replace('N', 'n')})`" :value="v" />
                  </template>
                </el-option-group>
              </el-select>
            </label>
          </div>
          <p class="hint">Nhạc tự nhỏ xuống khi có lời. App không kèm nhạc, bạn tự lo bản quyền tệp mình chọn.</p>
          <div v-if="canExport || exportWaiting" class="buttons export-buttons">
            <el-button v-if="canExport" type="primary" :loading="working" :disabled="!!board.export.voice_error" @click="exportVideos([chosen])">Xuất video</el-button>
            <el-button v-if="exportWaiting" :disabled="working" @click="stopExport">Dừng xuất</el-button>
          </div>
        </section>

        <section id="dang" class="step">
          <h2>7. Đăng</h2>
          <p v-if="!current?.post" class="hint">Chưa có video. Tạo video ở bước 5 rồi mới đăng được.</p>
          <!-- Bản không chọn chỉ ẩn đi, để mô tả đang gõ dở không mất -->
          <template v-for="s in board.scripts" :key="s.script.id">
            <ProductPostItem v-if="s.post" v-show="s === current" :s="s" :account="board.post.account" :locked="working" :act="act" @go="goTo" />
          </template>
        </section>
      </template>
    </main>
    <el-dialog v-model="configuring" title="Cấu hình AI" width="min(640px, 94vw)" destroy-on-close @closed="load">
      <AIConfigContent v-if="configuring" />
    </el-dialog>
    <PresenterRedoDialog v-model="redoing" :item="board?.presenter.item" :model="board?.image?.model" @submit="redoFace" />
    <CharacterPicker v-model="picking" @pick="useFromLibrary" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft, Grid, Moon, Setting, Sunny } from '@element-plus/icons-vue'
import { productAPI } from '@/api/products'
import AIConfigContent from '@/components/AIConfigContent.vue'
import CharacterPicker from '@/components/CharacterPicker.vue'
import PresenterRedoDialog from '@/components/PresenterRedoDialog.vue'
import ProductInfoStep from '@/components/ProductInfoStep.vue'
import ProductNav from '@/components/ProductNav.vue'
import ProductPropStep from '@/components/ProductPropStep.vue'
import ProductScriptStep from '@/components/ProductScriptStep.vue'
import ProductMediaItem from '@/components/ProductMediaItem.vue'
import ProductExportItem from '@/components/ProductExportItem.vue'
import ProductCheckItem from '@/components/ProductCheckItem.vue'
import ProductPostItem from '@/components/ProductPostItem.vue'
import ProductVideoReview from '@/components/ProductVideoReview.vue'
import { useProduct } from '@/composables/useProduct'
import { useTheme } from '@/composables/useTheme'
import { describePerson } from '@/utils/describeImage'
import { needsExport } from '@/utils/productExport'
import { VIENEU_VOICES } from '@/utils/vieneuVoices'
import { chosenScript, isMaking } from '@/utils/productReview'

const route = useRoute()
const router = useRouter()
// Mỗi sản phẩm một video, làm theo kịch bản đang chọn. App.vue dựng lại trang khi mã sản phẩm đổi.
const productId = route.query.sp
const store = useProduct(productId, () => { load(); scriptStep.value?.refresh() })
const scriptStep = ref(null)
const board = ref(null)
const failed = ref(false)
const working = ref(false)
const describing = ref(false)
const appearance = ref('')
const fileInput = ref(null)
const picking = ref(false)
const redoing = ref(false)
const configuring = ref(false)
const { isDark, toggle: toggleTheme } = useTheme()
const themeLabel = computed(() => (isDark.value ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'))
const musicInput = ref(null)
const volume = ref(0)

const chosen = computed(() => (board.value ? chosenScript(board.value.choices, route.query.kb) : null))
const current = computed(() => board.value?.scripts.find((s) => s.script.id === chosen.value))
const busy = computed(() => (board.value?.busy || 0) + (board.value?.export?.busy || 0) + (board.value?.check?.busy || 0) + (board.value?.post?.busy || 0))
const canExport = computed(() => !!current.value && needsExport(current.value))
// Chỉ dừng việc của kịch bản đang chọn và ảnh nhân vật, việc của sản phẩm khác vẫn chạy
const waiting = computed(() => [current.value?.video, board.value?.presenter.item].some((x) => x?.status === 'queued'))
const exportWaiting = computed(() => current.value?.export?.status === 'queued')
const stopMedia = () => act(() => productAPI.stopMedia([chosen.value]))
const stopExport = () => act(() => productAPI.stopExports([chosen.value]))
const hasFace = computed(() => { const x = board.value.presenter.item; return !!x?.path && !x.stale })
const openCanvas = () => router.push({ path: `/film/${current.value.script.drama_id}/canvas`, query: { episode: current.value.script.episode_id } })
let timer = null
let closed = false
let turn = 0
async function load() {
  clearTimeout(timer)
  const mine = ++turn
  try {
    const next = await productAPI.media(productId)
    if (mine !== turn || closed) return
    // Giữ phần mô tả đang gõ dở khi trang tự tải lại
    if (!board.value || appearance.value === board.value.presenter.appearance) appearance.value = next.presenter.appearance
    // Đang kéo thanh âm lượng thì không giật về số cũ
    const percent = (b) => Math.round((b?.export?.music_volume ?? 0) * 100)
    if (!board.value || volume.value === percent(board.value)) volume.value = percent(next)
    board.value = next
    failed.value = false
    if (busy.value) timer = setTimeout(load, 3000)
  } catch (_) {
    if (mine !== turn || closed) return
    if (!board.value) failed.value = true
    else if (busy.value) timer = setTimeout(load, 10000)
  }
}
onMounted(async () => {
  // Mở lại sản phẩm thì giữ kịch bản đã chọn lần trước
  const kept = !route.query.kb && localStorage.getItem(`product-script-${productId}`)
  if (kept) await router.replace({ query: { ...route.query, kb: kept }, hash: route.hash })
  await Promise.all([load(), store.load()])
  await nextTick()
  await scriptStep.value?.load()
  await nextTick()
  // Địa chỉ có sẵn bước thì mở đúng bước đó
  if (route.hash) document.getElementById(route.hash.slice(1))?.scrollIntoView()
})
watch(() => route.hash, (hash) => hash && goTo(hash.slice(1)))
onBeforeUnmount(() => { closed = true; clearTimeout(timer) })

async function act(fn) {
  working.value = true
  let ok = true
  try { await fn() } catch (_) { ok = false /* request đã báo lỗi */ }
  await load()
  working.value = false
  return ok
}

const NO_FACE = ' Chưa có ảnh nhân vật nên người dẫn được dựng theo mô tả.'
const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

async function makeFace() {
  const { total } = board.value.plan.image
  const model = board.value.image?.model
  if (total) {
    try {
      await ElMessageBox.confirm(`Sẽ tạo 1 ảnh nhân vật${model ? ` bằng ${model}` : ''}. Dịch vụ AI tính tiền từng ảnh.`, 'Tạo ảnh nhân vật?', { confirmButtonText: 'Tạo', cancelButtonText: 'Chưa tạo' })
    } catch (_) { return }
  }
  await act(() => productAPI.runMedia({ script_ids: board.value.scripts.map((s) => s.script.id), step: 'image', expect: total }))
}

/** Tạo hoặc tạo lại một video, luôn gửi đúng mô tả đang hiện */
async function createVideo(s) {
  const model = board.value.video?.model
  const risk = s.video?.retry === 'poll' ? ' Lần trước đã trả tiền và có thể lấy lại bằng nút Lấy lại kết quả.'
    : s.video?.retry === 'ask' ? ' Lần trước có thể đã bị trừ tiền, hãy xem lịch sử của dịch vụ trước.' : ''
  const cart = store.product?.showcase ? '' : ' Sản phẩm này chưa được đánh dấu đã thêm vào gian hàng affiliate, làm xong có thể không gắn được vào video.'
  try {
    await ElMessageBox.confirm(
      `Sẽ tạo 1 video ${s.seconds} giây${model ? ` bằng ${model}` : ''} theo mô tả đang hiện. Dịch vụ AI tính tiền từng video.${s.host && !s.presenter ? NO_FACE : ''}${cart}${risk}`,
      s.video ? 'Tạo lại video?' : 'Tạo video?', { confirmButtonText: 'Tạo', cancelButtonText: 'Chưa tạo' })
  } catch (_) { return }
  await act(() => (s.video ? productAPI.redoMedia(s.video.id, {}) : productAPI.runMedia({ script_ids: [s.script.id], step: 'video', expect: 1 })))
}

const saveAppearance = () => act(async () => { appearance.value = (await productAPI.setPresenter(appearance.value)).appearance })

async function upload(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  const before = board.value.presenter.item?.path
  await act(() => productAPI.uploadPresenter(file))
  // Đổi ảnh thì mô tả cũ không còn đúng, viết lại theo ảnh mới
  if (board.value.presenter.item?.path !== before) await describeFace()
}

/** AI viết mô tả theo ảnh người dẫn rồi lưu lại; lỗi thì giữ mô tả cũ */
async function describeFace() {
  describing.value = true
  await act(async () => {
    const text = await describePerson('/static/' + board.value.presenter.item.path)
    appearance.value = (await productAPI.setPresenter(text)).appearance
    ElMessage.success('Đã viết mô tả theo ảnh')
  })
  describing.value = false
}

// Ảnh người dẫn trước khi thay đồ: tạo xong mà ảnh đã khác thì viết lại mô tả theo ảnh mới
let swapping = ''
const redoFace = ({ note, samples }) => act(async () => {
  const { id, path } = board.value.presenter.item
  await productAPI.redoMedia(id, { note, samples })
  swapping = samples.length ? path : ''
})
watch(() => board.value?.presenter.item, (item) => {
  if (!swapping || isMaking(item)) return
  const changed = item?.path !== swapping
  swapping = ''
  if (changed) describeFace()
})

/** Lưu người dẫn đang dùng, kèm mô tả đang hiện, để dùng cho dự án sau */
async function saveToLibrary() {
  let name
  try {
    name = (await ElMessageBox.prompt('Ảnh và mô tả ngoại hình được lưu để dùng cho dự án sau.', 'Lưu vào kho nhân vật', {
      inputPlaceholder: 'Tên nhân vật', inputValidator: (v) => !!v?.trim() || 'Hãy đặt tên nhân vật', confirmButtonText: 'Lưu', cancelButtonText: 'Huỷ',
    })).value.trim()
  } catch (_) { return }
  await act(async () => {
    const saved = await productAPI.savePresenter({ name, description: appearance.value })
    ElMessage.success(saved.updated ? `Ảnh này đã có trong kho, đã cập nhật thành “${saved.name}”` : `Đã lưu “${saved.name}” vào kho nhân vật`)
  })
}

const useFromLibrary = (item) => act(async () => {
  appearance.value = (await productAPI.usePresenter(item.id)).appearance
  ElMessage.success(`Đang dùng “${item.name || 'nhân vật đã chọn'}” làm người dẫn`)
})

const exportVideos = (scriptIds) => act(() => productAPI.exportVideos(scriptIds))

async function setExport(change) {
  await act(() => productAPI.setExport(change))
  // Lưu hỏng thì thanh âm lượng trở về mức máy chủ đang giữ
  if ('music_volume' in change) volume.value = Math.round((board.value.export?.music_volume ?? 0) * 100)
}

async function uploadMusic(e) {
  const file = e.target.files[0]
  e.target.value = ''
  if (file) await act(() => productAPI.uploadMusic(file))
}

const handlers = {
  recover: (item) => act(() => productAPI.redoMedia(item.id, { recover: true })),
  redo: async (item, label) => {
    if (item.path && item.id === board.value.presenter.item?.id) { redoing.value = true; return }
    let note
    try {
      const warning = item.retry === 'ask' ? ' Lần trước có thể đã bị trừ tiền, hãy xem lịch sử của dịch vụ trước.' : ''
      note = (await ElMessageBox.prompt(`Dịch vụ AI sẽ tính tiền thêm một lần.${warning} Muốn khác đi thế nào?`, `Tạo lại ${label.toLowerCase()}?`, {
        inputValue: item.note, inputPlaceholder: 'Để trống nếu chỉ muốn thử lại', confirmButtonText: 'Tạo lại', cancelButtonText: 'Giữ như cũ',
      })).value || ''
    } catch (_) { return }
    await act(() => productAPI.redoMedia(item.id, { note }))
  },
}
</script>

<style scoped>
.media { min-height: 100vh; background: var(--bg-page); color: var(--text-primary); }
.head { position: sticky; top: 0; z-index: 100; display: flex; align-items: center; gap: 10px; padding: 8px 20px; background: var(--bg-card); border-bottom: 2px solid var(--ink-line); }
.logo { flex-shrink: 0; font-size: 1.05rem; font-weight: 700; letter-spacing: -0.01em; color: var(--text-bright); text-decoration: none; }
.sep { flex-shrink: 0; font-size: 0.9rem; color: var(--text-muted); }
.page-title { min-width: 0; max-width: 320px; margin: 0; padding: 4px 12px; overflow: hidden; font-size: 0.82rem; font-weight: 500; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; background: color-mix(in srgb, var(--text-primary) 8%, transparent); border: 1px solid var(--border-color); border-radius: 3px; }
.head-actions { flex-shrink: 0; margin-left: auto; display: flex; align-items: center; gap: 4px; }
.head-actions .el-button { margin: 0; }
.main { max-width: 1440px; min-height: 240px; margin: 0 auto; padding: 24px 24px 48px; }
a { color: var(--text-muted); font-size: 13px; }
.presenter { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 520px); gap: 20px; margin-top: 12px; }
.presenter-form { display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.buttons .el-button { margin: 0; }
.step { margin-top: 24px; padding: 22px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 3px; scroll-margin-top: 72px; }
h2 { margin: 0; font-size: 18px; }
.export-form { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 28px; margin: 12px 0; font-size: 13px; }
.field { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.voice { width: 240px; }
.volume { width: 140px; margin: 0 8px; }
.music-name { max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); }
.field .el-button { margin: 0; }
.export-alert { margin: 12px 0 0; overflow-wrap: anywhere; }
.export-buttons { margin-top: 12px; }
.hint { margin: 0; font-size: 13px; color: var(--text-muted); }
.alert { margin: 0 0 16px; padding: 10px 14px; font-size: 14px; background: var(--bg-card); border: 1px solid var(--warn); }
@media (max-width: 640px) {
  .main { padding: 16px 12px 32px; }
  .step { padding: 16px 12px; }
  .presenter { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .head { flex-wrap: wrap; position: static; padding: 8px 12px; }
  .logo, .sep { display: none; }
}
</style>
