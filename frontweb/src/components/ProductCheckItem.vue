<template>
  <div v-if="canCheck(s)" class="check">
    <strong>Kiểm tra trước khi đăng</strong>
    <div role="status">
      <p v-for="x in checkMessages(check)" :key="x.text" :class="x.kind">{{ x.text }}</p>
    </div>
    <ul v-if="issues.length" class="issues">
      <li v-for="(x, i) in issues" :key="i">{{ issueText(x) }}</li>
    </ul>
    <p v-if="check.similar" class="problem">
      Kịch bản giống khoảng {{ check.similar.percent }}% với <router-link :to="similarLink(check.similar)">{{ check.similar.title || 'một kịch bản khác' }}</router-link>. Nên đổi lời hoặc cảnh trước khi đăng.
    </p>
    <div class="actions">
      <el-button size="small" :loading="isChecking(check)" :disabled="locked" @click="$emit('check')">{{ checkButton(check) }}</el-button>
    </div>
    <div class="actions">
      <a :href="productAPI.evidenceUrl(s.script.id)" download :aria-label="`Tải bằng chứng: ${s.script.title}`">Tải bằng chứng</a>
    </div>
    <p class="hint">Dùng khi cần kháng nghị với TikTok. Tệp gồm video, ảnh đã dùng và mô tả đã gửi.</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { productAPI } from '@/api/products'
import { canCheck, checkButton, checkIssues, checkMessages, isChecking, issueText, similarLink } from '@/utils/productCheck'

const props = defineProps({
  s: { type: Object, required: true },
  locked: Boolean,
})
defineEmits(['check'])
const check = computed(() => props.s.check)
const issues = computed(() => checkIssues(check.value))
</script>

<style scoped>
.check { min-width: 0; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border-color); font-size: 13px; }
.hint, .problem { margin: 4px 0 0; font-size: 12px; overflow-wrap: anywhere; }
.hint { color: var(--text-muted); }
.problem { color: var(--warn); }
.problem a { color: inherit; }
.issues { display: grid; gap: 4px; margin: 4px 0 0; padding-left: 18px; font-size: 12px; overflow-wrap: anywhere; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; }
.actions a { color: var(--text-muted); font-size: 13px; }
</style>
