# Góc máy cho ảnh phân cảnh + Ảnh chuỗi lưới 4 ô - Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Sửa lỗi góc nền bị cố định khi tạo ảnh phân cảnh (để trường angle của máy quay điều khiển phối cảnh nền), đồng thời thêm chế độ tạo ảnh chuỗi lưới 4 ô (dùng prompt đặc biệt để tạo một lần ảnh tham chiếu phân cảnh gồm 4 khung hình).

**Architecture:**
- Tính năng 1: thêm hàm phụ `expandAngleDescription()` vào `buildStoryboardContext()` của `framePromptService.js`, mở rộng giá trị angle gốc thành mô tả chi tiết có hàm ý phối cảnh, đưa vào ngữ cảnh AI để AI tính đến góc máy khi tạo prompt khung hình.
- Tính năng 2: tận dụng trường `image_generations.frame_type` sẵn có để lưu cờ `'quad_grid'`; `imageService.processImageGeneration()` phát hiện cờ này và đi theo nhánh lưới 4 ô: trước tiên tạo tuần tự 4 prompt khung hình, sau đó ghép thành prompt định dạng lưới 4 ô, cuối cùng tạo một ảnh. Frontend thêm công tắc toàn cục để bật/tắt chế độ lưới 4 ô.

**Tech Stack:** Node.js (Express), better-sqlite3, Vue 3, Element Plus

---

## Task 1: expandAngleDescription — mở rộng và đưa góc máy vào ngữ cảnh

**Files:**
- Modify: `backend-node/src/services/framePromptService.js` (thêm hàm phụ trước `buildStoryboardContext` và gọi nó)

**Step 1: Thêm hàm `expandAngleDescription` trước `buildStoryboardContext`**

Chèn vào dòng 45 của file (trước `function buildStoryboardContext`):

```javascript
function expandAngleDescription(angle) {
  if (!angle) return null;
  const a = angle.toString().trim().toLowerCase();
  // Giá trị angle tiếng Trung / tiếng Việt (đến từ bước tạo phân cảnh)
  if (a === 'ngang tầm mắt' || a === 'eye-level' || a === 'eye level') {
    return 'Góc ngang tầm mắt (eye-level shot): góc nhìn ngang, phối cảnh bình thường, nền trải ra cùng độ cao với nhân vật';
  }
  if (a === 'góc thấp' || a === 'low-angle' || a === 'low angle') {
    return 'Góc thấp ngước lên (low-angle shot): quay từ dưới lên, nền thể hiện phối cảnh ngước nhìn bầu trời/trần nhà/đỉnh công trình, đường chân trời thấp';
  }
  if (a === 'góc cao' || a === 'high-angle' || a === 'high angle') {
    return 'Góc cao nhìn xuống (high-angle shot): quay từ trên xuống, nền thể hiện phối cảnh mặt đất/bối cảnh nhìn từ trên cao, đường chân trời cao';
  }
  if (a === 'góc nghiêng' || a === 'side') {
    return 'Góc nghiêng (side angle shot): quay từ bên hông, nền có bố cục trải dài theo chiều ngang';
  }
  if (a === 'phía sau' || a === 'back') {
    return 'Góc từ phía sau (rear/back shot): quay từ sau lưng nhân vật, nhân vật quay lưng về ống kính, bối cảnh nền mở ra phía trước nhân vật';
  }
  // Không khớp giá trị định sẵn thì giữ nguyên
  return `Góc máy: ${angle}`;
}
```

**Step 2: Gọi `expandAngleDescription` trong `buildStoryboardContext`**

Tìm phần xử lý angle hiện tại (khoảng dòng 73-75):
```javascript
  if (sb.angle) {
    parts.push(promptI18n.formatUserPrompt(cfg, 'angle_label', sb.angle));
  }
```

Thay bằng:
```javascript
  if (sb.angle) {
    const angleDesc = expandAngleDescription(sb.angle);
    if (angleDesc) {
      parts.push(promptI18n.formatUserPrompt(cfg, 'angle_label', angleDesc));
    } else {
      parts.push(promptI18n.formatUserPrompt(cfg, 'angle_label', sb.angle));
    }
  }
```

**Step 3: Kiểm tra thủ công (không có framework test tự động, kiểm tra bằng mắt)**

Khởi động backend, tạo prompt khung hình cho một phân cảnh có angle='góc thấp', kiểm tra trong log xem userPrompt gửi cho AI có chứa mô tả mở rộng như "quay ngước từ góc thấp" hay không.

**Step 4: Commit**

```bash
git add backend-node/src/services/framePromptService.js
git commit -m "feat: expand camera angle to perspective description in frame prompt context"
```

---

## Task 2: Nhánh lưới 4 ô trong processImageGeneration

**Files:**
- Modify: `backend-node/src/services/imageService.js` (thêm nhánh quad_grid vào `processImageGeneration`)
- Modify: `backend-node/src/services/imageService.js` (thêm hàm phụ `buildQuadGridPrompt`)

**Step 1: Import framePromptService trong `imageService.js`**

Thêm vào đầu file (khoảng dòng 56-59, sau các require hiện có):
```javascript
const framePromptService = require('./framePromptService');
const loadConfig = require('../config').loadConfig;
```

Lưu ý: `loadConfig` đã có một require cục bộ bên trong `processImageGeneration`, hãy chuyển thành import ở đầu file (xoá require trùng lặp trong hàm).

**Step 2: Thêm hàm phụ `buildQuadGridPrompt`**

Thêm trước hàm `processImageGeneration`:

```javascript
/**
 * Chế độ lưới 4 ô: tạo 4 prompt khung hình cho phân cảnh, ghép thành prompt tạo một ảnh duy nhất dạng 2×2 grid
 */
async function buildQuadGridPrompt(db, log, storyboardId, model) {
  let cfg = loadConfig();
  // Dùng lại các hàm phụ trong framePromptService
  const sb = framePromptService.loadStoryboard(db, storyboardId);
  if (!sb) throw new Error('Phân cảnh không tồn tại');

  // Đọc drama style
  try {
    const epRow = db.prepare(
      'SELECT drama_id FROM episodes WHERE id = (SELECT episode_id FROM storyboards WHERE id = ? AND deleted_at IS NULL) AND deleted_at IS NULL'
    ).get(Number(storyboardId));
    if (epRow && epRow.drama_id) {
      const dramaRow = db.prepare('SELECT style, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL').get(epRow.drama_id);
      if (dramaRow) {
        const styleOverrides = {};
        if (dramaRow.style && String(dramaRow.style).trim()) {
          styleOverrides.default_style = String(dramaRow.style).trim();
        }
        if (dramaRow.metadata) {
          try {
            const meta = typeof dramaRow.metadata === 'string' ? JSON.parse(dramaRow.metadata) : dramaRow.metadata;
            if (meta && meta.aspect_ratio) {
              styleOverrides.default_image_ratio = meta.aspect_ratio;
            }
          } catch (_) {}
        }
        if (Object.keys(styleOverrides).length > 0) {
          cfg = { ...cfg, style: { ...(cfg?.style || {}), ...styleOverrides } };
        }
      }
    }
  } catch (_) {}

  const scene = framePromptService.loadScene(db, sb.scene_id);
  const characterNames = framePromptService.loadStoryboardCharacterNames(db, storyboardId);

  log.info('[Lưới 4 ô] Bắt đầu tạo 4 prompt khung hình', { storyboard_id: storyboardId });

  const [first, key1, key2, last] = await Promise.all([
    framePromptService.generateSingleFrameForQuadGrid(db, log, cfg, sb, scene, characterNames, model, 'first'),
    framePromptService.generateSingleFrameForQuadGrid(db, log, cfg, sb, scene, characterNames, model, 'key'),
    framePromptService.generateSingleFrameForQuadGrid(db, log, cfg, sb, scene, characterNames, model, 'key'),
    framePromptService.generateSingleFrameForQuadGrid(db, log, cfg, sb, scene, characterNames, model, 'last'),
  ]);

  log.info('[Lưới 4 ô] Đã tạo xong 4 prompt khung hình', { storyboard_id: storyboardId });

  const style = cfg?.style?.default_style || '';
  const styleHint = style ? `, art style: ${style}` : '';

  const quadPrompt =
    `Generate a 2x2 storyboard grid image (four panels showing action sequence progression${styleHint}). ` +
    `Each panel is clearly separated by a thin border. ` +
    `Panel 1 (top-left, initial state): ${first.prompt}. ` +
    `Panel 2 (top-right, action begins): ${key1.prompt}. ` +
    `Panel 3 (bottom-left, action climax): ${key2.prompt}. ` +
    `Panel 4 (bottom-right, final state): ${last.prompt}. ` +
    `Consistent character appearance and scene across all panels. Cinematic quality.`;

  return quadPrompt;
}
```

**Step 3: Export `generateSingleFrame` trong `framePromptService.js`**

`generateSingleFrame` hiện là hàm private trong `framePromptService.js`, cần export ra (hoặc thêm một export bọc ngoài).

Thêm vào `module.exports` ở cuối `framePromptService.js`:

```javascript
module.exports = {
  generateFramePrompt,
  loadStoryboard,
  loadStoryboardCharacterNames,
  loadScene,
  getFramePrompts: (db, storyboardId) => storyboardService.getFramePrompts(db, storyboardId),
  // Cho chế độ lưới 4 ô của imageService gọi
  generateSingleFrameForQuadGrid: generateSingleFrame,
};
```

**Step 4: Chèn nhánh lưới 4 ô vào `processImageGeneration`**

Trong hàm `processImageGeneration`, tìm vị trí sau Step 3 (tính kích thước) và trước Step 4 (gọi API tạo ảnh):

```javascript
    // ── Step 4: Gọi API tạo ảnh ─────────────────────────────────────────
    log.info('[Tạo ảnh] Step4 gọi API tạo ảnh →', { id: imageGenId, elapsed: elapsed() });
    const tApi = Date.now();
    const result = await imageClient.callImageApi(db, log, {
      prompt: row.prompt,
```

Chèn logic ghi đè prompt lưới 4 ô trước khi Step 4 bắt đầu (lưu ý: khai báo biến ghi đè bằng `let`, nằm trong khối `try`, sau khi Step 3 kết thúc):

```javascript
    // ── Step 3.5: Chế độ lưới 4 ô — thay prompt bằng nội dung 4 khung do AI tạo ────────
    let finalPrompt = row.prompt;
    if (row.frame_type === 'quad_grid' && row.storyboard_id) {
      log.info('[Tạo ảnh] Step3.5 chế độ lưới 4 ô, tạo prompt tổ hợp', { id: imageGenId });
      try {
        finalPrompt = await buildQuadGridPrompt(db, log, row.storyboard_id, row.model);
        log.info('[Tạo ảnh] Step3.5 đã tạo xong prompt lưới 4 ô', {
          id: imageGenId,
          prompt_preview: finalPrompt.slice(0, 120),
        });
      } catch (qErr) {
        log.warn('[Tạo ảnh] Step3.5 tạo prompt lưới 4 ô thất bại, quay về prompt gốc', { error: qErr.message });
        // Quay về prompt gốc, không ngắt luồng xử lý
      }
    }
```

Sau đó trong lời gọi `callImageApi` ở Step 4, đổi `prompt: row.prompt` thành `prompt: finalPrompt`:

```javascript
    const result = await imageClient.callImageApi(db, log, {
      prompt: finalPrompt,
```

**Step 5: Commit**

```bash
git add backend-node/src/services/imageService.js
git add backend-node/src/services/framePromptService.js
git commit -m "feat: add quad-grid storyboard image generation via combined frame prompts"
```

---

## Task 3: Công tắc lưới 4 ô toàn cục trên giao diện frontend

**Files:**
- Modify: `frontweb/src/views/FilmCreate.vue`

**Step 1: Thêm biến reactive `quadGridMode`**

Trong vùng `<script setup>` của `FilmCreate.vue`, tìm chỗ khai báo ref `storyboardCount` và `videoDuration` hiện có (khoảng dòng 1432), thêm:

```javascript
const quadGridMode = ref(false)
```

**Step 2: Thêm công tắc vào khu cấu hình tạo phân cảnh**

Tìm khu `sb-config-row` (khoảng dòng 511-523), sau mục cấu hình `<label>` cuối cùng và trước thẻ đóng `</div>`, thêm:

```html
          <span class="sb-config-divider">|</span>
          <label class="sb-config-item">
            <span class="sb-config-label">Ảnh chuỗi lưới 4 ô</span>
            <el-switch v-model="quadGridMode" />
            <span class="sb-config-hint">Bật để tạo ảnh tham chiếu dạng chuỗi gồm 4 khung hình</span>
          </label>
```

**Step 3: Sửa tham số truyền trong `onGenerateSbImage`**

Tìm hàm `onGenerateSbImage` (khoảng dòng 1744), đổi:

```javascript
    const res = await imagesAPI.create({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      prompt: sb.image_prompt || sb.description || '',
      model: undefined,
      style: getSelectedStyle()
    })
```

thành:

```javascript
    const res = await imagesAPI.create({
      storyboard_id: sb.id,
      drama_id: dramaId.value,
      prompt: sb.image_prompt || sb.description || '',
      model: undefined,
      style: getSelectedStyle(),
      frame_type: quadGridMode.value ? 'quad_grid' : undefined
    })
```

**Step 4: Sửa logic tạo ảnh phân cảnh hàng loạt (`startBatchImageGeneration`)**

Tìm hàm `startBatchImageGeneration` (khoảng dòng 1527), xác nhận chỗ nó gọi `onGenerateSbImage` hoặc `imagesAPI.create` bên trong đã được gói qua `onGenerateSbImage` chưa.

Tìm vòng lặp thực tế của việc tạo ảnh hàng loạt, tìm đoạn tương tự:
```javascript
await imagesAPI.create({ storyboard_id: sb.id, ... })
```
hoặc gọi gián tiếp `onGenerateSbImage`.

Nếu tạo hàng loạt dùng lại trực tiếp `onGenerateSbImage` thì không cần sửa (`quadGridMode` toàn cục sẽ được truyền tự động).

Nếu tạo hàng loạt có lời gọi `imagesAPI.create` riêng, cũng thêm `frame_type: quadGridMode.value ? 'quad_grid' : undefined`.

**Step 5: Kiểm tra hiển thị giao diện**

Khởi động frontend, thấy công tắc "Ảnh chuỗi lưới 4 ô" ở khu tạo phân cảnh, bật/tắt thì trạng thái công tắc bình thường.

**Step 6: Commit**

```bash
git add frontweb/src/views/FilmCreate.vue
git commit -m "feat: add quad-grid mode global toggle in storyboard section UI"
```

---

## Task 4: Kiểm tra end-to-end

**Các bước kiểm tra:**

1. **Kiểm tra tính năng 1 (góc máy):**
   - Tạo một phân cảnh có angle='góc thấp', kích hoạt tạo prompt khung hình
   - Xem log backend, xác nhận userPrompt gửi cho AI chứa mô tả mở rộng như "quay ngước từ góc thấp"
   - image_prompt tạo ra phải chứa mô tả liên quan đến góc ngước nhìn

2. **Kiểm tra tính năng 2 (lưới 4 ô):**
   - Bật công tắc "Ảnh chuỗi lưới 4 ô" trên frontend
   - Bấm nút "Tạo phân cảnh" của một phân cảnh
   - Xem log backend, xác nhận có dòng log `[Lưới 4 ô]`
   - Ảnh tạo ra cuối cùng là ảnh 4 ô 2×2

3. **Kiểm tra hồi quy (đảm bảo luồng cũ không bị ảnh hưởng):**
   - Tắt công tắc lưới 4 ô, tạo ảnh phân cảnh bình thường, đảm bảo hành vi giống trước khi sửa
   - Phân cảnh có angle='ngang tầm mắt' thì prompt tạo ra chứa mô tả góc ngang tầm mắt

**Step: Final Commit (nếu còn sửa đổi bỏ sót)**

```bash
git add -A
git commit -m "feat: storyboard angle perspective + quad-grid sequence image generation"
```
