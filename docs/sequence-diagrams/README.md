# Tổng hợp Sequence Diagrams — NovelVerse / Web Novel System

Thư mục này tổng hợp toàn bộ các biểu đồ tuần tự (**Sequence Diagram**) cho các use case của hệ thống **NovelVerse**, được gộp từ 3 nguồn thiết kế nhánh:
- Nhánh `zap` (`docs/sequence-diagrams/UC*`): Quản lý tài khoản, hồ sơ người dùng, giao diện người dùng và quan hệ xã hội.
- Nhánh `khiem` (`docs/sequence-diagrams`): Author Studio (quản lý tác phẩm, chương truyện), trình đọc truyện, khám phá và thống kê.
- Nhánh `trinhson` (`docs/sequence-diagram`): Feedback, chính sách hệ thống, tương tác cộng đồng, thông báo, bookmark, danh sách truyện và liên hệ/hộp thư.

Tất cả các biểu đồ đều bám sát theo:
- [Kiến trúc tổng thể AWS](../ARCHITECTURE.md) & [Database RDS / DynamoDB](../DATABASE.md)
- [Đặc tả API OpenAPI (120 operations)](../openapi.yaml) & [API_SPEC](../API_SPEC.md)
- [Quy tắc Backend](../backend/PROJECT-RULES.md) & [Quy tắc Frontend](../frontend/PROJECT-RULES.md)
- [Quy ước thiết kế Sequence Diagram](conventions.md)

---

## Danh mục chi tiết Use Cases

| Mã UC | Tên Use Case | Tệp Sequence Diagram / Thư mục | Nguồn nhánh | API / Module chính |
| :---: | :--- | :--- | :---: | :--- |
| **1.1** | Đăng ký tài khoản | [`1.1.dang-ky.md`](UC1.1/1.1.dang-ky.md) | `zap` | `AuthModule` (Cognito, RDS) |
| **1.2** | Đăng nhập | [`1.2.dang-nhap.md`](UC1.2/1.2.dang-nhap.md) | `zap` | `AuthModule` (Cognito, RDS) |
| **1.3** | Khôi phục mật khẩu | [`1.3.khoi-phuc-mat-khau.md`](UC1.3/1.3.khoi-phuc-mat-khau.md) | `zap` | `AuthModule` (SES, RDS) |
| **1.4** | Đổi mật khẩu | [`1.4.doi-mat-khau.md`](UC1.4/1.4.doi-mat-khau.md) | `zap` | `AuthModule` / `UsersModule` (Cognito, RDS) |
| **1.5** | Hiển thị danh sách người dùng | [`1.5.hien-thi-danh-sach-nguoi-dung.md`](UC1.5/1.5.hien-thi-danh-sach-nguoi-dung.md) | `zap` | `UsersModule` (Admin, RDS) |
| **1.6** | Kích hoạt / Vô hiệu hóa tài khoản | [`1.6.kich-hoat-vo-hieu-hoa-tai-khoan.md`](UC1.6/1.6.kich-hoat-vo-hieu-hoa-tai-khoan.md) | `zap` | `AdminModule` (Cognito, SNS/SQS) |
| **2.1** | Tùy chỉnh bút danh / tiểu sử | [`2.1.tuy-chinh-but-danh.md`](UC2.1/2.1.tuy-chinh-but-danh.md) | `zap` | `UsersModule` (RDS) |
| **2.2** | Tùy chỉnh avatar & cover | [`2.2.tuy-chinh-anh-dai-dien.md`](UC2.2/2.2.tuy-chinh-anh-dai-dien.md) | `zap` | `MediaModule` (S3, Lambda, SQS) |
| **3.1** | Tạo truyện mới | [`uc-3.1/`](uc-3.1/README.md) | `khiem` | Catalog (Create novel, cover, draft) |
| **3.2** | Cập nhật trạng thái truyện | [`uc-3.2/`](uc-3.2/README.md) | `khiem` | Catalog (Status, versioning) |
| **3.3** | Ẩn, hiện và xóa truyện | [`uc-3.3/`](uc-3.3/README.md) | `khiem` | Catalog (Visibility, batch delete) |
| **3.4** | Đăng tải & quản lý chương truyện | [`uc-3.4/`](uc-3.4/README.md) | `khiem` | Catalog (Draft, publish, schedule worker, zip import) |
| **3.5** | Gán thể loại / Quản lý chi tiết truyện | [`uc-3.5/`](uc-3.5/README.md) | `khiem` | Catalog (Metadata, genres, warnings) |
| **4.2** | Quản lý feedback | [`4.2.quan-ly-feedback.md`](4.2.quan-ly-feedback.md) | `trinhson` | `GET /admin/feedback`, `PATCH /admin/feedback/{id}` |
| **4.5** | Quản lý chính sách | [`4.5.quan-ly-chinh-sach.md`](4.5.quan-ly-chinh-sach.md) | `trinhson` | `GET/PUT/POST /admin/policies` |
| **6.1** | Khám phá truyện | [`uc-6.1/`](uc-6.1/README.md) | `khiem` | Search (Header search, filters, discover) |
| **6.2** | Đọc truyện | [`uc-6.2/`](uc-6.2/README.md) | `khiem` | Reading (Public chapter, progress, bookmarks) |
| **6.3** | Quản lý truyện cá nhân | [`6.3.quan-ly-truyen-ca-nhan.md`](6.3.quan-ly-truyen-ca-nhan.md) | `trinhson` | `PUT /me/bookmarks/{id}`, `PUT /me/history/{id}` |
| **6.4** | Xem lịch sử đọc truyện | [`6.4.xem-lich-su-doc-truyen.md`](6.4.xem-lich-su-doc-truyen.md) | `trinhson` | `GET/DELETE /me/history` |
| **6.5** | Xem danh sách truyện theo dõi | [`6.5.xem-danh-sach-truyen-theo-doi.md`](6.5.xem-danh-sach-truyen-theo-doi.md) | `trinhson` | `GET /me/bookmarks`, batch actions |
| **6.6** | Tương tác (bình luận, trả lời, thích) | [`6.6.tuong-tac.md`](6.6.tuong-tac.md) | `trinhson` | `POST /posts`, `PUT /posts/{id}/vote` |
| **6.7** | Xem Leaderboard | [`uc-6.7/`](uc-6.7/README.md) | `khiem` | Ranking (Rankings, filter, navigation) |
| **7.1** | Chuyển đổi giao diện hiển thị | [`7.1.chuyen-doi-giao-dien-hien-thi.md`](UC7.1/7.1.chuyen-doi-giao-dien-hien-thi.md) | `zap` | `UsersModule` (Theme preference) |
| **7.2** | Xem danh sách thông báo | [`7.2.xem-danh-sach-thong-bao.md`](7.2.xem-danh-sach-thong-bao.md) | `trinhson` | `GET /me/notifications`, read batches |
| **8.5** | Báo cáo nội dung vi phạm | [`8.5.bao-cao-noi-dung.md`](8.5.bao-cao-noi-dung.md) | `trinhson` | `POST /reports` |
| **9.1** | Tạo và quản lý danh sách truyện | [`9.1.tao-va-quan-ly-danh-sach-truyen.md`](9.1.tao-va-quan-ly-danh-sach-truyen.md) | `trinhson` | `POST/PATCH/DELETE /lists` |
| **9.2** | Lưu danh sách truyện của người khác | [`9.2.luu-danh-sach-cua-nguoi-khac.md`](9.2.luu-danh-sach-cua-nguoi-khac.md) | `trinhson` | `PUT/DELETE /me/saved-lists/{id}` |
| **9.3** | Xem danh sách truyện công khai | [`9.3.xem-danh-sach-cong-khai.md`](9.3.xem-danh-sach-cong-khai.md) | `trinhson` | `GET /lists`, `GET /catalog/lists/{slug}` |
| **9.4** | Quản lý bookmark nâng cao | [`9.4.quan-ly-bookmark.md`](9.4.quan-ly-bookmark.md) | `trinhson` | `GET /me/bookmark-export`, batch imports |
| **10.1** | Xem hồ sơ người dùng công khai | [`10.1.xem-ho-so-nguoi-dung-cong-khai.md`](UC10.1/10.1.xem-ho-so-nguoi-dung-cong-khai.md) | `zap` | `ProfilesModule` (RDS, CloudFront) |
| **10.2** | Theo dõi / Bỏ theo dõi người dùng | [`10.2.theo-doi-bo-theo-doi-nguoi-dung.md`](UC10.2/10.2.theo-doi-bo-theo-doi-nguoi-dung.md) | `zap` | `SocialModule` (RDS, SNS/SQS) |
| **10.3** | Chặn / Bỏ chặn người dùng | [`10.3.chan-bo-chan-nguoi-dung.md`](UC10.3/10.3.chan-bo-chan-nguoi-dung.md) | `zap` | `SocialModule` (RDS) |
| **10.4** | Xem trang tác giả công khai | [`10.4.xem-trang-tac-gia-cong-khai.md`](UC10.4/10.4.xem-trang-tac-gia-cong-khai.md) | `zap` | `CatalogModule` (ElastiCache, RDS) |
| **10.5** | Cá nhân hóa phong cách hồ sơ | [`10.5.ca-nhan-hoa.md`](UC10.5/10.5.ca-nhan-hoa.md) | `zap` | `UsersModule` (RDS) |
| **12.2** | Cài đặt trình đọc | [`uc-12.2/`](uc-12.2/README.md) | `khiem` | Reader (Display settings, continuous scroll) |
| **13.1** | Gửi liên hệ | [`13.1.gui-lien-he.md`](13.1.gui-lien-he.md) | `trinhson` | `POST /contact-messages` |
| **13.3** | Xem Rules và Privacy | [`uc-13.3/`](uc-13.3/README.md) | `khiem` | Policy (Browser cached & server sync) |
| **14.2** | Xem thống kê truyện | [`uc-14.2/`](uc-14.2/README.md) | `khiem` | Analytics (Owned work stats) |
| **15.1** | Quản lý hộp thư liên hệ (Admin) | [`15.1.quan-ly-hop-thu-lien-he.md`](15.1.quan-ly-hop-thu-lien-he.md) | `trinhson` | `GET/PATCH /admin/contact-messages` |

---

## Tài liệu gốc từng nhánh

Để xem lại toàn bộ phần thuyết minh và cấu trúc nguyên bản của từng thành viên:
- [`README-zap.md`](README-zap.md): Tài liệu và bảng tra cứu của nhánh `zap`.
- [`README-khiem.md`](README-khiem.md): Tài liệu, ghi chú thiết kế và bảng phân tích của nhánh `khiem`.
- [`README-trinhson.md`](README-trinhson.md): Tài liệu, diễn biến từng bước và lệnh render của nhánh `trinhson`.
- [`conventions.md`](conventions.md): Quy ước đặt tên, màu sắc, ký hiệu lifelines trong sơ đồ tuần tự.

---

## Hướng dẫn Render sơ đồ ra SVG

Các sơ đồ đều được viết bằng Mermaid (`sequenceDiagram`). Để kết xuất thành ảnh SVG, dùng công cụ `@mermaid-js/mermaid-cli`:

```bash
# Cài đặt CLI (hoặc dùng npx)
npm install -g @mermaid-js/mermaid-cli

# Render một sơ đồ đơn lẻ
npx -y @mermaid-js/mermaid-cli -i UC1.1/1.1.dang-ky.md -o out/1.1.dang-ky.svg
```

Hoặc chạy tập lệnh PowerShell render toàn bộ sơ đồ ra thư mục `out/`:

```powershell
New-Item -ItemType Directory -Force out | Out-Null
Get-ChildItem *.md | Where-Object { $_.Name -notmatch '^README' -and $_.Name -ne 'conventions.md' } | ForEach-Object {
    npx -y @mermaid-js/mermaid-cli -i $_.FullName -o "out/$($_.BaseName).svg"
}
```
