const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { getStoryboardsForEpisode } = require('../src/services/episodeStoryboardService');

// Giao diện thay cả danh sách bằng kết quả này sau khi nối khung; thiếu trường nào là mất trường đó tới khi tải lại trang
test('danh sách phân cảnh của tập giữ đủ khung đầu, khung cuối và prompt đã trau chuốt', () => {
  const db = new Database(':memory:');
  const saved = {
    first_frame_image_id: 561,
    image_url: 'http://localhost/a.jpg',
    local_path: 'media/a.jpg',
    last_frame_image_id: 562,
    last_frame_image_url: 'http://localhost/b.jpg',
    last_frame_local_path: 'media/b.jpg',
    main_panel_idx: 2,
    polished_prompt: 'prompt ảnh',
    continuity_snapshot: '{}',
    lighting_style: 'nắng',
    depth_of_field: 'nông',
    error_msg: 'lỗi',
  };
  const cols = Object.keys(saved);
  db.exec(`CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, storyboard_number INTEGER, scene_id INTEGER, deleted_at TEXT, ${cols.join(', ')})`);
  db.prepare(`INSERT INTO storyboards (id, episode_id, storyboard_number, ${cols.join(', ')}) VALUES (1, 1, 1, ${cols.map((c) => '@' + c).join(', ')})`).run(saved);

  const [sb] = getStoryboardsForEpisode(db, 1);
  assert.deepEqual(Object.fromEntries(cols.map((c) => [c, sb[c]])), saved);
});
