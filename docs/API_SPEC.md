# Hợp đồng API và tích hợp AWS

## 1. Phạm vi và thứ tự ưu tiên

[sequence-diagrams/](sequence-diagrams/README.md) và [quy ước](sequence-diagrams/conventions.md) là căn cứ đối chiếu luồng nghiệp vụ. [openapi.yaml](openapi.yaml) phiên bản **2.1.0** định nghĩa method/path, schemas, security, giới hạn và examples sau đồng bộ. Tài liệu này định nghĩa ngữ nghĩa triển khai, không thay OpenAPI bằng bảng endpoint rút gọn. [use-case/](use-case/) được giữ nguyên để đối chiếu hành vi cục bộ; [ARCHITECTURE.md](ARCHITECTURE.md) là thiết kế AWS đích, chưa triển khai.

Hợp đồng có 94 paths, 120 operations và 118 schemas; metadata `x-aws-services` cho biết adapter của từng path. Lifeline “API Gateway / Controller” trong một số sơ đồ là lớp nhận HTTP, không xác nhận có dịch vụ AWS API Gateway. Không thêm API Gateway chỉ để đếm dịch vụ; HTTP vào ALB/ECS. Không trả AWS ARN/provider response làm domain DTO.

## 2. Routing và envelope

- Browser base URL `/api/v1`, cùng origin qua CloudFront → ALB; `/api/*` chuyển API, đường khác chuyển web. Không cache API ở CloudFront.
- Development: Next rewrite `/api/:path*` → `http://127.0.0.1:4000/api/:path*`, giữ Cookie/Set-Cookie; web origin dự kiến `http://127.0.0.1:3001`.
- Success `{success:true,data,meta}`; `data:null` khi operation quy định. Error `{success:false,error:{code,message,details},meta}`. `meta.requestId` và `X-Request-ID` dùng cùng correlation; không tin request ID tùy ý vượt schema.
- `error.code` khớp `^[A-Z]+_[0-9]{3}$`, ví dụ `AUTH_401`, `VERSION_409`, `MEDIA_409`. `details.fields`, `currentVersion`, `retryAfter` chỉ dùng khi phù hợp; không thêm reason field ngoài schema.
- Tất cả API mặc định `Cache-Control: no-store`; schema giữ camelCase, UUID, UTC ISO-8601, rating 1–10/null, percent 0–100. Tài nguyên ẩn với caller trả 404; role thiếu trả 403 khi việc tồn tại không cần che.
- Collection dùng page/limit (default 1/20, max 100 trừ schema riêng), stable tie-break ID; access-filter trước count/page. Internal worker có thể dùng cursor nhưng không đổi pagination wire.
- `GET /health/live` và `/health/ready` là endpoint hạ tầng không version/envelope, không nằm dưới base `/api/v1`.

## 3. Đăng nhập và identity

Cognito giữ mật khẩu; API giữ endpoint cũ và tự phát JWT/refresh ứng dụng. `AuthUser.id` luôn RDS UUID, không đổi sang Cognito subject. RDS giữ `cognito_sub` private. Không chấp nhận Cognito token trực tiếp tại `/me` hoặc endpoint nghiệp vụ.

| Operation | Xử lý phía sau |
| --- | --- |
| POST /auth/register | Reserve RDS → Cognito admin create/set permanent password → finalize; trả AuthUser 201, chưa có session |
| POST /auth/login | Resolve username/email RDS → Cognito ADMIN_USER_PASSWORD_AUTH → app session + access JWT 900 giây |
| POST /auth/refresh | Rotate app refresh family trong RDS; kiểm user/identity state; không refresh Cognito |
| POST /auth/logout | Revoke app family, xóa cookie; data null |
| POST /auth/password-resets | Email normalize, luôn trả thông báo accepted theo schema; mã hóa token AES-256-GCM đưa vào outbox_events, worker CLI xử lý gửi link qua SES với exponential backoff và deadletters sau 5 lần |
| POST /auth/password-reset-confirmations | Claim token một lần, đổi password qua Cognito, revoke sessions, finalize; không tự login |
| PATCH /me/password | Verify currentPassword qua Cognito; credential changing + revoke; set password mới; data null |
| PATCH /me | Profile/settings theo schema; đổi username/email yêu cầu currentPassword; Cognito username UUID không đổi |
| PATCH /admin/users/{id}/status | Lock/revoke trong RDS trước; outbox đồng bộ Cognito disable/enable |

Cookie production: `__Secure-refresh`, HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth, không Domain; HTTP dev dùng `refresh`. Login/refresh/logout kiểm Origin đúng WEB_ORIGIN và nhận JSON, không wildcard credential CORS. Access token chỉ RAM; DB kiểm session và trạng thái mỗi protected request.

Provision/password-changing không atomic giữa Cognito/RDS: trạng thái trung gian chặn login, reconcile theo UUID. Không lưu plaintext password hoặc reset token vào outbox. Reset sender/email/rate limit không để lộ account tồn tại; lỗi gửi SES được ghi cảnh báo, response accepted không hứa email đã giao, người dùng có thể yêu cầu link mới. Reset link token TTL 15 phút; refresh family TTL đề xuất 30 ngày, không kéo dài quá family deadline khi rotate.

Login chụp credential_generation trước provider auth; transaction tạo session khóa user và recheck generation/state/status. Reset/change tăng generation trước provider write; session cũ và login đã kiểm password cũ bị từ chối. CurrentPassword-authorized profile writes cũng recheck generation. Signup trùng không được reset password; recovery chỉ sau chứng minh password đã đặt hoặc token email một lần tới email reserve. Serialize mỗi user một credential operation; timeout chưa đối soát thì không mở write tiếp theo.

## 4. Giới hạn tương thích phải nhìn thấy

| Khác biệt | Quyết định thiết kế AWS | Ảnh hưởng |
| --- | --- | --- |
| Password ASCII cũ cho phép space | 8–128 ký tự ASCII in được **không có whitespace**, có chữ và số; không trim password | OpenAPI 1.1.0 thay validation cho register/newPassword; UI phải cập nhật trước rollout |
| Email use case cho tối đa 300, contract cũ 254 | Giữ giới hạn OpenAPI 254 | UI/API thống nhất 254, ghi rõ lỗi field; không sửa use-case gốc |
| Đổi password cục bộ giữ phiên | Production revoke mọi phiên, yêu cầu login lại | Hành vi an toàn đã có ở contract cũ, cần UI phản ánh |
| Credentials/roles trong browser | Không import; đăng ký/reset lại identity ở Cognito | Chỉ import bản thảo/bookmark có validation |
| Hộp reset hiện chỉ preview | Backend gửi link thật qua SES khi triển khai | Sender/quota/permissions phải được nghiệm thu |

Cognito `AdminSetUserPassword` có pattern `[\S]+`; không âm thầm trim/encode mật khẩu để lách giới hạn. [AWS reference](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_AdminSetUserPassword.html). Cấu hình pool min length 8, require numbers, không bắt cả uppercase/lowercase/symbol; backend vẫn kiểm ít nhất một chữ. Đây là thay đổi ràng buộc input cần triển khai đồng bộ, không phải endpoint mới. Chưa có tài khoản backend thật cần migrate trong repo hiện tại.

## 5. Publication và concurrency

Working copy, published revision, scheduled revision, pending review khác nhau. Public queries chỉ đọc published pointer và kiểm work visibility/status; owner preview không được đi public route.

`expectedVersion` kiểm và tăng trong transaction. Publish snapshot + pointer + outbox atomic; schedule giữ snapshot tại thời điểm đặt lịch. Sửa working body không đổi bản đã hẹn. Cancel schedule/lock/hide race được worker recheck khi claim. 409 giữ user text và trả currentVersion khi có thể tiết lộ; client không tự gửi lại với version mới.

Chapter import hiện chỉ nhận tối đa 20 text chapters/request JSON, body tối đa 2 MiB; đây chưa phải hợp đồng nhập toàn ZIP của UC3.4; batch atomic theo conflictPolicy. Publication batch tối đa 200 pairs; bookmarks batch/import tối đa 500 theo schema. Không thay JSON request này bằng EFS upload ngầm. Offline importer EFS là công cụ quản trị riêng có manifest/provenance, không API endpoint mới.

## 6. Media trên S3/Lambda/CloudFront

| Bước | Contract và kết quả |
| --- | --- |
| POST /media/uploads | purpose/fileName/contentType/sizeBytes → assetId + signed POST form + expiresAt |
| Browser POST S3 | Form multipart với fields được cấp, không app Authorization; chỉ staging key |
| S3 → SQS → Lambda → result queue → worker | Verify/re-encode ảnh đúng object version, cập nhật ready/rejected trong RDS |
| POST /media/uploads/{assetId}/completion | Empty body, owner-only; 200 MediaAsset chỉ khi ready |
| GET /media/{assetId}/access | Permission check; URL CloudFront ký tối đa 300 giây + expiresAt; no-store |

Completion pending trả 409 `MEDIA_409`, message đang xử lý, `details.retryAfter=2`; rejected trả 400 field-safe error theo schema. Trả 404 cho asset không thuộc caller khi cần che tồn tại. Client polling tối đa 60 giây mỗi lượt rồi cho kiểm tra lại. 409 không luôn là version conflict; client phân biệt code/context.

Upload tối đa **5 MiB = 5.242.880 bytes**; avatar tối đa **2 MiB**. Cover chỉ JPEG/PNG, tối thiểu **600 × 800 px**, tối đa **40.000.000 pixels** theo UC3.1/3.5. Các purpose khác cho JPEG/PNG/WebP, tối đa 20.000.000 pixels. Verifier kiểm magic bytes, decode/re-encode và kích thước thực; cấu hình triển khai cũ 20 MP cho cover phải được cập nhật trước tích hợp. “5 MB” trên form được chuẩn hóa thành 5 MiB trong hợp đồng này. Không tin MIME do browser gửi; media gắn tài nguyên phải ready/owner/purpose đúng. Signed URL đã cấp có thể dùng đến expiry sau hide; không hứa revoke tức thì.

S3 key/viewer path cùng /media/verified/...; media cache disabled và no-store ở browser. Render img/Next Image unoptimized để không có optimizer cache giữ ảnh quá hạn. URL expiry chỉ kiểm soát request tải mới, không thu hồi dữ liệu đã tải.

## 7. Async và dữ liệu phân tích

Notifications/history/bookmarks tiếp tục lưu RDS. Notification GET trả `meta.unreadCount` của toàn bộ inbox; poll 30 giây khi tab visible. Batch all=true phải dùng boundary createdAt/ID cố định để không đánh dấu notification vừa đến sau thao tác là đã đọc.

Outbox → SNS/SQS là at-least-once, recipient/event unique. Lỗi worker không rollback chapter đã publish; dashboard có queue lag/DLQ. Activity seconds ghi RDS monotonic theo user/day, phát event tổng + version, Lambda chiếu DynamoDB. Không cộng delta mỗi retry.

Redshift phục vụ báo cáo offline theo snapshot/manifest; không đổi `/rankings/*` sang query warehouse không đồng bộ. Ba leaderboard chính là Member-only, lấy aggregate RDS theo metric UC6.7 và visibility hiện tại và snapshot owner-bound như mục11.3; số liệu lấy từ activity hợp lệ trong RDS. Báo cáo warehouse ghi ngày/watermark/incomplete; dữ liệu phân tích không trả qua private account API như source of truth.

## 8. Error, retry và vận hành

| HTTP | Client xử lý |
| --- | --- |
| 400/413 | Hiện field/kích thước lỗi, giữ nội dung |
| 401 | Một shared refresh rồi retry một lần; thất bại thì login |
| 403/404 | Quyền thiếu hoặc tài nguyên không truy cập được; không refresh vòng lặp |
| 409 | Giữ draft; version conflict so sánh/reload, media pending chờ có hạn |
| 429 | Tôn trọng Retry-After/details.retryAfter |
| 500/503/network | Không báo thành công, không demo fallback; POST mơ hồ cần đối soát |

Cache outage bypass RDS; analytics outage chỉ tăng lag; Cognito outage làm login/password fail nhưng không tự revoke app sessions. RDS outage làm readiness fail. WAF có thể trả lỗi trước ứng dụng nên frontend phải xử lý non-JSON error an toàn. Lệnh mock không kiểm authentication/persistence.

## 9. Frontend/backend integration agreement

| Màn hình / URL | Nhóm endpoint | Module và AWS chính |
| --- | --- | --- |
| /signup, /login, /login/reset, Change password | /auth/*, /me/password | Auth → Cognito, RDS, SES |
| /profile/customization, /u/{username} | /me, /me/settings, /profiles/*, follows/blocks | Users → RDS; media S3 |
| /, /search, /novels, /series/{slug}, /novels/{slug} | /home, /works, /catalog/works/*, /taxonomies | Catalog → RDS, ElastiCache taxonomy |
| Chapter reader | /reading/works/*, published chapter routes | Catalog → RDS; ảnh qua authorized CloudFront |
| /author, /author/new, works/write/preview/stats | /me/works, /works/* manuscript/draft/revision/publication | Catalog → RDS/outbox; worker EC2 |
| /profile/bookmarks, history, /continue-reading | /me/bookmarks, /me/bookmarks/stats, batches/import/export/history/read-marks/reading-activity | Library → RDS; activity async DynamoDB; GET history do ReadingModule sở hữu |
| /profile/lists, saved-lists, /lists/{slug} | /lists/*, /catalog/lists/*, /me/lists, /me/saved-lists | Lists → RDS |
| Thảo luận truyện/chương (Reviews/Comments) | /posts, /posts/{postId}, /posts/{postId}/vote, /me/saved-posts | Community → RDS/outbox (diễn đàn độc lập, tường cá nhân và direct chat đã loại bỏ) |
| /notifications | /me/notifications, read-batches | Notifications → RDS, SNS/SQS consumer |
| /contact, /request, Report dialog | /contact-messages, /story-requests, /reports | Support → RDS |
| /rules, /privacy | /policies/{slug} | Policies → RDS immutable revisions |
| /admin/users, feedback, contact, policy | /admin/* | RDS audit, outbox sync Cognito status |
| /leaderboard, /authors/{slug} | /rankings/*, /authors/* | RDS bounded projections; snapshot HMAC token & con trỏ; dọn dẹp định kỳ qua rankings:maintenance |

Wire/UI mapping: synopsis ↔ description, body ↔ paragraphs, machine enums ↔ display labels, UUID giữ nguyên. Contact dùng message, admin review dùng note; policy dùng blocks[{tag,text}]. Không thêm generic save MemberState endpoint. Diễn đàn độc lập (`/boards`), bảng tin chung (`CommunityFeed`), bài đăng tường cá nhân (`profile_user_id`), và tin nhắn trực tiếp giữa người dùng (`/messages`, `/chat`) đã bị loại bỏ khỏi phạm vi cuối cùng. Thảo luận chỉ hỗ trợ ở cấp truyện và chương truyện.

## 10. Nghiệm thu contract

Lint OpenAPI, generate frontend types, validate response/examples và kiểm hai tài khoản với backend/RDS thật. Thử ASCII password có space phải bị từ chối trước gọi Cognito; password hợp lệ phải đi qua cả register/change/reset. Kiểm Cognito provisioning/password timeout, lock JWT còn hạn, refresh reuse, publication rollback, batch atomicity, duplicate/out-of-order events, media pending và cache privacy.

Danh sách đầy đủ method/path/operationId trong OpenAPI là inventory chuẩn; không duy trì thêm bản sao 120 dòng dễ lệch. [DEPLOYMENT.md](DEPLOYMENT.md) quy định rollout, rollback và bằng chứng AWS.


## 11. Đồng bộ theo sequence diagrams

Đây là hợp đồng thiết kế, chưa phải bằng chứng backend hoặc UI đã tích hợp. Các sơ đồ có payload/ID rút gọn và một số đề xuất chưa chốt; bảng dưới phân biệt hợp đồng có thể kiểm tra bằng schema với khoảng trống còn lại. Chỉ sửa ba tài liệu, giữ nguyên sơ đồ và use case nguồn.

### 11.1 Author Studio — UC3.1–3.5 và UC14.2

| Luồng | Ngữ nghĩa hợp đồng sau đối chiếu |
| --- | --- |
| Tạo truyện | Payload metadata đầy đủ, Idempotency-Key bắt buộc, tạo **Draft/Private**, `creationComplete=true`, 0 chương, `firstPublishedAt=null`, `releaseYear=null`. Title 3–100, synopsis 30–500, cover ready đúng owner/purpose, ít nhất một genre; không giới hạn ba genre. Tên trùng chỉ cảnh báo. Khóa user và đếm Draft chưa xóa; tối đa 50, đầy trả `409 QUOTA_409`. Mọi thao tác làm tăng Draft dùng cùng khóa/quota. |
| Save metadata | Một `PATCH /works/{workId}` gồm metadata + genreIds/warningIds, kiểm `expectedVersion`, merge rồi validate đầy đủ với work đã hoàn tất tạo; không dùng `mode=draft` để bỏ kiểm tra UC3.5. Chỉ thay nhóm taxonomy có gửi; không tự xóa tags. Status/visibility là action riêng. |
| Trạng thái | Ongoing → releasing; Completed → completed; Hiatus → hiatus. Không có chương đã đăng thì giữ Draft. Completed chặn thêm/nhập chương và lần đăng đầu của chương mới; vẫn cho sửa/đăng lại chương đã public. Hiatus không tự Hide. Chọn đúng trạng thái hiện tại là no-op. |
| Hide/Show và Delete | Owner + Author; recheck locked/deleted/version trong transaction. `confirmationTitle` lấy tên đã hiển thị, không buộc thêm bước gõ tên. Delete khiến tài nguyên không truy cập được ngay, không có Undo; DB soft delete và purge sau theo policy còn cần chốt. Worker không được làm sống lại work đã xóa. |
| Save chương | Chỉ Save mới tạo chapter row; không tạo khi mở editor. Draft cho phép title/body ngắn hoặc rỗng, nhưng vẫn kiểm số nguyên 1–200, tối đa title 100/body 50.000, quota và trùng số/tên chương khác. Save giữ published/scheduled/pending snapshots; working copy khác bản public thì là Draft. |
| Publish / Schedule | Endpoint `.../{chapterId}/publications` hiện chỉ nhận **bản đã lưu**. Publish kiểm title 3–100, body 300–50.000, guidelines và quyền trong transaction. Schedule giữ snapshot, UTC tương lai, không áp trần số ngày. Worker chạy khi browser đóng, kiểm lại tài khoản/owner/work; lịch có thể trễ, chưa có SLA hoặc realtime API. |
| Cancel / Publish batch | Khóa work trước chapter, nhiều chapter theo ID cố định. Cancel và worker dùng cùng protocol/version. Batch tối đa 200 cặp ID/version, validate toàn nhóm trước commit; Pending review là kết quả hợp lệ. Outbox cùng commit, thông báo sau commit, không phát lại thông báo lần đầu khi republish. |
| Mốc thời gian | Work/OwnedWork có `firstPublishedAt` bất biến; lần đăng đầu thiết lập `releaseYear` cho truyện tự đăng, không lấy năm tạo. ChapterDraft có `publishedAt` của published pointer hiện tại để hiển thị Last published; `updatedAt` là Last saved. Không lấy thời gian tạo revision thay thời gian xuất bản. |
| Preview / Cancel | Snapshot thuộc đúng tài khoản ở browser; không tạo/sửa/publish work/chapter và không ghi history/read marks/activity/bookmarks/settings. Preview chỉ đọc tài nguyên qua route đã kiểm quyền, không dùng public route để lấy draft. |
| Statistics | Owner + Author, gồm cả Draft/Hidden/locked; Admin không mặc nhiên xem của người khác. Đếm chapter chưa xóa; Published theo published pointer, độc lập state Draft/Scheduled/Pending nên không cộng bốn nhóm để ra total. Tổng ký tự của working body đã Save theo **UTF-16 code units** như JS `length`, không cộng revisions. Đọc owner + aggregate cùng snapshot; không có chương trả 0, DB lỗi không thay bằng 0. Tên lấy OwnedWork/manuscript, không cần thêm title vào WorkStatistics. |

### 11.2 Khám phá, đọc và cài đặt — UC6.1, UC6.2, UC12.2

- `GET /works`: q là contains không phân biệt hoa thường, tối đa 100 ký tự; quick search limit=8 và không ép medium, Search limit=36. `status` nhận **repeated keys** (`style=form`, `explode=true`), OR trong nhóm và AND giữa các nhóm. Ví dụ `?status=releasing&status=completed&limit=36`. Adapter ánh xạ genre/tag sang UUID, min_chapters → minChapters, updated/added → updatedAt/createdAt.
- `year` theo releaseYear lần công bố đầu; random giữ seed qua Load more, ID là tie-break. Page không phải snapshot cố định khi catalog thay đổi. Chỉ lọc nội dung đủ public trước count/page; không áp ngầm excluded genre/tag, hidden sections hoặc section order từ DiscoverySettings cũ. Safe → safe; 18+ → safe/mature, chưa là xác minh tuổi.
- Reader chỉ trả published revision; previous/next từ các chương thực có, không cộng/trừ số chương. Owner muốn draft phải dùng route riêng.
- History UPSERT giữ `GREATEST(percent)` theo user/chapter, timestamp server. Read mark ở 100% là request riêng và có thể thành công một phần so với history. Bookmark chỉ được thêm/xóa theo thao tác người dùng, không reset status/rating mỗi lần tải reader. Guest giữ local; đổi tài khoản phải bỏ response và pending writes của phiên cũ.
- Reading seconds là tổng ngày monotonic, không phải chứng cứ hoàn tất chương hoặc view. Không chia seconds cho 420 để tạo số liệu production.
- UC12.2 lưu cài đặt đọc theo browser profile cho cả Guest/Member, dùng chung giữa tài khoản trên cùng trình duyệt. Không đồng bộ DB hoặc gọi /me/settings; đăng nhập/đăng xuất không xóa hay nhập cài đặt vào tài khoản. Đổi thiết bị/xóa storage trở về mặc định; storage lỗi vẫn áp dụng trong trang. /me/settings chỉ là hợp đồng dự kiến cho các nhóm ngoài reader, chưa triển khai. Ảnh nền, speech/fullscreen/pin là tạm, không media upload. Preview không ghi settings/history/activity. Reader theme độc lập theme website; Continuous scroll giữ các điều kiện UI hiện tại.

### 11.3 Leaderboard chính — UC6.7

Member-only `GET /rankings/readers|authors|works`. Community rankings tạm ẩn. Kỳ `day|week|last_month`, default last_month, UTC; tuần từ thứ Hai, Last month là tháng lịch trước. `q` trim tối đa100 UTF-16, literal contains case-insensitive; `limit`1..40/default40; optional snapshot/cursor, contentMode=safe|all chỉ works/default safe. Unknown/repeated scalar query bị400.

Readers dùng số completion hợp lệ trong ngày/kỳ, Authors dùng view theo attribution tài khoản gốc, Works dùng daily view; không rating/bookmarks/reading-seconds. Cùng chapter hoàn tất lại ngày khác cộng theo daily policy UC6.2. Chỉ score>0; tie theo lowercase username/title rồi UUID, ordinal rank duy nhất. Account active/identity ready; cấm viết Author không xóa thành tích. Thành tích người giữ khi Hide/Delete work; Featured vẫn kiểm public policy hiện tại.

Success `data={topEntry,items}`, meta có board/period/periodStart/periodEnd/timezone/asOf/checkedAt/expiresAt/snapshot/nextCursor/hasNext/total/state và availableFrom cho work coverage. Score là decimal string, rank/total safe integer; DTO chỉ public display fields. Top bỏ qua q. Snapshot owner-bound giữ24h, raw token chỉ ở response/request, DB hash; rank/score cố định, tên/visibility và signed cover hiện tại. Tìm kiếm và Load more dùng lại token, cursor HMAC bound q/limit/snapshot. Refresh bỏ token/cursor, tạo snapshot mới (quota6/account/phút). Kiểm lại quyền sau signing, bỏ row vừa Hidden/locked/deleted, giữ rank gaps; có thể trả trang ít dòng nhưng vẫn nextCursor, không nuốt lookahead. Không có cache quyền.

Daily work buckets giữ100 ngày, backfill chỉ eligible view còn trong ledger. Kỳ trước mốc proven coverage→insufficient_data; kỳ đầy đủ nhưng không có row→empty. Không fake nguồn/tháng thiếu. Snapshot hết hạn410 (đã purge/không tồn tại404), token người khác404, sai board/period/mode409, cursor/query sai400, phiên401, quota429/Retry-After, dependency503. Không biến lỗi thành empty. Tất cả no-store. Frontend hiện vẫn demo, chưa fetch các endpoint này; backend hồ sơ và thu hồi điểm để lượt riêng.

### 11.4 Tài khoản và quan hệ — UC1.x, UC2.x, UC7.1, UC10.x

- Admin users mặc định limit=8; q bỏ @ đầu và tìm không phân biệt hoa thường/dấu trên displayName/username/email. Account state chỉ active/locked; Flagged và Most read/Most violations còn thiếu mô hình nguồn, không tự đổi giây đọc thành lượt đọc. Thiếu phiên là 401, có phiên thiếu role là 403.
- Self-lock trả `400 ADMIN_400`, self-follow/block trả `400 VALIDATION_400`; các tên như ADMIN_SELF_LOCK_400/CANNOT_BLOCK_SELF trong sơ đồ là nhãn nghiệp vụ, không phải wire code ngoài regex hiện có. Lock/revoke/outbox/audit commit cùng nhau; unlock không khôi phục session cũ. Worker identity recheck state/version mới nhất để event cũ không bật lại tài khoản bị khóa.
- Block thêm user_blocks và xóa follows **hai chiều trong một transaction**; Unblock không khôi phục follows. Follow và block serialize bằng PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) theo cặp UUID sắp xếp để triệt tiêu deadlock và race condition giữa cùng cặp người dùng (tuần tự hóa theo cặp, không bảo đảm giải phóng deadlock toàn cục trên đồ thị tùy ý). Thao tác follow trả về `404 USER_404` nếu có quan hệ chặn ở bất kỳ chiều nào hoặc hồ sơ đối tượng là riêng tư (`publicProfile = false`); list followers/following ẩn tài khoản private và lọc bỏ quan hệ chặn hai chiều.
- Một số sơ đồ dùng POST/DELETE `/profiles/{username}/follow|block`; wire chuẩn vẫn là PUT/DELETE `/me/follows/{userId}` hoặc `/me/blocks/{userId}`, sau resolve PublicUser.id. Không thêm alias username. Envelope/DTO thực theo OpenAPI, không thay bằng `{blocked:true}` rút gọn của sơ đồ.
- PATCH profile/settings phải có expectedVersion kể cả khi sơ đồ chỉ minh họa avatarId/bio/appearance. Bio trim ≤2.500. Xung đột username hoặc email do race condition vi phạm unique constraint (`P2002`) được chuẩn hóa thành `409 ACCOUNT_409`, không để lọt thành 503. Schema Prisma ánh xạ chuẩn tắc `avatarId` và `bannerId` (`@map("avatar_id")`, `@map("banner_id")`); loại bỏ hoàn toàn fallback query `information_schema` động. Customization/profile và site theme giữ allowlist đã có; Guest theme local, không được gọi /me khi chưa đăng nhập.
- Endpoint public đọc khi có Bearer token hết hạn (401) fallback về guest: `GET /profiles/:username` trả về 200 kèm `Cache-Control: public, max-age=60` nếu hồ sơ công khai và không bị chặn (trả 404 nếu private, missing hoặc blocked); `GET /users/:userId/followers` và `GET /users/:userId/following` fallback guest (callerId undefined) nhưng không set public cache header; lỗi hạ tầng/dịch vụ (503) được lan truyền, không nuốt thành guest. Các endpoint ghi và private read strictly 401.
- UC10.4 author `canFollow` (`AuthorsService.getBySlug`): Chỉ `true` khi tác giả có linked user account, trạng thái `active`, và `user_settings.privacy.publicProfile !== false`. Thiết kế giữ ElastiCache **chỉ taxonomy công khai**, author/work data và quyền truy cập lấy RDS để tránh trả tác phẩm đã Hide từ cache cũ.

### 11.5 Thư viện, cộng đồng, hỗ trợ và chính sách — UC4.x, UC6.3–6.6, UC7.2, UC8.5, UC9.x, UC13.x, UC15.1

| Nhóm | Mapping và ràng buộc |
| --- | --- |
| Bookmark | Điểm cá nhân là number 1–10/null, nhận 7.5; khác rating review công khai. GET trả data[] như cũ, **meta.stats** gồm total/rated/averageRating/byStatus trên toàn thư viện đủ quyền trước filter/page. Batch dùng operations[{workId,action:upsert/remove,status,rating}], không phải op/workIds; upsert cần cả hai giá trị, không mặc định giá trị còn lại. Cập nhật riêng một field có concurrency cần contract bổ sung. |
| Import/export | Hiện vẫn JSON entries tối đa 500/import; export JSON có phân trang tối đa 100/page. Sơ đồ CSV/XML download toàn bộ và multipart JSON/CSV/XML/GZ là **khoảng trống**, chưa thể gửi format=csv hay multipart vào contract này. Browser parse rồi gửi JSON là adapter có thể làm, không là bằng chứng server nhận file. Không tuyên bố nhiều page/request là một transaction. |
| History và Undo | DB soft delete để còn khôi phục; HistoryRestore hiện nhận workIds hoặc chapterIds, không snapshot token. Undo theo đúng lần Clear có thời hạn cần thêm deletion batch/snapshot/retention; chưa mô tả route này như đã đáp ứng. Khôi phục không ghi đè tiến độ mới hoặc hồi sinh truyện mất quyền. |
| Lists | DTO ReadingList trả version để mutation có expectedVersion. visibility public/private của sơ đồ ↔ isPublic boolean; ids ↔ workIds theo ListItemsInput. Lưu list dùng path listId + body `{}`, unique(user,list); không copy list và không nhận listId lặp trong body. Private/deleted/access-filter trước data/count/items. `lists`, `saved_lists` trong sơ đồ ↔ reading_lists, list_saves ở DB. |
| Public lists | UC9.3 nêu username/type/format/genre, sort Hot/Top/Popular/Latest và likes. Contract hiện mới q/ownerId/sort/order: resolve username → ownerId; bộ lọc còn lại và công thức ranking/like chưa được định nghĩa, không coi sort string tự do là đã hỗ trợ mọi thuật toán. UI gửi limit=24 khi dùng pagination hiện có. |
| Posts/votes | scope=work/list:UUID ↔ targetType + targetId cho GET, target{type,id} cho POST. Reply giữ cùng target và kiểm parent còn truy cập được. Likes là PUT value=1, bỏ thích là DELETE; **không toggle khi PUT được retry**. `votes` của sơ đồ ↔ post_votes; ID số ví dụ phải thay bằng UUID. |
| Notifications | unread=true trong sơ đồ ↔ read=false. ids ↔ notificationIds. all=true chụp boundary server để không mark notification đến sau. Worker kiểm quyền nhận hiện hành và dedup user/event, không gửi body draft. |
| Reports | target + reason theo schema; details trong sơ đồ ghép vào reason (≤1.000), không có field details riêng. Mỗi lần Submit là report mới; không unique reporter/target/reason. moderation_queue là worker_jobs/outbox theo report/event identity, không cần tạo bảng trùng nguồn reports. |
| Contact/feedback admin | message đã trim không rỗng, contact receipt 201 sau commit, lỗi SES không rollback. Admin GET có meta.stats theo new/in_progress/dismissed/resolved trên toàn inbox trước filter/page; PATCH status/note + expectedVersion, note ≤4.000. note ↔ internal_note; feedback là post ở feedback board + feedback_reviews, không bảng feedback thứ hai. Audit nghiệp vụ ghi trong transaction; email/log vận hành có thể async. |
| Policy | UC13.3 đã triển khai: GET công khai từ database, no-store, kiểm blocks/version/date; thiếu/hỏng hoặc DB unavailable trả503/POLICY_503. UI loading/error/Retry, không fallback hoặc tự cập nhật; mở lại/reload lấy bản mới. Seed Rules/Privacy riêng tạo document+revision1 khi thiếu, không ghi đè, rollback toàn cặp nếu current revision không nhất quán. API admin viết/restore và thông báo chưa triển khai. |

## 12. Tương thích và các quyết định còn mở

Version 2.0.0 thay quyền/metric/schema leaderboard, thêm field bắt buộc firstPublishedAt/publishedAt/version và meta.stats, đổi type/status query sang array và nới bookmark rating sang number. Consumer/generated types/mocks phải nâng đồng bộ trước triển khai; không trộn response v1 và v2 trong một bản triển khai. Đây là sửa hợp đồng thiết kế khi chưa có backend production; base `/api/v1` giữ nguyên, không tuyên bố tương thích hoàn toàn với schema 1.1.0. Nếu đã có consumer production ngoài repo phải lập kế hoạch version route riêng trước rollout.

Các quyết định còn mở được liệt kê máy đọc được ở `x-sequence-alignment.pendingDecisions` trong OpenAPI: type trên form tạo; idempotency POST; xóa nhóm/admin override; Publish/Schedule nội dung chưa Save; toàn ZIP; đổi số chương đã đăng; pending review và lịch bị chặn; định nghĩa sự kiện/biên kỳ/snapshot ranking; moderation metrics; Undo theo snapshot; list ranking/like; file import/export. Không tự coi chuỗi [review], localStorage hoặc dữ liệu fixture là nghiệp vụ backend đã chốt.

## 13. Hợp đồng UC3.1 phiên bản 2.1.0

Bản sửa breaking trước production, base /api/v1 giữ nguyên. POST /works không nhận language, origin type, plannedChapters, mode, owner, status hoặc visibility; bắt buộc declaredContentRating safe/mature. Schema/DTO generated là căn cứ wire, adapter local chưa port không phải production fallback.

POST /me/author-access nhận accepted=true và termsVersion; version cũ trả TERMS_409, không cấp quyền. AuthUser có canCreateWork, canEditWork và authorRestriction(kind/endsAt). Hạn chế Author chặn tạo và sửa truyện hiện có, không tự khóa account hoặc tước đọc chính chủ. AuthSession.sessionId là định danh family mờ ổn định, không phải credential.

Create khóa user/session live, kiểm receipt trước quota, giữ 50 Draft, kiểm cover/taxonomy rồi ghi work/joins/reference/receipt/audit cùng transaction. Cùng key/payload trả work đã tạo, khác payload IDEMPOTENCY_409; receipt không lưu synopsis/URL. Title trùng chỉ meta.warnings=[DUPLICATE_TITLE]. Bỏ giới hạn tổng số chương không bỏ giới hạn batch/file/body.

ContentRating hiệu lực là max(safe,mature) từ khai báo, warning floor và Admin floor. Owner không giảm Admin floor; source isNsfw không là quyền quyết định của Admin. Preview snapshot UI 30 phút, owner/family-scoped, không ghi hoạt động đọc hoặc DB work. Report dạng form nhập liệu thuộc lát cắt sau.

### Trạng thái triển khai UC3.1 ngày 2026-11-11

Nguồn wire là OpenAPI 2.1.0/generated DTOs. Đã có Auth/Cognito credential adapter, app sessions, policy author-terms, author enablement, taxonomies, cover grant/completion/access và Create/owned reads. Các mô tả use case khác trong tài liệu vẫn là target design nếu chưa có route/service tương ứng. Chưa nghiệm thu AWS thật khi preflight còn BLOCKED.

- `POST /works`: strict DTO đầy đủ; Idempotency-Key UUID bắt buộc. Title/synopsis trim, kiểm UTF-16 tại runtime. Cùng normalized payload/key trả cùng work; khác payload, work đã xóa hoặc hết 24h trả IDEMPOTENCY_409. Quota 50 Draft chưa xóa được serialize bằng user lock.
- `GET /me/works`: repeated `status`/`selectedIds` (tối đa 100 selected), `q`, `visibility`, page/limit≤100. Thứ tự cố định: selected → zero-published theo createdAt desc → các work còn lại theo tên, UUID phụ. Owner/filter áp trước count/page. `GET /works/{id}/manuscript` trả OwnedWork chính chủ, slice này chưa trả editor/chapter payload.
- Public `GET /works/{id}` và public list dùng predicate published/public/not-deleted/not-locked trước count/page; Draft không được owner bypass ở public endpoint. Public API list hiện là slice q/page/limit, chưa triển khai toàn bộ discovery filters trong hợp đồng tổng thể; filter ngoài slice phải bị từ chối, không âm thầm bỏ qua.
- Media completion pending trả 409 MEDIA_409/retryAfter 2, ready trả 200; rejected trả 400. Signed grant/access 300 giây; browser S3 POST không mang app Bearer/cookie. Cover ID ổn định khác URL có hạn; lỗi signer sau Create không đảo commit.
- Author write-ban chặn create và mọi metadata/chapter write được nối sau này; owned reads vẫn giữ nếu còn grant/session phù hợp. Admin không tự bị downgrade khi chấp nhận terms.
- Feature dependencies đi qua shared DI ports: identity/session, author read/write, media attach/access/visibility và policies. Credential/storage fakes chỉ được test harness cung cấp; runtime thiếu AWS không fallback thành thành công giả.

