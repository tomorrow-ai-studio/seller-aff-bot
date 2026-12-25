# Custom Drama Style Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Cho người dùng tự định nghĩa phong cách hình ảnh của dự án phim ngắn bằng một đoạn mô tả tiếng Việt, đồng thời thống nhất lối vào ở trang sáng tác/trang chi tiết và danh sách preset giữa frontend và backend.

**Architecture:** Phong cách tuỳ chỉnh ghi vào các trường sẵn có bằng `dramas.style = 'custom'` + `metadata.style_prompt_zh/en` (hai trường cùng một nội dung); StylePicker thêm thẻ tuỳ chỉnh và ô nhập; trang chi tiết dùng cùng component; backend bổ sung 7 preset còn thiếu. Chuỗi tạo tiếp tục đi qua `mergeCfgStyleWithDrama`, không cần đổi schema.

**Tech Stack:** Vue 3 + Element Plus (frontweb), Express + JS thuần (backend-node), `node:test` tích hợp sẵn của Node.js

**Spec:** `docs/superpowers/specs/2026-08-06-custom-drama-style-design.md`

---

### Task 1: Mở rộng `stylePromptMetadataForSave` + unit test

**Files:**
- Modify: `frontweb/src/constants/styleOptions.js`
- Create: `frontweb/test/styleOptions.test.js`

**Step 1: Write the failing test**

Create `frontweb/test/styleOptions.test.js`:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CUSTOM_STYLE_VALUE,
  stylePromptMetadataForSave,
  findStyleOption,
  getStyleLabel,
} from '../src/constants/styleOptions.js'

test('preset returns zh/en prompts', () => {
  const m = stylePromptMetadataForSave('realistic')
  assert.ok(m.style_prompt_zh.includes('Tả thực'))
  assert.ok(m.style_prompt_en.includes('photorealistic'))
})

test('empty style clears prompts', () => {
  assert.deepEqual(stylePromptMetadataForSave(''), {
    style_prompt_zh: '',
    style_prompt_en: '',
  })
})

test('custom with prompt writes same zh/en', () => {
  const desc = 'Cyberpunk thuỷ mặc, ánh neon hắt lên giấy tuyên'
  assert.deepEqual(stylePromptMetadataForSave(CUSTOM_STYLE_VALUE, desc), {
    style_prompt_zh: desc,
    style_prompt_en: desc,
  })
})

test('custom without prompt does not write literal custom', () => {
  assert.deepEqual(stylePromptMetadataForSave(CUSTOM_STYLE_VALUE), {
    style_prompt_zh: '',
    style_prompt_en: '',
  })
  assert.deepEqual(stylePromptMetadataForSave(CUSTOM_STYLE_VALUE, '  '), {
    style_prompt_zh: '',
    style_prompt_en: '',
  })
})

test('unknown legacy string still mirrors zh/en', () => {
  assert.deepEqual(stylePromptMetadataForSave('Tiên hiệp cổ phong'), {
    style_prompt_zh: 'Tiên hiệp cổ phong',
    style_prompt_en: 'Tiên hiệp cổ phong',
  })
})

test('getStyleLabel covers custom and presets', () => {
  assert.equal(getStyleLabel('realistic'), 'Tả thực')
  assert.equal(getStyleLabel(CUSTOM_STYLE_VALUE), 'Tuỳ chỉnh')
  assert.equal(getStyleLabel('2d gufeng'), 'Cổ phong 2D')
  assert.equal(getStyleLabel('unknown-x'), 'unknown-x')
})

test('findStyleOption does not treat custom as preset', () => {
  assert.equal(findStyleOption(CUSTOM_STYLE_VALUE), null)
})
```

**Step 2: Run test to verify it fails**

Run:

```bash
cd frontweb
node --test test/styleOptions.test.js
```

Expected: FAIL (`CUSTOM_STYLE_VALUE` / `getStyleLabel` chưa được export, hoặc hành vi nhánh custom không đúng)

**Step 3: Minimal implementation in `styleOptions.js`**

Thêm ở đầu file (trước `generationStyleOptions`):

```js
/** Phong cách tuỳ chỉnh: dramas.style là mã ngắn cố định, mô tả đầy đủ ghi ở metadata.style_prompt_* */
export const CUSTOM_STYLE_VALUE = 'custom'
```

Thay `stylePromptMetadataForSave`:

```js
export function stylePromptMetadataForSave(styleValue, customPrompt) {
  const v = (styleValue || '').toString().trim()
  if (!v) return { style_prompt_zh: '', style_prompt_en: '' }
  if (v === CUSTOM_STYLE_VALUE) {
    const text = (customPrompt != null ? String(customPrompt) : '').trim()
    return { style_prompt_zh: text, style_prompt_en: text }
  }
  const opt = findStyleOption(v)
  if (!opt) return { style_prompt_zh: v, style_prompt_en: v }
  return {
    style_prompt_zh: opt.prompt || opt.promptEn || '',
    style_prompt_en: opt.promptEn || opt.prompt || '',
  }
}
```

Thêm mới:

```js
/** Tên hiển thị cho danh sách/nút kích hoạt */
export function getStyleLabel(val) {
  const v = (val || '').toString().trim()
  if (!v) return ''
  if (v === CUSTOM_STYLE_VALUE) return 'Tuỳ chỉnh'
  const opt = findStyleOption(v)
  return opt?.label || v
}
```

Sửa đồng bộ `backfillDramaStylePromptMetadataIfNeeded`: sau khi lấy `styleVal`, nếu `styleVal === CUSTOM_STYLE_VALUE` thì `return drama` ngay (tránh ghi đè bằng custom rỗng; khi có en thì phía trên đã return).

**Step 4: Run tests — expect PASS**

```bash
cd frontweb
node --test test/styleOptions.test.js
```

**Step 5: Commit**

```bash
git add frontweb/src/constants/styleOptions.js frontweb/test/styleOptions.test.js
git commit -m "feat: support custom style prompt metadata helpers"
```

---

### Task 2: Giao diện tuỳ chỉnh cho StylePicker

**Files:**
- Modify: `frontweb/src/components/StylePickerButton.vue`

**Step 1: Mở rộng props / emits**

```js
import { CUSTOM_STYLE_VALUE, getStyleLabel } from '@/constants/styleOptions'
import { ElMessage } from 'element-plus'

const props = defineProps({
  modelValue: { type: String, default: '' },
  customPrompt: { type: String, default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'Phong cách ảnh/video' },
})

const emit = defineEmits(['update:modelValue', 'update:customPrompt', 'change'])
```

**Step 2: Hiển thị trên nút kích hoạt**

- `selectedOption` vẫn tra preset.
- Thêm computed `displayLabel`: nếu `modelValue === CUSTOM_STYLE_VALUE` → `'Tuỳ chỉnh'`; ngược lại `selectedOption?.label`.
- `has-value`: `!!modelValue`.
- Khi tuỳ chỉnh, swatch dùng gradient cố định, ví dụ `linear-gradient(135deg,#5b8def,#2dd4bf)`.
- Gợi ý "Đã chọn" dùng `getStyleLabel(modelValue)` hoặc `displayLabel`.

**Step 3: Thẻ "Tuỳ chỉnh" + vùng nhập trong hộp thoại**

Thêm một nhóm ở cuối `spd-body` (sau các nhóm khác):

```html
<div class="spd-group-title">Khác</div>
<div class="spd-grid">
  <div
    class="spd-item"
    :class="{ 'is-active': modelValue === CUSTOM_STYLE_VALUE }"
    @click="openCustomEditor"
  >
    <div class="spd-thumb" :style="{ background: 'linear-gradient(135deg,#5b8def,#2dd4bf)' }">
      <span class="spd-thumb-text">Tự đặt</span>
    </div>
    <div class="spd-name">Tuỳ chỉnh</div>
    <div v-if="modelValue === CUSTOM_STYLE_VALUE" class="spd-check">✓</div>
  </div>
</div>

<div v-if="showCustomEditor" class="spd-custom-editor">
  <el-input
    v-model="customDraft"
    type="textarea"
    :rows="4"
    maxlength="500"
    show-word-limit
    placeholder="Mô tả phong cách hình ảnh, ví dụ: cyberpunk thuỷ mặc, đèn neon hắt lên giấy tuyên…"
  />
  <div class="spd-custom-actions">
    <el-button @click="showCustomEditor = false">Huỷ</el-button>
    <el-button type="primary" @click="confirmCustom">Xác nhận</el-button>
  </div>
</div>
```

Logic:

```js
const CUSTOM_STYLE_VALUE = 'custom' // hoặc import từ constants
const showCustomEditor = ref(false)
const customDraft = ref('')

function openCustomEditor() {
  customDraft.value = props.customPrompt || ''
  showCustomEditor.value = true
}

function confirmCustom() {
  const text = customDraft.value.trim()
  if (!text) {
    ElMessage.warning('Vui lòng nhập mô tả phong cách')
    return
  }
  emit('update:customPrompt', text)
  emit('update:modelValue', CUSTOM_STYLE_VALUE)
  emit('change', CUSTOM_STYLE_VALUE)
  showCustomEditor.value = false
  visible.value = false
}

function select(opt) {
  emit('update:modelValue', opt.value)
  emit('change', opt.value)
  // Chọn preset không bắt buộc xoá giá trị customPrompt trong bộ nhớ; khi lưu lấy modelValue làm chuẩn
  visible.value = false
}

function clearAndClose() {
  emit('update:modelValue', '')
  emit('update:customPrompt', '')
  emit('change', '')
  showCustomEditor.value = false
  visible.value = false
}
```

Khi lọc tìm kiếm, "Khác/Tuỳ chỉnh" luôn hiển thị (không phụ thuộc search), hoặc hiển thị khi kw khớp "Tuỳ chỉnh" hoặc "custom".

**Step 4: Style**

Thêm margin-top và khoảng cách giữa textarea với nút cho `.spd-custom-editor`, thống nhất với kiểu dialog hiện có.

**Step 5: Commit**

```bash
git add frontweb/src/components/StylePickerButton.vue
git commit -m "feat: add custom style entry to StylePicker"
```

---

### Task 3: Nối vào FilmCreate

**Files:**
- Modify: `frontweb/src/views/FilmCreate.vue`

**Step 1: State và import**

```js
import {
  generationStyleOptions,
  stylePromptMetadataForSave,
  backfillDramaStylePromptMetadataIfNeeded,
  CUSTOM_STYLE_VALUE,
} from '@/constants/styleOptions'

const customStylePrompt = ref('')
```

**Step 2: Template**

```html
<StylePickerButton
  v-model="generationStyle"
  v-model:custom-prompt="customStylePrompt"
  :options="generationStyleOptions"
  @change="() => saveProjectSettings(true)"
/>
```

**Step 3: metadata / tải / xoá**

```js
function projectStylePromptMetadata() {
  return stylePromptMetadataForSave(generationStyle.value, customStylePrompt.value)
}
```

Trong `loadDrama`, sau `generationStyle.value = d.style || ''`:

```js
if ((d.style || '') === CUSTOM_STYLE_VALUE) {
  customStylePrompt.value = (d.metadata?.style_prompt_zh || d.metadata?.style_prompt_en || '').toString()
} else {
  customStylePrompt.value = ''
}
```

Ở chỗ reset trạng thái dự án (khoảng `generationStyle.value = ''`), đồng thời đặt `customStylePrompt.value = ''`.

**Step 4: `runGenerateStoryFromPremise` truyền custom**

Tại chỗ gọi, thêm `customStylePrompt: customStylePrompt.value` (Task 4 sẽ đổi chữ ký composable).

**Step 5: Commit**

```bash
git add frontweb/src/views/FilmCreate.vue
git commit -m "feat: wire custom style on FilmCreate"
```

---

### Task 4: useStoryGeneration nhận customPrompt

**Files:**
- Modify: `frontweb/src/composables/useStoryGeneration.js`

**Step 1: Tham số và lời gọi**

Thêm `customStylePrompt` vào tham số destructure (mặc định `''`).

Đổi cả hai chỗ `stylePromptMetadataForSave(generationStyle)` thành:

```js
stylePromptMetadataForSave(generationStyle, customStylePrompt)
```

**Step 2: Commit**

```bash
git add frontweb/src/composables/useStoryGeneration.js
git commit -m "fix: pass custom style prompt into story generation metadata"
```

---

### Task 5: DramaDetail chuyển sang StylePicker

**Files:**
- Modify: `frontweb/src/views/DramaDetail.vue`

**Step 1: Thay mục trong form**

Xoá phần `el-select` / `el-option-group` hardcode ở khoảng dòng 42–84, đổi thành:

```html
<el-form-item label="Phong cách ảnh/video">
  <StylePickerButton
    v-model="infoForm.style"
    v-model:custom-prompt="infoForm.customStylePrompt"
    :options="generationStyleOptions"
    placeholder="Chọn phong cách thống nhất cho cả phim"
    @change="saveInfo"
  />
</el-form-item>
```

**Step 2: script**

```js
import StylePickerButton from '@/components/StylePickerButton.vue'
import {
  generationStyleOptions,
  stylePromptMetadataForSave,
  backfillDramaStylePromptMetadataIfNeeded,
  CUSTOM_STYLE_VALUE,
} from '@/constants/styleOptions'
```

Thêm `customStylePrompt: ''` vào `infoForm`.

Khi tải drama:

```js
infoForm.style = d.style || ''
if (infoForm.style === CUSTOM_STYLE_VALUE) {
  infoForm.customStylePrompt = (d.metadata?.style_prompt_zh || d.metadata?.style_prompt_en || '').toString()
} else {
  infoForm.customStylePrompt = ''
}
```

Trong `saveInfo`:

```js
...stylePromptMetadataForSave(infoForm.style, infoForm.customStylePrompt),
```

Nếu chọn custom mà mô tả rỗng, có thể `ElMessage.warning` và return ở đầu `saveInfo` (bảo hiểm hai lớp cùng logic xác nhận của Picker).

**Step 3: Commit**

```bash
git add frontweb/src/views/DramaDetail.vue
git commit -m "feat: use StylePicker with custom style on DramaDetail"
```

---

### Task 6: Thống nhất `formatStyle` của FilmList

**Files:**
- Modify: `frontweb/src/views/FilmList.vue`

**Step 1: Thay formatStyle**

```js
import { getStyleLabel } from '@/constants/styleOptions'

function formatStyle(style) {
  return getStyleLabel(style)
}
```

Xoá map lớn cục bộ (gồm cả mục lỗi thời). Giữ tương thích với bí danh cũ `anime` / `sci_fi`: có thể thêm một alias map nhỏ trong `getStyleLabel`, hoặc trong `formatStyle`:

```js
const aliases = { anime: 'anime style', sci_fi: 'sci-fi' }
const key = aliases[style] || style
return getStyleLabel(key)
```

**Step 2: Commit**

```bash
git add frontweb/src/views/FilmList.vue frontweb/src/constants/styleOptions.js
git commit -m "fix: show custom and synced style labels in FilmList"
```

---

### Task 7: Backend đồng bộ 7 preset

**Files:**
- Modify: `backend-node/src/constants/generationStylePresets.js`
- Create: `backend-node/test/generationStylePresets.test.js`

**Step 1: Test thất bại**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveStylePreset } from '../src/constants/generationStylePresets.js'

const EXTRA = [
  '2d gufeng',
  'xianxia 3d',
  'gufeng 3d',
  'neo chinese guochao',
  'neo gufeng',
  'urban romance comic',
  'korean romance webtoon',
]

for (const value of EXTRA) {
  test(`resolves ${value}`, () => {
    const p = resolveStylePreset(value)
    assert.ok(p, `missing preset ${value}`)
    assert.ok(p.zh.length > 10)
    assert.ok(p.en.length > 10)
  })
}

test('custom is not a preset', () => {
  assert.equal(resolveStylePreset('custom'), null)
})
```

**Step 2: Run — expect FAIL**

```bash
cd backend-node
node --test test/generationStylePresets.test.js
```

**Step 3: Chèn vào mảng `PRESETS`, sau `wuxia`** (nội dung giống hệt `styleOptions.js`):

```js
['2d gufeng', 'Minh hoạ cổ phong 2D, nét thanh và tô cel phẳng, phối màu nhã ít bão hoà, Hán phục và trâm cài tỉ mỉ, đình đài lầu các hoặc sơn thuỷ chừa trắng, khí chất bìa truyện mạng và thiết kế nhân vật phim hoạt hình, tranh số sạch không nhiễu', 'Chinese 2D guofeng illustration, delicate linework and cel shading, soft muted elegant palette, detailed hanfu and hair ornaments, pavilion or misty landscape, web novel cover and donghua character art style, clean digital painting'],
['xianxia 3d', 'Render 3D tiên hiệp huyền ảo, không khí tiên cảnh, linh lực lưu quang và hạt phép thuật, tiên bào tay rộng và ngọc quan trâm tóc, biển mây núi lạ và cung khuyết, thẩm mỹ CG phim tiên hiệp và game, ánh sáng khối dịu và độ sâu trường ảnh', 'Chinese xianxia fantasy 3D render, ethereal immortal realm, spiritual glow and spell particles, flowing immortal robes and jade hair crown, sea of clouds and celestial palace, Chinese fantasy drama and game CG aesthetic, soft volumetric light and depth of field'],
['gufeng 3d', 'Nhân vật và cảnh 3D cổ phong tả thực, chất da tán xạ dưới bề mặt và vải lụa, chi tiết búi tóc cao và trâm bộ dao, cung điện vườn cảnh hoặc phố chợ, phục trang đạo cụ cấp phim cổ trang, chỉnh màu điện ảnh tông ấm, tinh xảo nhưng không quá hoạt hình', 'Chinese historical 3D realistic character and scene, subsurface skin and silk fabric detail, elaborate hairpins and hanfu, palace garden or ancient street, costume drama level production design, warm cinematic color grading, refined semi-realistic 3D'],
['neo chinese guochao', 'Thị giác phong cách Trung Hoa cách tân, hoa văn truyền thống và nét thư pháp hoà vào thiết kế phẳng hiện đại, màu tương phản bão hoà cao và điểm neon, mây lành rồng thuỷ mặc được hình học hoá, cảm giác poster minh hoạ, giới trẻ hợp thời và biểu tượng phương Đông', 'neo-Chinese guochao graphic style, traditional patterns and brush strokes in modern flat design, bold saturated colors with neon accents, stylized clouds dragons ink geometry, poster illustration vibe, youthful street fashion meets oriental motifs'],
['neo gufeng', 'Minh hoạ tân cổ phong, trên ý cảnh cổ điển thiên trong trẻo tươi sáng, viền mềm và chuyển màu tinh tế, thường thấy ở đề tài ngôn tình và tiên hiệp, nhân vật đẹp biểu cảm tinh tế, nền thuỷ mặc mờ ảo nhưng không nặng nề, hợp bìa dọc', 'neo guofeng illustration, classical mood with fresh bright tones, soft edges and smooth gradients, romance and xianxia novel aesthetic, delicate faces and expressive eyes, misty ink wash background, vertical cover art composition'],
['urban romance comic', 'Phong cách truyện tranh tình cảm đô thị hiện đại, tô màu trong sáng, phố xá văn phòng quán cà phê, nhân vật đẹp mắt to mũi môi giản lược, chia khung kiểu truyện cuộn, điểm sao hoặc đốm sáng lãng mạn, khí chất ngọt sủng thường thấy', 'urban contemporary romance manhua style, bright clean coloring, office cafe city street backgrounds, pretty stylized faces big eyes, webcomic panel feel, sparkle and soft bokeh romantic lighting, sweet modern Chinese romance comic aesthetic'],
['korean romance webtoon', 'Phong cách truyện cuộn Hàn thuần ái, nét tối giản sạch, pastel dịu và chuyển màu, nhân vật thanh tú trẻ trung, khung dọc chừa trắng, không khí rung động đầu đời, bóng mềm và điểm sáng, giống webtoon tình cảm Hàn', 'Korean romance webtoon style, clean minimal linework, soft pastel gradients, delicate youthful characters, vertical scroll composition, innocent first love mood, soft cel shading and highlights, Korean BL or romance manhwa aesthetic'],
```

Xác nhận `module.exports` vẫn export `resolveStylePreset` (và các tên export hiện có).

**Step 4: Run — expect PASS**

```bash
cd backend-node
node --test test/generationStylePresets.test.js
```

**Step 5: Commit**

```bash
git add backend-node/src/constants/generationStylePresets.js backend-node/test/generationStylePresets.test.js
git commit -m "fix: sync guoman style presets with frontend"
```

---

### Task 8: Test hồi quy và nghiệm thu thủ công

**Step 1: Chạy test liên quan**

```bash
cd frontweb
node --test test/styleOptions.test.js

cd ../backend-node
node --test test/generationStylePresets.test.js
```

Expected: tất cả PASS

**Step 2: Danh sách kiểm tra thủ công (đối chiếu tiêu chí nghiệm thu trong spec)**

1. Mở hộp thoại phong cách ở trang sáng tác → bấm "Tuỳ chỉnh" → điền mô tả → xác nhận → nút kích hoạt hiển thị "Tuỳ chỉnh"
2. Tải lại trang vẫn là tuỳ chỉnh, mở lại thì sửa được mô tả
3. Trang chi tiết cũng chọn được tuỳ chỉnh và lưu được
4. Badge trong danh sách dự án hiển thị "Tuỳ chỉnh"
5. (Khi có AI key) tạo nhân vật/phân cảnh, prompt chứa mô tả của người dùng chứ không phải chữ `custom`
6. Chọn preset mới như "Cổ phong 2D", đường cũ chỉ ghi style, không có metadata thì backend vẫn resolve được

**Step 3: Nếu có sửa lỗi, commit riêng**

---

## Ghi chú thực hiện

- Làm theo thứ tự Task; xong mỗi Task mới commit.
- Không đổi phong cách truyện / genre / ô phong cách riêng của FreeCreate.
- Không ghi `custom` vào PRESETS của backend.
- Trên Windows PowerShell chạy lần lượt `cd` + `node --test`, không dùng `&&`.
