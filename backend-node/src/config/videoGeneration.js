/**
 * Giống việc hỏi trạng thái bất đồng bộ của videoService: video.generation_timeout_minutes trong config.yaml, thiếu hoặc không hợp lệ thì là 30.
 */
function resolveVideoGenerationTimeoutMinutes(cfg) {
  if (!cfg) return 30;
  const raw = Number(cfg.video?.generation_timeout_minutes);
  return Number.isFinite(raw) && raw > 0 ? raw : 30;
}

module.exports = { resolveVideoGenerationTimeoutMinutes };
