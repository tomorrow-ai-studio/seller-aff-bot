# Canvas tự do và tác tử canvas - Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Thêm ở trang chủ một canvas tự do không thuộc bộ phim nào; tác tử chỉ dùng lệnh để sửa tài liệu canvas, chạy thông kịch bản, phân cảnh, xuất ảnh, xuất video, lồng tiếng và ghép phim, rồi để người dùng chuyển chuỗi này thành một bộ phim.

**Architecture:** Hàm thuần phụ trách nút, đường nối, lệnh, ghép prompt và xem trước khi chuyển thành dự án; bảng SQLite `free_canvases` dùng `revision` để ghi theo kiểu so sánh. Việc chạy và chuyển thành dự án gọi các hàm tạo ảnh, video, lồng tiếng, ffmpeg và tạo phim sẵn có, trong lúc tạo không ghi vào các bảng phim. Tác tử canvas là `canvas-assistant` riêng, không thêm lệnh vào danh sách công cụ của trợ lý phim. Route cũ `/film/:id/canvas` không đổi.

**Tech Stack:** Express, better-sqlite3, trợ lý Mastra hiện có, Vue 3, `@vue-flow/core` 1.48, `node --test` tích hợp sẵn của Node.

**Đặc tả:** `docs/superpowers/specs/2026-11-21-free-canvas-agent-design.md`

---

## Bản đồ file

| Đường dẫn | Trách nhiệm |
|------|------|
| `backend-node/migrations/24_free_canvases.sql` | Tạo bảng |
| `backend-node/src/services/freeCanvas/document.js` | Nút, đường nối, kiểm tra, tóm tắt |
| `backend-node/src/services/freeCanvas/commands.js` | `apply_ops` và các lệnh ghi khác, thất bại thì không sửa tài liệu |
| `backend-node/src/services/freeCanvas/layout.js` | Thiếu toạ độ và `layout_nodes` |
| `backend-node/src/services/freeCanvas/store.js` | Liệt kê, đọc, lưu kèm revision |
| `backend-node/src/services/freeCanvas/prompts.js` | Ghép prompt trước khi chạy |
| `backend-node/src/services/freeCanvas/run.js` | Chạy văn bản, xác nhận tác vụ trả phí, ghép phim |
| `backend-node/src/services/freeCanvas/materialize.js` | Xem trước khi chuyển thành dự án và ghi bằng transaction |
| `backend-node/src/routes/freeCanvas.js` | REST |
| `backend-node/src/mastra/canvasAgent.mjs` | Trợ lý chỉ có công cụ canvas |
| `backend-node/src/routes/freeCanvasAgent.js` | SSE hội thoại canvas |
| `frontweb/src/utils/freeCanvasReceipt.js` | Gộp biên nhận, thẻ xác nhận |
| `frontweb/src/utils/freeCanvasSummary.js` | Số lượng trong hộp xác nhận chuyển thành dự án |
| `frontweb/src/api/freeCanvas.js` | Request |
| `frontweb/src/views/StudioList.vue` | `/studio` |
| `frontweb/src/views/StudioCanvas.vue` | `/studio/:id` |

Cài đặt giả cho test được tiêm qua tham số, không gọi model thật.

---

### Task 1: Tạo bảng và đọc ghi dòng canvas

**Files:**
- Create: `backend-node/migrations/24_free_canvases.sql`
- Create: `backend-node/src/services/freeCanvas/store.js`
- Test: `backend-node/test/freeCanvas-store.test.js`

**Step 1: Write the failing test**

```js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

function openDb() {
  const db = new Database(':memory:');
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/24_free_canvases.sql'), 'utf8');
  db.exec(sql);
  return db;
}

describe('free canvas store', () => {
  it('creates a blank canvas and rejects a stale revision', () => {
    const { createCanvas, getCanvas, saveDocument } = require('../src/services/freeCanvas/store');
    const db = openDb();
    const created = createCanvas(db, 'Canvas chưa đặt tên');
    assert.equal(created.revision, 1);
    assert.equal(created.aspect_ratio, '9:16');
    assert.deepEqual(created.document.nodes, []);

    const saved = saveDocument(db, created.id, 1, { nodes: [{ id: 'script_1' }], edges: [] });
    assert.equal(saved.ok, true);
    assert.equal(saved.canvas.revision, 2);

    const stale = saveDocument(db, created.id, 1, { nodes: [], edges: [] });
    assert.equal(stale.ok, false);
    assert.equal(stale.revision, 2);
    assert.equal(getCanvas(db, created.id).document.nodes[0].id, 'script_1');
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-store.test.js`

Expected: FAIL, không tìm thấy module `store` hoặc file migration.

**Step 3: Write minimal implementation**

`backend-node/migrations/24_free_canvases.sql`

```sql
CREATE TABLE IF NOT EXISTS free_canvases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT 'Canvas chưa đặt tên',
  revision INTEGER NOT NULL DEFAULT 1,
  aspect_ratio TEXT NOT NULL DEFAULT '9:16',
  materialized_drama_id INTEGER,
  document TEXT NOT NULL DEFAULT '{"viewport":{"x":0,"y":0,"zoom":1},"nodes":[],"edges":[]}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

`backend-node/src/services/freeCanvas/store.js`

```js
function emptyDocument() {
  return { viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [] };
}

function rowToCanvas(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    revision: row.revision,
    aspect_ratio: row.aspect_ratio,
    materialized_drama_id: row.materialized_drama_id || null,
    document: JSON.parse(row.document),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function createCanvas(db, title) {
  const now = new Date().toISOString();
  const info = db.prepare(
    `INSERT INTO free_canvases (title, revision, aspect_ratio, document, created_at, updated_at)
     VALUES (?, 1, '9:16', ?, ?, ?)`
  ).run(title || 'Canvas chưa đặt tên', JSON.stringify(emptyDocument()), now, now);
  return getCanvas(db, info.lastInsertRowid);
}

function listCanvases(db) {
  return db.prepare(
    'SELECT * FROM free_canvases ORDER BY updated_at DESC'
  ).all().map(rowToCanvas);
}

function getCanvas(db, id) {
  return rowToCanvas(db.prepare('SELECT * FROM free_canvases WHERE id = ?').get(Number(id)));
}

function saveDocument(db, id, revision, document) {
  const now = new Date().toISOString();
  const result = db.prepare(
    `UPDATE free_canvases SET document = ?, revision = revision + 1, updated_at = ?
     WHERE id = ? AND revision = ?`
  ).run(JSON.stringify(document), now, Number(id), Number(revision));
  if (result.changes !== 1) {
    const current = getCanvas(db, id);
    return { ok: false, error: 'Canvas đã được cập nhật', revision: current ? current.revision : null };
  }
  return { ok: true, canvas: getCanvas(db, id) };
}

function saveColumns(db, id, revision, columns) {
  const sets = [];
  const params = [];
  for (const key of ['title', 'aspect_ratio', 'materialized_drama_id']) {
    if (columns[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(columns[key]);
    }
  }
  if (columns.document !== undefined) {
    sets.push('document = ?');
    params.push(JSON.stringify(columns.document));
  }
  const now = new Date().toISOString();
  sets.push('revision = revision + 1', 'updated_at = ?');
  params.push(now, Number(id), Number(revision));
  const result = db.prepare(
    `UPDATE free_canvases SET ${sets.join(', ')} WHERE id = ? AND revision = ?`
  ).run(...params);
  if (result.changes !== 1) {
    const current = getCanvas(db, id);
    return { ok: false, error: 'Canvas đã được cập nhật', revision: current ? current.revision : null };
  }
  return { ok: true, canvas: getCanvas(db, id) };
}

module.exports = { emptyDocument, createCanvas, listCanvases, getCanvas, saveDocument, saveColumns };
```

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-store.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/migrations/24_free_canvases.sql backend-node/src/services/freeCanvas/store.js backend-node/test/freeCanvas-store.test.js
git commit -m "feat: store free canvases with a revision"
```

---

### Task 2: Kiểm tra nút và đường nối

**Files:**
- Create: `backend-node/src/services/freeCanvas/document.js`
- Test: `backend-node/test/freeCanvas-document.test.js`

**Step 1: Write the failing test**

```js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const doc = require('../src/services/freeCanvas/document');

describe('free canvas document', () => {
  it('rejects a server field, a cycle, and a second storyboard image edge', () => {
    const id = doc.createIdFactory();
    let graph = doc.emptyGraph();
    const script = doc.createNode(graph, { type: 'script', data: { title: 'A' } }, id);
    graph = script.graph;
    const image = doc.createNode(graph, { type: 'image', data: { prompt: 'ảnh', image_url: 'secret' } }, id);
    assert.equal(image.ok, false);
    assert.match(image.error, /Không được sửa/);

    const story = doc.createNode(graph, { type: 'storyboard', data: { duration: 4 } }, id);
    assert.equal(story.ok, false);

    const board = doc.createNode(graph, { type: 'storyboard', data: { shot_number: 1, action: 'đi' } }, id);
    graph = board.graph;
    const pic = doc.createNode(graph, { type: 'image', data: { prompt: 'phố' } }, id);
    graph = pic.graph;
    const linked = doc.addEdge(graph, { source: script.node.id, target: board.node.id, relation: 'prompt_for' }, id);
    graph = linked.graph;
    const toPic = doc.addEdge(graph, { source: board.node.id, target: pic.node.id, relation: 'prompt_for' }, id);
    graph = toPic.graph;
    const again = doc.addEdge(graph, { source: board.node.id, target: pic.node.id, relation: 'prompt_for' }, id);
    assert.equal(again.ok, false);
    const self = doc.addEdge(graph, { source: board.node.id, target: board.node.id, relation: 'prompt_for' }, id);
    assert.equal(self.ok, false);
    assert.equal(self.error, 'Đường nối sẽ tạo vòng lặp');
    assert.equal(doc.reaches({ edges: [{ source: 'b', target: 'a' }] }, 'b', 'a'), true);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-document.test.js`

Expected: FAIL, `Cannot find module`.

**Step 3: Write minimal implementation**

`backend-node/src/services/freeCanvas/document.js` export các hành vi dưới đây. Kiểu và trường được ghi khớp với bảng trong đặc tả.

```js
const TYPES = ['text', 'script', 'character', 'scene', 'prop', 'storyboard', 'upload', 'image', 'video', 'audio', 'compose', 'style', 'group'];
const WRITABLE = {
  text: ['text'],
  script: ['title', 'premise', 'text'],
  character: ['name', 'prompt'],
  scene: ['name', 'prompt'],
  prop: ['name', 'prompt'],
  storyboard: ['shot_number', 'action', 'dialogue', 'prompt', 'duration'],
  upload: [],
  image: ['prompt'],
  video: ['prompt', 'duration'],
  audio: ['text', 'voice_id'],
  compose: [],
  style: ['text'],
  group: ['title'],
};
const LIMITS = { text: 20000, premise: 2000, prompt: 2000, action: 500, dialogue: 300, title: 80, name: 80 };
const DURATIONS = new Set([3, 5, 8, 10]);
const PAIRS = new Set([
  'text|prompt_for|script', 'text|prompt_for|storyboard', 'text|prompt_for|image', 'text|prompt_for|video',
  'style|prompt_for|script', 'style|prompt_for|storyboard', 'style|prompt_for|image', 'style|prompt_for|video',
  'script|prompt_for|storyboard', 'storyboard|prompt_for|image', 'storyboard|prompt_for|video',
  'upload|media_input_for|image', 'upload|media_input_for|video', 'image|media_input_for|video',
  'character|context_for|storyboard', 'character|context_for|image',
  'scene|context_for|storyboard', 'scene|context_for|image',
  'prop|context_for|storyboard', 'prop|context_for|image',
  'video|composition_input_for|compose', 'audio|composition_input_for|compose',
]);

function emptyGraph() {
  return { viewport: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [] };
}
function createIdFactory() {
  let n = 0;
  return (kind) => `${kind}_${++n}`;
}
function clone(graph) {
  return JSON.parse(JSON.stringify(graph));
}
function findNode(graph, id) {
  return graph.nodes.find((node) => node.id === id) || null;
}
function fail(error) {
  return { ok: false, error };
}
function defaults(type) {
  if (type === 'storyboard') return { shot_number: 1, action: '', dialogue: '', prompt: '', duration: 5 };
  if (type === 'script') return { title: '', premise: '', text: '' };
  if (type === 'audio') return { text: '', voice_id: '' };
  if (type === 'group') return { title: 'Nhóm' };
  const data = {};
  for (const key of WRITABLE[type]) data[key] = '';
  return data;
}
function checkPatch(type, data) {
  const allowed = new Set(WRITABLE[type]);
  for (const key of Object.keys(data || {})) {
    if (!allowed.has(key)) return `Không được sửa ${key}`;
    if (LIMITS[key] && String(data[key] || '').length > LIMITS[key]) return `${key} vượt quá ${LIMITS[key]} ký tự`;
  }
  if (data && data.duration !== undefined && !DURATIONS.has(Number(data.duration))) return 'Thời lượng chỉ cho phép 3, 5, 8, 10 giây';
  return '';
}
function reaches(graph, from, target) {
  const stack = [from];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of graph.edges) if (edge.source === id) stack.push(edge.target);
  }
  return false;
}
function createNode(graph, input, idFactory) {
  if (!TYPES.includes(input.type)) return fail('Loại nút không xác định');
  const reason = checkPatch(input.type, input.data || {});
  if (reason) return fail(reason);
  const next = clone(graph);
  const node = {
    id: idFactory(input.type),
    type: input.type,
    position: input.position || null,
    parent_id: null,
    status: 'idle',
    error: null,
    data: { ...defaults(input.type), ...(input.data || {}) },
  };
  next.nodes.push(node);
  return { ok: true, graph: next, node };
}
function addEdge(graph, input, idFactory) {
  const source = findNode(graph, input.source);
  const target = findNode(graph, input.target);
  if (!source || !target) return fail('Hai đầu đường nối không tồn tại');
  if (input.source === input.target || reaches(graph, input.target, input.source)) return fail('Đường nối sẽ tạo vòng lặp');
  const key = `${source.type}|${input.relation}|${target.type}`;
  if (!PAIRS.has(key)) return fail('Không cho phép kiểu nối này');
  if (input.relation === 'prompt_for' && source.type === 'storyboard' && target.type === 'image') {
    const exists = graph.edges.some((edge) => edge.relation === 'prompt_for' && edge.target === target.id && findNode(graph, edge.source)?.type === 'storyboard');
    if (exists) return fail('Một ảnh chỉ được có một đường nối prompt từ phân cảnh');
  }
  if (input.relation === 'prompt_for' && source.type === 'script' && target.type === 'storyboard') {
    const exists = graph.edges.some((edge) => edge.target === target.id && findNode(graph, edge.source)?.type === 'script');
    if (exists) return fail('Một phân cảnh chỉ được nối một kịch bản');
  }
  if (input.relation === 'media_input_for' && target.type === 'video' && source.type === 'image') {
    const exists = graph.edges.some((edge) => edge.relation === 'media_input_for' && edge.target === target.id && findNode(graph, edge.source)?.type === 'image');
    if (exists) return fail('Một video chỉ được có một ảnh đầu nguồn');
  }
  const next = clone(graph);
  const edge = { id: idFactory('edge'), source: input.source, target: input.target, relation: input.relation };
  next.edges.push(edge);
  return { ok: true, graph: next, edge };
}

module.exports = {
  TYPES, WRITABLE, emptyGraph, createIdFactory, clone, findNode, createNode, addEdge, checkPatch, reaches,
};
```

Tự nối và `reaches` đều được kiểm tra trước khi tra loại hợp lệ, nên trong test, tự nối nhận `Đường nối sẽ tạo vòng lặp` chứ không phải `Không cho phép kiểu nối này`. `image_url` không nằm trong các trường được ghi nên trả `Không được sửa image_url`. Thời lượng `4` đi qua `checkPatch`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-document.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/document.js backend-node/test/freeCanvas-document.test.js
git commit -m "feat: validate free canvas nodes and edges"
```

---

### Task 3: apply_ops thành công cả lô hoặc thất bại cả lô

**Files:**
- Create: `backend-node/src/services/freeCanvas/commands.js`
- Test: `backend-node/test/freeCanvas-commands.test.js`

**Step 1: Write the failing test**

```js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { applyCommand } = require('../src/services/freeCanvas/commands');
const { emptyGraph, createIdFactory } = require('../src/services/freeCanvas/document');

describe('free canvas commands', () => {
  it('builds a script-storyboard-image chain or rolls back', () => {
    const ids = createIdFactory();
    const ok = applyCommand(emptyGraph(), {
      name: 'apply_ops',
      ops: [
        { op: 'create_node', temp_id: 's', type: 'script', data: { title: 'A' } },
        { op: 'create_node', temp_id: 'b', type: 'storyboard', data: { shot_number: 1, action: 'đẩy cửa' } },
        { op: 'create_node', temp_id: 'i', type: 'image', data: { prompt: '' } },
        { op: 'create_edge', source: 's', target: 'b', relation: 'prompt_for' },
        { op: 'create_edge', source: 'b', target: 'i', relation: 'prompt_for' },
      ],
    }, ids);
    assert.equal(ok.ok, true);
    assert.equal(ok.graph.nodes.length, 3);
    assert.equal(ok.graph.edges.length, 2);
    assert.equal(ok.receipt.created.length, 3);

    const bad = applyCommand(emptyGraph(), {
      name: 'apply_ops',
      ops: [
        { op: 'create_node', temp_id: 's', type: 'script', data: { title: 'A' } },
        { op: 'create_edge', source: 's', target: 'missing', relation: 'prompt_for' },
      ],
    }, ids);
    assert.equal(bad.ok, false);
    assert.equal(bad.graph, undefined);
  });

  it('rejects the 41st op and a server field inside the batch', () => {
    const ids = createIdFactory();
    const ops = Array.from({ length: 41 }, (_, index) => ({
      op: 'create_node', temp_id: `t${index}`, type: 'text', data: { text: String(index) },
    }));
    assert.equal(applyCommand(emptyGraph(), { name: 'apply_ops', ops }, ids).ok, false);
    const secret = applyCommand(emptyGraph(), {
      name: 'apply_ops',
      ops: [{ op: 'create_node', temp_id: 'i', type: 'image', data: { prompt: 'a', image_url: 'x' } }],
    }, ids);
    assert.equal(secret.ok, false);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-commands.test.js`

Expected: FAIL, module không tồn tại.

**Step 3: Write minimal implementation**

`applyCommand(graph, command, idFactory)` của `commands.js`:

- `apply_ops` quá 40 mục thì trả `{ ok: false, error: 'Một lô tối đa 40 bước' }`, không trả `graph`.
- Có `delete_node` hoặc `run_node` thì trả `{ ok: false, error: 'Lô này không được xoá hoặc chạy' }`.
- Thực hiện từng bước trên bản sao. Bước nào thất bại thì bỏ bản sao, trả `{ ok: false, error }`.
- `create_node` gọi `document.createNode`. Ghi ánh xạ từ `temp_id` sang id chính thức.
- `source`, `target` của `create_edge` / `add_next_node` được đổi sang id chính thức qua ánh xạ trước.
- `update_node` dùng `checkPatch`, chỉ gộp các trường được ghi.
- `delete_edges` bỏ cạnh khỏi bản sao theo id hoặc `{ source, target, relation }`. Nếu cạnh bị tháo nối với một phân cảnh mà phân cảnh đó còn cạnh đi ra tới `image` hoặc `video`, trả `{ ok: false, error: 'Phân cảnh này đã có ảnh hoặc video, phải xoá nút trước' }`.
- `move_nodes` ghi `position`.
- Thành công trả `{ ok: true, graph, receipt }`. `receipt` là `{ ok: true, created: [{ temp_id, id, type }], updated: [], connected: [], summary }`. `summary` đếm loại nút bằng tiếng Việt, ví dụ `Thêm 1 kịch bản, 1 phân cảnh, 1 ảnh`.
- `select_nodes` trả `{ ok: true, select: command.node_ids || [], revisionChanged: false }`, không sửa graph.
- `delete_nodes` khi `command.approved !== true` trả `{ ok: false, pending: true, error: 'Xoá cần được cho phép', node_ids }`, không sửa graph. Khi `approved === true` thì xoá nút và các cạnh liên quan. Nếu loại là `group` và `command.include_ids` không chứa nút con thì chỉ xoá khung nhóm, `parent_id` của nút con đặt rỗng.
- Loại mặc định của `add_next_node`: `script→storyboard`, `storyboard→image`, `image→video`, `video→compose`. Loại khác mà không kèm `type` thì trả `Phải chỉ định loại nút tiếp theo`. Tạo nút xong thì nối relation tương ứng theo bảng trên.
- `group_nodes` tạo nút `group`, đặt `parent_id` của `node_ids` thành id nhóm.
- `update_canvas` không xử lý trong graph, để route sửa cột. Ở đây gặp nó thì trả `{ ok: false, error: 'update_canvas không thuộc lệnh tài liệu' }`, tránh thành công âm thầm.

Tên loại tiếng Việt: `script` là kịch bản, `storyboard` là phân cảnh, `image` là ảnh, còn lại dùng tên loại. Test chỉ assert `created.length`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-commands.test.js test/freeCanvas-document.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/commands.js backend-node/test/freeCanvas-commands.test.js
git commit -m "feat: apply free canvas edits as one batch"
```

---

### Task 4: Tự động dàn bố cục

**Files:**
- Create: `backend-node/src/services/freeCanvas/layout.js`
- Modify: `backend-node/src/services/freeCanvas/commands.js` (`create_node` không có toạ độ thì gọi `placeNode`, `layout_nodes` gọi `layoutGraph`)
- Test: `backend-node/test/freeCanvas-layout.test.js`

**Step 1: Write the failing test**

```js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { applyCommand } = require('../src/services/freeCanvas/commands');
const { emptyGraph, createIdFactory } = require('../src/services/freeCanvas/document');

describe('free canvas layout', () => {
  it('places a storyboard to the right of its script', () => {
    const ids = createIdFactory();
    const result = applyCommand(emptyGraph(), {
      name: 'apply_ops',
      ops: [
        { op: 'create_node', temp_id: 's', type: 'script', data: { title: 'A' } },
        { op: 'create_node', temp_id: 'b', type: 'storyboard', data: { shot_number: 1 } },
        { op: 'create_edge', source: 's', target: 'b', relation: 'prompt_for' },
        { op: 'layout_nodes' },
      ],
    }, ids);
    const script = result.graph.nodes.find((node) => node.type === 'script');
    const board = result.graph.nodes.find((node) => node.type === 'storyboard');
    assert.equal(script.position.x, 80);
    assert.equal(board.position.x, 400);
    assert.ok(board.position.y >= script.position.y);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-layout.test.js`

Expected: FAIL, `position` là `null` hoặc lệnh không nhận ra `layout_nodes`.

**Step 3: Write minimal implementation**

`layout.js`:

```js
const X = { script: 80, storyboard: 400, image: 720, video: 1040, audio: 1040, compose: 1360 };
const Y0 = 80;
const GAP_Y = 220;

function layoutGraph(graph, onlyIds) {
  const next = JSON.parse(JSON.stringify(graph));
  const allow = onlyIds && onlyIds.length ? new Set(onlyIds) : null;
  const scripts = next.nodes.filter((node) => node.type === 'script');
  scripts.forEach((script, index) => {
    if (!allow || allow.has(script.id)) script.position = { x: X.script, y: Y0 + index * GAP_Y };
  });
  const boards = next.nodes.filter((node) => node.type === 'storyboard');
  boards.forEach((board, index) => {
    if (!allow || allow.has(board.id)) board.position = { x: X.storyboard, y: Y0 + index * GAP_Y };
  });
  for (const node of next.nodes) {
    if (allow && !allow.has(node.id)) continue;
    if (node.type === 'image' || node.type === 'video' || node.type === 'audio' || node.type === 'compose') {
      const upstream = next.edges.find((edge) => edge.target === node.id);
      const source = upstream && next.nodes.find((item) => item.id === upstream.source);
      const y = source && source.position ? source.position.y : Y0;
      const yShift = node.type === 'audio' ? 160 : 0;
      node.position = { x: X[node.type], y: y + yShift };
    }
    if (!node.position && node.type !== 'group') node.position = { x: 80, y: Y0 };
  }
  return next;
}

module.exports = { layoutGraph };
```

Khi `apply_ops` gặp `layout_nodes` thì `graph = layoutGraph(graph, op.node_ids)`. `create_node` có `position` là `null` thì đưa vào đồ thị trước; cuối lô nếu còn nút có `position === null` thì gọi `layoutGraph` cho cả đồ thị. Nút đã có toạ độ cũng bị dàn lại khi `onlyIds` rỗng; đặc tả nói "không chỉ định thì dàn lại toàn bộ đồ thị". `layout_nodes` không kèm id thì truyền `null`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-layout.test.js test/freeCanvas-commands.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/layout.js backend-node/src/services/freeCanvas/commands.js backend-node/test/freeCanvas-layout.test.js
git commit -m "feat: lay out free canvas chains from the script"
```

---

### Task 5: HTTP cho lệnh

**Files:**
- Create: `backend-node/src/routes/freeCanvas.js`
- Modify: `backend-node/src/routes/index.js` (gắn route ở cuối `setupRouter`, trước `return r`)
- Test: `backend-node/test/freeCanvas-routes.test.js`

**Step 1: Write the failing test**

Gọi trực tiếp handler theo cách các test route hiện có, không mở cổng. Tham khảo cách giả `req`/`res` trong `backend-node/test/agent-routes.test.js`. Assert:

- Sau khi `POST` tạo, danh sách `GET /` có canvas đó.
- `POST /:id/commands`, body `{ name: 'apply_ops', revision: 1, ops: [...] }` thành công thì revision là 2.
- Gửi lại với revision `1`, ý tưởng trạng thái là handler gọi `response.badRequest`, nội dung chứa `Canvas đã được cập nhật`. Xem trường JSON của `response.badRequest` là `error.message`. Test đọc `res.body.error.message`.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-routes.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`freeCanvas.js` export `routes(db, log)`, gồm các phương thức: `list`, `create`, `get`, `command`.

`command`:

```js
const canvas = getCanvas(db, req.params.id);
if (!canvas) return response.notFound(res, 'Canvas không tồn tại');
if (req.body.name === 'get_canvas' || req.body.name === 'get_node') {
  return response.success(res, summarize(canvas, req.body));
}
if (Number(req.body.revision) !== canvas.revision) {
  return response.badRequest(res, 'Canvas đã được cập nhật');
}
const applied = applyCommand(canvas.document, req.body, createIdFactory());
if (!applied.ok) return response.badRequest(res, applied.error);
const saved = saveDocument(db, canvas.id, canvas.revision, applied.graph);
if (!saved.ok) return response.badRequest(res, saved.error);
return response.success(res, { canvas: saved.canvas, receipt: { ...applied.receipt, revision: saved.canvas.revision } });
```

Tóm tắt của `get_canvas` do `document.summarize(canvas)` tạo: mỗi nút chỉ đưa `id`, `type`, `status`, `shot_number`, văn bản cắt còn 120 ký tự, toàn bộ cạnh, `revision`, `title`, `aspect_ratio`. `get_node` trả toàn văn một nút. Cả hai không ghi database.

`update_canvas` xử lý trong route: kiểm tra tỉ lệ thuộc `9:16`, `16:9`, `1:1`, rồi gọi `saveColumns`.

Trong `routes/index.js`:

```js
const freeCanvasRoutes = require('./freeCanvas');
const freeCanvas = freeCanvasRoutes(db, log);
r.get('/free-canvases', freeCanvas.list);
r.post('/free-canvases', freeCanvas.create);
r.get('/free-canvases/:id', freeCanvas.get);
r.post('/free-canvases/:id/commands', freeCanvas.command);
```

Trên production, `createIdFactory` dùng timestamp cộng số ngẫu nhiên, không dùng factory test đếm từ 1, nếu không sau khi khởi động lại id sẽ trùng. `document.js` export thêm `runtimeIdFactory()`: `() => (kind) => `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}``. Route dùng nó. Test vẫn truyền `createIdFactory()`. Tham số thứ ba của `applyCommand` là tuỳ chọn, mặc định dùng `runtimeIdFactory()`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-routes.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/routes/freeCanvas.js backend-node/src/routes/index.js backend-node/src/services/freeCanvas/document.js backend-node/test/freeCanvas-routes.test.js
git commit -m "feat: expose free canvas commands over HTTP"
```

---

### Task 6: File cho nút tải lên

**Files:**
- Modify: `backend-node/src/routes/freeCanvas.js`
- Modify: `backend-node/src/routes/index.js`
- Test: `backend-node/test/freeCanvas-upload.test.js`

**Step 1: Write the failing test**

Tạo một canvas trong database bộ nhớ, `apply_ops` tạo một nút `upload`. Gọi upload handler, truyền `{ node_id, revision, filename: 'a.png', buffer: Buffer.from('png') }`, và tiêm hàm giả `writeFile(absPath, buffer)`, ghi lại đường dẫn kết thúc bằng `free-canvases/<id>/uploads/`. Assert `data.local_path` của nút được ghi, `source_file_name` là `a.png`, revision tăng 1. Không có `node_id` thì không ghi file.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-upload.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

Tải lên không đi qua các trường được ghi của `apply_ops`. Route `upload(req, res, deps)` khi revision khớp thì sửa trực tiếp `data.local_path`, `data.image_url`, `data.source_file_name` của nút đó, `status` đặt là `succeeded`. `image_url` là tiền tố truy cập tĩnh hiện có `/static/` cộng đường dẫn tương đối. Đường dẫn tương đối trên đĩa: `free-canvases/<canvasId>/uploads/<nodeId>-<filename>`. Tên file chỉ giữ basename, bỏ `..` và dấu gạch chéo. `deps.writeFile` mặc định là `fs.promises.writeFile`, thư mục gốc đọc cùng cấu hình như `videoMergeService.getStorageRoot()` hiện có: `loadConfig().storage.local_path`.

`index.js` dùng multer `memoryStorage`, tên trường `file`, giới hạn 20MB:

```js
r.post('/free-canvases/:id/upload', uploadImage.single('file'), freeCanvas.upload);
```

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-upload.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/routes/freeCanvas.js backend-node/src/routes/index.js backend-node/test/freeCanvas-upload.test.js
git commit -m "feat: upload a file onto a free canvas node"
```

---

### Task 7: Biên nhận và thẻ xác nhận ở frontend

**Files:**
- Create: `frontweb/src/utils/freeCanvasReceipt.js`
- Test: `frontweb/test/freeCanvasReceipt.test.js`

**Step 1: Write the failing test**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyReceipt, pendingConfirmNodes, assistantTextChangesGraph } from '../src/utils/freeCanvasReceipt.js'

test('applies a receipt and ignores assistant prose', () => {
  const doc = { nodes: [], edges: [] }
  const next = applyReceipt(doc, {
    ok: true,
    graph: { nodes: [{ id: 'script_1', type: 'script' }], edges: [] },
  })
  assert.equal(next.nodes[0].id, 'script_1')
  assert.equal(assistantTextChangesGraph('Đã tạo xong nút kịch bản'), false)
})

test('one canvas has a single confirm card', () => {
  const nodes = [
    { id: 'a', status: 'awaiting_confirm' },
    { id: 'b', status: 'awaiting_confirm' },
    { id: 'c', status: 'idle' },
  ]
  assert.deepEqual(pendingConfirmNodes(nodes).map((node) => node.id), ['a', 'b'])
})
```

**Step 2: Run test to verify it fails**

Run: `cd frontweb && node --test test/freeCanvasReceipt.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

```js
export function applyReceipt(document, receipt) {
  if (!receipt || receipt.ok !== true || !receipt.graph) return document
  return receipt.graph
}

export function assistantTextChangesGraph() {
  return false
}

export function pendingConfirmNodes(nodes) {
  return (nodes || []).filter((node) => node.status === 'awaiting_confirm')
}
```

API thực tế trả `{ canvas, receipt }`. `applyReceipt` nhận cả `payload.canvas.document`:

```js
export function documentFromCommandResponse(payload) {
  if (payload && payload.canvas && payload.canvas.document) return payload.canvas.document
  return null
}
```

Bổ sung một test: `documentFromCommandResponse({ canvas: { document: { nodes: [{ id: 'n' }] } } })` lấy được tài liệu đó; `{ reply: 'Đã làm xong rồi' }` trả `null`.

**Step 4: Run test to verify it passes**

Run: `cd frontweb && node --test test/freeCanvasReceipt.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add frontweb/src/utils/freeCanvasReceipt.js frontweb/test/freeCanvasReceipt.test.js
git commit -m "feat: merge free canvas receipts without trusting chat text"
```

---

### Task 8: Danh sách canvas và trang canvas trống

**Files:**
- Create: `frontweb/src/api/freeCanvas.js`
- Create: `frontweb/src/views/StudioList.vue`
- Create: `frontweb/src/views/StudioCanvas.vue`
- Modify: `frontweb/src/router/index.js`
- Modify: `frontweb/src/views/FilmList.vue` (thêm một nút trong thẻ bắt đầu nhanh, dưới nút tạo phim ngắn mới)

**Step 1: Write the failing test**

Logic thuần của task này đã nằm ở Task 7. Ở đây không thêm test nối tới backend thật. Nối route và trang trước, kiểm tra bằng danh sách thủ công.

**Step 2: Bỏ qua test thất bại riêng**

Chưa có sẵn công cụ render Vue trong `node --test`. Đừng đưa thêm framework test component mới chỉ vì bước này.

**Step 3: Write the implementation**

`frontweb/src/api/freeCanvas.js` dùng `@/utils/request`:

- `list()` → `GET /free-canvases`
- `create(title)` → `POST /free-canvases`
- `get(id)` → `GET /free-canvases/:id`
- `command(id, body)` → `POST /free-canvases/:id/commands`
- `upload(id, nodeId, revision, file)` → các trường `FormData` là `file`, `node_id`, `revision`

`router/index.js` thêm:

```js
{ path: '/studio', name: 'studio-list', component: () => import('@/views/StudioList.vue'), meta: { title: 'Canvas tự do' } },
{ path: '/studio/:id', name: 'studio', component: () => import('@/views/StudioCanvas.vue'), meta: { title: 'Canvas tự do' } },
```

Thêm nút "Canvas tự do" vào phần bắt đầu nhanh của `FilmList.vue`, `@click="$router.push('/studio')"`. Không khôi phục "Sáng tác tự do" đã bị comment.

`StudioList.vue`: khi vào thì gọi `list()`. Danh sách rỗng hiển thị "Chưa có canvas nào" và "Tạo canvas mới". Tạo mới thì gọi `create('Canvas chưa đặt tên')` rồi `router.push('/studio/' + id)`. Mỗi thẻ hiện tiêu đề và thời gian cập nhật, bấm để vào.

Ở task này `StudioCanvas.vue` chỉ làm sửa tay, không làm hội thoại:

- `onMounted` gọi `get(id)`, đưa `document` cho `<VueFlow>`.
- Trước mắt mọi loại nút dùng chung một `StudioNode`, hiển thị tên tiếng Việt và trường văn bản chính theo `type`.
- Thanh trên: ô tiêu đề mất focus thì gửi `update_canvas`; ô chọn tỉ lệ chỉ gồm `9:16`, `16:9`, `1:1`.
- Menu "Thêm nút" chỉ gồm 13 loại trong đặc tả. Bấm thì `apply_ops` một lệnh `create_node`, `revision` dùng revision của canvas hiện tại.
- Khi thả đường nối, dựa vào loại ở hai đầu mà chọn relation hợp lệ đầu tiên trong bảng đặc tả; không có thì `ElMessage.error('Không cho phép kiểu nối này')` và bỏ cạnh cục bộ đó.
- Kéo thả dùng debounce 400ms, gộp toàn bộ `position` hiện tại thành một lệnh `move_nodes`. Request trả `Canvas đã được cập nhật` thì `get` lại.
- Phản hồi thành công chỉ dùng `documentFromCommandResponse` để thay tài liệu cục bộ.
- Không import `DramaCanvas.vue`.

Nền và điều khiển của `@vue-flow/core` import theo đúng tên component như `DramaCanvas.vue`: `VueFlow`, `Background`, `Controls`.

**Step 4: Kiểm tra thủ công**

Chạy `npm run dev` của `backend-node` và `npm run dev` của `frontweb`. Mở trang chủ, vào canvas tự do, tạo một cái mới, thêm nút kịch bản, kéo rồi tải lại trang, vị trí vẫn còn. Đổi tỉ lệ thành `16:9` rồi tải lại vẫn giữ.

**Step 5: Commit**

```bash
git add frontweb/src/api/freeCanvas.js frontweb/src/views/StudioList.vue frontweb/src/views/StudioCanvas.vue frontweb/src/router/index.js frontweb/src/views/FilmList.vue
git commit -m "feat: open a free canvas from the project list"
```

---

### Task 9: Ghép prompt

**Files:**
- Create: `backend-node/src/services/freeCanvas/prompts.js`
- Test: `backend-node/test/freeCanvas-prompts.test.js`

**Step 1: Write the failing test**

```js
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { promptForImage, promptForVideo, spokenText } = require('../src/services/freeCanvas/prompts');

const graph = {
  nodes: [
    { id: 'style_2', type: 'style', data: { text: 'thuỷ mặc' } },
    { id: 'style_1', type: 'style', data: { text: 'cảnh đêm' } },
    { id: 'c', type: 'character', data: { name: 'Lan', prompt: 'tóc ngắn' } },
    { id: 'b', type: 'storyboard', data: { prompt: 'đẩy cửa', duration: 5, dialogue: 'Ai đó' } },
    { id: 'i', type: 'image', data: { prompt: '' } },
    { id: 'v', type: 'video', data: {} },
    { id: 'a', type: 'audio', data: { text: '' } },
  ],
  edges: [
    { source: 'b', target: 'i', relation: 'prompt_for' },
    { source: 'c', target: 'i', relation: 'context_for' },
    { source: 'style_2', target: 'i', relation: 'prompt_for' },
    { source: 'style_1', target: 'i', relation: 'prompt_for' },
    { source: 'i', target: 'v', relation: 'media_input_for' },
    { source: 'b', target: 'a', relation: 'prompt_for' },
  ],
};

describe('free canvas prompts', () => {
  it('joins the storyboard, character, and styles sorted by id', () => {
    const text = promptForImage(graph, 'i');
    assert.match(text, /đẩy cửa/);
    assert.match(text, /Lan/);
    assert.match(text, /tóc ngắn/);
    assert.ok(text.indexOf('cảnh đêm') < text.indexOf('thuỷ mặc'));
    assert.equal(promptForVideo(graph, 'v').duration, 5);
    assert.match(promptForVideo(graph, 'v').prompt, /cảnh đêm/);
    assert.equal(spokenText(graph, 'a'), 'Ai đó');
  });
});
```

Nút video không nối trực tiếp với phong cách. `promptForVideo` thu thập phong cách tiếp từ ảnh đầu nguồn, hoặc từ phân cảnh đầu nguồn. Test yêu cầu prompt video cũng chứa "cảnh đêm". Khi cài đặt: video tìm ảnh `media_input_for` trước, rồi lần theo cạnh đi vào của ảnh để thu phong cách và prompt phân cảnh.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-prompts.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`promptForImage`: `prompt` của chính nút không rỗng thì dùng nó, nếu không dùng `storyboard.prompt` đầu nguồn. Nối thêm `name` và `prompt` của mọi cạnh vào `context_for`. Nút phong cách sắp theo id tăng dần, nối vào cuối bằng dấu phẩy `, `.

`promptForVideo` trả `{ prompt, duration, imagePath }`. `duration` lấy của chính nút video, nếu không thì của phân cảnh, nếu không thì 5. `imagePath` lấy `local_path` hoặc `image_url` của ảnh đầu nguồn.

`spokenText`: `text` của nút âm thanh không rỗng thì dùng nó, nếu không dùng `dialogue` của phân cảnh đầu nguồn.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-prompts.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/prompts.js backend-node/test/freeCanvas-prompts.test.js
git commit -m "feat: assemble free canvas prompts from connected nodes"
```

---

### Task 10: Chạy văn bản và tách phân cảnh

**Files:**
- Create: `backend-node/src/services/freeCanvas/run.js`
- Test: `backend-node/test/freeCanvas-run-text.test.js`

**Step 1: Write the failing test**

Tiêm `completeText`. Các ca test:

- Không có cấu hình văn bản: `deps.hasTextModel` trả false. `runNode` với `generate_text` trên kịch bản trả `{ ok: false, error: 'Vui lòng thêm mô hình tương ứng trong Cấu hình AI trước' }`, số nút của đồ thị không đổi.
- `completeText` trả `'Nội dung'`. `text` của kịch bản thành `Nội dung`, `status` là `succeeded`.
- `split_storyboards`: `completeText` trả mảng JSON gồm 2 phần tử `{ action, dialogue, prompt, duration }`. Đồ thị thêm 2 phân cảnh và nối với kịch bản.
- Đã có phân cảnh rồi nối thêm một ảnh, gọi lại `split_storyboards` thì trả thất bại, số nút không đổi.
- Trả về 31 mục thì thất bại, số nút không đổi.
- `completeText` ném lỗi thì số nút không đổi.

`runNode(graph, { node_ids, action, instruction }, deps)`.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-run-text.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`split_storyboards` chỉ cho phép với nút kịch bản, và không được tồn tại đường đi xuất phát từ kịch bản đó, rồi từ phân cảnh trỏ tới `image` hoặc `video`. Trực tiếp hơn: kịch bản đã có bất kỳ cạnh ra phân cảnh nào thì từ chối, lỗi `Kịch bản này đã có phân cảnh`. Nguyên văn đặc tả là "chỉ cho phép khi kịch bản chưa có phân cảnh" và "từ chối tách khi phía sau đã có ảnh". Cách thoả cả hai câu: đã có phân cảnh thì từ chối. Tình huống "đã có ảnh" trong test bao gồm đã có phân cảnh, nên sẽ bị từ chối. Đừng làm thành "có phân cảnh nhưng chưa có ảnh thì cho ghi đè".

Phân tích đầu ra của model: cắt từ `[` đầu tiên đến `]` cuối cùng, `JSON.parse`. Mỗi mục chỉ dùng `action`, `dialogue`, `prompt`, `duration`. `shot_number` tăng dần từ 1. Quá 30 mục thì từ chối trước khi ghi.

`generate_text` cho kịch bản: ghép `premise`, `text` hiện có, `instruction` vào user prompt. Cho phân cảnh: ghép văn bản kịch bản đầu nguồn và các trường hiện có của cảnh này vào, yêu cầu model chỉ trả JSON `{ action, dialogue, prompt }`.

Thiếu model thì không gọi `completeText`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-run-text.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/run.js backend-node/test/freeCanvas-run-text.test.js
git commit -m "feat: write script and storyboard text on the free canvas"
```

---

### Task 11: Chạy tác vụ trả phí phải xác nhận trước

**Files:**
- Modify: `backend-node/src/services/freeCanvas/run.js`
- Test: `backend-node/test/freeCanvas-run-confirm.test.js`

**Step 1: Write the failing test**

- `generate_image` trên hai nút ảnh: `deps.createImage` được gọi 0 lần, `status` của hai nút là `awaiting_confirm`, kết quả `{ ok: true, pending: true }`.
- Khi đã có `awaiting_confirm` mà gọi `generate_video` cho video thì trả thất bại `Còn tác vụ tạo chưa được xác nhận`, nút video vẫn là `idle`.
- `confirmRun(graph, false)` đưa các nút đang chờ về `idle`, thông báo lỗi do route cố định là `Người dùng đã huỷ lần tạo này`. Hàm trả `{ ok: true, cancelled: true, graph }`.
- `confirmRun(graph, true, deps)` gọi `createImage`, tham số `drama_id` là `0`, `storyboard_id` là `null`. `status` của nút là `running`, `data.generation_id` bằng id dịch vụ giả trả về.
- Video, lồng tiếng cũng vậy: trước khi xác nhận không gọi `createVideo`, `synthesize`.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-run-confirm.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`PAID` gồm `generate_image`, `generate_video`, `generate_audio`. `runNode` gặp các action này:

- Đồ thị đã có `awaiting_confirm` thì từ chối.
- Nếu không thì đánh dấu nút đích là `awaiting_confirm`, ghi action vào `data.pending_action`. Đây là trường phía server, không lộ qua `update_node`.
- Không gọi deps.

`confirmRun`:

- `approved === false`: các nút đó về `idle`, xoá `pending_action`.
- `approved === true`: gọi deps theo action. Ảnh dùng `prompts.promptForImage` và ghi ngược vào `data.prompt`. Tham số của `createImage` là `{ drama_id: 0, storyboard_id: null, prompt, aspect_ratio }`, tỉ lệ lấy theo tỉ lệ canvas do bên gọi truyền vào. `id` trong giá trị trả về ghi vào `generation_id`.
- Video gọi `createVideo({ drama_id: 0, storyboard_id: null, prompt, duration, aspect_ratio, image_url })`.
- Lồng tiếng gọi `synthesize({ text, voice_id, storyboard_id: null })`. Dịch vụ giả có thể trả đồng bộ `{ local_path, audio_url }`, khi đó `succeeded` luôn. TTS thật ghi file đồng bộ nên xác nhận xong có thể đánh dấu `succeeded`. Ảnh và video là bất đồng bộ, xác nhận xong đánh dấu `running`.

Thiếu cấu hình ảnh, video hoặc lồng tiếng, tức `hasImageModel` / `hasVideoModel` / `hasTts` tương ứng của `deps` là false, thì cả lần `runNode` thất bại và không sửa đồ thị. Thông báo lỗi giống phần văn bản: `Vui lòng thêm mô hình tương ứng trong Cấu hình AI trước`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-run-confirm.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/run.js backend-node/test/freeCanvas-run-confirm.test.js
git commit -m "feat: confirm paid free canvas runs before calling providers"
```

---

### Task 12: Nối việc chạy vào các dịch vụ hiện có

**Files:**
- Modify: `backend-node/src/routes/videos.js` (tách thân hàm create thành `videoService.createGeneration(db, log, body)`, route đổi sang gọi nó)
- Modify: `backend-node/src/services/videoService.js`
- Modify: `backend-node/src/routes/freeCanvas.js`
- Modify: `backend-node/src/routes/index.js` (`POST /free-canvases/:id/confirm-run`)
- Test: `backend-node/test/freeCanvas-run-route.test.js`

**Step 1: Write the failing test**

Test route tiêm `createImage`, `createVideo`, `synthesize` giả. Trước hết `run_node` hai ảnh, assert `image_generations` không tăng (dịch vụ giả không chèn bảng, assert hàm giả được gọi 0 lần và phản hồi `pending: true`). Sau đó `confirm-run` `{ approved: true }`, assert hàm giả được gọi và `drama_id === 0`.

Test thêm `compose_video`: hai nút video đều có `local_path`, sắp theo số cảnh rồi gọi `mergeVideos`. Một video không có `local_path` thì nút ghép có `status === 'failed'`, `error` chứa số cảnh, và không gọi `mergeVideos`. Khi `hasFfmpeg: false` thì `error` chứa `ffmpeg`.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-run-route.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`videoService.createGeneration` chính là phần chèn dữ liệu và `setImmediate(processVideoGeneration)` của `create` trong `routes/videos.js` hiện tại. Route `create` đổi sang gọi nó rồi `response.created`. Canvas tự do gọi nó khi xác nhận, không qua HTTP. `drama_id` truyền 0, `aspect_ratio` truyền tỉ lệ canvas, `image_url` truyền địa chỉ ảnh đầu nguồn. Câu lệnh chèn hiện có đã cho phép hai id này rỗng, không cần bảng mới.

Xác nhận ảnh gọi `imageService.create(db, log, { drama_id: 0, storyboard_id: null, prompt, aspect_ratio })`.

Xác nhận lồng tiếng gọi `ttsService.synthesize`. Không có `voice_id` thì không truyền, để dùng giọng mặc định trong cấu hình.

Ghép phim: thu các video trỏ `composition_input_for` tới nút này, sắp theo `shot_number` của phân cảnh đầu nguồn tăng dần, bằng nhau thì theo thứ tự cạnh trong mảng. Khi gọi `videoMergeService.create`, `drama_id` và `episode_id` là 0, `scenes` là `[{ video_url: local_path, duration }]`, rồi `processVideoMerge`. Đừng chạy ffmpeg thật trong test. `deps.mergeVideos` bọc hai bước này, test thay nó.

Lối vào lệnh `run_node`: gọi `runNode` trước `apply`. Nếu `pending` thì lưu bằng `saveDocument` và trả `{ pending: true, revision, nodeIds, summary }`. Chạy văn bản thành công cũng lưu. Ví dụ `summary`: `Sẽ xuất ảnh cho 2 nút`.

`confirm-run` body `{ approved: true|false }`. Khi từ chối, lưu đồ thị idle và đặt `agent_message` trong phản hồi là `Người dùng đã huỷ lần tạo này`. Frontend hiện câu này trong hội thoại. Task này chỉ cần trả JSON, phần hiển thị hội thoại để ở Task 14.

Ghi ngược khi tác vụ hoàn tất: thêm `noteFreeCanvasResult(db, { generation_id, kind, url, local_path, error })`. Hàm tìm nút theo `data.generation_id` trong mọi tài liệu canvas. Tìm thấy thì lặp tối đa 5 lần: đọc revision, sửa `status`, `error` và địa chỉ của nút đó, `saveColumns`. `changes !== 1` thì thử lại. Mỗi callback hoàn tất hiện có của ảnh và video thêm một lời gọi. Dùng test gọi `noteFreeCanvasResult` đồng thời `saveDocument` một lần với revision cũ, assert địa chỉ cuối cùng vẫn còn trên nút. Test này đặt ở `test/freeCanvas-complete.test.js`, có thể commit cùng task này.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-run-route.test.js test/freeCanvas-complete.test.js`

Expected: PASS. Chạy thêm `node --test test/freeCanvas-*.test.js`, tất cả PASS.

**Step 5: Commit**

```bash
git add backend-node/src/services/videoService.js backend-node/src/routes/videos.js backend-node/src/services/freeCanvas/run.js backend-node/src/routes/freeCanvas.js backend-node/src/routes/index.js backend-node/test/freeCanvas-run-route.test.js backend-node/test/freeCanvas-complete.test.js
git commit -m "feat: run free canvas image video audio and compose jobs"
```

---

### Task 13: Trợ lý canvas chỉ nhận công cụ canvas

**Files:**
- Create: `backend-node/src/mastra/canvasAgent.mjs`
- Create: `backend-node/src/routes/freeCanvasAgent.js`
- Modify: `backend-node/src/routes/index.js`
- Test: `backend-node/test/freeCanvas-agent.test.js`

**Step 1: Write the failing test**

Không nạp model thật. Không cần export hàm thuần `canvasToolNames(tools)` để so với `dramaToolNames`. Test hằng `toolIds` do `canvasAgent.mjs` export:

```js
const { CANVAS_TOOL_IDS } = await import('../src/mastra/canvasAgent.mjs');
assert.deepEqual(CANVAS_TOOL_IDS, [
  'get_canvas', 'get_node', 'apply_ops', 'add_next_node', 'update_node',
  'delete_edges', 'move_nodes', 'layout_nodes', 'group_nodes', 'select_nodes',
  'update_canvas', 'delete_nodes', 'run_node',
]);
```

Sau đó từ `backend-node/src/mastra/index.mjs` assert key của `buildTools` không có `apply_ops`. Nếu `buildTools` chưa export thì đổi sang đọc mã nguồn là không thực tế. Export `dramaToolIds()` từ `index.mjs`, test:

```js
const { dramaToolIds } = await import('../src/mastra/index.mjs');
assert.equal(dramaToolIds().includes('apply_ops'), false);
assert.equal(dramaToolIds().includes('get_current_project'), true);
```

Định nghĩa công cụ `delete_nodes` có `requireApproval: true`. Test kiểm tra `canvasAgent.deleteNodesNeedsApproval === true`.

Id canvas: `execute` dùng `requestContext.get('canvasId')`, bỏ qua `canvasId` trong tham số của model. Test bằng db giả và gọi trực tiếp hàm export `executeApplyOps({ requestContext, input })`. Đầu vào `{ canvasId: 999, ops }` vẫn sửa canvas trong ngữ cảnh.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-agent.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`canvasAgent.mjs` viết theo kiểu `createTool` của `index.mjs`. `execute` của mỗi công cụ gọi lệnh `freeCanvas` hoặc `runNode`, id canvas chỉ lấy từ `requestContext`. `delete_nodes` đặt `requireApproval: true`, `execute` chỉ được gọi trong lượt chạy tiếp sau khi được duyệt, lúc đó `approved` đã được Mastra cho qua, lệnh truyền `approved: true`.

`streamCanvasChat({ canvasId, message, writeEvent })` dùng thread `studio-${canvasId}`. Model dùng `resolveTextModel` hiện có. System prompt ghi rõ: chỉ được sửa canvas bằng công cụ; xuất ảnh, xuất video, lồng tiếng phải chờ người dùng cho phép; không tự nói đã sửa xong trừ khi biên nhận công cụ có `ok === true`; không được chuyển thành dự án.

`initCanvasAgent` thất bại chỉ đánh dấu trợ lý canvas chưa sẵn sàng, không ảnh hưởng trợ lý phim của `isAgentReady()`. Route canvas thấy chưa sẵn sàng thì trả 503, nội dung `Trợ lý chưa sẵn sàng`.

`freeCanvasAgent.js` chép cách viết SSE của `agent.js`. `POST /free-canvas-agent/chat` body `{ message, canvasId }`. `POST /free-canvas-agent/approve` và `decline` chỉ xử lý phê duyệt đang treo của việc xoá nút, kiểm tra thread của run đó thuộc `studio-<canvasId>`. Kết quả công cụ `select_nodes` nếu có `select` thì `writeEvent({ type: 'select', nodeIds })`.

`index.mjs` chỉ thêm `export function dramaToolIds()`, đừng nhét công cụ canvas vào `buildTools`.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-agent.test.js test/agent-tools.test.js`

Expected: PASS. Các test cũ của trợ lý phim vẫn đạt.

**Step 5: Commit**

```bash
git add backend-node/src/mastra/canvasAgent.mjs backend-node/src/mastra/index.mjs backend-node/src/routes/freeCanvasAgent.js backend-node/src/routes/index.js backend-node/test/freeCanvas-agent.test.js
git commit -m "feat: add a canvas agent that cannot edit dramas"
```

---

### Task 14: Hội thoại và thẻ xác nhận trên trang canvas

**Files:**
- Create: `frontweb/src/components/studio/StudioChat.vue`
- Modify: `frontweb/src/views/StudioCanvas.vue`
- Modify: `frontweb/src/api/freeCanvas.js`

**Step 1: Không thêm framework test trình duyệt mới**

Phân tích sự kiện hội thoại dùng lại `parseSseBlock`. Nếu muốn test "lấy nodeIds từ sự kiện select", thêm `selectIdsFromEvent(event)` vào `freeCanvasReceipt.js`, và trong `frontweb/test/freeCanvasReceipt.test.js` assert `{ type: 'select', nodeIds: ['a'] }` cho `['a']`, sự kiện khác cho mảng rỗng. Viết test thất bại này trước.

**Step 2: Run test to verify it fails**

Run: `cd frontweb && node --test test/freeCanvasReceipt.test.js`

Expected: FAIL, `selectIdsFromEvent` không phải là hàm.

**Step 3: Write minimal implementation**

`StudioChat.vue` đặt bên phải canvas, rộng 360px. Ô nhập nhấn Enter để gửi. Gọi `streamAgent('/free-canvas-agent/chat', { message, canvasId }, onEvent)`, dùng lại `streamAgent` đã export ở `frontweb/src/api/agent.js`. Nếu chưa export thì export từ file đó, đừng chép thêm bản đọc SSE thứ hai.

`onEvent`:

- `text-delta` nối vào bong bóng hiện tại.
- `tool-result` có `pending === true`, hoặc nút cục bộ xuất hiện `awaiting_confirm`, thì hiện một thẻ: "Sẽ xuất ảnh/xuất video/lồng tiếng cho N nút" và Cho phép, Từ chối. Cho phép thì gọi `POST /free-canvases/:id/confirm-run`. Từ chối cũng gọi với `approved: false`, và nối `agent_message` trả về vào hội thoại.
- `tool-call-approval` dùng lại cho phép/từ chối của `AgentDrawer.vue`, request đổi thành `/free-canvas-agent/approve` và `decline`, body mang `canvasId` thay vì `dramaId`.
- `select` gọi `setSelection` của component cha.
- Khi `error` có thông điệp `Trợ lý chưa sẵn sàng`, vô hiệu ô nhập, hiện "Trợ lý chưa sẵn sàng". Các nút bấm cho nút canvas vẫn dùng được.

Khi mở trang, nếu các nút `get` được đã có `awaiting_confirm` thì hiện ngay thẻ đó.

Sau mỗi lần lệnh hoặc xác nhận trả về, dùng `documentFromCommandResponse` cập nhật đồ thị. Không ghi văn bản của trợ lý vào nút.

**Step 4: Run test to verify it passes**

Run: `cd frontweb && node --test test/freeCanvasReceipt.test.js`

Expected: PASS

Kiểm tra thủ công: khi chưa cấu hình trợ lý, trang vẫn thêm nút được. Cấu hình model văn bản xong, nói "Viết một kịch bản ngắn hai cảnh và tách thành hai phân cảnh", canvas xuất hiện kịch bản và hai phân cảnh. Nói tiếp "Xuất ảnh cho hai cảnh", hiện một thẻ xác nhận, bấm từ chối thì không có bản ghi tạo ảnh mới.

**Step 5: Commit**

```bash
git add frontweb/src/components/studio/StudioChat.vue frontweb/src/views/StudioCanvas.vue frontweb/src/api/freeCanvas.js frontweb/src/api/agent.js frontweb/src/utils/freeCanvasReceipt.js frontweb/test/freeCanvasReceipt.test.js
git commit -m "feat: chat with the free canvas and confirm paid runs"
```

---

### Task 15: Số lượng trong bản xem trước khi chuyển thành dự án

**Files:**
- Create: `frontweb/src/utils/freeCanvasSummary.js`
- Create: `backend-node/src/services/freeCanvas/materialize.js` (task này chỉ đặt `reachableChain` và `previewCounts`)
- Test: `frontweb/test/freeCanvasSummary.test.js`
- Test: `backend-node/test/freeCanvas-preview.test.js`

**Step 1: Write the failing test**

Backend: một kịch bản nối hai phân cảnh, chỉ cảnh đầu có `local_path` ảnh. `previewCounts` cho `{ characters: 0, scenes: 0, props: 0, storyboards: 2, images: 1, videos: 0, audios: 0, compose: false }`. Một nhân vật không nối khác thì không tính. Khi không có kịch bản, mọi phân cảnh trên canvas đều được tính, `scriptText` là `''`.

`summarizePreview(preview)` ở frontend biến đối tượng trên thành các dòng trong hộp xác nhận: `2 phân cảnh`, `1 ảnh dùng được`. `removedLabels(preview.removed)` trả mảng rỗng khi `removed` rỗng.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-preview.test.js`

Sau đó:`cd frontweb && node --test test/freeCanvasSummary.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`reachableChain(graph, scriptNodeId)`: đi theo cạnh ra từ kịch bản. Khi `scriptNodeId` rỗng, nếu có hơn 1 nút kịch bản thì trả `{ ok: false, error: 'Vui lòng chọn một kịch bản' }`. 0 kịch bản thì thu toàn bộ `storyboard`. 1 kịch bản thì dùng nó.

`previewCounts` đếm theo loại trong tập đi tới được. Ảnh, video, lồng tiếng chỉ tính là dùng được khi có `local_path` hoặc url và `status !== 'failed'`. Nút ghép phim có `local_path` thì `compose: true`.

**Step 4: Run test to verify it passes**

Test của cả hai phía PASS.

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/materialize.js backend-node/test/freeCanvas-preview.test.js frontweb/src/utils/freeCanvasSummary.js frontweb/test/freeCanvasSummary.test.js
git commit -m "feat: preview what a free canvas will write into a drama"
```

---

### Task 16: Transaction chuyển thành dự án

**Files:**
- Modify: `backend-node/src/services/freeCanvas/materialize.js`
- Modify: `backend-node/src/routes/freeCanvas.js`
- Test: `backend-node/test/freeCanvas-materialize.test.js`
- Cấu trúc bảng của database test chép từ `backend-node/test/helpers/agentTestDb.js`, rồi bổ sung các cột mà việc chuyển thành dự án sẽ ghi trong `image_generations`, `video_generations`, `video_merges`, và `free_canvases`.

**Step 1: Write the failing test**

Chuẩn bị một canvas: kịch bản, nhân vật, bối cảnh, đạo cụ, hai cảnh, cảnh đầu có `generation_id` và `local_path`. Hàm giả `copyFile` ghi lại đường dẫn nguồn và thành công.

Assert lần `materialize` đầu tiên:

- Tạo mới 1 bộ phim, 1 tập, `script_content` bằng văn bản kịch bản.
- Nhân vật, bối cảnh, đạo cụ mỗi loại 1 dòng, địa chỉ ảnh là đường dẫn thư mục phim sau khi sao chép, không phải đường dẫn gốc của canvas.
- 2 phân cảnh. Cảnh đầu có `image_prompt`, `image_generations.drama_id` và `storyboard_id` đã đổi. Cảnh hai không có địa chỉ ảnh.
- `materialized_drama_id` của canvas và `bound_id` của nút đã ghi.
- Việc chèn vào bảng nhân vật không được gọi `saveCharacters`. Test có thể không spy được hàm chưa export, thì assert một nhân vật khác chèn sẵn, không thuộc lần này, vẫn còn.

Lần hai: đổi `action` của cảnh đầu thành `quay đầu`, bỏ nút cảnh hai, không truyền `delete_bound_ids`. Assert hành động cảnh đầu đã cập nhật, dòng cảnh hai vẫn còn, id phim không đổi.

Sau khi truyền `bound_id` của cảnh hai, `deleted_at` của phân cảnh đó khác rỗng.

Thất bại: `copyFile` ném lỗi với cảnh đầu. Assert dòng phân cảnh đó tồn tại, `image_url` rỗng, kết quả `missing` chứa số cảnh đó, phim vẫn được tạo. Đây là quy định "sao chép thất bại chỉ bỏ qua file" trong đặc tả. Test thêm transaction thất bại: cho bước ngay sau khi chèn phân cảnh ném lỗi (tiêm `failAfter: 'episode'` vào `materialize`). Assert số dòng `dramas` là 0, `materialized_drama_id` của canvas vẫn rỗng.

**Step 2: Run test to verify it fails**

Run: `cd backend-node && node --test test/freeCanvas-materialize.test.js`

Expected: FAIL

**Step 3: Write minimal implementation**

`materialize(db, log, canvasId, { script_node_id, delete_bound_ids, copyFile, dramaDir })` được bọc trong `db.transaction`.

Lần đầu:

- Tiêu đề của `dramaService.createDrama` dùng tiêu đề canvas, `metadata.aspect_ratio` dùng tỉ lệ canvas, `style` dùng các nút phong cách đi tới được, sắp theo id tăng dần, nối bằng dấu phẩy.
- Chèn một tập, hoặc gọi cách chèn một dòng không xoá mềm các tập khác. Các trường: `episode_number = 1`, `title` dùng tiêu đề kịch bản, `script_content` dùng phần nội dung.
- Cột chèn nhân vật giống câu `INSERT INTO characters` đơn trong `dramaService.js`, chỉ ghi tên, `appearance` (prompt của nút), địa chỉ ảnh. Không gọi `saveCharacters`.
- Bối cảnh dùng `sceneService.createScene`. Đạo cụ dùng hàm tạo đơn có sẵn trong `propService`. Nếu hàm đó ghi vào dữ liệu phim khác thì đổi thành `INSERT` một dòng tương tự.
- Phân cảnh dùng `storyboardService.createStoryboard`. `scene_id` dùng `bound_id` của nút bối cảnh nối tới cảnh đó. Danh sách nhân vật ghi id mới của các nhân vật `context_for` cảnh đó.
- Sao chép file vào `dramaDir`, tên đích `<nodeId>-<basename>`. Sao chép thành công mới ghi địa chỉ vào phân cảnh và bản ghi tạo. `image_generations` cập nhật `drama_id`, `storyboard_id`. Bảng video tương tự. Lồng tiếng ghi `audio_local_path` của phân cảnh. Ghép phim chèn vào `video_merges`, `merged_url` trỏ tới file đã sao chép, `status` là `completed`, không gọi ffmpeg.
- Nút ghi `data.bound_id`. Canvas ghi `materialized_drama_id`. Hai bước này nằm ở cuối cùng một transaction.

Chuyển thành dự án lần nữa: `UPDATE` theo `bound_id`, không dùng `saveEpisodes`. Phân cảnh, nhân vật, bối cảnh, đạo cụ nằm trong `delete_bound_ids` được xoá mềm (`deleted_at`). Dòng không nằm trong danh sách nhưng canvas không còn thì giữ nguyên.

`failAfter: 'episode'` chỉ tiêm trong test, production không truyền. Cài đặt: sau khi chèn tập, nếu `deps.failAfter === 'episode'` thì `throw`. Transaction rollback.

Route `POST /free-canvases/:id/materialize`. Cũng cung cấp `POST /free-canvases/:id/materialize-preview`, chỉ trả số lượng, lựa chọn kịch bản và `removed`. Thuật toán `removed`: `bound_id` của lần chuyển trước không nằm trong các nút đi tới được lần này. Khi xem trước phải đọc bảng phim lấy các id chưa bị xoá mềm, tránh liệt kê lại cái đã xoá.

**Step 4: Run test to verify it passes**

Run: `cd backend-node && node --test test/freeCanvas-materialize.test.js test/freeCanvas-preview.test.js`

Expected: PASS

**Step 5: Commit**

```bash
git add backend-node/src/services/freeCanvas/materialize.js backend-node/src/routes/freeCanvas.js backend-node/test/freeCanvas-materialize.test.js
git commit -m "feat: materialize a free canvas chain into one drama"
```

---

### Task 17: Nút chuyển thành dự án

**Files:**
- Modify: `frontweb/src/views/StudioCanvas.vue`
- Modify: `frontweb/src/api/freeCanvas.js`

**Step 1: Test số lượng ở frontend đã làm ở Task 15**

Không lặp lại. Bước này nối phần xem trước vào hộp thoại.

**Step 2: Không có unit test thất bại mới**

**Step 3: Write the implementation**

Nút trên thanh trên "Chuyển thành dự án". Bấm thì gọi `materialize-preview` trước. Có nhiều kịch bản thì chọn bằng `el-select`, chọn xong gọi xem trước lại. Hộp xác nhận liệt kê số lượng bằng `summarizePreview`, mỗi mục `removed` có một ô tích mặc định không chọn. Xác nhận thì gửi các `bound_id` đã tích và `script_node_id` cho `materialize`.

Thành công thì `ElMessage.success`, và đưa một nút "Mở dự án", `router.push('/film/' + dramaId)`. Hộp thoại hiển thị nội dung `missing`, ví dụ `Ảnh của cảnh 2 chưa sao chép được`.

Thất bại thì hiện `error.message` tiếng Việt do API trả về, không đóng canvas, không sửa tài liệu cục bộ, `get` lại một lần.

**Step 4: Kiểm tra thủ công**

Làm một canvas gồm kịch bản, một cảnh, một ảnh đã xác nhận tạo. Chuyển thành dự án rồi mở `/film/:id`, thấy được kịch bản tập 1 và cảnh này. Quay lại canvas tự do sửa hành động, chuyển lần nữa, hành động trong danh sách đã đổi, phim không thành hai bộ. Bỏ tích "Xoá" thì cảnh đã xoá khỏi canvas vẫn còn trong danh sách.

**Step 5: Commit**

```bash
git add frontweb/src/views/StudioCanvas.vue frontweb/src/api/freeCanvas.js
git commit -m "feat: materialize a free canvas from the studio toolbar"
```

---

### Task 18: Hồi quy toàn bộ

**Step 1: Run backend tests**

Run: `cd backend-node && node --test test/freeCanvas-*.test.js test/agent-tools.test.js test/agent-routes.test.js`

Expected: PASS

**Step 2: Run frontend tests**

Run: `cd frontweb && node --test test/freeCanvasReceipt.test.js test/freeCanvasSummary.test.js test/agentStream.test.js`

Expected: PASS

**Step 3: Kiểm tra thủ công toàn chuỗi**

1. Từ trang chủ vào canvas tự do, không mở dự án cũ nào.
2. Bảo trợ lý viết kịch bản và tách thành hai cảnh.
3. Khi xuất ảnh, bấm từ chối, `image_generations` trong database không tăng.
4. Xuất ảnh lại và cho phép, nút chuyển sang đang chạy, xong thì ảnh hiện trên nút. Tải lại trang vẫn còn.
5. Xuất video, lồng tiếng, ghép phim. Không có ffmpeg thì nút ghép báo thiếu ffmpeg, các nút khác vẫn còn.
6. Chuyển thành dự án, mở chế độ danh sách. Canvas cũ `/film/:id/canvas` vẫn là chế độ xem cấu trúc của bộ phim này.
7. Mở một bộ phim khác đã có từ trước, hội thoại trợ lý phim của nó không có lệnh canvas.

**Step 4: Commit**

Chỉ commit khi có sửa tài liệu hoặc test. Message dùng `test: cover the free canvas chain`. Không có thay đổi thì đừng tạo commit rỗng.
