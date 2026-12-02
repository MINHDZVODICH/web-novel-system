# UC3.1 — Tạo Story Novel/Comic

**Tình trạng:** Backend đã có; frontend Create/owned đã có, editor là UC3.4; chưa nghiệm thu AWS thật.

**Căn cứ:** [use case](../../use-case/3.1.tao-truyen-moi.md), [thiết kế](../../superpowers/specs/2026-11-11-uc31-story-format-design.md), [hồ sơ chuẩn bị và kiểm thử](../../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).

Nguồn nghiệp vụ là bộ `khiem` và các quyết định đã duyệt; không dùng các mô tả UC3.x cũ của main để ghi đè. Novel/Comic dùng chung quyền, trạng thái, version và transaction; chỉ payload chapter text/pages khác nhau. API trong sơ đồ dùng prefix `/api/v1`. Sơ đồ của UC chưa triển khai là thiết kế đích, phải đồng bộ OpenAPI trong task tương ứng.

Khóa ghi: user → work UUID tăng dần → chapter UUID tăng dần → media assets → references/receipt; không giữ khóa claim job trong lúc chờ khóa work. Giữ snapshot theo nguồn đang chọn. 401 có thể refresh theo cơ chế phiên; 403/404 không lặp refresh; 409 giữ form để đối soát, không ghi đè. Thành công chỉ sau commit, mất phản hồi không chứng minh rollback. Preview là dữ liệu UI tạm, không phải nguồn phân quyền. Media URL đã cấp có TTL, không thể thu hồi bytes người đọc đã tải.

## 01-create-novel

[Nguồn Mermaid](01-create-novel.mmd) · [SVG](01-create-novel.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Create story / My stories
    participant API as Controller / SessionGuard
    participant Auth as Auth và Author access ports
    participant Catalog as CatalogService
    participant Media as Media ports
    participant DB as PostgreSQL qua repository

    Note over Author,Auth: Đã đăng nhập thật, chấp nhận phiên bản điều khoản tác giả hiện hành
    Author->>UI: Mở /author/new, nhập metadata, format/type và chọn ảnh
    UI->>API: GET /taxonomies
    API-->>UI: Genres, warnings và minimumContentRating
    UI-->>Author: Bộ đếm UTF-16, chọn Safe/18+, preview cục bộ
    Author->>UI: Nhấn Create story
    UI->>UI: Khóa gửi lặp, trim và kiểm tra form / identity epoch
    alt Form không hợp lệ
        UI-->>Author: Lỗi từng trường, giữ form, không upload / tạo work
    else Form hợp lệ
        UI->>Media: prepareCover(file), xem sơ đồ 02
        Media-->>UI: coverId ready của chính tác giả
        UI->>UI: Đóng băng payload và tạo Idempotency-Key trong RAM
        UI->>API: POST /works, Bearer token, Idempotency-Key
        API->>Auth: Xác thực JWT và trạng thái phiên hiện tại
        Auth->>DB: Đọc family, user status và credential generation
        alt Phiên không hợp lệ
            API-->>UI: 401 AUTH_401
            UI->>API: POST /auth/refresh một lần, phối hợp giữa các tab
            alt Refresh đạt
                API-->>UI: Access token RAM, cùng sessionId family
                UI-->>Author: Yêu cầu chủ động thử lại cùng command/key
            else Refresh thất bại
                API-->>UI: 401, cookie bị xóa
                UI-->>Author: Đăng nhập lại, giữ form, không tự gửi Create
                Note over Author,UI: Cùng user có thể chủ động retry, đổi user loại bỏ dữ liệu/phản hồi cũ
            end
        else Phiên hợp lệ
            API->>Catalog: createNovel(principal, normalized DTO, key)
            Catalog->>DB: BEGIN
            Catalog->>Auth: assertAllowed(tx, principal), giữ khóa user
            Auth->>DB: FOR UPDATE user, kiểm lại session / grant / hạn chế ghi
            alt Bị cấm tạo và sửa truyện
                Catalog->>DB: ROLLBACK
                Catalog-->>API: 403 AUTHOR_403
                API-->>UI: Lỗi quyền, không ghi work / receipt
            else Còn quyền ghi
                Catalog->>DB: Tra receipt theo actor + POST /works + key
                alt Cùng key, khác payload / quá 24h / work đã xóa
                    Catalog->>DB: ROLLBACK
                    Catalog-->>API: 409 IDEMPOTENCY_409
                    API-->>UI: Đối soát My stories, không tự đổi key
                else Receipt hợp lệ đã tồn tại
                    Catalog->>DB: COMMIT không tạo lại
                    Note over Catalog,DB: Trả lại cùng work và warnings, không trừ quota lần nữa
                else Command mới
                    Catalog->>DB: Đếm Draft chưa xóa của owner
                    alt Đã có 50 Draft
                        Catalog->>DB: ROLLBACK
                        Catalog-->>API: 409 QUOTA_409
                        API-->>UI: Báo giới hạn, giữ form và ảnh ready
                    else Còn quota
                        Catalog->>DB: Kiểm tra IDs genre / warning, tên trùng chỉ tạo warning
                        Catalog->>Media: lockReadyCover(tx, ownerId, coverId)
                        Media->>DB: Khóa asset, kiểm ready / owner / purpose / chưa bị GC claim
                        alt Taxonomy hoặc cover không hợp lệ
                            Catalog->>DB: ROLLBACK
                            Catalog-->>API: 400 VALIDATION_400 hoặc 404 / 409 MEDIA_409
                            API-->>UI: Lỗi cụ thể, không có work dở
                        else Dữ liệu hợp lệ
                            Catalog->>Catalog: Effective rating = max declared / warning floors / admin floor
                            Catalog->>DB: INSERT work đúng medium/type, Draft / Private, version 1, 0 chương
                            Catalog->>DB: INSERT taxonomy joins, media reference, receipt và audit
                            Note over Catalog,DB: firstPublishedAt và releaseYear null, medium bất biến, receipt giữ 30 ngày
                            Catalog->>DB: COMMIT nguyên tử
                        end
                    end
                end
                opt Đã có work được commit hoặc replay thành công
                    Catalog->>Media: Cấp URL bìa sau transaction, có thể null nếu signer lỗi
                    Catalog-->>API: OwnedWork và warnings
                    alt Phản hồi bị mất / 503 sau kết quả chưa rõ
                        API--xUI: Không xác nhận được kết quả
                        UI-->>Author: Check again, giữ nguyên key và payload tối đa 24h
                        Note over UI,Catalog: Retry quay lại tra receipt, không tạo command mới tự động
                    else Nhận 201
                        API-->>UI: data OwnedWork, meta.warnings
                        UI->>UI: Điều hướng /author?notice=created&work=UUID
                        UI->>API: GET /me/works
                        alt Tải danh sách thất bại
                            API-->>UI: 503, không giả danh sách rỗng
                            UI-->>Author: Try again chỉ gọi lại GET
                        else Danh sách hợp lệ
                            API-->>UI: Chỉ dữ liệu chính chủ, lọc trước count/page
                            UI-->>Author: Add your 1st chapter dẫn đến owned Manage story
                            Note over UI,DB: Ưu tiên đã chọn, chưa có chương đăng theo createdAt giảm dần, còn lại theo tên
                        end
                    end
                end
            end
        end
    end
```


## 02-prepare-cover

[Nguồn Mermaid](02-prepare-cover.mmd) · [SVG](02-prepare-cover.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Frontend cover helper
    participant API as Media API / AuthorWriteAccess
    participant DB as PostgreSQL
    participant S3 as Private versioned S3
    participant Q as Verify SQS
    participant Lambda as Image verifier Lambda
    participant Results as Result SQS
    participant Worker as Media worker

    Author->>UI: Chọn JPEG / PNG
    UI->>UI: Đọc ảnh local, kiểm sơ bộ, hiển thị thumbnail / lightbox
    Note over UI,S3: Chọn ảnh và Preview không upload
    Author->>UI: Create story sau khi form hợp lệ
    UI->>API: POST /media/uploads với purpose cover, MIME và sizeBytes
    API->>DB: BEGIN, khóa user và kiểm quyền ghi hiện tại
    alt Phiên / quyền / khai báo tệp không hợp lệ
        API->>DB: ROLLBACK nếu đã bắt đầu
        API-->>UI: 400 / 401 / 403, giữ form
    else Hợp lệ
        API->>DB: INSERT pending asset và owner-bound staging key, COMMIT
        API->>S3: Ký POST đúng key, MIME và kích thước, TTL 300 giây
        API-->>UI: assetId, upload fields / URL, expiresAt
        UI->>S3: POST multipart trực tiếp, không Bearer và không cookie app
        S3-->>UI: Kết quả upload HTTP
        Note over UI,DB: Upload thành công chưa có nghĩa cover ready hoặc truyện đã tạo
        S3->>Q: ObjectCreated với key và versionId cụ thể
        Q->>Lambda: S3 event qua SQS, có retry và DLQ
        Lambda->>S3: GET đúng VersionId, không HEAD latest
        Lambda->>Lambda: Magic bytes, decode có chặn pixel, bỏ metadata và re-encode
        Note over Lambda: Tối đa 5 MiB đầu vào, tối thiểu 600x800, tối đa 40 MP
        alt Ảnh hợp lệ
            Lambda->>S3: PUT immutable verified key theo asset / hash sourceVersion
            Lambda->>Results: Ready result có correlation, checksum và kích thước
        else Ảnh không hợp lệ
            Lambda->>Results: Rejected result có errorCode
        end
        Results->>Worker: Kết quả có thể lặp hoặc lệch thứ tự
        Worker->>DB: BEGIN, khóa asset, kiểm source binding và receipt
        alt Kết quả lặp cùng nội dung
            Worker->>DB: COMMIT không thay đổi
        else Kết quả đúng correlation, asset còn pending
            Worker->>DB: Ghi sourceVersion cố định, ready / rejected và receipt cùng COMMIT
        else Phiên bản khác sau khi đã chọn source
            Worker->>DB: Ghi receipt và discarded-version cleanup record, giữ nguyên verified asset đã chọn
        end
        Worker-->>Results: ACK chỉ sau durable commit
        loop Mỗi lượt polling tối đa 60 giây
            UI->>API: POST /media/uploads/assetId/completion
            API->>DB: Đọc state và kiểm owner
            alt Pending
                API-->>UI: 409 MEDIA_409, details.retryAfter = 2
            else Rejected
                API-->>UI: 400 VALIDATION_400, chọn ảnh khác và giữ metadata
            else Ready
                API-->>UI: 200 assetId, width, height
            end
        end
        alt Hết lượt 60 giây vẫn pending hoặc upload mơ hồ
            UI-->>Author: Check cover again, tái dùng assetId, không tự upload lần hai
        else Cover ready
            UI->>UI: Dùng coverId trong command Create, xem sơ đồ 01
        end
    end
    opt Đối soát sự kiện chậm / mất
        Worker->>DB: Claim job lease, chọn pending cũ cần đối soát
        Worker->>S3: Liệt kê đúng versions của staging key
        Worker->>Q: Requeue event với versionId cụ thể
        Note over Worker,DB: Không tìm thấy object vẫn giữ pending, không giả ready / không GC phỏng đoán
    end
    opt Dọn ảnh rời sau ít nhất 24 giờ
        Worker->>DB: Khóa asset, kiểm không reference, claim pending_delete có lease
        Worker->>S3: Xóa đúng source version và immutable verified object versions, dọn discarded versions sau retention
        Worker->>DB: Đánh dấu deleted, lỗi xóa giữ claim để retry
        Note over API,DB: Create chỉ attach ready asset, không thể attach sau GC claim
    end
```


## 03-preview-and-cancel

[Nguồn Mermaid](03-preview-and-cancel.mmd) · [SVG](03-preview-and-cancel.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant Form as Create story tab
    participant Store as Browser UI snapshot storage
    participant Preview as New preview tab
    participant Auth as Session coordinator / Auth API
    participant DB as PostgreSQL

    Author->>Form: Nhập metadata và chọn cover local chưa lưu
    Author->>Form: Nhấn Preview
    Form->>Auth: Kiểm user, quyền tác giả, family sessionId và epoch hiện tại
    alt Không còn phiên phù hợp
        Auth-->>Form: Không cho mở preview
        Form-->>Author: Log in again before opening Preview
    else Phiên hiện tại hợp lệ
        Form->>Store: Ghi snapshot đã whitelist, token ngẫu nhiên, TTL 30 phút
        Note over Form,Store: Chỉ metadata / local cover, không password hoặc access / refresh token
        alt Lỗi storage hoặc quota
            Store-->>Form: Ghi thất bại
            Form-->>Author: Preview could not be stored, giữ form
        else Đã ghi
            Form->>Preview: window.open /author/novel-preview?token=...
            alt Popup bị chặn
                Form->>Store: Xóa snapshot vừa tạo
                Form-->>Author: Allow pop-ups, giữ form
            else Mở tab thành công
                Form->>Preview: Bỏ opener reference
                Preview->>Auth: Bootstrap phiên, Web Locks / BroadcastChannel phối hợp refresh
                Note over Preview,Auth: sessionId là family ổn định, epoch không so giữa hai tab
                Preview->>Auth: GET /me trước khi đọc snapshot
                Auth->>DB: Kiểm family / trạng thái tài khoản hiện tại
                alt Không hợp lệ hoặc không còn quyền tác giả
                    Auth-->>Preview: 401 hoặc canAuthor false
                    Preview-->>Author: Preview unavailable
                else Danh tính được xác nhận
                    Auth-->>Preview: User hiện tại
                    Preview->>Store: getPreview(token, ownerId, sessionId, now)
                    alt Thiếu / sai cấu trúc / khác owner hoặc family / hết TTL
                        Store-->>Preview: null
                        Preview-->>Author: Preview unavailable
                    else Snapshot hợp lệ
                        Store-->>Preview: Metadata tạm đã validate, gồm medium/type
                        Preview-->>Author: Trình bày như trang chi tiết truyện, escape văn bản
                        Note over Preview,DB: Không POST work / media / history / activity / settings
                        Author->>Preview: Nhấn ảnh bìa
                        Preview-->>Author: Lightbox căn giữa, nền tối, kích cỡ cố định theo viewport
                        Author->>Preview: Escape / X / click ngoài ảnh
                        Preview-->>Author: Đóng lightbox
                        Author->>Preview: Close preview ở cuối trang
                        Preview->>Preview: Đóng tab
                    end
                end
            end
        end
    end
    opt Logout / đổi user / đổi family
        Auth-->>Form: Sự kiện phiên thay đổi
        Auth-->>Preview: Sự kiện cùng origin có transition marker và nonce, không lưu credential vào storage
        Form->>Store: Xóa snapshot tạm
        Preview->>Preview: Bỏ snapshot đang hiển thị
        Note over Store,DB: Nếu storage không xóa được, kiểm owner / family và GET me vẫn chặn đọc lại
    end
    opt Hủy tạo truyện
        Author->>Form: Back to My stories
        Form->>Form: Điều hướng /author, không lưu form
        Note over Form,DB: Chưa gửi Create thì không có work, ảnh đã upload riêng sẽ theo retention worker
    end
```
