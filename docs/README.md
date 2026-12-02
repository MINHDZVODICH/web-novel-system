# NovelVerse — Thiết kế hệ thống trên AWS

> **Trạng thái triển khai:**
> - **Backend:** Đã triển khai và kiểm chứng toàn bộ các module lõi trên nền tảng chuẩn NestJS 11 + Prisma 7.10.1 + PostgreSQL 17 + AWS Cognito adapter: Auth (JWT, refresh rotating, SES password reset outbox worker), Catalog & Chapters (UC3.1–3.5), Library & Reading activity (UC6.2), Rankings / Leaderboard (UC6.7), Community (thảo luận truyện/chương), Lists, Notifications, Support và Policies (UC13.3). Xem chi tiết tại [`backend/README.md`](../backend/README.md).
> - **Frontend:** Giao diện Chikari được đóng băng nguyên bản từng byte từ commit `main` gốc (`8b73e370e12e5dfca502657f3547c0f31901ab70`), hoạt động với dữ liệu mô phỏng cục bộ (W2 frontend cancelled).
> - **Hạ tầng AWS Cloud:** Là kiến trúc thiết kế đích và runbook nghiệm thu; chi tiết tại [`AWS.md`](AWS.md), [`ARCHITECTURE.md`](ARCHITECTURE.md) và [`DEPLOYMENT.md`](DEPLOYMENT.md).

## 1. Phạm vi và nguồn sự thật

### Quyết định phạm vi tính năng cuối cùng (Final User Scope)
- **Giữ lại:** Bình luận, trả lời, đánh giá, tương tác thích/bỏ thích và quyền liên quan ở cấp tác phẩm/chương truyện; thư viện cá nhân, bookmark (khóa lạc quan `expectedVersion`), đánh giá số 1–10, danh sách đọc, lịch sử đọc; đăng ký/đăng nhập/đổi mật khẩu; cài đặt tài khoản; hỗ trợ liên hệ và phản hồi; bảng xếp hạng Leaderboard; trợ lý AI Chikari.
- **Loại bỏ:** Diễn đàn cộng đồng độc lập (`/boards`), bảng tin chung (`CommunityFeed`), bài đăng tường cá nhân (`profile_user_id`), và tin nhắn trực tiếp giữa các người dùng (`/messages`, `/chat`).
- **Tích hợp Community & Support (W3 / baseline `84f23b5`):** Thảo luận cộng đồng được thu hẹp nghiêm ngặt vào đối tượng truyện và chương truyện (`work`, `chapter`), kiểm tra tính hiển thị bài cha (`parent visibility`), giới hạn trả lời 1 cấp (`1-level reply limit`), không hỗ trợ tệp đính kèm (`fail-closed`), kèm API PATCH/DELETE cho tác giả bài viết. Toàn bộ tính năng đã được hòa vào baseline tích hợp `84f23b5` (commit `221091e`) và kiểm thử vượt qua 281 ca kiểm thử tích hợp backend.

| Nội dung | Tài liệu chuẩn |
| --- | --- |
| Nghiệp vụ và hành vi hiện có | [use-case/](use-case/) |
| Sơ đồ, luồng AWS, consistency và quyết định | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Sequence diagram theo use case | [sequence-diagrams/](sequence-diagrams/README.md) |
| Báo cáo tích hợp Community & Support (W3) | [docs/integration/community-support.md](integration/community-support.md) |
| Hợp đồng HTTP, schema và mapping dịch vụ | [openapi.yaml](openapi.yaml) |
| Ý nghĩa API và ánh xạ màn hình | [API_SPEC.md](API_SPEC.md) |
| Dữ liệu, ràng buộc và bản chiếu | [DATABASE.md](DATABASE.md) |
| Backend | [Kiến trúc](backend/ARCHITECTURE.md), [quy tắc](backend/PROJECT-RULES.md), [hướng dẫn chạy](../backend/README.md) |
| Frontend | [Kiến trúc](frontend/ARCHITECTURE.md), [quy tắc](frontend/PROJECT-RULES.md) |
| Triển khai, phục hồi, chi phí và nghiệm thu | [DEPLOYMENT.md](DEPLOYMENT.md) |
| Giáo trình gốc và lưu ý áp dụng | [AWS.md](AWS.md) |

## 2. Các quyết định chung

| Vấn đề | Thiết kế đích |
| --- | --- |
| Ứng dụng | Next.js web, NestJS modular monolith cho API/worker, TypeScript strict |
| OLTP | RDS PostgreSQL + Prisma; PostgreSQL 17/Prisma 7 là baseline cũ, chốt bản tương thích khi triển khai |
| Compute | ECS/Fargate cho web/API; ECS trên EC2 + ASG cho worker; ECR image theo digest |
| Đầu vào | Route 53 → CloudFront + WAF/Shield Standard → HTTPS ALB → web hoặc `/api/*` |
| Danh tính | Cognito quản lý mật khẩu; RDS quản lý quyền/trạng thái/phiên; API phát token ứng dụng |
| Tệp | S3 private + OAC, Lambda verify ảnh, URL CloudFront ký có hạn |
| Bất đồng bộ | RDS outbox → SNS → SQS → worker/Lambda, retry/DLQ/dedup |
| Tăng tốc/phân tích | ElastiCache taxonomy; DynamoDB activity projection; S3 export → Redshift |
| Storage khác | EBS host/scratch, EFS vùng nhập theo manifest, Glacier lưu trữ dài hạn |
| Vận hành | IAM, KMS, Secrets Manager, CloudWatch, CloudTrail, Config, Budgets và Well-Architected |
| Browser contract | Same-origin `/api/v1`; memory access JWT + rotating HttpOnly refresh cookie |

## 3. Lộ trình độ phủ

1. **Lát cắt ứng dụng:** mạng hai AZ, CDN, Fargate, Cognito, RDS, S3, log/ngân sách; login → bật tác giả → tạo truyện → đăng chương → đọc → bookmark với hai tài khoản.
2. **Mở rộng:** EC2 worker/ASG/EBS, outbox/SNS/SQS, Lambda media và cache. Chứng minh retry, scale và quyền đọc ảnh.
3. **Dữ liệu:** DynamoDB, S3 export, Redshift, EFS importer và Glacier. Chứng minh rebuild và báo cáo không lộ dữ liệu riêng tư.
4. **Lab thay thế:** Beanstalk/EKS, Aurora, DAX, NLB dùng môi trường riêng và fixture; lưu bằng chứng rồi teardown.
5. **Quản trị/hybrid:** Organizations/SCP, Artifact, Config và công cụ chi phí; VPN/TGW khi có đầu mạng. Direct Connect/Snow ghi là thiết kế nếu thiếu thiết bị hoặc quyền đặt dịch vụ.

Không vận hành các nền tảng thay thế cùng lúc chỉ để tăng số lượng. Phân biệt phần đã chạy, phần thiết kế và phần chưa khả dụng; bằng chứng backend UC3.x nằm trong báo cáo triển khai, không suy diễn thành nghiệm thu AWS.

## 4. Quy tắc đồng bộ

- OpenAPI giữ UUID/camelCase/UTC, envelope, pagination và các path nghiệp vụ hiện có. `x-aws-services` là metadata kiến trúc, không là trường JSON mới.
- RDS transaction quyết định publication, version, lock, bookmark batch và quyền riêng tư. Cache/phân tích không cấp quyền.
- Backend chịu trách nhiệm validation/persistence; frontend sinh wire types từ OpenAPI và map sang view model. Không chia sẻ Prisma/Nest classes ra browser.
- API mode không fallback sang demo sau lỗi; không nhập mật khẩu/role từ localStorage. Giữ backup bản thảo đến khi đối soát hoàn tất.
- Không triển khai OAuth, chat/clubs hoặc tải truyện offline trong phạm vi này. Không sửa source frontend/backend hay provision AWS trong lần thay tài liệu.

## 5. Kiểm tra

Từ repo root, khi có Node/npm:

```sh
npx --yes @redocly/cli lint docs/openapi.yaml --extends spec
npx --yes @stoplight/prism-cli mock docs/openapi.yaml --host 127.0.0.1 --port 4010
```

Mock chỉ kiểm tra hình dạng HTTP. Nghiệm thu thật phải có database, Cognito, privacy, token rotation, duplicate events và restore backup; xem [DEPLOYMENT.md](DEPLOYMENT.md).
