import { createApp, h } from 'vue'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
// Khởi tạo giao diện (phải chạy trước khi mount)
import './composables/useTheme.js'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { ElConfigProvider, ElMessage } from 'element-plus'
import 'element-plus/dist/index.css'
// Nạp sau Element Plus để bộ biến màu ghi đè được
import './styles/theme.css'
import vi from 'element-plus/dist/locale/vi.mjs'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import App from './App.vue'
import router from './router'
import { groupErrors } from './utils/groupErrors.js'
import { watchLogin } from './utils/login.js'

groupErrors(ElMessage)
watchLogin(window)

const app = createApp({
  name: 'RootProvider',
  render() {
    return h(
      ElConfigProvider,
      {
        message: {
          duration: 5000,
          showClose: true,
          offset: 28,
        },
      },
      () => h(App)
    )
  },
})
const pinia = createPinia()

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(pinia)
app.use(router)
app.use(ElementPlus, { locale: vi })
app.mount('#app')
