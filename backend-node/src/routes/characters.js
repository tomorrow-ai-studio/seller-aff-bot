const fs = require('fs');
const path = require('path');
const response = require('../response');
const characterLibraryService = require('../services/characterLibraryService');
const storageLayout = require('../services/storageLayout');
const seedance2AssetGuards = require('../utils/seedance2AssetGuards');

function routes(db, cfg, log, uploadService) {
  return {
    getOne: (req, res) => {
      try {
        const row = db.prepare(
          'SELECT id, drama_id, name, role, appearance, description, personality, voice_style, image_url, local_path, polished_prompt, four_view_image_url, identity_anchors, seedance2_asset, seedance2_voice_asset, negative_prompt, updated_at FROM characters WHERE id = ? AND deleted_at IS NULL'
        ).get(Number(req.params.id));
        if (!row) return response.notFound(res, 'Nhân vật không tồn tại');
        if (row.seedance2_asset) {
          try {
            row.seedance2_asset = JSON.parse(row.seedance2_asset);
          } catch (_) {
            row.seedance2_asset = null;
          }
        } else {
          row.seedance2_asset = null;
        }
        if (row.seedance2_voice_asset) {
          try {
            row.seedance2_voice_asset = JSON.parse(row.seedance2_voice_asset);
          } catch (_) {
            row.seedance2_voice_asset = null;
          }
        } else {
          row.seedance2_voice_asset = null;
        }
        response.success(res, { character: row });
      } catch (err) {
        log.error('characters getOne', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    update: (req, res) => {
      try {
        const out = characterLibraryService.updateCharacter(db, log, req.params.id, req.body || {});
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Lưu thành công' });
      } catch (err) {
        log.error('characters update', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    delete: (req, res) => {
      try {
        const out = characterLibraryService.deleteCharacter(db, log, req.params.id);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Xoá thành công' });
      } catch (err) {
        log.error('characters delete', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    batchGenerateImages: (req, res) => {
      try {
        const body = req.body || {};
        const characterIds = body.character_ids;
        log.info('batch-generate-images request', { character_ids: characterIds, model: body.model, style: body.style });
        if (!Array.isArray(characterIds) || characterIds.length === 0) {
          return response.badRequest(res, 'character_ids không được để trống');
        }
        if (characterIds.length > 10) {
          return response.badRequest(res, 'Mỗi lần tạo tối đa 10 nhân vật');
        }
        const out = characterLibraryService.batchGenerateCharacterImages(
          db,
          log,
          cfg,
          characterIds,
          body.model,
          body.style
        );
        if (!out.ok) {
          return response.badRequest(res, out.error);
        }
        response.success(res, {
          message: 'Đã gửi tác vụ tạo hàng loạt',
          count: out.count,
        });
      } catch (err) {
        log.error('characters batch-generate-images', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    generateImage: async (req, res) => {
      try {
        const body = req.body || {};
        const out = await characterLibraryService.generateCharacterFourViewImage(
          db,
          log,
          cfg,
          req.params.id,
          body.model,
          body.style
        );
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          if (out.error === 'unauthorized') return response.notFound(res, 'Tập phim không tồn tại hoặc không có quyền');
          return response.badRequest(res, out.error);
        }
        response.success(res, {
          message: 'Đã gửi tác vụ tạo ảnh bốn góc nhìn của nhân vật',
          image_generation: out.image_generation,
        });
      } catch (err) {
        log.error('characters generate-image', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    uploadImage: (req, res) => {
      if (!req.file || !req.file.buffer) {
        return response.badRequest(res, 'Vui lòng chọn tệp');
      }
      try {
        const rawStorage = cfg?.storage?.local_path || './data/storage';
        const storagePath = path.isAbsolute(rawStorage)
          ? rawStorage
          : path.join(process.cwd(), rawStorage);
        const baseUrl = cfg?.storage?.base_url || '';
        const charRow = db
          .prepare('SELECT drama_id FROM characters WHERE id = ? AND deleted_at IS NULL')
          .get(Number(req.params.id));
        const projectSubdir = storageLayout.getProjectStorageSubdir(db, charRow?.drama_id);
        const { url, local_path } = uploadService.uploadFile(
          storagePath,
          baseUrl,
          log,
          req.file.buffer,
          req.file.originalname || 'image.png',
          req.file.mimetype,
          'characters',
          projectSubdir
        );
        const out = characterLibraryService.uploadCharacterImage(db, log, req.params.id, url);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Tải lên thành công', url, local_path, filename: req.file.originalname, size: req.file.size });
      } catch (err) {
        log.error('characters upload-image', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    putImage: (req, res) => {
      try {
        const body = req.body || {};
        const charIdNum = Number(req.params.id);
        const prevFull = db
          .prepare('SELECT id, local_path, image_url, seedance2_asset FROM characters WHERE id = ? AND deleted_at IS NULL')
          .get(charIdNum);
        if (!prevFull) return response.notFound(res, 'Nhân vật không tồn tại');
        const nextImg = body.image_url !== undefined ? body.image_url : prevFull.image_url;
        const nextLp = body.local_path !== undefined ? body.local_path : prevFull.local_path;
        seedance2AssetGuards.markStaleOnCharacterMainImageDrift(db, log, prevFull, {
          image_url: nextImg,
          local_path: nextLp,
        });
        // Chỉ cập nhật ảnh chính khi image_url được truyền rõ ràng, tránh làm mất ảnh chính khi chỉ truyền ref_image
        if (body.image_url !== undefined) {
          const out = characterLibraryService.uploadCharacterImage(db, log, req.params.id, body.image_url, {
            skipStaleMark: true,
          });
          if (!out.ok) {
            if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
            return response.badRequest(res, out.error);
          }
        }
        const extraFields = [];
        const extraParams = [];
        if (body.local_path !== undefined) { extraFields.push('local_path = ?'); extraParams.push(body.local_path ?? null); }
        if (body.extra_images !== undefined) { extraFields.push('extra_images = ?'); extraParams.push(body.extra_images ?? null); }
        if (body.ref_image !== undefined) { extraFields.push('ref_image = ?'); extraParams.push(body.ref_image ?? null); }
        if (extraFields.length > 0) {
          db.prepare(`UPDATE characters SET ${extraFields.join(', ')}, updated_at = ? WHERE id = ?`).run(
            ...extraParams, new Date().toISOString(), Number(req.params.id)
          );
        }
        response.success(res, { message: 'Lưu thành công' });
      } catch (err) {
        log.error('characters put image', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    imageFromLibrary: (req, res) => {
      try {
        const libraryId = (req.body || {}).library_id;
        if (libraryId == null) return response.badRequest(res, 'Thiếu library_id');
        const out = characterLibraryService.applyLibraryItemToCharacter(db, log, req.params.id, libraryId);
        if (!out.ok) {
          if (out.error === 'library item not found') return response.notFound(res, 'Mục trong thư viện nhân vật không tồn tại');
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Áp dụng thành công' });
      } catch (err) {
        log.error('characters image-from-library', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    addToLibrary: (req, res) => {
      try {
        const category = (req.body || {}).category;
        const out = characterLibraryService.addCharacterToLibrary(db, log, req.params.id, category);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã thêm vào thư viện nhân vật của phim này', item: out.item });
      } catch (err) {
        log.error('characters add-to-library', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    addToMaterialLibrary: (req, res) => {
      try {
        const out = characterLibraryService.addCharacterToMaterialLibrary(db, log, req.params.id);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã thêm vào thư viện tư liệu chung', item: out.item });
      } catch (err) {
        log.error('characters add-to-material-library', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    extractAnchors: (req, res) => {
      const charRow = db.prepare(
        'SELECT id, appearance, identity_anchors FROM characters WHERE id = ? AND deleted_at IS NULL'
      ).get(Number(req.params.id));
      if (!charRow) return response.notFound(res, 'Nhân vật không tồn tại');
      if (!charRow.appearance) return response.badRequest(res, 'Nhân vật thiếu mô tả ngoại hình, không thể trích đặc điểm nhận dạng');
      const { enrichIdentityAnchors } = require('../services/characterGenerationService');
      setImmediate(() => {
        enrichIdentityAnchors(db, log, charRow.id, charRow.appearance).catch(() => {});
      });
      response.success(res, { message: 'Đã bắt đầu trích đặc điểm nhận dạng, vui lòng làm mới sau để xem' });
    },
    generateFourViewImage: async (req, res) => {
      try {
        const body = req.body || {};
        const modelName = body.model_name || body.model || undefined;
        const style = body.style || undefined;
        const out = await characterLibraryService.generateCharacterFourViewImage(db, log, cfg, req.params.id, modelName, style);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          if (out.error === 'unauthorized') return response.notFound(res, 'Tập phim không tồn tại hoặc không có quyền');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã gửi tác vụ tạo ảnh bốn góc nhìn', image_generation: out.image_generation });
      } catch (err) {
        log.error('characters generate-four-view-image', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    generatePrompt: async (req, res) => {
      try {
        const body = req.body || {};
        const modelName = body.model_name || body.model || undefined;
        const style = body.style || undefined;
        const out = await characterLibraryService.generateCharacterPromptOnly(db, log, cfg, req.params.id, modelName, style);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã tạo prompt', polished_prompt: out.polished_prompt });
      } catch (err) {
        log.error('characters generate-prompt', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    extractFromImage: async (req, res) => {
      try {
        const out = await characterLibraryService.extractAppearanceFromImage(db, log, cfg, req.params.id);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã trích mô tả ngoại hình', appearance: out.appearance });
      } catch (err) {
        log.error('characters extract-from-image', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    /** Đăng ký asset vào thư viện tư liệu Jimeng (video Seedance 2.0... tham chiếu asset://) */
    sd2Certify: async (req, res) => {
      try {
        const out = await characterLibraryService.registerCharacterJimengMaterialAsset(db, log, cfg, req.params.id);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã cập nhật xác thực tư liệu SD2', seedance2_asset: out.seedance2_asset });
      } catch (err) {
        log.error('characters sd2-certify', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    sd2CertifyRefresh: async (req, res) => {
      try {
        const out = await characterLibraryService.refreshCharacterJimengMaterialAsset(db, log, cfg, req.params.id);
        if (!out.ok) {
          if (out.error === 'character not found') return response.notFound(res, 'Nhân vật không tồn tại');
          return response.badRequest(res, out.error);
        }
        response.success(res, { message: 'Đã làm mới trạng thái xác thực', seedance2_asset: out.seedance2_asset });
      } catch (err) {
        log.error('characters sd2-certify-refresh', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    /** Tải lên âm thanh tham chiếu giọng nhân vật cho Seedance 2.0 */
    sd2VoiceUpload: async (req, res) => {
      try {
        const charId = Number(req.params.id);
        const charRow = db
          .prepare('SELECT id, drama_id FROM characters WHERE id = ? AND deleted_at IS NULL')
          .get(charId);
        if (!charRow) return response.notFound(res, 'Nhân vật không tồn tại');

        if (!req.file) return response.badRequest(res, 'Vui lòng tải lên tệp âm thanh');

        const allowedExt = ['.mp3', '.wav', '.m4a', '.ogg'];
        const ext = path.extname(req.file.originalname || '').toLowerCase();
        if (!allowedExt.includes(ext)) {
          return response.badRequest(res, 'Chỉ hỗ trợ định dạng mp3/wav/m4a/ogg');
        }

        const storageLocalPath = cfg?.storage?.local_path;
        const storageRoot = storageLocalPath
          ? path.isAbsolute(storageLocalPath)
            ? storageLocalPath
            : path.join(process.cwd(), storageLocalPath)
          : path.join(process.cwd(), 'data', 'storage');

        const relDir = `drama_${charRow.drama_id}/characters/voice`;
        const absDir = path.join(storageRoot, relDir);
        if (!fs.existsSync(absDir)) fs.mkdirSync(absDir, { recursive: true });

        const safeName = `char_${charId}_voice_${Date.now()}${ext}`;
        const absPath = path.join(absDir, safeName);
        fs.writeFileSync(absPath, req.file.buffer);

        const publicUrl = `/static/${relDir}/${safeName}`;
        const now = new Date().toISOString();

        const payload = {
          status: 'active',
          url: publicUrl,
          local_path: `${relDir}/${safeName}`,
          certified_at: now,
          duration: null,
          format: ext.replace('.', ''),
        };

        db.prepare('UPDATE characters SET seedance2_voice_asset = ?, updated_at = ? WHERE id = ?').run(
          JSON.stringify(payload),
          now,
          charId
        );

        response.success(res, { message: 'Đã lưu giọng tham chiếu Seedance 2.0', seedance2_voice_asset: payload });
      } catch (err) {
        log.error('characters sd2-voice-upload', { error: err.message });
        response.internalError(res, err.message);
      }
    },
    sd2VoiceRefresh: async (req, res) => {
      try {
        const charId = Number(req.params.id);
        const row = db
          .prepare('SELECT seedance2_voice_asset FROM characters WHERE id = ? AND deleted_at IS NULL')
          .get(charId);
        if (!row) return response.notFound(res, 'Nhân vật không tồn tại');
        let asset = null;
        if (row.seedance2_voice_asset) {
          try {
            asset = JSON.parse(row.seedance2_voice_asset);
          } catch (_) {
            asset = null;
          }
        }
        response.success(res, { message: 'Đã làm mới trạng thái', seedance2_voice_asset: asset });
      } catch (err) {
        log.error('characters sd2-voice-refresh', { error: err.message });
        response.internalError(res, err.message);
      }
    },
  };
}

module.exports = routes;
