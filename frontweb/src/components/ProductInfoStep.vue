<template>
  <section>
    <div class="top">
      <h2>1. Thông tin sản phẩm</h2>
      <div v-if="product" class="actions">
        <el-button :loading="store.locked" @click="store.analyze()">{{ store.locked ? 'AI đang xem' : 'Nhờ AI chọn ảnh và rút thông tin' }}</el-button>
        <el-button :type="product.status === 'approved' ? '' : 'primary'" :loading="approving" :disabled="store.locked" @click="approve">
          {{ product.status === 'approved' ? 'Cập nhật dự án' : 'Duyệt sản phẩm' }}
        </el-button>
      </div>
    </div>
    <p v-if="store.failed" class="hint">Không mở được sản phẩm này.</p>
    <template v-if="product">
      <p v-if="product.error_msg" class="alert">{{ product.error_msg }}</p>
      <p v-if="product.ai_status === 'error'" class="alert">AI chưa xem được: {{ product.ai_error }}. Bạn vẫn có thể tự chọn ảnh và thông tin.</p>

      <fieldset :disabled="store.locked" class="fields">
      <div class="part">
        <h3>Tên sản phẩm</h3>
        <el-input v-model="product.title" :disabled="store.locked" maxlength="500" aria-label="Tên sản phẩm" @change="store.save({ title: product.title })" />
        <p class="hint">
          <span v-if="product.data.price">Giá trên trang: {{ product.data.price }}. </span>
          <span v-if="product.data.shop">Shop: {{ product.data.shop }}. </span>
          <a :href="product.url" target="_blank" rel="noopener">Mở trang TikTok</a>
        </p>
      </div>

      <div class="part">
        <h3>Tiếp thị liên kết</h3>
        <el-checkbox v-model="product.showcase" class="showcase" :disabled="store.locked" @change="store.save({ showcase: product.showcase })">Đã thêm vào gian hàng affiliate trên TikTok</el-checkbox>
        <label class="commission">Hoa hồng
          <el-input-number v-model="product.commission" :min="0" :max="100" :precision="1" :controls="false" :value-on-clear="null" :disabled="store.locked" aria-label="Hoa hồng, phần trăm" @change="store.save({ commission: product.commission ?? null })" />%
        </label>
        <p class="hint">Chưa thêm vào gian hàng thì không gắn được sản phẩm vào video. Nên thêm trước khi tạo video để khỏi mất tiền.</p>
      </div>

      <div class="part">
        <div class="section-head">
          <h3>Thông tin được nói trong video ({{ usedFacts }})</h3>
          <el-button :disabled="store.locked" @click="store.addFact()">Thêm thông tin</el-button>
        </div>
        <p v-if="conflicts.length" class="alert">Thông tin trái nhau, hãy chọn một ý đúng: {{ conflicts.join(', ') }}. Chưa chọn thì video không nói tới.</p>
        <ul class="facts">
          <li v-for="(f, i) in product.facts" :key="f.key" class="fact">
            <el-checkbox :model-value="f.use" :disabled="store.locked" :aria-label="'Dùng: ' + f.text" @change="(v) => store.setFacts(toggleFact(product.facts, f, v))" />
            <div class="fact-body">
              <el-input v-model="f.text" :disabled="store.locked" maxlength="300" placeholder="Ví dụ: Giấy mềm, không bột" @change="store.setFacts(product.facts)" />
              <p class="hint">
                <strong v-if="f.group">Trái nhau: {{ f.group }}. </strong>
                <template v-if="f.source === 'Bạn nhập'">Bạn nhập</template>
                <template v-else-if="f.source">{{ f.source }}: “{{ f.quote }}”</template>
                <template v-else>Không tìm thấy câu gốc trên trang, hãy kiểm tra trước khi dùng</template>
              </p>
            </div>
            <el-button text type="danger" :disabled="store.locked" @click="store.setFacts(product.facts.filter((_, n) => n !== i))">Xoá</el-button>
          </li>
        </ul>
        <p v-if="!product.facts.length" class="hint">Chưa có thông tin nào.</p>
      </div>

      <div class="part">
        <h3>Mô tả gốc</h3>
        <el-input v-model="product.data.description" type="textarea" :disabled="store.locked" :autosize="{ minRows: 3, maxRows: 8 }" aria-label="Mô tả gốc" placeholder="Trang này không có mô tả bằng chữ. Bạn có thể dán mô tả vào đây." @change="store.save({ description: product.data.description })" />
      </div>
      </fieldset>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { openConflicts, toggleFact } from '@/utils/productReview'

const props = defineProps({ store: { type: Object, required: true } }) // từ useProduct
const emit = defineEmits(['approved'])
const product = computed(() => props.store.product)
const usedFacts = computed(() => product.value.facts.filter((f) => f.use).length)
const conflicts = computed(() => openConflicts(product.value.facts))

const approving = ref(false)
async function approve() {
  const first = product.value.status !== 'approved'
  approving.value = true
  try {
    await props.store.approve()
    ElMessage.success(first ? 'Đã duyệt sản phẩm' : 'Đã cập nhật dự án')
    if (first) emit('approved')
  } catch (_) { /* request đã báo lỗi */ } finally {
    approving.value = false
  }
}
</script>

<style scoped>
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 16px; }
h2 { margin: 0; font-size: 18px; }
h3 { margin: 0 0 8px; font-size: 15px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.actions .el-button { margin: 0; }
.fields { border: 0; margin: 0; padding: 0; min-width: 0; }
.part + .part { margin-top: 24px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.section-head h3 { margin: 0; }
.hint { margin: 6px 0 0; font-size: 13px; color: var(--text-muted); overflow-wrap: anywhere; }
.hint a { color: inherit; text-decoration: underline; }
.alert { margin: 0 0 16px; padding: 10px 14px; font-size: 14px; border: 1px solid var(--warn); }
.showcase { height: auto; white-space: normal; }
.commission { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 14px; }
.commission .el-input-number { width: 90px; }
.facts { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.fact { display: flex; align-items: flex-start; gap: 12px; padding: 12px; background: var(--bg-inner); }
.fact-body { flex: 1; min-width: 0; }
</style>
