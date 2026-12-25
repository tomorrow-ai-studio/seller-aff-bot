<div align="center">

# 🎬 LocalMiniStudio

**Công cụ tạo phim ngắn & phim truyện tranh AI chạy trên máy bạn — tải về là dùng, mã nguồn mở hoàn toàn, dữ liệu không rời khỏi máy**

*LocalMiniStudio · AI-powered short drama creator*

[![version](https://img.shields.io/badge/version-1.2.10-blue?style=flat-square)](https://github.com/mrbipss/LocalMiniDrama/releases)
[![license](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows-lightgrey?style=flat-square)](#-bắt-đầu-nhanh)
[![stack](https://img.shields.io/badge/Vue3%20%2B%20Node.js%20%2B%20Electron-informational?style=flat-square)](#-kiến-trúc-dự-án)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square)](https://github.com/mrbipss/LocalMiniDrama/pulls)

**[English](docs/en.md) · Tiếng Việt**

[![GitHub](https://img.shields.io/badge/GitHub-mrbipss%2FLocalMiniDrama-181717?logo=github&style=flat-square)](https://github.com/mrbipss/LocalMiniDrama)

[**⬇️ Tải bản Release**](https://github.com/mrbipss/LocalMiniDrama/releases) · [**🚀 Bắt đầu nhanh**](#-bắt-đầu-nhanh) · [**📖 Cấu hình AI**](docs/configuration.md) · [**🗺 Tài liệu canvas**](docs/plans/2026-06-15-drama-canvas-workflow-plan.md)

</div>

---

<table>
<tr>
<td width="25%" align="center"><b>🔒 Chạy ngay trên máy</b><br/>SQLite + tệp cục bộ, tư liệu không lên đám mây</td>
<td width="25%" align="center"><b>🎬 Trọn quy trình</b><br/>Kịch bản → nhân vật/bối cảnh → phân cảnh → ghép video</td>
<td width="25%" align="center"><b>🤖 Nhiều mô hình</b><br/>Tongyi / Volcengine / Kling / Gemini…</td>
<td width="25%" align="center"><b>🗺 Hai chế độ xem</b><br/>Danh sách để chỉnh chi tiết + canvas để sắp xếp hàng loạt</td>
</tr>
</table>

Công cụ làm phim ngắn AI trên thị trường không ít, nhưng loại thật sự **chạy cục bộ, mở ra là dùng, không đưa tư liệu lên đám mây** thì gần như không có.  
Dự án này được viết từ đầu bằng JavaScript thuần: chỉ cần kết nối API AI của bạn, mở lên là làm được trọn một bộ phim ngắn.

> ✅ Không mất phí thuê bao · ✅ Dữ liệu lưu tại máy · ✅ Hỗ trợ nhiều nhà cung cấp AI · ✅ Mã nguồn mở, tuỳ ý phát triển thêm

---

## 📌 Tin mới nhất (v1.2.10)

- 🆕 **Canvas tự do**: sửa / lưu / tạo / xoá ngay dưới nút, hỗ trợ ảnh thành video với nhiều ảnh tham chiếu và hiển thị trạng thái đang tạo
- 🔧 **Video xAI**: `size` của Grok Imagine chính thức đổi thành `848x480` / `1280x720`…, không còn gửi nhầm `480P`
- 🔧 **Tải video thành phẩm Seedance**: với kênh Seedance 2 giá rẻ, bước tải video (có xác thực) nay tự thử lại và có phương án dự phòng, hạn chế lỗi tải về

Lịch sử đầy đủ → **[CHANGELOG.md](CHANGELOG.md)**

---

## Mục lục

- [Tính năng chính](#-tính-năng-chính)
- [Bắt đầu nhanh](#-bắt-đầu-nhanh)
- [Nhà cung cấp AI](#-nhà-cung-cấp-ai-được-hỗ-trợ)
- [Kiến trúc dự án](#-kiến-trúc-dự-án)
- [Kế hoạch tiếp theo](#-kế-hoạch-tiếp-theo-roadmap)
- [Tham gia đóng góp](#-tham-gia-đóng-góp)

---

## 🎬 Video thực tế do AI tạo

> 3 video dưới đây do **quy trình tự động của phần mềm, chọn Jimeng 1.0**, tạo ra, cho thấy ngoại hình nhân vật nhất quán qua các phân cảnh liên tiếp.

<table>
  <tr>
    <td align="center">
      <video src="anh_du_an/1.mp4" controls width="300"></video><br/>
      <sub>Phân cảnh 1 · Jimeng 1.0</sub>
    </td>
    <td align="center">
      <video src="anh_du_an/2.mp4" controls width="300"></video><br/>
      <sub>Phân cảnh 2 · trang phục nhất quán</sub>
    </td>
    <td align="center">
      <video src="anh_du_an/3.mp4" controls width="300"></video><br/>
      <sub>Phân cảnh 3 · nhân vật thống nhất</sub>
    </td>
  </tr>
</table>

> 💡 Còn hỗ trợ **Seedance 2.0** của Volcengine, Tongyi Wanxiang, Vidu, Kling (gồm cả Omni)…; mô hình càng mới thường cho kết quả càng tốt.

---

## ✨ Tính năng chính

<details open>
<summary><b>🔄 Quy trình sáng tác đầy đủ (bấm để mở/đóng)</b></summary>

| Bước | Chức năng | Mô tả |
|:----:|------|------|
| 1 | **Tạo cốt truyện** | Nhập tóm tắt + phong cách, AI tự viết kịch bản nhiều tập |
| 2 | **Sửa kịch bản** | Quản lý theo tập, sửa nội dung kịch bản tuỳ ý |
| 3 | **Tạo nhân vật** | AI trích danh sách nhân vật, vẽ ảnh tạo hình từng người |
| 4 | **Tạo bối cảnh** | Tự trích bối cảnh từ kịch bản, tạo ảnh nền |
| 5 | **Tạo đạo cụ** | Trích từ kịch bản hoặc thêm tay, tạo ảnh đạo cụ |
| 6 | **Tạo phân cảnh** | Tự tạo kịch bản phân cảnh theo tập (cỡ cảnh/chuyển động máy/lời thoại) |
| 7 | **Tạo ảnh/video** | Tạo ảnh tĩnh và đoạn video cho từng cảnh |
| 8 | **Ghép & dựng phim** | Mở studio để ghép các video phân cảnh, chỉnh cảnh, câu thoại, giọng, phụ đề, hình và tiếng rồi xuất MP4 |

</details>

<details>
<summary><b>⚡ Tạo tự động một chạm · quản lý dự án · sửa phân cảnh</b></summary>

- **Tạo một chạm / Bổ sung rồi tạo**: tự động từ nhân vật đến khi xuất phim của tập; tự bỏ qua nội dung đã có
- **Tự thử lại khi lỗi**: mỗi bước tối đa 3 lần để đối phó giới hạn tần suất; có tiến độ và nhật ký lỗi trực tiếp
- **Xuất/nhập dự án dạng ZIP** · **Thư viện tư liệu chung** · **Khung hình 16:9 / 9:16 / 1:1**
- **Phân cảnh cổ điển / toàn năng** · **Tham chiếu nhiều ảnh `@ảnhN`** · **Nối khung hình cuối** · **Xuất bảng phân cảnh HTML**
- **Sửa toàn văn prompt ảnh/video** · tải lên tay hoặc kéo thả để thay ảnh tham chiếu

</details>

### 🗺 Quy trình trên canvas (kiểu LibTV)

Trang dựng phim / chi tiết phim → **Chế độ canvas** (`/film/:id/canvas`), **dùng chung dữ liệu** với chế độ danh sách:

| Khả năng | Mô tả |
|------|------|
| Luồng theo hàng | Mỗi cảnh một hàng: cổ điển «văn bản → khung đầu/cuối → video»; toàn năng «prompt phân cảnh toàn năng → video» |
| Nút kịch bản | Ở đầu canvas: sửa kịch bản, nhờ AI viết truyện, trích nhân vật/bối cảnh/đạo cụ |
| Bảng thao tác của nút | Bấm vào nút để sửa/tạo ngay bên dưới, không phải chuyển qua danh sách |
| Chuột phải / thanh công cụ | Tạo phân cảnh, tập, nhân vật, bối cảnh, đạo cụ; quét chọn để tạo quy trình |
| Nhóm quy trình | Quét chọn phân cảnh → tạo quy trình → **chạy lại cả nhóm** (chọn được ảnh/video/lồng tiếng) |
| Lưu bố cục | Kéo thả được lưu toạ độ; đường nối cong; chuột trái quét chọn, chuột giữa/phải di chuyển |


### 🤖 Cấu hình AI · 🌓 Giao diện sáng/tối · Prompt tuỳ chỉnh

Cấu hình riêng ba loại mô hình (ảnh/video/văn bản); cấu hình Tongyi/Volcengine một chạm; ghi đè được 9 loại prompt.

---

## 🚀 Bắt đầu nhanh

### Cách 1: tải tệp exe (khuyên dùng)

Vào **[trang tải Releases](https://github.com/mrbipss/LocalMiniDrama/releases)**:

| Phiên bản | Mô tả | Phù hợp |
|------|------|------|
| `LocalMiniDrama x.x.x.exe` | Bản tiêu chuẩn, **kèm dự án mẫu** | Người mới |
| `LocalMiniDrama-Lite-x.x.x.exe` | Bản Lite, dung lượng nhỏ hơn | Khi đã quen quy trình |

Nhấp đúp để chạy → nhập API Key trong «Cấu hình AI» → bắt đầu sáng tác.

> Tệp cấu hình của lần chạy đầu:`%APPDATA%\LocalMiniDrama\backend\configs\config.yaml`

### Cách 2: phát triển từ mã nguồn

> Node.js ≥ 18

```bash
git clone https://github.com/mrbipss/LocalMiniDrama.git
cd LocalMiniDrama

# Backend (cổng 5679)
cd backend-node && npm install
cp configs/config.example.yaml configs/config.yaml   # điền API Key
npm run migrate && npm start

# Frontend (cổng 3013, mở terminal mới)
cd frontweb && npm install && npm run dev
```

Mở `http://localhost:3013` trên trình duyệt, hoặc nhấp đúp **`run_dev.bat`** ở thư mục gốc để khởi động một chạm.

📖 [Hướng dẫn chi tiết phát triển/đóng gói/Docker](docs/quickstart.md) · [Hướng dẫn cấu hình AI](docs/configuration.md)

---

## 🤖 Nhà cung cấp AI được hỗ trợ

| Nhà cung cấp | Văn bản | Ảnh | Video |
|--------|:----:|:----:|:----:|
| Alibaba Cloud DashScope (Tongyi) | ✅ | ✅ | ✅ |
| Volcengine (Doubao / Seedance 2.0) | ✅ | ✅ | ✅ |
| Kling AI (gồm Omni) | — | ✅ | ✅ |
| Agnes AI | ✅ | ✅ | ✅ |
| Google Gemini (Imagen / Veo) | — | ✅ | ✅ |
| Vidu (Shengshu) | — | — | ✅ |
| NanoBanana (gồm qua proxy) | — | ✅ | — |
| Ollama cục bộ và các API tương thích OpenAI | ✅ | — | — |
| API tương thích OpenAI khác | ✅ | ✅ | — |

---

## 🏗 Kiến trúc dự án

```
LocalMiniDrama/
├── backend-node/     # Express + SQLite: tạo/ghép/nhập xuất
├── frontweb/         # Vue 3 + Element Plus + @vue-flow/core
│   └── views/        # FilmList · DramaDetail · FilmCreate · DramaCanvas
├── desktop/          # đóng gói exe bằng Electron
└── docs/             # tài liệu và kế hoạch
```

| Tầng | Công nghệ |
|----|------|
| Frontend | Vue 3 · Vite · Element Plus · Pinia · @vue-flow/core |
| Backend | Node.js · Express · SQLite (better-sqlite3) |
| Desktop | Electron 28 · electron-builder |

---

## 🗺 Kế hoạch tiếp theo (Roadmap)

| Trạng thái | Kế hoạch | Mô tả |
|:----:|------|------|
| ✅ | Seedance 2.0 + chế độ toàn năng | Nhiều ảnh `@ảnhN` · `universal_segment_text` |
| ✅ | Quy trình canvas | Hai chế độ danh sách/canvas · chạy lại cả nhóm · bảng nút |
| 📋 | **Ảnh bối cảnh → ảnh toàn cảnh** | AI mở rộng ảnh tham chiếu thành toàn cảnh siêu rộng/360°, dùng cho chuyển động máy cỡ cảnh lớn và thư viện bối cảnh |
| 📋 | Tự do tải ảnh tham chiếu phân cảnh | Dùng ảnh bất kỳ làm tham chiếu |
| 📋 | Tự chọn ảnh tham chiếu | Chỉ định tay tham chiếu nhân vật/bối cảnh khi tạo ảnh |
| 📋 | Tạo video từ ảnh lưới | Ảnh ghép nhiều khung làm đầu vào video (một số mô hình đã hỗ trợ sẵn) |

> Bạn muốn nhận làm một tính năng hay góp ý? → [New Issue](https://github.com/mrbipss/LocalMiniDrama/issues/new)

<details>
<summary><b>📋 Điểm nổi bật của các phiên bản cũ (v1.2.3 trở về trước)</b></summary>

- **v1.2.3** Lời dẫn cho phân cảnh · xuất SRT lời dẫn
- **v1.2.2** Chế độ khung liền mạch · nhập tiểu thuyết/văn bản dài · tự giải nén ffmpeg
- **v1.2.1** Kling · lịch sử phiên bản video · «Thêm vào tập này» cho bối cảnh/đạo cụ
- **v1.1.x** Kịch bản nhiều tập · AI chạy song song · lưới 4 ô · tạo ảnh/video hàng loạt…

Xem **[CHANGELOG.md](CHANGELOG.md)**

</details>

---

## 🎯 Dành cho ai

| Người dùng | Tình huống |
|------|------|
| 📹 Nhà sáng tạo nội dung | Sản xuất hàng loạt phim ngắn AI / phim truyện tranh |
| 🔒 Người coi trọng riêng tư | Tư liệu và kịch bản nằm hoàn toàn trên máy |
| 🛠 Lập trình viên | Phát triển thêm, tích hợp thêm nhà cung cấp AI mới |
| 🌱 Người mới tìm hiểu | Trải nghiệm trọn quy trình video AI với chi phí thấp |

---

## 📄 License

[MIT](LICENSE)

---

<div align="center">

**Nếu dự án giúp ích cho bạn, hãy bấm ⭐ Star — đó là lời động viên lớn nhất dành cho tác giả!**

[⬇️ Tải ngay](https://github.com/mrbipss/LocalMiniDrama/releases) · [📖 Tài liệu bắt đầu nhanh](docs/quickstart.md) · [🗺 Tài liệu canvas](docs/plans/2026-06-15-drama-canvas-workflow-plan.md)

</div>

### Ảnh và video với Pixel Router

Trong «Cấu hình AI», nhập `cau_hinh_trung_chuyen/PixelRouter-quoc-te.json`, điền khoá chính thức cho từng mục rồi chọn mô hình ảnh, ảnh phân cảnh hoặc video. Mặc định dùng Seedream 5.5 và Muse Video 2, cũng có thể chọn auto. Mỗi lần tạo ảnh tối đa 0,10 USD, mỗi lần tạo video tối đa 0,80 USD. Ảnh tham chiếu và khung đầu/cuối cần là liên kết HTTPS, tư liệu cục bộ sẽ không tự tải lên. Nếu việc tạo video bị gián đoạn, hãy tra cứu bằng ID tác vụ ban đầu để tránh gửi trùng.

### MuseAI (văn bản, ảnh, video, giọng đọc)

Trong «Cấu hình AI», thêm cấu hình và chọn nhà cung cấp **MuseAI (museai.vn)**, hoặc nhập `cau_hinh_trung_chuyen/MuseAI.json` để có sẵn đủ các loại. Khoá API tạo tại [museai.vn/api](https://museai.vn/api). Khoá theo gói dùng được cho mọi loại; khoá trả theo lượt chỉ dùng được cho ảnh và video. Ảnh tham chiếu trên máy được thu nhỏ rồi gửi kèm yêu cầu. Video chỉ có khung 16:9 hoặc 9:16, dài từ 5 giây; nếu MuseAI không nhận cảnh dưới 10 giây, ứng dụng tự gửi lại với 10 giây.

### Frontie (văn bản, ảnh, video)

1. Tạo khoá tại <https://frontie.stream/keys>.
2. Vào **Cấu hình AI → Thêm cấu hình**, chọn nhà cung cấp **Frontie (frontie.stream)** rồi dán khoá. Địa chỉ `https://media.frontie.stream/v1` được điền sẵn. Có thể nhập cả bốn loại từ `cau_hinh_trung_chuyen/Frontie.json`.
3. **Kiểm tra kết nối** chỉ đọc danh sách mô hình nên không tốn phí.

Chế độ toàn năng (gửi nhiều ảnh tham chiếu) tự nhận theo mô hình. Bốn mô hình không hỗ trợ: `minimax/hailuo-2.3`, `minimax/hailuo-3-standard`, `runway/gen-4.5`, `x-ai/grok-imagine-video-1.5-lite`. Mô hình mới chưa có trong danh sách thì tự bật **Xác nhận hỗ trợ chế độ toàn năng**.

Thời lượng, tỉ lệ và độ phân giải được đưa về mức mô hình nhận, nên giá có thể khác dự tính: `google/veo-3.1-lite` luôn là 8 giây, `klingai/kling-4.0` từ 8 giây trở lên. Frontie không có giọng đọc.
