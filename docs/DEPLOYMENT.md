# Triển khai và nghiệm thu đồ án AWS

## 1. Trạng thái và điều kiện đầu vào

Đây là runbook đích, chưa có IaC/backend/container thay đổi trong lần thiết kế tài liệu. Theo [kiến trúc](ARCHITECTURE.md) và [ma trận dịch vụ](AWS-SERVICE-MAP.md). Không chạy lệnh tạo tài nguyên khi chỉ đang rà tài liệu.

Trước triển khai: xác minh account identity, quyền IAM/lab, region `ap-southeast-1`, hai AZ, domain/DNS, SES sender/quota, Cognito pool và engine versions. PostgreSQL 17/Prisma 7 là baseline từ tài liệu cũ, không là cam kết hỗ trợ của mọi lab/region. IAM/root MFA; không dùng root cho deploy. Không yêu cầu tạo Organizations hoặc Direct Connect khi tài khoản học không cấp quyền.

Tag tất cả resource hỗ trợ tagging: Project=NovelVerse, Environment=dev/staging/prod/lab, Owner, CostCenter, ExpiresAt. Cost allocation tags cần activate trong billing. Ngân sách do nhóm đặt theo giờ demo; Budgets cảnh báo 50/80/100%, không dừng mọi chi phí tự động.

## 2. Topology và năng lực ban đầu

| Thành phần | Cấu hình khởi đầu đề xuất | Ràng buộc |
| --- | --- | --- |
| VPC | CIDR 10.20.0.0/16, public/app/data mỗi AZ | Không trùng CIDR importer/VPN lab |
| ECS web/API | Fargate, mỗi service desired/min 2, max 4 | Spread hai AZ, stateless, API/web SG riêng |
| EC2 worker | ECS capacity provider ASG min 2/desired 2/max 4 | ECS-optimized AMI, encrypted gp3 EBS, draining |
| Worker ECS service | Desired 2, chống trùng bằng DB locks/leases | ASG capacity và task count là hai policy khác nhau |
| RDS | PostgreSQL Multi-AZ, encrypted, deletion protection | PITR 7 ngày đề xuất, storage/pool dựa load test |
| Cache | ElastiCache replication group, TLS/auth, Multi-AZ nếu engine hỗ trợ | Chỉ taxonomy, API fallback RDS |
| S3 | Media, analytics, audit/log buckets riêng, private/versioning | Lifecycle theo loại, OAC chỉ media verified |
| DynamoDB | On-demand, PITR, KMS, private projection | Không dùng TTL để quyết định xóa tức thì |
| Redshift | Workgroup/cluster riêng pha analytics | Usage limits/alarms, dọn sau demo khi cho phép |
| EFS | Encrypted, mount targets hai AZ, TLS, access point importer | Chỉ mount trong job nhập có kiểm soát |

Giá trị min 2 phục vụ demo HA, không phải tối ưu chi phí tối thiểu. Không gán instance type/RPU giá cố định trước Calculator/quota. Lab thay thế không kết nối cùng database writer production.

## 3. IaC và thứ tự rollout

CloudFormation dự kiến tách stack network, security/logging, data, compute, edge và labs. Data stacks dùng deletion protection/retain phù hợp; không xóa data stack như teardown stateless. Tất cả template và CI scripts là công việc triển khai tiếp theo.

1. Bật billing alarms/Budgets, log bucket, IAM/KMS/CloudTrail; kiểm quyền deploy và giới hạn quota.
2. Tạo network/endpoints/SG; kiểm egress/private DNS và hai AZ.
3. Tạo RDS/Cognito/S3/Secrets, migration user và runtime user riêng. Tạo schema từ migration reviewed; cấu hình Cognito password policy tương thích API_SPEC.
4. Build/test images, đẩy ECR, bật Inspector enhanced scan và xử lý findings theo severity trước release; lưu digest + migration version + OpenAPI version vào release manifest. Không deploy tag latest không xác định.
5. Chạy một migration task an toàn `npm run db:migrate` (`tsx scripts/migrate.ts`), áp dụng 24 migration tuần tự qua `prisma migrate deploy`; nếu database chứa bảng staging import chưa có lịch sử migration thì chạy với cờ `--adopt-staging`; tuyệt đối không dùng `prisma migrate reset` trên môi trường thật; runtime role không có DDL. Size tổng pools của API/worker/release task dưới DB limit.
6. Deploy API/web services; health probe đúng port; test internal API rồi ALB path routing. Hiện frontend start bind localhost cần đổi 0.0.0.0 khi làm container.
7. ACM/Route 53/CloudFront/WAF: certificate edge us-east-1, origin cùng region ứng dụng; HTTPS, origin header + prefix list, dynamic cache disabled.
8. Chạy lát cắt hai tài khoản; chỉ sau đó bật worker/outbox/queues, media verifier, cache, analytics và import lần lượt.
9. Chạy fault/restore drills, thu bằng chứng, ghi hạn chế và chi phí. Lab EKS/Beanstalk/Aurora/DAX/NLB thực hiện riêng sau ứng dụng chính.

Secrets Manager env injection chỉ đọc khi task start: rotate secret rồi thay tasks, xác minh key overlap/DB connections trước retire secret cũ. [AWS docs](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html).

## 4. IAM, bảo mật và delivery

| Role | Quyền tối thiểu |
| --- | --- |
| Web task | Public internal API; không AWS data credentials nếu không cần |
| API task | Cognito credential operations giới hạn pool; S3 staging grant, read metadata; CloudFront signing key; app secrets |
| Worker task | RDS runtime, SNS publish, SQS consume, S3 import/export, DynamoDB reads, analytics loader; chỉ Cognito enable/disable cho status sync |
| Image Lambda | S3 staging version read, verified write; SQS result send; không RDS/password admin |
| Activity Lambda | SQS analytics consume và conditional DynamoDB write; không Cognito/S3 media |
| Migration/release | ECR/task operations, schema DDL trong release task; tách khỏi runtime |
| ECS execution | Pull image, log setup và read secret injection cụ thể; không là role nghiệp vụ |

CloudFront key group và private signing key dùng cho media; OAC bucket policy ràng distribution ARN và verified prefix. KMS key policy phải cho phép OAC decrypt khi dùng SSE-KMS. Cache policy media không đưa Signature/Policy/Key-Pair-Id/Expires vào cache key; CloudFront vẫn kiểm chữ ký viewer mỗi request. Staging luôn bị chặn.

Backend validate toàn body độc lập WAF. Cấu hình origin request forwarding cho Authorization/Cookie/Host/query/Next RSC, chống cache rò tài khoản. Chính sách TLS, log retention và redaction được kiểm qua fixture, không test DDoS.

Media viewer /media/verified/... khớp S3 key, cache disabled + viewer/object no-store; frontend img/unoptimized, không Next optimizer. Cấp SNS subscription delivery DLQ riêng từng subscription, queue/KMS policy đúng và alarm cả delivery failure/DLQ; consumer DLQ không bắt được message chưa vào queue. Retain dispatched outbox 30 ngày, recovery bằng replay eventId sau sửa transport.

## 5. Observability và scale

CloudWatch dashboard: ALB p95/5xx/target health, ECS CPU/memory/task restarts, EC2 memory qua Agent, RDS connections/CPU/storage, outbox oldest age, due-schedule lag, SQS oldest/DLQ, Lambda errors/throttles, DynamoDB conditional reject/lag và Redshift load status.

Giá trị khởi đầu đồ án: 5xx > 1% trong 5 phút khi có ít nhất 100 requests; p95 > 1 giây trong 5 phút; queue age > 300 giây; DLQ visible > 0; schedule lag > 60 giây. Chốt lại sau load test, không tuyên bố đây là SLA đã đo. Alarm → SNS ops email đã confirm subscription.

Fargate target tracking CPU 60% và giới hạn max 4; cooldown khởi đầu 120 giây. EC2 managed scaling cho capacity provider; worker task count scale theo backlog/task có giới hạn pool. Scale-in drain queue và đợi job checkpoint. Không auto-scale số database writer hay kỳ vọng Multi-AZ standby tăng throughput đọc.

CloudTrail ghi thay đổi hạ tầng; Config đánh giá S3 public access/encryption/SG. Audit nghiệp vụ nằm RDS với requestId. Log app dev 7 ngày/staging 14 ngày đề xuất; audit/archive theo chính sách dữ liệu được nhóm chốt, không sao chép mật khẩu/token/draft body.

## 6. Retry, sự cố và phục hồi

| Sự cố | Phản ứng và đối soát |
| --- | --- |
| Worker chết sau SNS accepted | Relay gửi lại cùng eventId; consumer dedup, notification không trùng |
| Queue poison/consumer lỗi | Retry bounded → DLQ, alarm; sửa consumer rồi redrive batch nhỏ giữ eventId |
| Cache down | Bypass taxonomy về RDS; theo dõi DB pressure |
| Cognito timeout | Login/password trả lỗi phù hợp; provisioning/changing chặn cấp phiên đến reconcile |
| RDS failover | Retry transient connection với backoff; POST mơ hồ phải đối soát commit |
| Media source bị upload lại | Verify đúng version; result stale bị bỏ, không publish tệp chưa kiểm |
| Activity event v1 đến sau v2 | Conditional version không cho dữ liệu lùi; ack stale event an toàn |
| Redshift thiếu batch | Incomplete/watermark, replay manifest, staging/MERGE idempotent |
| Work bị hide/delete | RDS reads từ chối ngay; URL media đã cấp có thể sống tối đa 300 giây |

Backup RDS/PITR, S3 versioning và DynamoDB PITR; Redshift snapshot theo cơ chế deployment được chọn. Hằng đợt demo restore RDS vào instance riêng, chạy smoke/row counts/constraints, đổi kết nối chỉ sau review. Mục tiêu RPO ≤15 phút/RTO ≤2 giờ là mục tiêu thiết kế cần đo; không cam kết tự động từ việc bật backup.

RDS restore không rollback Cognito password. Khi phục hồi, revoke toàn bộ app sessions/reset tokens và reconcile user UUID/Cognito status trước mở login; không phục hồi password_hash từ backup cũ. Dừng outbox dispatcher lúc đối soát mốc replay; dùng idempotency keys để không gửi notification cũ nhiều lần.

Rollback app về image digest trước nếu schema còn tương thích. Migration expand/backfill/contract; không `migrate reset`/`db push` production, không sửa applied migration. Contract step phá dữ liệu cần restore drill/forward repair. Queue schema version phải tương thích consumer cũ trong rolling deploy.

## 7. Analytics/import/archive

Activity projection private; export sang Redshift chỉ tổng hợp ngày, không email/password/session/draft. Có metric reading seconds thì ghi client-reported. Opt-out phải loại khỏi public report ở lần refresh kế tiếp và có quy trình sửa/xóa bản export liên quan; không xem TTL DynamoDB là bảo đảm xóa ngay.

Export job có lease/run ID, source watermark và S3 manifest/checksum; warehouse staging/MERGE đúng key ngày/metric. Dữ liệu CUR/billing tách schema/bucket và role khỏi báo cáo nội dung. Không đọc trực tiếp Redshift để quyết định role/quyền.

EventBridge daily rule → SQS export-jobs → worker; delivery DLQ và consumer DLQ riêng, queue/KMS policy giới hạn rule ARN. Unique job theo ngày/loại và reconcile missed run; trigger manual phải cùng dedup key. Athena query CUR trên S3 bằng workgroup giới hạn bytes scanned/result encryption, metadata Glue catalog hỗ trợ. QuickSight chỉ lab dashboard aggregate có quyền giới hạn; API Gateway chỉ lab IAM-authenticated Lambda fixture, không origin bypass. Chi tiết bằng chứng tại service map.

Importer EFS chỉ dùng dữ liệu có quyền sử dụng, manifest về S3, checksum/size/provenance, worker sandbox path. Nhập thành draft, không tự publish; giữ mapping nguồn→UUID và backup. API JSON chapter batch vẫn hoạt động trực tiếp RDS.

Glacier lifecycle chỉ áp dụng archive đủ tuổi, không verified media đang tham chiếu. Thử restore một archive fixture bằng class hỗ trợ retrieval; ghi thời gian/chi phí thực. Chưa đủ tuổi lifecycle thì bằng chứng mới là cấu hình rule, không phải archive đã chuyển.

## 8. Checklist nghiệm thu

- [ ] Hai tài khoản login → author → draft → publish/schedule → public read → bookmark → logout; private data không lọt sang account khác.
- [ ] Validation password mới không whitespace; signup/reset/change cùng policy; refresh reuse, lock JWT và password timeout an toàn.
- [ ] Login đã verify password cũ bị từ chối nếu reset đổi generation trước session commit; signup retry không takeover email/username reserve; provider writes không chạy song song.
- [ ] Draft edit không thay public revision; conflict/rollback/batch atomicity và schedule-cancel race đúng.
- [ ] Direct ALB/S3/staging denied; private media hết hạn; HTML/API/cookie không shared-cache.
- [ ] Ảnh MIME giả/oversize/bomb/version-race bị chặn; completion pending/retry UI đúng.
- [ ] Worker restart, duplicate/out-of-order, DLQ/redrive và queue backlog được quan sát; không mất event vì mark sớm.
- [ ] SNS delivery failure do queue policy đi subscription DLQ/alarm; replay outbox không trùng notification. Private media không đi qua Next optimizer hoặc browser persistent cache.
- [ ] Cache failover về RDS; activity rebuild; Redshift replay không trùng; opt-out không lộ public statistics.
- [ ] Scale-out/in, EC2 replacement, RDS failover và backup restore có số đo.
- [ ] Lint OpenAPI, type generation và desktop/mobile với API thật; mock không thay integration.
- [ ] Mỗi dòng service map có trạng thái thực tế và bằng chứng; dịch vụ chưa chạy ghi đúng thiết kế/lab/không khả dụng.

## 9. Chi phí, teardown và bàn giao

Calculator phải có: compute/task/EC2/EBS, RDS/storage/backup, NAT từng AZ, public IPv4/ALB/LCU, interface endpoints từng AZ, CloudFront egress, requests/S3/KMS, cache/EFS, SQS/SNS/Lambda, DynamoDB/PITR, Redshift, log/Config/CloudTrail và domain. Cùng region không đồng nghĩa mọi transfer miễn phí. Không chép giá/Free Tier/support plan từ giáo trình làm cam kết.

Sau demo lưu release manifest, evidence, estimate và chi phí thực tế đã xuất hiện. Teardown đúng stack lab: EKS control plane/nodes/LB/EBS, Beanstalk environment và dependency, DAX, Aurora, NLB/VPN/TGW attachments. Dừng app không xóa NAT, EIP, endpoint, volume, snapshot, cache hoặc log charges. Kiểm Billing/Cost Explorer sau khi số liệu cập nhật.

Data retain/deletion phải chủ động: xác minh backup có thể restore trước purge; không xóa shared KMS key hoặc bucket chứa bằng chứng chưa sao lưu. Không mua commitment/Shield Advanced/Direct Connect/Snow để đánh dấu dùng dịch vụ. Organizations/support/hybrid không có quyền thì ghi giới hạn trong báo cáo.

Bàn giao theo sáu trụ cột Well-Architected: operational excellence (runbook/alarms), security (roles/privacy), reliability (restore/retry), performance (load/scale), cost (estimate/teardown), sustainability (giờ chạy/scale-down). Nhóm tự phân công người chịu trách nhiệm và reviewer cho từng bằng chứng; review lại findings Trusted Advisor trong phạm vi support plan hiện có.
