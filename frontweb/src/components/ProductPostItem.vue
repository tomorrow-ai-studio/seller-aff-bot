<template>
  <div class="post">
    <p class="hint">App chuẩn bị video và mô tả, bạn tự đăng trong app TikTok trên điện thoại. App không đăng thay bạn và không cần mật khẩu TikTok.</p>

    <div v-if="post.blocks.length" class="alert">
      <strong>Chưa đăng được</strong>
      <ul>
        <li v-for="x in post.blocks" :key="x.text">{{ x.text }}. <el-button link type="primary" @click="$emit('go', x.step)">Tới bước đó</el-button></li>
      </ul>
    </div>
    <template v-else>
      <ul v-if="post.warnings.length" class="alert warnings">
        <li v-for="x in post.warnings" :key="x">{{ x }}</li>
      </ul>

      <div class="part">
        <h3>Mô tả bài đăng</h3>
        <el-input v-model="text" type="textarea" :autosize="{ minRows: 5, maxRows: 14 }" maxlength="2200" :disabled="writing" aria-label="Mô tả bài đăng" placeholder="Bấm Nhờ AI viết, hoặc tự gõ. Nên có câu nói rõ đây là quảng cáo." @change="save" />
        <p v-if="post.status === 'error'" class="problem">Chưa viết được: {{ post.error_msg }}</p>
        <p v-for="x in problems" :key="x" class="problem">{{ x }}</p>
        <div class="actions">
          <el-button :loading="writing" :disabled="locked" @click="write">{{ writing ? 'AI đang viết' : text ? 'Nhờ AI viết lại' : 'Nhờ AI viết' }}</el-button>
          <el-button :disabled="!text.trim() || writing" @click="copy(text, 'mô tả')">Chép mô tả</el-button>
          <el-button @click="copy(post.product, 'tên sản phẩm')">Chép tên sản phẩm</el-button>
        </div>
      </div>

      <div class="part">
        <h3>Đưa video sang TikTok</h3>
        <div class="actions">
          <el-button v-if="shareable" type="primary" :loading="loading" @click="share">{{ shareLabel({ loading, ready: !!file }) }}</el-button>
          <a :href="staticUrl(path)" :download="downloadName(s.script.title, path)">Tải video về máy</a>
        </div>
        <p class="hint">{{ shareable ? 'Chọn TikTok trong bảng chia sẻ. Không thấy TikTok thì tải video về rồi chọn nó khi tạo bài.' : 'Mở trang này trên điện thoại để chia sẻ thẳng sang TikTok, hoặc tải video về.' }}</p>
      </div>
    </template>

    <div class="part">
      <h3>Trên TikTok, trước khi bấm Đăng</h3>
      <div class="checks">
        <el-checkbox v-model="cart">Đã gắn đúng sản phẩm vào giỏ hàng</el-checkbox>
        <!-- Lấy ngược trạng thái đã lưu, để lần lưu hỏng không làm lệch dấu -->
        <el-checkbox :model-value="!!s.check?.labeled" :disabled="locked" @change="act(() => productAPI.setLabel(id, !s.check?.labeled))">Đã bật nhãn nội dung do AI tạo</el-checkbox>
        <el-checkbox v-model="declared">Đã bật khai báo nội dung quảng cáo</el-checkbox>
      </div>
    </div>

    <form class="part" @submit.prevent="record">
      <h3>Ghi lại video đã đăng</h3>
      <ul v-if="post.posts.length" class="posts">
        <li v-for="p in post.posts" :key="p.id">
          <a :href="p.url" target="_blank" rel="noopener">Xem trên TikTok</a>
          <span>{{ postedText(p) }}</span>
          <el-button link :disabled="locked" :aria-label="`Bỏ ghi: ${postedText(p)}`" @click="remove(p)">Bỏ ghi</el-button>
        </li>
      </ul>
      <div class="fields">
        <label class="wide">Link video
          <el-input v-model="url" inputmode="url" placeholder="Trên TikTok: Chia sẻ, Sao chép liên kết, rồi dán vào đây" />
        </label>
        <label>Tài khoản
          <el-input :model-value="accountIn(url) || name" :disabled="!!accountIn(url)" placeholder="ten_tai_khoan" maxlength="60" autocapitalize="off" @update:model-value="(v) => (name = v)" />
        </label>
        <label>Ngày đăng
          <el-input v-model="time" type="datetime-local" />
        </label>
      </div>
      <p v-if="missing" class="problem">Còn mục chưa đánh dấu ở trên. Bài đã đăng thì vẫn ghi được, nhưng hãy mở TikTok kiểm tra lại.</p>
      <div class="actions">
        <el-button native-type="submit" :disabled="locked || !url.trim()">Ghi đã đăng</el-button>
      </div>
    </form>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { productAPI } from '@/api/products'
import { downloadName, finalPath, staticUrl } from '@/utils/productExport'
import { accountIn, canShareVideo, localInput, postedText, shareFile, shareLabel } from '@/utils/productPost'

const props = defineProps({
  s: { type: Object, required: true },
  account: { type: String, default: '' }, // tài khoản dùng lần gần nhất
  locked: Boolean,
  act: { type: Function, required: true }, // chạy việc rồi tải lại trang, trả về true nếu xong
})
defineEmits(['go'])
const id = props.s.script.id
const post = computed(() => props.s.post)
const path = computed(() => finalPath(props.s))
const writing = computed(() => post.value.status === 'running')

// ---- Mô tả ----
const text = ref(post.value.caption)
// Đang gõ dở mà trang tự tải lại thì giữ phần đang gõ
watch(() => post.value.caption, (next, old) => { if (text.value === old) text.value = next })
const problems = computed(() => (text.value === post.value.caption && !writing.value ? post.value.problems : []))
const save = () => props.act(() => productAPI.saveCaption(id, text.value))
async function write() {
  if (text.value.trim()) {
    try {
      await ElMessageBox.confirm('Mô tả đang có sẽ được thay bằng bản mới.', 'Nhờ AI viết lại?', { confirmButtonText: 'Viết lại', cancelButtonText: 'Giữ như cũ' })
    } catch (_) { return }
  }
  text.value = post.value.caption // phần gõ mà chưa lưu được thì bỏ, để bản mới hiện ra
  await props.act(() => productAPI.writeCaption(id))
}
async function copy(value, label) {
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success(`Đã chép ${label}`)
  } catch (_) {
    ElMessage.error(`Trình duyệt không cho chép ${label}, hãy chọn và chép tay`)
  }
}

// ---- Chia sẻ ----
const shareable = canShareVideo()
const loading = ref(false)
const file = ref(null)
watch(path, () => { file.value = null })
async function share() {
  try {
    if (!file.value) {
      loading.value = true
      const from = path.value
      const res = await fetch(staticUrl(from))
      if (!res.ok) throw new Error(res.status === 401 ? 'Phiên đăng nhập đã hết, hãy tải lại trang' : 'Không tải được video')
      const blob = await res.blob()
      if (from !== path.value) return
      file.value = new File([blob], downloadName(props.s.script.title, from), { type: 'video/mp4' })
      loading.value = false
    }
    // 'again': nút đã đổi chữ để mời bấm lần nữa
    await shareFile(file.value)
  } catch (e) {
    ElMessage.error(`Chưa chia sẻ được: ${e.message}. Bạn có thể tải video về máy.`)
  } finally {
    loading.value = false
  }
}

// ---- Đã đăng ----
const cart = ref(false)
const declared = ref(false)
const missing = computed(() => !!url.value.trim() && !(cart.value && declared.value && props.s.check?.labeled))
const url = ref('')
const name = ref(props.account)
watch(() => props.account, (next) => { name.value ||= next })
const time = ref(localInput())
async function record() {
  const body = { url: url.value, account: accountIn(url.value) || name.value, posted_at: time.value ? new Date(time.value).toISOString() : '' }
  if (!await props.act(() => productAPI.addPost(id, body))) return
  url.value = ''
  time.value = localInput()
  ElMessage.success('Đã ghi lại')
}
async function remove(p) {
  try {
    await ElMessageBox.confirm('Chỉ bỏ ghi chép trong app, video trên TikTok vẫn còn.', 'Bỏ ghi lần đăng này?', { confirmButtonText: 'Bỏ ghi', cancelButtonText: 'Giữ lại' })
  } catch (_) { return }
  await props.act(() => productAPI.removePost(id, p.id))
}
</script>

<style scoped>
.post { max-width: 760px; font-size: 14px; }
h3 { margin: 0 0 8px; font-size: 15px; }
.part { margin-top: 24px; }
.hint, .problem { margin: 6px 0 0; font-size: 13px; overflow-wrap: anywhere; }
.hint { color: var(--text-muted); }
.problem { color: var(--warn); }
.alert { margin: 16px 0 0; padding: 10px 14px; border: 1px solid var(--warn); }
.alert ul, .warnings { list-style-position: outside; }
.alert ul { margin: 6px 0 0; padding-left: 18px; }
.warnings { padding-left: 32px; }
.warnings li + li, .alert ul li + li { margin-top: 4px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px; }
.actions .el-button { margin: 0; }
a { color: var(--text-muted); font-size: 13px; }
.checks { display: grid; gap: 8px; justify-items: start; }
.checks .el-checkbox { height: auto; margin: 0; white-space: normal; }
.posts { display: grid; gap: 6px; margin: 0 0 12px; padding: 0; list-style: none; font-size: 13px; }
.posts li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; font-size: 13px; }
.fields label { display: grid; gap: 4px; min-width: 0; }
.wide { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .fields { grid-template-columns: minmax(0, 1fr); }
  .actions .el-button { min-height: 40px; }
}
</style>
