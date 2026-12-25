const promptOverridesService = require('../services/promptOverridesService');
const promptI18n = require('../services/promptI18n');
const response = require('../response');

// Siêu dữ liệu prompt: label / description khai báo tại đây; nội dung (default_body / locked_suffix) đọc động từ promptI18n
const PROMPT_META = [
  {
    key: 'story_expansion_system',
    label: 'Prompt tạo truyện',
    description: 'Điều khiển cách AI mở rộng tóm tắt truyện thành kịch bản hoàn chỉnh',
  },
  {
    key: 'storyboard_system',
    label: 'Prompt chia phân cảnh',
    description: 'Điều khiển cách AI chia kịch bản thành phương án phân cảnh (yêu cầu định dạng đầu ra đã khoá)',
  },
  {
    key: 'character_extraction',
    label: 'Prompt trích nhân vật',
    description: 'Điều khiển cách AI trích thông tin nhân vật từ kịch bản (yêu cầu định dạng đầu ra đã khoá)',
  },
  {
    key: 'scene_extraction',
    label: 'Prompt trích bối cảnh',
    description: 'Điều khiển cách AI trích bối cảnh nền từ kịch bản (phong cách/tỉ lệ và định dạng đầu ra đã khoá)',
  },
  {
    key: 'prop_extraction',
    label: 'Prompt trích đạo cụ',
    description: 'Điều khiển cách AI trích đạo cụ chính từ kịch bản (phong cách/tỉ lệ và định dạng đầu ra đã khoá)',
  },
  {
    key: 'storyboard_user_suffix',
    label: 'Yêu cầu định dạng đầu ra phân cảnh',
    description: 'Phần giải thích chi tiết các yếu tố, nối vào cuối prompt người dùng khi chia phân cảnh (định dạng JSON đầu ra đã khoá)',
  },
  {
    key: 'first_frame_prompt',
    label: 'Prompt ảnh khung đầu',
    description: 'Điều khiển cách AI tạo prompt ảnh cho khung đầu của phân cảnh (hình tĩnh trước hành động) (phong cách/tỉ lệ và định dạng JSON đã khoá)',
  },
  {
    key: 'key_frame_prompt',
    label: 'Prompt ảnh khung chính',
    description: 'Điều khiển cách AI tạo prompt ảnh cho khung chính của phân cảnh (khoảnh khắc cao trào hành động) (phong cách/tỉ lệ và định dạng JSON đã khoá)',
  },
  {
    key: 'last_frame_prompt',
    label: 'Prompt ảnh khung cuối',
    description: 'Điều khiển cách AI tạo prompt ảnh cho khung cuối của phân cảnh (hình tĩnh sau hành động) (phong cách/tỉ lệ và định dạng JSON đã khoá)',
  },
];

// default_body và locked_suffix đọc động từ promptI18n để luôn khớp với prompt lúc chạy
function getPromptDefinitions() {
  return PROMPT_META.map((m) => ({
    ...m,
    default_body: promptI18n.getDefaultPromptBody(m.key),
    locked_suffix: promptI18n.getLockedSuffix(m.key),
  }));
}

function routes(db, log) {
  return {
    list: (req, res) => {
      try {
        const defs = getPromptDefinitions();
        const overrides = promptOverridesService.listOverrides(db);
        const overrideMap = {};
        for (const o of overrides) overrideMap[o.key] = o.content;
        const prompts = defs.map((d) => ({
          key: d.key,
          label: d.label,
          description: d.description,
          default_body: d.default_body,
          locked_suffix: d.locked_suffix,
          current_body: overrideMap[d.key] || null,
          is_customized: !!overrideMap[d.key],
        }));
        response.success(res, { prompts });
      } catch (err) {
        log.error('prompts list', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    update: (req, res) => {
      const { key } = req.params;
      const { content } = req.body || {};
      const defs = getPromptDefinitions();
      if (!defs.some((d) => d.key === key)) {
        return response.badRequest(res, `Khoá prompt không xác định: ${key}`);
      }
      if (!content || !content.trim()) {
        return response.badRequest(res, 'content không được để trống');
      }
      try {
        promptOverridesService.setOverride(db, key, content.trim());
        promptI18n.setOverrideInMemory(key, content.trim());
        log.info('prompt override updated', { key });
        response.success(res, { ok: true, key });
      } catch (err) {
        log.error('prompts update', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    reset: (req, res) => {
      const { key } = req.params;
      const defs = getPromptDefinitions();
      if (!defs.some((d) => d.key === key)) {
        return response.badRequest(res, `Khoá prompt không xác định: ${key}`);
      }
      try {
        promptOverridesService.deleteOverride(db, key);
        promptI18n.clearOverrideInMemory(key);
        log.info('prompt override reset', { key });
        response.success(res, { ok: true, key });
      } catch (err) {
        log.error('prompts reset', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = { routes, getPromptDefinitions };
