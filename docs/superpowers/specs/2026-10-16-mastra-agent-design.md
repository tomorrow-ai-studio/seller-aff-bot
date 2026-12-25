# Thiết kế trợ lý phim ngắn Mastra chạy trong tiến trình

Ngày: 2026-10-16  
Trạng thái: đã chốt (chờ triển khai)

## Bối cảnh

LocalMiniDrama đã làm được kịch bản, nhân vật, bối cảnh, phân cảnh và tạo ảnh ngay trên giao diện. Người dùng muốn hoàn thành các thao tác này bằng hội thoại trong ứng dụng, và để trợ lý đọc skill tích hợp cùng `SKILL.md` do người dùng tự đặt vào.

Bản desktop hiện `require` backend vào tiến trình chính của Electron 28. Tiến trình này là Node 18 + CommonJS. Mastra cần Node.js 22.13 trở lên và dùng ESM. Node trên máy phát triển là 22.15, backend khi phát triển nạp được Mastra; Electron 28 sau khi đóng gói thì không.

## Tóm tắt quyết định

| Quyết định | Lựa chọn |
|------|------|
| Nơi chạy | Express sẵn có trong tiến trình chính Electron, không mở tiến trình khác |
| Electron | 28 → 44 (Node 24). Đích của bộ cài vẫn là Windows x64, không đóng gói ia32 |
| Công cụ đóng gói | `electron-builder` 24 → 27 |
| Cách nạp Mastra | backend giữ CommonJS, Mastra đặt trong `.mjs`, nạp bằng `import()` |
| HTTP | chỉ thêm API trợ lý của riêng mình. Không mount toàn bộ `/api` của Mastra |
| Phạm vi thao tác | một bộ phim đang mở: kịch bản, nhân vật, bối cảnh, phân cảnh, tạo ảnh |
| Xoá | `delete_item` có `requireApproval`, chỉ thực thi sau khi bấm cho phép trong hội thoại |
| Model | mục mặc định có `service_type = text` trong cấu hình AI |
| Tạo ảnh | dịch vụ ảnh và cấu hình model ảnh sẵn có. Trợ lý không kết nối riêng nhà cung cấp tạo ảnh khác |
| Skill | tích hợp sẵn một skill phim ngắn, cộng thêm skill người dùng trong `data/skills/` |
| Hội thoại | mỗi bộ phim một luồng. Kho bộ nhớ dùng tệp riêng `data/agent.db` |

Không làm: tạo video, ghép video, nhập xuất, đạo cụ, tạo hoặc xoá cả bộ phim, giao `openclaw-skill/` cho trợ lý này, mở shell hoặc đọc ghi tệp toàn ổ đĩa cho trợ lý.

## Cấu trúc vận hành

```
Tiến trình chính Electron 44
  require(backend-node/src/app.js)     CommonJS, nghiệp vụ hiện có
  await initAgent(app, db, log, cfg)   thất bại chỉ đánh dấu trợ lý không dùng được
  listen 127.0.0.1

initAgent
  import('./mastra/index.mjs')
    Agent drama-assistant
      model ← cấu hình văn bản mặc định
      tools ← service hiện có
      skills ← thư mục tích hợp + data/skills
      memory ← data/agent.db
```

`createApp()` giữ nguyên đồng bộ. `desktop/main.js` và `backend-node/src/server.js` `await initAgent(...)` trước khi `listen`. Khi khởi tạo ném lỗi thì ghi log, tiến trình vẫn khởi động tiếp. Lúc đó `GET /health`, dự án và canvas vẫn dùng được; API trợ lý trả về 503, phần nội dung nói rõ trợ lý chưa sẵn sàng.

Mô-đun:

| Đường dẫn | Trách nhiệm |
|------|------|
| `backend-node/src/mastra/index.mjs` | tạo Mastra, Agent, Memory; export `streamChat`, `approve`, `decline`, `getHistory`, `listPendingApprovals` |
| `backend-node/src/mastra/tools.mjs` | 12 công cụ |
| `backend-node/src/mastra/context.mjs` | lấy bộ phim và tập hiện tại từ `requestContext`, kiểm tra quyền sở hữu |
| `backend-node/src/routes/agent.js` | route CommonJS, chuyển luồng Mastra thành SSE |
| `backend-node/skills/short-drama/SKILL.md` | skill tích hợp |
| `frontweb/src/components/AgentDrawer.vue` | ngăn kéo |
| `frontweb/src/api/agent.js` | hội thoại, phê duyệt, lịch sử |
| `frontweb/src/stores/agentContext.js` | id tập hiện tại |

`data/skills` và `data/agent.db` đều tính theo thư mục làm việc hiện tại của tiến trình. Khi phát triển, thư mục làm việc là `backend-node/`. Sau khi đóng gói, `desktop/main.js` `chdir` vào thư mục backend trong dữ liệu người dùng, nên skill của người dùng nằm ở `data/skills/` trong thư mục đó. Tạo thư mục này khi khởi động.

Nếu `@mastra/libsql` có mô-đun native thì đưa vào `asarUnpack` theo cách của `better-sqlite3`, và biên dịch lại bằng `electron-builder install-app-deps` sẵn có. Khi mô-đun native nạp thất bại thì xử lý như khởi tạo thất bại ở trên, không để cả ứng dụng thoát.

Nâng cấp Electron đồng thời biên dịch lại `better-sqlite3` và `sharp`. Kiểm tra đầu tiên sau nâng cấp: cửa sổ mở được, `/health` bình thường, danh sách dự án cũ và một ảnh có sẵn vẫn hiển thị.

## Ranh giới bộ phim hiện tại

`requestContext` của mỗi lần hội thoại chỉ gồm `dramaId` do route truyền vào và `episodeId` tuỳ chọn. Id phim và id tập chỉ lấy từ đây. Id phim, id tập mà model viết trong tham số công cụ đều bị bỏ qua.

Quy tắc sở hữu:

- Khi `episodeId` có giá trị thì phải thuộc bộ phim này, nếu không API trả 400.
- Công cụ cần một tập mà yêu cầu không kèm `episodeId`: phim chỉ có một tập thì dùng tập đó; chưa có tập thì trả «Bộ phim này chưa có tập nào»; nhiều hơn một tập thì trả «Vui lòng chỉ định tập nào», không đoán.
- Nhân vật, bối cảnh, phân cảnh, tác vụ trước khi sửa hoặc đọc phải truy được về bộ phim này. Không khớp thì trả `{ ok: false, error }`, không ghi database.

`async_tasks.resource_id` mà `get_task` cho phép: bằng `dramaId` hiện tại, hoặc bằng id của một tập trong phim này. Resource id của tạo cốt truyện và tạo nhân vật là id phim; của trích xuất bối cảnh và tạo phân cảnh là id tập.

## Công cụ

Khi công cụ thực thi thất bại thì trả `{ ok: false, error: "lý do bằng tiếng Việt" }`, không đưa stack trace cho model. Khi thành công trả `{ ok: true, ... }`, chỉ gồm id, tên, trạng thái, mã tác vụ, địa chỉ ảnh. Lời gọi đã có tác vụ bất đồng bộ thì trả mã tác vụ ngay, công cụ không tự polling.

| Công cụ | Lời gọi | Ghi chú |
|------|------|------|
| `get_current_project` | `dramaService.getDrama`, danh sách tập, nhân vật, bối cảnh, phân cảnh tập hiện tại | xem giới hạn tóm tắt bên dưới |
| `generate_story` | `storyGenerationService.startStoryGeneration` | trả mã tác vụ đã có hoặc mới tạo |
| `save_episode_script` | cập nhật một dòng `episodes.script_content` | xem bên dưới, cấm đi qua `saveEpisodes` |
| `generate_characters` | `characterGenerationService.generateCharacters` | trả mã tác vụ |
| `update_character` | chèn một bản ghi hoặc `characterLibraryService.updateCharacter` | xem bên dưới, cấm đi qua `saveCharacters` vì sẽ ghi lại `episode_characters` |
| `generate_scenes` | `backgroundExtractionService.extractBackgroundsForEpisode` | trả mã tác vụ. Tập chưa có kịch bản thì trả lỗi |
| `update_scene` | `sceneService.createScene` / `createSceneForEpisode` / `updateScene` | chỉ ghi `location`, `time`, `prompt` |
| `generate_storyboards` | `episodeStoryboardService.generateStoryboard` | không truyền `model`, `style`, dùng metadata của dự án. `includeNarration = false`, `universalOmni = false`. Chỉ truyền `storyboardCount` khi người dùng chỉ định số cảnh |
| `update_storyboard` | `storyboardService.updateStoryboard` | chỉ sửa lời thoại, hành động, mô tả khung hình và prompt tạo ảnh |
| `generate_image` | xem ba loại bên dưới | không nhận provider, apiKey |
| `get_task` | `taskService.getTask` | kiểm tra quyền sở hữu trước |
| `delete_item` | hàm xoá tương ứng sẵn có | `requireApproval: true` |

Kích thước kết quả của `get_current_project`:

- Phim: tiêu đề, phong cách, tỉ lệ.
- Tập: id, số thứ tự, tiêu đề. Tập hiện tại kèm thêm kịch bản, quá 12000 ký tự thì cắt và ghi chú.
- Nhân vật: id, tên, thân phận, đã có ảnh chưa.
- Bối cảnh: id, `location`, đã có ảnh chưa.
- Phân cảnh tập hiện tại: id, số cảnh, tóm tắt khung hình tối đa 200 ký tự, đã có ảnh chưa.

`save_episode_script` chỉ chạy một câu `UPDATE episodes SET title, script_content, description WHERE id = ? AND drama_id = ?`. Khi chưa có tập nào thì chèn tập 1, không gọi `dramaService.saveEpisodes`. Hàm đó sẽ xoá mềm các tập khác không được gửi trong lần này.

`update_character` khi cập nhật chỉ gửi tên, thân phận, ngoại hình, tính cách, tiểu sử. Không đổi `image_url`, `local_path`, các trường tài nguyên. Khi tạo mới thì chèn một dòng theo các trường của câu `INSERT` đơn trong `saveCharacters`; nếu có tập hiện tại thì dùng `INSERT OR IGNORE` ghi vào `episode_characters`. Không xoá liên kết nhân vật đã có của tập đó.

`generate_image`:

| `type` | Hành vi |
|--------|------|
| `character` | `characterLibraryService.generateCharacterFourViewImage`, giống chức năng «tạo ảnh nhân vật» hiện có. Chờ hàm trả về rồi đưa địa chỉ ảnh vào kết quả |
| `scene` | tham số `view` là `single` (mặc định) hoặc `four`. Gọi tương ứng `sceneService.generateSceneSingleImage`, `generateSceneFourViewImage` |
| `storyboard` | tham số có thể kèm `prompt`. Nếu có thì trước tiên dùng `updateStoryboard` ghi prompt tạo ảnh của cảnh đó. Sau đó `imageService.create`, chỉ truyền `drama_id`, `storyboard_id` và prompt này. Trả mã tác vụ |

Tham số của `delete_item` chỉ có `type` (`character`, `scene`, `storyboard`) và `id`. Mastra phát yêu cầu phê duyệt trước `execute`. Khi chuyển sang SSE, trước hết tra id này theo phim hiện tại: không thuộc phim hiện tại thì `declineToolCall` ngay và gửi `tool-result` thất bại, không bật thẻ. Thuộc phim hiện tại mới gửi `tool-call-approval`, `label` dùng tên nhân vật, `location` của bối cảnh hoặc số cảnh của phân cảnh. Sau khi người dùng cho phép, `execute` kiểm tra quyền sở hữu lần nữa rồi gọi tương ứng `characterLibraryService.deleteCharacter`, `sceneService.deleteScene`, `storyboardService.deleteStoryboard`.

## Skill

Thư mục tích hợp là `backend-node/skills/short-drama/`, chỉ có một `SKILL.md`. Tệp viết phần mở đầu (`name`, `description`) theo quy cách Agent Skills, phần thân hướng dẫn trợ lý khi nào gọi các công cụ trên. Ghi rõ: chỉ thao tác được bộ phim hiện tại; không có công cụ tạo video, nhập xuất, đạo cụ, tạo hoặc xoá cả bộ phim; nếu skill người dùng yêu cầu những việc này thì nói là không làm được. Xoá bắt buộc đi qua phê duyệt, không được dùng việc xoá trắng trường để thay cho xoá.

Skill người dùng là `data/skills/<tên thư mục>/SKILL.md`. Khi nạp thì kiểm tra bằng hàm xác thực của Mastra; tệp không hợp lệ thì bỏ qua và ghi log, không để hội thoại thất bại. Skill người dùng chỉ là hướng dẫn, không đăng ký công cụ mới.

Do đó trợ lý có sẵn `skill`, `skill_read`, `skill_search`. `openclaw-skill/` giữ nguyên, dành cho OpenClaw bên ngoài, không đưa vào danh sách `skills` của Agent này.

## Model và bộ nhớ

Mỗi yêu cầu đọc cấu hình trong `ai_service_configs` có `service_type = text`, `is_default = 1`, chưa bị xoá và đang bật. Có nhiều mục thì lấy mục đầu theo `priority` giảm dần, `id` tăng dần. Không có mục nào thì `POST /agent/chat` trả 400, nhắc vào cấu hình AI thêm model văn bản trước.

Đối tượng model truyền cho Mastra:

- `id`: `custom/` cộng tên model trong cấu hình
- `url`: `base_url` của cấu hình đó, bỏ dấu gạch chéo cuối. Không nối `endpoint`, cũng không nối `/chat/completions`
- `apiKey`: khoá của cấu hình đó
- `api`:`chat`

Mỗi bộ phim một luồng, `threadId` và `resourceId` đều là `drama-<id>`. Bộ nhớ lưu trong `data/agent.db`. Lượt chạy đang chờ phê duyệt cũng ghi ở đây, sau khi tải lại ngăn kéo có thể dùng `listSuspendedRuns` để hiện lại các lệnh xoá chưa xác nhận.

## API

Tất cả nằm dưới `/api/v1` sẵn có.

### `POST /api/v1/agent/chat`

Body: `{ message: string, dramaId: number, episodeId?: number }`.

Phản hồi là `text/event-stream`. Mỗi dòng `data: {JSON}\n\n`. Tên sự kiện nằm trong `type` của JSON:

| type | Trường |
|------|------|
| `text-delta` | `text` |
| `tool-call` | `toolName` |
| `tool-result` | `toolName`, `ok`, `summary` |
| `tool-call-approval` | `runId`, `toolCallId`, `toolName`, `type`, `id`, `label` |
| `error` | `message` |
| `done` | không có |

Route chuyển luồng của Mastra thành bảng trên, frontend không phân tích chunk gốc của Mastra.

### `POST /api/v1/agent/approve` và `POST /api/v1/agent/decline`

Body: `{ dramaId, runId, toolCallId }`. `runId` phải thuộc luồng của bộ phim này, nếu không trả 404. Cho phép thì gọi `approveToolCall`, từ chối thì gọi `declineToolCall`. Luồng tạo ra tiếp theo dùng cùng bộ sự kiện SSE.

### `GET /api/v1/agent/history?dramaId=`

Trả về danh sách tin nhắn của bộ phim và các phê duyệt đang chờ (`runId`, `toolCallId`, loại, id, tên hiển thị của đối tượng cần xoá).

## Giao diện

`App.vue` mount `AgentDrawer`. Chỉ hiện nút «Trợ lý» ở góc dưới bên phải tại `/drama/:id`, `/film/:id`, `/film/:id/canvas`. `dramaId` lấy từ tham số route. Trang sản xuất và trang canvas ghi `agentContext.episodeId` vào Pinia store khi đổi tập hiện tại, và xoá khi rời hai trang này. Ngăn kéo gửi kèm `episodeId` này. Trang quản lý tập không ghi giá trị này.

Ngăn kéo rộng 400px, nội dung gồm danh sách tin nhắn, ô nhập và dòng trạng thái công cụ. Sự kiện xoá hiển thị thành thẻ: loại đối tượng, tên, cho phép, từ chối. Địa chỉ ảnh cục bộ trong kết quả tạo ảnh hiển thị thành ảnh thu nhỏ. `task_id` trong kết quả được polling bằng API tác vụ sẵn có, xong thì bổ sung một câu kết quả ngay dưới trạng thái công cụ đó.

Sau thao tác ghi thành công, ngăn kéo phát `lmd-agent-changed` kèm `dramaId`. Trang tập, trang sản xuất, trang canvas lắng nghe và tải lại dữ liệu hiện tại.

## Lỗi

| Tình huống | Hành vi |
|------|------|
| Chưa cấu hình model văn bản | 400, nhắc vào cấu hình AI |
| Phim không tồn tại, hoặc tập không thuộc phim | 400 |
| Trợ lý khởi tạo thất bại | API trợ lý trả 503, chức năng khác hoạt động bình thường |
| Công cụ lỗi nghiệp vụ | `tool-result` của SSE báo thất bại, model dùng lý do trả về để giải thích cho người dùng |
| Skill người dùng không hợp lệ | bỏ qua tệp đó |
| Người dùng từ chối xoá | `declineToolCall`, trợ lý báo là chưa xoá |

## Kiểm thử

Không gọi nhà cung cấp model thật.

`backend-node/test/agent-tools.test.js`:

- Id phim mà công cụ nhận được đến từ ngữ cảnh. Nếu model viết id phim khác vào tham số thì việc ghi vẫn chỉ diễn ra ở phim trong ngữ cảnh.
- Cập nhật, xoá, truy vấn nhân vật, bối cảnh, phân cảnh, mã tác vụ của phim khác trả thất bại và database không đổi.
- Định nghĩa `delete_item` có `requireApproval: true`.
- Sau khi `save_episode_script` cập nhật một tập, các tập khác của phim vẫn còn.
- Sau khi `update_character` thêm một nhân vật vào tập hiện tại, liên kết nhân vật cũ của tập vẫn còn.
- `SKILL.md` người dùng không hợp lệ bị bỏ qua, thư mục hợp lệ vẫn xuất hiện trong danh sách skill.
- Khi không có cấu hình văn bản mặc định, API chat trả 400.

Kiểm thử tay bản desktop: cửa sổ mở được sau nâng cấp; trong một bộ phim gửi «xem qua dự án này»; khi xoá một nhân vật thẻ dừng lại chờ, từ chối thì nhân vật vẫn còn, cho phép thì nhân vật biến mất và danh sách trang hiện tại được làm mới.

## Thứ tự triển khai

1. Nâng Electron 44 và electron-builder 27, xác nhận cửa sổ, database và ảnh cũ vẫn dùng được.
2. Tích hợp Mastra, bộ nhớ, skill tích hợp, API chat và lịch sử. Công cụ trước mắt chỉ làm `get_current_project`.
3. Bổ sung các công cụ còn lại và phê duyệt xoá.
4. Làm ngăn kéo, trạng thái tác vụ và làm mới qua `lmd-agent-changed`.
