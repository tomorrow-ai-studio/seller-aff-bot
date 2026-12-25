const { getGlobalSetting } = require('./settingsService');
const rules = require('./productScript');
const storyboards = require('./episodeStoryboardService');

const coded = (code, message) => Object.assign(new Error(message), { code });
const MAX_SCRIPTS = 3;
const SHOT_SIZES = { nguoi_dan: 'Trung cảnh', can_canh: 'Đặc tả', su_dung: 'Cận cảnh' };
const PRESENTER = {
  name: 'Người dẫn',
  role: 'Người dẫn',
  appearance: 'Phụ nữ Việt Nam khoảng 28 tuổi, tóc đen dài ngang vai, gương mặt tươi tắn, áo thun trắng trơn, tạp dề màu be',
};

/** Hàng chờ viết kịch bản, sửa, duyệt thành tập phim kèm phân cảnh */
const PRESENTER_KEY = 'product_presenter';
/** Mô tả người dẫn dùng chung, sửa ở trang Nhân vật và video */
const presenterLook = (db) => getGlobalSetting(db, PRESENTER_KEY, '') || PRESENTER.appearance;

function createProductScriptService({ db, log, products, askText, hasSource = () => true }) {
  const now = () => new Date().toISOString();
  let running = null;

  const row = (id) => {
    const r = db.prepare('SELECT * FROM product_scripts WHERE id = ?').get(Number(id));
    if (!r) throw coded('NOT_FOUND', 'Không tìm thấy kịch bản');
    return r;
  };
  const liveEpisode = (r) => r.episode_id && db.prepare(
    'SELECT e.id, e.drama_id, e.episode_number FROM episodes e JOIN dramas d ON d.id = e.drama_id WHERE e.id = ? AND e.deleted_at IS NULL AND d.deleted_at IS NULL'
  ).get(r.episode_id);

  const checkLength = (v) => {
    if (!Object.hasOwn(rules.LENGTHS, v)) throw new Error('Thời lượng video không hợp lệ');
    return Number(v);
  };

  function toItem(r, facts) {
    const data = JSON.parse(r.data);
    // Bài đã viết giữ mức của chính nó, kể cả khi lần viết lại theo mức khác bị hỏng
    const length = data.shots?.length ? data.length || rules.DEFAULT_LENGTH : r.length;
    const [min_total, max_total] = rules.lengthOf(length).total;
    const episode = liveEpisode(r);
    const shots = (data.shots || []).map((s) => ({ ...s, problems: rules.problemsOf(s, facts), warnings: rules.warningsOf(s) }));
    return {
      id: r.id, product_id: r.product_id, note: r.note, error_msg: r.error_msg,
      // Tập phim đã bị xoá thì kịch bản quay về chờ duyệt
      status: r.status === 'approved' && !episode ? 'review' : r.status,
      drama_id: episode?.drama_id || null, episode_id: episode?.id || null, episode_number: episode?.episode_number || null,
      title: data.title || '', setting: data.setting || { location: '', description: '' }, shots,
      length, min_total, max_total, total: rules.totalOf(shots), problem_count: shots.filter((s) => s.problems.length).length,
    };
  }
  const get = (id) => { const r = row(id); return toItem(r, products.get(r.product_id).facts); };
  const listFor = (productId) => {
    const p = products.get(productId);
    return db.prepare('SELECT * FROM product_scripts WHERE product_id = ? ORDER BY id').all(p.id).map((r) => toItem(r, p.facts));
  };
  /** Tình trạng ngắn gọn cho danh sách sản phẩm */
  const summary = (productId) => listFor(productId)
    .map((s) => ({ id: s.id, status: s.status, title: s.title, error_msg: s.error_msg, problem_count: s.problem_count, episode_number: s.episode_number }));

  function set(id, fields) {
    const values = { ...fields, updated_at: now() };
    const keys = Object.keys(values);
    db.prepare(`UPDATE product_scripts SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...keys.map((k) => values[k]), Number(id));
  }

  function needSource() {
    if (!hasSource()) throw coded('CONFLICT', 'Chưa có nguồn AI viết văn bản. Hãy chọn Gói Claude hoặc nhập cấu hình ở trang Cấu hình AI');
  }
  const approvedProduct = (id) => {
    const p = products.get(id);
    if (p.status !== 'approved') throw coded('CONFLICT', 'Hãy duyệt sản phẩm trước khi viết kịch bản');
    return p;
  };

  /** Bù cho đủ số kịch bản mỗi sản phẩm; bản đã có thì giữ, bản lỗi thì chạy lại */
  function add({ product_ids, count = 1, length = rules.DEFAULT_LENGTH }) {
    needSource();
    const size = checkLength(length);
    const wanted = Math.min(MAX_SCRIPTS, Math.max(1, Math.trunc(Number(count)) || 1));
    const ids = [...new Set((Array.isArray(product_ids) ? product_ids : []).map(Number))];
    if (!ids.length) throw new Error('Chưa chọn sản phẩm nào');
    let queued = 0;
    let skipped = 0;
    db.transaction(() => {
      for (const id of ids) {
        const r = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
        if (!r || products.get(id).status !== 'approved') { skipped++; continue; }
        const old = db.prepare('SELECT id, status FROM product_scripts WHERE product_id = ? ORDER BY id').all(id);
        for (const s of old.filter((x) => x.status === 'error')) { set(s.id, { status: 'queued', error_msg: null, length: size }); queued++; }
        for (let i = old.length; i < wanted; i++) {
          db.prepare("INSERT INTO product_scripts (product_id, status, length, created_at, updated_at) VALUES (?, 'queued', ?, ?, ?)").run(id, size, now(), now());
          queued++;
        }
      }
    })();
    run();
    return { queued, skipped };
  }

  async function writeOne(r) {
    set(r.id, { status: 'writing', error_msg: null });
    const before = JSON.parse(r.data);
    try {
      let product = approvedProduct(r.product_id);
      // Bản này sắp được thay nên chỉ giữ thông tin nó dẫn khi đã thành tập phim
      const cited = db.prepare('SELECT id, episode_id, data FROM product_scripts WHERE product_id = ?').all(r.product_id)
        .filter((x) => x.id !== r.id || x.episode_id).flatMap((x) => (JSON.parse(x.data).shots || []).flatMap((s) => s.facts));
      try {
        product = await products.enrich(r.product_id, new Set(cited));
      } catch (e) {
        log.warn('Không rút thêm được thông tin, viết từ thông tin đang có', { product: r.product_id, error: e.message });
      }
      try {
        product = await products.inspect(r.product_id);
      } catch (e) {
        log.warn('Không xem được ảnh sản phẩm, viết khi chưa có mô tả ảnh', { product: r.product_id, error: e.message });
      }
      const others = db.prepare('SELECT data FROM product_scripts WHERE product_id = ? AND id <> ? ORDER BY id').all(r.product_id, r.id)
        .map((x) => JSON.parse(x.data)).filter((d) => d.shots?.length);
      if (before.shots?.length) others.push(before);
      // So với mọi bài khác, kể cả của sản phẩm khác, để không ra video na ná nhau
      const library = db.prepare('SELECT data FROM product_scripts WHERE id <> ? ORDER BY id').all(r.id)
        .map((x) => JSON.parse(x.data)).filter((d) => d.shots?.length);
      const script = await rules.writeScript({ product, others, library, note: r.note, length: r.length, askText, log });
      set(r.id, { status: 'review', data: JSON.stringify(script) });
    } catch (e) {
      log.warn('Không viết được kịch bản', { script: r.id, error: e.message });
      // Viết lại hỏng thì vẫn còn bản cũ để dùng
      set(r.id, { status: before.shots?.length ? 'review' : 'error', error_msg: e.message });
    }
  }

  const nextRow = () => db.prepare("SELECT * FROM product_scripts WHERE status = 'queued' ORDER BY id LIMIT 1").get();
  function run() {
    if (running) return running;
    running = (async () => {
      await null; // trả lời giao diện trước khi bắt đầu
      for (let r = nextRow(); r; r = nextRow()) await writeOne(r);
    })().catch((e) => log.error('Hàng chờ kịch bản dừng', { error: e.message })).finally(() => {
      running = null;
      if (db.open && nextRow()) setImmediate(run);
    });
    return running;
  }

  function resume() {
    db.prepare("UPDATE product_scripts SET status = 'queued' WHERE status = 'writing'").run();
    return nextRow() ? run() : Promise.resolve();
  }

  function editable(id) {
    const s = get(id);
    if (['queued', 'writing'].includes(s.status)) throw coded('CONFLICT', 'Kịch bản đang được viết, hãy chờ xong');
    return s;
  }

  function rewrite(id, note, length) {
    needSource();
    const s = editable(id);
    const size = checkLength(length ?? s.length);
    approvedProduct(s.product_id);
    set(s.id, { status: 'queued', error_msg: null, length: size, note: String(note || '').trim().slice(0, 500) });
    run();
    return get(id);
  }

  function update(id, body) {
    const s = editable(id);
    if (!s.shots.length) throw coded('CONFLICT', 'Kịch bản này chưa viết được');
    const product = products.get(s.product_id);
    const data = JSON.parse(row(id).data);
    const { str } = rules;
    if (body.title !== undefined) data.title = str(body.title, 120) || data.title;
    if (body.setting) {
      data.setting = { location: str(body.setting.location, 120) || data.setting.location, description: str(body.setting.description, 600) };
    }
    if (Array.isArray(body.shots)) {
      if (body.shots.length !== data.shots.length) throw coded('CONFLICT', 'Kịch bản đã thay đổi, hãy tải lại trang');
      const paths = new Set(product.images.map((x) => x.path));
      const known = new Set(product.facts.map((f) => f.id));
      data.shots = data.shots.map((old, i) => {
        const b = body.shots[i] || {};
        const shot = {
          type: Object.hasOwn(rules.TYPES, b.type) ? b.type : old.type,
          duration: b.duration === undefined ? old.duration : rules.clampShot(b.duration, !i),
          voice: b.voice === undefined ? old.voice : str(b.voice, 300),
          text: b.text === undefined ? old.text : str(b.text, 80),
          visual: b.visual === undefined ? old.visual : str(b.visual, 600),
          image: b.image === undefined ? old.image : paths.has(b.image) ? b.image : '',
          facts: Array.isArray(b.facts) ? [...new Set(b.facts.map(Number))].filter((x) => known.has(x)) : old.facts,
        };
        // Bạn đã sửa câu hoặc chọn lại thông tin thì bỏ nhận xét cũ của AI
        const changed = shot.voice !== old.voice || shot.text !== old.text || shot.facts.join() !== old.facts.join();
        return { ...shot, unsupported: changed ? '' : old.unsupported, violation: changed || shot.visual !== old.visual ? '' : old.violation };
      });
    }
    // Tập phim giữ bản cũ tới khi duyệt lại
    set(s.id, { data: JSON.stringify(data), status: 'review', error_msg: null });
    return get(id);
  }

  function presenterOf(dramaId) {
    const old = db.prepare('SELECT * FROM characters WHERE drama_id = ? AND name = ? AND deleted_at IS NULL ORDER BY id LIMIT 1').get(dramaId, PRESENTER.name);
    if (old) return old;
    const { lastInsertRowid } = db.prepare('INSERT INTO characters (drama_id, name, role, appearance, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(dramaId, PRESENTER.name, PRESENTER.role, presenterLook(db), now(), now());
    return db.prepare('SELECT * FROM characters WHERE id = ?').get(lastInsertRowid);
  }

  /** Duyệt lại thì cập nhật đúng tập cũ, giữ mã cảnh để ảnh và video đã có không bị mất */
  function approve(id) {
    const s = editable(id);
    const product = approvedProduct(s.product_id);
    if (!s.shots.length) throw new Error('Kịch bản này chưa viết được');
    const bad = s.shots.findIndex((x) => x.problems.length);
    if (bad >= 0) throw new Error(`Cảnh ${bad + 1} cần sửa: ${s.shots[bad].problems[0]}`);
    const empty = s.shots.findIndex((x) => !x.visual);
    if (empty >= 0) throw new Error(`Cảnh ${empty + 1} chưa có mô tả hình`);
    if (!s.shots.some((x) => x.voice)) throw new Error('Kịch bản chưa có lời đọc');
    if (s.total < s.min_total || s.total > s.max_total) throw new Error(`Tổng thời lượng phải từ ${s.min_total} đến ${s.max_total} giây, đang là ${s.total} giây`);

    db.transaction(() => {
      const drama = db.prepare('SELECT * FROM dramas WHERE id = ?').get(product.drama_id);
      const t = now();
      const content = s.shots.map((x) => x.voice).filter(Boolean).join('\n');
      let episodeId = s.drama_id === drama.id ? s.episode_id : null;
      if (episodeId) {
        db.prepare('UPDATE episodes SET title = ?, script_content = ?, duration = ?, updated_at = ? WHERE id = ?').run(s.title, content, Math.round(s.total), t, episodeId);
      } else {
        const { n } = db.prepare('SELECT COALESCE(MAX(episode_number), 0) + 1 AS n FROM episodes WHERE drama_id = ? AND deleted_at IS NULL').get(drama.id);
        episodeId = Number(db.prepare("INSERT INTO episodes (drama_id, episode_number, title, script_content, duration, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)")
          .run(drama.id, n, s.title, content, Math.round(s.total), t, t).lastInsertRowid);
      }

      const presenter = s.shots.some((x) => x.type === 'nguoi_dan') ? presenterOf(drama.id) : null;
      if (presenter) db.prepare('INSERT OR IGNORE INTO episode_characters (episode_id, character_id) VALUES (?, ?)').run(episodeId, presenter.id);

      const prompt = s.setting.description || s.setting.location;
      let scene = db.prepare('SELECT id FROM scenes WHERE episode_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1').get(episodeId);
      if (scene) db.prepare('UPDATE scenes SET location = ?, prompt = ?, updated_at = ? WHERE id = ?').run(s.setting.location, prompt, t, scene.id);
      else scene = { id: Number(db.prepare("INSERT INTO scenes (drama_id, episode_id, location, prompt, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', ?, ?)").run(drama.id, episodeId, s.setting.location, prompt, t, t).lastInsertRowid) };

      const old = new Map(db.prepare('SELECT id, storyboard_number FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY id').all(episodeId).map((x) => [x.storyboard_number, x.id]));
      const opts = { characterAppearances: presenter?.appearance ? { [presenter.id]: `${presenter.name}: ${presenter.appearance}` } : undefined };
      s.shots.forEach((x, i) => {
        const sb = {
          shot_number: i + 1, title: rules.TYPES[x.type], shot_type: SHOT_SIZES[x.type], location: s.setting.location,
          duration: x.duration, action: x.visual, narration: x.voice,
          result: x.type === 'nguoi_dan' ? 'Người dẫn mỉm cười, không nói' : '',
          characters: x.type === 'nguoi_dan' ? [{ id: presenter.id, name: presenter.name }] : [],
          props: x.image ? [product.prop_id] : [], scene_id: scene.id,
        };
        let sbId = old.get(i + 1);
        if (sbId) storyboards.updateStoryboardRowFromDerived(db, sbId, episodeId, storyboards.deriveStoryboardFieldsFromAi(sb, drama.style, '9:16', opts), sb, t);
        else sbId = storyboards.insertOneStoryboard(db, episodeId, sb, drama.style, '9:16', t, opts);
        if (!sbId) throw new Error(`Không lưu được cảnh ${i + 1}`);
        // Phần phim làm tròn tới giây, video bán hàng cần 1,5 đến 4 giây
        db.prepare("UPDATE storyboards SET duration = ?, creation_mode = 'universal' WHERE id = ?").run(x.duration, sbId);
      });
      db.prepare('UPDATE storyboards SET deleted_at = ? WHERE episode_id = ? AND storyboard_number > ? AND deleted_at IS NULL').run(t, episodeId, s.shots.length);
      set(s.id, { status: 'approved', episode_id: episodeId, error_msg: null });
    })();
    return get(id);
  }

  /** Sửa kịch bản đã duyệt ngay ở trang làm video: không qua được bước duyệt thì giữ nguyên bản cũ */
  const revise = (id, body) => db.transaction(() => { update(id, body); return approve(id); })();

  /** Chỉ bỏ kịch bản; tập phim đã tạo từ nó vẫn còn */
  function remove(id) {
    db.prepare('DELETE FROM product_scripts WHERE id = ?').run(editable(id).id);
  }
  const removeFor = (productId) => db.prepare('DELETE FROM product_scripts WHERE product_id = ?').run(Number(productId));

  return { listFor, summary, get, add, rewrite, update, approve, revise, remove, removeFor, resume, run, idle: () => running || Promise.resolve() };
}

module.exports = { createProductScriptService, MAX_SCRIPTS, PRESENTER, PRESENTER_KEY, presenterLook };
