/**
 * JWT OpenAPI chính thức của Kling (khớp commonInfo trong tài liệu và ví dụ chính thức)
 * @see https://klingai.com/document-api/apiReference/commonInfo
 * @see https://app.klingai.com/cn/dev/document-api/apiReference/commonInfo
 *
 * Header: alg=HS256, typ=JWT
 * Payload: iss=AccessKey, exp, nbf (nbf mặc định now-300s để dung sai đồng hồ máy chạy nhanh hơn máy chủ, tránh 1003; có thể ghi đè bằng KLING_JWT_NBF_SKEW_SECONDS)
 */
const jwt = require('jsonwebtoken');

/** Khi đồng hồ client nhanh hơn máy chủ, nbf quá "mới" sẽ gây lỗi 1003 Authorization is not active; mặc định nới ra 5 phút */
const DEFAULT_NBF_SKEW_SEC = (() => {
  const n = parseInt(process.env.KLING_JWT_NBF_SKEW_SECONDS || '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 300;
})();

/** Bỏ khoảng trắng đầu cuối và các ký tự độ rộng bằng không thường gặp (tránh xác thực chữ ký thất bại khi sao chép khoá) */
function normalizeKlingCredential(s) {
  return String(s || '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

/**
 * @param {string} accessKey
 * @param {string} secretKey
 * @param {{ ttlSeconds?: number, secretEncoding?: 'utf8'|'base64' } | number} [opts] tương thích lời gọi cũ signKlingOfficialJwt(ak, sk, 1800)
 */
function signKlingOfficialJwt(accessKey, secretKey, opts = {}) {
  const options =
    typeof opts === 'number' ? { ttlSeconds: opts } : opts && typeof opts === 'object' ? opts : {};
  const ttlSeconds = options.ttlSeconds ?? 1800;
  const secretEncoding = options.secretEncoding === 'base64' ? 'base64' : 'utf8';

  const ak = normalizeKlingCredential(accessKey);
  const sk = normalizeKlingCredential(secretKey);
  if (!ak || !sk) throw new Error('AccessKey và SecretKey không được để trống');

  let signingSecret = sk;
  if (secretEncoding === 'base64') {
    const buf = Buffer.from(sk, 'base64');
    if (!buf.length) throw new Error('SecretKey rỗng sau khi giải mã Base64, hãy kiểm tra xem có tick nhầm hoặc dán sai nội dung không');
    signingSecret = buf;
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: ak,
    exp: now + ttlSeconds,
    nbf: now - DEFAULT_NBF_SKEW_SEC,
  };

  return jwt.sign(payload, signingSecret, {
    algorithm: 'HS256',
    header: { alg: 'HS256', typ: 'JWT' },
    noTimestamp: true,
  });
}

/** Gỡ lỗi: giải mã payload, không kiểm tra chữ ký (đừng ghi log toàn bộ token) */
function unsafeDecodeKlingJwtPayload(token) {
  try {
    return jwt.decode(token, { complete: false });
  } catch (_) {
    return null;
  }
}

/** Độ dài base64url của ba đoạn JWT, dùng để đối chiếu xem có bị cắt cụt không */
function jwtPartLengths(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return { invalid: true, part_count: parts.length };
  return { header: parts[0].length, payload: parts[1].length, signature: parts[2].length };
}

module.exports = {
  signKlingOfficialJwt,
  normalizeKlingCredential,
  unsafeDecodeKlingJwtPayload,
  jwtPartLengths,
};
