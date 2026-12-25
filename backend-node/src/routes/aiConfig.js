const aiConfigService = require('../services/aiConfigService');
const response = require('../response');
const codexImage = require('../services/codexImageProvider');

function list(db) {
  return (req, res) => {
    const list = aiConfigService.listConfigs(db, req.query.service_type);
    response.success(res, list);
  };
}

function get(db) {
  return (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return response.badRequest(res, 'ID cấu hình không hợp lệ');
    const config = aiConfigService.getConfig(db, id);
    if (!config) return response.notFound(res, 'Cấu hình không tồn tại');
    response.success(res, config);
  };
}

function vendorLock(cfg) {
  return (req, res) => {
    const status = aiConfigService.getVendorLockStatus(cfg);
    response.success(res, status);
  };
}

function create(db, log, cfg) {
  return (req, res) => {
    if (aiConfigService.getVendorLockStatus(cfg).enabled) {
      return response.badRequest(res, 'Đang ở chế độ khoá nhà cung cấp, không được thêm cấu hình');
    }
    const body = req.body || {};
    if (!body.service_type || !body.name || !body.provider || !body.base_url) {
      return response.badRequest(res, 'Thiếu trường bắt buộc: service_type, name, provider, base_url');
    }
    if (body.api_key === undefined || body.api_key === null) {
      return response.badRequest(res, 'Thiếu trường bắt buộc: api_key');
    }
    try {
      const config = aiConfigService.createConfig(db, log, {
        ...body,
        model: body.model ?? [],
      });
      response.created(res, config);
    } catch (err) {
      log.errorw('Create AI config failed', { error: err.message });
      response.internalError(res, 'Tạo thất bại');
    }
  };
}

function update(db, log, cfg) {
  return (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return response.badRequest(res, 'ID cấu hình không hợp lệ');

    let body = req.body || {};
    // Ở chế độ khoá chỉ được sửa api_key, default_model, is_default
    if (aiConfigService.getVendorLockStatus(cfg).enabled) {
      const allowed = {};
      if (body.api_key !== undefined) allowed.api_key = body.api_key;
      if (body.default_model !== undefined) allowed.default_model = body.default_model;
      if (body.is_default !== undefined) allowed.is_default = body.is_default;
      body = allowed;
    }

    const config = aiConfigService.updateConfig(db, log, id, body);
    if (!config) return response.notFound(res, 'Cấu hình không tồn tại');
    response.success(res, config);
  };
}

function remove(db, log, cfg) {
  return (req, res) => {
    if (aiConfigService.getVendorLockStatus(cfg).enabled) {
      return response.badRequest(res, 'Đang ở chế độ khoá nhà cung cấp, không được xoá cấu hình');
    }
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return response.badRequest(res, 'ID cấu hình không hợp lệ');
    const ok = aiConfigService.deleteConfig(db, log, id);
    if (!ok) return response.notFound(res, 'Cấu hình không tồn tại');
    response.success(res, { message: 'Xoá thành công' });
  };
}

function bulkUpdateKey(db, log, cfg) {
  return (req, res) => {
    if (!aiConfigService.getVendorLockStatus(cfg).enabled) {
      return response.badRequest(res, 'Đổi Key hàng loạt chỉ dùng được ở chế độ khoá nhà cung cấp');
    }
    const { api_key } = req.body || {};
    if (!api_key || !api_key.trim()) {
      return response.badRequest(res, 'Vui lòng cung cấp API Key mới');
    }
    try {
      const count = aiConfigService.bulkUpdateApiKey(db, log, api_key.trim());
      response.success(res, { updated: count, message: `Đã cập nhật API Key cho ${count} cấu hình` });
    } catch (err) {
      log.error('Bulk update api_key failed', { error: err.message });
      response.internalError(res, 'Đổi Key hàng loạt thất bại');
    }
  };
}

function testConnection(log) {
  return async (req, res) => {
    const body = req.body || {};
    if (body.provider === codexImage.provider) {
      try {
        await codexImage.status();
        return response.success(res, { message: 'Codex ImageGen đã kết nối ChatGPT Plus.' });
      } catch (err) {
        return response.badRequest(res, err.message);
      }
    }
    if (!body.base_url || !body.api_key) {
      return response.badRequest(res, 'Thiếu base_url hoặc api_key');
    }
    try {
      await aiConfigService.testConnection({
        base_url: body.base_url,
        api_key: body.api_key,
        model: body.model,
        provider: body.provider,
        endpoint: body.endpoint,
        service_type: body.service_type,
        settings: body.settings,
      });
      response.success(res, { message: 'Kiểm tra kết nối thành công' });
    } catch (err) {
      log.error('AI config test connection failed', { error: err.message });
      response.badRequest(res, 'Kiểm tra kết nối thất bại: ' + (err.message || 'Lỗi không xác định'));
    }
  };
}

/** ModelArk / thư viện tài sản riêng của Ark: chuyển tiếp các lệnh gọi CreateAssetGroup, ListAssets... (trùng tên Action chính thức) */
function modelArkAsset(log) {
  return async (req, res) => {
    const body = req.body || {};
    const action = (body.action || '').toString().trim();
    try {
      const modelArkAssetProxyService = require('../services/modelArkAssetProxyService');
      const data = await modelArkAssetProxyService.callModelArkAsset(
        {
          base_url: body.base_url,
          api_key: body.api_key,
          action,
          body: body.payload,
          path_mode: body.path_mode,
          http_method: body.http_method,
          api_version: body.api_version,
          auth_mode: body.auth_mode,
          access_key_id: body.access_key_id,
          secret_access_key: body.secret_access_key,
          sign_region: body.sign_region,
          sign_service: body.sign_service,
          session_token: body.session_token,
          project_name: body.project_name,
        },
        log
      );
      response.success(res, data);
    } catch (err) {
      log.error('model-ark-asset proxy failed', { error: err.message, action });
      const status = err.status >= 400 && err.status < 600 ? err.status : 400;
      return response.error(res, status, 'MODEL_ARK_ASSET', err.message || 'Yêu cầu thất bại', err.payload);
    }
  };
}

/** Xác thực nhân vật Jimeng 2: chuyển tiếp GET danh sách tư liệu (form chưa lưu vẫn dùng được gateway và Token đang điền) */
function listJimeng2MaterialAssets(log) {
  return async (req, res) => {
    const body = req.body || {};
    const base_url = (body.base_url || '').toString().trim().replace(/\/$/, '');
    const { normalizeMaterialHubToken } = require('../services/jimengMaterialHubService');
    let api_key = normalizeMaterialHubToken(body.api_key || '');
    if (!base_url || !api_key) {
      return response.badRequest(res, 'Vui lòng điền URL gateway và Token trước');
    }
    const jimengMaterialHubService = require('../services/jimengMaterialHubService');
    const ctx = { baseUrl: base_url, token: api_key };
    const r = await jimengMaterialHubService.listAssets(ctx, { limit: body.limit, cursor: body.cursor }, log);
    if (!r.ok) {
      return response.badRequest(res, String(r.error || 'Liệt kê tư liệu thất bại').slice(0, 800));
    }
    response.success(res, r.data);
  };
}

function fetchModels(log) {
  return async (req, res) => {
    const body = req.body || {};
    try {
      const data = await aiConfigService.fetchRemoteModels({
        base_url: body.base_url,
        api_key: body.api_key,
        provider: body.provider,
        api_protocol: body.api_protocol,
        service_type: body.service_type,
        settings: body.settings,
      });
      response.success(res, data);
    } catch (err) {
      log.error('AI config fetch remote models failed', { error: err.message });
      response.badRequest(res, err.message || 'Lấy danh sách mô hình trực tuyến thất bại');
    }
  };
}

module.exports = function aiConfigRoutes(db, log, cfg) {
  return {
    list: list(db),
    get: get(db),
    vendorLock: vendorLock(cfg),
    create: create(db, log, cfg),
    update: update(db, log, cfg),
    delete: remove(db, log, cfg),
    testConnection: testConnection(log),
    fetchModels: fetchModels(log),
    listJimeng2MaterialAssets: listJimeng2MaterialAssets(log),
    modelArkAsset: modelArkAsset(log),
    bulkUpdateKey: bulkUpdateKey(db, log, cfg),
  };
};
