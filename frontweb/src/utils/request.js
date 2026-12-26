import axios from 'axios'
import { ElMessage } from 'element-plus'
import { goToLogin } from './login.js'

const request = axios.create({
  baseURL: '/api/v1',
  timeout: 600000,
  headers: { 'Content-Type': 'application/json' }
})

request.interceptors.response.use(
  (response) => {
    // Kiểu blob trả thẳng dữ liệu gốc, không bóc JSON
    if (response.config?.responseType === 'blob') {
      return response.data
    }
    const res = response.data
    if (res.success !== false) {
      return res.data !== undefined ? res.data : res
    }
    return Promise.reject(new Error(res.error?.message || 'Yêu cầu thất bại'))
  },
  (error) => {
    if (error.response?.headers?.['x-login-required']) {
      goToLogin(window)
      return Promise.reject(error)
    }
    // Lấy thông báo lỗi thật từ backend (ưu tiên message của API, thay vì thông báo chung của axios "status code 500")
    const backendMsg = error.response?.data?.error?.message
    const msg = backendMsg || error.message || 'Lỗi mạng'
    ElMessage.error(msg)
    // Ghi lỗi thật vào message để khối catch của component dùng e.message đọc được ngay
    if (backendMsg) error.message = backendMsg
    return Promise.reject(error)
  }
)

export default request
