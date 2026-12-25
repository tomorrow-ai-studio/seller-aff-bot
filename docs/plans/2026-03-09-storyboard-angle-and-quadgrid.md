# Góc máy phân cảnh + Ảnh chuỗi lưới 4 ô - Kế hoạch triển khai

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Sửa lỗi góc nền ảnh phân cảnh bị cố định, đồng thời hỗ trợ chế độ tạo ảnh chuỗi lưới 4 ô.

**Architecture:**
- Tính năng 1: trong `buildStoryboardContext()` của `framePromptService.js`, dịch trường `angle` thành mô tả đầy đủ có hàm ý phối cảnh rồi đưa vào ngữ cảnh, để AI tạo nền đúng góc nhìn theo góc máy.
- Tính năng 2: frontend thêm công tắc toàn cục "Ảnh chuỗi lưới 4 ô"; khi bật, lúc tạo ảnh sẽ truyền `frame_type: 'quad_grid'`; `imageService.js` ở backend phát hiện cờ này thì trước tiên dùng AI tạo 4 prompt khung hình, ghép thành prompt định dạng lưới 4 ô, rồi gọi API tạo ảnh để tạo một ảnh 4 ô.
- Dùng trường `frame_type` sẵn có để lưu cờ, không cần DB migration.

**Tech Stack:** Node.js, better-sqlite3, Vue 3, Element Plus

---

## Task 1: Mở rộng mô tả góc máy (tính năng 1)

**Files:**
- Modify: `backend-node/src/services/framePromptService.js`

**Step 1: Thêm hàm phụ ánh xạ góc máy trước `buildStoryboardContext()`**

Thêm ở đầu file (sau `const loadConfig`):

```js
function expandAngleDescription(angle, isEnglish) {
  if (!angle) return null;
  const a = String(angle).trim().toLowerCase();
  if (isEnglish) {
    if (a.includes('low') || a === 'góc thấp') return 'camera angle: low-angle upward shot, scene background shows sky/ceiling/treetops from below, strong upward perspective';
    if (a.includes('high') || a === 'góc cao') return 'camera angle: high-angle downward shot, bird\'s eye view perspective, background shows ground/floor/scene from above';
    if (a.includes('side') || a === 'góc nghiêng') return 'camera angle: side-angle shot, profile composition, background extends laterally';
    if (a.includes('back') || a === 'phía sau') return 'camera angle: rear shot, character\'s back to camera, background scene stretches ahead';
    return `camera angle: eye-level horizontal shot, normal perspective`;
  } else {
    if (a.includes('góc thấp') || a.includes('low')) return 'Góc máy: quay ngước từ góc thấp, nền thể hiện hiệu ứng phối cảnh ngước nhìn bầu trời/trần nhà/tán cây, hướng nhìn nghiêng lên';
    if (a.includes('góc cao') || a.includes('high')) return 'Góc máy: quay chúc xuống từ góc cao, nhìn từ trên cao như mắt chim, nền thể hiện phối cảnh mặt đất/bối cảnh nhìn từ trên xuống';
    if (a.includes('nghiêng') || a.includes('side')) return 'Góc máy: góc nghiêng, bố cục theo chiều ngang, nền trải dài sang hai bên';
    if (a.includes('sau') || a.includes('back')) return 'Góc máy: quay từ sau lưng nhân vật, nhân vật quay lưng về ống kính, bối cảnh nền kéo dài phía trước nhân vật';
    return 'Góc máy: quay ngang tầm mắt, bố cục phối cảnh bình thường';
  }
}
```

**Step 2: Sửa phần xử lý angle trong `buildStoryboardContext()`**

Tìm đoạn gốc:
```js
  if (sb.angle) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'angle_label', sb.angle));
  }
```

Thay bằng:
```js
  if (sb.angle) {
    const isEn = promptI18n.isEnglish(cfg);
    const angleDesc = expandAngleDescription(sb.angle, isEn);
    if (angleDesc) parts.push(angleDesc);
  }
```

**Step 3: Sửa tương tự `generateImagePrompt()` trong `episodeStoryboardService.js`**

`generateImagePrompt()` trong `episodeStoryboardService.js` là hàm tạo image_prompt ban đầu, cũng cần thêm thông tin góc máy. Tìm:
```js
function generateImagePrompt(sb, style) {
  const parts = [];
  if (sb.location) {
    let locationDesc = sb.location;
    if (sb.time) locationDesc += ', ' + sb.time;
    parts.push(locationDesc);
  }
  ...
  const styleText = style && String(style).trim();
  if (styleText) parts.push(styleText + ', first frame');
  else parts.push('first frame');
  return parts.length ? parts.join(', ') : (styleText ? styleText + ', first frame' : 'first frame');
}
```

Sau `parts.push(locationDesc)`, thêm thông tin góc máy:
```js
  if (sb.angle) {
    const a = String(sb.angle).trim().toLowerCase();
    if (a.includes('góc thấp') || a.includes('low')) parts.push('low-angle upward shot');
    else if (a.includes('góc cao') || a.includes('high')) parts.push('high-angle downward shot, bird\'s eye view');
    else if (a.includes('nghiêng') || a.includes('side')) parts.push('side-angle shot');
    else if (a.includes('sau') || a.includes('back')) parts.push('rear shot from behind character');
    else parts.push('eye-level shot');
  }
```

**Step 4: Commit**
```bash
git add backend-node/src/services/framePromptService.js backend-node/src/services/episodeStoryboardService.js
git commit -m "feat: expand camera angle to perspective description in storyboard image prompts"
```

---

## Task 2: Tạo ảnh lưới 4 ô (backend của tính năng 2)

**Files:**
- Modify: `backend-node/src/services/imageService.js`

**Step 1: Thêm hàm `buildQuadGridPrompt()` vào `imageService.js`**

Sau `const path = require('path')` ở đầu file, import framePromptService (lưu ý tránh phụ thuộc vòng, require bên trong hàm).

Thêm trước hàm `processImageGeneration`:

```js
async function buildQuadGridPrompt(db, log, cfg, storyboardId, model) {
  const framePromptService = require('./framePromptService');
  const sb = framePromptService.loadStoryboard(db, storyboardId);
  if (!sb) return null;
  const scene = framePromptService.loadScene(db, sb.scene_id);
  const characterNames = framePromptService.loadStoryboardCharacterNames(db, storyboardId);

  const [first, key1, key2, last] = await Promise.all([
    framePromptService.generateSingleFrameExported(db, log, cfg, sb, scene, characterNames, model, 'first'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sb, scene, characterNames, model, 'key'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sb, scene, characterNames, model, 'key'),
    framePromptService.generateSingleFrameExported(db, log, cfg, sb, scene, characterNames, model, 'last'),
  ]);

  const style = cfg?.style?.default_style || '';
  const styleNote = style ? `, consistent style: ${style}` : '';
  return `Generate a 2x2 four-panel storyboard grid image (comic strip layout, clear panel borders). Each panel shows a different moment in sequence${styleNote}:
Panel 1 (top-left, first frame): ${first.prompt}
Panel 2 (top-right, key moment): ${key1.prompt}
Panel 3 (bottom-left, key moment): ${key2.prompt}
Panel 4 (bottom-right, last frame): ${last.prompt}
All panels have consistent character appearance and scene. Clear visible borders between panels. Sequential action progression.`;
}
```

**Step 2: Export `generateSingleFrame` trong `framePromptService.js`**

Thêm vào `module.exports` của `framePromptService.js`:
```js
  generateSingleFrameExported: generateSingleFrame,
```

**Step 3: Thêm nhánh lưới 4 ô vào `processImageGeneration()`**

Trong `processImageGeneration`, tìm vị trí trước `// ── Step 1: Lấy cấu hình AI ──`, thêm phần xử lý lưới 4 ô:

```js
  // ── Chế độ lưới 4 ô: tạo 4 prompt khung hình trước, rồi ghép prompt tổ hợp ──────────────────
  if (row.frame_type === 'quad_grid' && row.storyboard_id) {
    try {
      const quadPrompt = await buildQuadGridPrompt(db, log, cfg, row.storyboard_id, row.model);
      if (quadPrompt) {
        db.prepare('UPDATE image_generations SET prompt = ?, updated_at = ? WHERE id = ?')
          .run(quadPrompt, new Date().toISOString(), imageGenId);
        row.prompt = quadPrompt;
      }
    } catch (quadErr) {
      log.warn('[Tạo ảnh] Tạo prompt lưới 4 ô thất bại, dùng prompt gốc', { error: quadErr.message });
    }
  }
```

Đặt đoạn mã này trước comment `// ── Step 1: Lấy cấu hình AI ──`.

**Step 4: Commit**
```bash
git add backend-node/src/services/imageService.js backend-node/src/services/framePromptService.js
git commit -m "feat: add quad-grid storyboard image generation support"
```

---

## Task 3: Giao diện lưới 4 ô (frontend của tính năng 2)

**Files:**
- Modify: `frontweb/src/views/FilmCreate.vue`

**Step 1: Thêm biến reactive `quadGridMode`**

Trong file, tìm gần `const resourcePanelCollapsed = ref(false)` (khoảng dòng 1432), thêm:
```js
const quadGridMode = ref(false)
```

**Step 2: Thêm công tắc lưới 4 ô vào hàng cấu hình phân cảnh**

Tìm khu cấu hình phân cảnh (`<div class="sb-config-row">` khoảng dòng 511), sau `</label>` cuối cùng và trước `</div>`, thêm:

```html
          <span class="sb-config-divider">|</span>
          <label class="sb-config-item">
            <span class="sb-config-label">Ảnh chuỗi lưới 4 ô</span>
            <el-switch v-model="quadGridMode" />
            <span class="sb-config-hint">Tạo ảnh tham chiếu dạng chuỗi gồm 4 khung</span>
          </label>
```

**Step 3: Sửa tham số truyền trong `onGenerateSbImage()`**

Tìm hàm `onGenerateSbImage` (khoảng dòng 1744), sửa lời gọi `imagesAPI.create()`:

```js
    const res = await imagesAPI.create({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      prompt: sb.image_prompt || sb.description || '',
      model: undefined,
      style: getSelectedStyle(),
      frame_type: quadGridMode.value ? 'quad_grid' : undefined,
    })
```

**Step 4: Sửa tạo ảnh phân cảnh hàng loạt để cũng truyền quad_grid**

Tìm hàm `startBatchImageGeneration` (khoảng dòng 1527), tìm chỗ gọi `imagesAPI.create` bên trong, thêm tương tự:
```js
      frame_type: quadGridMode.value ? 'quad_grid' : undefined,
```

**Step 5: Commit**
```bash
git add frontweb/src/views/FilmCreate.vue
git commit -m "feat: add quad-grid mode switch to storyboard UI"
```

---

## Các bước kiểm tra

1. Khởi động lại dịch vụ backend
2. Mở trang phân cảnh của một tập
3. **Kiểm tra góc máy**: chọn một phân cảnh có góc "góc cao" (nhìn từ trên xuống), bấm tạo ảnh phân cảnh, quan sát xem nền ảnh AI tạo ra có phối cảnh nhìn từ trên xuống không
4. **Kiểm tra lưới 4 ô**: bật công tắc lưới 4 ô, bấm nút "Tạo phân cảnh" của một phân cảnh, chờ rồi xác nhận ảnh tạo ra có bố cục 4 ô 2×2
5. **Kiểm tra hàng loạt**: bật chế độ lưới 4 ô rồi bấm "Tạo ảnh phân cảnh hàng loạt", xác nhận mọi phân cảnh đều tạo ảnh lưới 4 ô
