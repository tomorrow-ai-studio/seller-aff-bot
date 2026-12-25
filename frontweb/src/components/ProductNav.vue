<template>
  <nav class="product-nav" :class="{ collapsed }" aria-label="Các bước làm video">
    <div class="nav-head">
      <span class="nav-title">Các bước</span>
      <button type="button" class="nav-toggle" :aria-expanded="!collapsed" :aria-label="collapsed ? 'Mở rộng cột bước' : 'Thu gọn cột bước'" @click="toggle">
        <el-icon><Expand v-if="collapsed" /><Fold v-else /></el-icon>
      </button>
    </div>
    <ol class="steps">
      <li v-for="(x, i) in steps" :key="x.key">
        <router-link :to="{ query: $route.query, hash: '#' + x.key }" replace class="step" :class="['is-' + x.status, { on: x.key === active }]" :title="`${x.label}: ${STATUS[x.status]}`" :aria-label="`${x.label}: ${STATUS[x.status]}`" :aria-current="x.key === active ? 'location' : undefined" @click="scrollTo(x.key)">
          <span class="rail" aria-hidden="true">
            <i :class="{ hide: !i, filled: i && steps[i - 1].status === 'done' }"></i>
            <span class="dot">
              <el-icon v-if="x.status === 'done'"><Check /></el-icon>
              <el-icon v-else-if="x.status === 'generating'" class="spin"><Loading /></el-icon>
              <template v-else>{{ i + 1 }}</template>
            </span>
            <i :class="{ hide: i === steps.length - 1, filled: x.status === 'done' }"></i>
          </span>
          <span class="label">{{ x.label }}</span>
          <el-icon v-if="x.status === 'partial'" class="warning"><WarningFilled /></el-icon>
        </router-link>
      </li>
    </ol>
  </nav>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, Expand, Fold, Loading, WarningFilled } from '@element-plus/icons-vue'
import { productSteps } from '@/utils/productSteps'

const STATUS = { done: 'Đã xong', generating: 'Đang làm', partial: 'Cần xem lại', pending: 'Chưa làm' }

const props = defineProps({
  product: { type: Object, default: null },
  board: { type: Object, default: null },
  script: { type: Number, default: null },
})
const steps = computed(() => productSteps(props))

// Bước đang mở là phần cuối cùng đã cuộn tới đầu màn hình; cuối trang thì là bước cuối
const active = ref('thong-tin')
function spy() {
  const page = document.documentElement
  const passed = steps.value.filter((x) => document.getElementById(x.key)?.getBoundingClientRect().top <= 140)
  active.value = (window.scrollY > 0 && window.innerHeight + window.scrollY >= page.scrollHeight - 4 ? steps.value.at(-1) : passed.at(-1) || steps.value[0]).key
}
onMounted(() => window.addEventListener('scroll', spy, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', spy))

// Bấm lại đúng bước đang mở vẫn cuộn về chỗ đó
const scrollTo = (key) => document.getElementById(key)?.scrollIntoView({ behavior: 'smooth' })

const KEY = 'product-nav-collapsed'
const collapsed = ref(localStorage.getItem(KEY) === '1')
function toggle() {
  collapsed.value = !collapsed.value
  localStorage.setItem(KEY, collapsed.value ? '1' : '0')
}
</script>

<style>
/* Trang có cột bước thì chừa chỗ bên trái */
:has(> .product-nav) { padding-left: 200px; }
:has(> .product-nav.collapsed) { padding-left: 48px; }
@media (max-width: 768px) {
  :has(> .product-nav) { padding-left: 48px; }
}
</style>

<style scoped>
.product-nav { position: fixed; inset: 0 auto 0 0; z-index: 110; box-sizing: border-box; width: 200px; padding: 14px 10px; overflow: hidden auto; background: var(--bg-inner); border-right: 1px solid var(--border-color); }
.nav-head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 8px; border-bottom: 1px solid var(--border-color); }
.nav-title { font-size: 13px; font-weight: 600; color: var(--text-muted); }
.nav-toggle { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; background: none; border: 0; border-radius: 3px; color: var(--text-muted); font-size: 16px; cursor: pointer; }
.nav-toggle:hover, .step:hover { background: color-mix(in srgb, var(--text-primary) 8%, transparent); }
.steps { list-style: none; margin: 8px 0 0; padding: 0; }
.step { --tone: var(--text-muted); display: flex; align-items: center; gap: 8px; height: 40px; padding-right: 6px; border-radius: 3px; color: var(--tone); font-size: 13px; font-weight: 500; text-decoration: none; }
.step.is-done { --tone: var(--ok); }
.step.is-partial { --tone: var(--warn); }
.step.is-generating { --tone: var(--info); }
.step.on { background: color-mix(in srgb, var(--text-primary) 10%, transparent); font-weight: 700; }
.rail { flex: 0 0 26px; align-self: stretch; display: flex; flex-direction: column; align-items: center; }
.rail > i { flex: 1; width: 2px; background: color-mix(in srgb, var(--text-primary) 10%, transparent); }
.rail > i.filled { background: color-mix(in srgb, var(--ok) 50%, transparent); }
.rail > i.hide { visibility: hidden; }
.dot { box-sizing: border-box; display: grid; place-items: center; width: 22px; height: 22px; border: 2px solid color-mix(in srgb, var(--tone) 50%, transparent); border-radius: 50%; background: color-mix(in srgb, var(--tone) 12%, transparent); font-size: 11px; font-weight: 700; line-height: 1; }
.label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.warning { flex: none; }
.spin { animation: product-nav-spin 1s linear infinite; }
@keyframes product-nav-spin { to { transform: rotate(360deg); } }
.collapsed { width: 48px; }
.collapsed .nav-head { justify-content: center; }
.collapsed .nav-title, .collapsed .label, .collapsed .warning { display: none; }
.collapsed .step { padding: 0; }
@media (max-width: 768px) {
  .product-nav { width: 48px; }
  .nav-head, .label, .warning { display: none; }
  .step { padding: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .spin { animation: none; }
}
</style>
