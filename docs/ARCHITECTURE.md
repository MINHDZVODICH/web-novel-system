# Kiến trúc tổng thể AWS

## 1. Mục tiêu và quyết định

Thiết kế đích cho NovelVerse, chưa phải hạ tầng đang chạy. Ưu tiên đã chọn: độ phủ dịch vụ trong [AWS.md](AWS.md) cho đồ án. Giữ nghiệp vụ trong [use-case/](use-case/) và hợp đồng [OpenAPI](openapi.yaml). Mỗi dịch vụ phải có workload hoặc bài lab và bằng chứng thực thi.

| Phương án | Đánh đổi | Lựa chọn thiết kế |
| --- | --- | --- |
| Fargate + RDS + S3 | Gọn, độ phủ học phần thấp | Lát cắt triển khai đầu tiên |
| Fargate cho HTTP, EC2 cho worker, managed data và event pipeline | Bao phủ nhiều mô-đun, thêm vận hành host và bản chiếu | Kiến trúc chính cho đồ án |
| ECS, EKS, Beanstalk cùng phục vụ HTTP | Trùng nền tảng nhưng không thêm nghiệp vụ | EKS/Beanstalk là lab thay thế |

Region đề xuất `ap-southeast-1`, hai AZ được tài khoản hỗ trợ. Xác minh engine, region, quota và quyền lab trước triển khai. Không giả định Free Tier đủ chi phí cho ALB, NAT, RDS, cache và warehouse.

## 2. Sơ đồ

```mermaid
flowchart TB
  Browser[Trình duyệt] --> DNS[Route 53]
  DNS --> Edge[CloudFront + WAF + Shield Standard]
  Edge -->|HTTPS, HTML/API không cache| ALB[Application Load Balancer]
  Edge -->|OAC + signed URL| S3[S3 private media]
  subgraph VPC[VPC - hai Availability Zones]
    ALB -->|mặc định| Web[ECS Fargate - Next.js]
    ALB -->|/api/*| API[ECS Fargate - NestJS]
    Web -->|public SSR nội bộ| API
    API --> DB[(RDS PostgreSQL Multi-AZ)]
    API --> Cache[(ElastiCache - taxonomy)]
    Worker[ECS EC2 worker + ASG + EBS] --> DB
    Worker --> EFS[EFS - vùng nhập tạm]
  end
  API --> Cognito[Cognito - mật khẩu]
  API --> S3
  Worker -->|outbox relay| SNS[SNS domain topic]
  SNS --> Q[SQS notifications + DLQ]
  Q --> Worker
  SNS --> AQ[SQS analytics + DLQ]
  AQ --> Projection[Lambda activity projector]
  Projection --> DDB[(DynamoDB activity)]
  S3 -->|ObjectCreated staging| IQ[SQS media + DLQ]
  IQ --> Images[Lambda image verifier]
  Images --> S3
  Images --> MQ[SQS media-result + DLQ]
  MQ --> Worker
  DDB -->|đọc SDK qua worker| Worker
  Worker -->|export ngày + manifest| Lake[S3 analytics]
  Schedule[EventBridge daily rule] --> Jobs[SQS export-jobs + DLQ]
  Jobs --> Worker
  Lake --> DW[(Redshift báo cáo)]
  Lake --> Cold[S3 Glacier storage classes]
  CW[CloudWatch alarms] --> Ops[SNS cảnh báo vận hành]
```

SNS domain và SNS cảnh báo vận hành tách riêng. SQS, SES, Secrets Manager hỗ trợ luồng triển khai; phân biệt với danh mục học phần trong [ma trận dịch vụ](AWS-SERVICE-MAP.md). Hạ tầng dự kiến quản lý bằng CloudFormation; chưa có template được tạo bởi lần sửa tài liệu này.

## 3. Network và edge

- Mỗi AZ: public subnet cho ALB/NAT, private application subnet cho ECS/EC2, isolated data subnet cho RDS/cache. EFS mount target truy cập từ private worker. Tasks, worker và database không có public IP.
- Public route → Internet Gateway; app route → NAT cùng AZ trong cấu hình HA; data subnet không có default route Internet. Gateway endpoints S3/DynamoDB gắn app route tables. Interface endpoints ECR API/DKR, Logs, Secrets Manager và SQS bật private DNS khi quota cho phép; ECR layers cũng cần S3. Endpoint SG nhận TLS từ workload SG.
- SG: ALB nhận 443 từ CloudFront origin-facing managed prefix list; web/API nhận port ứng dụng từ ALB SG; API nhận thêm từ web SG cho SSR. RDS 5432 chỉ từ API/worker/migration SG; cache từ API SG; EFS 2049 từ importer SG. Không mở SSH Internet. NACL phải cho return ephemeral ports.
- ALB internet-facing yêu cầu custom origin header bí mật từ CloudFront; default rule 403. Dùng đồng thời prefix list, HTTPS và header; không log header. Origin DNS và certificate phải khớp. [Hướng dẫn AWS](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html).
- ACM certificate CloudFront ở `us-east-1`; certificate ALB ở region ứng dụng. Route 53 alias → distribution. CloudFront → ALB dùng HTTPS và xác minh certificate.
- Behaviors: `/media/*` → S3 OAC + signed URL; `/_next/static/*` → web origin, cache asset theo hash; `/api/*`, `/_next/image*`, default HTML/RSC → ALB với TTL min/default/max bằng 0. Forward Authorization, cookie, query và header Next/RSC cần thiết; không cache `Set-Cookie`. Forward viewer Host cho web origin với origin DNS/certificate hợp lệ.
- `/api/*` cho đủ GET/HEAD/OPTIONS/PUT/POST/PATCH/DELETE. WAF body inspection không bao phủ mọi kích thước request; cấu hình oversize tương thích chapter import 2 MiB, backend vẫn kiểm tra toàn bộ body. Không coi WAF là validation của ứng dụng.

## 4. Cognito và phiên ứng dụng

Cognito giữ mật khẩu; RDS quyết định user UUID, role, trạng thái và phiên. API là credential adapter, giữ nguyên các endpoint đăng ký/đăng nhập/reset hiện có.

1. Đăng ký reserve UUID/username/email ở RDS (`identity_state=provisioning`); Cognito username kỹ thuật là UUID bất biến. Gọi `AdminCreateUser(MessageAction=SUPPRESS)` rồi `AdminSetUserPassword(Permanent=true)`. Chỉ trả 201 khi mapping `cognito_sub` và trạng thái ready đã commit. Không đánh dấu email verified khi chưa xác minh. [AdminCreateUser](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_AdminCreateUser.html), [AdminSetUserPassword](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_AdminSetUserPassword.html).
2. Login resolve username/email qua RDS rồi gọi `AdminInitiateAuth` với `ADMIN_USER_PASSWORD_AUTH`. App client server-side cho phép flow này; chỉ API role có quyền gọi. Thành công mới cấp access JWT ứng dụng 900 giây và rotating refresh family trong RDS. Không trả/lưu Cognito token hoặc refresh token; NovelVerse không chấp nhận Cognito JWT trực tiếp tại business API.
3. Mỗi request bảo vệ kiểm tra JWT, expiry, session/family, user status và identity state trong RDS; DB role là quyết định cuối. Khóa tài khoản/revoke có hiệu lực ngay dù đồng bộ disable Cognito đang retry. Không cache bỏ qua auth checks. Login chụp `credential_generation` trước gọi Cognito; transaction tạo session khóa user row và yêu cầu generation không đổi, state ready và account active. Reset/change tăng generation trước provider write; login xác thực bằng password cũ không được cấp phiên mới sau reset. Session lưu generation và guard so lại với user. Kiểm currentPassword để đổi email/username cũng chụp/recheck generation trong transaction cuối.
4. Đổi mật khẩu kiểm tra currentPassword qua Cognito trước; transaction đặt `credential_state=changing`, thu hồi phiên; sau đó gọi `AdminSetUserPassword`, hoàn tất trạng thái. Timeout mơ hồ thì chặn login/refresh và reconcile; không lưu mật khẩu trong outbox để retry.
5. Quy trình khôi phục mật khẩu (Password Reset Outbox qua SES): Để loại bỏ nguy cơ timing oracle và đảm bảo độ tin cậy gửi email, API tạo token một lần, mã hóa token bằng AES-256-GCM với `RESET_TOKEN_OUTBOX_KEY` (32 byte hex) và lưu vào bảng `outbox_events`. Worker xử lý độc lập (`npm run auth:reset-worker`, thực thi `tsx src/features/auth/password-reset-outbox-cli.ts`) quét các mẻ 20 sự kiện (`batchSize: 20`), giải mã token và gửi link đặt lại qua SES (`MAIL_TRANSPORT=ses`). Thất bại tạm thời áp dụng lũy thừa lùi dần (`min(2^attempts * 10s, 3600s)`). Sau 5 lần thất bại liên tiếp (`MAX_OUTBOX_ATTEMPTS = 5`), sự kiện được chuyển thành deadletter bền vững (`locked_by = 'deadletter'`, `dispatched_at = NULL`). Reset chỉ gọi đặt mật khẩu mới ở Cognito sau khi đối soát token hash hợp lệ trong PostgreSQL.
6. Provisioning bị gián đoạn: registration trùng chỉ trả conflict/generic recovery guidance, không được ghi đè password của UUID đã reserve. Chỉ finalize khi chứng minh password đã đặt bằng Cognito authentication, hoặc recovery bằng one-time email token gửi tới email đã reserve. Không cấp app session khi identity chưa ready. Mỗi user chỉ có một credential operation với operation ID; trạng thái changing/reconcile không cho bắt đầu provider write thứ hai. Timeout phải đối soát operation trước, nếu chưa chứng minh request cũ đã kết thúc thì tiếp tục chặn write. Không xóa Cognito user khi chưa phân biệt timeout/thành công. Username/email hiển thị do RDS quản lý; đổi chúng không đổi Cognito username.

JWT signing key nằm trong Secrets Manager, có `kid` để rotation; KMS mã hóa dữ liệu at rest. Contract chưa hỗ trợ Cognito MFA challenge cho end-user: nếu bật phải thêm API/UI challenge flow trước. MFA cho root/IAM người vận hành là yêu cầu riêng. Không nhập mật khẩu/hash/role từ localStorage.

## 5. Kho dữ liệu và consistency

| Kho | Vai trò | Khi lỗi |
| --- | --- | --- |
| RDS PostgreSQL | Quyền/phiên, tác phẩm/revision, bookmark/history/activity, thảo luận truyện/chương, lists, notifications, support, audit/outbox, ranking snapshots (diễn đàn/bảng tin/chat riêng bị loại bỏ) | Readiness 503; không giả lập save thành công |
| Cognito | Credential và subject, không giữ domain role | Login/password operations 503; phiên ứng dụng hiện có vẫn theo RDS |
| S3 | Upload staging, ảnh verified; analytics/archive tách bucket | Không tự đánh dấu media ready |
| ElastiCache | Taxonomy công khai, TTL 300 giây, key có version | Bypass về RDS; không ảnh hưởng auth/publication |
| DynamoDB | Activity user/day được chiếu từ RDS event | Retry queue; đọc và bookmark không bị chặn |
| Redshift | Tổng hợp ngày về chương/bookmark và reading seconds tự khai | Ghi watermark/incomplete; không phục vụ OLTP |
| EBS/EFS | Host/scratch, staging nhập theo manifest | Khôi phục job từ S3; không giữ bản thảo duy nhất |

RDS Multi-AZ standby không phải read replica. Aurora là lab chuyển engine. DynamoDB/Redshift là bản chiếu tái tạo được, không dùng để cấp quyền hoặc xác nhận publication. Reading seconds do client báo cáo, chỉ thống kê công khai khi opt-in; không suy ra lượt xem đã xác thực. Schema chi tiết tại [DATABASE.md](DATABASE.md).

## 6. Publication, sự kiện và lịch

```mermaid
sequenceDiagram
  participant C as Browser
  participant A as API
  participant D as RDS
  participant R as Worker relay
  participant Q as SNS/SQS
  participant W as Consumer
  C->>A: Publish + expectedVersion
  A->>D: Transaction: quyền, snapshot, public pointer, outbox
  D-->>A: Commit
  A-->>C: Kết quả theo OpenAPI
  R->>D: Claim outbox với lease
  R->>Q: Publish eventId + aggregateVersion
  Q-->>R: Accepted
  R->>D: Mark dispatched
  Q->>W: At-least-once delivery
  W->>D: Dedup + notification trong transaction
  W-->>Q: Ack sau commit
```

- Relay có thể gửi lại sau crash. Notification unique `(user_id,event_id)`; activity projection dùng version tăng đơn điệu. Không hứa exactly-once giữa các dịch vụ. [Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).
- SNS subscription chỉ tới SQS, queue policy giới hạn topic ARN, raw message delivery cho envelope domain. Mặc định đồ án: retention queue 4 ngày, DLQ 14 ngày, maxReceiveCount 5; alarm DLQ > 0 và oldest message > 300 giây. Consumer chỉ ack sau durable commit; đối soát trước expiry.
- Mỗi SNS→SQS subscription còn có **subscription delivery DLQ riêng**, khác consumer DLQ: bắt lỗi SNS không đưa được message vào queue do policy/KMS/endpoint. Cấp queue/KMS policy cho SNS, alarm delivery failures và DLQ; giữ outbox đã dispatched 30 ngày để replay theo eventId khi cần. SNS accepted không chứng minh subscriber đã nhận. [SNS DLQ](https://docs.aws.amazon.com/sns/latest/dg/sns-dead-letter-queues.html).
- Schedule chương: UTC + immutable revision trong RDS. Worker poll 15 giây (`npm run chapters:publication-worker`), claim `SKIP LOCKED`, recheck trạng thái và publish/outbox cùng transaction. SQS không là lịch hẹn dài hạn. Mục tiêu demo: xuất hiện trong 60 giây sau due time khi khỏe; phải đo thực tế trước cam kết SLA.
- Bảo trì hoạt động đọc (Reading Maintenance): `npm run reading:maintenance -- --once` (hoặc loop định kỳ) dọn dẹp vé đọc hết hạn sau 24h, thùng thống kê phút sau 8 ngày, biên nhận chi tiết sau 35 ngày và thùng ngày cũ hơn 100 ngày UTC theo thứ tự khóa user -> work.
- Dọn dẹp snapshot xếp hạng (Rankings Maintenance): `npm run rankings:maintenance -- --once` sử dụng khóa giao dịch advisory PostgreSQL `rankings:cleanup` chống tranh chấp giữa các worker; xóa các snapshot hết hạn quá 24h (batch 500, `SKIP LOCKED`) và thùng hạn mức cũ hơn 2 ngày UTC.
- Ẩn/xóa work bị lọc ngay trong truy vấn RDS; cleanup async không trì hoãn privacy. Không cache work body hoặc visibility ở CDN/ElastiCache.
- Export ngày lấy RDS snapshot và DynamoDB có watermark → S3 manifest → Redshift staging/MERGE. Chạy lại không nhân đôi; lag thì đánh dấu incomplete và retry.
- EventBridge daily rule gửi SQS export-jobs; worker tạo job unique theo ngày và loại export. Rule target delivery DLQ tách consumer DLQ, queue policy giới hạn source rule ARN. Trigger trùng/manual replay không tạo export chạy song song; missed run được reconcile từ export_runs.

## 7. Media

Presigned POST có hạn 5 phút, key `staging/{ownerId}/{assetId}/{nonce}`, ràng buộc key/MIME/kích thước theo OpenAPI. S3 Block Public Access, bucket-owner-enforced; CORS chỉ origin ứng dụng. Browser không có AWS credential.

S3 ObjectCreated → SQS media → Lambda đọc đúng source version, kiểm tra magic bytes/kích thước/tối đa 20 megapixel, decode và re-encode JPEG/PNG/WebP, bỏ metadata. Ghi `media/verified/{assetId}/{sourceVersionId}` bất biến, gửi kết quả version/checksum qua SQS media-result. Worker kiểm tra correlation/version rồi cập nhật RDS ready/rejected. Bật bucket versioning; không phục vụ staging hoặc cho browser ghi verified prefix. Event trùng/lệch thứ tự phải an toàn.

`POST completion` giữ hợp đồng đồng bộ: kiểm tra owner; ready thì 200; còn pending thì 409 `MEDIA_409` với `details.retryAfter`, client chờ rồi thử lại. Không thêm 202 ngầm. Job pending quá 24 giờ được reconcile rồi dọn; lifecycle không được xóa dữ liệu còn chờ retry. Tài nguyên chỉ được gắn ảnh ready đúng owner/purpose.

`GET access` kiểm tra visibility hiện tại, trả signed CloudFront URL tối đa 300 giây. Sau ẩn/xóa, URL đã cấp có thể còn dùng đến expiry; kiểm thử và công bố giới hạn này. Nếu cần thu hồi tức thì phải thêm proxy kiểm tra mỗi lần đọc. Không dùng signed URL làm asset ID.

Viewer path `/media/verified/{assetId}/{sourceVersionId}` khớp nguyên S3 key, không có URI rewrite. Media behavior cache disabled; object metadata và viewer response `Cache-Control: private, no-store`. Ảnh cần authorization dùng `<img>` trực tiếp hoặc Next Image `unoptimized`; không qua Next optimizer, service worker hay cache proxy khác. CDN vẫn cache static assets theo hash. 300 giây giới hạn yêu cầu tải mới bằng URL cũ, không thể thu hồi bytes đã tải hoặc ảnh người dùng đã lưu. [Next Image](https://nextjs.org/docs/app/api-reference/components/image).

## 8. Phạm vi trình diễn

EC2/EBS/ASG có worker thật. EFS dùng trong đợt nhập dữ liệu offline theo manifest, không bắt JSON chapter batch đi qua filesystem. DynamoDB/Redshift triển khai ở pha phân tích sau lát cắt ứng dụng đầu tiên.

EKS/Beanstalk/Aurora/DAX/NLB là lab thay thế, không tạo đường bypass production. VPN/Transit Gateway/Direct Connect/Snow phụ thuộc tài khoản, đầu mạng và thiết bị; chưa chạy thì ghi thiết kế. CloudTrail không thay audit nghiệp vụ; Config không thay authorization tests; Budgets chỉ cảnh báo. Xem [DEPLOYMENT.md](DEPLOYMENT.md) và [AWS-SERVICE-MAP.md](AWS-SERVICE-MAP.md).
