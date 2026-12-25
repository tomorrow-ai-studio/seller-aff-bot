const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { getFfmpegPath, hasLocalFfmpeg } = require('../utils/ffmpegPath');
const response = require('../response');

/** Thư mục lưu trữ và đường dẫn tuyệt đối của một tệp trong đó */
function storageRoot(cfg) {
  const raw = cfg?.storage?.local_path || './data/storage';
  return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
}

/**
 * Ghi khung hình cuối cùng thật sự của video ra PNG đúng kích thước gốc.
 * Không giới hạn số khung: -update 1 ghi đè liên tục nên tệp còn lại chính là khung cuối.
 * Rãnh tiếng có thể dài hơn hình, khi đó đoạn cuối tệp không có khung nào nên phải lùi thêm, sau cùng là đọc cả video.
 */
function extractLastFrame(videoAbsPath, outputAbsPath) {
  fs.mkdirSync(path.dirname(outputAbsPath), { recursive: true });
  let result;
  for (const seek of [['-sseof', '-0.5'], ['-sseof', '-3'], []]) {
    result = spawnSync(getFfmpegPath(), ['-v', 'error', '-y', ...seek, '-i', videoAbsPath, '-an', '-update', '1', outputAbsPath],
      { encoding: 'utf8', timeout: 60000 });
    if (!result.error && result.status === 0 && fs.existsSync(outputAbsPath)) return;
  }
  throw new Error('ffmpeg trích khung hình thất bại: ' + (result.stderr?.slice(-500) || result.error?.message || 'lỗi không xác định'));
}

/**
 * Dịch vụ nối khung cuối: trích khung cuối video của phân cảnh hiện tại, đặt làm khung đầu phân cảnh kế tiếp
 */
function routes(db, cfg, log) {
  return {
    /** Chỉ trích khung cuối của một video (chế độ khung liền mạch), không đổi phân cảnh nào */
    lastFrame: async (req, res) => {
      try {
        const video = db.prepare("SELECT id, local_path FROM video_generations WHERE id = ? AND status = 'completed' AND deleted_at IS NULL").get(Number(req.params.id));
        const storageBase = storageRoot(cfg);
        const videoAbsPath = video?.local_path && path.resolve(storageBase, video.local_path.replace(/^\/+/, ''));
        if (!videoAbsPath || !fs.existsSync(videoAbsPath)) return response.badRequest(res, 'Video không có tệp trên máy');
        const local_path = `media/images/lastframe_${video.id}_${Date.now()}.png`;
        extractLastFrame(videoAbsPath, path.join(storageBase, local_path));
        response.success(res, { local_path });
      } catch (err) {
        log.error('videos last-frame', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    linkTailFrame: async (req, res) => {
      try {
        const storyboardId = parseInt(req.params.id, 10);
        const body = req.body || {};
        const dramaId = body.drama_id;

        if (!storyboardId || !dramaId) {
          return res.status(400).json({ error: 'Thiếu tham số bắt buộc' });
        }

        // 1. Lấy video đang chọn trên màn hình; không gửi thì lấy bản hoàn thành mới nhất
        const videoId = body.video_id ? Number(body.video_id) : null;
        const video = db.prepare(`
          SELECT id, local_path, video_url FROM video_generations
          WHERE storyboard_id = ? AND status = 'completed' AND deleted_at IS NULL AND (? IS NULL OR id = ?)
          ORDER BY created_at DESC LIMIT 1
        `).get(storyboardId, videoId, videoId);

        if (!video || !video.local_path) {
          return res.status(400).json({ error: 'Phân cảnh hiện tại không có tệp video cục bộ dùng được' });
        }

        // 2. Tìm phân cảnh kế tiếp
        const currentSb = db.prepare('SELECT episode_id, storyboard_number FROM storyboards WHERE id = ?').get(storyboardId);
        if (!currentSb) {
          return res.status(404).json({ error: 'Phân cảnh không tồn tại' });
        }

        const nextSb = db.prepare(`
          SELECT id, storyboard_number FROM storyboards
          WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL
          ORDER BY storyboard_number ASC LIMIT 1
        `).get(currentSb.episode_id, currentSb.storyboard_number || 0);

        if (!nextSb) {
          return res.status(400).json({ error: 'Không có phân cảnh kế tiếp để nối' });
        }

        // 3. Kiểm tra ffmpeg có dùng được không
        if (!hasLocalFfmpeg()) {
          return res.status(500).json({ error: 'Máy chủ chưa cài ffmpeg, không thể trích khung hình video' });
        }

        // 4. Dựng đường dẫn tuyệt đối của tệp video
        // local_path thường là đường dẫn tương đối, ví dụ media/videos/xxx.mp4
        const storageBase = storageRoot(cfg);
        const videoAbsPath = path.isAbsolute(video.local_path)
          ? video.local_path
          : path.join(storageBase, video.local_path.replace(/^\/+/, ''));

        if (!fs.existsSync(videoAbsPath)) {
          return res.status(400).json({ error: 'Tệp video không tồn tại: ' + video.local_path });
        }

        // 5. Chuẩn bị đường dẫn ảnh đầu ra
        const timestamp = Date.now();
        const outputFileName = `tailframe_${storyboardId}_to_${nextSb.id}_${timestamp}.png`;
        const outputRelPath = `media/images/${outputFileName}`;
        const outputAbsPath = path.join(storageBase, outputRelPath);

        // 6. Dùng ffmpeg trích khung cuối
        log.info('[Nối khung cuối] Bắt đầu trích', { from: video.local_path, to: outputRelPath });
        extractLastFrame(videoAbsPath, outputAbsPath);

        // 7. Lấy kích thước ảnh (tuỳ chọn, để ghi nhận)
        let width = null, height = null;
        try {
          const { getFfprobePath } = require('../utils/ffmpegPath');
          const ffprobe = getFfprobePath && getFfprobePath();
          if (ffprobe) {
            const probe = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=s=x:p=0', outputAbsPath], { encoding: 'utf8' });
            if (probe.stdout) {
              const [w, h] = probe.stdout.trim().split('x');
              width = w ? parseInt(w, 10) : null;
              height = h ? parseInt(h, 10) : null;
            }
          }
        } catch (_) { /* bỏ qua lỗi dò kích thước */ }

        // 8. Tạo bản ghi trong bảng image_generations
        const now = new Date().toISOString();
        const prompt = `Nối khung cuối: khung cuối trích từ video của phân cảnh #${currentSb.storyboard_number ?? storyboardId}`;

        const insert = db.prepare(`
          INSERT INTO image_generations (
            drama_id, episode_id, storyboard_id, prompt, provider, model, status,
            image_url, local_path, width, height,
            created_at, updated_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        // Giả định có cấu hình files_base_url
        const filesBase = cfg?.files?.base_url || '';
        const imageUrl = filesBase ? `${filesBase.replace(/\/$/, '')}/${outputRelPath}` : null;

        const info = insert.run(
          dramaId,
          currentSb.episode_id,
          nextSb.id,  // gắn với phân cảnh kế tiếp
          prompt,
          'tail-frame',           // provider không được NULL
          'tail-frame-extract',
          'completed',
          imageUrl,
          outputRelPath,
          width,
          height,
          now,
          now,
          now
        );

        const newImageId = info.lastInsertRowid;

        // 9. Cập nhật first_frame_image_id của phân cảnh kế tiếp
        // Lấy khung đầu hiện tại trước (để lưu lịch sử nếu cần)
        const nextSbCurrent = db.prepare('SELECT first_frame_image_id, image_url, local_path FROM storyboards WHERE id = ?').get(nextSb.id);

        db.prepare(`
          UPDATE storyboards
          SET first_frame_image_id = ?, image_url = ?, local_path = ?, updated_at = ?
          WHERE id = ?
        `).run(newImageId, imageUrl, outputRelPath, now, nextSb.id);

        log.info('[Nối khung cuối] Hoàn tất', {
          from_storyboard: storyboardId,
          to_storyboard: nextSb.id,
          new_image_id: newImageId,
          prev_first_frame_id: nextSbCurrent?.first_frame_image_id
        });

        res.json({
          success: true,
          message: 'Nối khung cuối thành công',
          next_storyboard_id: nextSb.id,
          new_first_frame_image_id: newImageId,
          image_url: imageUrl,
          local_path: outputRelPath
        });

      } catch (err) {
        log.error('storyboards link-tail-frame', { error: err.message, stack: err.stack });
        res.status(500).json({ error: err.message || 'Nối khung cuối thất bại' });
      }
    }
  };
}

module.exports = routes;
