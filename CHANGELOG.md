# Changelog

Những thay đổi quan trọng của mọi phiên bản được ghi trong tệp này, định dạng tham khảo [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/).

**Kho mã nguồn chính thức:**
[![GitHub](https://img.shields.io/badge/GitHub-mrbipss%2FLocalMiniDrama-181717?logo=github)](https://github.com/mrbipss/LocalMiniDrama)

---

## [1.2.10] - 2026-11-22

### Thêm mới

- **Canvas tự do**: sửa / lưu / tạo / xoá ngay dưới node, có trạng thái đang tải khi tạo; video hỗ trợ nhiều ảnh tham chiếu thượng nguồn (tối đa 9 ảnh)

### Sửa lỗi

- **xAI Grok Imagine**: `size` được ánh xạ theo chuẩn chính thức thành `848x480` / `1280x720`…, không còn truyền nhầm `480P`
- **Tải video thành phẩm Seedance2 giá rẻ**: tải có xác thực được thêm thử lại và phương án dự phòng bằng fetch, đồng thời ghi đúng `provider` theo model

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md`, `index.html` và README các gói con được đồng bộ lên **v1.2.10**
- **version** ở cấp cao nhất trong `package.json` và tệp lock của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.10**

---

## [1.2.9] - 2026-10-16

### Thêm mới

- **Trợ lý trong phim**: trang tập phim, trang sản xuất và trang canvas có khung trò chuyện ở góc dưới bên phải để thao tác trên phim ngắn hiện tại, gồm xem dự án, viết kịch bản, sửa nhân vật / bối cảnh / phân cảnh và tạo ảnh; thao tác xoá cần người dùng xác nhận. Có sẵn kỹ năng làm phim ngắn, cũng có thể bổ sung chỉ dẫn trong `skills/<tên>/SKILL.md` ở thư mục dữ liệu

### Cải tiến

- **Môi trường chạy desktop**: nâng Electron lên 44 để chạy được trợ lý bên trong bản cài đặt

### Sửa lỗi

- **Model văn bản của trợ lý**: khi trường model trong Cấu hình AI chứa nhiều model, chỉ gửi model mặc định, không còn coi cả danh sách JSON là tên model

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md`, `index.html` và README các gói con được đồng bộ lên **v1.2.9**
- **version** ở cấp cao nhất trong `package.json` và tệp lock của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.9**

---

## [1.2.8] - 2026-07-01

### Thêm mới

- **Tích hợp Agnes AI**: thêm giao thức API `agnes` và cấu hình sẵn cho nhà cung cấp, hỗ trợ văn bản (`agnes-2.0-flash`), ảnh (`agnes-image-2.1-flash`), video (`agnes-video-v2.0`); trang Cấu hình AI có nút «Cấu hình nhanh Agnes», một Key dùng cho cả ba loại dịch vụ văn bản / ảnh / video
- **Nâng cấp mạnh chế độ canvas**:
  - **Node kịch bản**: xem trước và sửa kịch bản ngay trên canvas, hỗ trợ AI tạo truyện và trích xuất nhân vật / bối cảnh / đạo cụ
  - **Menu chuột phải / thanh công cụ nổi / hộp thoại tạo mới**: tạo phân cảnh, tập, nhân vật, bối cảnh, đạo cụ ngay trên canvas
  - **Bảng thao tác trong node**: hoàn thiện bảng của node tài nguyên, node phân cảnh và node media; lớp phủ trạng thái trên node hiển thị tiến độ tạo theo thời gian thực
  - **Composable tạo cả tập**: `useCanvasEpisodeGenerate` hỗ trợ kích hoạt hàng loạt việc tạo nhân vật / bối cảnh / đạo cụ / ảnh phân cảnh / video ngay trên canvas
  - **CRUD trên canvas**: `useCanvasCrud` hỗ trợ tạo, xoá đối tượng ngay trên canvas, không cần quay lại trang danh sách
- **Cấu hình thư viện tài sản riêng ModelArk**: thêm loại dịch vụ `model_ark_asset` và `modelArkAssetConfigService`, trang Cấu hình AI quản lý được thư viện tài sản riêng của BytePlus ModelArk / Volcengine Ark (nhiều cách xác thực: ký AK/SK / Bearer, tạo và quản lý nhóm tài sản); xác thực SD2 cho nhân vật ưu tiên dùng xác thực nhân vật Jimeng 2, chưa cấu hình thì chuyển sang đây
- **Cho cấu hình dịch vụ lưu ảnh**: `image_proxy` trong `config.yaml` hỗ trợ tuỳ chỉnh `upload_url`, `upload_timeout_seconds` (mặc định **180 giây**), `upload_max_attempts`; không còn gắn cứng địa chỉ tải lên và thời gian chờ
- **Bổ sung ảnh thu nhỏ phong cách**: thêm ảnh xem trước cho 8 phong cách như quốc phong, tiên hiệp, truyện tranh Hàn, ngôn tình đô thị… (`public/style-thumbs/`)

### Cải tiến

- **Tăng cường xác thực Seedance 2.0**: tái cấu trúc quy trình xác thực SD2 cho nhân vật, hỗ trợ nối với thư viện tài sản ModelArk, tái sử dụng URL đã lưu đệm trên dịch vụ lưu ảnh và tải lại khi hết hiệu lực; bảng cấu hình `Sd2AssetManagement` bổ sung giải thích về cách xác thực, chế độ đường dẫn, tên dự án…
- **Kiểm tra bộ đệm ảnh**: `getProxyCacheValidated` kiểm tra xem máy chủ từ xa còn truy cập được không trước khi dùng URL đã lưu đệm, gặp 404 / hết thời gian chờ thì xoá bộ đệm và tải lên lại
- **Cải thiện prompt**: tinh chỉnh prompt ở nhiều nơi như `promptI18n.js`, `framePromptService.js`, `storyGenerationService.js`, nâng chất lượng tạo kịch bản / phân cảnh
- **Dịch vụ tác vụ**: thêm `taskService` và route `/api/task`, thống nhất việc truy vấn trạng thái tác vụ bất đồng bộ

### Sửa lỗi

- **Giới hạn số ảnh phân cảnh**: sửa lỗi giới hạn số lượng không có tác dụng khi tạo ảnh phân cảnh

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md`, `index.html` và README các gói con được đồng bộ lên **v1.2.8**
- **version** ở cấp cao nhất trong `package.json` và tệp lock của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.8**

---

## [1.2.7] - 2026-06-02

### Thêm mới

- **Nối khung cuối**: nút «Nối khung cuối» ở khu video phân cảnh; `tailFrameLinkService` phía backend dùng **ffmpeg** trích khung cuối của video đã hoàn thành ở phân cảnh hiện tại, ghi vào `image_generations` và đặt làm **khung đầu của phân cảnh kế tiếp** (`first_frame_image_id` / `image_url` / `local_path`), giúp hình ảnh giữa các phân cảnh liền mạch
- **Gắn riêng khung đầu / khung cuối cho phân cảnh**: `storyboardFrameBinding` ghi khung cuối vào các trường `last_frame_*`, tránh để ảnh khung cuối làm lẫn ảnh chính hay lịch sử của phân cảnh; hỗ trợ chuẩn hoá các bí danh như `storyboard_first` / `storyboard_last`
- **Xuất bảng phân cảnh**: trang sản xuất xuất phân cảnh của tập hiện tại thành **bảng HTML** chỉ với một cú nhấp (`exportStoryboardSheet`), gồm các cột số cảnh, cỡ cảnh, chuyển động máy, bối cảnh / nhân vật / đạo cụ, lời thoại, lời dẫn, prompt, đoạn mô tả toàn năng…, tiện rà soát và cộng tác bên ngoài
- **Thống nhất tiến độ tác vụ tạo**: thêm `generationTaskStore` và `useGenerationTaskSync`; các tác vụ bất đồng bộ như nhân vật / bối cảnh / đạo cụ / ảnh phân cảnh (gồm khung đầu, khung cuối) / video phân cảnh / dây chuyền dùng chung cơ chế kiểm tra trạng thái định kỳ, lọc trùng và dọn dẹp khi quá hạn; tải lại trang vẫn khôi phục được trạng thái tác vụ đang chạy
- **Thống nhất bố cục nhiều phân cảnh con trong đoạn mô tả toàn năng**: `universalOmniMultiBeatFormat` cùng với việc tạo phân cảnh hàng loạt và «Tạo / trau chuốt prompt toàn năng» dùng chung một định dạng đoạn **Phân cảnh 1 / Phân cảnh 2…** và cách giải thích ràng buộc môi trường `@ảnh1`
- **Bảo vệ tư liệu nhân vật Seedance 2.0**: khi ảnh chính của nhân vật thay đổi, `seedance2AssetGuards` tự động đánh dấu `seedance2_asset` / giọng tham chiếu đã xác thực là **stale**, tránh video tham chiếu tư liệu cũ
- **Quy cách khung hình media**: `mediaAspectRatioSpec` thống nhất việc phân tích và chuẩn hoá tỉ lệ khung hình trong yêu cầu tạo ảnh / video
- **Composable tạo truyện**: `useStoryGeneration` tách riêng quy trình «tạo kịch bản từ tóm tắt»; `scriptEpisodes` hỗ trợ chia đoạn kịch bản nhiều tập

### Cải tiến

- **Kiểm tra khi tạo video ở chế độ toàn năng**: trước khi «Tạo / Tạo lại» một video, kiểm tra Cấu hình AI có phải là **`kling_omni`**, hoặc **`volcengine_omni` + model Seedance 2.x**; nếu không khớp thì hiện hộp thoại giải thích và cho phép chọn **vẫn tiếp tục** (hạ cấp thành chỉ tham chiếu ảnh bối cảnh hoặc ảnh chính của phân cảnh, không dùng Omni nhiều ảnh nữa)
- **Chặn khi thiếu ảnh ở chế độ truyền thống**: phân cảnh cổ điển chưa có ảnh tham chiếu sẽ hiện thông báo yêu cầu tạo hoặc tải ảnh phân cảnh lên trước, không còn cho phép tạo ép chỉ bằng văn bản
- **Phân cảnh / video / nhập xuất**: `episodeStoryboardService`, `storyboardService`, `framePromptService`, `dramaImportService` / `dramaExportService`… được cải tiến đồng bộ với các trường toàn năng, khung cuối và việc làm sạch prompt (`framePromptSanitize`)
- **Cấu trúc dự án**: vỏ desktop dùng thống nhất `backend-node` trong kho mã, bỏ thư mục bản sao trùng lặp `desktop/backend-app-secure`

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md`, `index.html` và README các gói con được đồng bộ lên **v1.2.7** (huy hiệu phiên bản, ví dụ liên kết tải, điểm nổi bật mới nhất)
- **version** ở cấp cao nhất trong `package.json` và tệp lock của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.7**

---

## [1.2.6] - 2026-04-12

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md` và README của desktop / backend / frontend được đồng bộ lên **v1.2.6** (huy hiệu phiên bản, ví dụ đường dẫn exe, tiêu đề «Điểm nổi bật mới nhất»)
- **version** ở cấp cao nhất trong `package.json` và `package-lock.json` tương ứng của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.6**

### Ghi chú

- Không có tính năng mới so với **v1.2.5**; chủ yếu nâng **số phiên bản hiển thị và số phiên bản sản phẩm của bản cài đặt desktop / exe portable** lên **1.2.6**, đồng thời khớp với phiên bản của các gói trong kho mã

---

## [1.2.5] - 2026-04-09

### Thêm mới

- **Video Seedance 2.0 trên Volcengine Ark**: `videoClient.js` phía backend hỗ trợ luồng «toàn năng / nhiều ảnh tham chiếu» của Ark; ở **Cấu hình AI → Video** có thể chọn chuẩn API **`volcengine_omni`**, trường model điền endpoint trên bảng điều khiển (ví dụ `doubao-seedance-2-0-260128`, `doubao-seedance-2-0-fast-260128`, lấy theo bảng điều khiển làm chuẩn); ảnh tham chiếu được gửi với `role: reference_image`, thời lượng của Seedance **2.x** tự động đưa về khoảng **4–15 giây**
- **«Chế độ toàn năng» cho phân cảnh**: ở trang sản xuất, phân cảnh có thể chuyển giữa «Phân cảnh cổ điển» và «Chế độ toàn năng»; ở chế độ toàn năng, phần giữa là **mô tả đoạn** (lưu vào trường riêng `universal_segment_text`), có thể bấm «Tạo prompt từ phân cảnh» để model văn bản viết mô tả gồm chuyển động máy, vị trí máy…; khi tạo video, nếu mô tả đoạn không trống thì **chỉ gửi đoạn này**, không ghép thêm «prompt video» dạng cấu trúc bên dưới, tránh đè lên cách bố trí `@ảnhN`
- **Tham chiếu nhiều ảnh và `@ảnh1`…**: ở chế độ toàn năng, bối cảnh, nhân vật, vật dụng, ảnh chính phân cảnh… được liệt kê làm ảnh tham chiếu (thứ tự đúng như mô tả trên giao diện, phía Ark tối đa **9** ảnh); trong prompt dùng **`@ảnh1`**, **`@ảnh2`**… để tham chiếu (nên thêm một dấu cách nửa độ rộng sau `@ảnhN`); dùng được cùng **`kling_omni`** (Kling Omni) hoặc **`volcengine_omni`** (Volcengine Seedance 2.0…)

### Tài liệu

- `README.md` ở thư mục gốc, `docs/en.md`, README của desktop / backend / frontend và `docs/configuration.md` được đồng bộ nội dung **v1.2.5** (Seedance 2.0, chế độ toàn năng, chuẩn API)
- Số phiên bản trong `package.json` của `frontweb` / `backend-node` / `desktop` thống nhất là **1.2.5**

---

## [1.2.3] - 2026-03-24

### Thêm mới

- **Lời dẫn cho phân cảnh (narration)**: yêu cầu tạo phân cảnh hỗ trợ `include_narration`; bảng `storyboards` trong cơ sở dữ liệu thêm trường `narration`; prompt yêu cầu lời dẫn kiểu phim tài liệu / ngôi thứ ba, tách khỏi lời thoại nhân vật `dialogue`
- **Xuất SRT lời dẫn**: frontend cộng dồn trục thời gian theo thứ tự phân cảnh và `duration`, xuất các lời dẫn không trống thành tệp SubRip; trạng thái đánh dấu được lưu trong `metadata.storyboard_include_narration` của dự án
- **TTS lời dẫn**: khu video phân cảnh có nút «Lồng tiếng lời dẫn» khi có lời dẫn, dùng lại API tổng hợp âm thanh sẵn có

### Sửa lỗi

- **Lời dẫn của cảnh đầu (và vài cảnh đầu) luôn trống**: ghi tăng dần theo luồng sẽ chèn trước đối tượng chưa đầy đủ; logic cũ khi chạy `saveStoryboards` lần cuối lại bỏ qua các dòng đã chèn và không cập nhật, khiến những trường xuất hiện sau như `narration` không được lưu; đã đổi thành dùng kết quả phân tích cuối cùng để `UPDATE` hợp nhất cho các `storyboard_number` đã ghi (`deriveStoryboardFieldsFromAi` + `updateStoryboardRowFromDerived`)
- **Viết thiếu lời dẫn**: prompt người dùng và prompt hệ thống thêm chỉ dẫn ưu tiên cao nhất (lời dẫn mở đầu ở cảnh đầu, mọi cảnh không được trống…), giảm việc model để trống cảnh thiết lập

### Cải tiến

- **Giao diện lời dẫn**: chỉnh độ tương phản chữ và nền ở giao diện sáng / tối cho ô nhập nhiều dòng, chú thích ô đánh dấu và nút «Xuất SRT lời dẫn» trong `FilmCreate.vue`; nút xuất dùng chữ trắng nền tím

### Tài liệu

- Huy hiệu phiên bản và «Điểm nổi bật mới nhất» trong `README.md` ở thư mục gốc và `docs/en.md` được đồng bộ lên v1.2.3
- Số phiên bản trong `package.json` của `frontweb` / `backend-node` / `desktop` thống nhất là 1.2.3

---

## [1.2.2] - 2026-03-17

### Thêm mới

- **Tính liên tục giữa các khung video (chế độ khung liền mạch)**: tạo video phân cảnh hàng loạt có thêm công tắc «Chế độ khung liền mạch»; khi bật sẽ buộc tạo tuần tự, mỗi video xong thì tự động dùng Canvas của trình duyệt trích khung cuối, tải lên làm ảnh tham chiếu `first_frame_url` cho video kế tiếp, giảm rõ cảm giác giật giữa các đoạn; tooltip giải thích chi tiết các model hỗ trợ (kling-video, wan2.2-kf2v-flash…) và việc tự động bỏ qua ở model không hỗ trợ
- **Nhập tiểu thuyết / truyện dài theo chương**: khu tạo truyện thêm nút «Nhập tiểu thuyết»; hỗ trợ dán văn bản hoặc tải tệp `.txt/.md`; backend nhận diện tiêu đề chương bằng biểu thức chính quy để tự chia, có thể chọn cho AI viết lại thành định dạng kịch bản; danh sách chương trả về được tự động điền vào khu sửa kịch bản, mỗi chương ứng với một tập (`novelImportService.js`)
- **Tooltip AI tạo bối cảnh**: chú thích khi rê chuột vào nút AI tạo bối cảnh đổi thành «Một ảnh nhiều góc (chính diện / bên / nhìn xuống / nhìn lên)», bỏ nút «Đa góc nhìn» riêng bị trùng
- **Tự giải nén ffmpeg**: lần khởi động đầu, bản cài đặt tự sao chép `ffmpeg.exe` / `ffprobe.exe` đi kèm từ `resources/ffmpeg/` vào thư mục làm việc userData, người dùng không phải cấu hình; đã có thì bỏ qua, vẫn cho phép người dùng tự thay phiên bản; `electron-builder-lite.json` đóng gói `backend-node/tools/ffmpeg` vào bản cài qua `extraResources`

### Sửa lỗi

- **Phân tích JSON phân cảnh thất bại với model doubao / Volcengine**: sửa lỗi các model như doubao-1-5-pro bọc mảng JSON thành đối tượng `{"storyboards":[...]}`, cộng thêm việc bị cắt do max_tokens khiến mọi cách sửa chữa đều vô hiệu; thêm hàm `extractWrappedArrayStr()`, khi phát hiện đối tượng bọc thì lấy chuỗi mảng bên trong rồi đưa qua dây chuyền sửa đoạn bị cắt → jsonrepair dự phòng; áp dụng cả cho đường lưu tăng dần theo luồng (`tryIncrementalSave`)
- **Nội dung bị lặp khi viết tiếp sau khi phân cảnh bị cắt**: prompt viết tiếp trước đây chỉ kèm 5 phân cảnh cuối, AI không biết phần trước đã kể những tình tiết nào nên các đoạn như mẹ quan tâm, Tuyết Nhi xin lỗi cứ lặp lại; đã đổi thành truyền toàn bộ danh sách tiêu đề phân cảnh đã tạo (`số cảnh. [đoạn] tiêu đề`), cấm AI lặp lại, độ liền mạch khi viết tiếp tăng rõ rệt
- **max_tokens mặc định khi tạo phân cảnh quá nhỏ**: không truyền max_tokens khiến các model như doubao dùng giới hạn mặc định 4096 token, bị cắt ở khoảng 12000 ký tự; đã đổi thành mặc định truyền `max_tokens: 16384`; nếu model trả lỗi tham số (HTTP 4xx chứa từ khoá max_tokens/length/token) thì tự hạ xuống không truyền max_tokens và thử lại, mọi lần thử đều ghi log
- **Ký tự xuống dòng thô trong chuỗi JSON**: model AI tiếng Trung xuất thẳng byte xuống dòng (không phải dạng thoát `\n`) trong trường thoại / mô tả, khiến `JSON.parse` báo "Unterminated string"; thêm máy trạng thái quét từng ký tự `escapeNewlinesInStrings()` vào bước tiền xử lý `safeParseAIJSON` để thoát các byte thô `\n`/`\r`/`\t` bên trong giá trị chuỗi, sau khi sửa mọi cách khôi phục đoạn bị cắt đều chạy bình thường

### Cải tiến

- **Model văn bản mặc định của Volcengine**: khi cấu hình nhanh và khi chọn tay, model mặc định cho văn bản / hội thoại đổi từ doubao-1-5-pro-32k sang deepseek-v3-2-251201, chất lượng tạo ổn định hơn
- **Ẩn nút «Sáng tác tự do» và «Thư viện tư liệu» ở trang chủ**: tính năng chưa hoàn thiện nên tạm ẩn bằng chú thích mã, route và mã trang vẫn giữ lại

---

## [1.2.1] - 2026-03-17

### Thêm mới

- **Tích hợp Kling AI**: thêm giao thức tạo ảnh Kling (kling-image / kling-omni-image) và giao thức tạo video (kling-video / kling-omni-video / kling-motion-control), trang Cấu hình AI chọn thẳng được Kling làm nhà cung cấp, Base URL / endpoint tự điền
- **«Thêm vào tập này» cho bối cảnh / đạo cụ**: hộp thoại thư viện bối cảnh và thư viện đạo cụ có thêm nút «Thêm vào tập này», đồng bộ trải nghiệm với thư viện nhân vật; `createScene` / `create` (prop) phía backend lưu thêm `image_url`, `local_path` để bảo đảm URL ảnh tư liệu được lưu đúng
- **Lịch sử video và chọn video chính**: tạo lại video phân cảnh vẫn giữ các phiên bản cũ, hiện thành dải ảnh thu nhỏ bên dưới để chọn; bấm vào ảnh thu nhỏ trong lịch sử là chuyển video chính và lưu lựa chọn vào `video_url` của phân cảnh; khi ghép video, backend ưu tiên bản người dùng đã chọn, không có thì lấy bản tạo mới nhất
- **Trường ảnh tham chiếu riêng (ref_image)**: nhân vật, bối cảnh, đạo cụ đều có thêm trường `ref_image` trong cơ sở dữ liệu, chỉ để lưu ảnh tham chiếu người dùng tải lên, tách hoàn toàn khỏi ảnh chính do AI tạo (`image_url`/`local_path`); `migrate.js` tự di trú
- **Khu ảnh tham chiếu trong hộp thoại sửa (nhân vật / đạo cụ / bối cảnh)**: cả chế độ thêm và sửa đều có khu tải ảnh tham chiếu; khi sửa ưu tiên hiện `ref_image` đã lưu, sau đó mới hiện ảnh chính dạng bán trong suốt; tải ảnh tham chiếu mới rồi bấm lưu sẽ tự tải lên và ghi vào `ref_image`; có thao tác «Gỡ ảnh tham chiếu»
- **Trích mô tả từ ảnh tham chiếu**: khi có ảnh tham chiếu, chỉ một cú nhấp để AI thị giác trích mô tả ngoại hình nhân vật / bối cảnh / đạo cụ và điền thẳng vào ô tương ứng; `resolveEntityImageSource` ưu tiên `ref_image` (cao hơn ảnh chính và `extra_images`)

### Sửa lỗi

- **Ghép video dùng sai video chính**: `getVideoUrlForStoryboard` đổi thành ưu tiên đọc `storyboard.video_url` (video chính người dùng chọn), sau đó mới dự phòng bằng `video_generations ORDER BY created_at DESC`, sửa lỗi khi ghép luôn lấy bản tạo mới nhất và bỏ qua video cũ người dùng đã chọn
- **Video chính bị lộn sau khi tạo lại**: `onGenerateSbVideo` / `startBatchVideoGeneration` tự xoá `storyboard.video_url` và `sbSelectedVideoId` ở frontend trước khi gửi tác vụ tạo mới, bảo đảm sau khi video mới xong thì việc ghép dùng bản mới nhất
- **AI thị giác trả về rỗng (o4-mini)**: `max_tokens: 400` quá nhỏ khiến model suy luận (o4-mini) dùng hết token cho suy luận và đầu ra trống; đổi thành `max_tokens: 2000`; đồng thời phát hiện tên model bắt đầu bằng `o<chữ số>`, khi đó model suy luận dùng `max_completion_tokens` (không được truyền cả hai tham số) và bỏ `temperature` (model suy luận không hỗ trợ)
- **Tương thích thông điệp system của API thị giác**: model suy luận (dòng o1/o3/o4) không nhận vai trò `system`, đổi thành gộp system prompt vào đầu thông điệp user
- **Ảnh tham chiếu lưu sau khi trích mô tả đè lên ảnh chính**: sửa lỗi ảnh tham chiếu bị lưu vào `image_url/local_path` (đè ảnh chính do AI tạo), chuyển sang lưu vào trường riêng `ref_image`; route `putImage` chỉ cập nhật ảnh chính khi được truyền rõ `image_url`
- **Nhập trùng bối cảnh**: khi nhập dự án, lọc trùng theo `location|time`, tránh tích tụ các bối cảnh trùng tên sau nhiều lần nhập

### Cải tiến

- **Viết lại prompt thị giác**: prompt trích ngoại hình nhân vật đổi sang ngữ cảnh «thiết kế tạo hình nhân vật» (cosplay / concept art), yêu cầu rõ mô tả bốn mặt kiểu tóc / ngũ quan / vóc dáng / trang phục, bỏ qua nền, thêm hướng dẫn suy đoán và phát hiện từ chối (`isRefusalResponse`); prompt bối cảnh / đạo cụ cũng được cải tiến
- **Một nguồn prompt duy nhất**: hằng số `EXTRACT_PROMPTS` được định nghĩa và xuất tại `aiClient.js`, `characterLibraryService`, `sceneService`, `propService` tham chiếu trực tiếp, bỏ việc bảo trì lặp ở nhiều nơi

### Tài liệu

- README thêm mục «Hiệu quả thực tế của AI», trình bày 3 đoạn video phân cảnh liên tiếp do Jimeng 1.0 tạo, kiểm chứng tính nhất quán nhân vật giữa các cảnh
- README thêm 3 ảnh chụp giao diện (quản lý nhân vật, thông số phân cảnh chuyên nghiệp, thêm bối cảnh từ thư viện vào tập)
- Bảng nhà cung cấp AI thêm Kling AI (ảnh + video)

---

## [1.2.0] - 2026-03-14

### Thêm mới

- **Prompt tạo ảnh nhân vật (polished_prompt)**: sau khi trích nhân vật, AI tự tạo bất đồng bộ prompt ảnh cuối cùng đã trau chuốt và lưu vào cơ sở dữ liệu; hộp thoại sửa hiển thị prompt này, cho sửa tay và tạo lại bằng một cú nhấp; khi tạo ảnh dùng thẳng prompt này, không cần ghép tạm
- **Prompt tạo ảnh đạo cụ (prompt)**: tương tự, sau khi trích đạo cụ sẽ tạo bất đồng bộ prompt ảnh tiếng Anh chuyên nghiệp, hiển thị trong hộp thoại sửa, sửa và tạo lại được
- **Prompt bốn góc nhìn của bối cảnh (polished_prompt)**: sau khi trích bối cảnh sẽ tạo bất đồng bộ prompt ảnh bốn góc nhìn đầy đủ, hiển thị trong hộp thoại sửa, trải nghiệm giống nhân vật / đạo cụ
- **Bộ ba góc máy có cấu trúc**: thêm `angleService.js`, định nghĩa 8 hướng ngang × 4 góc ngẩng cúi × 3 cỡ cảnh, tổng 96 tổ hợp; bảng phân cảnh thêm các trường `angle_h`, `angle_v`, `angle_s`; ô nhập một dòng cũ trong khu sửa phân cảnh được thay bằng ba danh sách chọn (cỡ cảnh / ngẩng cúi / hướng), bên cạnh hiện nhãn tiếng Trung theo thời gian thực (ví dụ «cận cảnh · nhìn xuống · chính diện»)
- **Tự gắn đạo cụ cho phân cảnh**: khi AI tạo phân cảnh sẽ tự trích ID đạo cụ dùng trong cảnh đó và ghi vào bảng `storyboard_props`; thẻ phân cảnh hiện đạo cụ liên quan, hộp thoại sửa cho chỉnh tay
- **Nhóm phân đoạn cho phân cảnh (segment)**: khi tạo phân cảnh, AI tự gán hồi / đoạn (`segment_index` + `segment_title`), frontend nhóm hiển thị theo tiêu đề đoạn (ví dụ «Hồi một: Gặp gỡ»)
- **Danh sách chọn vai trò nhân vật**: hộp thoại sửa nhân vật đổi ô «Thân phận / định vị» từ ô chữ sang danh sách chọn (vai chính / vai phụ / vai thứ), khớp với các giá trị cố định `main/supporting/minor` mà AI trích ra; cạnh tên trên thẻ nhân vật hiện Tag màu tương ứng
- **Prompt phong cách song ngữ**: mỗi phong cách trong 24 phong cách sáng tác thêm trường `promptEn` (tiếng Anh), `prompt` giữ mô tả tiếng Trung; khi gọi AI tạo ảnh / video tự dùng bản tiếng Anh (hiệu quả tốt hơn), bản tiếng Trung để hiển thị trên giao diện; `getSelectedStylePrompt()` trả về tiếng Anh, `getSelectedStylePromptZh()` trả về tiếng Trung
- **Prompt ảnh / video phân cảnh thuần tiếng Trung**: viết lại `generateImagePrompt` / `generateVideoPrompt` để xuất prompt hoàn toàn bằng tiếng Trung, phần góc máy dùng nhãn tiếng Trung (`cận cảnh · nhìn xuống · chính diện`), prompt video kèm thêm chú thích tiếng Anh trong ngoặc để tương thích model song ngữ
- **Thống nhất tệp cấu hình**: gộp `config.yaml` và `config.example.yaml` thành một tệp `config.yaml` duy nhất, đơn giản hoá quản lý cấu hình; cả đóng gói Electron và môi trường phát triển đều chỉ phụ thuộc `config.yaml`

### Cải tiến

- **Trải nghiệm hộp thoại sửa**: bề rộng hộp thoại sửa nhân vật, đạo cụ, bối cảnh đổi từ cố định 720px sang 75% màn hình; mọi ô chữ nhiều dòng tự giãn chiều cao `autosize` (tối thiểu 3~5 dòng, nhiều nội dung thì tự cao tối đa 16 dòng), ô prompt không còn phải cuộn tay
- **Mô tả chất lượng phong cách mặc định**: `default_role_style`, `default_scene_style`, `default_prop_style` trong `config.yaml` đổi thành các từ mô tả chất lượng ảnh chung, không gắn phong cách nghệ thuật cụ thể, tránh đè lên phong cách người dùng chọn trên giao diện

### Sửa lỗi

- **Frontend kiểm tra polished_prompt của bối cảnh mãi không dừng**: sửa lỗi đường dẫn bị lồng thêm một tầng do bộ chặn Axios tự bóc lớp `data` (`res?.data?.scene` → `res?.scene`), việc kiểm tra nay phát hiện đúng lúc tạo xong
- **Mất phân đoạn sau khi tải lại trang**: `dramaService.rowToStoryboard` và `storyboardService` trả bổ sung các trường `segment_index`, `segment_title`, `angle_h`, `angle_v`, `angle_s`, tải lại trang không còn mất nhóm và góc máy
- **Thiếu đạo cụ khi lưu phân cảnh hàng loạt**: `saveStoryboards` (đường lưu cả lô) bổ sung logic ghi liên kết đạo cụ, thống nhất với `insertOneStoryboard` (đường ghi từng dòng theo luồng)
- **Đổi phong cách không có tác dụng**: sửa lỗi `backgroundExtractionService.js` không truyền tham số `style` của yêu cầu xuống `generateScenePromptOnly` bất đồng bộ; sửa lỗi trường value của `generationStyleOptions` từng bị đổi thành mô tả dài khiến v-model của dự án cũ không khớp

### Kiến trúc

- Thêm `angleService.js`: định nghĩa góc máy có cấu trúc, các phương thức `toChineseLabel()`, `toPromptFragment()`, `parseFromLegacyText()`
- Thêm tệp migration: `15_storyboard_angle_structured.sql`, `16_character_polished_prompt.sql` (`migrate.js` tự chạy)
- `characterLibraryService` thêm `generateCharacterPromptOnly()`; `sceneService` thêm `generateScenePromptOnly()`; `propService` thêm `generatePropPromptOnly()`
- Thêm route API: `GET /characters/:id`, `POST /characters/:id/generate-prompt`; `GET /scenes/:id`, `POST /scenes/:id/generate-prompt`; `GET /props/:id`, `POST /props/:id/generate-prompt`

---

## [1.1.16] - 2026-03-14

### Sửa lỗi

- **Ảnh bốn góc nhìn của bối cảnh tạo xong không hiện**: `createAndGenerateImage` hỗ trợ thêm tham số `scene_id`, thư mục lưu ảnh đổi từ gắn cứng `characters/` sang xác định động (`scenes/` / `characters/`), tạo thành công thì tự ghi lại `scenes.image_url` / `scenes.local_path`
- **Kết quả tạo ảnh phân cảnh vẫn là bố cục lưới**: sửa cấu trúc đầu vào đa phương thức của Gemini, phần chữ giải thích và dữ liệu ảnh tham chiếu xen kẽ nghiêm ngặt (`[giải thích] → [ảnh] → [giải thích] → [ảnh] → [lệnh tạo]`), bỏ trường `systemInstruction` sai, trong lệnh tạo yêu cầu rõ chỉ xuất một ảnh đơn
- **Ảnh tham chiếu nhân vật làm rối bố cục phân cảnh**: ưu tiên dùng ô đơn đã tách làm tham chiếu (bối cảnh lấy `quad_panel_0` để dựng toàn cảnh, nhân vật lấy `quad_panel_1` toàn thân chính diện), không có ô tách thì dự phòng bằng ảnh ghép bốn góc nhìn
- **Không truy vấn được ô nhân vật đã tách theo ID**: `splitQuadGridToImages` bổ sung trường `character_id` khi INSERT, bảo đảm ảnh từng ô gắn được với nhân vật tương ứng
- **Nhãn ảnh tham chiếu không khớp số ảnh truyền vào**: chuyển logic đẩy `extra_images` vào nhánh có ảnh chính, `refLabels` bị cắt bắt buộc theo `refs.length`, việc dựng parts cho Gemini được căn khớp đồng bộ

### Kiến trúc

- `imageClient.js`: `callGeminiImageApi` viết lại logic dựng parts đa phương thức; `MAX_GEMINI_REF_IMAGES` tăng từ 3 lên 4 (hỗ trợ 1 ảnh tham chiếu bối cảnh + tối đa 3 ảnh tham chiếu nhân vật); `createAndGenerateImage` hỗ trợ `scene_id`, ghi lại vào bảng `scenes`
- `imageService.js`: `splitQuadGridToImages` thêm `character_id` khi INSERT; Step 2 phân giải ảnh tham chiếu ưu tiên lấy ô đã tách; bỏ phần chèn chữ `CRITICAL OUTPUT REQUIREMENT` thừa ở Step 2.5; khi gọi `callImageApi` truyền `system_prompt` (gồm ánh xạ nhãn ảnh tham chiếu)
- `sceneService.js`: truyền `scene_id` khi gọi `createAndGenerateImage`

---

## [1.1.15] - 2026-02-28

### Thêm mới

- **Tạo kịch bản nhiều tập**: khu tạo truyện thêm danh sách «Số tập cần tạo» (1 / 2 / 3 / 4 / 5 / 6 tập, mặc định 1), AI xuất một lần kịch bản liên tiếp đủ số tập; định dạng trả về thống nhất là mảng JSON, mỗi tập gồm `episode` (số thứ tự), `title` (tiêu đề), `content` (phần nội dung khoảng 800 chữ Hán), cốt truyện các tập nối tiếp nhau và cuối tập để lại nút thắt; frontend tự lưu mọi tập vào dự án và chọn sẵn tập 1
- **Làm rõ nhãn**: ở khu tạo truyện, «Phong cách» đổi thành «Phong cách truyện», «Loại» đổi thành «Thể loại kịch bản»
- **AI tạo đồng thời (ảnh và video)**: «Cấu hình AI → Cài đặt tạo» thêm tuỳ chọn «Số ảnh chạy đồng thời» và «Số video chạy đồng thời» (mặc định 3, chọn 1/2/3/5/8/10 hoặc tự đặt); dây chuyền tạo một chạm (ảnh nhân vật → ảnh bối cảnh → ảnh phân cảnh → video phân cảnh) và «Bổ sung và tạo» đều dùng `runConcurrently()` chạy song song, không còn chờ tuần tự
- **Tiến độ tác vụ theo thời gian thực**: khi dây chuyền chạy, thanh trạng thái dưới cùng hiện nhãn của mọi tác vụ đang chạy đồng thời (ví dụ «ảnh phân cảnh #3», «ảnh nhân vật #1»), có hiệu ứng nhịp đập
- **Bộ chọn phong cách trực quan (StylePickerButton)**: «Phong cách tạo» của tạo video một chạm nâng từ danh sách thường thành hộp thoại chọn kèm hình, mỗi phong cách có ảnh thu nhỏ (`public/style-thumbs/` cục bộ) và ô màu chuyển sắc dự phòng, hỗ trợ duyệt theo nhóm và tìm theo tên, hộp thoại rộng `90vw` (tối đa 1100px), xem được nhiều phong cách cùng lúc
- **Tăng cường đầu ra JSON của AI**: việc tạo phân cảnh, trích nhân vật, trích bối cảnh, trích đạo cụ đều bật `json_mode: true` (gửi ràng buộc `response_format: { type: "json_object" }` cho model tương thích), giảm xác suất xuất JSON không hợp lệ ngay từ model
- **Tự sửa bằng jsonrepair**: `safeParseAIJSON` tích hợp thư viện `jsonrepair` làm chiến lược dự phòng, tự xử lý các JSON dị dạng thường gặp của AI như giá trị chuỗi không có dấu nháy, nội dung trong ngoặc, dấu phẩy thừa cuối; khi sửa sẽ ghi log WARN gồm chiến lược, số mục cứu được, độ dài văn bản gốc…, tiện thống kê tỉ lệ hỏng
- **Cơ chế `min_max_tokens`**: `aiClient.generateText` thêm tham số `min_max_tokens`, bên gọi khai báo được nhu cầu token tối thiểu; nếu `settings.max_tokens` trong Cấu hình AI của người dùng thấp hơn mức này thì tự nâng lên và ghi log WARN, bảo đảm các tác vụ đầu ra dài như kịch bản nhiều tập không bị cắt
- **Lưu cài đặt toàn cục**: backend thêm bảng `global_settings` và `settingsService` (`getGlobalSetting` / `setGlobalSetting`), cung cấp API `GET/PUT /settings/generation` để lưu các cấu hình tạo toàn cục như số tác vụ đồng thời
- **Xem trước endpoint trong Cấu hình AI**: chọn nhà cung cấp / giao thức trong hộp thoại Cấu hình AI sẽ tự hiện URL yêu cầu thực tế (địa chỉ gửi ảnh, địa chỉ gửi video), tiện kiểm tra cấu hình; xử lý riêng quy tắc ghép endpoint của Google Gemini

### Sửa lỗi

- **Mất `api_protocol` khi khoá nhà cung cấp**: câu `INSERT` của `applyVendorLock` bổ sung trường `api_protocol`, sửa lỗi định tuyến sai giao thức API video trong exe đóng gói đã khoá nhà cung cấp (ví dụ API Vidu trả về `images is required`)
- **Nhập cấu hình không khôi phục `api_protocol`**: lời gọi `aiAPI.create` trong `importConfigs` bổ sung `api_protocol`, sửa lỗi mất trường giao thức sau khi nhập cấu hình cũ
- **Ảnh phân cảnh báo `fetch failed` trong exe đóng gói**: `uploadService.js` đổi việc tải ảnh từ `fetch` gốc của Node.js sang hàm riêng `downloadBufferViaNodeHttp` (mô-đun `http`/`https`), hỗ trợ thử lại 3 lần, chờ tối đa 30s, tự đi theo chuyển hướng và có `User-Agent`, giải quyết vấn đề tương thích mạng trong môi trường đóng gói Electron
- **Cảnh báo `no such table: storyboard_characters`**: `migrate.js` bổ sung `CREATE TABLE IF NOT EXISTS storyboard_characters`, hết lỗi cơ sở dữ liệu khi tạo prompt lưới chín ô
- **URL xem trước endpoint bị lặp `/v1`**: bỏ phần `/v1` ghép thừa trong URL xem trước của endpoint ảnh OpenAI và endpoint video MiniMax

### Kiến trúc

- **Backend**: `safeJson.js` đưa vào gói `jsonrepair`; `migrate.js` thêm bảng `storyboard_characters`, `global_settings`; `settingsService.js` thêm đọc ghi cài đặt KV toàn cục; `routes/settings.js` cung cấp API số tác vụ đồng thời; `routes/index.js` đăng ký route mới và truyền `db` cho `settingsRoutes`; `storyGenerationService.js` viết lại theo chế độ mảng JSON nhiều tập; `aiClient.js` hỗ trợ `min_max_tokens`; các dịch vụ phân cảnh / nhân vật / nền / đạo cụ đều bật `json_mode`
- **Frontend**: thêm component chọn phong cách trực quan `StylePickerButton.vue`; `FilmCreate.vue` thêm hàm tiện ích chạy đồng thời `runConcurrently()`, tập tiến độ tác vụ `pipelineActiveTasks`, điều khiển số tập `storyEpisodeCount`, logic `onGenerateStory` nhiều tập; `AIConfigContent.vue` thêm tab «Cài đặt tạo» (số ảnh / video đồng thời) và bảng xem trước endpoint; `api/prompts.js` thêm `generationSettingsAPI`; `public/style-thumbs/` thêm 30 ảnh thu nhỏ phong cách cục bộ

---

## [1.1.14] - 2026-02-28

### Thêm mới

- **Liên kết kho mã chính thức**: `README.md`, `backend-node/README.md`, `CHANGELOG.md` đều thêm huy hiệu liên kết kho chính thức trên GitHub và Gitee, tiện gửi Issue hoặc PR
- **Chuẩn hoá tài liệu**: đầu `backend-node/README.md` thêm phần giới thiệu kho chính thức và hướng dẫn phản hồi qua Issue

---

## [1.1.13] - 2026-03-09

### Thêm mới

- **Chỉnh phối cảnh theo góc máy cho ảnh phân cảnh**: `framePromptService.js` thêm `expandAngleDescription()`, chuyển trường `angle` của phân cảnh (ngang tầm mắt / góc thấp / góc cao / góc nghiêng / phía sau) thành mô tả phối cảnh máy quay đầy đủ, đưa vào ngữ cảnh prompt ảnh để góc nhìn của hậu cảnh do AI tạo khớp với góc máy
- **Chế độ chuỗi ảnh lưới bốn ô (backend tách ảnh)**: khu cấu hình phân cảnh thêm công tắc toàn cục «Chuỗi ảnh lưới bốn ô». Khi bật:
  - Tạo ảnh phân cảnh sẽ truyền `frame_type: 'quad_grid'`, backend tạo song song 4 prompt khung gồm khung đầu / khung chính ×2 / khung cuối, ghép thành prompt bố cục 2×2 và gọi API ảnh một lần
  - Sau khi ảnh được lưu cục bộ, backend dùng `sharp` tự tách ảnh lớn thành 4 ảnh con (trên trái / trên phải / dưới trái / dưới phải), góc trên trái mỗi ảnh có nhãn vị trí, lưu thành bản ghi `image_generation` riêng (`frame_type = quad_panel_0~3`)
  - 4 ảnh con hoạt động y như ảnh tạo thường: bấm ảnh thu nhỏ để đổi ảnh chính, tạo lại thì tự cập nhật, giữ lịch sử
  - Lựa chọn ảnh chính được lưu vào `storyboard.image_url / local_path`, tải lại trang sẽ tự khôi phục từ backend

### Sửa lỗi

- **Khôi phục ảnh chính phân cảnh sau khi tải lại**: `dramaService.rowToStoryboard()` và `storyboardService.getStoryboardById()` trả bổ sung các trường `image_url`, `local_path`, `main_panel_idx`, `restoreSelectionsFromBackend()` ở frontend so khớp dữ liệu backend để khôi phục đúng ảnh chính đã chọn
- **Tạo lưới bốn ô không thay đổi gì**: sau khi bỏ logic tách bằng Canvas ở frontend, tạo lại sẽ kích hoạt việc tách mới ở backend, không còn bị bộ đệm cũ trong bộ nhớ ảnh hưởng
- **Ảnh lưới bốn ô có viền trắng**: prompt đổi thành "NO borders of any color (black, white, gray), panels must be seamlessly adjacent with no gaps", loại bỏ mọi viền màu

### Kiến trúc

- **Backend**: `imageService.js` thêm `splitQuadGridToImages()` (phụ thuộc `sharp`), Step 7 tự kích hoạt; `buildQuadGridPrompt()` ghép prompt lưới bốn ô; bảng `storyboards` thêm cột `image_url`, `local_path`, `main_panel_idx` (migrate.js tự di trú)
- **Frontend**: xoá toàn bộ mã tách bằng Canvas (`sbQuadPanels`, `splitImageIntoQuadrants`, `triggerSplitQuadGrid`, `_persistPanelToBackend`…, khoảng 120 dòng), ảnh con của lưới bốn ô dùng chung hoàn toàn quy trình hiển thị và chọn của ảnh đơn; dải ảnh thu nhỏ tự hiện nhãn vị trí cho ảnh loại `quad_panel_*`

---

## [1.1.11] - 2026-03-06

### Thêm mới

- **Tạo ảnh / video phân cảnh hàng loạt**: bên phải nút «Tạo lại phân cảnh» thêm hai nút hàng loạt căn phải, một cú nhấp tạo ảnh cho mọi phân cảnh thiếu ảnh, tạo video cho mọi phân cảnh thiếu video, có tiến độ theo thời gian thực, log lỗi và dừng bất cứ lúc nào
- **Bảng phân cảnh chịu ảnh hưởng của nhân vật / bối cảnh**: dưới mô tả trên thẻ nhân vật, bối cảnh thêm dòng nhãn «Phân cảnh bị ảnh hưởng: #XX #ZZ» và nút «↻ Tạo lại ảnh phân cảnh», bấm để tạo lại hàng loạt mọi ảnh phân cảnh liên quan tới tài nguyên đó, có hộp thoại xác nhận và tiến độ theo thời gian thực
- **Vòng xoay cho nhiều tác vụ AI đồng thời**: bấm cùng lúc «AI tạo» hoặc «Tạo lại» của nhiều nhân vật / đạo cụ / bối cảnh, mỗi nút giữ trạng thái xoay riêng, không ảnh hưởng nhau (đổi từ `ref(null)` sang `reactive(new Set())`)
- **Đồng bộ động phần quản lý prompt**: `default_body` và `locked_suffix` trong `promptOverrides.js` đổi thành đọc động từ `promptI18n.js`, thêm hai hàm xuất `getDefaultPromptBody(key)` và `getLockedSuffix(key)`, nội dung hiển thị trên giao diện luôn khớp với prompt lúc chạy, hết việc bảo trì hai nơi
- **Thống nhất đường dẫn userData**: `desktop/main.js` cố định thư mục dữ liệu người dùng của cả chế độ phát triển và exe đóng gói là `localminidrama-desktop`, lần chạy đầu tự chuyển dữ liệu từ đường dẫn cũ `LocalMiniDrama`, giải quyết triệt để việc mất dữ liệu khi chuyển giữa bản phát triển và bản phát hành

### Sửa lỗi

- **Nhân vật chọn tay không được đưa vào việc tạo phân cảnh**: các hàm `onStoryboardCharacterChange` / `onStoryboardSceneChange` trong `FilmCreate.vue` trước đây để trống, nên chọn nhiều nhân vật hay đổi bối cảnh trên thẻ phân cảnh không được lưu xuống backend. Nay đã gọi `storyboardsAPI.update`, bảo đảm khi tạo kịch bản phân cảnh sẽ dùng nhân vật / bối cảnh người dùng chỉ định
- **Ảnh tham chiếu đạo cụ / nhân vật không có tác dụng**: sửa logic xác định `isLocalhost` của hàm `resolveImageRef` trong `imageClient.js` để kiểm tra cả việc chuỗi URL có chứa `localhost/127.0.0.1`; sửa lỗi `imageService.js` không đọc trường `extra_images` khi dựng danh sách ảnh tham chiếu cho phân cảnh
- **Kiểm soát số lượng phân cảnh**: khi người dùng chỉ định số phân cảnh, thêm động vào cuối prompt hệ thống một chỉ dẫn ghi đè ràng buộc số lượng ở mức HIGHEST PRIORITY, tránh quy tắc «số lượng khớp với số hành động độc lập» trong prompt hệ thống xung đột với ràng buộc của người dùng
- **Số nhân vật không khớp hành động trong phân cảnh**: siết `character_constraint`, `getStoryboardUserPromptSuffix` và prompt hệ thống trong `promptI18n.js`, yêu cầu rõ mảng `characters` chỉ gồm những nhân vật thực sự có hành vi được mô tả trong `action/dialogue` của cảnh đó, số lượng phải khớp với số người xuất hiện trong phần mô tả hành động

### Kiến trúc

- `promptI18n.js` thêm hai hàm xuất `getDefaultPromptBody(key)` / `getLockedSuffix(key)` làm nguồn duy nhất cho nội dung prompt mặc định
- `promptOverrides.js` rút gọn chỉ còn siêu dữ liệu của prompt (key / label / description), bỏ hẳn bản sao nội dung thừa

---

## [1.1.10] - 2026-03-05

### Thêm mới

- **Hỗ trợ tạo ảnh bằng Google Gemini**: thêm `callGeminiImageApi`, dùng API `generateContent`, hỗ trợ các model `gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, `gemini-3-pro-image-preview`…
- **Hỗ trợ tạo video bằng Google Gemini (Veo)**: thêm `callGeminiVideoApi`, hỗ trợ các model `veo-3.1-generate-preview`, `veo-3.0-generate-preview`, `veo-3.0-fast-generate-preview`…, có theo dõi tác vụ bất đồng bộ
- **Ảnh tham chiếu cho Gemini (qua dịch vụ lưu ảnh)**: khi tạo ảnh phân cảnh, ảnh tham chiếu được tải lên dịch vụ lưu ảnh trung gian trước để lấy URL công khai rồi truyền cho Gemini qua `fileData.fileUri`, giải quyết triệt để lỗi 503 tràn bộ nhớ do `inlineData` base64
- **Bộ đệm tải ảnh lên**: thêm bảng `image_proxy_cache`, ánh xạ một-một đường dẫn ảnh cục bộ với URL trên dịch vụ lưu ảnh, cùng một ảnh chỉ tải lên một lần, trúng bộ đệm thì bỏ qua tải lên (kèm `migrations/12_image_proxy_cache.sql`)
- **Trường chuẩn API**: cơ sở dữ liệu thêm cột `api_protocol` (`migrations/11_add_api_protocol.sql`), mỗi cấu hình AI có thể chỉ định rõ loại API (`openai` / `volcengine` / `dashscope` / `gemini` / `nano_banana`), ưu tiên cao hơn việc tự suy từ nhà cung cấp, giải quyết cấu hình tuỳ chỉnh của trạm trung chuyển bị đi sai API
- **Trường «Chuẩn API» trên trang Cấu hình AI**: nhà cung cấp tuỳ chỉnh thì hiện danh sách để người dùng chọn loại API; nhà cung cấp có sẵn thì tự điền, không cần chọn
- **Gemini làm nhà cung cấp tạo ảnh phân cảnh**: trên trang Cấu hình AI, loại dịch vụ tạo ảnh phân cảnh (`storyboard_image`) thêm các model dòng Gemini
- **Gemini làm nhà cung cấp tạo video**: trên trang Cấu hình AI, loại dịch vụ tạo video (`video`) thêm các model dòng Google Gemini (Veo)
- **Mở rộng phong cách ảnh / video**: tại `DramaDetail.vue`, `FilmCreate.vue`, `FilmList.vue`, số phong cách tăng từ 8 lên 29, chia sáu nhóm tả thực, anime, phong cách Trung Hoa, hội hoạ, kỳ ảo, kỹ thuật số bằng `el-option-group`
- **Thêm tỉ lệ dọc 3:4**: tuỳ chọn tỉ lệ khung hình thêm «dọc 3:4»
- **Nâng giới hạn số phân cảnh được tạo**: giá trị tối đa của `storyboardCount` ở frontend tăng từ 50 lên 200
- **Log tạo cho toàn bộ chuỗi**: mọi khâu tạo ảnh (nhận yêu cầu → phân giải ảnh tham chiếu → tải lên dịch vụ lưu ảnh → Gemini API → lưu ảnh) đều in log có cấu trúc kèm thời gian, tiện tìm điểm nghẽn
- **Giới hạn `max_tokens` thích ứng**: `aiClient.generateText` đọc `settings.max_tokens` trong Cấu hình AI làm giới hạn trên, giá trị bên gọi truyền vượt quá thì tự cắt và in cảnh báo, tránh lỗi 400 do mỗi model có giới hạn khác nhau

### Sửa lỗi

- **Sửa lỗi Gemini `MALFORMED_FUNCTION_CALL`**: trong thân yêu cầu `generateContent`, `aspectRatio` / `numberOfImages` phải đặt thẳng ở cấp đầu của `generationConfig`, không được lồng trong `imageGenerationConfig` (trường này chỉ dành cho API Imagen riêng), viết lồng sẽ làm nhiễu lời gọi công cụ `google:image_gen` bên trong model
- **Sửa lỗi 400 do `max_tokens` vượt giới hạn khi tạo phân cảnh**: bỏ giá trị gắn cứng `32768` trong `episodeStoryboardService.js`, do `settings.max_tokens` của Cấu hình AI quyết định hoặc để model dùng mặc định
- **Sửa lỗi tạo phân cảnh thất bại âm thầm**: thời gian chờ kiểm tra trạng thái của `onGenerateStoryboard` tăng từ 6 phút lên 15 phút; kiểm tra đúng `pollRes.status`, chỉ báo thành công khi `completed`; quá hạn / thất bại thì thông báo rõ
- **Sửa thông báo lỗi HTTP 500 không rõ ràng**: bộ chặn Axios trong `request.js` ghi thông báo lỗi cụ thể của backend vào `error.message`, hết kiểu báo chung chung «Request failed with status code 500»
- **Thử lại khi tải lên dịch vụ lưu ảnh**: `uploadToImageProxy` tải lên thất bại thì tự thử lại tối đa 3 lần, mỗi lần in số thứ tự và thời gian

### Kiến trúc

- Xác nhận `desktop/backend-app` do `copy-backend.js` tự tạo từ `backend-node` lúc build, không cần đồng bộ tay, hằng ngày chỉ cần bảo trì `backend-node`

---

## [1.1.9] - 2026-02-xx

### Thêm mới

- **Chế độ khoá nhà cung cấp**: `config.yaml` thêm mục `vendor_lock`, khi bật sẽ buộc dùng cấu hình nhà cung cấp AI đã chỉ định, người dùng chỉ sửa được API Key và model mặc định, không thêm / xoá cấu hình; exe đóng gói tự đồng bộ chính sách khoá mỗi lần khởi động
- **Làm đẹp giao diện toàn bộ trang**: bốn trang (trang chủ / quản lý phim / trang sản xuất / Cấu hình AI) nâng cấp thống nhất với nền chuyển màu cực quang + Header kính mờ + thẻ kiểu kính; Header đổi sang `sticky` bám đỉnh
- **Logo thương hiệu hai dòng**: góc trên trái đổi thành thiết kế hai dòng «LocalMiniDrama», chữ tím chuyển sắc
- **Thanh đường dẫn (breadcrumb)**: Header trang quản lý phim và trang sản xuất thêm dấu `›` + nhãn tên dự án; nút quay lại chuyển sang bên phải tên dự án
- **Nhà cung cấp ảnh NanoBanana**: thêm NanoBanana làm nhà cung cấp tạo ảnh riêng, hỗ trợ ba model nano-banana-2 / nano-banana-pro / nano-banana
- **Xuất / nhập Cấu hình AI**: một cú nhấp xuất toàn bộ Cấu hình AI ra tệp JSON, đổi máy hoặc chia sẻ trong nhóm chỉ việc nhập vào
- **Trường endpoint cấu hình được**: cấu hình loại ảnh, phân cảnh, video đều có thể tự điền «endpoint gửi» và «endpoint truy vấn»

### Sửa lỗi

- **Cải tiến trích nhân vật**: bỏ giới hạn số lượng cố định sai, đổi thành trích mọi nhân vật có tên trong kịch bản; bỏ trường `personality` không dùng tới, siết ràng buộc xuất tiếng Trung, nhanh hơn khoảng 40%
- **Sửa phân cảnh bị cắt**: `max_tokens` tăng từ 8192 lên 32768, thêm `repairTruncatedJsonArray` sửa thông minh JSON bị cắt
- **Cải tiến ảnh tham chiếu phân cảnh**: ảnh nhân vật và ảnh tham chiếu bối cảnh ưu tiên đọc tệp cục bộ rồi chuyển Base64 truyền cho API ảnh
- **Sửa tham số doubao-seedream**: tên trường ảnh tham chiếu sửa từ `imageUrls` thành `image` theo chuẩn chính thức, tự bỏ tham số `n` và tắt watermark

---

## [1.1.8] - 2026-02-xx

### Thêm mới

- **Cài đặt prompt nâng cao**: trang Cấu hình AI thêm tab «Cài đặt nâng cao (prompt)», tuỳ chỉnh được 9 prompt cốt lõi, sửa xong có hiệu lực ngay; phần định dạng đầu ra JSON được khoá bảo vệ; khôi phục mặc định bất cứ lúc nào
- **Tuỳ chọn nhà cung cấp AI tự định nghĩa**: cuối danh sách nhà cung cấp thêm tuỳ chọn «Tuỳ chỉnh»

### Sửa lỗi

- **Nhiều cải tiến UI/UX**: nền chuyển màu Aurora, thẻ kiểu kính, Logo hai dòng; thống nhất phong cách các trang DramaDetail / FilmCreate / AiConfig
- **Lưu prompt**: prompt tuỳ chỉnh được lưu bền vững bằng SQLite (bảng `prompt_overrides`), backend đệm trong bộ nhớ để đọc nhanh hơn

---

## [1.1.6] - 2026-01-xx

### Thêm mới

- **Xuất / nhập dự án**: đóng gói trọn dự án thành ZIP (gồm ảnh, video, văn bản, cấu hình), đổi máy hay chia sẻ chỉ cần một gói
- **Cài đặt tỉ lệ khung hình**: chọn tỉ lệ khi tạo dự án mới (16:9 / 9:16 / 1:1 / 4:3…), toàn bộ việc tạo sau đó tự thích ứng
- **Mở rộng tham số video**: tạo video hỗ trợ `resolution`, `seed`, `camera_fixed`, `watermark`…
- **Hiển thị tiến độ ghép video**: khi ghép video cả tập, frontend hiện tiến độ ghép theo thời gian thực

### Sửa lỗi

- **Bỏ watermark khi tạo ảnh**: tạo ảnh bằng Volcengine mặc định truyền `watermark: false`
- **Sửa xuất ZIP**: sửa lỗi tệp xuất ra chỉ có 9 byte
- **Sửa liên kết dữ liệu khi nhập**: khi nhập tạo đúng `episode_characters`, sửa lỗi nhập xong không thấy nhân vật / bối cảnh / đạo cụ

---

## [1.1.4] - 2026-01-xx

### Thêm mới

- **Trang quản lý phim**: thêm trang quản lý phim riêng (`/drama/:id`), quản lý tập trung thông tin phim, thư viện tài nguyên của phim và danh sách tập
- **Phân tầng thư viện tài nguyên**: thư viện tài nguyên của phim (lọc theo phim) tách biệt nghiêm ngặt với thư viện tư liệu chung
- **Nhập từ thư viện tư liệu**: ở trang quản lý phim có thể nhập nhân vật / bối cảnh / đạo cụ từ thư viện chung chỉ bằng một cú nhấp
- **Chuyển giao diện sáng / tối**: hỗ trợ chế độ tối / sáng, lựa chọn được lưu lại

---

## [1.1.x] - Các phiên bản đầu

- Dây chuyền tạo một chạm: tự bỏ qua nội dung đã có, thất bại thì tự thử lại tối đa 3 lần
- Hiển thị tiến độ theo thời gian thực: khi dây chuyền chạy hiện ngay từng bước và log lỗi
- Sửa prompt video / ảnh: xem và sửa prompt riêng cho từng phân cảnh
- Cải tiến Cấu hình AI: hỗ trợ kiểm tra kết nối nhiều nhà cung cấp

---

## [1.0.x] - 2026-01-xx

- Khởi động dự án và dựng kiến trúc nền tảng (Vue 3 + Node.js + Electron)
- Tạo kịch bản, trích xuất nhân vật / bối cảnh / đạo cụ
- Quy trình cốt lõi tạo phân cảnh và tạo ảnh / video
- Lưu dữ liệu bằng SQLite
- Đóng gói exe cho Windows
