# Danh mục Sequence Diagrams — NovelVerse

Thư mục này chứa toàn bộ các biểu đồ tuần tự (**Sequence Diagram**) cho từng use case đã được rà soát và đối chiếu khớp với giao diện thực tế của hệ thống NovelVerse.

Mỗi biểu đồ tuần tự tuân thủ nghiêm ngặt các nguyên tắc kiến trúc và hợp đồng kỹ thuật:
- [Kiến trúc tổng thể AWS](../ARCHITECTURE.md)
- [Cơ sở dữ liệu RDS & DynamoDB](../DATABASE.md)
- [Hợp đồng API & Tích hợp](../API_SPEC.md)
- [Quy tắc Backend](../backend/PROJECT-RULES.md) & [Quy tắc Frontend](../frontend/PROJECT-RULES.md)

---

## Bảng tra cứu Sequence Diagrams theo Use Case

| Mã | Tên Use Case | Tệp Sequence Diagram | Module API | Dịch vụ AWS chính |
| :---: | :--- | :--- | :--- | :--- |
| **1.1** | Đăng ký | [`1.1.dang-ky.md`](UC1.1/1.1.dang-ky.md) | `AuthModule` | AWS Cognito, Amazon RDS |
| **1.2** | Đăng nhập | [`1.2.dang-nhap.md`](UC1.2/1.2.dang-nhap.md) | `AuthModule` | AWS Cognito, Amazon RDS |
| **1.3** | Khôi phục mật khẩu | [`1.3.khoi-phuc-mat-khau.md`](UC1.3/1.3.khoi-phuc-mat-khau.md) | `AuthModule` | Amazon RDS, AWS SES |
| **1.4** | Đổi mật khẩu | [`1.4.doi-mat-khau.md`](UC1.4/1.4.doi-mat-khau.md) | `AuthModule` / `UsersModule` | AWS Cognito, Amazon RDS |
| **1.5** | Hiển thị danh sách người dùng | [`1.5.hien-thi-danh-sach-nguoi-dung.md`](UC1.5/1.5.hien-thi-danh-sach-nguoi-dung.md) | `UsersModule` | Amazon RDS |
| **1.6** | Kích hoạt / Vô hiệu hóa tài khoản | [`1.6.kich-hoat-vo-hieu-hoa-tai-khoan.md`](UC1.6/1.6.kich-hoat-vo-hieu-hoa-tai-khoan.md) | `AdminModule` | Amazon RDS, SNS, SQS, Cognito |
| **2.1** | Tùy chỉnh tiểu sử | [`2.1.tuy-chinh-but-danh.md`](UC2.1/2.1.tuy-chinh-but-danh.md) | `UsersModule` | Amazon RDS |
| **2.2** | Tùy chỉnh ảnh đại diện & ảnh bìa | [`2.2.tuy-chinh-anh-dai-dien.md`](UC2.2/2.2.tuy-chinh-anh-dai-dien.md) | `MediaModule` | Amazon S3, Lambda, SQS, CloudFront, RDS |
| **7.1** | Chuyển đổi giao diện hiển thị | [`7.1.chuyen-doi-giao-dien-hien-thi.md`](UC7.1/7.1.chuyen-doi-giao-dien-hien-thi.md) | `UsersModule` | Amazon RDS |
| **10.1** | Xem hồ sơ người dùng công khai | [`10.1.xem-ho-so-nguoi-dung-cong-khai.md`](UC10.1/10.1.xem-ho-so-nguoi-dung-cong-khai.md) | `ProfilesModule` | Amazon RDS, CloudFront |
| **10.2** | Theo dõi / Bỏ theo dõi người dùng | [`10.2.theo-doi-bo-theo-doi-nguoi-dung.md`](UC10.2/10.2.theo-doi-bo-theo-doi-nguoi-dung.md) | `SocialModule` | Amazon RDS, SNS, SQS |
| **10.3** | Chặn / Bỏ chặn người dùng | [`10.3.chan-bo-chan-nguoi-dung.md`](UC10.3/10.3.chan-bo-chan-nguoi-dung.md) | `SocialModule` | Amazon RDS |
| **10.4** | Xem trang tác giả công khai | [`10.4.xem-trang-tac-gia-cong-khai.md`](UC10.4/10.4.xem-trang-tac-gia-cong-khai.md) | `CatalogModule` | Amazon ElastiCache, Amazon RDS |
| **10.5** | Cá nhân hóa phong cách hồ sơ | [`10.5.ca-nhan-hoa.md`](UC10.5/10.5.ca-nhan-hoa.md) | `UsersModule` | Amazon RDS |

---

## Cấu trúc chuẩn của mỗi tệp Sequence Diagram

Mỗi tài liệu trong thư mục này gồm 3 phần chính:
1. **Thông tin chung & Quy tắc kiến trúc:** Ánh xạ use case với bảng cơ sở dữ liệu (`DATABASE.md`), endpoint API (`API_SPEC.md`) và logic phân bổ dịch vụ AWS.
2. **Biểu đồ tuần tự (Mermaid Sequence Diagram):** Mô tả chi tiết từng bước tương tác giữa User, Browser, Edge/ALB, API NestJS, Database RDS và các dịch vụ AWS phụ trợ (Cognito, S3, Lambda, SNS, SQS, Worker, SES, ElastiCache).
3. **Xử lý các tình huống lỗi & ngoại lệ:** Bảng tra cứu các mã lỗi HTTP (`400`, `401`, `403`, `404`, `409`) và cách hệ thống phản hồi an toàn.
