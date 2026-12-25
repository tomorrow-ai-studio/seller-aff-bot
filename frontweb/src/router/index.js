import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'list',
      component: () => import('@/views/FilmList.vue'),
      meta: { title: 'Danh sách dự án' }
    },
    {
      path: '/san-pham/:id',
      redirect: (to) => ({ path: '/anh-video', query: { ...to.query, sp: to.params.id }, hash: '#thong-tin' })
    },
    {
      path: '/anh-video',
      name: 'product-media',
      component: () => import('@/views/ProductMedia.vue'),
      // Không có mã sản phẩm thì về danh sách để chọn
      beforeEnter: (to) => (to.query.sp ? true : '/'),
      meta: { title: 'Làm video' }
    },
    {
      path: '/san-pham/:id/kich-ban',
      redirect: (to) => ({ path: '/anh-video', query: { ...to.query, sp: to.params.id }, hash: '#kich-ban' })
    },
    {
      path: '/drama/:id',
      name: 'drama-detail',
      component: () => import('@/views/DramaDetail.vue'),
      meta: { title: 'Quản lý phim' }
    },
    {
      path: '/film/:id',
      name: 'film',
      component: () => import('@/views/FilmCreate.vue'),
      meta: { title: 'Tạo video AI' }
    },
    {
      path: '/film/:id/canvas',
      name: 'film-canvas',
      component: () => import('@/views/DramaCanvas.vue'),
      meta: { title: 'Chế độ canvas' }
    },
    {
      path: '/film/:id/dung-phim',
      name: 'video-editor',
      component: () => import('@/views/VideoEditor.vue'),
      meta: { title: 'Dựng phim' }
    },
    {
      path: '/studio',
      name: 'studio-list',
      component: () => import('@/views/StudioList.vue'),
      meta: { title: 'Canvas tự do' }
    },
    {
      path: '/studio/:id',
      name: 'studio',
      component: () => import('@/views/StudioCanvas.vue'),
      meta: { title: 'Canvas tự do' }
    },
    {
      path: '/ai-config',
      name: 'ai-config',
      component: () => import('@/views/AiConfig.vue'),
      meta: { title: 'Cấu hình AI' }
    },
    {
      path: '/free-create',
      name: 'free-create',
      component: () => import('@/views/FreeCreate.vue'),
      meta: { title: 'Sáng tác tự do' }
    },
    {
      path: '/media-library',
      name: 'media-library',
      component: () => import('@/views/MediaLibrary.vue'),
      meta: { title: 'Kho tư liệu media' }
    }
  ]
})

router.beforeEach((to) => {
  if (to.meta.title) {
    document.title = `${to.meta.title} - Video Bán Hàng`
  }
  return true
})

// Sau khi build lại, tab đang mở vẫn trỏ tới tên tệp cũ: tải lại trang đích một lần
router.onError((error, to) => {
  if (!/dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(error?.message || '')) return
  const key = 'reload-after-chunk-error'
  if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 10000) return
  sessionStorage.setItem(key, String(Date.now()))
  window.location.assign(router.resolve(to.fullPath).href)
})

export default router
