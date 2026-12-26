const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

module.exports = function loginPage(next, error) {
  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Đăng nhập | Video Bán Hàng</title>
<style>
:root{color-scheme:light dark;--nen:#f6f6f4;--the:#fff;--chu:#1d1d1b;--vien:#8a8a84;--nut:#1d1d1b;--chu-nut:#fff;--loi:#b3261e}
@media(prefers-color-scheme:dark){:root{--nen:#161615;--the:#222220;--chu:#f1f1ee;--vien:#85857f;--nut:#f1f1ee;--chu-nut:#161615;--loi:#ff9c94}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:var(--nen);color:var(--chu);font:16px/1.5 "Be Vietnam Pro",system-ui,sans-serif}
form{width:100%;max-width:360px;padding:32px;background:var(--the);border-radius:6px}
h1{margin:0 0 24px;font-size:22px}
label{display:block;margin-bottom:6px;font-weight:600}
input,button{width:100%;height:46px;border-radius:4px;font:inherit}
input{padding:0 12px;border:1px solid var(--vien);background:transparent;color:inherit}
button{margin-top:16px;border:0;background:var(--nut);color:var(--chu-nut);font-weight:600;cursor:pointer}
:focus-visible{outline:3px solid #3b82f6;outline-offset:2px}
p{margin:12px 0 0;color:var(--loi)}
</style></head><body>
<form method="post" action="/login">
<h1>Video Bán Hàng</h1>
<input type="hidden" name="next" value="${escapeHtml(next)}">
<label for="password">Mật khẩu</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error ? ' aria-describedby="loi"' : ''}>
${error ? `<p id="loi" role="alert">${escapeHtml(error)}</p>` : ''}
<button type="submit">Đăng nhập</button>
</form></body></html>`;
};
