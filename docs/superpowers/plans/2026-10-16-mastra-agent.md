# Trợ lý phim ngắn Mastra chạy trong tiến trình Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dùng hội thoại trong bản desktop hiện có để thao tác bộ phim ngắn đang mở: viết kịch bản, sửa nhân vật/bối cảnh/phân cảnh, tạo ảnh, đọc skill, và bắt buộc xác nhận trước khi xoá.

**Architecture:** Tiến trình chính Electron 44 tiếp tục `require` backend CommonJS sẵn có. Mastra đặt trong `.mjs`, `import()` trước khi `listen`. Công cụ gọi trực tiếp service sẵn có, id phim và id tập chỉ đến từ ngữ cảnh yêu cầu. Frontend dùng SSE riêng, không mount toàn bộ HTTP của Mastra.

**Tech Stack:** Electron 44, electron-builder 27, Express, Vue 3, `@mastra/core`, `@mastra/memory`, `@mastra/libsql`, better-sqlite3, bộ test tích hợp của Node.

**Spec:** `docs/superpowers/specs/2026-10-16-mastra-agent-design.md`

Không tách thành nhiều kế hoạch. Thứ tự triển khai trong đặc tả là một dây chuyền bàn giao: xong nhiệm vụ 1 thì ứng dụng hiện có vẫn chạy được, các nhiệm vụ sau đều nối vào cùng một bộ interface ngữ cảnh.

## Global Constraints

- Electron `^44.0.0`, electron-builder `^27.0.0`. Bộ cài vẫn là nsis và portable cho Windows x64, không thêm ia32.
- Backend giữ CommonJS. Mastra chỉ xuất hiện trong `backend-node/src/mastra/*.mjs`, nạp bằng `import()`.
- Chỉ thêm `/api/v1/agent/chat`, `/approve`, `/decline`, `/history`. Không mount `/api` của Mastra.
- Công cụ chỉ thao tác bộ phim trong ngữ cảnh. Id phim, id tập trong tham số của model bị bỏ qua.
- `requireApproval` của `delete_item` là true. Lệnh xoá không thuộc phim hiện tại thì không bật thẻ, từ chối ngay.
- Model văn bản lấy cấu hình có `service_type = text`, `is_default = 1`, chưa xoá và đang bật; nhiều mục thì lấy mục đầu theo `priority` giảm dần, `id` tăng dần. `url` là `base_url` đã bỏ dấu gạch chéo cuối, không nối `endpoint` hay `/chat/completions`, `api` là `chat`.
- Tạo ảnh đi qua dịch vụ ảnh sẵn có, tham số công cụ không nhận `provider` và `apiKey`.
- Skill tích hợp ở `backend-node/skills/short-drama/SKILL.md`. Skill người dùng ở `data/skills/<tên thư mục>/SKILL.md`. Không đưa `openclaw-skill/` vào Agent.
- Mỗi bộ phim một luồng, `threadId` và `resourceId` đều là `drama-<id>`. Tệp bộ nhớ là `data/agent.db`.
- Trợ lý khởi tạo thất bại thì chỉ API trợ lý trả 503 `Trợ lý chưa sẵn sàng`, `/health` và các route khác vẫn dùng được.
- Không làm video, ghép video, nhập xuất, đạo cụ, tạo hoặc xoá cả bộ phim.
- Kết quả thành công chỉ có `ok`, `summary`, cùng `id`, `name`, `taskId`, `imageUrl`, `localPath` khi cần. Thất bại là `{ ok: false, error }`, error bằng tiếng Việt, không chứa stack trace.

## File Structure

| Tệp | Trách nhiệm |
|------|------|
| `desktop/package.json` | Electron 44, builder 27, dependency Mastra giống backend, `asarUnpack` khi cần |
| `desktop/scripts/copy-backend.js` | sao chép `skills/` vào `backend-app` |
| `desktop/main.js` | `await initAgent` trước `listen` |
| `backend-node/package.json` | dependency Mastra |
| `backend-node/src/server.js` | server phát triển cũng `await initAgent` |
| `backend-node/src/response.js` | `serviceUnavailable` → 503 |
| `backend-node/src/routes/index.js` | đăng ký bốn route trợ lý |
| `backend-node/src/routes/agent.js` | HTTP và SSE |
| `backend-node/src/mastra/context.mjs` | phân giải phim/tập, quyền sở hữu, kiểm tra body chat |
| `backend-node/src/mastra/model.mjs` | model văn bản mặc định |
| `backend-node/src/mastra/skills.mjs` | thư mục tích hợp + thư mục người dùng |
| `backend-node/src/mastra/tools.mjs` | hàm thực thi của 12 công cụ và `deleteItemSpec` |
| `backend-node/src/mastra/sse.mjs` | chunk Mastra → sự kiện SSE trong đặc tả |
| `backend-node/src/mastra/index.mjs` | Agent, Memory, `initAgent`, hội thoại dạng luồng, phê duyệt, lịch sử |
| `backend-node/skills/short-drama/SKILL.md` | hướng dẫn tích hợp |
| `backend-node/test/helpers/agentTestDb.js` | DB trong bộ nhớ và dữ liệu mẫu cố định gồm hai bộ phim |
| `backend-node/test/agent-context.test.js` | quyền sở hữu và chọn tập |
| `backend-node/test/agent-model-skills.test.js` | URL model và việc bỏ qua skill |
| `backend-node/test/agent-tools.test.js` | hành vi công cụ |
| `backend-node/test/agent-routes.test.js` | 400 / 503 / SSE / quyền sở hữu khi phê duyệt |
| `frontweb/src/stores/agentContext.js` | id tập hiện tại |
| `frontweb/src/utils/agentStream.js` | phân tích một dòng data SSE |
| `frontweb/src/api/agent.js` | bốn yêu cầu |
| `frontweb/src/components/AgentDrawer.vue` | ngăn kéo |
| `frontweb/test/agentStream.test.js` | phân tích SSE |

## Review Focus

Năm loại đầu vào này dễ làm hỏng dữ liệu người dùng hoặc gửi yêu cầu tới sai địa chỉ nhất. Mỗi loại đều có test case tương ứng, ghi trong nhiệm vụ sở hữu phần mã đó.

1. Khi lưu kịch bản một tập mà đi qua `saveEpisodes` thì các tập khác của phim bị xoá mềm. Kỳ vọng: chỉ cập nhật tập đích, `deleted_at` của các tập khác vẫn trống. Test case ở nhiệm vụ 4.
2. Khi thêm một nhân vật cho tập này mà đi qua `saveCharacters` có kèm `episode_id` thì liên kết nhân vật cũ của tập bị xoá sạch. Kỳ vọng: liên kết cũ vẫn còn, nhân vật mới được thêm bằng `INSERT OR IGNORE`. Test case ở nhiệm vụ 5.
3. Model yêu cầu xoá nhân vật của một bộ phim khác. Kỳ vọng: không bật thẻ phê duyệt, từ chối ngay, nhân vật vẫn còn. Test case ở nhiệm vụ 7.
4. `base_url` của cấu hình văn bản đã là `https://example.test/v1`, `endpoint` là `/chat/completions`. Kỳ vọng: `url` của model vẫn là `https://example.test/v1`. Test case ở nhiệm vụ 3.
5. Một bộ phim có hai tập, yêu cầu không kèm `episodeId`. Kỳ vọng: công cụ cần tập trả `Vui lòng chỉ định tập`, database không bị ghi. Test case ở nhiệm vụ 4.

## Interface

Các nhiệm vụ sau chỉ dùng tên và hình dạng nêu ở đây.

```js
// context.mjs
export function dramaThreadId(dramaId) // => `drama-${Number(dramaId)}`
export function resolveEpisode(db, dramaId, episodeId)
// { ok: true, episodeId: number | null } | { ok: false, error: 'Dự án không tồn tại' | 'Tập này không thuộc dự án hiện tại' | 'Vui lòng chỉ định tập' | 'Phim này chưa có tập nào' }
// Khi episodeId trống và phim chỉ có một tập thì trả tập đó. Thao tác đọc không cần tập có thể xem tiếp episodeId === null.
export function assertOwned(db, dramaId, type, id)
// type: 'character' | 'scene' | 'storyboard' | 'task'
// { ok: true, label: string } | { ok: false, error: string }
export function validateChatBody(db, body)
// Không truyền episodeId thì ok, episodeId là null. Đã truyền thì phải thuộc bộ phim đó.
// { ok: true, dramaId, episodeId: number | null } | { ok: false, status: 400, message }

// model.mjs
export function resolveTextModel(db)
// { ok: true, model: { id, url, apiKey, api: 'chat' } }
// | { ok: false, error: 'Vui lòng thêm mô hình văn bản trong Cấu hình AI trước' | 'base_url hoặc tên mô hình của mô hình văn bản đang trống' }

// skills.mjs
export function listSkillDirectories({ builtinDir, userSkillsDir, log, validate })
// validate(markdown) => { valid: boolean }
// Trả về mảng đường dẫn tuyệt đối của các thư mục vượt qua kiểm tra. Tệp không hợp lệ thì bỏ qua và log.warn.

// tools.mjs  — hình dạng thành công/thất bại của mỗi execute xem Global Constraints
export function executeGetCurrentProject(db, dramaId, episodeId)
export function executeSaveEpisodeScript(db, dramaId, episodeId, input)
// input: { title?: string, scriptContent: string, description?: string }
export function executeUpdateCharacter(db, log, dramaId, episodeId, input)
// input: { id?: number, name: string, role?: string, appearance?: string, personality?: string, description?: string }
export function executeUpdateScene(db, log, dramaId, episodeId, input)
// input: { id?: number, location: string, time?: string, prompt?: string }
export function executeUpdateStoryboard(db, log, dramaId, input)
// input: { id: number, dialogue?: string, action?: string, description?: string, imagePrompt?: string }
export function executeGenerateStory(db, log, dramaId, deps)
export function executeGenerateCharacters(db, cfg, log, dramaId, episodeId, deps)
export function executeGenerateScenes(db, cfg, log, dramaId, episodeId, deps)
export function executeGenerateStoryboards(db, log, dramaId, episodeId, input, deps)
// input: { storyboardCount?: number }
export async function executeGenerateImage(db, log, cfg, dramaId, input, deps)
// input: { type: 'character' | 'scene' | 'storyboard', id: number, view?: 'single' | 'four', prompt?: string }
export function executeGetTask(db, dramaId, input) // input: { taskId: string }
export function executeDeleteItem(db, log, dramaId, input) // input: { type, id }
export const deleteItemSpec // { id: 'delete_item', requireApproval: true }

// sse.mjs
export function toAgentSseEvent(chunk)
// Nhận các chunk có type là text-delta, tool-call, tool-result, tool-call-approval và ánh xạ thành sự kiện trong đặc tả.
// type khác trả về null.

// index.mjs
export async function initAgent({ db, log })
export function isAgentReady()
export async function streamChat({ dramaId, episodeId, message, writeEvent })
export async function resumeApproval({ dramaId, runId, toolCallId, approved, writeEvent })
export async function getHistory(dramaId)

// response.js
serviceUnavailable(res, message) // 503 SERVICE_UNAVAILABLE

// routes/agent.js
createAgentHandlers(db, log, runtime) // runtime mặc định { isAgentReady, streamChat, resumeApproval, getHistory }
```

Khi không có `runtime` thì đọc export của `index.mjs`. Test truyền vào `runtime` giả.

DB dữ liệu mẫu `createAgentTestDb()` / `seedTwoDramas(db)` trả về:

```js
{
  dramaA: 1, episodeA1: 1, episodeA2: 2,
  dramaB: 2, episodeB1: 3,
  characterA: 1, characterB: 2,
  sceneA: 1, sceneB: 2,
  storyboardA: 1, storyboardB: 2,
  taskA: 'task-a', taskB: 'task-b'
}
```

`taskA.resource_id` là `'1'` (phim A). Chèn thêm một `taskEpisode`, id là `task-ep`, `resource_id` là `'1'` (tập A1). Id tác vụ của phim B là `task-b`, `resource_id` là `'2'`.

---

### Task 1: Nâng cấp Electron

**Files:**
- Modify: `desktop/package.json`

**Interfaces:**
- Consumes: không có
- Produces: phiên bản Node chính trong tiến trình chính Electron ≥ 22, `better-sqlite3` và `sharp` nạp được trong Electron đó

- [ ] **Step 1: Đổi phiên bản**

Đổi `devDependencies.electron` trong `desktop/package.json` thành `^44.0.0`, `devDependencies.electron-builder` thành `^27.0.0`. `build.win.target` giữ `["nsis", "portable"]`, không thêm ia32.

- [ ] **Step 2: Cài đặt và xác nhận runtime**

Trong `desktop/` dùng Node 22 của hệ thống chạy `npm install`. Script cài đặt sẽ sao chép backend và biên dịch lại mô-đun native theo ABI của Electron.

Run: `npx electron -e "const [major]=process.versions.node.split('.').map(Number); if(major<22) process.exit(2); require('better-sqlite3'); require('sharp'); console.log(process.versions.electron); console.log(process.versions.node)"`

Expected: mã thoát 0. Dòng đầu bắt đầu bằng `44.`, phiên bản chính ở dòng hai ≥ 22.

- [ ] **Step 3: Commit**

```bash
git add desktop/package.json desktop/package-lock.json
git commit -m "chore: upgrade Electron to 44 for Mastra"
```

### Task 2: Ngữ cảnh phim và tập

**Files:**
- Create: `backend-node/src/mastra/context.mjs`
- Create: `backend-node/test/helpers/agentTestDb.js`
- Test: `backend-node/test/agent-context.test.js`

**Interfaces:**
- Consumes: không có
- Produces: `dramaThreadId`, `resolveEpisode`, `assertOwned`, `validateChatBody`, `createAgentTestDb`, `seedTwoDramas`

- [ ] **Step 1: Viết test thất bại**

`agent-context.test.js` dùng `import()` động để nạp `context.mjs`. Assert:

- `dramaThreadId(3) === 'drama-3'`
- Phim A không truyền `episodeId` thì `error === 'Vui lòng chỉ định tập'` từ `resolveEpisode`
- Phim B không truyền `episodeId` thì `episodeId === episodeB1`
- Phim A truyền `episodeB1` thì `error === 'Tập này không thuộc dự án hiện tại'`
- `assertOwned(db, dramaA, 'character', characterB).ok === false`, và `deleted_at` của B trong `characters` vẫn trống
- `assertOwned(db, dramaA, 'task', 'task-ep').ok === true`
- `assertOwned(db, dramaA, 'task', 'task-b').ok === false`
- `message === 'Dự án không tồn tại'` với `validateChatBody(db, { message: 'hi', dramaId: 99 })`
- `validateChatBody(db, { message: 'hi', dramaId: dramaA })` là ok, `episodeId === null`
- `validateChatBody(db, { message: 'hi', dramaId: dramaA, episodeId: episodeB1 }).message === 'Tập này không thuộc dự án hiện tại'`

DB trong bộ nhớ tối thiểu phải có `dramas(id, title, deleted_at)`, `episodes(id, drama_id, episode_number, title, script_content, description, deleted_at)`, `characters(id, drama_id, name, deleted_at)`, `scenes(id, drama_id, location, deleted_at)`, `storyboards(id, episode_id, storyboard_number, description, deleted_at)`, `async_tasks(id, resource_id, deleted_at)`.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-context.test.js` (thư mục làm việc `backend-node`)

Expected: FAIL, không tìm thấy `context.mjs` hoặc export.

- [ ] **Step 3: Triển khai `context.mjs` và DB dữ liệu mẫu**

`label` của `assertOwned`: nhân vật dùng `name`, bối cảnh dùng `location`, phân cảnh dùng `String(storyboard_number)`, tác vụ dùng `type` của tác vụ; tác vụ có thể không có loại, khi đó label dùng `taskId`. Quyền sở hữu tác vụ: `resource_id` bằng id phim, hoặc bằng id của một tập chưa xoá thuộc phim đó.

`validateChatBody` yêu cầu `message` là chuỗi không rỗng, `dramaId` là số nguyên dương. Không truyền `episodeId` thì trả ok và `episodeId` là null, không vì có nhiều tập mà từ chối cả lượt hội thoại. Đã truyền `episodeId` thì phải thuộc phim đó, nếu không message là `Tập này không thuộc dự án hiện tại`.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-context.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/context.mjs backend-node/test/helpers/agentTestDb.js backend-node/test/agent-context.test.js
git commit -m "feat: resolve the current drama for agent tools"
```

### Task 3: Model văn bản và thư mục skill

**Files:**
- Create: `backend-node/src/mastra/model.mjs`
- Create: `backend-node/src/mastra/skills.mjs`
- Test: `backend-node/test/agent-model-skills.test.js`

**Interfaces:**
- Consumes: không có
- Produces: `resolveTextModel`, `listSkillDirectories`

- [ ] **Step 1: Viết test thất bại**

Tạo `ai_service_configs(id, service_type, base_url, api_key, model, priority, is_default, is_active, deleted_at, endpoint)` trong DB bộ nhớ.

Assert:

- Không có dòng nào thì `error === 'Vui lòng thêm mô hình văn bản trong Cấu hình AI trước'`
- Hai dòng `is_default = 1`: `priority` 1 có id 2, `priority` 5 có id 1. Kết quả `id === 'custom/from-priority'` và đến từ dòng priority 5
- Dòng được chọn có `base_url` là `https://example.test/v1/`, `endpoint` là `/chat/completions`, `model` là `qwen-plus`, `api_key` là `sk-test`. Kết quả `url === 'https://example.test/v1'`, `api === 'chat'`, `apiKey === 'sk-test'`, `id === 'custom/qwen-plus'`. Đối tượng kết quả không có `endpoint`
- `base_url` trống thì `error === 'base_url hoặc tên mô hình của mô hình văn bản đang trống'`
- Dòng có `is_active = 0` hoặc `deleted_at` khác trống không tham gia chọn
- Trong thư mục tạm có một skill hợp lệ và một skill mà `validate` trả `{ valid: false }`. Mảng trả về chỉ chứa thư mục hợp lệ. `log.warn` được gọi một lần

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-model-skills.test.js`

Expected: FAIL

- [ ] **Step 3: Triển khai hai mô-đun**

`listSkillDirectories` chỉ thu `SKILL.md` trong các thư mục con trực tiếp. Nếu bản thân `builtinDir` chứa `SKILL.md` thì cũng tính là một mục. Khi `validate` ném lỗi thì coi là không hợp lệ và `warn`, không ném ra ngoài.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-model-skills.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/model.mjs backend-node/src/mastra/skills.mjs backend-node/test/agent-model-skills.test.js
git commit -m "feat: resolve the agent text model and skill folders"
```

### Task 4: Đọc dự án và lưu kịch bản

**Files:**
- Create: `backend-node/src/mastra/tools.mjs`
- Test: `backend-node/test/agent-tools.test.js`

**Interfaces:**
- Consumes: `resolveEpisode`, `seedTwoDramas`
- Produces: `executeGetCurrentProject`, `executeSaveEpisodeScript`

- [ ] **Step 1: Viết test thất bại**

Ghi 12001 ký tự `ữ` vào tập mẫu A1. `executeGetCurrentProject(db, dramaA, episodeA1)`:

- `project.script` dài 12000, `project.scriptTruncated === true`
- `project.episodes` chứa id, số thứ tự, tiêu đề của A1 và A2
- Nhân vật chỉ có id và `name` của A, bối cảnh chỉ có `location` của A
- Tóm tắt phân cảnh dài ≤ 200

`executeGetCurrentProject(db, dramaA, null).ok === true`, `project.episodeSpecified === false`, `project.script` trống, `project.episodes` vẫn chứa A1 và A2. Không đoán lấy tập nào. `executeGetCurrentProject(db, dramaB, null)` vì chỉ có một tập nên `episodeSpecified === true`, và kèm kịch bản của tập đó.

`executeSaveEpisodeScript(db, dramaA, null, { scriptContent: 'sẽ không được ghi' }).error === 'Vui lòng chỉ định tập'`, kịch bản cả hai tập không đổi.

Sau `executeSaveEpisodeScript(db, dramaA, episodeA1, { scriptContent: 'Kịch bản mới', dramaId: dramaB })`: `script_content === 'Kịch bản mới'` ở A1, `deleted_at` của A2 trống, kịch bản của B không đổi. `dramaId` truyền vào không gây ghi.

Khi gọi lưu cho phim mới chưa có tập, chèn `episode_number = 1`, `script_content` là văn bản truyền vào.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-tools.test.js`

Expected: FAIL

- [ ] **Step 3: Triển khai hai hàm này**

Lưu chỉ dùng một câu `UPDATE ... WHERE id = ? AND drama_id = ?`. Chưa có tập thì `INSERT` tập 1. Không gọi `dramaService.saveEpisodes`.

Khi không truyền tập và phim có nhiều tập, `get_current_project` không đi vào nhánh thất bại trả «Vui lòng chỉ định tập»: liệt kê các tập, `episodeSpecified` là false, không kèm kịch bản và chi tiết phân cảnh. Khi chỉ có một tập hoặc bên gọi đã truyền tập thì `episodeSpecified` là true. `summary` chứa tiêu đề phim. Trường kịch bản đặt tên `script`, cờ cắt bớt là `scriptTruncated`. Tóm tắt phân cảnh lấy `description`, không có thì lấy `image_prompt`, rồi cắt còn 200 ký tự.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-tools.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/tools.mjs backend-node/test/agent-tools.test.js
git commit -m "feat: let the agent read a drama and save one script"
```

### Task 5: Cập nhật nhân vật, bối cảnh, phân cảnh

**Files:**
- Modify: `backend-node/src/mastra/tools.mjs`
- Modify: `backend-node/test/agent-tools.test.js`
- Modify: `backend-node/test/helpers/agentTestDb.js` (bổ sung `episode_characters`)

**Interfaces:**
- Consumes: `assertOwned`, mô-đun chứa `executeSaveEpisodeScript`
- Produces: `executeUpdateCharacter`, `executeUpdateScene`, `executeUpdateStoryboard`

- [ ] **Step 1: Viết test thất bại**

Dữ liệu mẫu đã có `(episodeA1, characterA)` trong `episode_characters`.

Sau `executeUpdateCharacter(db, log, dramaA, episodeA1, { name: 'Người mới' })`: dòng mới thuộc phim A; `(episodeA1, characterA)` vẫn còn; id mới cũng có một dòng liên kết.

Khi `executeUpdateCharacter` cập nhật `characterA` thì chỉ truyền `name: 'Tên mới'`. `name` của dòng đó thay đổi, `image_url` giữ nguyên. Gọi với `characterB` thì `ok === false`, tên của B không đổi.

`executeUpdateScene` với `sceneB` trả thất bại. Khi tạo mới trong phim này thì ghi `location`, không ghi một `image_url` mà test chưa từng truyền vào.

`executeUpdateStoryboard` ghi `imagePrompt: 'đêm mưa'` vào `storyboardA.image_prompt`, không sửa `video_prompt`. Với `storyboardB` trả thất bại.

Khi có nhiều tập và `episodeId` là null, tạo nhân vật mới trả `Vui lòng chỉ định tập`, số dòng `characters` không đổi.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-tools.test.js`

Expected: FAIL, test case mới thất bại, test case của nhiệm vụ 4 vẫn pass.

- [ ] **Step 3: Triển khai ba hàm**

Cập nhật nhân vật gọi `characterLibraryService.updateCharacter`, đối tượng tham số chỉ chứa các trường có giá trị trong `name`, `role`, `appearance`, `personality`, `description`. Tạo mới dùng cùng các cột với câu INSERT đơn của `saveCharacters`, rồi `INSERT OR IGNORE INTO episode_characters`. Không gọi `saveCharacters`.

Cập nhật bối cảnh gọi `sceneService.updateScene` hoặc `createSceneForEpisode`, tham số chỉ có `location`, `time`, `prompt`.

Cập nhật phân cảnh gọi `storyboardService.updateStoryboard`, chỉ truyền `dialogue`, `action`, `description` và `imagePrompt` được ánh xạ thành `image_prompt`.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-tools.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/tools.mjs backend-node/test/agent-tools.test.js backend-node/test/helpers/agentTestDb.js
git commit -m "feat: let the agent edit characters, scenes, and shots"
```

### Task 6: Tác vụ tạo nội dung, tạo ảnh và truy vấn tác vụ

**Files:**
- Modify: `backend-node/src/mastra/tools.mjs`
- Modify: `backend-node/test/agent-tools.test.js`

**Interfaces:**
- Consumes: các hàm thực thi của nhiệm vụ 5
- Produces: `executeGenerateStory`, `executeGenerateCharacters`, `executeGenerateScenes`, `executeGenerateStoryboards`, `executeGenerateImage`, `executeGetTask`

Tên phương thức của đối tượng phụ thuộc:

```js
deps.startStoryGeneration(db, log, { drama_id }) // trả về taskId
deps.generateCharacters(db, cfg, log, { drama_id, episode_id })
deps.extractBackgroundsForEpisode(db, cfg, log, episodeId, undefined, undefined, undefined)
deps.generateStoryboard(db, log, episodeId, undefined, undefined, storyboardCount, undefined, undefined, false, false)
deps.generateCharacterFourViewImage(db, log, cfg, characterId, undefined, undefined)
deps.generateSceneSingleImage(db, log, cfg, sceneId, undefined, undefined)
deps.generateSceneFourViewImage(db, log, cfg, sceneId, undefined, undefined)
deps.updateStoryboard(db, log, id, { image_prompt })
deps.createImage(db, log, { drama_id, storyboard_id, prompt })
```

`deps` mặc định nối các tên này tới `storyGenerationService.startStoryGeneration`, `characterGenerationService.generateCharacters`, `backgroundExtractionService.extractBackgroundsForEpisode`, `episodeStoryboardService.generateStoryboard`, `characterLibraryService.generateCharacterFourViewImage`, hai hàm tạo ảnh của `sceneService`, `storyboardService.updateStoryboard`, `imageService.create`.

- [ ] **Step 1: Viết test thất bại**

Toàn bộ dùng `deps` giả, mỗi phương thức ghi lại tham số và trả `'task-new'` hoặc `{ image_url: '/static/a.png', local_path: 'a.png' }` hoặc `{ task_id: 'task-img' }`.

Assert:

- `executeGenerateStory` được gọi một lần, tham số `drama_id` là số của phim A, kể cả khi input ghi phim B
- Tham số thứ 9, 10 của `executeGenerateStoryboards` là `false, false`, tham số thứ 4, 5 là `undefined`. Không truyền `storyboardCount` thì tham số thứ 6 cũng là `undefined`
- Trong lời gọi character của `executeGenerateImage`, tham số thứ 5, 6 là `undefined`. Trả `{ ok: true, taskId` không tồn tại, `imageUrl: '/static/a.png' }`
- scene với `view: 'four'` thì gọi hàm bốn góc nhìn; mặc định gọi hàm một ảnh
- storyboard với `prompt: 'đêm mưa'` thì `updateStoryboard` trước rồi mới `createImage`. Đối tượng của `createImage` không có `provider`, `apiKey`
- `executeGetTask(db, dramaA, { taskId: 'task-ep' }).ok === true`
- `executeGetTask(db, dramaA, { taskId: 'task-b' }).ok === false`
- Phim A không kèm tập thì `executeGenerateScenes(...).error === 'Vui lòng chỉ định tập'`, dependency giả được gọi 0 lần

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-tools.test.js`

Expected: FAIL

- [ ] **Step 3: Triển khai sáu hàm**

Hàm tạo nội dung chuẩn hoá giá trị trả về của service thành `{ ok: true, taskId, summary }`. Khi service ném lỗi thì trả `{ ok: false, error: err.message }`, không kèm stack trace. Tạo ảnh nhân vật và bối cảnh chờ hàm sẵn có trả về, không tự polling. Kết quả của `createImage` dùng `task_id` làm `taskId`.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-tools.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/tools.mjs backend-node/test/agent-tools.test.js
git commit -m "feat: let the agent start generation and image tasks"
```

### Task 7: Phê duyệt xoá

**Files:**
- Modify: `backend-node/src/mastra/tools.mjs`
- Modify: `backend-node/test/agent-tools.test.js`
- Create: `backend-node/src/mastra/sse.mjs`
- Test: `backend-node/test/agent-routes.test.js` (nhiệm vụ này chỉ đặt test case cho `guardDeleteApproval` và `toAgentSseEvent`)

**Interfaces:**
- Consumes: `assertOwned`
- Produces: `executeDeleteItem`, `deleteItemSpec`, `guardDeleteApproval(db, dramaId, args)`, `toAgentSseEvent`

`guardDeleteApproval` trả `{ action: 'decline', error }` hoặc `{ action: 'ask', type, id, label }`.

- [ ] **Step 1: Viết test thất bại**

- `deleteItemSpec.requireApproval === true`
- `action === 'decline'` với `guardDeleteApproval(db, dramaA, { type: 'character', id: characterB })`
- Sau lời gọi đó `deleted_at` của `characterB` vẫn trống
- `guardDeleteApproval(db, dramaA, { type: 'character', id: characterA }).action === 'ask'`, `label` là tên nhân vật A
- `executeDeleteItem(db, log, dramaA, { type: 'character', id: characterB }).ok === false`, dòng vẫn còn
- Sau khi `executeDeleteItem` xoá `characterA`, `deleted_at` của dòng đó khác trống
- `toAgentSseEvent({ type: 'text-delta', textDelta: 'bạn' })` cho ra `{ type: 'text-delta', text: 'bạn' }`
- `toAgentSseEvent({ type: 'unknown' }) === null`

Cả `textDelta` và `payload.text` đều phải ánh xạ được sang `text`. `result.summary` trong chunk kết quả công cụ ánh xạ vào `summary` của sự kiện.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-tools.test.js test/agent-routes.test.js`

Expected: FAIL

- [ ] **Step 3: Triển khai xoá và ánh xạ SSE**

`executeDeleteItem` `assertOwned` trước, rồi gọi `characterLibraryService.deleteCharacter`, `sceneService.deleteScene` hoặc `storyboardService.deleteStoryboard`. `createTool` dùng `deleteItemSpec.requireApproval`. Nhiệm vụ này có thể export spec trước, đến nhiệm vụ 8 mới bọc vào Agent.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-tools.test.js test/agent-routes.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-node/src/mastra/tools.mjs backend-node/src/mastra/sse.mjs backend-node/test/agent-tools.test.js backend-node/test/agent-routes.test.js
git commit -m "feat: require approval before the agent deletes"
```

### Task 8: Khởi động Agent và cung cấp API

**Files:**
- Create: `backend-node/src/mastra/index.mjs`
- Create: `backend-node/src/routes/agent.js`
- Create: `backend-node/skills/short-drama/SKILL.md`
- Modify: `backend-node/src/response.js`
- Modify: `backend-node/src/routes/index.js`
- Modify: `backend-node/src/server.js`
- Modify: `desktop/main.js`
- Modify: `desktop/scripts/copy-backend.js`
- Modify: `backend-node/package.json`
- Modify: `desktop/package.json`
- Modify: `backend-node/test/agent-routes.test.js`

**Interfaces:**
- Consumes: toàn bộ export của nhiệm vụ 2 đến 7
- Produces: `initAgent`, `isAgentReady`, `streamChat`, `resumeApproval`, `getHistory`, `createAgentHandlers`, `serviceUnavailable`

- [ ] **Step 1: Viết test thất bại**

Gọi `createAgentHandlers` với `runtime` giả, `res` mock ghi lại `status` và `json`:

- Khi `ready: false`, chat trả 503, message là `Trợ lý chưa sẵn sàng`
- Phim không tồn tại thì 400, message là `Dự án không tồn tại`
- Trên DB khiến `resolveTextModel` thất bại, khi ready là true thì 400, message là `Vui lòng thêm mô hình văn bản trong Cấu hình AI trước`
- Bản giả của `resumeApproval` không được gọi khi `runId` không thuộc luồng của yêu cầu này (bắt đầu bằng `drama-1`). Yêu cầu `dramaId: 1`, `runId: 'other-run'` trả 404
- `pendingApprovals` do bản giả `getHistory` trả về được đặt nguyên vào data của `response.success`

Tệp skill tích hợp chứa phần mở đầu `name: short-drama`, phần thân chứa tên 12 công cụ, và chứa câu: `Không có công cụ xuất video, nhập xuất, đạo cụ, tạo mới hay xoá cả bộ phim`.

`dirsToCopy` trong `copy-backend.js` chứa `'skills'`.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agent-routes.test.js`

Expected: FAIL

- [ ] **Step 3: Cài dependency và triển khai khởi động cùng route**

Cài `@mastra/core`, `@mastra/memory`, `@mastra/libsql`, `zod` trong `backend-node`. Ghi nguyên phiên bản cài được vào `dependencies` của `desktop/package.json`. Nếu trong `desktop/node_modules` xuất hiện tệp `.node` của `@libsql` thì thêm đường dẫn gói đó vào `asarUnpack`, cạnh `better-sqlite3`.

`initAgent` tạo `data/skills` và `data`. URL tệp của Memory trỏ tới `path.join(process.cwd(), 'data', 'agent.db')`. `skills` của Agent dùng `listSkillDirectories`, `builtinDir` phân giải từ `import.meta.url` tới `../../skills/short-drama`. Danh sách trả về không thêm `openclaw-skill`. Hàm `model` mỗi lần gọi `resolveTextModel(db)`.

Khi `initAgent` ném lỗi thì bắt lại, ghi log, `isAgentReady()` là false.

`streamChat` không đặt trạng thái HTTP trước khi ghi SSE; route lo phần 400 và 503. Chunk phê duyệt trong luồng đi qua `guardDeleteApproval` trước: `decline` thì gọi `declineToolCall` của Mastra và `writeEvent` một `tool-result` thất bại; `ask` thì `writeEvent` sự kiện `tool-call-approval` theo đặc tả. Kết thúc thì ghi `{ type: 'done' }`.

`resumeApproval` chỉ chấp nhận khi `runId` được `getHistory` hoặc suspended run của Mastra chứng minh là thuộc `dramaThreadId(dramaId)`, nếu không route trả 404. Cho phép đi qua `approveToolCall`, từ chối đi qua `declineToolCall`.

`server.js` đổi sang khởi động bất đồng bộ: `const { app, config, db } = createApp()`, `await initAgent({ db, log: logger })`, rồi `listen`. `startBackend` trong `desktop/main.js` cũng `await initAgent` trước `createServer`. Khởi tạo thất bại không `process.exit`.

`setupRouter` đăng ký trước khi trả về:

```js
r.post('/agent/chat', handlers.chat)
r.post('/agent/approve', handlers.approve)
r.post('/agent/decline', handlers.decline)
r.get('/agent/history', handlers.history)
```

`serviceUnavailable` dùng `error(res, 503, 'SERVICE_UNAVAILABLE', message)`.

12 hàm thực thi được bọc thành `createTool`. Ngoài `delete_item` thì không đặt `requireApproval`. `inputSchema` của công cụ không chứa `dramaId` và `episodeId`.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agent-context.test.js test/agent-model-skills.test.js test/agent-tools.test.js test/agent-routes.test.js`

Expected: PASS

- [ ] **Step 5: Commit**

Chỉ thêm các tệp của nhiệm vụ này và hai lockfile. Không thêm thay đổi trong thư mục làm việc không liên quan tới trợ lý.

```bash
git add backend-node/src/mastra/index.mjs backend-node/src/routes/agent.js backend-node/src/routes/index.js backend-node/src/response.js backend-node/src/server.js backend-node/skills/short-drama/SKILL.md backend-node/package.json backend-node/package-lock.json backend-node/test/agent-routes.test.js desktop/main.js desktop/scripts/copy-backend.js desktop/package.json desktop/package-lock.json
git commit -m "feat: stream the drama agent from the existing API"
```

### Task 9: Ngăn kéo trợ lý

**Files:**
- Create: `frontweb/src/stores/agentContext.js`
- Create: `frontweb/src/utils/agentStream.js`
- Create: `frontweb/src/api/agent.js`
- Create: `frontweb/src/components/AgentDrawer.vue`
- Modify: `frontweb/src/App.vue`
- Modify: `frontweb/src/views/FilmCreate.vue`
- Modify: `frontweb/src/views/DramaCanvas.vue`
- Modify: `frontweb/src/views/DramaDetail.vue`
- Test: `frontweb/test/agentStream.test.js`

**Interfaces:**
- Consumes: bốn API và các sự kiện SSE của nhiệm vụ 8
- Produces: `parseSseBlock`, `useAgentContextStore`, `AgentDrawer`

- [ ] **Step 1: Viết test thất bại**

`parseSseBlock('data: {"type":"text-delta","text":"bạn"}')` trả về đối tượng đó. Dòng trống trả null. JSON hỏng như `data: {` trả null, không ném lỗi. Cả sáu loại `type` (gồm `done` và `error`) đều trả nguyên.

- [ ] **Step 2: Chạy test để xác nhận thất bại**

Run: `node --test test/agentStream.test.js` (thư mục làm việc `frontweb`)

Expected: FAIL

- [ ] **Step 3: Triển khai ngăn kéo và nối vào các trang**

Id của `useAgentContextStore` là `agentContext`, state chỉ có `episodeId`, actions là `setEpisodeId` và `clear`.

`FilmCreate.vue` theo dõi id của `useFilmStore().currentEpisode` và ghi vào `setEpisodeId`; `onBeforeUnmount` gọi `clear`. `DramaCanvas.vue` làm tương tự với `filterEpisodeId`. `DramaDetail.vue` khi vào trang không tự ghi. Ngăn kéo ở trang tập hiển thị thêm danh sách thả xuống «Tập hiện tại», tuỳ chọn lấy từ `episodes` (id, số thứ tự, tiêu đề) của API chi tiết phim sẵn có. Người dùng chọn thì `setEpisodeId`, chưa chọn thì là null. Trang sản xuất và trang canvas không hiện danh sách này.

`App.vue` mount `AgentDrawer`. Khi tên route là `drama-detail`, `film`, `film-canvas` thì hiện nút «Trợ lý» ở góc dưới bên phải, còn lại không hiện. Ngăn kéo rộng 400px.

`api/agent.js` export `chat` (POST, `responseType: 'stream'` hoặc fetch đọc body), `approve`, `decline`, `history`. Đường dẫn là `/agent/chat`, `/agent/approve`, `/agent/decline`, `/agent/history`, đi qua tiền tố `/api/v1` của `request` sẵn có. Nếu `axios` đọc luồng chat không tiện thì riêng lời gọi này dùng `fetch`, ba lời gọi còn lại dùng `request`.

Khi ngăn kéo mở thì gọi history, hiển thị `messages` và `pendingApprovals`. Thẻ phê duyệt hiển thị `label`, nút «Cho phép» và «Từ chối». Khi `tool-result.ok === true` và công cụ không phải `get_current_project`, `get_task` thì `window.dispatchEvent(new CustomEvent('lmd-agent-changed', { detail: { dramaId } }))`.

Ba trang lắng nghe sự kiện này, khi `detail.dramaId` bằng phim hiện tại: `DramaDetail` gọi `loadDrama`, `loadCharList`, `loadSceneList`; `FilmCreate` gọi `loadDrama`; `DramaCanvas` gọi `loadDrama(true)`.

`taskId` trong `tool-result` hoặc đối tượng tác vụ về sau được truy vấn bằng `taskAPI.get` mỗi 3 giây cho đến `completed` hoặc `failed`, rồi ghi trạng thái vào đúng dòng công cụ đó. Dừng bộ đếm thời gian khi component bị gỡ. `imageUrl` hoặc `localPath` hiển thị ảnh thu nhỏ theo cách dùng địa chỉ tĩnh sẵn có.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `node --test test/agentStream.test.js`

Expected: PASS

Sau đó chạy bốn test của nhiệm vụ 8 trong `backend-node`, Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontweb/src/stores/agentContext.js frontweb/src/utils/agentStream.js frontweb/src/api/agent.js frontweb/src/components/AgentDrawer.vue frontweb/src/App.vue frontweb/src/views/FilmCreate.vue frontweb/src/views/DramaCanvas.vue frontweb/src/views/DramaDetail.vue frontweb/test/agentStream.test.js
git commit -m "feat: add the drama assistant drawer"
```

### Task 10: Ghi chép kiểm thử tay bản desktop

**Files:**
- Không có mã mới. Mục này chỉ thực hiện sau khi cả nhiệm vụ 1 và nhiệm vụ 9 hoàn thành.

**Interfaces:**
- Consumes: ứng dụng Electron khởi động được và ngăn kéo

- [ ] **Step 1: Khởi động bản desktop**

Chạy `npm start` trong `desktop/`. Cửa sổ mở ra, danh sách dự án thấy được các dự án cũ.

- [ ] **Step 2: Chạy ba đoạn hội thoại**

Mở một bộ phim. Bấm «Trợ lý», gửi «xem qua dự án này», câu trả lời có tiêu đề phim. Sau đó bảo trợ lý xoá một nhân vật thử: thẻ dừng lại chờ; bấm «Từ chối» thì nhân vật vẫn còn; yêu cầu xoá lần nữa và bấm «Cho phép» thì nhân vật biến mất, danh sách trang hiện tại được làm mới.

- [ ] **Step 3: Xác nhận lỗi không ảnh hưởng chức năng cũ**

Nếu máy không có model văn bản, gửi tin nhắn sẽ thấy `Vui lòng thêm mô hình văn bản trong Cấu hình AI trước`, trang dự án vẫn mở được. Không biến lần kiểm thử tay này thành test tự động, cũng không gọi API tạo ảnh thật chỉ để kiểm thử tay, trừ khi người thao tác muốn tự bấm một lần.
