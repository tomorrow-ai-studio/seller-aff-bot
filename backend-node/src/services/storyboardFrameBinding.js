/**
 * Gắn ảnh tham chiếu khung đầu/cuối của phân cảnh với storyboards, image_generations.
 * frame_type: storyboard_first | storyboard_last | null (null coi là khung đầu/ảnh chính, tương thích dữ liệu cũ)
 */

function bindStoryboardFrameImage(db, storyboardId, frameType, imageGenId, imageUrl, localPath) {
  const sid = Number(storyboardId);
  if (!Number.isFinite(sid)) return;
  const now = new Date().toISOString();
  const url = imageUrl != null && String(imageUrl).trim() ? String(imageUrl).trim() : null;
  const lp = localPath != null && String(localPath).trim() ? String(localPath).trim() : null;
  const igId = imageGenId != null && Number.isFinite(Number(imageGenId)) ? Number(imageGenId) : null;
  let ft = frameType != null && String(frameType).trim() ? String(frameType).trim() : null;

  // Chuẩn hoá bí danh thường gặp để khung cuối được định tuyến đúng
  if (ft === 'storyboard_last' || ft === 'tail' || ft === 'last_frame') ft = 'last';
  if (ft === 'storyboard_first' || ft === 'first_frame') ft = 'first';

  const isLast = ft === 'last';
  if (isLast) {
    db.prepare(
      `UPDATE storyboards SET last_frame_image_url = ?, last_frame_local_path = ?, last_frame_image_id = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`
    ).run(url, lp, igId, now, sid);
    try { require('../logger').info?.('[Gắn ảnh] Đã gắn ảnh khung cuối vào storyboards.last_frame_* (không làm bẩn ảnh chính hay lịch sử)', { storyboard_id: sid, image_gen_id: igId }); } catch (_) {}
    return;
  }
  // Khung đầu hoặc ảnh phân cảnh thường: ghi vào trường ảnh chính/khung đầu
  db.prepare(
    `UPDATE storyboards SET image_url = ?, local_path = ?, first_frame_image_id = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`
  ).run(url, lp, igId, now, sid);
}

module.exports = { bindStoryboardFrameImage };
