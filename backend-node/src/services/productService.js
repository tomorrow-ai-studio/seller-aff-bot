const fs = require('fs');
const path = require('path');
const { parseLinks } = require('./tiktokProduct');
const productImages = require('./productImages');
const { analyzeProduct, describeImages, cutItem, extractFacts, sourcesOf } = require('./productAnalysis');
const dramaService = require('./dramaService');
const propService = require('./propService');

const coded = (code, message) => Object.assign(new Error(message), { code });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_PICKED = 6;

/** Ưu tiên ảnh sạch rồi ảnh đang dùng; không có ảnh nào như vậy thì giữ lựa chọn cũ */
function pickImages(images) {
  const order = ['sach', 'su_dung'];
  const picked = images.filter((x) => order.includes(x.kind)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, MAX_PICKED);
  return picked.length ? images.map((x) => ({ ...x, use: picked.includes(x), main: x === picked[0] })) : images;
}
/** Chưa ai chọn ảnh và AI chưa xem: vẫn là lựa chọn mặc định lúc đọc link */
const untouchedImages = (images) => images.every((x, i) => !x.kind && x.use === i < MAX_PICKED && x.main === (i === 0));
const seenAs = (x, { kind, look, model }) => ({ ...x, kind, look, model });

/** Hàng chờ đọc link TikTok Shop, duyệt sản phẩm và tạo dự án */
function createProductService({ db, log, storageRoot, reader, downloadImages = productImages.downloadImages, askText, askImage, pause = () => wait(500) }) {
  const root = path.resolve(storageRoot);
  const now = () => new Date().toISOString();
  let running = null;
  let halted = false; // khóa sai hoặc hết điểm: chạy tiếp cũng hỏng cả lô

  const row = (id) => {
    const r = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id));
    if (!r) throw coded('NOT_FOUND', 'Không tìm thấy sản phẩm');
    return r;
  };
  const toItem = (r) => {
    // Dự án đã bị xoá thì sản phẩm quay về chờ duyệt
    const alive = r.drama_id && db.prepare('SELECT id FROM dramas WHERE id = ? AND deleted_at IS NULL').get(r.drama_id);
    return {
      ...r,
      showcase: !!r.showcase,
      status: r.status === 'approved' && !alive ? 'review' : r.status,
      drama_id: alive ? r.drama_id : null,
      data: JSON.parse(r.data), images: JSON.parse(r.images), facts: JSON.parse(r.facts),
    };
  };
  const get = (id) => toItem(row(id));
  function set(id, fields) {
    const values = { ...fields, updated_at: now() };
    const keys = Object.keys(values);
    db.prepare(`UPDATE products SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`)
      .run(...keys.map((k) => (values[k] && typeof values[k] === 'object' ? JSON.stringify(values[k]) : values[k])), Number(id));
  }

  function list() {
    return db.prepare('SELECT * FROM products ORDER BY id DESC').all().map(toItem).map((p) => ({
      id: p.id, url: p.url, status: p.status, error_msg: p.error_msg, title: p.title, drama_id: p.drama_id,
      ai_status: p.ai_status, image_count: p.images.length, fact_count: p.facts.filter((f) => f.use).length,
      thumbnail: (p.images.find((i) => i.main) || p.images[0])?.path || null,
      price: p.data.price || '', shop: p.data.shop || '', showcase: !!p.showcase, commission: p.commission,
    }));
  }

  function add(text) {
    const { items, invalid } = parseLinks(text);
    const exists = db.prepare('SELECT id FROM products WHERE url = ? OR product_id = ?');
    const insert = db.prepare("INSERT INTO products (url, product_id, status, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?)");
    let added = 0;
    db.transaction(() => {
      for (const item of items) {
        if (exists.get(item.url, item.productId)) continue;
        insert.run(item.url, item.productId, now(), now());
        added++;
      }
    })();
    run();
    return { added, duplicated: items.length - added, invalid };
  }

  async function readOne(p) {
    set(p.id, { status: 'reading', error_msg: null });
    let page;
    try {
      page = await reader.read(p.url);
      const { data, productId: finalId } = page;
      if (data.productId && data.productId !== finalId) throw new Error('ReefAPI trả về sản phẩm khác với link');
      const twin = finalId && db.prepare('SELECT id FROM products WHERE product_id = ? AND id <> ?').get(finalId, p.id);
      if (twin) throw new Error('Trùng với một sản phẩm đã có trong danh sách');

      const dir = path.join(root, 'products', String(p.id));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'goc.json'), page.raw);
      const { saved, failed } = await downloadImages(data.images, dir, { log });
      const images = saved.map((x, i) => ({ path: `products/${p.id}/${x.name}`, source: x.source, width: x.width, height: x.height, kind: '', use: i < MAX_PICKED, main: i === 0 }));
      const facts = data.specifications.map((s, i) => ({ id: i + 1, text: `${s.name}: ${s.value}`, quote: `${s.name}: ${s.value}`, source: 'Thông số', group: '', use: true }));
      const { images: remote, title, productId: _id, ...rest } = data;
      if (!db.prepare('SELECT id FROM products WHERE id = ?').get(p.id)) return; // bị xoá trong lúc đọc
      set(p.id, {
        status: 'review', product_id: finalId, title, data: rest, images, facts,
        error_msg: failed ? `Có ${failed} trong ${remote.length} ảnh không tải được` : null,
      });
    } catch (e) {
      halted = ['AUTH_FAILED', 'QUOTA_EXCEEDED'].includes(e.code);
      log.warn('Không đọc được sản phẩm TikTok', { product: p.id, code: e.code, error: e.message });
      set(p.id, { status: halted ? 'queued' : 'error', error_msg: e.message });
    }
  }

  /** Đọc lần lượt; dừng khi chưa có khóa, khóa sai hoặc hết điểm */
  function run() {
    if (running) return running;
    if (!reader.ready()) return Promise.resolve();
    halted = false;
    running = (async () => {
      let first = true;
      while (!halted) {
        const next = () => db.prepare("SELECT * FROM products WHERE status = 'queued' ORDER BY id LIMIT 1").get();
        if (!next()) break;
        if (!first) await pause();
        first = false;
        const p = next();
        if (p) await readOne(p);
      }
    })().catch((e) => log.error('Hàng chờ TikTok dừng', { error: e.message })).finally(() => {
      running = null;
      // Link được thêm đúng lúc hàng chờ vừa cạn
      const waiting = db.open && db.prepare("SELECT id FROM products WHERE status = 'queued' LIMIT 1").get();
      if (waiting && !halted) setImmediate(run);
    });
    return running;
  }

  /** Máy chủ vừa khởi động: việc đang dở quay lại hàng chờ */
  function resume() {
    db.prepare("UPDATE products SET status = 'queued' WHERE status IN ('reading', 'verify')").run();
    db.prepare("UPDATE products SET ai_status = 'error', ai_error = 'App đã đóng khi AI đang xem, hãy bấm lại' WHERE ai_status = 'running'").run();
    if (db.prepare("SELECT id FROM products WHERE status = 'queued' LIMIT 1").get()) return run();
    return Promise.resolve();
  }

  function retry(id) {
    const p = get(id);
    if (p.status === 'error' || (p.status === 'queued' && p.error_msg)) {
      set(p.id, { status: 'queued', error_msg: null });
      run();
    } else throw coded('CONFLICT', 'Sản phẩm này không cần đọc lại');
    return get(id);
  }

  function editable(id) {
    const p = get(id);
    if (p.ai_status === 'running') throw coded('CONFLICT', 'AI đang xem sản phẩm này, hãy chờ xong');
    if (!['review', 'approved'].includes(p.status)) throw coded('CONFLICT', 'Sản phẩm chưa đọc xong');
    return p;
  }

  /** Không đọc được trang: cho nhập tay */
  function manual(id) {
    const p = get(id);
    if (p.status !== 'error') throw coded('CONFLICT', 'Chỉ nhập tay khi không đọc được link');
    set(p.id, { status: 'review', error_msg: null });
    return get(id);
  }

  /** Đạo cụ trong dự án luôn là các ảnh đang dùng, ảnh chính đứng đầu */
  const propImages = (images) => {
    const used = images.filter((x) => x.use).sort((a, b) => Number(b.main) - Number(a.main));
    return { local_path: used[0].path, extra_images: JSON.stringify(used.slice(1).map((x) => x.path)) };
  };
  function syncProp(p, images) {
    if (p.status !== 'approved' || !p.prop_id) return;
    if (!images.some((x) => x.use)) throw new Error('Hãy giữ ít nhất một ảnh sản phẩm');
    propService.update(db, log, p.prop_id, propImages(images));
  }

  function update(id, body) {
    const p = editable(id);
    const fields = {};
    if (body.title !== undefined) fields.title = String(body.title || '').trim().slice(0, 500);
    if (body.description !== undefined) fields.data = { ...p.data, description: String(body.description || '').slice(0, 20000) };
    if (body.showcase !== undefined) fields.showcase = body.showcase === true ? 1 : 0;
    if (body.commission !== undefined) {
      const n = body.commission === null || body.commission === '' ? null : Number(body.commission);
      if (n !== null && !(n >= 0 && n <= 100)) throw new Error('Hoa hồng phải từ 0 đến 100%');
      fields.commission = n;
    }
    if (Array.isArray(body.images)) {
      const sent = new Map(body.images.map((x) => [x?.path, x]));
      const images = p.images.map((x) => ({ ...x, use: sent.has(x.path) ? !!sent.get(x.path).use : x.use }));
      const main = images.find((x) => x.use && sent.get(x.path)?.main) || images.find((x) => x.use);
      fields.images = images.map((x) => ({ ...x, main: x === main }));
      syncProp(p, fields.images);
    }
    if (Array.isArray(body.facts)) {
      const known = new Map(p.facts.map((f) => [f.id, f]));
      const groups = new Set();
      // Giữ nguyên mã của ý cũ để câu gốc không bị gắn nhầm khi có ý bị xoá
      let nextId = Math.max(0, ...known.keys());
      fields.facts = body.facts.slice(0, 100).map((f) => {
        const old = known.get(f?.id);
        const text = String(f?.text || '').trim().slice(0, 300);
        const group = old?.group || '';
        // Mỗi chỗ mâu thuẫn chỉ được dùng một ý
        const use = !!f?.use && !(group && groups.has(group));
        if (use && group) groups.add(group);
        return { id: old ? old.id : ++nextId, text, quote: old?.quote || '', source: old ? old.source : 'Bạn nhập', group, use };
      }).filter((f) => f.text);
    }
    if (Object.keys(fields).length) set(p.id, fields);
    return get(id);
  }

  async function upload(id, buffers) {
    const p = editable(id);
    const images = [...p.images];
    for (const buffer of buffers) {
      const x = await productImages.saveImage(buffer, path.join(root, 'products', String(p.id)))
        .catch(() => { throw new Error('Tệp tải lên không phải ảnh đọc được'); });
      const file = `products/${p.id}/${x.name}`;
      if (!images.some((i) => i.path === file)) images.push({ path: file, source: 'upload', width: x.width, height: x.height, kind: '', use: true, main: false });
    }
    if (!images.some((x) => x.main) && images[0]) images[0].main = true;
    syncProp(p, images);
    set(p.id, { images });
    return get(id);
  }

  /** Chạy nền; người dùng bấm mới gọi AI */
  function analyze(id) {
    const p = editable(id);
    if (!p.images.length && !p.data.description) throw new Error('Chưa có ảnh hay mô tả để AI xem');
    set(p.id, { ai_status: 'running', ai_error: null });
    const done = analyzeProduct({ title: p.title, data: p.data, files: p.images.map((x) => path.join(root, x.path)), askText, askImage, log })
      .then(({ images: seen, facts }) => {
        const images = pickImages(p.images.map((x, i) => seenAs(x, seen[i])));
        const own = p.facts.filter((f) => f.source === 'Bạn nhập');
        set(p.id, { images, facts: [...facts, ...own].map((f, i) => ({ ...f, id: i + 1 })), ai_status: 'done' });
      })
      .catch((e) => {
        log.warn('AI không xem được sản phẩm', { product: p.id, error: e.message });
        set(p.id, { ai_status: 'error', ai_error: e.message });
      });
    return { item: get(id), done };
  }

  /**
   * Sản phẩm mới có bảng thông số, chưa ai chọn hay sửa: rút thêm từ tên và mô tả trước khi viết kịch bản.
   * keep: mã thông tin mà kịch bản khác đang dẫn, phải giữ nguyên.
   */
  async function enrich(id, keep = new Set()) {
    const p = get(id);
    const untouched = (x) => x.facts.every((f) => f.source === 'Thông số' && f.use);
    if (!p.data.description || !untouched(p)) return p;
    const found = await extractFacts(sourcesOf(p), { askText, log });
    const live = get(id);
    if (!found.some((f) => f.use) || JSON.stringify(live.facts) !== JSON.stringify(p.facts)) return live;
    const start = Math.max(0, ...live.facts.map((f) => f.id));
    const facts = [...live.facts.map((f) => ({ ...f, use: keep.has(f.id) })), ...found.map((f, i) => ({ ...f, id: start + i + 1 }))];
    set(live.id, { facts });
    const description = facts.filter((f) => f.use).map((f) => '- ' + f.text).join('\n');
    if (live.prop_id && propService.getById(db, live.prop_id)) propService.update(db, log, live.prop_id, { description });
    return get(id);
  }

  /**
   * Trước khi viết kịch bản: ghi mô tả, tên mẫu hàng của từng ảnh và cắt riêng món hàng khỏi ảnh nhiều chữ đang dùng.
   * Mỗi ảnh chỉ xem một lần; ảnh người bán đã chọn thì giữ nguyên.
   */
  async function inspect(id) {
    const p = get(id);
    const unseen = p.images.filter((x) => x.look === undefined);
    if (!askImage) return p;
    if (unseen.some((x) => x.use)) {
      const seen = await describeImages({ title: p.title, data: p.data, files: unseen.map((x) => path.join(root, x.path)), known: p.images.map((x) => x.model), askImage, log });
      const byPath = new Map(unseen.map((x, i) => [x.path, seen[i]]));
      const live = get(id);
      const images = live.images.map((x) => (byPath.has(x.path) && x.look === undefined ? seenAs(x, { ...byPath.get(x.path), kind: x.kind || byPath.get(x.path).kind }) : x));
      const written = db.prepare("SELECT id FROM product_scripts WHERE product_id = ? AND json_array_length(data, '$.shots') > 0 LIMIT 1").get(live.id);
      const chosen = untouchedImages(live.images) && !written ? pickImages(images) : images;
      if (chosen !== images) syncProp(live, chosen);
      set(live.id, { images: chosen });
    }
    const cuts = new Map();
    await Promise.all(get(id).images.filter((x) => x.use && x.kind === 'nhieu_chu' && x.cut === undefined).map(async (x) => {
      try {
        const cut = await cutItem({ title: p.title, file: path.join(root, x.path), askImage, log });
        const saved = cut && await productImages.saveImage(cut.buffer, path.join(root, 'products', String(p.id)));
        cuts.set(x.path, saved ? { cut: `products/${p.id}/${saved.name}`, cut_look: cut.look } : { cut: '' });
      } catch (e) {
        log.warn('Không cắt được ảnh sản phẩm, dùng ảnh gốc', { product: p.id, image: x.path, error: e.message });
      }
    }));
    if (cuts.size) set(p.id, { images: get(id).images.map((x) => (cuts.has(x.path) ? { ...x, ...cuts.get(x.path) } : x)) });
    return get(id);
  }

  /** Duyệt: tạo dự án khổ dọc và đạo cụ là chính sản phẩm; duyệt lại thì cập nhật */
  function approve(id) {
    const p = editable(id);
    const images = p.images.filter((x) => x.use);
    const facts = p.facts.filter((f) => f.use);
    if (!p.title) throw new Error('Hãy nhập tên sản phẩm');
    if (!images.length) throw new Error('Hãy chọn ít nhất một ảnh sản phẩm');
    if (!facts.length) throw new Error('Hãy chọn hoặc nhập ít nhất một thông tin sản phẩm');
    const description = facts.map((f) => '- ' + f.text).join('\n');
    const prop = {
      name: p.title.slice(0, 200), type: 'Sản phẩm', description,
      ...propImages(images),
    };
    db.transaction(() => {
      let dramaId = p.drama_id;
      if (dramaId) dramaService.updateDrama(db, log, dramaId, { title: p.title.slice(0, 200), description });
      else dramaId = dramaService.createDrama(db, log, { title: p.title.slice(0, 200), description, metadata: { aspect_ratio: '9:16', product_id: p.id } }).id;
      const old = p.prop_id && propService.getById(db, p.prop_id);
      const propId = old && old.drama_id === dramaId ? old.id : propService.create(db, log, { drama_id: dramaId, ...prop }).id;
      propService.update(db, log, propId, prop);
      set(p.id, { status: 'approved', drama_id: dramaId, prop_id: propId });
    })();
    return get(id);
  }

  /** Chỉ gỡ khỏi danh sách; dự án đã tạo vẫn dùng ảnh trong thư mục sản phẩm nên giữ lại tệp */
  function remove(id) {
    const p = get(id);
    db.prepare('DELETE FROM products WHERE id = ?').run(p.id);
    run();
  }

  return { list, get, add, retry, manual, update, upload, analyze, enrich, inspect, approve, remove, resume, run, idle: () => running || Promise.resolve() };
}

module.exports = { createProductService };
