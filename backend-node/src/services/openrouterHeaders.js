const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_HTTP_REFERER = 'https://github.com/mrbipss/LocalMiniDrama';
const DEFAULT_APP_TITLE = 'LocalMiniStudio';

function parseSettingsObject(settings) {
  if (!settings) return {};
  if (typeof settings === 'object' && !Array.isArray(settings)) return settings;
  if (typeof settings === 'string') {
    try {
      const parsed = JSON.parse(settings);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
}

/**
 * Chỉ trả về true với tên miền HTTPS chính thức của OpenRouter (gồm các tên miền con chính thức như eu/us),
 * từ chối tên miền giả dạng (openrouter.ai.evil.com), lừa bằng user@host, không phải HTTPS hoặc cổng không chuẩn.
 */
function isOpenRouterUrl(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  const host = parsed.hostname.toLowerCase();
  return host === 'openrouter.ai' || host.endsWith('.openrouter.ai');
}

function isOpenRouterConfig(configOrUrl) {
  if (!configOrUrl) return false;
  if (typeof configOrUrl === 'string') return isOpenRouterUrl(configOrUrl);
  const provider = String(configOrUrl.provider || '').trim().toLowerCase();
  const protocol = String(configOrUrl.api_protocol || '').trim().toLowerCase();
  if (provider === 'openrouter' || protocol === 'openrouter') return true;
  return isOpenRouterUrl(configOrUrl.base_url);
}

function getOpenRouterAttributionHeaders(configOrUrl) {
  if (!isOpenRouterConfig(configOrUrl)) return {};
  const settings = typeof configOrUrl === 'object' ? parseSettingsObject(configOrUrl.settings) : {};
  const referer =
    String(settings.http_referer || process.env.OPENROUTER_HTTP_REFERER || DEFAULT_HTTP_REFERER).trim() ||
    DEFAULT_HTTP_REFERER;
  const title =
    String(settings.app_title || process.env.OPENROUTER_APP_TITLE || DEFAULT_APP_TITLE).trim() ||
    DEFAULT_APP_TITLE;
  return {
    'HTTP-Referer': referer,
    'X-Title': title,
  };
}

module.exports = {
  DEFAULT_OPENROUTER_BASE_URL,
  DEFAULT_HTTP_REFERER,
  DEFAULT_APP_TITLE,
  isOpenRouterUrl,
  isOpenRouterConfig,
  getOpenRouterAttributionHeaders,
};
