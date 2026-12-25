<template>
  <section>
    <div class="top">
      <h2>4. Đạo cụ</h2>
      <el-button v-if="product" :loading="store.uploading" :disabled="store.locked" @click="fileInput.click()">Thêm ảnh</el-button>
      <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="upload" />
    </div>
    <p class="hint">Ảnh thật của sản phẩm. Bấm vào ảnh để chọn hoặc bỏ, nên có 3–6 ảnh thấy rõ sản phẩm, ít chữ. Mỗi video chỉ gửi những ảnh mà các cảnh trong kịch bản dùng tới.</p>
    <template v-if="product">
      <p class="hint">Đang dùng {{ product.images.filter((x) => x.use).length }}/{{ product.images.length }} ảnh.</p>
      <div class="images">
        <div v-for="x in product.images" :key="x.path" class="image" :class="{ used: x.use }">
          <button type="button" class="pick" :aria-pressed="x.use" :aria-label="x.use ? 'Bỏ ảnh này' : 'Chọn ảnh này'" :disabled="store.locked" @click="store.setImage(x, { use: !x.use })">
            <img :src="'/static/' + x.path" alt="" loading="lazy" />
          </button>
          <div class="foot">
            <span>{{ x.main ? 'Ảnh chính' : IMAGE_KIND[x.kind] || '' }}</span>
            <el-button v-if="!x.main" text size="small" :disabled="store.locked" @click="store.setImage(x, { main: true })">Đặt chính</el-button>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { IMAGE_KIND } from '@/utils/productReview'

const props = defineProps({ store: { type: Object, required: true } }) // từ useProduct
const product = computed(() => props.store.product)
const fileInput = ref(null)

function upload(event) {
  const files = [...event.target.files]
  event.target.value = ''
  if (files.length) props.store.upload(files)
}
</script>

<style scoped>
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 6px; }
h2 { margin: 0; font-size: 18px; }
.hint { margin: 0 0 6px; font-size: 13px; color: var(--text-muted); }
.images { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin-top: 12px; }
.image { background: var(--bg-inner); border: 2px solid transparent; }
.image.used { border-color: var(--accent); }
.pick { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
.pick img { display: block; width: 100%; aspect-ratio: 1; object-fit: contain; background: #fff; }
.image:not(.used) img { opacity: 0.45; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 4px; min-height: 32px; padding: 0 8px; font-size: 12px; color: var(--text-muted); white-space: nowrap; }
</style>
