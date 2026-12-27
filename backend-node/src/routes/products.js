const fs = require('fs');
const path = require('path');
const multer = require('multer');
const response = require('../response');
const { requireLocal } = require('./chatgpt');
const { createProductApi } = require('../services/productApi');
const { getGlobalSetting, setGlobalSetting } = require('../services/settingsService');
const { createProductService } = require('../services/productService');
const { createProductScriptService } = require('../services/productScriptService');
const { createProductMediaService } = require('../services/productMediaService');
const { createProductExportService } = require('../services/productExportService');
const { createProductCheckService } = require('../services/productCheckService');
const { createProductPostService } = require('../services/productPostService');
const { hairPresets } = require('../services/hairPresets');
const vieneu = require('../services/vieneuTts');
const textProvider = require('../services/textProvider');

/** API sản phẩm: dán link TikTok Shop, duyệt ảnh và thông tin */
module.exports = function registerProductRoutes(r, { db, log, storageRoot, vieneuHome }) {
  const aiClient = require('../services/aiClient');
  const root = path.resolve(storageRoot);
  const reader = createProductApi({ getKey: () => getGlobalSetting(db, 'reefapi_key', '') });
  const askImage = (prompt, system, buffer) => aiClient.generateTextWithVision(db, log, 'text', prompt, system,
    { imageUrl: 'data:image/jpeg;base64,' + buffer.toString('base64') }, { json_mode: true, temperature: 0.1, max_tokens: 4000 });
  const service = createProductService({
    db, log, storageRoot: root,
    reader, askImage,
    askText: (prompt, system) => aiClient.generateText(db, log, 'text', prompt, system, { json_mode: true, temperature: 0.1 }),
  });
  const scripts = createProductScriptService({
    db, log, products: service,
    hasSource: () => textProvider.hasSource(db),
    askText: (prompt, system) => aiClient.generateText(db, log, 'text', prompt, system, { json_mode: true, temperature: 0.7 }),
  });

  const imageClient = require('../services/imageClient');
  const videoClient = require('../services/videoClient');
  const videoService = require('../services/videoService');
  const { downloadImageToLocal } = require('../services/uploadService');
  const { saveImage } = require('../services/productImages');
  const sourceInfo = (c) => (c ? { provider: c.provider, model: c.default_model || (Array.isArray(c.model) ? c.model[0] : c.model) || '' } : null);
  const media = createProductMediaService({
    db, log, products: service, scripts,
    // Video xong thì ghép chữ, nhạc luôn: chạy trên máy, không tốn phí
    onVideo: (id) => exporter.start({ script_ids: [id] }),
    images: {
      info: () => {
        const c = sourceInfo(imageClient.getDefaultImageConfig(db, null, null, 'storyboard_image'));
        return c?.provider === 'frontie' ? { ...c, max_refs: require('../services/frontie').maxImageRefs(c.model) } : c;
      },
      create: (opts) => imageClient.callImageApi(db, log, { ...opts, imageServiceType: 'storyboard_image', storage_local_path: root }),
      save: (url) => downloadImageToLocal(root, url, 'characters', log, 'ig', 'products'),
      store: async (buffer) => 'products/nguoi-dan/' + (await saveImage(buffer, path.join(root, 'products', 'nguoi-dan'))).name,
      read: async (name) => {
        const file = path.resolve(root, name);
        if (!file.startsWith(root + path.sep)) throw new Error('Ảnh nằm ngoài thư mục lưu trữ');
        return fs.promises.readFile(file);
      },
    },
    videos: {
      info: () => {
        const c = sourceInfo(videoClient.getDefaultVideoConfig(db));
        return c?.provider === 'frontie' ? { ...c, max_seconds: require('../services/frontie').maxVideoSeconds(c.model) } : c;
      },
      create: (body) => videoService.createGeneration(db, log, body),
      get: (id) => db.prepare('SELECT * FROM video_generations WHERE id = ? AND deleted_at IS NULL').get(id),
      resume: (id) => videoService.resumeFailedVideoPoll(db, log, id),
    },
  });

  // Luôn đọc bằng VieNeu trên máy: các dịch vụ giọng khác tính tiền từng câu
  const voiceHome = () => db.prepare("SELECT base_url FROM ai_service_configs WHERE service_type = 'tts' AND provider = 'vieneu' AND is_active = 1 AND deleted_at IS NULL ORDER BY is_default DESC, id LIMIT 1").get()?.base_url || vieneuHome;
  const exporter = createProductExportService({
    db, log, storageRoot: root, media,
    checkVoice: () => vieneu.runtime(voiceHome()),
    speak: ({ text, voice }) => vieneu.synthesize({ text, voice, baseUrl: voiceHome() }),
  });

  const checker = createProductCheckService({ db, log, storageRoot: root, products: service, media, askImage });
  const poster = createProductPostService({
    db, log, products: service, scripts, media,
    hasSource: () => textProvider.hasSource(db),
    askText: (prompt, system) => aiClient.generateText(db, log, 'text', prompt, system, { json_mode: true, temperature: 0.7 }),
  });

  const handle = (fn) => async (req, res) => {
    try {
      const data = await fn(req.params.id, req.body || {}, req);
      if (!res.headersSent) response.success(res, data); // tệp tải về đã tự gửi
    } catch (e) {
      if (e.code === 'CONFLICT') return response.error(res, 409, 'CONFLICT', e.message);
      if (e.code === 'NOT_FOUND') return response.notFound(res, e.message);
      log.error('products', { path: req.path, error: e.message });
      response.badRequest(res, e.message);
    }
  };
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 16 * 1024 * 1024, files: 20 } });

  const uploadMusic = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });

  r.use('/products', requireLocal);
  r.get('/products', handle(() => service.list().map((p) => ({ ...p, scripts: scripts.summary(p.id).map((s) => ({ ...s, media: s.status === 'approved' ? media.summary(s.id) : null, posted: poster.count(s.id) })) }))));
  r.post('/products', handle((_id, body) => service.add(body.links)));
  // Khóa chỉ ghi vào, không bao giờ trả ra
  r.get('/products/source', handle(() => ({ has_key: reader.ready() })));
  r.put('/products/source', handle(async (_id, body) => {
    const key = String(body.key || '').trim();
    if (!key || /\s/.test(key) || key.length > 300) throw new Error('Khóa ReefAPI không hợp lệ');
    const remaining = await reader.credits(key);
    setGlobalSetting(db, 'reefapi_key', key);
    service.run();
    return { has_key: true, remaining };
  }));
  r.post('/products/scripts', handle((_id, body) => scripts.add(body)));
  r.get('/products/scripts/:id', handle((id) => scripts.get(id)));
  r.put('/products/scripts/:id', handle((id, body) => scripts.update(id, body)));
  r.delete('/products/scripts/:id', handle((id) => { scripts.remove(id); return { ok: true }; }));
  r.post('/products/scripts/:id/rewrite', handle((id, body) => scripts.rewrite(id, body.note, body.length)));
  r.post('/products/scripts/:id/approve', handle((id) => scripts.approve(id)));
  r.post('/products/scripts/:id/revise', handle((id, body) => scripts.revise(id, body)));
  r.put('/products/scripts/:id/prompt', handle((id, body) => media.setPrompt(id, body)));
  r.delete('/products/scripts/:id/prompt', handle((id) => media.clearPrompt(id)));
  // Nhân vật và video: chỉ media/run và media/:id/redo tạo việc tốn phí
  r.get('/products/media', handle((_id, _body, req) => poster.attach(checker.attach(exporter.attach(media.board(req.query.product))))));
  r.put('/products/media', handle((_id, body) => media.setParallel(body.parallel)));
  r.post('/products/media/run', handle((_id, body) => media.start(body)));
  r.post('/products/media/stop', handle((_id, body) => media.stop(body)));
  r.put('/products/media/presenter', handle((_id, body) => media.setPresenter(body)));
  r.post('/products/media/presenter/image', upload.single('file'), handle((_id, _body, req) => media.uploadPresenter(req.file?.buffer)));
  r.post('/products/media/presenter/sample', upload.single('file'), handle((_id, _body, req) => media.uploadSample(req.file?.buffer)));
  r.get('/products/media/presenter/hair', handle(() => hairPresets(root)));
  r.post('/products/media/presenter/library', handle((_id, body) => media.savePresenter(body)));
  r.put('/products/media/presenter/library/:id', handle((id) => media.usePresenter(id)));
  r.post('/products/media/:id/redo', handle((id, body) => media.redo(id, body)));
  // Giọng đọc, chữ, nhạc và xuất MP4: chạy trên máy, không tốn phí
  r.post('/products/exports', handle((_id, body) => exporter.start(body)));
  r.put('/products/exports', handle((_id, body) => exporter.saveSettings(body)));
  r.post('/products/exports/stop', handle((_id, body) => exporter.stop(body)));
  // multer đọc tên tệp theo latin1 nên tên tiếng Việt phải giải mã lại
  r.post('/products/exports/music', uploadMusic.single('file'), handle((_id, _body, req) => exporter.setMusic(req.file?.buffer, Buffer.from(req.file?.originalname || '', 'latin1').toString('utf8'))));
  r.delete('/products/exports/music', handle(() => exporter.removeMusic()));
  // Kiểm tra trước khi đăng: dùng AI văn bản đang cài để nhìn hình, không tạo ảnh hay video
  r.post('/products/scripts/:id/check', handle((id) => checker.start(id)));
  r.put('/products/scripts/:id/label', handle((id, body) => checker.setLabel(id, body.on === true)));
  r.get('/products/scripts/:id/evidence', handle((id, _body, req) => {
    const { name, buffer } = checker.evidence(id);
    req.res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name.replace(/[\\/:*?"<>|]/g, ' '))}.zip` });
    req.res.send(buffer);
  }));
  // Bước Đăng: bạn tự đăng trên TikTok, app chỉ chuẩn bị mô tả và ghi lại
  r.post('/products/scripts/:id/caption', handle((id) => poster.writeCaption(id)));
  r.put('/products/scripts/:id/caption', handle((id, body) => poster.saveCaption(id, body.text)));
  r.post('/products/scripts/:id/posts', handle((id, body) => poster.addPost(id, body)));
  r.delete('/products/scripts/:id/posts/:post', handle((id, _body, req) => poster.removePost(id, req.params.post)));
  r.get('/products/:id/scripts', handle((id) => scripts.listFor(id)));
  r.get('/products/:id', handle((id) => service.get(id)));
  r.put('/products/:id', handle((id, body) => service.update(id, body)));
  r.delete('/products/:id', handle((id) => { service.remove(id); scripts.removeFor(id); return { ok: true }; }));
  r.post('/products/:id/retry', handle((id) => service.retry(id)));
  r.post('/products/:id/manual', handle((id) => service.manual(id)));
  r.post('/products/:id/analyze', handle((id) => service.analyze(id).item));
  r.post('/products/:id/approve', handle((id) => service.approve(id)));
  r.post('/products/:id/images', upload.array('files', 20), handle((id, _body, req) => service.upload(id, (req.files || []).map((f) => f.buffer))));

  service.resume();
  scripts.resume();
  media.resume();
  exporter.resume();
  checker.resume();
  poster.resume();
  return service;
};
