const crypto = require('crypto');
const prompts = require('./productMediaPrompt');
const { PRESENTER, PRESENTER_KEY, presenterLook } = require('./productScriptService');
const { getGlobalSetting, setGlobalSetting } = require('./settingsService');
const library = require('./characterLibraryService');
const { bannedRole, claimedRole, roleMessage } = require('./productPolicy');

const coded = (code, message) => Object.assign(new Error(message), { code });
const MAX_TRIES = 3;
const PARALLEL_KEY = 'product_media_parallel';
const MAX_PARALLEL = 4;
const { isHairPreset } = require('./hairPresets');

const CUT_SIZE = '1024x1024';
const UPLOADED = 'upload'; // ảnh nhân vật bạn tự đưa lên, không phụ thuộc mô tả
const BUSY = ['queued', 'running'];
const FACE = 'nguoi-dan'; // ảnh người dẫn trong danh sách ảnh của mô tả: đổi ảnh khác thì mô tả đã sửa vẫn dùng được
const MAX_PROMPT = 8000;
const OUTDATED = 'Kịch bản hoặc ảnh đã đổi sau khi bạn sửa mô tả video. Hãy đọc lại mô tả trước khi tạo';
const NO_PRESENTER = 'Chưa chạy vì ảnh nhân vật chưa tạo được';
const INTERRUPTED = 'App đóng khi đang tạo nên chưa biết việc đã được nhận hay chưa. Hãy xem lịch sử trên frontie.stream trước khi tạo lại để tránh bị trừ tiền hai lần';

/**
 * Lỗi nào thì làm gì:
 * - safe: chắc chắn chưa tạo việc, tự thử lại được
 * - ask:  có thể đã bị trừ tiền, chỉ tạo lại khi bạn bấm từng mục
 * - stop: hết số dư hoặc khóa sai, dừng cả hàng chờ
 * - new:  bị từ chối, lần chạy sau tạo lại
 */
function classify(message) {
  const m = String(message || '');
  if (/mất kết nối|HTTP 5\d\d|không trả về|khởi động lại|fetch failed|time ?out|aborted|ECONN|socket/i.test(m) && !/ảnh tham chiếu/.test(m)) return 'ask';
  if (/số dư|insufficient|not enough|balance|quota|credit|HTTP 40[123]\b|unauthorized|invalid api key|chưa cấu hình/i.test(m)) return 'stop';
  if (/ảnh tham chiếu|HTTP 429|rate limit|too many requests/i.test(m)) return 'safe';
  return 'new';
}

/**
 * Hàng chờ của cả lô kịch bản đã duyệt: ảnh nhân vật dùng chung (không bắt buộc), rồi mỗi kịch bản một video liền
 * (ảnh nhân vật + ảnh sản phẩm + mô tả các cảnh theo mốc giây). Video lưu theo mã kịch bản. Mọi việc tốn phí chỉ chạy khi có người bấm.
 */
function createProductMediaService({ db, log, products, scripts, images, videos, onVideo = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const now = () => new Date().toISOString();
  const active = new Map();

  const rowOf = (kind, refId) => db.prepare('SELECT * FROM product_media WHERE kind = ? AND ref_id = ?').get(kind, refId);
  const rowById = (id) => {
    const r = db.prepare('SELECT * FROM product_media WHERE id = ?').get(Number(id));
    if (!r) throw coded('NOT_FOUND', 'Không tìm thấy ảnh hoặc video');
    return r;
  };
  function set(id, fields) {
    const values = { ...fields, updated_at: now() };
    const keys = Object.keys(values);
    db.prepare(`UPDATE product_media SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...keys.map((k) => values[k]), id);
  }
  /** Khoá cũ ghi mọi ảnh gửi kèm; khoá mới chỉ ghi ảnh các cảnh dùng. Đổi một lần để video đã tạo không bị báo là bản cũ */
  function shortKey(key) {
    try {
      const x = JSON.parse(key);
      if (x.length === 2 && typeof x[0] === 'string') return JSON.stringify([shortKey(x[0]), x[1]]);
      if (!Array.isArray(x[0]) || !Array.isArray(x[2])) return key;
      x[2] = [...new Set(x[0].map((s) => s[3]))].filter((p) => x[2].includes(p));
      return JSON.stringify(x);
    } catch (_) {
      return key;
    }
  }
  for (const r of db.prepare("SELECT id, path_key, source_key FROM product_media WHERE kind = 'video'").all()) {
    const next = [shortKey(r.path_key), shortKey(r.source_key)];
    if (next[0] !== r.path_key || next[1] !== r.source_key) db.prepare('UPDATE product_media SET path_key = ?, source_key = ? WHERE id = ?').run(...next, r.id);
  }
  const parallel = () => Math.min(MAX_PARALLEL, Math.max(1, Math.trunc(Number(getGlobalSetting(db, PARALLEL_KEY, 2))) || 2));

  // ---- Kịch bản cần những gì ----

  /** Các ảnh, video của một kịch bản đã duyệt; null nếu chưa duyệt */
  function describe(script) {
    if (script.status !== 'approved') return null;
    const product = products.get(script.product_id);
    const scene = db.prepare('SELECT * FROM scenes WHERE episode_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1').get(script.episode_id);
    const character = db.prepare('SELECT * FROM characters WHERE drama_id = ? AND name = ? AND deleted_at IS NULL ORDER BY id LIMIT 1').get(script.drama_id, PRESENTER.name);
    const row = rowOf('presenter', 0);
    // Ảnh bạn đặt riêng ở màn hình dự án được ưu tiên hơn ảnh dùng chung
    const own = character?.local_path && character.local_path !== row?.path ? character.local_path : '';
    const state = own ? 'done' : stateOf(row, presenterKey());
    const presenter = { state, path: own || (state === 'done' ? row.path : '') };
    const { shots } = script;
    const host = shots.some((x) => x.type === 'nguoi_dan');
    const picked = shots.map((x) => x.image).filter(Boolean);
    const productImages = picked.length ? prompts.productRefs(product.images, picked) : [];
    // Khoá chỉ ghi ảnh gốc mà các cảnh chọn: cắt lại ảnh hay thêm ảnh khác không làm video đã tạo thành bản cũ
    const chosen = [...new Set(picked)].filter((p) => product.images.some((x) => x.use && x.path === p));
    const look = !host ? '' : presenter.path || presenterLook(db);
    const keyWith = (who) => JSON.stringify([shots.map((x) => [x.type, x.visual, x.duration, x.image, x.voice]), who, chosen, scene?.location || '', scene?.prompt || '']);
    // Ảnh nhân vật đang được tạo thì vẫn coi là sẽ có
    const face = host && (presenter.path || state === 'busy');
    const promptRefs = [...(face ? [FACE] : []), ...productImages.map((x) => x.path)];
    const version = crypto.createHash('sha1').update(JSON.stringify([keyWith(face ? FACE : look), promptRefs])).digest('hex');
    const saved = db.prepare('SELECT * FROM product_video_prompts WHERE script_id = ?').get(script.id);
    const edit = saved ? { text: prompts.remapRefs(saved.text, JSON.parse(saved.refs), promptRefs), outdated: saved.version !== version } : null;
    const videoKey = edit ? JSON.stringify([keyWith(look), edit.text]) : keyWith(look);
    return { script, product, scene, character, presenter, shots, host, products: productImages, video: rowOf('video', script.id), videoKey, promptRefs, version, edit };
  }

  const request = (d, presenter, note) => prompts.videoRequest({ shots: d.shots, title: d.product.title, scene: d.scene, presenter, appearance: presenterLook(db), products: d.products, note });

  /** Soát mô tả đã sửa: trong ngoặc kép chỉ soát lời tự xưng. Ngoặc kép lẻ không được nuốt sang dòng khác */
  const roleInPrompt = (text) => bannedRole(text.replace(/"[^"\n]*"/g, ' ')) || claimedRole(text);

  /** Câu báo nếu nội dung gửi đi có nhân vật TikTok cấm; rỗng nếu ổn. Tên sản phẩm và lời đọc nằm trong ngoặc kép nên bỏ qua khi soát hình */
  function blocked(d, note = d.video?.note) {
    // Dài hơn mức của mô hình thì số giây gửi đi bị cắt bớt, trả tiền cho video thiếu cảnh
    const max = videos.info()?.max_seconds;
    const seconds = prompts.videoSeconds(d.shots);
    if (max && seconds > max) return `Mô hình video đang chọn làm tối đa ${max} giây, kịch bản dài ${seconds} giây. Hãy đổi mô hình ở trang Cấu hình AI hoặc viết lại kịch bản ngắn hơn`;
    if (d.edit) { const role = roleInPrompt(d.edit.text); return role ? roleMessage(role) : ''; }
    const said = d.shots.map((x) => claimedRole(x.voice)).find(Boolean);
    const seen = [...d.shots.map((x) => x.visual), d.scene?.location, d.scene?.prompt, note, d.host && !d.presenter.path ? presenterLook(db) : ''];
    const role = seen.map(bannedRole).find(Boolean) || said;
    return role ? roleMessage(role) : '';
  }
  const refuse = (text) => { const role = bannedRole(text); if (role) throw new Error(roleMessage(role)); };

  /** Mô tả sẽ gửi đi: bản bạn đã sửa, hoặc bản tự dựng từ kịch bản */
  function promptOf(d) {
    const face = d.promptRefs[0] === FACE ? d.presenter.path || FACE : '';
    return { text: d.edit?.text ?? request(d, face, d.video?.note).prompt, edited: !!d.edit, outdated: !!d.edit?.outdated, refs: d.promptRefs, version: d.version };
  }
  function approvedScript(id) {
    const d = describe(scripts.get(id));
    if (!d) throw coded('CONFLICT', 'Hãy duyệt kịch bản trước');
    return d;
  }

  /** refs, version là những gì bạn đang thấy lúc sửa: nội dung đã đổi thì bản sửa được giữ và báo đọc lại, không gắn nhầm ảnh */
  function setPrompt(id, body) {
    const d = approvedScript(id);
    const text = String(body.text || '').normalize('NFC').replace(/\r\n?/g, '\n').trim();
    if (!text) throw new Error('Mô tả video đang trống');
    if (text.length > MAX_PROMPT) throw new Error(`Mô tả video dài quá ${MAX_PROMPT} ký tự`);
    const refs = (Array.isArray(body.refs) ? body.refs : []).map(String);
    const problem = prompts.refProblem(text, refs.length);
    if (problem) throw new Error(problem);
    if (body.version === d.version && text === promptOf({ ...d, edit: null }).text) return clearPrompt(id);
    const role = roleInPrompt(text);
    if (role) throw new Error(roleMessage(role));
    db.prepare(`INSERT INTO product_video_prompts (script_id, text, refs, version, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (script_id) DO UPDATE SET text = excluded.text, refs = excluded.refs, version = excluded.version, updated_at = excluded.updated_at`)
      .run(d.script.id, text, JSON.stringify(refs), String(body.version || ''), now());
    return promptOf(approvedScript(id));
  }
  /** Về bản tự dựng từ kịch bản */
  function clearPrompt(id) {
    db.prepare('DELETE FROM product_video_prompts WHERE script_id = ?').run(Number(id));
    return promptOf(approvedScript(id));
  }

  /** Tình trạng một mục: done | busy | recover (đã trả tiền, chỉ cần lấy về) | held (chờ bạn quyết) | need */
  function stateOf(row, key) {
    if (!row) return 'need';
    if (BUSY.includes(row.status)) return 'busy';
    if (row.path && row.path_key === key) return 'done';
    if (row.source_key !== key) return 'need';
    return { poll: 'recover', ask: 'held' }[row.retry] || 'need';
  }
  const presenterKey = () => (rowOf('presenter', 0)?.path_key === UPLOADED ? UPLOADED : presenterLook(db));

  function todo(scriptIds, step) {
    const jobs = new Map();
    const held = new Set();
    // renew: đã có video nhưng kịch bản, nhân vật hoặc đạo cụ đã đổi; review: mô tả đã sửa cần đọc lại nên chưa tạo
    const out = { presenter: 0, video: 0, renew: 0, recover: 0, held: 0, review: 0, total: 0 };
    const take = (kind, refId, scriptId, key, state, old) => {
      const id = `${kind}:${refId}`;
      if (state === 'held') held.add(id);
      if (!['need', 'recover'].includes(state) || jobs.has(id)) return;
      jobs.set(id, { kind, refId, scriptId, key, recover: state === 'recover' });
      if (state === 'recover') { out.recover++; return; }
      out[kind]++;
      if (old) out.renew++;
    };
    for (const id of scriptIds) {
      const d = describe(scripts.get(id));
      if (!d) continue;
      if (step === 'video') {
        const state = stateOf(d.video, d.videoKey);
        if (d.edit?.outdated && state === 'need') { out.review++; continue; }
        take('video', d.script.id, d.script.id, d.videoKey, state, !!d.video?.path);
      }
      else if (d.host) take('presenter', 0, d.script.id, presenterKey(), d.presenter.state, false);
    }
    out.held = held.size;
    out.total = out.presenter + out.video;
    return { plan: out, jobs: [...jobs.values()] };
  }

  const idsOf = (value) => {
    const ids = [...new Set((Array.isArray(value) ? value : []).map(Number).filter(Number.isInteger))];
    if (!ids.length) throw new Error('Chưa chọn kịch bản nào');
    return ids;
  };
  const stepOf = (step) => { if (!['image', 'video'].includes(step)) throw new Error('Bước không hợp lệ'); return step; };
  const plan = ({ script_ids, step }) => todo(idsOf(script_ids), stepOf(step)).plan;

  // ---- Đưa vào hàng chờ ----

  function needSource(kind) {
    if (kind === 'video' && !videos.info()) throw coded('CONFLICT', 'Chưa có mô hình video. Hãy thêm Frontie cho video ở trang Cấu hình AI');
    if (kind !== 'video' && !images.info()) throw coded('CONFLICT', 'Chưa có mô hình ảnh. Hãy tải ảnh nhân vật có sẵn lên');
  }
  function enqueue({ kind, refId, scriptId, key, recover, note, samples }) {
    const old = rowOf(kind, refId);
    const fields = { script_id: scriptId, status: 'queued', source_key: key, error_msg: null, retry: recover ? 'poll' : '' };
    if (note !== undefined) fields.note = note;
    // Lấy lại kết quả cũ thì giữ ảnh mẫu của lần đó, tạo mới thì chỉ dùng ảnh mẫu vừa chọn
    if (!recover) fields.samples = JSON.stringify(samples || []);
    if (old) set(old.id, fields);
    else db.prepare('INSERT INTO product_media (kind, ref_id, script_id, status, source_key, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(kind, refId, scriptId, 'queued', key, note || '', now(), now());
  }

  /** expect là con số bạn đã thấy lúc bấm; khác đi thì không chạy */
  function start({ script_ids, step, expect }) {
    needSource(stepOf(step));
    const { plan: p, jobs } = todo(idsOf(script_ids), step);
    if (Number(expect) !== p.total) throw coded('CONFLICT', `Số ${step === 'video' ? 'video' : 'ảnh'} cần tạo đã đổi thành ${p.total}, hãy xem lại rồi bấm chạy`);
    // Chặn cả lô trước khi gửi cái nào, việc đã trả tiền thì vẫn cho lấy về
    for (const x of jobs.filter((j) => !j.recover)) {
      const d = x.kind === 'video' && describe(scripts.get(x.scriptId));
      const problem = d && blocked(d);
      if (problem) throw coded('CONFLICT', `"${d.script.title}": ${problem}`);
      if (!d) refuse(presenterLook(db));
    }
    db.transaction(() => jobs.forEach(enqueue))();
    pump();
    return p;
  }

  /** Tạo lại một mục. recover: chỉ lấy lại kết quả đã trả tiền, không tạo việc mới */
  function redo(id, { note, recover = false, samples } = {}) {
    const r = rowById(id);
    if (BUSY.includes(r.status)) throw coded('CONFLICT', 'Mục này đang được tạo');
    if (recover && r.retry !== 'poll') throw coded('CONFLICT', 'Không còn kết quả cũ để lấy lại');
    needSource(r.kind);
    let key = presenterLook(db);
    if (r.kind === 'video') {
      const d = approvedScript(r.script_id);
      if (!recover && d.edit?.outdated) throw coded('CONFLICT', OUTDATED);
      const problem = !recover && blocked(d, note);
      if (problem) throw coded('CONFLICT', problem);
      key = d.videoKey;
    } else if (!recover) refuse(`${key}. ${note ?? r.note}`);
    const picked = recover || r.kind !== 'presenter' ? [] : samplesOf(samples, r);
    // Người dẫn đã thay đồ không còn khớp mô tả cũ nên coi như ảnh có sẵn
    if (picked.length) key = UPLOADED;
    enqueue({ samples: picked, kind: r.kind, refId: r.ref_id, scriptId: r.script_id, key: recover ? r.source_key : key, recover, note: note === undefined ? undefined : String(note).trim().slice(0, 500) });
    pump();
    return { ok: true };
  }

  /** Ảnh mẫu trang phục, kiểu tóc… cho lần tạo lại người dẫn */
  function samplesOf(value, row) {
    const list = (Array.isArray(value) ? value : []).map((x) => ({ kind: String(x?.kind), path: String(x?.path) }));
    if (!list.length) return [];
    if (list.some((x) => !Object.hasOwn(prompts.SAMPLE_KINDS, x.kind) || !(x.kind === 'kieu_toc' && isHairPreset(x.path)) && !/^products\/nguoi-dan\/[\w-]+\.\w+$/.test(x.path))) throw new Error('Ảnh mẫu không hợp lệ');
    if (new Set(list.map((x) => x.kind)).size < list.length) throw new Error('Mỗi loại chỉ chọn một ảnh mẫu');
    if (!row.path) throw coded('CONFLICT', 'Chưa có ảnh người dẫn để thay đồ');
    if (list.some((x) => x.path === row.path)) throw new Error('Ảnh mẫu trùng với ảnh người dẫn đang dùng');
    const { model, max_refs: max } = images.info();
    const need = 1 + prompts.sampleRefs(list).length;
    if (max !== undefined && need > max) throw coded('CONFLICT', max < 2 ? `Mô hình ${model} không nhận ảnh mẫu, hãy chọn mô hình ảnh khác ở trang Cấu hình AI` : `Mô hình ${model} chỉ nhận ${max - 1} ảnh mẫu mỗi lần, hãy bớt ảnh hoặc đổi mô hình ở trang Cấu hình AI`);
    // Món đã tách ở lần trước thì dùng lại, không trả tiền lần nữa
    const cut = new Map(prompts.sampleRefs(JSON.parse(row.samples)).map((x) => [x.path + x.kinds, x.clean]));
    return prompts.sampleRefs(list).flatMap(({ path, kinds }) => kinds.map((kind) => ({ kind, path, clean: isHairPreset(path) ? path : cut.get(path + kinds) || '' })));
  }

  /** Trả các mục chưa chạy về như cũ; mục đang chạy vẫn chạy nốt */
  function release(message, only) {
    const rows = db.prepare("SELECT * FROM product_media WHERE status = 'queued'").all().filter((r) => !only || r.kind !== 'video' || only.includes(r.script_id));
    for (const r of rows) set(r.id, { status: r.path ? 'done' : 'error', error_msg: message });
    return rows.length;
  }
  /** script_ids: chỉ dừng video của các kịch bản này và ảnh nhân vật dùng chung; bỏ trống là dừng hết */
  const stop = ({ script_ids } = {}) => ({ stopped: release('Đã dừng khi chưa chạy', script_ids && idsOf(script_ids)) });

  // ---- Nhân vật ----

  /** Đổi mô tả: ảnh cũ thành "Bản cũ", không tự tạo lại */
  function setPresenter({ appearance }) {
    const next = String(appearance || '').trim().slice(0, 500);
    if (!next) throw new Error('Hãy mô tả ngoại hình nhân vật');
    refuse(next);
    const old = presenterLook(db);
    db.transaction(() => {
      setGlobalSetting(db, PRESENTER_KEY, next);
      db.prepare('UPDATE characters SET appearance = ?, updated_at = ? WHERE name = ? AND appearance = ? AND drama_id IN (SELECT drama_id FROM products)').run(next, now(), PRESENTER.name, old);
    })();
    return { appearance: next };
  }

  /** Dùng ảnh có sẵn làm nhân vật, không tốn phí */
  async function uploadPresenter(buffer) {
    if (!buffer) throw new Error('Chưa chọn ảnh');
    const path = await images.store(buffer).catch(() => { throw new Error('Tệp tải lên không phải ảnh đọc được'); });
    const old = rowOf('presenter', 0);
    if (BUSY.includes(old?.status)) throw coded('CONFLICT', 'Ảnh nhân vật đang được tạo, hãy chờ xong');
    db.transaction(() => {
      if (!old) db.prepare("INSERT INTO product_media (kind, ref_id, script_id, status, created_at, updated_at) VALUES ('presenter', 0, 0, 'done', ?, ?)").run(now(), now());
      else if (old.path) bindPresenter(path, 'local_path = ?', old.path);
      set(rowOf('presenter', 0).id, { status: 'done', path, path_key: UPLOADED, source_key: UPLOADED, note: '', samples: '[]', retry: '', error_msg: null, generation_id: null });
    })();
    return { ok: true };
  }

  /** Lưu ảnh mẫu, chưa tạo gì nên không tốn phí */
  async function uploadSample(buffer) {
    if (!buffer) throw new Error('Chưa chọn ảnh');
    return { path: await images.store(buffer).catch(() => { throw new Error('Tệp tải lên không phải ảnh đọc được'); }) };
  }

  const readImage = (path) => images.read(path).catch(() => { throw new Error('Không còn tệp ảnh của nhân vật này trên máy'); });

  /** Lưu người dẫn vào kho nhân vật chung. Ảnh đã có trong kho thì cập nhật tên và mô tả */
  async function savePresenter({ name, description }) {
    const title = String(name || '').trim().slice(0, 100);
    if (!title) throw new Error('Hãy đặt tên nhân vật');
    const row = rowOf('presenter', 0);
    if (!row?.path) throw new Error('Chưa có ảnh nhân vật để lưu');
    // Tệp đặt tên theo nội dung nên cùng một ảnh luôn ra cùng đường dẫn
    const path = await images.store(await readImage(row.path));
    const fields = { name: title, description: String(description || presenterLook(db)).trim().slice(0, 500) };
    const old = db.prepare('SELECT id FROM character_libraries WHERE drama_id IS NULL AND local_path = ? AND deleted_at IS NULL').get(path);
    const item = old
      ? library.updateLibraryItem(db, log, old.id, fields)
      : library.createLibraryItem(db, log, { ...fields, image_url: '/static/' + path, local_path: path, source_type: 'presenter' });
    return { id: item.id, name: item.name, updated: !!old };
  }

  /** Dùng một nhân vật trong kho làm người dẫn, không tốn phí */
  async function usePresenter(id) {
    const item = library.getLibraryItem(db, id);
    if (!item) throw coded('NOT_FOUND', 'Nhân vật không còn trong kho');
    const path = item.local_path || String(item.image_url || '').match(/^(?:https?:\/\/[^/]+)?\/static\/([^?#]+)/)?.[1];
    if (!path) throw new Error('Nhân vật này chưa có ảnh trên máy');
    // Kiểm trước khi đổi ảnh, để không đổi nửa chừng
    refuse(`${item.name || ''}. ${item.description || ''}`);
    await uploadPresenter(await readImage(path));
    if (String(item.description || '').trim()) setPresenter({ appearance: item.description });
    return { appearance: presenterLook(db) };
  }

  // ---- Chạy ----

  /** Video chờ ảnh nhân vật đang tạo để không dùng nhầm ảnh cũ */
  function nextRow() {
    const making = db.prepare("SELECT 1 FROM product_media WHERE kind = 'presenter' AND status = 'running'").get();
    const r = db.prepare("SELECT * FROM product_media WHERE status = 'queued' ORDER BY kind = 'video', id LIMIT 1").get();
    return making && r?.kind === 'video' ? undefined : r;
  }

  function pump() {
    while (db.open && active.size < parallel()) {
      const r = nextRow();
      if (!r) return;
      set(r.id, { status: 'running' });
      active.set(r.id, work(r).catch((e) => {
        log.error('Hàng chờ ảnh, video lỗi', { media: r.id, error: e.message });
        if (db.open) finish(r, { error: e.message, retry: 'ask' });
      }).finally(() => { active.delete(r.id); if (db.open) pump(); }));
    }
  }

  function finish(r, result) {
    if (result.path) {
      set(r.id, { status: 'done', path: result.path, path_key: r.source_key, error_msg: null, retry: '' });
      if (r.kind === 'video') {
        // Bước sau hỏng thì video vừa trả tiền vẫn phải được giữ
        try { onVideo(r.ref_id); } catch (e) { log.warn('Chưa tự xuất được video', { script: r.ref_id, error: e.message }); }
      }
      return;
    }
    const kind = result.retry || classify(result.error);
    const old = rowById(r.id).path;
    log.warn('Không tạo được ảnh hoặc video', { media: r.id, kind: r.kind, error: result.error });
    // Tạo lại hỏng thì vẫn còn bản cũ để dùng
    set(r.id, { status: old ? 'done' : 'error', error_msg: result.error, retry: ['poll', 'ask'].includes(kind) ? kind : '' });
    if (kind === 'stop') release(`Đã dừng cả lô: ${result.error}`);
    // Không lặng lẽ tạo video thiếu ảnh nhân vật mà bạn đang chờ
    else if (r.kind === 'presenter') release(NO_PRESENTER);
  }

  async function work(r) {
    await null; // trả lời giao diện trước khi bắt đầu
    let recover = r.retry === 'poll';
    for (let i = 1; ; i++) {
      let request;
      let result;
      // Hỏng khi tách món thì chưa tạo người dẫn
      if (!recover && r.kind === 'presenter') result = await cutSamples(r);
      if (!db.open) return;
      // Dựng lời nhắc hỏng thì chưa gửi gì đi, không cần dè chừng tiền
      if (!result) try { request = recover ? null : build(r); } catch (e) { return finish(r, { error: e.message, retry: 'new' }); }
      result = result || await (r.kind === 'video' ? makeVideo : makeImage)(r, request);
      if (!db.open) return;
      const kind = result.path ? '' : result.retry || classify(result.error);
      if (!['safe', 'poll'].includes(kind) || i >= MAX_TRIES) return finish(r, result);
      recover = kind === 'poll';
      await wait(2000 * i);
      if (!db.open) return;
    }
  }

  function build(r) {
    if (r.kind === 'presenter') refuse(`${presenterLook(db)}. ${r.note}`);
    if (r.kind === 'presenter') {
      const samples = JSON.parse(r.samples);
      return {
        prompt: prompts.presenterPrompt(presenterLook(db), r.note, samples),
        refs: samples.length ? [r.path, ...prompts.sampleRefs(samples).map((x) => x.clean)] : [],
      };
    }
    const d = describe(scripts.get(r.script_id));
    if (!d) throw new Error('Kịch bản chưa duyệt hoặc đã bị bỏ');
    const problem = blocked(d, r.note);
    if (problem) throw new Error(problem);
    if (d.host && d.presenter.path && d.character && !d.character.local_path) bindPresenter(d.presenter.path, 'id = ?', d.character.id);
    const { prompt, refs } = request(d, d.presenter.path, r.note);
    if (d.edit && (d.edit.outdated || refs.length !== d.promptRefs.length)) throw new Error(OUTDATED);
    // Nội dung có thể đã đổi trong lúc chờ: ghi đúng bản vừa gửi đi
    r.source_key = d.videoKey;
    set(r.id, { source_key: d.videoKey });
    // Không gắn storyboard_id: videoService sẽ lấy thời lượng của riêng cảnh đó thay cho cả video
    return { drama_id: d.script.drama_id, prompt: prompts.sentPrompt(d.edit?.text || prompt), reference_image_urls: refs.map((x) => '/static/' + x), duration: prompts.videoSeconds(d.shots), aspect_ratio: '9:16', resolution: '720p' };
  }

  const bindPresenter = (path, where, value) => db.prepare(`UPDATE characters SET image_url = ?, local_path = ?, updated_at = ? WHERE ${where}`).run('/static/' + path, path, now(), value);

  /** Ghi một lần gọi dịch vụ ảnh; đang gọi mà tắt app thì resume() biết để hỏi bạn */
  function newGeneration(r, prompt, size) {
    const info = images.info() || {};
    const t = now();
    r.generation_id = Number(db.prepare(`INSERT INTO image_generations (provider, model, prompt, size, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'processing', ?, ?)`).run(info.provider || '', info.model || null, prompt, size, t, t).lastInsertRowid);
    set(r.id, { generation_id: r.generation_id });
    return r.generation_id;
  }

  /** Tách từng món khỏi ảnh mẫu, xong ảnh nào ghi ảnh đó. Trả về lỗi nếu có */
  async function cutSamples(r) {
    const samples = JSON.parse(r.samples);
    for (const { path, kinds } of prompts.sampleRefs(samples).filter((x) => !x.clean)) {
      const prompt = prompts.cutPrompt(kinds);
      const genId = newGeneration(r, prompt, CUT_SIZE);
      let result;
      try { result = await images.create({ prompt, size: CUT_SIZE, image_gen_id: genId, reference_image_urls: ['/static/' + path] }); } catch (e) { result = { error: e.message }; }
      const clean = result?.image_url && await images.save(result.image_url);
      if (!db.open) return { error: 'Đã đóng' };
      const error = clean ? null : result?.image_url ? 'Đã tách món khỏi ảnh mẫu nhưng chưa lưu được về máy' : result?.error || 'Dịch vụ không trả về ảnh';
      // Không ghi image_url: ảnh này không phải người dẫn nên không được lấy lại làm người dẫn
      db.prepare('UPDATE image_generations SET status = ?, local_path = ?, error_msg = ?, updated_at = ? WHERE id = ?').run(clean ? 'completed' : 'failed', clean || null, error, now(), genId);
      if (error) return { error, ...(result?.image_url && { retry: 'ask' }) };
      for (const x of samples) if (x.path === path) x.clean = clean;
      r.samples = JSON.stringify(samples);
      set(r.id, { samples: r.samples });
    }
    return null;
  }

  async function makeImage(r, req) {
    let genId = r.generation_id;
    let url;
    if (req) {
      genId = newGeneration(r, req.prompt, prompts.PRESENTER_SIZE);
      let result;
      try { result = await images.create({ prompt: req.prompt, size: prompts.PRESENTER_SIZE, image_gen_id: genId, ...(req.refs.length && { reference_image_urls: req.refs.map((x) => '/static/' + x) }) }); } catch (e) { result = { error: e.message }; }
      if (!db.open) return { error: 'Đã đóng' };
      url = result?.image_url;
      if (!url) {
        const error = result?.error || 'Dịch vụ không trả về ảnh';
        db.prepare("UPDATE image_generations SET status = 'failed', error_msg = ?, updated_at = ? WHERE id = ?").run(error, now(), genId);
        return { error };
      }
      // Lưu liên kết trước khi tải để tải hỏng vẫn lấy lại được mà không trả tiền lần nữa
      if (!url.startsWith('data:')) db.prepare('UPDATE image_generations SET image_url = ?, updated_at = ? WHERE id = ?').run(url, now(), genId);
    } else url = db.prepare('SELECT image_url FROM image_generations WHERE id = ?').get(genId)?.image_url;
    const path = url && await images.save(url);
    if (!db.open) return { error: 'Đã đóng' };
    if (!path) {
      const error = 'Đã tạo ảnh nhưng chưa lưu được về máy';
      db.prepare("UPDATE image_generations SET status = 'failed', error_msg = ?, updated_at = ? WHERE id = ?").run(error, now(), genId);
      return { error, retry: url && !url.startsWith('data:') ? 'poll' : 'ask' };
    }
    db.transaction(() => {
      const local = '/static/' + path;
      db.prepare("UPDATE image_generations SET status = 'completed', image_url = ?, local_path = ?, error_msg = NULL, completed_at = ?, updated_at = ? WHERE id = ?").run(url.startsWith('data:') ? local : url, path, now(), now(), genId);
      // Đổi nhân vật thì các dự án đang dùng ảnh cũ đổi theo; ảnh bạn tự đặt thì giữ
      if (r.path) bindPresenter(path, 'local_path = ?', r.path);
    })();
    return { path };
  }

  async function makeVideo(r, req) {
    if (req) {
      const id = videos.create(req).id;
      r.generation_id = id;
      set(r.id, { generation_id: id });
    } else {
      const g = videos.get(r.generation_id);
      if (!g) return { error: 'Không còn dữ liệu của video cũ', retry: 'ask' };
      if (g.status !== 'completed') {
        const again = videos.resume(g.id);
        if (!again.ok) return { error: g.error_msg || again.error, retry: g.provider_task_id ? 'new' : 'ask' };
      }
    }
    let g = videos.get(r.generation_id);
    while (g && !['completed', 'failed'].includes(g.status)) {
      await wait(2000);
      if (!db.open) return { error: 'Đã đóng' };
      g = videos.get(r.generation_id);
    }
    if (!g) return { error: 'Bản ghi video đã bị xoá', retry: 'ask' };
    if (g.status === 'completed' && g.local_path) return { path: g.local_path };
    if (g.status === 'completed') {
      const error = 'Đã tạo video nhưng chưa tải được về máy';
      // Đưa về failed để hỏi và tải lại bằng mã cũ
      db.prepare("UPDATE video_generations SET status = 'failed', error_msg = ? WHERE id = ?").run(error, g.id);
      return { error, retry: g.provider_task_id ? 'poll' : 'ask' };
    }
    const error = g.error_msg || 'Không tạo được video';
    if (!g.provider_task_id) return { error };
    const kind = classify(error);
    // Việc đã được nhận: lỗi đường truyền thì hỏi lại bằng mã cũ, dịch vụ báo hỏng thì mới tạo mới
    return { error, retry: kind !== 'new' || /chưa trả kết quả|Tải video/i.test(error) ? 'poll' : 'new' };
  }

  function resume() {
    for (const r of db.prepare("SELECT * FROM product_media WHERE status = 'running' ORDER BY kind = 'video', id").all()) {
      const image = r.kind !== 'video' && r.generation_id && db.prepare('SELECT status, image_url FROM image_generations WHERE id = ?').get(r.generation_id);
      if (r.kind === 'video' ? r.generation_id : /^https?:/.test(image?.image_url || '')) set(r.id, { status: 'queued', retry: 'poll' });
      else if (image?.status === 'processing') {
        db.prepare("UPDATE image_generations SET status = 'failed', error_msg = ? WHERE id = ?").run(INTERRUPTED, r.generation_id);
        set(r.id, { status: r.path ? 'done' : 'error', retry: 'ask', error_msg: INTERRUPTED });
        release(NO_PRESENTER);
      } else set(r.id, { status: 'queued', retry: '' });
    }
    pump();
  }

  // ---- Đưa ra giao diện ----

  const toItem = (r, key) => r && { id: r.id, status: r.status, path: r.path, note: r.note, samples: JSON.parse(r.samples).map(({ kind, path }) => ({ kind, path })), error_msg: r.error_msg, retry: r.retry, stale: !!r.path && r.path_key !== key && !BUSY.includes(r.status) };
  function forScript(id) {
    const script = scripts.get(id);
    const d = describe(script);
    const head = { id: script.id, title: script.title, status: script.status, product_id: script.product_id, drama_id: script.drama_id, episode_id: script.episode_id, episode_number: script.episode_number };
    if (!d) return { script: head, shots: [], refs: [], video: null };
    return {
      script: head,
      location: d.scene?.location || '',
      seconds: prompts.videoSeconds(d.shots),
      host: d.host,
      refs: [...(d.host && d.presenter.path ? [d.presenter.path] : []), ...d.products.map((x) => x.path)],
      presenter: d.host ? d.presenter.path : '',
      prompt: promptOf(d),
      blocked: blocked(d),
      video: toItem(d.video, d.videoKey) || null,
      shots: d.shots.map((x, i) => ({ number: i + 1, type: x.type, duration: x.duration, visual: x.visual, voice: x.voice, text: x.text || '' })),
    };
  }

  /** Đạo cụ là chính các ảnh đã chọn của sản phẩm */
  const propOf = (id) => { const p = products.get(id); return { id: p.id, title: p.title, images: p.images.map(({ path, kind, use, main }) => ({ path, kind, use, main })) }; };

  /** Mọi kịch bản đã duyệt, hoặc chỉ của một sản phẩm, cho màn hình nhân vật và video */
  function board(productId) {
    const all = products.list().filter((p) => !productId || p.id === Number(productId)).flatMap((p) => scripts.summary(p.id));
    const ids = all.filter((s) => s.status === 'approved').map((s) => s.id);
    const list = ids.map(forScript);
    return {
      ...info(),
      busy: db.prepare("SELECT COUNT(*) n FROM product_media WHERE status IN ('queued', 'running')").get().n,
      waiting: db.prepare("SELECT COUNT(*) n FROM product_media WHERE status = 'queued'").get().n,
      plan: { image: todo(ids, 'image').plan, video: todo(ids, 'video').plan },
      presenter: { appearance: presenterLook(db), uploaded: presenterKey() === UPLOADED, item: toItem(rowOf('presenter', 0), presenterKey()) || null },
      props: [...new Set(list.map((x) => x.script.product_id))].map(propOf),
      scripts: list,
      // Cả bản chưa duyệt, để số thứ tự khớp với trang kịch bản
      choices: productId ? all.map(({ id, status }) => ({ id, status })) : [],
    };
  }

  /** Số liệu ngắn gọn của một kịch bản cho danh sách */
  function summary(scriptId) {
    const d = describe(scripts.get(scriptId));
    if (!d) return null;
    const state = stateOf(d.video, d.videoKey);
    return { done: state === 'done', busy: state === 'busy', error: d.video?.status === 'error' };
  }

  const info = () => ({ parallel: parallel(), image: images.info(), video: videos.info() });
  function setParallel(value) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PARALLEL) throw new Error(`Số việc cùng lúc phải từ 1 đến ${MAX_PARALLEL}`);
    setGlobalSetting(db, PARALLEL_KEY, String(n));
    pump();
    return info();
  }
  async function idle() { while (active.size) await Promise.all(active.values()); }

  return { plan, start, redo, stop, setPrompt, clearPrompt, setPresenter, uploadPresenter, uploadSample, savePresenter, usePresenter, forScript, board, summary, info, setParallel, resume, idle };
}

module.exports = { createProductMediaService, classify };
