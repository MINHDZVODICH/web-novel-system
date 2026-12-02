# Kiến trúc & Triển khai Backend NovelVerse

NestJS 11 / TypeScript, PostgreSQL 17 / Prisma 7.10.1, Node.js 22.13+ (kiểm thử trên Node 22). API prefix `/api/v1`; các endpoint giám sát hạ tầng `/health/live` và `/health/ready` không có prefix và không bọc envelope.

Hệ thống backend hiện thực hiện trọn vẹn mô hình modular monolith gồm 11 module chính:
- **Auth & Users:** Đăng ký/đăng nhập bằng mật khẩu băm với scrypt trong PostgreSQL, application JWT (RAM, 900s), rotating refresh token families, và worker xử lý hàng đợi outbox khôi phục mật khẩu qua SES (`npm run auth:reset-worker`).
- **Catalog & Authoring (UC3.1–3.5):** Quản lý truyện Novel/Comic, cập nhật trạng thái xuất bản, quản lý chi tiết metadata, xóa nguyên tử, lập lịch phát hành chương (`npm run chapters:publication-worker`) và nhập ZIP chương (`npm run chapters:import-worker`).
- **Media Pipeline:** Quản lý upload S3 private, xác thực ảnh qua Lambda/SQS và worker đối soát (`npm run media:worker`).
- **Library & Reading (UC6.2):** Quản lý bookmark (khóa lạc quan `expectedVersion`), đánh giá số 1–10 (bước 0.1), worker tính điểm định kỳ (`npm run library:rating-worker`), phiên đọc và dọn dẹp hoạt động đọc (`npm run reading:maintenance`).
- **Rankings / Leaderboard (UC6.7):** Bảng xếp hạng tác phẩm, tác giả, độc giả theo ngày/tuần/tháng với chữ ký snapshot token HMAC và phân trang con trỏ; worker dọn snapshot hết hạn và giới hạn lưu lượng (`npm run rankings:maintenance`).
- **Community, Lists, Notifications, Support:** Thảo luận được giới hạn chặt chẽ ở cấp truyện/chương (bình luận, trả lời, đánh giá, thích); danh sách đọc cá nhân/công khai; thông báo hệ thống; hòm thư liên hệ và kiểm duyệt phản hồi. Diễn đàn độc lập (`/boards`), bảng tin chung (`CommunityFeed`), bài đăng tường cá nhân và tin nhắn trực tiếp giữa người dùng (`/messages`, `/chat`) đã bị loại bỏ khỏi phạm vi dự án.
- **Policies (UC13.3):** Quy định cộng đồng và chính sách quyền riêng tư từ cơ sở dữ liệu (`npm run db:seed:policies`).

> **Ranh giới giao diện frontend:** Giao diện frontend hiện được đóng băng nguyên bản từng byte từ commit `main` gốc (`8b73e370e12e5dfca502657f3547c0f31901ab70`), chạy với tài khoản cục bộ và dữ liệu mẫu (nhánh W2 frontend bị hủy bỏ). Backend có đầy đủ năng lực nghiệp vụ và kiểm thử tích hợp, nhưng chưa đấu nối HTTP trực tiếp với frontend.

## Chạy development

Từ thư mục `backend`, cài đặt `npm ci`, sao chép `.env.example` thành `.env` và điền giá trị cấu hình hợp lệ (tuyệt đối không commit file `.env` vào Git):

```bash
# Khởi tạo Prisma Client và chạy migration vào PostgreSQL:
npm run db:generate
node --env-file=.env --import tsx scripts/migrate.ts

# Nạp taxonomy danh mục ban đầu:
node --env-file=.env --import tsx prisma/seed.ts --taxonomy-only

# Khởi chạy server phát triển:
node --env-file=.env --import tsx src/main.ts
```
*(Lưu ý: Nếu phiên shell/terminal đã export hoặc nạp sẵn các biến môi trường từ `.env`, có thể sử dụng các lệnh npm ngắn gọn: `npm run db:migrate`, `npm run db:seed:taxonomy`, `npm run dev`)*.

### Khởi tạo điều khoản tác giả (Author Terms Setup)
Để kích hoạt tính năng tác giả (`author-access`), hệ thống yêu cầu điều khoản tác giả đã được duyệt hợp lệ (`author-terms` version 1) trong cơ sở dữ liệu:
1. Mặc định lệnh `npm run db:seed:taxonomy` chỉ nạp taxonomy (`--taxonomy-only`), quyền tác giả vẫn bị vô hiệu hóa khi chưa có điều khoản được duyệt.
2. Để duyệt và kích hoạt: người vận hành rà soát nội dung tại `content/author-terms.proposed.json`, tạo tệp `content/author-terms.json` với `approved: true` và `version: 1`, sau đó chạy:
   ```bash
   node --env-file=.env --import tsx prisma/seed.ts
   ```
   (hoặc `npm run db:seed`). Tuyệt đối không tự động duyệt (auto-approval) mà không qua rà soát nội dung pháp lý.

### Sinh TypeScript Contracts từ OpenAPI
Khi cập nhật đặc tả trong `docs/openapi.yaml`, chạy lệnh sau để cập nhật types hợp đồng chuẩn tắc cho backend:
```bash
npm run contracts:generate
```
Lệnh thực thi `npx openapi-typescript ../docs/openapi.yaml -o src/shared/contracts/generated.d.ts` (ghim `openapi-typescript@7.13.0` trong `devDependencies`). Backend trực tiếp sở hữu file contract types này, tuyệt đối không chạm vào thư mục frontend đóng băng.

`DATABASE_URL` trỏ tới PostgreSQL của ứng dụng; `WEB_ORIGIN` là origin của frontend (mặc định `http://127.0.0.1:3001`); `JWT_SIGNING_KEY` ít nhất 32 ký tự ngẫu nhiên. Cookie refresh HttpOnly/SameSite=Lax, Path `/api/v1/auth`; production dùng `__Secure-refresh`, HTTP dev dùng `refresh`. Access token chỉ lưu trong bộ nhớ tạm (RAM); thời hạn tối đa của family là 30 ngày.

## Hướng dẫn nâng cấp migration an toàn (Additive Upgrade)

Cơ sở dữ liệu ứng dụng áp dụng quy tắc nâng cấp **hoàn toàn cộng dồn (additive)**, tuyệt đối không dùng các lệnh xóa dữ liệu (`prisma migrate reset` hoặc `prisma db push --force-reset`):

1. **Database mới/rỗng:** Chạy `npm run db:migrate` (`tsx scripts/migrate.ts`). Script sẽ gọi `prisma migrate deploy` để chạy tuần tự 24 migration đã duyệt (`202611110000_import_staging` đến `202611160002_auth_social_authors`).
2. **Database đã có sẵn bảng staging import:** Nếu database đã có bảng `import_sources` và `catalog_works` nhưng chưa ghi nhận bảng `_prisma_migrations`, chạy:
   ```bash
   node --env-file=.env --import tsx scripts/migrate.ts --adopt-staging
   ```
   Lệnh sẽ đối chiếu cấu trúc cột của staging, đánh dấu migration `202611110000_import_staging` là đã hoàn thành và áp dụng tiếp các migration sau mà không làm mất dữ liệu hiện hữu.
3. Bằng chứng kiểm thử: Kiểm thử nâng cấp trên cơ sở dữ liệu populated test PostgreSQL 17 đã xác minh toàn bộ dữ liệu mẫu (`users`, `works`, `chapters`, `reading_history`) được bảo toàn nguyên vẹn sau khi áp dụng migration `202611160001` và `202611160002`.

## Worker Outbox khôi phục mật khẩu qua SES

Để tránh rò rỉ thời gian (*timing oracle*) và đảm bảo gửi mail tin cậy, quy trình khôi phục mật khẩu sử dụng bảng `outbox_events` với mã hóa token AES-256-GCM:

```bash
npm run auth:reset-worker
```
- **Lệnh thực thi:** `tsx src/features/auth/password-reset-outbox-cli.ts`.
- **Cấu hình yêu cầu:** `RESET_TOKEN_OUTBOX_KEY` (chuỗi hex 32 byte), `APP_URL`, `MAIL_TRANSPORT` (`ses` hoặc `mock`), `SES_REGION`, `SES_FROM_EMAIL`.
- **Cơ chế xử lý:** Mỗi chu kỳ quét lấy tối đa 20 sự kiện (`batchSize: 20`).
- **Thử lại và Deadletter:**
  - Áp dụng lũy thừa lùi dần (*exponential backoff*): `min(2^attempts * 10s, 1 giờ)`.
  - Giới hạn thử lại tối đa là 5 lần (`MAX_OUTBOX_ATTEMPTS = 5`).
  - Sau 5 lần thất bại, sự kiện được đánh dấu bền vững thành deadletter (`locked_by = 'deadletter'`, `dispatched_at = NULL`) để người vận hành kiểm tra, không tiếp tục spam SES.

## Worker Dọn dẹp Snapshot & Bảng xếp hạng (Rankings Maintenance)

Dịch vụ bảng xếp hạng (UC6.7) lưu trữ snapshot tạm thời trong PostgreSQL kèm con trỏ phân trang có chữ ký:

```bash
# Chạy một lượt duy nhất rồi dừng:
npm run rankings:maintenance -- --once

# Chạy vòng lặp định kỳ (mỗi giờ một lần):
npm run rankings:maintenance
```
- **Lệnh thực thi:** `tsx src/features/rankings/ranking-cleanup-cli.ts`.
- **Cấu hình yêu cầu:** `RANKINGS_CURSOR_SECRET` (khóa ký HMAC tối thiểu 32 byte UTF-8).
- **Cơ chế bảo vệ:** Dùng khóa advisory cấp giao dịch PostgreSQL `rankings:cleanup` (`pg_try_advisory_xact_lock(hashtextextended('rankings:cleanup', 0))`) chống tranh chấp khi chạy đa tiến trình worker.
- **Quy tắc dọn dẹp:**
  - Snapshot hết hạn sau 24 giờ kể từ lúc tạo; worker dọn các snapshot có `expires_at < now - 24h` (giới hạn 500 dòng mỗi mẻ với cú pháp `SKIP LOCKED`).
  - Thùng hạn mức xếp hạng (`ranking_snapshot_rate_buckets`) cũ hơn 2 ngày UTC bị xóa tự động.

## Worker Bảo trì Hoạt động Đọc (Reading Maintenance)

Dịch vụ đọc truyện (UC6.2) lưu trữ vé đọc, sự kiện đọc và thùng thống kê theo phút:

```bash
# Chạy một lượt duy nhất:
npm run reading:maintenance -- --once

# Chạy định kỳ mỗi giờ:
npm run reading:maintenance
```
- Dọn dẹp vé đọc (`tickets`) hết hạn sau 24 giờ.
- Dọn dẹp thống kê phút (`minute buckets`) sau 8 ngày.
- Dọn dẹp biên nhận và chi tiết hoạt động sau 35 ngày.
- Dọn dẹp thùng ngày (`daily buckets`) cũ hơn 100 ngày UTC.
- Tuân thủ thứ tự khóa người dùng trước, khóa tác phẩm sau để chống deadlock với luồng tác giả và quản trị.

## Trạng thái Module Cộng đồng & Hỗ trợ (W3)

- **Đã tích hợp trong AppModule:** Toàn bộ 4 module `CommunityModule`, `ListsModule`, `NotificationsModule`, `SupportModule` đã được khai báo chính thức tại `AppModule.register()` (commit `4011788`), loại bỏ hoàn toàn SQLite và fake guard.
- **Phạm vi thảo luận:** Giới hạn nghiêm ngặt ở cấp truyện và chương (`targetType` là `work` hoặc `chapter`), bao gồm bình luận, trả lời, đánh giá, upvote/downvote.
- **Trạng thái tích hợp nhánh W3 (commit `221091e` / baseline `84f23b5`):** W3 đã hoàn tất sửa lỗi bảo mật (kiểm tra tính hiển thị của bài cha `fetchVisiblePost` trước khi tạo bài và gửi thông báo, giới hạn trả lời sâu 1 cấp `400 VALIDATION_400`, fail-closed với tệp đính kèm `400 VALIDATION_400`, API PATCH/DELETE cho tác giả bài viết). Bản sửa đổi đã được tích hợp hoàn toàn vào baseline `84f23b5`, kiểm chứng qua 5 ca kiểm thử tích hợp chuyên biệt tại `backend/test/integration/community.test.ts` và toàn bộ 281 ca kiểm thử tích hợp backend PostgreSQL 17 đều đạt (0 lỗi).

## Các worker nền khác

```bash
# Worker quản lý tệp media (S3/Lambda/SQS):
npm run media:worker

# Worker xuất bản chương hẹn giờ (quét mỗi giây):
npm run chapters:publication-worker

# Worker giải nén và nhập chương từ ZIP:
npm run chapters:import-worker

# Worker làm mới điểm trung bình công khai (mỗi 30 phút hoặc --once):
npm run library:rating-worker -- --once
```

## Kiểm thử nội bộ

Cấu hình tệp môi trường kiểm thử riêng `.env.uc31-test` trỏ tới cơ sở dữ liệu có đuôi `_test`:

```bash
# Kiểm thử unit và logic độc lập:
npm test

# Kiểm thử hợp đồng API (schema validation):
npm run test:contracts

# Kiểm thử tích hợp với PostgreSQL thật:
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Kiểm tra kiểu TypeScript và build:
npm run typecheck
npm run build
```

*Lưu ý:* Mọi tuyên bố kiểm thử thành công đều phải đi kèm SHA commit, lệnh thực thi chính xác và điều kiện môi trường thực tế. Không giả định pass khi thiếu môi trường cơ sở dữ liệu test hoặc cấu hình AWS.

## AWS cần cho nghiệm thu live

- Áp dụng migration `202611180001_password_credentials` để tạo bảng lưu mật khẩu băm. Nếu tài khoản từng dùng Cognito, chạy worker gửi email reset để người dùng đặt mật khẩu mới.
- Private versioned S3 bucket; `S3_MEDIA_BUCKET`, `MEDIA_VERIFY_QUEUE_URL`, `MEDIA_RESULT_QUEUE_URL`. Verifier Lambda đọc đúng version, ghi verified object, gửi result; backend media worker ghi state/receipt và ACK sau commit.
- CloudFront distribution/OAC + trusted key group cho verified prefix, domain/key pair/private signing key. Template hiện chưa tạo distribution; signer config phải khớp distribution đã chuẩn bị.
- Temporary AWS credentials hoặc IAM role của workload; không đưa khóa AWS vào frontend. Preflight dùng quyền đọc cấu hình bucket/queue để kiểm tra tài nguyên; write/delete/delivery được kiểm tra bằng live suite.
- [infra/uc31-media.yaml](infra/uc31-media.yaml) là template test, **chưa deploy**. Có private/versioning/AES256, hai DLQ/alarm và IAM policies theo prefix. Triển khai production cần biến thể KMS theo kiến trúc, lifecycle/backup/rotation và vận hành được nhóm duyệt.

Build verifier bằng `npm run media:build-verifier`; đóng gói trong Linux x64 tương thích Lambda trước upload artifact. Chạy worker riêng bằng:

```bash
node --env-file=.env --import tsx src/features/media/media-worker.ts
```

Worker đối soát exact S3 versions qua job lease, áp dụng result, và dọn ready/rejected orphan ít nhất 24 giờ tuổi. Pending chưa giải quyết không bị dọn bằng cách đoán latest. Create và GC dùng cùng asset lock; không attach pending_delete. Các source version không được chọn được ghi vào `media_discarded_versions` và dọn đúng key/version sau ít nhất 24 giờ, kể cả asset đã gắn vào work. Result đến lại sau GC sẽ mở lại mục dọn; không xóa cover đang được chọn. Signed media URL tối đa 300 giây/no-store; không hứa thu hồi bytes đã tải ngay lập tức.

## Kiểm thử nội bộ

Dùng riêng `.env.uc31-test`: DATABASE_URL và TEST_DATABASE_URL cùng trỏ tới database có tên kết thúc `_test`, password riêng, JWT key riêng. Không trỏ integration suite vào database development/production. Compose test có volume/project riêng; không có lệnh xóa volume.

```bash
docker compose -p uc31-author-backend-test --env-file .env.uc31-test -f compose.test.yaml up -d postgres-test
node --env-file=.env.uc31-test --import tsx scripts/migrate-test.ts
npm test
npm run test:contracts
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts
npm run typecheck
npm run build
```

Integration suite kiểm tra reserve/provision/login, refresh reuse/rotation, account/author bans, ownership/privacy, race quota/idempotency, image decode, receipts/ACK và GC/attach. Các fake credential/storage chỉ nằm trong test helpers; runtime không tự fallback thành đăng nhập hoặc upload giả.

## Nghiệm thu live tách riêng

Chuẩn bị database `_test`, tài nguyên AWS test và seed nội dung đã duyệt, cấu hình `.env.uc31-live`. Không tái sử dụng imported users. Preflight thiếu điều kiện trả nonzero/BLOCKED; đó không phải pass hoặc skip thành công.

```bash
node --env-file=.env.uc31-live --import tsx scripts/check-uc31-environment.ts
UC31_LIVE=1 node --env-file=.env.uc31-live --import tsx --test test/live/uc31-live.test.ts
```

Live suite không route mock/provider fake. Nó kiểm tra đăng nhập bằng mật khẩu → S3/verifier/worker → Create → owned read → logout/relogin, direct draft privacy, CloudFront delivery và cùng key sau khi bỏ body phản hồi đã commit. Cleanup chỉ chạm identities tiền tố `uc31` và IDs/key versions của fixture; khóa user, xóa test objects, giữ receipt/audit/tombstone theo retention để redelivery không làm sai lịch sử. Lỗi dọn cloud để lại orphan cho retention worker, không xóa dữ liệu người dùng khác.

Browser live xem [frontend README](../frontend/README.md). Lỗi GET list sau 201, refresh phối hợp giữa tab và lỗi mạng UI được kiểm thử ở HTTP-mock suite; không ghi chúng thành bằng chứng AWS.

## Ranh giới hiện tại

Create nhận metadata hoàn chỉnh, tạo Draft/Private version 1, không có chương/năm công bố. Idempotency scope actor + POST /works; payload normalize/hash, receipt 30 ngày, UI chủ động retry tối đa 24 giờ. Không có importer chạy ngầm. Public/reader pages vẫn dùng catalog fixture; API-owned drafts không được trộn vào đó.

Owned view của UC3.1 chỉ đọc. Backend chương, publication và scheduler được triển khai trong phần UC3.4 dưới đây; giao diện editor vẫn chưa nối API. Report/Admin UI và các member mutations nằm ngoài slice này. Author write-ban phải được tái sử dụng cho cả tạo lẫn sửa truyện/chương ở các use case tiếp theo; report tương lai là luồng nhập liệu.

Các thao tác chuẩn bị/import nguồn vẫn là lệnh độc lập: `data:prepare`, `data:check`, `data:import`. Staging `import_sources/catalog_works` được migration giữ nguyên; source frontend không bị xóa.

UC3.1 Story extension: POST /works giữ nguyên endpoint/tên service, nhận medium novel/comic. Novel không cần type (hoặc type=novel); Comic yêu cầu type=manga/manhwa/manhua/comic. Chuẩn hóa bỏ type=novel dư thừa để receipt cũ vẫn replay. Migration 006 kiểm cặp format/type và chặn UPDATE medium sau tạo. type là metadata mô tả; không phải quyền hoặc cách upload chương.

## Backend UC3.4: quản lí chương Novel/Comic

Backend hiện có API tạo/lưu bản nháp, nhập ZIP, đăng ngay, đọc bản đã đăng, hẹn giờ và hủy lịch chương. `POST /api/v1/works/{workId}/chapters` nhận `publication.kind=now|later` hoặc không có `publication` để chỉ Save. Chương đã có dùng `PATCH .../draft`, `POST .../publications`, `POST .../schedule`, `DELETE .../schedule`; đăng/hẹn nhiều chương dùng `POST /api/v1/works/{workId}/chapter-publications`. Các lệnh ghi dùng access token, `Idempotency-Key` UUID và `expectedVersion` hoặc `expectedWorkVersion` phù hợp. Hợp đồng chi tiết nằm ở [OpenAPI](../docs/openapi.yaml).

ZIP cần tiến trình `npm run chapters:import-worker`; lịch đăng cần tiến trình riêng `npm run chapters:publication-worker`. Cả hai phải chạy cùng cấu hình PostgreSQL với API. Ví dụ development sau khi đã thiết lập `.env`:

```bash
node --env-file=.env --import tsx src/features/chapters/imports/import-worker-cli.ts
node --env-file=.env --import tsx src/features/chapters/publication-worker-cli.ts
```

Worker lịch đăng quét database mỗi giây. Khi đến giờ, nó kiểm lại quyền tác giả và trạng thái truyện, rồi đăng revision đã hẹn; việc đóng trình duyệt hoặc hết phiên đăng nhập không hủy lịch. Nếu điều kiện đang bị chặn, worker kiểm tra lại sau 60 giây. Lỗi tạm thời được thử lại theo nhịp 1/5/15/30/60 giây. Hủy lịch trước lúc giao dịch đăng hoàn tất sẽ giữ nguyên bản độc giả đang đọc. Muốn kiểm thử tích hợp bằng PostgreSQL test, chạy lệnh `node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts`; các kiểm thử UC3.4 nằm trong `test/chapters/`.

Giao diện editor Novel/Comic hiện chưa nối các API này, và worker chưa được triển khai trên AWS. Vì vậy kiểm thử thủ công trên website hiện tại chưa phải bằng chứng cho backend UC3.4; có thể kiểm thử các API bằng môi trường backend đã cấu hình hoặc chạy bộ tích hợp local.


## Backend UC3.2 / UC3.3 / UC3.5

Cả Novel và Comic dùng chung các API dưới prefix `/api/v1`:

| Thao tác | API | Payload chính |
| --- | --- | --- |
| Đổi tiến độ | `PATCH /works/{id}/publication-status` | `status: releasing/hiatus/completed`, `expectedVersion` |
| Cảnh báo theo tài khoản | `GET /me/preferences/publication-status-warnings`, `PUT /me/preferences/publication-status-warnings/{status}` | PUT nhận `dismissed: boolean`; status=completed/hiatus |
| Ẩn/hiện | `PATCH /works/{id}/visibility` | `visibility: public/hidden`, `expectedVersion` |
| Xóa một | `DELETE /works/{id}` | `confirmationTitle`, `expectedVersion`; header `Idempotency-Key` UUID |
| Xóa nhiều nguyên tử | `POST /works/deletions` | `items` gồm 1–100 `{workId,confirmationTitle,expectedVersion}`; header `Idempotency-Key` UUID |
| Lưu chi tiết | `PATCH /works/{id}` | `expectedVersion` và ít nhất một trong title/synopsis/coverId/genreIds/warningIds/declaredContentRating |
| Chương đã đăng cho preview | `GET /me/works/{id}/published-chapters?page=1&limit=50` | Chỉ summary id/number/title/publishedAt, không draft body/assets |
| Admin ẩn/xóa | `PATCH /admin/works/{id}/visibility`, `DELETE /admin/works/{id}` | reason bắt buộc; Hide chỉ nhận hidden; Delete thêm confirmationTitle và Idempotency-Key |

Các API này yêu cầu phiên thật và kiểm tra lại quyền hiện hành. Mutation khóa user/work, kiểm tra expectedVersion; stale trả409 thay vì ghi đè. Admin role được đọc từ database, không lấy quyền do client gửi. Admin có thể Hide/Delete truyện người khác, kể cả locked; không có cross-owner Show. Draft không thể Show hay đổi tiến độ; lần publish đầu mới làm truyện Public. Completed chặn chương chưa từng đăng đang scheduled, áp dụng như nhau cho Novel/Comic; lịch bản sửa chương đã đăng không chặn. Cập nhật cùng giá trị không tăng version/Updated.

Warning preferences tách khỏi đổi trạng thái: giao diện lưu preference lỗi không được hoàn tác trạng thái đã commit. Chúng được lưu theo tài khoản và riêng từng đích Completed/Hiatus. Metadata Save là một transaction, gồm taxonomy và tham chiếu bìa; lỗi ghi giữ nguyên bìa/metadata cũ. medium/type/slug/status/visibility không thuộc Save metadata. Public GET mới dùng no-store và nhìn thấy metadata đã commit; signed URL đã cấp và bytes đã tải vẫn có giới hạn thu hồi như phần Media.

Xóa thành công nghĩa là dữ liệu truyện/chương/import/tham chiếu trong PostgreSQL đã bị xóa nguyên tử; lỗi object storage không phục hồi truyện. Receipt xóa và tombstone Create chỉ giữ dữ liệu vận hành tối thiểu, không giữ nội dung phục hồi. Cleanup chạy trong `npm run media:worker`, dùng exact key/version, retry có lease/fence. Source-key scans bắt đầu sau300 giây rồi lặp mỗi giờ **không tự hết hạn**, vì upload được chấp nhận trước lúc grant hết hạn có thể hoàn tất muộn. Khi triển khai AWS phải chạy worker thường trực; còn chi phí quét và chính sách kết thúc tombstone cần được cân nhắc nếu có sự kiện storage/lifecycle bảo đảm tương đương.

Preview metadata chưa Save vẫn là snapshot phía frontend, không thêm API Save tạm. Lúc nối UI cần ràng snapshot với token/user/session family, TTL30 phút và giữ local cover; chặn history/bookmark/reader mutations trong preview. Response status/visibility chỉ cập nhật base version nếu metadata nền vẫn khớp; nếu có thay đổi ở phiên khác thì giữ form và báo conflict. Các hướng dẫn này chưa kết nối UI hiện tại. Giao diện Author còn dùng luồng local; AWS chưa được nghiệm thu.

## Reader Library và điểm công khai

Reader API có GET `/api/v1/me/work-interactions/{workId}`, PUT/DELETE `/me/bookmarks/{workId}` và PUT `/me/ratings/{workId}`. Mutations gửi expectedVersion; rating1–10 bước0.1 hoặc null. Bỏ bookmark bỏ cả điểm, Rate lần đầu tạo Planning. No-op giữ version, conflict409 giữ dữ liệu. Guest không lưu Library.

Chạy `node --env-file=.env --import tsx src/features/library/rating-refresh-cli.ts --once` để chạy một chu kỳ refresh dirty ratings qua các batch100 theo work ID; mỗi ID được thử một lần trong chu kỳ, lỗi vẫn để dirty cho chu kỳ sau. `--once` kết thúc sau lượt duyệt này, không dừng ở batch đầu. Bỏ `--once` để chạy mỗi30 phút. Worker dừng thì public rating có thể cũ; private rating vẫn lưu ngay. Không cần AWS để tính rating trên database đã có.

### UC6.2 — reading activity maintenance

Public chapter GET does not count views. A client that displays a chapter requests a ticket, waits `minimumViewAgeMs`, then submits `/reading/events` with a stable UUID `eventId`. Members may separately save `/me/history/:workId`; percent 100 does not credit completion. Guest cookie identity is not merged into login. Keep activity cookies and bearer tokens out of logs.

Reading quotas are configured by `ACTIVITY_*` in `.env.example`. Trust forwarded addresses only through explicit `READING_TRUSTED_PROXIES` IPs. HTTP 429 carries Retry-After and does not block chapter GET. Quarantined activity contributes no metrics until an authenticated Admin accepts it using `/admin/reading-events/:eventId/decision` with reason and expectedVersion. Accept its associated view before a completion.

Run `npm run reading:maintenance -- --once` with the normal backend environment for one bounded cleanup batch, or omit `--once` for the hourly loop. Each table removes at most 100 rows per pass (maximum configurable per invocation:1000). Details/receipts expire after35 days, minute buckets after8 days, expired tickets after24 hours, rate/distinct data after48 hours. Maintenance takes compatible user locks before work locks to follow Author/Admin ordering, then removes ticket/event dependencies. A base view is retained while a completion still refers to it. Totals and daily achievements survive cleanup and story deletion. Large backlogs need repeated passes. No AWS deployment is required for this worker; media access still uses the configured existing adapter.

### UC6.1 — public discovery

`GET /api/v1/works?q=lantern&medium=novel&sort=trending&contentMode=safe&page=1&limit=36` searches real public works. Genre/tag IDs repeat as query keys and all must match; type/status groups match any value. `year` means first publication year, `minChapters` counts published chapters. Unknown filters are rejected. Suggestions (`/works/suggestions?q=...`) cap at8. UUID detail and `/catalog/works/:medium/:slug` share the same eligibility/serializer.

`GET /api/v1/home` defaults to comic/safe and returns five shelves capped at12. No demo JSON fallback. Novel/comic are both supported; mature content requires explicit contentMode=all. Draft/hidden/private/locked/deleted works and works without an actual published chapter are excluded, even for owners on public routes. No credentials are required for public GET.

Popularity uses accepted all-time views; Trending uses minute buckets in [floorUTCMinute(now)-7days, floorUTCMinute(now)), up to one minute behind. Rating reads the last successful rating worker snapshot. Recently updated uses latest chapter publication, not private editor Save. Random returns a seed in response meta: reuse it with later pages. Live changes can still shift page boundaries; deduplicate IDs in the future UI adapter. Frontend URLs such as `min_chapters`, `genre`, `tag` need translation to API camelCase/UUID fields when integration is implemented.

Reader account FK cascades retire bookmark counts and dirty rating generations atomically through migration `202611130017_reader_retirement_integrity`; no account-deletion HTTP endpoint is added. Discovery rechecks totals and public author statistics after cover preparation. The IP gateway counts unsuccessful Reading requests and retries; successful receipt replay remains exempt from the actor event quota.

### UC6.7 daily-view migration

Stop/drain activity writers, admin review and reading maintenance before migration/backfill. Deploy the daily-aware writer before resuming; never resume an old writer that omits daily buckets. Backfill uses only eligible view events still present, not lifetime/source counters. Coverage is conservative if retention removed history. No live environment is migrated automatically. Reading maintenance removes buckets older than100 UTC days under the existing user→work lock order.

### UC6.7 snapshot maintenance

Configure independent server-only `RANKINGS_CURSOR_SECRET` with at least32 UTF-8 bytes. Missing key disables rankings with503 but does not disable existing auth/reading; never reuse JWT/IP secrets or commit the key. Rotation invalidates cursors (400); open the same unexpired snapshot without cursor to restart pagination while retaining rank/score. Snapshot tokens are not authentication and must not be logged.

`npm run rankings:maintenance -- --once` processes one batch (up to500 expired snapshots plus500 old quota buckets); omit --once for hourly runs. A snapshot expires24h after creation; cleanup removes it only after another24h. Until removal GET returns410, afterward404. Multi-process workers share a PostgreSQL lease/SKIP LOCKED; SIGINT/SIGTERM stops the loop and closes resources. The worker never listens on HTTP or needs AWS. Daily-view retention remains in reading:maintenance. Run both maintenance processes separately from API replicas. For test-only CLI use Node22 with --env-file=.env.uc31-test after verifying both DB URLs end in _test; do not copy test config into application deployments.

## UC13.3: Rules/Privacy từ database

Node22, sau khi cấu hình DATABASE_URL cho môi trường muốn dùng, chạy lệnh riêng:

```sh
node --env-file=.env --import tsx scripts/seed-public-policies.ts
```

Lệnh tương đương khi env đã được nạp: `npm run db:seed:policies`. Nội dung ban đầu nằm ở `content/public-policies.json`; lệnh tạo hai policy và revision1 khi chưa có, không ghi đè bản hiện hành khi chạy lại. Nếu current revision thiếu/không khớp, toàn lần seed rollback. Không cần author terms đã approved; không thay author acceptance. GET không tự seed. Chưa nạp hoặc dữ liệu hỏng: API trả503/POLICY_503. Không tự chạy seed trên database ứng dụng trong kiểm thử.

`GET /api/v1/policies/rules` và `/privacy` công khai, Cache-Control no-store, không cần AWS/đăng nhập. Mở lại/reload lấy phiên bản mới; trang đang mở không tự thay nội dung.

### Kiểm thử và khôi phục fixture UC13.3

Từ frontend, với PostgreSQL test đã chạy:

```sh
node --env-file=../backend/.env.uc31-test node_modules/@playwright/test/cli.js test --config=playwright.uc133-ui.config.ts
node --env-file=../backend/.env.uc31-test node_modules/@playwright/test/cli.js test --config=playwright.uc133.config.ts
```

Chạy hai lệnh tuần tự; DB browser suite không chạy cùng backend integration vì cùng sửa rules/privacy trong database test. Suite DB dùng API thật trên cổng ngẫu nhiên và Next production3113, không intercept policy. Runner build với proxy tới đúng test API rồi start; không dùng HMR để kiểm BFCache thật. Các case Back/Forward bắt buộc xác nhận pageshow.persisted=true, không coi reload thông thường là cache restoration. Fixture chỉ dùng *_test, backup hai slug/revisions trong `frontend/test-results/uc133-backup-<runId>.json`, không chứa thông tin đăng nhập; globalTeardown khôi phục và đối chiếu backup, kèm SIGTERM fallback. Nếu tiến trình bị kill cưỡng bức, chạy từ backend trước lần test tiếp theo:

```sh
node --env-file=.env.uc31-test --import tsx test/policies/browser-fixture-cli.ts restore /duong/dan/tuyet/doi/uc133-backup-RUNID.json
```

Chọn backup của chính lượt bị gián đoạn, không khôi phục backup cũ lên một lượt đang chạy. CLI inspect/update-sentinel/restore chỉ là công cụ test, không phải endpoint admin/production. Backend auth trong fixture dùng provider giả; không chứng nhận AWS thật. Admin policy UI hiện là demo local; Save không sửa database hoặc nội dung hai trang công khai.
