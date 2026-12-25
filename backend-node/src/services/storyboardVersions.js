/** Các bản phân cảnh bị thay khi tạo lại: "Tạo lại phân cảnh" chỉ ẩn bản cũ (chung một deleted_at) nên lấy lại được */

/** Mới nhất trước. Nhóm một cảnh là người dùng xoá lẻ từng cảnh, không phải một bản. */
function listStoryboardVersions(db, episodeId) {
  return db.prepare(`
    SELECT s.deleted_at,
           COUNT(*) AS scene_count,
           SUM(EXISTS (SELECT 1 FROM image_generations i
                       WHERE i.storyboard_id = s.id AND i.status = 'completed' AND i.deleted_at IS NULL)) AS image_count,
           SUM(COALESCE(s.video_url, '') <> '') AS video_count
    FROM storyboards s
    WHERE s.episode_id = ? AND s.deleted_at IS NOT NULL
    GROUP BY s.deleted_at
    HAVING COUNT(*) > 1
    ORDER BY s.deleted_at DESC
  `).all(Number(episodeId));
}

/** Đưa một bản cũ về dùng; bản đang dùng được cất thành một bản cũ để có thể đổi lại */
function restoreStoryboardVersion(db, episodeId, deletedAt) {
  const id = Number(episodeId);
  return db.transaction(() => {
    const busy = db.prepare(
      "SELECT 1 FROM async_tasks WHERE type = 'storyboard_generation' AND resource_id = ? AND status IN ('pending', 'processing') AND deleted_at IS NULL"
    ).get(String(id));
    if (busy) throw new Error('Tập này đang tạo phân cảnh, hãy chờ xong rồi khôi phục');
    const count = db.prepare('SELECT COUNT(*) AS n FROM storyboards WHERE episode_id = ? AND deleted_at = ?').get(id, String(deletedAt || '')).n;
    if (count < 2) throw new Error('Không tìm thấy bản phân cảnh này');
    // Mốc cất phải khác mọi bản cũ, trùng mốc là hai bản nhập làm một
    const used = db.prepare('SELECT 1 FROM storyboards WHERE episode_id = ? AND deleted_at = ?');
    let at = Date.now();
    while (used.get(id, new Date(at).toISOString())) at++;
    const now = new Date(at).toISOString();
    const replaced = db.prepare('UPDATE storyboards SET deleted_at = ? WHERE episode_id = ? AND deleted_at IS NULL').run(now, id).changes;
    const restored = db.prepare('UPDATE storyboards SET deleted_at = NULL WHERE episode_id = ? AND deleted_at = ?').run(id, deletedAt).changes;
    return { restored, replaced };
  })();
}

module.exports = { listStoryboardVersions, restoreStoryboardVersion };
