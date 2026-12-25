// Cấu hình nhanh: nhập một API Key, tạo sẵn các cấu hình cho một nhà cung cấp.
const ARK = 'https://ark.cn-beijing.volces.com/api/v3'
const AGNES = 'https://apihub.agnes-ai.com/v1'
const DASHSCOPE = 'https://dashscope.aliyuncs.com'
const SEEDREAM = ['doubao-seedream-5-0-flash-260915', 'doubao-seedream-5-0-pro-260628']
const AGNES_IMAGE = ['agnes-image-2.5-flash', 'agnes-image-2.1-flash']

export const ONE_KEY_PRESETS = [
  {
    id: 'volc',
    button: 'Cấu hình nhanh Volcengine',
    type: 'success',
    title: 'Cấu hình nhanh Volcengine (Ark)',
    keyUrl: 'https://console.volcengine.com/ark',
    keyHint: 'Vào Quản lý API Key → Tạo API Key. Ảnh và video cần bật mô hình Seedream 5.0, Seedance 2.0 trong bảng điều khiển.',
    configs: [
      { service_type: 'text', name: 'Volcengine - văn bản', base_url: ARK, provider: 'volcengine', model: ['deepseek-v4-flash-ga-260731', 'doubao-seed-2-1-lite-260915'] },
      { service_type: 'image', name: 'Volcengine Seedream - tạo ảnh', base_url: ARK, provider: 'volcengine', model: SEEDREAM },
      { service_type: 'storyboard_image', name: 'Volcengine Seedream - ảnh phân cảnh', base_url: ARK, provider: 'volcengine', model: SEEDREAM },
      { service_type: 'video', name: 'Volcengine Seedance - video', base_url: ARK, provider: 'volces', model: ['doubao-seedance-2-0-fast-260128', 'doubao-seedance-2-0-260128'] },
    ],
  },
  {
    id: 'agnes',
    button: 'Cấu hình nhanh Agnes',
    type: 'success',
    title: 'Cấu hình nhanh Agnes AI',
    keyUrl: 'https://platform.agnes-ai.com/settings/apiKeys',
    keyHint: 'Vào Settings → API Keys → Create new secret key. Một khoá dùng cho cả văn bản, ảnh và video.',
    configs: [
      { service_type: 'text', name: 'Agnes - văn bản', base_url: AGNES, provider: 'agnes', api_protocol: 'openai', model: ['agnes-3.0-flash', 'agnes-2.5-flash'] },
      { service_type: 'image', name: 'Agnes - tạo ảnh', base_url: AGNES, provider: 'agnes', api_protocol: 'openai', model: AGNES_IMAGE },
      { service_type: 'storyboard_image', name: 'Agnes - ảnh phân cảnh', base_url: AGNES, provider: 'agnes', api_protocol: 'openai', model: AGNES_IMAGE },
      { service_type: 'video', name: 'Agnes - video', base_url: AGNES, provider: 'agnes', api_protocol: 'agnes', endpoint: '/videos', query_endpoint: '/agnesapi', model: ['agnes-video-2.5-flash', 'agnes-video-2.5', 'agnes-video-v2.0'] },
    ],
  },
  {
    id: 'tongyi',
    button: 'Cấu hình nhanh Tongyi',
    type: 'info',
    title: 'Cấu hình nhanh Tongyi (Qwen / Wan)',
    keyUrl: 'https://bailian.console.aliyun.com/',
    keyHint: 'Bật dịch vụ Bailian, vào API Key → Tạo API Key (dạng sk-…).',
    configs: [
      { service_type: 'text', name: 'Qwen - văn bản', base_url: `${DASHSCOPE}/compatible-mode/v1`, provider: 'qwen', model: ['qwen-plus'] },
      { service_type: 'image', name: 'Wan - tạo ảnh', base_url: DASHSCOPE, provider: 'dashscope', model: ['wan2.6-image'] },
      { service_type: 'image', name: 'Qwen Image - tạo ảnh', base_url: DASHSCOPE, provider: 'qwen_image', model: ['qwen-image-3.0', 'qwen-image-3.0-pro'], is_default: false },
      { service_type: 'storyboard_image', name: 'Wan - ảnh phân cảnh', base_url: DASHSCOPE, provider: 'dashscope', model: ['wan2.6-image'] },
      { service_type: 'video', name: 'Wan - video', base_url: DASHSCOPE, provider: 'dashscope', model: ['wan2.2-kf2v-flash'] },
    ],
  },
  {
    id: 'seedance2',
    button: 'Cấu hình nhanh Seedance2 giá rẻ',
    type: 'warning',
    title: 'Cấu hình nhanh Seedance2 giá rẻ',
    keyUrl: 'https://workbench.ohmybb.xyz/',
    keyHint: 'Đây là máy chủ trung gian của bên thứ ba, không phải nhà cung cấp chính thức. Khoá dạng vw_… chỉ hiện một lần.',
    configs: [
      {
        service_type: 'video', name: 'Seedance2 giá rẻ - video', provider: 'cheap_seedance2', api_protocol: 'sora',
        base_url: 'https://workbench.ohmybb.xyz/api/openai', endpoint: '/v1/videos', query_endpoint: '/v1/videos/{taskId}',
        model: ['mb-minimax-h3-f-fast-480p', 'doubao-seedance-2-0-mini-480p', 'wb-seedance-2-fast', 'seedance2.5-full-480p', 'mb-seedance2.5-480p', 'yk-seedance-mini', 'yk-seedance2.0-fast', 'yk-seedance2.0'],
        settings: JSON.stringify({ supports_universal_omni: true }),
      },
    ],
  },
]

export function buildOneKeyPayloads(preset, apiKey) {
  const key = String(apiKey || '').trim()
  return preset.configs.map((cfg) => ({
    ...cfg,
    api_key: key,
    default_model: cfg.model[0] || null,
    priority: 10,
    is_default: cfg.is_default !== false,
  }))
}
