const { spawnSync } = require('child_process');

/**
 * App macOS mở từ Finder chỉ có PATH rất ngắn nên không thấy lệnh codex, claude, node.
 * Hỏi shell của người dùng để lấy PATH như trong Terminal, rồi nối với PATH hiện có.
 */
function mergeShellPath(current, shell) {
  const r = spawnSync(shell || '/bin/zsh', ['-ilc', 'printf "\\n__PATH__%s\\n" "$PATH"'], {
    encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
  });
  const found = r.status === 0 && /^__PATH__(.+)$/m.exec(r.stdout || '');
  const parts = [...(found ? found[1].split(':') : []), ...String(current || '').split(':')];
  return [...new Set(parts.filter(Boolean))].join(':');
}

module.exports = { mergeShellPath };
