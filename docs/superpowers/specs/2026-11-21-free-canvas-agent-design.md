# Thiết kế canvas tự do và tác tử canvas

Ngày: 2026-11-21  
Trạng thái: đã chốt (chờ triển khai)

## Bối cảnh

`/film/:id/canvas` hiện tại là khung nhìn cấu trúc của một bộ phim. Các nút được chiếu ra từ nhân vật, bối cảnh, đạo cụ, tập, kịch bản, phân cảnh và media, toạ độ chỉ lưu trong `metadata.canvas_layout`. Ngăn trợ lý sửa bảng theo phim hiện tại, không sở hữu canvas.

Canvas tự do là một đồ thị khác, có lối vào riêng ở trang chủ. Tài liệu tự lưu các nút và đường nối. Tác tử chỉ sửa đồ thị này bằng lệnh, và chạy trọn chuỗi kịch bản, phân cảnh, tạo ảnh, tạo video, lồng tiếng và ghép video. Khi cần đưa vào danh sách, xuất hoặc dùng canvas cũ, người dùng bấm «Chuyển thành dự án» để ghi thành một bộ phim.

Tham khảo Freezone của dramaclaw: đồ thị là nội dung chính, việc ghi dựa trên biên nhận lệnh, bước tốn phí phải xác nhận trước. Không sao chép mã của dự án đó. `/film/:id/canvas`, chế độ danh sách và trợ lý ghi nhớ theo phim giữ nguyên. Biểu mẫu một lần «Sáng tác tự do» hiện có không bị thay thế, lối vào vẫn để thu gọn.

## Tóm tắt quyết định

| Quyết định | Lựa chọn |
|------|------|
| Lối vào | «Canvas tự do» ở trang chủ. Danh sách `/studio`, soạn thảo `/studio/:id` |
| Nguồn chuẩn | Tài liệu canvas. Trong lúc tạo nội dung không ghi vào các bảng phim |
| Canvas cũ | Tiếp tục chỉ đọc các bảng phim |
| Tác tử | Mỗi canvas có `canvas-assistant` riêng, không dùng lại công cụ của trợ lý phim |
| Hội thoại | Mỗi canvas một luồng. `threadId` là `studio-<id canvas>`, bộ nhớ vẫn dùng `data/agent.db` |
| Tạo nội dung | Văn bản, tạo ảnh, tạo video, lồng tiếng, ghép ffmpeg đều đi qua dịch vụ sẵn có |
| Xác nhận tốn phí | Tạo ảnh, tạo video, lồng tiếng không gọi nhà cung cấp trước khi bấm cho phép |
| Chuyển thành dự án | Chỉ có nút ở thanh trên. Chuyển lại thì cập nhật cùng bộ phim |
| Xoá nút | Chỉ thực thi sau khi bấm cho phép trong hội thoại |

Không làm: toàn cảnh 360, thế giới 3D, tiền dựng hình, tác phẩm HTML, nút kỹ năng, bóc tách video, cắt lưới, đồ hoạ vector, ảnh động, nhiều luồng hội thoại, đối soát thời gian thực giữa canvas và bảng phim, biến việc chuyển thành dự án thành lệnh của tác tử.

## Dữ liệu

Bảng mới `free_canvases`:

| Cột | Ý nghĩa |
|----|------|
| `id` | khoá chính |
| `title` | tiêu đề |
| `revision` | số nguyên, mỗi lần ghi thành công tăng 1 |
| `aspect_ratio` | `9:16` (mặc định), `16:9`, `1:1` |
| `materialized_drama_id` | id phim sau khi chốt, chưa chốt thì để trống |
| `document` | JSON: `viewport`, `nodes`, `edges` |
| `created_at` / `updated_at` | thời gian |

Phong cách không đặt ở cột của canvas, chỉ đặt trong nút phong cách. `update_canvas` chỉ sửa tiêu đề và tỉ lệ.

Tệp tải lên đặt ở `storage/free-canvases/<canvasId>/uploads/`. Tạo ảnh, tạo video, lồng tiếng, ghép video nếu đường dẫn do dịch vụ sẵn có quyết định thì nút ghi lại `local_path` và url trả về.

Trường chung của nút: `id`, `type`, `position`, `data`, `status`, `error`, `parent_id`. `status` là `idle`, `awaiting_confirm`, `running`, `succeeded`, `failed`. Server tạo `id`. Tác tử không được ghi `status`, `error`, id bản ghi tạo, địa chỉ tệp.

| Loại | Trường ghi được | Trường của server |
|------|----------|------------|
| `text` | `text` | không có |
| `script` | `title`, `premise`, `text` | không có |
| `character` | `name`, `prompt` | `generation_id`, `image_url`, `local_path` |
| `scene` | `name`, `prompt` | như trên |
| `prop` | `name`, `prompt` | như trên |
| `storyboard` | `shot_number`, `action`, `dialogue`, `prompt`, `duration` | không có. Thời lượng chỉ cho phép 3, 5, 8, 10, mặc định 5 |
| `upload` | không có. Tệp chỉ được ghi qua API tải lên | `image_url`, `local_path`, `source_file_name` |
| `image` | `prompt`. Có thể bỏ qua, khi chạy sẽ lấy từ thượng nguồn | `aspect_ratio` để trống thì dùng tỉ lệ canvas; `generation_id`, `image_url`, `local_path` |
| `video` | `prompt`, `duration`. Đều có thể bỏ qua | `generation_id`, `video_url`, `local_path` |
| `audio` | `text`, `voice_id`. Đều có thể bỏ qua | `audio_url`, `local_path` |
| `compose` | không có | `video_url`, `local_path` |
| `style` | `text` | không có |
| `group` | `title` | không có. Nút con dùng `parent_id` |

Sau khi chốt, `data.bound_id` của nút ghi id dòng tương ứng trong dự án. Trường này chỉ do thao tác chốt ghi.

Giới hạn độ dài văn bản: nội dung kịch bản 20000, tiền đề 2000, prompt 2000, hành động 500, lời thoại 300, tên hiển thị của nút 80.

## Đường nối

Cạnh: `id`, `source`, `target`, `relation`. Không cho phép tạo chu trình.

| `relation` | Điểm đầu → điểm cuối được phép |
|------------|-------------------|
| `prompt_for` | văn bản hoặc phong cách → kịch bản, phân cảnh, ảnh, video. Kịch bản → phân cảnh. Phân cảnh → ảnh hoặc video. Một ảnh tối đa một `prompt_for` đến từ phân cảnh. Một phân cảnh tối đa một cạnh vào từ kịch bản |
| `media_input_for` | ảnh tải lên → ảnh hoặc video. Ảnh → video. Một video tối đa 9 `media_input_for` từ ảnh/ảnh tải lên (nhiều ảnh tham chiếu) |
| `context_for` | nhân vật, bối cảnh, đạo cụ → phân cảnh hoặc ảnh |
| `composition_input_for` | video hoặc lồng tiếng → ghép video |

Khi không có toạ độ, server xếp phân cảnh bên phải kịch bản và trải theo chiều dọc, ảnh bên phải phân cảnh tương ứng, video ở bên phải nữa, lồng tiếng bên dưới video, ghép video ở ngoài cùng bên phải chuỗi. Toạ độ sau khi kéo tay được ghi vào tài liệu.

## Lệnh

Trừ lệnh đọc và `select_nodes`, lệnh ghi đều mang `revision` mà bên gọi đang thấy. Không khớp thì từ chối cả lệnh, tài liệu không đổi, phản hồi kèm `revision` hiện tại. Tác tử đọc lại rồi thử lại một lần.

Biên nhận thành công: `ok`, `revision` mới, id chính thức của nút mới tạo, id các nút đã sửa, một câu tóm tắt tiếng Việt. Biên nhận thất bại: `ok: false` và lý do bằng tiếng Việt. Giao diện làm mới theo biên nhận. Câu trả lời của model không sửa tài liệu.

| Lệnh | Tác dụng |
|------|------|
| `get_canvas` | tóm tắt: loại, trạng thái, số cảnh, văn bản rút gọn, đường nối, revision. Không ghi tài liệu |
| `get_node` | toàn văn của một nút |
| `create_node` | tạo một nút. Trong cùng một `apply_ops` có thể dùng id tạm |
| `add_next_node` | thêm nút hạ nguồn từ một nút và nối lại. Khi không chỉ định loại: kịch bản→phân cảnh, phân cảnh→ảnh, ảnh→video, video→ghép video. Văn bản, nhân vật, bối cảnh, đạo cụ, ảnh tải lên, lồng tiếng, phong cách, nhóm, ghép video không có bước kế mặc định, bắt buộc kèm loại đích |
| `update_node` | chỉ sửa trường ghi được của loại đó |
| `create_edge` / `delete_edges` | nối, gỡ. Gỡ đường nối không cần cho phép |
| `move_nodes` | sửa toạ độ |
| `layout_nodes` | sắp xếp lại các nút chỉ định theo quy tắc mặc định ở trên; không chỉ định thì sắp xếp cả đồ thị |
| `group_nodes` | tạo nhóm và đặt `parent_id` cho nút con |
| `select_nodes` | không sửa tài liệu, không tăng revision. Qua SSE cho giao diện chọn các nút này |
| `update_canvas` | sửa tiêu đề, tỉ lệ |
| `apply_ops` | các thao tác tạo, sửa, nối, gỡ, di chuyển, sắp xếp, nhóm ở trên, mỗi lô tối đa 40 bước, hoặc thành công hết hoặc thất bại hết, chỉ tăng một revision. Không được chứa xoá nút và chạy |
| `delete_nodes` | xoá nút và đường nối của nó. Phải bấm cho phép trước. Xoá nhóm chỉ bỏ khung nhóm, nút con ở lại; muốn xoá cả nút con thì thẻ xin phép phải liệt kê các nút con |
| `run_node` | xem mục kế tiếp |

Phân cảnh đã nối với ảnh hoặc video không được gỡ rồi dựng lại trong cùng một lô `apply_ops`. Phải đi qua `delete_nodes` trước.

Người dùng gõ chữ, kéo thả, tải lên trên giao diện đều đi qua cùng cơ chế ghi và kiểm tra phiên bản. Lưu khi kéo thả cần debounce, vẫn mang `revision`.

## Chạy

`run_node` có thể mang nhiều id nút cùng một hành động.

| Nút | Hành động | Thực thi |
|------|------|------|
| kịch bản | `generate_text` | dùng ngay model văn bản mặc định, ghi vào `text` theo tiền đề, phần thân đã có và nội dung bổ sung lần này |
| kịch bản | `split_storyboards` | dùng ngay model văn bản. Chỉ cho phép khi kịch bản chưa có phân cảnh. Sau khi trả về thì ghi một lần toàn bộ phân cảnh và đường nối. Quá 30 cảnh thì từ chối cả lần, không tạo nút nào. Model lỗi cũng không tạo nút |
| phân cảnh | `generate_text` | sửa ngay hành động, lời thoại, prompt của cảnh này theo kịch bản thượng nguồn |
| nhân vật, bối cảnh, đạo cụ, ảnh | `generate_image` | sau khi bấm cho phép thì đi qua chức năng tạo ảnh sẵn có. Không gọi các hàm ghi vào bảng nhân vật, bảng bối cảnh, bảng đạo cụ |
| video | `generate_video` | sau khi bấm cho phép thì đi qua chức năng tạo video sẵn có. Yêu cầu mang prompt đã ghép, thời lượng, tỉ lệ và địa chỉ ảnh thượng nguồn, `drama_id` và `storyboard_id` để trống. Nếu lối vào hiện tại bắt buộc id phân cảnh thì thêm một lối vào không ghi bảng phân cảnh, bản ghi vẫn vào bảng video sẵn có |
| lồng tiếng | `generate_audio` | sau khi bấm cho phép thì đi qua `ttsService.synthesize` sẵn có. `voice_id` để trống thì giống khi chế độ danh sách không chỉ định giọng |
| ghép video | `compose_video` | chạy ngay chức năng ghép ffmpeg sẵn có. Không gọi nhà cung cấp |

Văn bản, ảnh tải lên, phong cách, nhóm không có hành động chạy.

Mỗi canvas cùng lúc chỉ có một thẻ chưa xác nhận. Khi đã có thẻ, yêu cầu tạo ảnh, tạo video, lồng tiếng mới bị từ chối ngay. Trước khi cho phép không chèn bản ghi tạo nội dung. Server ghi các nút này thành `awaiting_confirm` và tăng `revision`, biên nhận là `{ ok: true, pending: true, revision, nodeIds, summary }`. Sau khi tải lại, toàn bộ nút `awaiting_confirm` được ghép lại thành thẻ này. Từ chối thì tác tử nhận «người dùng đã huỷ lần tạo này», nút trở về `idle`. Cho phép thì nút chuyển `running` và ghi mã tác vụ. Phê duyệt xoá nút còn treo được lưu theo cơ chế phê duyệt treo của trợ lý phim, tải lại vẫn bấm cho phép hoặc từ chối được.

Khi chạy, server ghép prompt và ghi lại vào nút đúng chuỗi đã gửi đi:

- Ảnh: `prompt` của chính nút, không có thì dùng `prompt` của phân cảnh thượng nguồn, rồi thêm nhân vật, bối cảnh, đạo cụ của `context_for`. Các nút phong cách đi vào qua `prompt_for` được nối phía sau theo id nút tăng dần. Khi ghép prompt video cũng nối các từ phong cách này.
- Video: `prompt` và `duration` của chính nút, không có thì dùng của phân cảnh. Có cạnh ảnh đi vào thì lấy ảnh đó làm hình đầu vào.
- Lồng tiếng: `text` của chính nút, không có thì dùng lời thoại của phân cảnh thượng nguồn.
- Ghép video: theo số cảnh của phân cảnh, sau đó theo thứ tự đường nối. Lồng tiếng có nối thì trộn vào. Bất kỳ video nào không có tệp, hoặc máy không có ffmpeg, thì nút ghép video là `failed`, `error` ghi rõ cảnh nào hoặc thiếu ffmpeg.

Tác vụ kết thúc thì backend ghi lại vào nút và tăng `revision`. Khi ghi lại thì so theo revision hiện tại, xung đột thì đọc lại rồi ghi, tránh đè mất thao tác kéo tay hoặc lệnh. Đóng trang vẫn ghi xong. Tác tử dùng `get_node` để xem kết quả.

Khi thiếu cấu hình văn bản, tạo ảnh, tạo video hoặc lồng tiếng thì không sửa nội dung tài liệu, lỗi là «Vui lòng thêm mô hình tương ứng trong cấu hình AI trước». Thất bại ở bước tốn phí không tự thử lại.

Khi trợ lý khởi tạo thất bại, sửa tay và nút ở thanh trên vẫn dùng được, vùng hội thoại hiển thị trợ lý chưa sẵn sàng.

## Chuyển thành dự án

Nút ở thanh trên, hiện hộp xác nhận trước. Chỉ mang theo các nút đi tới được theo đường nối từ kịch bản đã chọn. Có nhiều kịch bản thì phải chọn một. Không có kịch bản nhưng có phân cảnh thì ghi vào tập 1 theo số cảnh, nội dung kịch bản để trống. Hộp xác nhận liệt kê số lượng nhân vật, bối cảnh, đạo cụ, phân cảnh, cùng ảnh, video, lồng tiếng có tệp và có video thành phẩm hay chưa.

Lần đầu tạo một bộ phim mới, tiêu đề dùng tiêu đề canvas, tỉ lệ ghi vào metadata của phim, và ghi `materialized_drama_id`. Phong cách phim lấy từ các nút phong cách nối vào chuỗi này, nhiều nút thì ghép thành một đoạn bằng dấu phẩy theo id nút tăng dần, không có thì để trống.

| Nút | Ghi vào |
|------|------|
| kịch bản | tiêu đề và `script_content` của tập 1. Cập nhật một dòng, không gọi hàm lưu có xoá mềm các tập khác |
| nhân vật | tên, prompt ngoại hình, địa chỉ ảnh của nhân vật trong phim đó |
| bối cảnh | tên địa điểm, prompt, địa chỉ ảnh |
| đạo cụ | tên, prompt, địa chỉ ảnh |
| phân cảnh | số cảnh, hành động, lời thoại, thời lượng, `image_prompt`, `video_prompt`. Bối cảnh của `context_for` ghi vào `scene_id`, nhân vật ghi vào danh sách nhân vật của cảnh đó |
| ảnh, video, lồng tiếng | không tạo lại. Tệp chưa nằm trong thư mục của phim thì sao chép vào kho của phim trước rồi mới gắn địa chỉ vào phân cảnh; nút trên canvas vẫn trỏ tới tệp gốc. Bản ghi tạo nội dung được bổ sung id phim và id phân cảnh |
| ghép video | không nén lại. Ghi cho tập này một bản ghi ghép video trỏ tới tệp thành phẩm đã sao chép |

Nút `failed` hoặc không có tệp chỉ ghi phần chữ. Cảnh sao chép thất bại cũng chỉ ghi phần chữ, kết quả nêu rõ thiếu tệp của cảnh nào.

Toàn bộ lần chốt là một giao dịch database. Thất bại thì rollback, không để lại nửa bộ phim, cũng không ghi `materialized_drama_id` và `bound_id`.

Chuyển lại thì cập nhật cùng bộ phim: dòng đã có `bound_id` được cập nhật từng dòng, nút mới mới chèn thêm. Nhân vật, bối cảnh, đạo cụ, phân cảnh đã gỡ khỏi canvas nhưng còn trong dự án được liệt kê trong hộp xác nhận, mặc định không xoá, tích chọn mới xoá.

Xong thì có lối mở chế độ danh sách của bộ phim đó. Từ đó chế độ danh sách và canvas cũ sửa các bảng phim, canvas tự do sửa tài liệu. Muốn dự án theo kịp canvas thì bấm chốt thêm lần nữa.

## API

Tất cả nằm dưới `/api/v1` sẵn có.

- `GET /free-canvases`, `POST /free-canvases`: liệt kê và tạo canvas trống mới.
- `GET /free-canvases/:id`: đọc tài liệu.
- `POST /free-canvases/:id/commands`: lối vào lệnh dùng chung cho chỉnh sửa tay và tác tử, body gồm tên lệnh, tham số, `revision`.
- `POST /free-canvases/:id/upload`: ghi tệp vào nút tải lên.
- `POST /free-canvas-agent/chat`: SSE. Body `{ message, canvasId }`. Dạng sự kiện giống trợ lý phim hiện có, thêm sự kiện `select`.
- Cho phép, từ chối: giữ dạng API phê duyệt sẵn có, phân biệt xoá nút và lần chạy tốn phí.
- `POST /free-canvases/:id/materialize`: body chứa id nút kịch bản đã chọn và danh sách `bound_id` cần xoá được tích trong hộp xác nhận.

Danh sách công cụ của trợ lý phim không thêm lệnh canvas. Id canvas chỉ lấy từ ngữ cảnh yêu cầu, id canvas mà model viết trong tham số bị bỏ qua.

## Kiểm thử

Backend `node --test`, model văn bản và tạo ảnh, tạo video, lồng tiếng thay bằng bản giả:

- `apply_ops` dựng được kịch bản → phân cảnh → ảnh. Đường nối sai, tạo chu trình, bước thứ 41, sửa trường của server thì cả lô không có hiệu lực.
- Từ chối khi revision không khớp.
- `delete_nodes` chưa được cho phép thì không xoá. Xoá nhóm thì nút con vẫn còn.
- `generate_text` và `split_storyboards` của kịch bản ghi lại vào nút. Hạ nguồn đã có ảnh thì từ chối tách. Quá 30 cảnh thì từ chối và không để lại nút.
- Tạo ảnh, tạo video, lồng tiếng trước khi cho phép không tạo bản ghi tạo. Sau khi cho phép mới gọi dịch vụ, id phim để trống, nút ghi mã tác vụ.
- Tác vụ xong thì ghi địa chỉ tệp vào nút; xung đột với một lần lưu kéo thả đồng thời thì địa chỉ vẫn còn.
- Prompt ảnh chứa từ phong cách và ngữ cảnh nhân vật.
- Chốt tạo phim, tập, nhân vật, bối cảnh, đạo cụ, phân cảnh và gắn ảnh đã có. Chuyển lại cập nhật cùng bộ phim. Không tích chọn thì phân cảnh đã gỡ khỏi canvas vẫn còn. Giao dịch lỗi giữa chừng thì cả phim lẫn `materialized_drama_id` đều không lưu lại. Sao chép tệp thất bại thì cảnh đó vẫn có chữ, không có địa chỉ ảnh.

Frontend đưa các hàm thuần vào `node --test`: đường nối có hợp lệ không, biên nhận được gộp vào tài liệu thế nào, ngôn ngữ tự nhiên của trợ lý không sửa đồ thị, một canvas chỉ có một thẻ xác nhận, số lượng trong hộp xác nhận chốt dự án.

Triển khai chia bốn giai đoạn, hành vi lấy tài liệu này làm chuẩn: tài liệu và sửa tay, lệnh và hội thoại, chạy, chuyển thành dự án.
