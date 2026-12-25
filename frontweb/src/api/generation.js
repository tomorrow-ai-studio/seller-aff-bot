import request from '@/utils/request'

export const generationAPI = {
  /**
   * @param {string|number} dramaId
   * @param {{ episode_id?: string|number, outline?: string, count?: number, model?: string }} [options] - episode_id dùng để gắn với tập này, outline là cốt truyện/tóm tắt kịch bản
   */
  generateCharacters(dramaId, options = {}) {
    const body = { drama_id: dramaId }
    if (options.episode_id != null) body.episode_id = options.episode_id
    if (options.outline != null && String(options.outline).trim()) body.outline = options.outline
    if (options.count != null) body.count = options.count
    if (options.model != null) body.model = options.model
    return request.post('/generation/characters', body)
  },
  /** Tạo kịch bản từ cốt truyện + phong cách/thể loại/số tập; khi truyền drama_id thì tạo bất đồng bộ, lưu vào kho và trả về { task_id, status } */
  generateStory(body) {
    return request.post('/generation/story', body)
  }
}
