# Thiết kế triển khai NovelVerse trên AWS và tái cấu trúc báo cáo cuối kỳ

## 1. Mục tiêu, phạm vi và nguyên tắc thực tế

Tài liệu này mô tả thiết kế kỹ thuật để triển khai toàn bộ hệ thống NovelVerse lên tài khoản AWS thật tại Region `ap-southeast-1`, đồng thời cơ cấu lại [Báo cáo bài tập lớn cuối kỳ Điện toán đám mây.docx](file:///F:/N%C4%83m%203/CC/web-novel-system/B%C3%A1o%20c%C3%A1o%20b%C3%A0i%20t%E1%BA%ADp%20l%E1%BB%9Bn%20cu%E1%BB%91i%20k%E1%BB%B3%20%C4%90i%E1%BB%87n%20to%C3%A1n%20%C4%91%C3%A1m%20m%C3%A2y.docx) theo đúng quy trình 4 bước của đề bài trước lịch thi chiều `02/12/2026` lúc `13h30`.

### Mục tiêu

- Vận hành đầy đủ hệ thống qua HTTPS cho người dùng trên Internet bằng miền mặc định `*.cloudfront.net`, gồm giao diện Next.js, API NestJS, tiến trình nền xử lý ảnh/lịch xuất bản/email, Amazon RDS PostgreSQL 17, Amazon ElastiCache Redis và AI Engine OpenCode dùng API key có sẵn.
- Áp dụng đồng bộ các nhóm dịch vụ cốt lõi của [AWS.md](file:///F:/N%C4%83m%203/CC/web-novel-system/docs/AWS.md): Amazon VPC, CloudFront, ALB, ECS Fargate, EC2 Auto Scaling Group kèm EBS, Lambda, SQS, S3 có quy tắc Glacier, SES, RDS PostgreSQL, ElastiCache Redis, IAM, Secrets Manager, CloudWatch, CloudTrail, AWS Budgets và Well-Architected Tool.
- Bảo đảm luồng phát triển cục bộ bằng Docker Compose và bộ kiểm thử hiện tại vẫn chạy bình thường khi không bật biến môi trường AWS hoặc Redis.
- Sửa lại báo cáo cuối kỳ theo vai trò công ty tư vấn và triển khai Cloud cho khách hàng: chốt yêu cầu và kế hoạch (kèm dự toán chi phí), thiết kế giải pháp, triển khai kiểm thử thực tế, rồi bàn giao và chuyển giao công nghệ.

### Ngoài phạm vi

- Không mua tên miền riêng hay tạo Hosted Zone công khai trên Route 53; mọi truy cập công khai đi qua chứng chỉ HTTPS mặc định của CloudFront (`*.cloudfront.net`).
- Không thay thế lớp xác thực PostgreSQL (`scrypt` trong [postgres-credential-provider.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/core/identity/postgres-credential-provider.ts)) bằng Amazon Cognito để giữ nguyên hợp đồng API và tiến độ trước ngày `02/12`.
- Không dựng EKS, Amazon DynamoDB, Amazon Redshift hay EFS cho quy mô tối đa `10.000` người dùng nhằm tránh dư thừa chi phí và phức tạp hạ tầng.

### Nguyên tắc thực tế

Mọi thành phần AWS xuất hiện trong bản triển khai và báo cáo đều phải có kết nối thật hoặc bài kiểm thử chạy thật trên AWS. Các sơ đồ kiến trúc và phần mô tả dữ liệu trong `docs/report/` và `.docx` được chỉnh lại cho khớp với đúng hạ tầng chạy thật trước khi xuất bản báo cáo cuối kỳ.

## 2. Hiện trạng mã nguồn và các điểm cần xử lý

Đối chiếu thiết kế mục tiêu với mã nguồn hiện tại trong repo chỉ ra 7 vấn đề kỹ thuật cần giải quyết trong lần triển khai này:

1. Khi `NODE_ENV=production`, hàm `loadConfig` trong [env.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/config/env.ts) cấm dùng `LOCAL_ASSET_BRIDGE` và bắt buộc dùng `S3MediaStorage` cùng `RESET_TOKEN_OUTBOX_KEY` (64 ký tự hex), `S3_MEDIA_BUCKET`, `CLOUDFRONT_MEDIA_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`, `MEDIA_VERIFY_QUEUE_URL` và `MEDIA_RESULT_QUEUE_URL`. Hàm Lambda [handler.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/lambdas/image-verifier/handler.ts) ghi ảnh đã kiểm định vào prefix `verified/{assetId}/{sha256}.{ext}` và [cloudfront-signer.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/core/storage/cloudfront-signer.ts) ký URL theo đúng khóa đó.
2. Script [seed-dev.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/scripts/seed-dev.ts) hiện khóa cứng `assertSafeDatabaseUrl` chỉ chấp nhận `127.0.0.1` hoặc `localhost` cổng `54511` (CSDL `wire_public_20261117`) và lưu ảnh bìa bằng khóa `local:assets/...`, khiến ảnh bìa truyện mẫu bị hỏng khi chạy sau CloudFront production. Tệp `volume-data.tar.gz` đóng gói thư mục dữ liệu đĩa cục bộ `/data/pgdata` nên cũng không thể bung thẳng lên dịch vụ quản lý Amazon RDS.
3. Thư viện `sharp` dùng cho Lambda trong [build.mjs](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/lambdas/image-verifier/build.mjs) phụ thuộc mã nhị phân theo hệ điều hành; quá trình đóng gói zip phải chạy trong container Linux `node:22` kiến trúc `x86_64` để tương thích runtime `nodejs22.x` của AWS Lambda.
4. Hàm `extractClientIp` ([client-ip.util.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/shared/utils/client-ip.util.ts)) đọc `req.ip`, nhưng [app.factory.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/app.factory.ts) chưa gọi `app.set("trust proxy", ...)`, khiến yêu cầu đi qua CloudFront và ALB mang sai IP nội bộ của Load Balancer.
5. Lớp [cookie-policy.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/features/auth/cookie-policy.ts) kiểm tra `origin === webOrigin` và phát hành cookie `__Secure-refresh` gắn cờ `Secure; HttpOnly; SameSite=Lax` khi `NODE_ENV=production`. Giao tiếp web và API phải đi chung origin HTTPS `https://<dist>.cloudfront.net`.
6. Trong [opencode-client.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/frontend/lib/opencode-client.ts), địa chỉ kết nối hiện ghép bằng `url.origin + path`, bỏ mất prefix đường dẫn nếu đi qua proxy chung domain, đồng thời khóa cứng `translationModel = { providerID: "openai", id: "gpt-6-luna", variant: "none" }`. Trang [config-view.tsx](file:///F:/N%C4%83m%203/CC/web-novel-system/frontend/components/admin/config-view.tsx) ép địa chỉ về `http://127.0.0.1:4096` và phụ thuộc helper cục bộ `127.0.0.1:43127`.
7. Thư mục `backend/` chưa cài client Redis; [rate-limiter.service.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/core/rate-limiter/rate-limiter.service.ts) đếm tần suất trong `Map` RAM của từng tiến trình và các API đọc công khai truy vấn trực tiếp PostgreSQL.

## 3. Lựa chọn phương án kiến trúc

Nhóm đã cân nhắc hai phương án triển khai thực tế:

- Phương án 1 chạy toàn bộ web, API, worker và AI Engine trên ECS Fargate giúp ít thao tác quản trị host và dễ tắt bật nhanh, nhưng không có thành phần EC2 Auto Scaling Group và EBS chạy thật trên Console.
- Phương án 2 giữ tầng HTTP (`frontend`, `backend`) trên ECS Fargate sau ALB và chuyển cụm tiến trình nền (`workers`) cùng AI Engine (`opencode`) sang ECS EC2 Auto Scaling Group kèm ổ đĩa EBS mã hóa.

Phương án 2 được chọn để vận hành đồng thời cả mô hình container không máy chủ (Fargate) lẫn cụm máy ảo co giãn (EC2 ASG + EBS), khớp với kiến trúc lai trong [ARCHITECTURE.md](file:///F:/N%C4%83m%203/CC/web-novel-system/docs/ARCHITECTURE.md) và bao phủ đầy đủ các mô-đun của [AWS.md](file:///F:/N%C4%83m%203/CC/web-novel-system/docs/AWS.md).

## 4. Kiến trúc hạ tầng AWS (4 CloudFormation stacks)

Hạ tầng được quản lý bằng mã (IaC) dưới `infra/aws/` tại Region `ap-southeast-1`, chia làm 4 stack để cô lập phần dữ liệu bền vững khỏi phần tính toán dễ tạo lại.

```
Người dùng (HTTPS)
   │
   ▼
Amazon CloudFront (*.cloudfront.net)
   ├── /verified/* ──(OAC + Signed URL)──► Amazon S3 (verified/, staging/, archives/)
   │                                           │ ObjectCreated (staging/)
   │                                           ▼
   │                                      SQS VerifyQueue ─► Lambda (image-verifier) ─► SQS ResultQueue
   │
   └── /*, /api/v1/*, /health/*, /opencode/* ──(HTTPS/HTTP + Custom Header)──► ALB (Public Subnets)
                                                                                   │
         ┌─────────────────────────────────────────────────────────────────────────┴──────────────────────┐
         ▼ (/api/v1/*, /health/*)                                                                          ▼ (default /*, /opencode/*)
  ECS Fargate: backend (Private App) ◄── Cloud Map DNS ──────────────────────────────────────────── ECS Fargate: frontend (Private App)
         │                                                                                                 │
         ├──► RDS PostgreSQL 17 (Private Data Subnet, Multi-AZ toggle)                                     │ Proxy /opencode/* + Rate Limit
         ├──► ElastiCache Redis (Private Data Subnet)                                                      ▼
         └──► Amazon SES (Password Reset Outbox)                                                 ECS EC2 ASG + EBS (Private App)
                                                                                                   ├── backend-workers (media, publish, reset)
                                                                                                   └── opencode:4096 (EBS /home/opencode)
```

### Stack 1: `infra/aws/01-network.yaml` (Mạng VPC và cô lập)

- Tạo VPC CIDR `10.20.0.0/16` trên 2 Availability Zones (`ap-southeast-1a`, `ap-southeast-1b`) với 2 Public Subnets (`10.20.1.0/24`, `10.20.2.0/24`) cho ALB và NAT Gateway, 2 Private App Subnets (`10.20.11.0/24`, `10.20.12.0/24`) cho ECS Fargate và EC2 ASG, cùng 2 Private Data Subnets (`10.20.21.0/24`, `10.20.22.0/24`) cho RDS và ElastiCache.
- Tham số `NatGatewayCount` mặc định bằng `1` để tiết kiệm chi phí khi thử nghiệm và chuyển sang `2` khi kiểm thử chịu lỗi liên vùng. Cài S3 Gateway Endpoint miễn phí vào route table của Private App Subnets để traffic S3 đi nội bộ không tốn phí qua NAT.
- Security Groups phân tầng: `AlbSG` chỉ nhận lưu lượng từ AWS Managed Prefix List của CloudFront (`com.amazonaws.global.cloudfront.origin-facing`); `AppFargateSG` nhận cổng `3001` và `4000` từ `AlbSG` (cộng `4000` nội bộ cho Next.js SSR); `WorkerEc2SG` không mở cổng Internet và chỉ nhận `4096` từ `AppFargateSG`; `DataSG` chỉ nhận cổng `5432` và `6379` từ `AppFargateSG` và `WorkerEc2SG`.
- Bật VPC Flow Logs ghi về CloudWatch Logs (lưu 7 ngày) và dùng AWS Systems Manager Session Manager để truy cập kiểm tra EC2 thay cho mở cổng SSH 22.

### Stack 2: `infra/aws/02-data.yaml` (Amazon RDS và ElastiCache Redis)

- Amazon RDS for PostgreSQL 17 chạy trên `DBSubnetGroup` tại 2 Private Data Subnets (`db.t4g.micro` hoặc `db.t4g.small`), bật mã hóa ổ đĩa, sao lưu tự động 7 ngày (PITR) và tham số `EnableMultiAz` (`false` mặc định lúc dựng thử, bật `true` trước khi diễn tập Multi-AZ failover và nghiệm thu) cùng `EnableDeletionProtection`.
- Amazon ElastiCache Redis (`cache.t4g.micro` / Redis OSS 7 compatible) chạy trong `CacheSubnetGroup` thuộc Private Data Subnets, gắn `DataSG`, có nhóm tham số chuẩn và cấu hình chứng chỉ/auth nếu bật Replication Group.

### Stack 3: `infra/aws/03-media.yaml` (S3, SQS, Lambda, SES và SNS)

- Kế thừa nguyên kiến trúc từ [uc31-media.yaml](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/infra/uc31-media.yaml): S3 Bucket `MediaBucket` (khóa truy cập công khai, Versioning, SSE AES256, bắt buộc HTTPS), `VerifyQueue`, `VerifyDlq`, `ResultQueue`, `ResultDlq`, hàm Lambda `Verifier` (`nodejs22.x` Linux `x86_64`) và CloudWatch Alarms cho cả 2 DLQ.
- Bổ sung 3 mở rộng: nhận tham số `CloudFrontOrigin` đưa vào danh sách CORS của S3 Bucket; thêm quy tắc S3 Lifecycle cho tiền tố `archives/` chuyển sang lớp `GLACIER_IR` hoặc `GLACIER` phục vụ kiểm chứng tối ưu lưu trữ ở Mô-đun 7; tạo `OpsAlertTopic` (Amazon SNS gửi email quản trị) nối với toàn bộ CloudWatch Alarms và gắn quyền `ses:SendEmail` cho Role của worker khôi phục mật khẩu qua Amazon SES.

### Stack 4: `infra/aws/04-compute-edge.yaml` (ECS lai Fargate + EC2 ASG, ALB, CloudFront và giám sát)

- Tạo 3 repository trên Amazon ECR (`novelverse/frontend`, `novelverse/backend`, `novelverse/opencode`), Private DNS Namespace `novelverse.local` trên AWS Cloud Map (`backend.novelverse.local:4000`, `opencode.novelverse.local:4096`) và các bí mật trong AWS Secrets Manager (`JwtSigningKey`, `ResetTokenOutboxKey`, `RankingsCursorSecret`, `CloudFrontPrivateKey`, `OpenAiApiKey`, `OpenCodeServerPassword`, thông số kết nối `DatabaseUrl` và `RedisUrl`).
- Cụm Fargate (`FrontendService`, `BackendService`) đặt trong Private App Subnets, bật Application Auto Scaling (Target Tracking CPU 60%, min 1 khi dev hoặc 2 trên 2 AZ lúc demo, max 4). `BackendService` gắn healthcheck `/health/ready`; `FrontendService` gắn healthcheck `/`.
- Cụm EC2 Capacity Provider dùng Launch Template (Amazon Linux ECS-optimized AMI, instance `t3.small` hoặc `t3a.small`, ổ EBS `gp3` 30 GB mã hóa, `AmazonSSMManagedInstanceCore`, Auto Scaling Group trên 2 Private App Subnets `min=1, max=2`), chạy `WorkerService` và `OpenCodeService`. Thư mục trạng thái `/home/opencode` gắn trực tiếp vào ổ EBS qua mount của ECS EC2 task để bảo toàn cấu hình và phiên kết nối provider khi khởi động lại task.
- ALB công khai chỉ chuyển tiếp request hợp lệ có header bí mật `X-Origin-Verify` từ CloudFront (các truy cập trực tiếp vào ALB trả `403`): route `/api/v1/*` và `/health/*` về `BackendTargetGroup`, còn lại về `FrontendTargetGroup`.
- Một CloudFront Distribution phục vụ HTTPS tại `https://<dist>.cloudfront.net`:
  - `/verified/*` trỏ thẳng tới S3 `MediaBucket` qua Origin Access Control (OAC) và yêu cầu Trusted Key Group xác thực Signed URL 300 giây.
  - `/_next/static/*` trỏ về ALB với chính sách `CachingOptimized`.
  - `/api/*`, `/opencode/*` và default `/*` trỏ về ALB với `CachingDisabled`, chuyển tiếp `Origin`, `Cookie`, `Authorization`, query string (qua Policy `AllViewerExceptHostHeader`) và đầy đủ phương thức HTTP.
- Bật CloudWatch Logs, CloudWatch Dashboard, CloudWatch Alarms (`5xx > 1%`, `p95 > 1s`, `EC2 CPU > 75%`, `RDS FreeStorageSpace < 2 GB`) trỏ tới `OpsAlertTopic`, AWS CloudTrail và AWS Budgets cảnh báo chi phí ở các ngưỡng `$10`, `$20`, `$30`.

## 5. Thay đổi mã nguồn ứng dụng

Tất cả thay đổi dưới đây giữ nguyên hành vi cục bộ khi không có biến môi trường Cloud.

### 5.1. Kết nối ElastiCache Redis trong `backend/`

- Cài `ioredis` vào `backend/package.json` và thêm tùy chọn `REDIS_URL` (`redis://` hoặc `rediss://`) vào [env.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/config/env.ts).
- Tạo `RedisModule` và `RedisService` tại `backend/src/core/cache/`: tự kết nối khi có `REDIS_URL` và đóng sạch ở `OnModuleDestroy`; thao tác cache chạy chế độ fail-open (lỗi kết nối Redis chỉ ghi cảnh báo rồi trả `null` để dịch vụ fallback về PostgreSQL, không làm gián đoạn đọc truyện).
- Nâng cấp [RateLimiterService](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/core/rate-limiter/rate-limiter.service.ts) sang hàm `async checkLimit(...)` dùng chung bộ đếm qua `INCR` + `PEXPIRE` nguyên tử trên Redis giữa nhiều container Fargate, tự fallback về `Map` RAM khi `REDIS_URL` trống; cập nhật nơi gọi trong [password-reset.service.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/features/auth/password-reset.service.ts) và bổ sung endpoint nội bộ hoặc guard rate limit dùng lại cơ chế này cho cổng AI công khai.
- Áp dụng Cache-Aside trên Redis cho 3 truy vấn đọc nóng công khai (tách khóa theo chế độ nội dung `safe | all` để không làm rò tác phẩm giới hạn tuổi hay tác phẩm ẩn):
  1. Danh mục thể loại `taxonomies` trong [catalog.service.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/features/catalog/catalog.service.ts) (TTL `300s`).
  2. Trang chủ trong [home.service.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/features/catalog/home.service.ts) (TTL `60s`, xóa khóa khi có thay đổi xuất bản/ẩn/xóa ở các service catalog liên quan).
  3. Trang đầu bảng xếp hạng công khai trong [rankings.service.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/features/rankings/rankings.service.ts) (TTL `60s` theo khóa `board + period + mode + q + limit`, tách hẳn khỏi chế độ cá nhân hóa nếu có).

### 5.2. Hỗ trợ `TRUST_PROXY_HOPS` và `/health/ready`

- Thêm `TRUST_PROXY_HOPS` (số nguyên không âm, mặc định `0` ở local, đặt `2` trên AWS sau CloudFront và ALB) vào `AppConfig` ([env.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/config/env.ts)) và gọi `app.set("trust proxy", config.trustProxyHops)` trong [app.factory.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/app.factory.ts).
- Giữ `/health/ready` ([health.controller.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/src/core/health/health.controller.ts)) quyết định mã `200`/`503` theo trạng thái PostgreSQL và trả thêm trạng thái Redis (`connected | disabled | degraded`) để theo dõi trên log và kiểm thử.

### 5.3. Proxy `/opencode/*`, truy cập công khai và đổi mô hình linh hoạt qua OpenCode API

Theo lựa chọn của người dùng, cả khách vãng lai lẫn thành viên đều dùng được tính năng dịch chương và tư vấn truyện bằng AI qua OpenCode API, đồng thời cho phép đổi mô hình linh hoạt không bị khóa cứng vào `gpt-6-luna`.

1. Proxy Next.js streaming (`frontend/app/opencode/[...path]/route.ts`) chuyển tiếp yêu cầu qua mạng VPC tới `OPENCODE_INTERNAL_URL` (`http://opencode.novelverse.local:4096`), giữ nguyên luồng SSE `text/event-stream` không bị buffer và tự đính kèm `Authorization: Basic ...` phía server từ biến môi trường bí mật.
   - *[Quyết định kỹ thuật đề xuất]* Chặn toàn bộ tuyến nhạy cảm `/api/integration/*` và `/auth/connect/*` với yêu cầu công khai; chỉ cho phép các API suy luận (`GET /api/info`, `GET /api/model`, `GET /api/event`, `POST /api/session`, `GET /api/session/:id/message`, `POST /api/session/:id/prompt`, `POST /api/session/:id/interrupt`, `DELETE /api/session/:id`) nhằm ngăn người lạ đọc hoặc ghi đè API key qua Internet. (Nếu cho phép Admin đổi provider/key từ giao diện `/admin/config`, yêu cầu đó phải mang Bearer JWT của tài khoản có `role = "admin"` được xác thực qua `API_INTERNAL_BASE_URL`.)
   - *[Quyết định kỹ thuật đề xuất]* Gắn giới hạn tần suất theo IP người dùng thực cho lệnh tạo phiên và gửi prompt (`POST /opencode/api/session*`) thông qua API kiểm tra rate limit dựa trên Redis ở `backend` để bảo vệ hạn mức API key khi mở công khai.
2. Tương thích URL và chọn model động phía trình duyệt (`frontend/lib/`, `config-view.tsx`):
   - Sửa `openCodeClient` và `openCodeEvents` trong [opencode-client.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/frontend/lib/opencode-client.ts) để ghép đúng prefix đường dẫn (`/opencode`) cùng `window.location.origin` khi dùng đường dẫn tương đối, giữ nguyên hoạt động của URL `http://127.0.0.1:4096` ở local.
   - Giữ `translationModel` làm giá trị dự phòng cho tương thích test cũ, đồng thời viết hàm phân giải model động ở trình đọc và Story Advisor (`use-reader-translation.ts`, `use-story-advisor.ts`, `opencode-translation.ts`, `story-advisor.ts`): ưu tiên biến cấu hình môi trường (`NEXT_PUBLIC_OPENCODE_PROVIDER`, `NEXT_PUBLIC_OPENCODE_MODEL`, `NEXT_PUBLIC_OPENCODE_VARIANT`) hoặc lựa chọn Admin đang kích hoạt; nếu không khớp catalog từ `GET /opencode/api/model`, tự động chọn model đang bật (`enabled === true`) đầu tiên mà OpenCode trả về và đối chiếu phản hồi theo đúng model thực tế đã chọn đó.
   - Cập nhật [opencode-settings.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/frontend/lib/opencode-settings.ts) và [config-view.tsx](file:///F:/N%C4%83m%203/CC/web-novel-system/frontend/components/admin/config-view.tsx) để ở môi trường Cloud giữ nguyên điểm cuối `/opencode`, hiển thị danh sách toàn bộ model/provider đang bật từ OpenCode API cho Admin kiểm tra, test kết nối và chọn model mặc định mà không ép quay về `127.0.0.1:4096` hay gọi helper cục bộ `43127`. Đồng bộ lựa chọn model mặc định ra endpoint server `/opencode/active-model` lưu trên EBS hoặc backend để thay đổi của Admin có hiệu lực với mọi người dùng.
3. Nạp API key vào OpenCode trên EC2 (`infra/opencode/`):
   - Bổ sung script khởi động trong `infra/opencode/` đọc `OPENAI_API_KEY` (hoặc biến key provider tương ứng) từ AWS Secrets Manager lúc container khởi chạy, thực hiện lệnh ghép cặp nội bộ một lần trên loopback và nạp key thông qua OpenCode API `/api/integration/.../connect/key` nếu `/home/opencode` chưa có cấu hình kết nối, đồng bộ token với `OPENCODE_SERVER_TOKEN` dùng bởi proxy Next.js.

### 5.4. Wrapper tiến trình nền và chế độ seed Cloud tái sử dụng `seed-dev.ts`

1. Supervisor tiến trình nền (`backend/scripts/`) thêm lệnh chạy tổng hợp (ví dụ `npm run workers:all`) cho `WorkerService` trên EC2 để duy trì đồng thời `media:worker`, `chapters:publication-worker`, `chapters:import-worker`, `auth:reset-worker` cùng lịch quét `library:rating-worker`, `reading:maintenance`, `rankings:maintenance`, có xử lý tắt gọn theo tín hiệu `SIGTERM`.
2. Mở rộng [seed-dev.ts](file:///F:/N%C4%83m%203/CC/web-novel-system/backend/scripts/seed-dev.ts) hỗ trợ Cloud (`--cloud-s3`):
   - *[Quyết định kỹ thuật đề xuất]* Giữ nguyên 100% lớp bảo vệ an toàn `assertSafeDatabaseUrl` của `seed-dev.ts` khi chạy mặc định. Chỉ khi truyền cờ `--cloud-s3` kèm biến `ALLOW_CLOUD_SEED=true`, `S3_MEDIA_BUCKET` và `AWS_REGION`, script mới cho phép trỏ vào RDS, dùng `S3Client` tải thẳng các tệp ảnh mẫu từ `storage/public/assets/` lên S3 theo khóa chuẩn `verified/{assetId}/{sha256}.{ext}` trước khi ghi `verified_object_key` vào RDS (tránh tạo khóa `local:assets/...` bị hỏng dưới `NODE_ENV=production`), và đọc mật khẩu tài khoản `admin@local.com` cùng tài khoản demo từ biến môi trường / Secrets Manager (`SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD`) thay cho chuỗi cứng `"123456"`. Thêm stage build nhẹ phục vụ chạy one-off task seed qua ECS trên VPC hoặc chạy qua SSM port-forward tới RDS.

## 6. Triển khai, kiểm thử và kiểm soát chi phí

### Quy trình dựng và thu dọn

- Viết bộ script triển khai trong `infra/aws/scripts/` hỗ trợ build/push 3 Docker images lên ECR (nền Linux `x86_64`), build gói Lambda `image-verifier` Linux `x86_64` đẩy lên S3, triển khai 4 CloudFormation stacks theo thứ tự, chạy migration + `--cloud-s3` seed lên RDS và tạo CloudFront Key Pair đưa vào Secrets Manager.
- Giữ `EnableMultiAz=false` lúc cài đặt ban đầu và hạ `DesiredCount=0` cho ECS/EC2 ASG hoặc dừng RDS ngoài giờ test để tiết kiệm chi phí tài khoản AWS thật; trước lúc test chịu lỗi và trước buổi chấm chiều `02/12` bật đầy đủ dịch vụ (`EnableMultiAz=true`).

### Kịch bản kiểm thử thu thập bằng chứng

1. Chức năng đầu cuối trên `https://<dist>.cloudfront.net`: đăng nhập (`__Secure-refresh` cookie có cờ `Secure` và `HttpOnly`), duyệt truyện mẫu tải ảnh bìa từ S3 qua CloudFront Signed URL, tạo tác phẩm mới và tải ảnh bìa qua Presigned POST -> `VerifyQueue` -> Lambda `image-verifier` -> `ResultQueue` -> `media:worker`, hẹn giờ xuất bản chương, gửi email đặt lại mật khẩu thật qua Amazon SES, thử dịch chương và Story Advisor qua OpenCode AI (kể cả lúc đổi model khác qua OpenCode API).
2. Hiệu năng và tự động mở rộng: đo so sánh thời gian phản hồi `/api/v1/home` và `/api/v1/taxonomies` lúc Cache Miss (truy vấn RDS) và Cache Hit (ElastiCache Redis); tạo tải tăng dần vào ALB để ghi nhận `BackendService` Fargate scale out theo chính sách CPU và quan sát chỉ số CPU/EBS của EC2 ASG trên CloudWatch Dashboard.
3. Chịu lỗi và giám sát: chạy Reboot With Failover trên RDS Multi-AZ đo thời gian khôi phục `/health/ready`; gửi tệp giả định dạng lên S3 staging kiểm tra Lambda từ chối và test cảnh báo SQS DLQ gửi email qua SNS.
4. Bảo mật và chi phí: xác minh từ bên ngoài không kết nối thẳng được tới RDS (`5432`), Redis (`6379`), OpenCode (`4096`), ảnh S3 gốc và DNS gốc của ALB (`403`); chụp kết quả AWS Trusted Advisor, nhật ký CloudTrail, AWS Well-Architected Tool và chi phí/cảnh báo AWS Budgets.

## 7. Kế hoạch tái cấu trúc báo cáo cuối kỳ (sau khi có kết quả chạy thật)

*[Quyết định kỹ thuật đề xuất]* Cập nhật đồng bộ `docs/report/architecture.md` và vẽ lại sơ đồ trong `docs/report/diagrams/arch-high-level.puml` (bỏ Route 53 và RDS Read Replica, thể hiện đúng CloudFront default domain, ALB, ECS Fargate, EC2 ASG/EBS, ElastiCache Redis và OpenCode proxy) để phần thiết kế khớp với thực tế chạy. Toàn bộ [Báo cáo bài tập lớn cuối kỳ Điện toán đám mây.docx](file:///F:/N%C4%83m%203/CC/web-novel-system/B%C3%A1o%20c%C3%A1o%20b%C3%A0i%20t%E1%BA%ADp%20l%E1%BB%9Bn%20cu%E1%BB%91i%20k%E1%BB%B3%20%C4%90i%E1%BB%87n%20to%C3%A1n%20%C4%91%C3%A1m%20m%C3%A2y.docx) được viết lại thành 4 chương theo trình tự đề bài ngay sau khi hoàn tất triển khai và kiểm thử thật trên AWS:

1. Chương 1 (Yêu cầu khách hàng và kế hoạch đề xuất Cloud) đóng vai công ty tư vấn phân tích bài toán NovelVerse của khách hàng, lập bảng ánh xạ `Yêu cầu chi tiết <-> Giải pháp AWS đề xuất`, lý giải lựa chọn AWS so với OpenStack/On-Premises, bảng dự toán chi phí trên AWS Pricing Calculator và nội dung chốt kế hoạch triển khai.
2. Chương 2 (Thiết kế giải pháp kỹ thuật trên AWS) trình bày thiết kế VPC/Subnets/Security Groups/IAM, kiến trúc compute lai Fargate + EC2 ASG/EBS, kiến trúc lưu trữ dữ liệu trên Cloud (tóm gọn lược đồ 25 nhóm thực thể cốt lõi từ [database.md](file:///F:/N%C4%83m%203/CC/web-novel-system/docs/report/database.md) và chỉ rõ cách triển khai vật lý trên RDS PostgreSQL, ElastiCache Redis, S3/Glacier).
3. Chương 3 (Triển khai thực tế và kiểm thử trên AWS) ghi quy trình triển khai 4 CloudFormation stacks, bằng chứng ảnh chụp Console của các dịch vụ đang chạy và kết quả 4 nhóm bài test thực tế.
4. Chương 4 (Vận hành, bàn giao và chuyển giao công nghệ) gồm runbook vận hành và tối ưu chi phí theo giờ, quy trình backup/restore RDS, danh mục tài sản bàn giao, kế hoạch đào tạo kỹ thuật cho khách hàng, rà soát 6 trụ cột AWS Well-Architected và biên bản nghiệm thu.

## 8. Những chi tiết để lại cho bước lập kế hoạch thực thi

- Cấu trúc chính xác của lệnh khởi động và tham số `opencode serve` / `opencode pair` trong image `ghcr.io/anomalyco/opencode:2.2.6` (kiểm chứng trực tiếp từ container image trước khi viết entrypoint).
- Cách lưu khóa model AI đang kích hoạt giữa Admin và tất cả người dùng (bảng `policy_documents` trong RDS hoặc tệp chia sẻ/SSM để giữ đồng nhất đa task Fargate).
- Phân tách chi tiết từng task nhỏ, lệnh kiểm tra cú pháp CloudFormation (`aws cloudformation validate-template`), unit test cho `RedisService`, `RateLimiterService`, proxy `/opencode/*`, `--cloud-s3` seed và các bước chạy thật trên AWS.
