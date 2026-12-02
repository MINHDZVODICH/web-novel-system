# Sequence diagram theo use case — mô tả bằng ngôn ngữ tự nhiên

Bộ 14 tệp mô tả bằng ngôn ngữ tự nhiên (tiếng Việt) của các sơ đồ tuần tự, vẽ lại luồng xử lý của
các use case đã chọn. Mỗi tệp vừa có phần văn xuôi dễ đọc, vừa giữ lại khối sơ đồ Mermaid tương ứng
để render thành ảnh. Toàn bộ nội dung giữ nguyên tinh thần của bộ sơ đồ gốc — kiến trúc 6 lớp và 4
UML/HTTP rule của đồ án. Mô tả tập trung vào **thiết kế đích REST trên AWS** trong
[`openapi.yaml`](../../openapi.yaml) và [`API_SPEC.md`](../../API_SPEC.md), không mô tả bản demos
chạy trên `localStorage` hiện tại.

## Cách đọc chung

Sáu lớp xuất hiện theo đúng thứ tự từ trái sang phải trong mọi luồng xử lý:

```text
User (Actor) → Frontend (React + Axios) → API Gateway / Controller
             → Service / Business Logic → Repository / Data Access → Database (RDS)
```

Chỉ thêm thành phần `Message Queue SQS` khi use case có tác vụ nền.

Mỗi tệp đều được viết theo cùng một khuôn:

| Phần | Ý nghĩa |
| --- | --- |
| Bảng thông tin | Use case nguồn, tác nhân, API chính, lớp kiến trúc tham gia |
| Sơ đồ | Khối mã Mermaid `sequenceDiagram` của use case, dùng để render thành ảnh SVG/PNG |
| Tóm tắt | Hai ba câu nêu bản chất của luồng xử lý |
| Diễn biến từng bước | Đánh số theo đúng thứ tự thông điệp của sơ đồ, viết thành đoạn văn: ai gọi gì, tầng nào xử lý, mã HTTP trả về |
| Các nhánh rẽ | Mô tả văn bản cho mọi khung `alt` / `opt` / `loop`: điều kiện và kết quả từng nhánh |
| Xử lý bất đồng bộ | Phần outbox → SQS → worker → email SES / ghi log kiểm toán (nếu sơ đồ có) |
| Đối chiếu quy tắc | Đoạn văn đối chiếu 4 quy tắc của đồ án |

Bốn luật được áp dụng thống nhất trong mọi tệp:

1. **Đồng bộ / bất đồng bộ** — mọi lời gọi Frontend → Controller là HTTP đồng bộ và có chờ phản hồi;
   email, ghi log và tin nhắn hàng đợi được mô tả là xử lý nền, tách khỏi đường trả lời HTTP.
2. **HTTP method và status code** — mỗi lời gọi lên Controller giữ rõ `GET` / `POST` / `PUT` /
   `PATCH` / `DELETE` kèm mã trạng thái, phân biệt thành công (`200`, `201`) và thất bại
   (`400`, `401`, `403`, `404`, `409`, `429`, `500`).
3. **Single Responsibility** — Controller chỉ validate và gọi Service; Service chứa nghiệp vụ và chỉ
   nói chuyện với Repository; Repository là tầng duy nhất chạm vào Database.
4. **Combined fragment UML** — mọi điều kiện đều được mô tả trong phần `Các nhánh rẽ`, tương ứng
   các khung `alt`, `opt` hoặc `loop` của sơ đồ gốc.

## Danh sách sơ đồ

| Use case | Tệp mô tả | API chính |
| --- | --- | --- |
| 4.2 Quản lý feedback | [`4.2.quan-ly-feedback.md`](4.2.quan-ly-feedback.md) | `GET /admin/feedback`, `PATCH /admin/feedback/{postId}` |
| 4.5 Quản lý chính sách | [`4.5.quan-ly-chinh-sach.md`](4.5.quan-ly-chinh-sach.md) | `GET|PUT /admin/policies/{slug}`, `POST /admin/policies/{slug}/restorations` |
| 6.3 Quản lý truyện cá nhân | [`6.3.quan-ly-truyen-ca-nhan.md`](6.3.quan-ly-truyen-ca-nhan.md) | `PUT|DELETE /me/bookmarks/{workId}`, `PUT /me/history/{workId}` |
| 6.4 Xem lịch sử đọc truyện | [`6.4.xem-lich-su-doc-truyen.md`](6.4.xem-lich-su-doc-truyen.md) | `GET /me/history`, `DELETE /me/history`, `POST /me/history-restorations` |
| 6.5 Xem danh sách truyện theo dõi | [`6.5.xem-danh-sach-truyen-theo-doi.md`](6.5.xem-danh-sach-truyen-theo-doi.md) | `GET /me/bookmarks`, `POST /me/bookmark-batches`, `GET /me/bookmark-export` |
| 6.6 Tương tác (bình luận, trả lời, thích) | [`6.6.tuong-tac.md`](6.6.tuong-tac.md) | `POST /posts`, `PUT|DELETE /posts/{postId}/vote` |
| 7.2 Xem danh sách thông báo | [`7.2.xem-danh-sach-thong-bao.md`](7.2.xem-danh-sach-thong-bao.md) | `GET /me/notifications`, `PATCH /me/notifications/{notificationId}`, `POST /me/notification-read-batches` |
| 8.5 Báo cáo nội dung | [`8.5.bao-cao-noi-dung.md`](8.5.bao-cao-noi-dung.md) | `POST /reports` |
| 9.1 Tạo và quản lý danh sách truyện | [`9.1.tao-va-quan-ly-danh-sach-truyen.md`](9.1.tao-va-quan-ly-danh-sach-truyen.md) | `POST /lists`, `PATCH /lists/{listId}`, `PUT /lists/{listId}/items`, `DELETE /lists/{listId}` |
| 9.2 Lưu danh sách của người khác | [`9.2.luu-danh-sach-cua-nguoi-khac.md`](9.2.luu-danh-sach-cua-nguoi-khac.md) | `GET /catalog/lists/{slug}`, `PUT|DELETE /me/saved-lists/{listId}` |
| 9.3 Xem danh sách công khai | [`9.3.xem-danh-sach-cong-khai.md`](9.3.xem-danh-sach-cong-khai.md) | `GET /lists`, `GET /catalog/lists/{slug}`, `GET /posts` |
| 9.4 Quản lý bookmark | [`9.4.quan-ly-bookmark.md`](9.4.quan-ly-bookmark.md) | `POST /me/bookmark-batches`, `GET /me/bookmark-export`, `POST /me/bookmark-imports` |
| 13.1 Gửi liên hệ | [`13.1.gui-lien-he.md`](13.1.gui-lien-he.md) | `POST /contact-messages` |
| 15.1 Quản lý hộp thư liên hệ | [`15.1.quan-ly-hop-thu-lien-he.md`](15.1.quan-ly-hop-thu-lien-he.md) | `GET /admin/contact-messages`, `PATCH /admin/contact-messages/{messageId}` |

Mỗi tệp có cấu trúc: bảng thông tin (use case nguồn, API, tác nhân, lớp kiến trúc) → sơ đồ Mermaid →
tóm tắt → diễn biến từng bước → các nhánh rẽ → xử lý bất đồng bộ → đối chiếu 4 quy tắc.

## Hiển thị sơ đồ

Sơ đồ viết bằng Mermaid (`sequenceDiagram`) nên hiển thị trực tiếp trên GitHub, GitLab, VS Code
(Mở file Markdown với extensions Mermaid) hoặc trình xem Mermaid bất kỳ. Để xuất tệp ảnh, dùng
[Mermaid CLI](https://github.com/mermaid-js/mermaid-cli) (cần Node.js):

```bash
# cài một lần (hoặc dùng npx như các lệnh bên dưới, không cần cài)
npm install -g @mermaid-js/mermaid-cli

# tạo thư mục kết quả — Mermaid CLI KHÔNG tự tạo thư mục, thiếu là báo lỗi
#   "Output directory ... doesn't exist"
mkdir docs/sequence-diagram/out

# render một sơ đồ cụ thể
npx -y @mermaid-js/mermaid-cli -i docs/sequence-diagram/4.2.quan-ly-feedback.md -o docs/sequence-diagram/out/4.2.quan-ly-feedback.svg
```

Render toàn bộ 14 sơ đồ trong một lần chạy (PowerShell, chạy từ thư mục gốc repo):

```powershell
New-Item -ItemType Directory -Force docs/sequence-diagram/out | Out-Null
Get-ChildItem docs/sequence-diagram/*.md |
    Where-Object { $_.Name -ne 'README.md' } |
    ForEach-Object {
        npx -y @mermaid-js/mermaid-cli -i $_.FullName -o "docs/sequence-diagram/out/$($_.BaseName).svg"
    }
```

> Với đầu vào là tệp Markdown, Mermaid CLI tự tìm khối ` ```mermaid ` và thêm số thứ tự vào tên tệp
> kết quả: `docs/sequence-diagram/out/4.2.quan-ly-feedback.svg` cho ra
> `docs/sequence-diagram/out/4.2.quan-ly-feedback-1.svg`. Tệp `.svg` này có thể mở bằng trình duyệt
> web bất kỳ. Thư mục `out/` đã nằm trong [`.gitignore`](../../.gitignore) nên ảnh render không được
> git theo dõi.

## Ghi chú đối chiếu

- Endpoint và mã trạng thái lấy từ [`openapi.yaml`](../../openapi.yaml) (120 operations) và
  [`API_SPEC.md`](../../API_SPEC.md) (envelope `{success,data,meta}`, mã lỗi `AUTH_401`,
  `VALIDATION_400`, `NOT_FOUND_404`, `CONFLICT_409`, `RATE_LIMIT_429`, `SERVER_500`).
- Các use case liên quan: đặc tả gốc trong [`../use-case/`](../use-case/), kiểm thử trong
  [`../use-case/kiem-thu-use-case.md`](../use-case/kiem-thu-use-case.md).
- Use case 6.5 và 9.4 dùng chung `GET /me/bookmarks` nhưng 6.5 tập trung xem/lọc, 9.4 tập trung
  thống kê, thao tác hàng loạt và xuất/nhập.
- Tệp mô tả giữ nguyên nội dung của sơ đồ gốc: thứ tự thông điệp, mã trạng thái và các nhánh
  `alt` / `opt` / `loop` được thể hiện đồng thời bằng khối Mermaid và bằng văn bản tiếng Việt ở các
  mục `Diễn biến từng bước` và `Các nhánh rẽ`, tiện đối chiếu.
