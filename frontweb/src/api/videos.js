import request from '@/utils/request'

export const videosAPI = {
  list(params) {
    return request.get('/videos', { params: params || {} })
  },
  /** Tạo tác vụ tạo video cho một phân cảnh, body: { drama_id, storyboard_id, prompt, image_url?, model?, ... } */
  create(body) {
    return request.post('/videos', body)
  },
  /** "Video từ ảnh": dựng bằng ffmpeg trên máy, không tốn phí */
  fromStoryboard(body) {
    return request.post('/videos/from-storyboard', body)
  },
  /** Sau khi thất bại thì dùng lại task phía trên đã lưu để tiếp tục thăm dò, trả về bản ghi video_generations (gồm task_id) */
  resumePoll(id) {
    return request.post(`/videos/${id}/resume-poll`)
  },
  /** Trích khung hình cuối cùng của video ra ảnh PNG, trả về { local_path } */
  lastFrame(id) {
    return request.post(`/videos/${id}/last-frame`)
  },
}
