# Database Design — AWS OLTP và bản chiếu

## 1. Overview and notation

- **Status:** Relational schema PostgreSQL 17 hoàn chỉnh, quản lý bởi Prisma ORM/CLI 7.10.1 (`@prisma/adapter-pg`). Toàn bộ 24 migration đã được triển khai trong [`backend/prisma/migrations/`](../backend/prisma/migrations/) (`202611110000_import_staging` đến `202611160002_auth_social_authors`) và được áp dụng qua script an toàn [`backend/scripts/migrate.ts`](../backend/scripts/migrate.ts).
- Target: Một cơ sở dữ liệu RDS PostgreSQL duy nhất quản lý toàn bộ dữ liệu nghiệp vụ giao dịch; Cognito quản lý credential danh tính. DynamoDB/Redshift là các bản chiếu phân tích tái tạo được, ElastiCache chỉ lưu tạm taxonomy công khai. Xem [kiến trúc AWS](ARCHITECTURE.md) và [triển khai](DEPLOYMENT.md).
- UTF-8, UTC `timestamptz`; images in private versioned S3, not database blobs/base64. EBS/EFS are not manuscript sources of truth. All stores below are designs, not provisioned resources.
- SQL uses plural `snake_case`; Prisma uses singular `PascalCase` models and `camelCase` fields via `@@map` / `@map` ([mapping reference](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/database-mapping)).
- Names: `pk_<table>`, `fk_<table>_<column>`, `uq_<table>_<columns>`, `idx_<table>_<columns>`; keep within PostgreSQL identifier limits.
- Legend: `?` nullable; `U(...)` unique; `I(...)` nonunique B-tree; `FK` foreign key; `vN` = `varchar(N)`; `ts` = `timestamptz`; `j` = validated `jsonb`.
- Every table has `created_at ts NOT NULL DEFAULT now()`. Unless a row declares another PK, add `id uuid PK DEFAULT gen_random_uuid()`.
- Mutable tables add `updated_at ts NOT NULL`; immutable revisions/audit entries do not. Join-table composite PKs replace `id`.
- All listed fields are NOT NULL unless marked `?`; FK indexes below include supporting unique/PK indexes.

## 2. Entities by feature

### Auth

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `refresh_sessions` | `user_id uuid FK users`, `family_id uuid`, `credential_generation int`, `token_hash v128`, `expires_at ts`, `consumed_at ts?`, `revoked_at ts?` | U(token_hash); I(user_id); I(family_id); I(expires_at); retain consumed hashes until family expiry for reuse detection |
| `password_reset_tokens` | `user_id uuid FK users`, `token_hash v128`, `expires_at ts`, `claimed_at ts?`, `used_at ts?`, `operation_id uuid?` | U(token_hash); U(operation_id); I(user_id); I(expires_at); claim once before provider write; ambiguous operation requires reconciliation, never concurrent replay |

### Users and social relationships

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `users` | `username v22`, `username_key v22`, `email v254`, `cognito_sub v128?`, `identity_state v20 DEFAULT 'provisioning'`, `credential_state v20 DEFAULT 'ready'`, `credential_generation int DEFAULT 1`, `credential_operation_id uuid?`, `display_name v100`, `pen_name v100?`, `bio v2500`, `role v10 DEFAULT 'reader'`, `status v10 DEFAULT 'active'`, `version int DEFAULT 1`, `username_changed_at ts?`, `avatar_id uuid? FK media_assets`, `banner_id uuid? FK media_assets` | U(username_key); U(email); U(cognito_sub); I(status,created_at,id); I(avatar_id); I(banner_id); identity_state provisioning/ready/reconcile; credential_state ready/changing/reconcile; ready identity requires nonnull cognito_sub; no password_hash; roles reader/author/admin; status active/locked |
| `user_settings` (dự kiến, chưa triển khai) | `user_id uuid PK FK users`, `appearance j`, `privacy j`, `notifications j`, `discovery j`, `version int DEFAULT 1` | PK(user_id); JSON schemas validated and bounded; version > 0 |
| `user_follows` | `follower_id uuid FK users`, `followed_id uuid FK users` | PK(follower_id,followed_id); I(followed_id,created_at); CHECK follower_id <> followed_id |
| `user_blocks` | `blocker_id uuid FK users`, `blocked_id uuid FK users` | PK(blocker_id,blocked_id); I(blocked_id); CHECK blocker_id <> blocked_id |

### Catalog and authoring (one backend feature)

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `works` | `owner_id uuid? FK users`, `slug v160`, `title v100`, `synopsis v500`, `author_name v100?`, `medium v10`, `work_type v30`, `content_rating v12 DEFAULT 'safe'`, `language v35?`, `release_year int?`, `first_published_at ts?`, `planned_chapters int?`, `cover_id uuid? FK media_assets`, `status v12 DEFAULT 'draft'`, `visibility v10 DEFAULT 'private'`, `creation_complete boolean DEFAULT false`, `locked boolean DEFAULT false`, `version int DEFAULT 1`, `deleted_at ts?` | U(medium,slug); I(owner_id,updated_at,id); I(owner_id,status); I(cover_id); I(visibility,status,created_at,id); medium novel/comic; content_rating safe/suggestive/erotica/pornographic; planned_chapters 1–200 if supplied; release_year 1–9999 |
| `authors` | `slug v160`, `name v100`, `bio v2500?`, `user_id uuid? FK users` | U(slug); U(user_id); imported authors are not login accounts |
| `work_authors` | `work_id uuid FK works`, `author_id uuid FK authors`, `role v20` | PK(work_id,author_id,role); I(author_id,work_id); role author/artist/translator |
| `taxonomies` | `kind v10`, `slug v80`, `name v100` | U(kind,slug); kind genre/tag/warning |
| `work_taxonomies` | `work_id uuid FK works`, `taxonomy_id uuid FK taxonomies` | PK(work_id,taxonomy_id); I(taxonomy_id,work_id) |
| `chapters` | `work_id uuid FK works`, `number numeric(8,3)`, `title v100`, `body text`, `state v10 DEFAULT 'draft'`, `published_revision_id uuid?`, `scheduled_revision_id uuid?`, `pending_revision_id uuid?`, `published_at ts?`, `first_published_at ts?`, `scheduled_at ts?`, `notify_followers boolean DEFAULT true`, `version int DEFAULT 1`, `deleted_at ts?` | U(work_id,number); I(work_id,state); I(scheduled_at) WHERE scheduled_revision_id IS NOT NULL; I(each revision pointer); number > 0; authored novel numbers are integers 1–200; body <= 50,000 characters |
| `chapter_revisions` | `chapter_id uuid FK chapters`, `revision int`, `number numeric(8,3)`, `title v100`, `body text`, `created_by uuid FK users` | U(chapter_id,revision); U(chapter_id,id); I(created_by); revision > 0; body <= 50,000; immutable snapshot |
| `chapter_title_reservations` | `work_id uuid FK works`, `normalized_title v100`, `chapter_id uuid FK chapters` | PK(work_id,normalized_title); I(chapter_id); prevents duplicate titles across another chapter's working/published/scheduled/pending snapshots |
| `chapter_pages` | `revision_id uuid FK chapter_revisions`, `position int`, `asset_id uuid FK media_assets` | PK(revision_id,position); I(asset_id); position > 0; ordered comic pages, not author novel uploads |

- Every revision pointer uses a composite FK `(chapters.id, pointer)` -> `chapter_revisions(chapter_id,id)`; NULL means no such version. Add pointer constraints after both tables exist.
- `body` and `title` are working-copy fields. Public reads use only `published_revision_id`; editing/scheduling/pending review must preserve that pointer.
- Draft metadata may be incomplete; creating a ready novel validates title 3–100, synopsis 30–500, cover and language. Publication validates chapter title 3–100, body 300–50,000 and accepted guidelines.
- At least one known genre is required when completing creation or saving genres; do not impose the obsolete three-genre cap. Duplicate work titles are warnings, not globally unique.
- Chapter titles are trimmed/lowercased for reservation; empty incomplete draft titles reserve nothing. Save/publish replaces this chapter's reservation set atomically; a title used by the same chapter is allowed.
- Renumbering after first publication is an unresolved policy: the UC does not impose immutability. Before implementing it, define old URLs/history, published number uniqueness and title/number reservations. Do not silently enforce the previous proposed immutability as a settled rule.
- `owner_id IS NULL` is reserved for imported catalog entries with provenance; authenticated authors always own their works by stable user UUID.

### Library and reading

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `bookmarks` | `user_id uuid FK users`, `work_id uuid FK works`, `status v12`, `rating numeric?` | PK(user_id,work_id); I(work_id); I(user_id,updated_at,work_id); CHECK rating BETWEEN 1 AND 10; decimals such as 7.5 allowed; personal rating is not a public review |
| `reading_history` | `user_id uuid FK users`, `work_id uuid FK works`, `chapter_id uuid FK chapters`, `percent numeric(5,2)`, `deleted_at ts?` | PK(user_id,chapter_id); I(work_id); I(user_id,updated_at,chapter_id); percent 0–100; one entry per chapter; chapter must belong to work |
| `read_marks` | `user_id uuid FK users`, `chapter_id uuid FK chapters` | PK(user_id,chapter_id); I(chapter_id) |
| `reading_activity` | `user_id uuid FK users`, `day date`, `seconds int`, `version int DEFAULT 1` | PK(user_id,day); CHECK seconds BETWEEN 0 AND 86400; version > 0; monotonic seconds + version update + outbox in one transaction; client-reported, not trusted proof of reading |

### Lists

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `reading_lists` | `owner_id uuid FK users`, `slug v160`, `title v150`, `description v2500`, `is_public boolean DEFAULT false`, `version int DEFAULT 1`, `deleted_at ts?` | U(slug); I(owner_id,updated_at,id); I(is_public,created_at,id) |
| `list_items` | `list_id uuid FK reading_lists`, `work_id uuid FK works`, `position int` | PK(list_id,work_id); U(list_id,position); I(work_id); position >= 0; transactional reorder |
| `list_saves` | `user_id uuid FK users`, `list_id uuid FK reading_lists` | PK(user_id,list_id); I(list_id) |

### Community & Discussion (Phạm vi giới hạn cấp Truyện / Chương)

> **Phạm vi tính năng cuối cùng:** Toàn bộ bảng diễn đàn độc lập (`boards`), đăng ký bảng tin (`board_subscriptions`), bảng tin chung (`CommunityFeed`), bài đăng tường cá nhân (`profile_user_id`), và tin nhắn trực tiếp giữa người dùng (`/messages`, `/chat`) đã bị **loại bỏ hoàn toàn** khỏi lược đồ cơ sở dữ liệu và phạm vi nghiệp vụ. Thảo luận chỉ tập trung vào bình luận, trả lời và đánh giá cho tác phẩm và chương.

| Table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| `posts` | `author_id uuid FK users`, `kind v16 DEFAULT 'post'`, `target_type v16`, `target_id v160`, `scope v200`, `title v200`, `body v10000`, `rating int?`, `parent_id uuid? FK posts`, `attachment_id uuid? FK media_assets`, `score int DEFAULT 0`, `upvotes_count int DEFAULT 0`, `downvotes_count int DEFAULT 0`, `status v16 DEFAULT 'active'`, `deleted_at ts?` | I(target_type,target_id,deleted_at,created_at); I(scope,deleted_at,created_at); I(author_id,deleted_at); I(parent_id); target_type giới hạn ở `work`, `chapter` (và danh sách đọc); rating 1–10 cho review |
| `post_votes` | `user_id uuid FK users`, `post_id uuid FK posts`, `value int` | PK(user_id,post_id); value IN (-1,1) |
| `saved_posts` | `user_id uuid FK users`, `post_id uuid FK posts` | PK(user_id,post_id); I(post_id) |
| `feedback_reviews` | `post_id uuid PK FK posts`, `status v20 DEFAULT 'new'`, `note v4000`, `version int DEFAULT 1`, `updated_by uuid?` | PK(post_id); I(status,updated_at) |
| `content_reports` | `reporter_id uuid FK users`, `target_type v16`, `target_id uuid`, `reason v1000`, `status v20 DEFAULT 'new'`, `admin_notes v4000?` | I(reporter_id,target_type,target_id); I(status,created_at) |

- Post kinds: `comment`, `review`. Review chỉ dành cho tác phẩm (`work`), có rating 1–10; `comment` có rating là NULL.
- Bài trả lời (`parent_id`) bắt buộc phải có bài cha ở cấp gốc (`parent.parent_id === NULL`, giới hạn 1 cấp trả lời), cùng đối tượng mục tiêu (`target_type`, `target_id`) với bài cha và tuân thủ thứ bậc kiểm tra quyền công khai (`post-visibility.ts`).
- Trạng thái tích hợp nhánh W3 (commit `221091e` / baseline `84f23b5`): Đã thu hẹp thảo luận vào `work`/`chapter`, thực thi chặn hai chiều và tính hiển thị bài cha trước khi gửi thông báo, không hỗ trợ tệp đính kèm (`fail-closed`), hỗ trợ PATCH/DELETE bởi tác giả, và đã được tích hợp hoàn toàn vào baseline `84f23b5` (vượt qua 281 ca kiểm thử tích hợp backend).

### Notifications, support and policies

| Feature / table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| Notifications / `notifications` | `user_id uuid FK users`, `event_id uuid`, `type v50`, `text v500`, `href v500`, `read_at ts?` | U(user_id,event_id); I(user_id,created_at,id); internal relative href only |
| Support / `contact_messages` | `sender_id uuid? FK users`, `name v100?`, `email v254?`, `subject v200?`, `message v5000`, `status v12 DEFAULT 'new'`, `internal_note v4000`, `version int DEFAULT 1`, `notified_at ts?` | I(sender_id); I(status,created_at,id); message nonempty |
| Support / `story_requests` | `requester_id uuid? FK users`, `title v200`, `source_url v2048?`, `message v2500?`, `status v12 DEFAULT 'new'` | I(requester_id); I(status,created_at,id); source_url HTTP(S) text only, never fetch automatically |
| Support / `reports` | `reporter_id uuid FK users`, `post_id uuid? FK posts`, `list_id uuid? FK reading_lists`, `target_user_id uuid? FK users`, `work_id uuid? FK works`, `reason v1000`, `status v12 DEFAULT 'new'` | I(reporter_id); I(each target); I(status,created_at,id); exactly one target FK |
| Support / `feedback_reviews` | `post_id uuid PK FK posts`, `status v12 DEFAULT 'new'`, `internal_note v4000`, `version int DEFAULT 1` | PK(post_id); I(status,updated_at); feedback comes from the feedback board, not a duplicate message table |
| Policies / `policy_documents` | `slug v10 PK`, `blocks j`, `version int DEFAULT 1`, `updated_by uuid FK users` | slug IN ('rules','privacy'); I(updated_by) |
| Policies / `policy_revisions` | `slug v10 FK policy_documents`, `version int`, `blocks j`, `editor_id uuid FK users` | U(slug,version); I(editor_id); immutable; restoring baseline creates a new revision |

- Policy blocks use the current tag/text structure (h1/h2/h3/p/li), 1–200 blocks, first tag h1, <=10,000 characters/block and <=100,000 characters total. Wire field note maps to internal_note.

### Media, core infrastructure and rankings

| Owner / table | Fields beyond common columns | Indexes / constraints |
| --- | --- | --- |
| Media / `media_assets` | `owner_id uuid? FK users`, `object_key v500`, `source_version_id v1024?`, `verified_object_key v1024?`, `checksum v128?`, `purpose v20`, `mime_type v100`, `size_bytes bigint`, `width int?`, `height int?`, `state v10 DEFAULT 'pending'`, `expires_at ts?`, `version int DEFAULT 1` | U(object_key); U(verified_object_key); I(owner_id); I(state,expires_at); pending/ready/rejected; ready requires verified key/checksum/dimensions; source version is fixed by first valid processing claim, later source versions cannot replace it; size_bytes > 0; owner NULL only controlled imports |
| Core / `outbox_events` | `type v100`, `aggregate_id uuid`, `aggregate_version int`, `payload j`, `attempts int DEFAULT 0`, `available_at ts`, `lease_until ts?`, `locked_by v100?`, `dispatched_at ts?`, `last_error v1000?` | I(available_at,id) WHERE dispatched_at IS NULL; id is eventId; mark only after SNS accepted; aggregate_id references event subject, not polymorphic FK; aggregate_version > 0; redact last_error |
| Core / `audit_logs` | `actor_id uuid? FK users`, `action v100`, `resource_type v50`, `resource_id v160`, `request_id v100`, `metadata j` | I(actor_id,created_at); I(resource_type,resource_id,created_at); append-only, redact credentials/content; separate from CloudTrail AWS control-plane audit |
| Core / `consumer_receipts` | `consumer v80`, `event_id uuid`, `completed_at ts` | PK(consumer,event_id); record in same transaction as local side effect; no event FK required after archive |
| Core / `worker_jobs` | `kind v80`, `dedup_key v200`, `payload j`, `state v12`, `cursor j?`, `lease_until ts?`, `locked_by v100?`, `attempts int DEFAULT 0`, `last_error v1000?` | U(kind,dedup_key); I(state,lease_until); pending/running/completed/failed; bounded payload; cursor/checkpoint for fan-out/export/import; no passwords/tokens |
| Analytics / `export_runs` | `day date`, `revision int`, `state v12`, `source_watermark ts`, `manifest_key v1024?`, `row_count bigint?`, `completed_at ts?` | U(day,revision); I(state,created_at); pending/incomplete/completed/failed; source snapshot and run ID preserved for replay |

- UC6.7 uses accepted UC6.2 view/completion activity, actor daily achievements and daily work view buckets. Owner-bound snapshots freeze ranks/scores and always recheck current access; see section10.2 and UC6.7 tables below.
- Shared references are `users`, `works`, `chapters`, `media_assets`; their owning features remain authoritative. No generic shared repository.

## 3. Relationships

```mermaid
erDiagram
  users ||--o{ refresh_sessions : authenticates
  users o|--o{ works : owns
  works ||--o{ chapters : contains
  users o|--o| authors : links
  authors ||--o{ work_authors : credited
  works ||--o{ work_authors : credits
  chapters ||--o{ reading_history : records
  chapters ||--o{ chapter_revisions : snapshots
  works ||--o{ work_taxonomies : classifies
  taxonomies ||--o{ work_taxonomies : labels
  users ||--o{ bookmarks : saves
  works ||--o{ bookmarks : collected
  users ||--o{ reading_lists : curates
  reading_lists ||--o{ list_items : orders
  works ||--o{ list_items : included
  users ||--o{ posts : writes
  posts o|--o{ posts : replies
  posts ||--o{ post_votes : receives
  users ||--o{ notifications : receives
  policy_documents ||--o{ policy_revisions : versions
```

- Cross-feature FKs protect integrity; synchronous validation uses public ports. A notification/outbox reference is validated at consumption, not by a domain-spanning FK.
- Default FK deletion: RESTRICT. User accounts are locked, not deleted; published content is soft deleted. Leaf joins may CASCADE only during an explicit, audited purge.
- Add composite FK `(chapter_id,work_id)` in history to `chapters(id,work_id)` with supporting U(id,work_id). Avoid dangling references during imports.

## 4. Conventions and lifecycle

- [openapi.yaml](openapi.yaml) owns wire schemas; this document owns persistence. Map snake_case to camelCase explicitly; never expose Prisma records as DTOs.
- Reading history preserves chapter-level entries like the current frontend; Continue Reading is a latest-entry-per-work projection, not a destructive overwrite. Upserts keep the maximum percent for that chapter; soft-delete/restore can target a chapter or all entries in a work.
- Reader percent is 0–100 end to end; rating is nullable 1–10. Published chapter decimals support imported comics; novel author input remains integer 1–200.
- Username: 3–22 ASCII letters/digits with at most one underscore; preserve case, index username_key, lowercase email. Cognito username is the immutable users.id, never the editable username/email. Password input in AWS target is 8–128 printable ASCII without whitespace, with a letter and digit; Cognito stores it. This narrows the old printable-ASCII contract: [compatibility decisions](API_SPEC.md#4-giới-hạn-tương-thích-phải-nhìn-thấy).
- Auth user role is reader/author/admin; author enablement promotes reader to author. Imported author profiles have no authentication privilege. Use work IDs for writes and medium+slug only for public URL resolution.

- Soft deletion: `works`, `chapters`, `posts`, `reading_lists`, `reading_history` use `deleted_at`; repositories exclude deleted rows unless explicitly restoring/auditing.
- Work deletion is immediately invisible across catalog, library, list and community reads; durable cleanup follows an outbox event. Retain title/number uniqueness until purge.
- `created_at` is immutable; application writes `updated_at` / Prisma `@updatedAt`; reviewed raw SQL updates it explicitly. All timestamps serialize as ISO-8601 UTC.
- Store checked strings for evolving statuses, mirrored by TypeScript unions/Prisma enums only if intentionally mapped; never persist UI labels as enum values.
- Work status: draft/releasing/hiatus/completed; visibility: private/public/hidden; chapter working state: draft/published/scheduled/pending.
- Bookmark status: planning/reading/rereading/paused/completed/dropped; support status: new/in_progress/dismissed/resolved.
- Use optimistic `version` checks on drafts, list edits, settings and admin review/policy writes; stale writes return HTTP 409. Use transactions for state transitions and outbox insertion.
- Secrets: no production password column; Cognito is credential authority. App refresh/reset tokens store hashes only. JWT keys and provider configuration are in Secrets Manager/KMS. Never import browser credential digests or demo administrator credentials.

## 5. Migration rules (Prisma 7 baseline)

- Proposed layout: `backend/prisma/schema.prisma`, `backend/prisma/migrations/<YYYYMMDDHHmmss>_<action>_<entity>/migration.sql`.
- Example: `20261101090000_create_catalog/migration.sql`; commit schema, reviewed SQL and lockfile together; applied migrations are immutable.
- Local: `npx prisma migrate dev --name create_catalog`; staging/production: `npx prisma migrate deploy` once in a release task, not per API replica ([CLI v7](https://www.prisma.io/docs/cli/v7/migrate)).
- Custom SQL handles CHECKs, partial indexes and composite constraints; generated SQL must be reviewed. Prisma CLI/client share an exact version; re-document commands before upgrading majors.
- Expand -> deploy compatible readers/writers -> bounded backfill -> verify -> contract in a later release. Never run `db push`, `migrate reset` or `migrate dev` against production.
- Rollback: Prisma does not generate automatic down migrations. Revert compatible application code or apply a reviewed forward repair; destructive changes require backup/PITR and a tested restore plan.
- Verify from an empty PostgreSQL database and a representative previous schema in staging; test publication rollback, FK violations, uniqueness, soft-delete filters and restore procedures.
- Import snapshots/manuscripts only through validated, idempotent mapping to UUIDs; preserve source provenance separately, exclude unlicensed content and keep browser backups until reconciliation succeeds.

## 6. Cognito, sessions và khôi phục

- Reserve user row trước khi provision; UUID là Cognito username. Chỉ trả AuthUser thành công sau identity ready + cognito_sub mapping. NULL subject chỉ hợp lệ trong provisioning/reconcile; unique username/email ngăn đăng ký song song.
- Login chỉ cấp app session khi identity/credential ready, account active. Password-changing operation và reset-token claim/revoke sessions cùng transaction; provider write nằm ngoài transaction và cần operation ID/reconcile. Không giữ transaction DB mở khi chờ mạng AWS.
- Timeout provider không được xem như thất bại chắc chắn. State reconcile chặn login/refresh; user phải xác thực/reset lại khi cần hoàn tất. Không ghi plaintext password trong worker_jobs/outbox hoặc yêu cầu worker retry nó.
- Sau RDS restore: invalidate refresh families/reset tokens, reconcile subject/status với Cognito trước mở traffic. Database snapshot không rollback password Cognito. Giữ UUID mapping; không tạo subject mới tùy tiện.
- No migrated password_hash: nếu một triển khai cũ có password hash riêng thì cần migration identity được duyệt riêng; kho mã hiện tại chưa có backend account database để chuyển.
- `users.credential_generation int NOT NULL DEFAULT 1 CHECK > 0` và `refresh_sessions.credential_generation int NOT NULL`: login chụp generation trước xác thực Cognito, sau đó khóa user row, recheck generation/state/status và tạo session trong cùng transaction. Change/reset tăng generation trước provider write và revoke sessions; guards/refresh từ chối session có generation cũ. Current-password-authorized profile updates dùng cùng precheck/recheck generation.
- Mỗi user chỉ có một credential operation đang chạy. operation_id là ownership/lease logic ở RDS, không là fencing token Cognito hỗ trợ: không cho operation mới khi provider write cũ còn mơ hồ. Recovery signup không được overwrite credential chỉ bằng username/email; cần xác thực Cognito bằng password đã đặt hoặc one-time email token tới email reserve, rồi finalize/reset theo flow có serialize. Không lưu plaintext để nối tiếp job.

## 7. DynamoDB activity projection

RDS reading_activity là nguồn thật. Bảng DynamoDB dự kiến `novelverse-{env}-activity`, khóa `pk=USER#{userId}`, `sk=DAY#{YYYY-MM-DD}`. Thuộc tính: `seconds`, `sourceVersion`, `sourceUpdatedAt`, `projectedAt`, `expiresAt` epoch seconds. Không lưu email, token hoặc nội dung chương.

| Access pattern | Cách truy cập | Consistency |
| --- | --- | --- |
| Projection một user/day | Conditional PutItem: attribute_not_exists(sourceVersion) OR sourceVersion < incomingVersion | Equal/stale version được ack, không overwrite |
| Activity theo ngày của user | Query pk, sk BETWEEN DAY#start AND DAY#end | Strongly consistent read trên base table khi đối soát |
| Export toàn ngày | Worker dùng danh sách user/day từ RDS snapshot để BatchGetItem theo key đã biết | ConsistentRead, retry UnprocessedKeys; không Scan toàn bảng mỗi API call |

Seconds monotonic, version tăng khi tổng ngày thực sự đổi. Outbox event chứa tổng + version, không delta. Domain envelope aggregateId dùng user UUID; payload chứa day; aggregateVersion so sánh theo cặp user/day. Projection cùng version phải có cùng seconds; mismatch đưa cảnh báo, không tự sửa âm thầm.

TTL đề xuất 90 ngày cho projection hoạt động; source RDS có chính sách retention riêng. DynamoDB TTL xóa bất đồng bộ, application lọc expiresAt nếu truy vấn cửa sổ retention. Rebuild từ RDS snapshot rồi replay outbox sau watermark. Retain/replay window phải dài hơn thời gian consumer ngừng; receipts và sự kiện hết tuổi chỉ purge sau đối soát.

Opt-in public reading statistics vẫn lấy user_settings/RDS tại export; DynamoDB không cấp quyền. DAX chỉ lab với fixture phi cá nhân, không đưa vào conditional-write hoặc authorization path.

## 8. Redshift, S3 và cache

Schema warehouse dự kiến `novelverse_reporting`; dữ liệu aggregate, không sao chép bảng sessions/password reset. `daily_work_metrics(day, work_id, metric, value, source_watermark, run_id)` và `daily_reading_metrics(day, metric, value, source_watermark, run_id)` có logical key tương ứng ngày/work/metric và ngày/metric. Chỉ public works và thống kê opt-in được đưa vào báo cáo công khai; dữ liệu private/provisioning bị loại.

Redshift unique/PK không được giả định cưỡng chế như PostgreSQL: loader dedup staging, một job lease cho partition ngày, MERGE theo logical key rồi verify duplicate count. Recompute ngày dùng replace/merge có xử lý xóa metrics cũ khi work hidden hoặc user opt-out. Manifest ghi run ID, object keys/checksums, row counts, snapshot/watermark; completion RDS chỉ sau warehouse commit. Retry sau timeout phải kiểm run ID trước, chạy lại an toàn.

Raw export chứa user IDs nếu cần đối soát phải nằm prefix private riêng, role hẹp và retention ngắn; bảng báo cáo ngày chỉ tổng hợp, không tạo public reader warehouse dashboard ngầm. Khi opt-out, public report bị chặn/cập nhật đến khi partition sửa xong; export cũ và cache/archive được xử lý theo chính sách retention, không hứa xóa vật lý tức thì.

S3 layout: media `staging/{ownerId}/{assetId}/{nonce}` và `media/verified/{assetId}/{sourceVersionId}`; analytics `exports/{day}/{runId}/`, `manifests/`, `archive/`; billing CUR và audit/log dùng bucket/role riêng. Bật KMS/versioning, không public ACL. Chỉ archive đủ tuổi sang Glacier; restore kiểm tra trước tái sử dụng. EFS staging/EBS scratch không có FK, manifest quản lý vòng đời và dọn sau import thành công.

ElastiCache key `taxonomy:{schemaVersion}:{kind}`, JSON DTO công khai, TTL 300 giây; error/timeout fallback RDS. Không cache sessions, private bodies, role hoặc work visibility. Aurora lab dùng fixture/schema tương thích, không dual-write vào database chính.

## 9. Kiểm chứng persistence

- Empty/prior-schema migrations, CHECK/FK/unique, composite revision pointers và partial title/review constraints.
- Concurrent publication/version checks, outbox rollback, schedule claim/cancel race và atomic bookmark/import batches.
- Consumer retry không tạo recipient/event trùng; fan-out cursor tiếp tục sau crash; lease hết hạn được claim lại.
- Media source version claim một lần; stale result không thay verified pointer; cleanup không xóa object còn tham chiếu.
- Activity v2 → v1 → v2 giữ tổng v2; rebuild so với RDS; Redshift manifest replay hai lần không nhân bản và opt-out làm mất contribution cũ.
- RDS restore không hồi sinh session/reset token cũ; identity mapping Cognito được đối soát trước khi mở traffic. Runbook: [DEPLOYMENT.md](DEPLOYMENT.md).


## 10. Đối chiếu persistence với sequence diagrams

Căn cứ [danh mục UC](sequence-diagrams/README.md), [quy ước transaction](sequence-diagrams/conventions.md) và [mapping wire](API_SPEC.md#11-đồng-bộ-theo-sequence-diagrams). Tên bảng/lệnh SQL ở sơ đồ là khái niệm; bảng ở mục 2 là tên persistence chuẩn, không tạo thêm bảng chỉ vì khác tên lifeline.

| UC | Dữ liệu / invariant sau đồng bộ |
| --- | --- |
| 1.1–1.3 | users reserve → Cognito → identity ready; credentials không vào DB. Session/reset chỉ lưu hash, deadline và generation. Login recheck generation sau xác thực; token reset claim một lần. Không giữ transaction khi chờ Cognito/SES. |
| 1.5–1.6 | Lock users + revoke refresh_sessions + outbox + audit_logs trong cùng transaction; guard không chỉ tin JWT còn hạn. Unlock không hồi sinh sessions. Consumer status recheck version/state mới nhất trước đồng bộ Cognito. Flagged và reads/violations cần nguồn moderation/read riêng; chưa thêm một trạng thái credential thứ ba hoặc giả metric bằng reading seconds. |
| 2.x, 7.1, 10.5 | users bio/pen_name/media references và user_settings JSON có version. Bio trim ≤2.500. Media chỉ gắn khi ready, đúng owner/purpose. Không lưu base64/object URL; appearance.profile khác appearance.site, reader theme khác theme website. |
| 3.1 | Tạo hoàn tất metadata vẫn status=draft, visibility=private, creation_complete=true, first_published_at/release_year NULL. Transaction khóa owner user row, đếm Draft chưa xóa trước insert, tối đa 50. Mọi đường chuyển về Draft phối hợp cùng khóa; I(owner_id,status) hỗ trợ đếm. Title không unique. Type trên form chưa chốt, không tự persist original thay lựa chọn chưa có. |
| 3.2–3.3 | Trạng thái sáng tác tách visibility. Có published pointer mới rời Draft; Completed chặn thêm/nhập và đăng chương chưa từng public. Hide/delete/worker dùng cùng protocol work → chapter, kiểm deleted_at. Soft delete mất truy cập ngay mọi read path; retention/purge còn mở, không xóa cứng cascade nội dung/audit tùy tiện. |
| 3.4 | Chapter working body/title tách immutable revisions. Publish ghi pointer, published_at, first_published_at và outbox cùng commit; schedule giữ snapshot, sửa working body không thay scheduled revision. Quota/số/tên kiểm dưới khóa, title reservation cho mọi snapshot còn hiệu lực. Không dùng [review] làm moderation thật. |
| 3.5 | PATCH work cập nhật metadata và các taxonomy groups được gửi trong một transaction/version; groups vắng giữ nguyên. Validate merged metadata đối với work đã hoàn tất tạo, không cho mode draft bỏ ràng buộc. Cover cũ còn tham chiếu không bị xóa khi upload mới/PATCH lỗi. |
| 6.2–6.5 | History PK(user_id,chapter_id), composite FK giữ work/chapter đúng cặp; UPSERT percent=max, updated_at server. Read marks là trạng thái riêng, không phải completion events. Soft-delete/restore không hồi sinh tài nguyên không còn quyền, không ghi đè tiến độ mới. Undo theo đúng snapshot có expiry chưa có mô hình deletion batch; cần chốt trước triển khai. |
| 6.5, 9.4 | bookmarks.rating dùng numeric nullable, CHECK 1–10, nhận 7.5; không đổi posts.rating smallint dành review. Batch/import validate toàn nhóm và commit atomic; stats toàn thư viện đủ quyền trước search/status/page, AVG bỏ NULL, chưa có điểm thì NULL. Không thêm bảng “bookmark statistics”. |
| 6.6, 8.5 | posts/replies kiểm cùng target/parent còn truy cập được; votes ↔ post_votes và unique(user,post), PUT là desired state, không toggle. Reports được gửi lại thành báo cáo mới; moderation_queue của sơ đồ ánh xạ worker_jobs + outbox, dedup theo report/event. Không unique reporter/target/reason. |
| 7.2 | notifications unique(user,event), đọc theo read_at. Mark-all chụp created_at/id boundary server. unreadCount toàn inbox, không chỉ page. Notification worker kiểm lại quyền nhận và không mang body draft trong payload. |
| 9.1–9.3 | lists ↔ reading_lists, saved_lists ↔ list_saves. visibility public/private ↔ is_public. list_items là quan hệ riêng, không JSON items ghi đè trong reading_lists. Reorder một transaction có version của parent; tránh vi phạm U(list_id,position) tạm thời bằng defer/reindex được kiểm chứng. Save list unique(user,list), không clone; hidden/private/deleted được lọc trước count/items/statistics. save_count không là like_count. |
| 10.1–10.4 | Privacy lấy user_settings trước thống kê/heatmap, block áp community queries. Block insert user_blocks + xóa follows hai chiều cùng transaction, Unblock không khôi phục. Follow/block khóa hai user theo cùng thứ tự UUID rồi recheck để tránh race. authors/work_authors là credit catalog, không mặc định user account; cache taxonomy không thay quyền author/work từ RDS. |
| 4.2, 13.1, 15.1 | feedback ↔ posts ở board feedback + feedback_reviews; note wire ↔ internal_note. Contact message trim không rỗng; optional name/email/subject NULL ở DB được normalize thành chuỗi rỗng trong DTO. Contact + outbox commit trước receipt; notified_at ghi sau khi side effect thành công, không là chứng cứ email đã tới người nhận. Audit nghiệp vụ lưu cùng write; log vận hành có thể async. Admin status/note optimistic version; stats toàn inbox trước filter/page. |
| 4.5, 13.3 | Seed policy_documents cùng revision version=1; updated_by/editor_id là actor seed được quản lý. Restore baseline tạo revision version mới, không overwrite lịch sử hoặc hạ version. Blocks validate allowlist/giới hạn, text escape ở render; localStorage không là source của policy production. |
| 12.2 | Reader settings chỉ lưu theo browser profile, dùng chung giữa các tài khoản trên trình duyệt đó; không có group reader trong /me/settings, không thêm bảng/cột đồng bộ. Đăng nhập/đăng xuất giữ nguyên; đổi thiết bị hoặc xóa storage dùng mặc định. Background image, speech/fullscreen/pin là tạm, không cột mới/media upload. Preview không ghi settings/history/activity. |
| 14.2 | Author+Owner aggregate trên cùng read snapshot, bỏ chapter deleted. publishedChapters theo nonnull published pointer, không chỉ state=published; Draft/Scheduled/Pending có thể chồng Published. total đếm row riêng. manuscriptCharacters tổng working body đã Save theo UTF-16 code units; PostgreSQL char_length không tương đương với emoji. Zero khi không có chương, không che DB error bằng zero. |

### 10.1 Mốc công bố và thông báo lần đầu

- `works.first_published_at` và `chapters.first_published_at` là mốc server, NULL trước lần công bố đầu và bất biến sau đó. `chapters.published_at` là thời điểm published pointer hiện tại có hiệu lực, không phải thời điểm Save hoặc tạo revision. WorkDTO.firstPublishedAt và ChapterDraft.publishedAt map trực tiếp các mốc này.
- Lần publish đầu khóa work/chapter, set chapter first_published_at và work first_published_at nếu NULL, xác lập release_year của truyện tự đăng theo UTC. Khi không còn chương public rồi đăng lại không đổi mốc đầu. Imported work giữ release_year gốc theo provenance; timestamp không rõ được NULL, không bịa ngày 1/1.
- Chỉ transition first_published_at từ NULL sang có giá trị mới tạo event thông báo lần đầu nếu notify_followers=true. Nếu tắt thông báo lần đầu, republish không coi là cơ hội gửi “lần đầu” mới. Marker và outbox cùng transaction, consumer dedup user/event. Pending/scheduled chưa public không đánh dấu đã đăng.
- Media cover: JPEG/PNG ≤5 MiB, ≥600 × 800 và ≤40.000.000 decoded pixels; avatar ≤2 MiB, các purpose khác ≤5 MiB/20.000.000 pixels. Kiểm verifier trước state=ready; CHECK size/dimensions ở DB không thay decode thực. Cấu hình cũ 20 MP cho cover phải nâng đồng bộ.

### 10.2 Nguồn xếp hạng — UC6.7

Nguồn thực: reading_events eligible, actor_daily_achievements cho reader/author và public_work_view_daily_buckets cho Featured. View và completion là hai sự kiện; dedup UC6.2 theo actor/chapter/day/kind, Member completion một lần/ngày. Guest chỉ đóng góp view. Quarantine/rejected không cộng; Admin accept nguyên tử vào ngày/attribution gốc, không release lặp.

Kỳ UTC day/week/last_month, tuần thứ Hai; score>0, tie lowercase username/title rồi UUID; rank duy nhất trước q. Tìm tên/username hiện tại giữ rank/score và top toàn bảng. Snapshot requester-bound giữ24h, current eligibility kiểm lại sau signing; không chứa title/body để khôi phục dữ liệu đã xóa. Daily buckets có coverage marker, history không đủ→insufficient_data, không tự dựng từ lifetime/source/seconds. Reader/author achievements không mất vì work Hide/Delete; work buckets vẫn FK CASCADE. Không dùng warehouse hoặc cache quyền làm nguồn xếp hạng.

### 10.3 Giới hạn chưa được một schema persistence giải quyết

Chưa có protocol idempotency cho POST tạo work hoặc atomic Publish/Schedule editor chưa Save/chapter chưa ID, chưa có request xóa nhóm. Không thêm bảng idempotency/staging/Undo chỉ theo tên gọi khái niệm. Toàn ZIP 200 file vượt request hiện có (20 entries/2 MiB), cần chốt staging/commit hoặc giới hạn mới; không chia HTTP requests rồi gọi đó là một transaction. Hợp đồng file bookmark CSV/XML/GZ, list ranking/likes và retention/purge phải được chốt đồng thời với schema/API trước migration.

## 11. Thiết kế UC3.1 đã duyệt ngày 2026-11-11

Ưu tiên schema migration của lát cắt mới: Author write-ban chặn tạo và sửa, không dùng role/canAuthor đơn lẻ để cấp quyền ghi. author_access/acceptances lưu version điều khoản; restriction phân biệt none/temporary/permanent với ends_at có nghĩa theo kind. Phiên family 30 ngày tuyệt đối, rotation không gia hạn; credential generation được recheck trong transaction.

WorkCreate hoàn chỉnh tạo Draft/Private, 0 chương, không language/origin/planned input. Work có declared_content_rating, effective content_rating và admin floor safe/mature; genres/warnings lưu quan hệ. Draft quota 50 khóa theo user. Tổng chapter không còn trần 200; batch import/body vẫn có giới hạn riêng.

Create receipt unique(actor,operation,key), payload hash/work UUID/warnings/timestamps; không sao chép synopsis/media URL. Receipt/work/media references/audit commit nguyên tử; receipt giữ 30 ngày, retry UI trong 24 giờ. Owner-cover lock và orphan cleanup dùng cùng asset row để chống race. OwnedWork DTO có coverId ổn định riêng coverUrl có hạn.

Các bảng import_sources/catalog_works hiện có là staging, không bị drop/reset hoặc tự gán imported author thành login user. Bảng nghiệp vụ thực được thêm ở các migration kế tiếp; tài liệu này không xác nhận chúng đã được chạy.

### Schema vật lí UC3.1 đã triển khai

Các phần trước mô tả target tổng thể; schema hiện hành chính xác nằm ở `backend/prisma/schema.prisma` và migrations 000–004. Đã có users, credential_operations, refresh_families/refresh_tokens, author_access/author_restrictions, policy_documents/policy_revisions/author_acceptances, audit_logs, media_assets/media_references/media_receipts/job_leases, works/taxonomies/work_taxonomies/create_receipts. Không có schema publication/chapter/report trong slice này.

Credential generation bắt đầu từ 0; app session family chụp generation và kiểm live user/family. Chỉ lưu hash refresh token, giữ consumed hashes cho reuse detection; deadline family cố định 30 ngày. Password thuộc Cognito.

Create khóa user rồi asset, ghi work/joins/reference/receipt/audit cùng transaction. Work mới Draft/Private, creation_complete=true, version=1, chapter_count=published_chapter_count=0, first_published_at/release_year=null. Không unique title; slug có UUID suffix. Nhãn hiệu lực là max của declared/warning/admin floor. Quota đếm Draft chưa soft-delete.

Receipt unique(actor_id,operation,key), hash normalized DTO, work FK, warnings và các mốc created/retry/retention; retry 24 giờ, retain 30 ngày. Receipt không lưu signed URL. Media reference FK đến work được thêm bằng migration 004 sau khi work table tồn tại; không sửa migration đã áp dụng.

Media source version cố định khi result hợp lệ đầu tiên commit. Receipt result và state commit trước ACK. Asset có pending_delete/delete lease để GC không đua attach; không dọn pending chưa đối soát. Source staging/verified keys là dữ liệu nội bộ, không là public URL. Test template dùng AES256 cho bucket test; biến thể KMS production thuộc deployment gate.

Import staging ban đầu được giữ nguyên, không import/chuyển toàn bộ catalog trong UC3.1. Local frontend snapshots không phải persistence app; ngoại lệ preview chỉ metadata UI có TTL, không được nhập vào bảng works hoặc làm proof quyền.

Migration `202611110005_media_discarded_versions` thêm sổ exact source/verified versions bị loại, thời điểm retention/lease/deleted tombstone. Worker dọn sau ít nhất 24h; source đang được asset ready chọn không bị dọn. Result lặp sau GC có thể mở lại mục dọn an toàn.

Migration `202611110006_story_format`: works.medium là novel/comic và bất biến sau INSERT; type là nhãn novel hoặc manga/manhwa/manhua/comic tương ứng. Dữ liệu cũ type=Novel vẫn được chấp nhận. Không bổ sung bảng/chức năng chương ảnh trong thay đổi UC3.1 này.

## UC6.7 daily views

`public_work_view_daily_buckets(work_id,day,views)` stores eligible views per work/UTC day (work FK CASCADE, index day/work). Lifetime/minute/daily writes commit together; maintenance retains at least100 days. `ranking_metric_coverage('work_daily_views',full_from)` records the earliest proven complete day. Backfill uses eligible events only, never lifetime/source totals.

## UC6.7 ranking snapshots

`ranking_snapshots` holds requester FK CASCADE, unique token hash, board/period/mode/window/asOf/expiry/state/coverage. Rows hold only entity UUID/rank/bigint score and kind; no entity FK/title/body/name. Child PK(snapshot_id,rank), unique(snapshot_id,entity_id), FK CASCADE. Work snapshots require non-null safe/all mode through forward integrity migration. `ranking_snapshot_rate_buckets` limits snapshot creation to6/account/UTC minute, with requester FK CASCADE. Snapshot expiry24h; cleanup grace24h, batch500; old quota buckets retained at least2 days. These are stored read results, never cached permission grants.

## UC13.3 — Bảng policy hiện hành

Hệ thống lưu trữ chính sách người dùng (`rules` và `privacy`) trong hai bảng:
- `policy_documents`: lưu slug duy nhất, tiêu đề, và con trỏ `current_revision_id`.
- `policy_revisions`: lưu phiên bản bất biến (`version`), cấu trúc nội dung (`blocks` định dạng JSON đã xác thực thẻ/nội dung), tác nhân khởi tạo (`created_by`), và thời điểm tạo.
Lệnh nạp chính sách: `npm run db:seed:policies` (`tsx scripts/seed-public-policies.ts`) nạp dữ liệu ban đầu từ `content/public-policies.json`, tạo revision 1 nếu chưa tồn tại và không ghi đè revision hiện hành khi chạy lại.

## 12. Hướng dẫn nâng cấp migration an toàn (Additive Upgrade Guidance)

Toàn bộ 24 migration trong [`backend/prisma/migrations/`](../backend/prisma/migrations/) tuân thủ nguyên tắc cộng dồn, bảo toàn dữ liệu hiện có:

| STT | Tên migration | Nội dung chính |
| --- | --- | --- |
| 01 | `202611110000_import_staging` | Bảng staging import nguồn (`import_sources`, `catalog_works`) |
| 02–06 | `202611110001_uc31_identity` đến `0006_story_format` | Danh tính, media, catalog truyện, ràng buộc và định dạng novel/comic |
| 07–11 | `202611110007_uc34_chapters` đến `0011_uc34_title_keys` | Quản lý chương, media binding, kiểm chứng trang, import jobs, khóa tiêu đề |
| 12–13 | `202611120012_status_warning_preferences` đến `0013_work_deletion` | Tùy chọn cảnh báo trạng thái, biên nhận và tombstone xóa truyện |
| 14–16 | `202611120014_reader_library` đến `0016_discovery_indexes` | Thư viện độc giả, bookmark, hoạt động đọc, chỉ mục tìm kiếm |
| 17–18 | `202611130017_reader_retirement_integrity` đến `0018_reading_retention` | Ràng buộc toàn vẹn khi đóng tài khoản, phụ thuộc lưu trữ hoạt động đọc |
| 19–21 | `202611130019_leaderboard_daily_views` đến `0021_leaderboard_mode` | Thống kê lượt đọc ngày, bảng lưu trữ snapshot và tính toàn vẹn chế độ xếp hạng |
| 22 | `202611160001_community_lists_notifications_support` | Thảo luận truyện/chương (`posts`, `post_votes`, `saved_posts`), danh sách đọc (`reading_lists`, `list_items`, `saved_lists`), thông báo (`notifications`), hòm thư liên hệ (`contact_messages`), phản hồi (`feedback_reviews`) và báo cáo (`content_reports`) |
| 23 | `202611160002_auth_social_authors` | Bảng outbox khôi phục mật khẩu (`password_reset_tokens`, `outbox_events`), quan hệ mạng xã hội (`user_follows`, `user_blocks`), cài đặt (`user_settings`) và tác giả liên kết (`authors`, `work_authors`) |

### Quy tắc triển khai migration
1. **Lệnh chuẩn:** Chạy `npm run db:migrate --prefix backend` (sử dụng `prisma migrate deploy`). Tuyệt đối không dùng `prisma migrate reset` hoặc `prisma db push --force-reset` trong môi trường có dữ liệu thật.
2. **Cơ sở dữ liệu staging hiện hữu:** Đối với database đã chứa các bảng import staging (`import_sources`, `catalog_works`) nhưng chưa có bảng `_prisma_migrations`, chạy:
   ```bash
   node --env-file=.env --import tsx scripts/migrate.ts --adopt-staging
   ```
   Lệnh đối soát cấu trúc schema staging, ghi nhận `202611110000_import_staging` là đã hoàn thành và áp dụng các migration tiếp theo một cách an toàn.
3. **Bằng chứng kiểm chứng:** Nâng cấp trên cơ sở dữ liệu populated test PostgreSQL 17 đã được thực nghiệm thành công: 22 migration ban đầu được áp dụng, nạp dữ liệu mẫu trên các bảng `users`, `works`, `chapters`, `reading_history`, sau đó áp dụng `202611160001` và `202611160002`. Toàn bộ dữ liệu trước đó được bảo toàn nguyên vẹn 100%.

`policy_documents` chứa slug, version, blocks JSON và updated_at; `policy_revisions` lưu nội dung theo khóa (slug, version). Hai bảng đã có trong Prisma và migrations hiện hành, không thêm migration cho UC13.3. GET đọc một document hiện hành, không tạo revision/acceptance. `author_acceptances` và khóa author-terms giữ nguyên.

Seed Rules/Privacy dùng một transaction và advisory lock riêng, tạo document/revision1 khi thiếu. Chạy lại không sửa tài liệu hiện có. Nếu current revision thiếu hoặc blocks không khớp, rollback cả cặp và báo lỗi. Sửa policy qua API admin chưa triển khai; không dùng bản admin local demo làm nguồn database.
