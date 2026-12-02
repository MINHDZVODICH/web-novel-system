# UC3.4 — Quản lý chương Novel/Comic

**Tình trạng:** Backend đã có; editor và preview Comic chưa nối API, chưa nghiệm thu UI end-to-end/AWS thật.

**Căn cứ:** [use case](../../use-case/3.4.quan-ly-chuong-truyen.md), [thiết kế](../../superpowers/specs/2026-11-11-uc34-chapter-management-design.md), [hồ sơ chuẩn bị và kiểm thử](../../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).

Nguồn nghiệp vụ là bộ `khiem` và các quyết định đã duyệt; không dùng các mô tả UC3.x cũ của main để ghi đè. Novel/Comic dùng chung quyền, trạng thái, version và transaction; chỉ payload chapter text/pages khác nhau. API trong sơ đồ dùng prefix `/api/v1`. Sơ đồ của UC chưa triển khai là thiết kế đích, phải đồng bộ OpenAPI trong task tương ứng.

Khóa ghi: user → work UUID tăng dần → chapter UUID tăng dần → media assets → references/receipt; không giữ khóa claim job trong lúc chờ khóa work. Giữ snapshot theo nguồn đang chọn. 401 có thể refresh theo cơ chế phiên; 403/404 không lặp refresh; 409 giữ form để đối soát, không ghi đè. Thành công chỉ sau commit, mất phản hồi không chứng minh rollback. Preview là dữ liệu UI tạm, không phải nguồn phân quyền. Media URL đã cấp có TTL, không thể thu hồi bytes người đọc đã tải.

Worker polling1s, retry có giới hạn nhịp và không phụ thuộc phiên browser. Novel ZIP max200 files/request không phải quota tổng chương. Thông báo follower/analytics chưa nằm trong backend slice này.

## 01-save-working-copy

[Nguồn Mermaid](01-save-working-copy.mmd) · [SVG](01-save-working-copy.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Editor Novel hoặc Comic
    participant API as Chapters API
    participant Service as ChapterDraftService
    participant DB as PostgreSQL
    Author->>UI: New chapter hoặc mở chương đã lưu
    opt Chương đã có
        UI->>API: GET chapters/chapterId/draft
        API-->>UI: Draft, published pointer và version
    end
    Author->>UI: Soạn text hoặc chọn nguồn Images hay ZIP
    Note over Author,UI: Chỉ số chương mới có thể chọn vị trí chèn, không sửa số chương đã tồn tại
    Author->>UI: Save
    UI->>API: POST chapters hoặc PATCH chapterId/draft, expected version và Idempotency-Key
    API->>Service: Save đúng nguồn đang chọn
    Service->>DB: BEGIN, khóa user, work, chapter và assets
    alt Mất quyền, Completed với chương mới, scheduled hoặc version cũ
        Service->>DB: ROLLBACK
        API-->>UI: Lỗi, giữ nội dung
    else Hợp lệ để Save Draft
        Service->>DB: Tạo immutable revision và page slots, kể cả placeholder
        Service->>DB: Cập nhật draft pointer, title claims, receipt, work version và COMMIT
        API-->>UI: ChapterDraft mới
        UI-->>Author: Last saved, Draft hoặc Published theo so sánh với bản đã đăng
    end
    Note over API,DB: Save không cần guidelines, 300 ký tự hoặc ảnh ready, không thay published pointer
```


## 02-publish-current-content

[Nguồn Mermaid](02-publish-current-content.mmd) · [SVG](02-publish-current-content.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Editor
    participant API as Chapters API
    participant Service as ChapterPublicationService
    participant DB as PostgreSQL
    Author->>UI: Xác nhận quyền xuất bản rồi Publish chapter
    UI->>API: Chương mới POST chapters với publication now, chương có sẵn POST publications với draft tùy chọn
    Note over UI,API: Idempotency-Key và expectedWorkVersion hoặc expectedVersion, chỉ nguồn đang chọn
    API->>Service: Lưu và Publish nội dung hiện tại nguyên tử
    Service->>DB: BEGIN, kiểm quyền, work, version, medium và metadata
    Service->>DB: Kiểm text300-50000 hoặc mọi page ready theo policy snapshot
    alt Dữ liệu, quyền hoặc lịch không đạt
        Service->>DB: ROLLBACK cả draft mới và publication
        API-->>UI: Lỗi cụ thể, giữ editor
    else Hợp lệ
        Service->>DB: Tạo draft nếu cần, gắn published pointer và cập nhật title claims
        Service->>DB: Lần đăng đầu tăng count, Draft/Private sang Ongoing/Public
        Note over Service,DB: Hidden giữ Hidden, republish không tăng published count
        Service->>DB: Ghi receipt và COMMIT
        API-->>UI: ChapterDraft mới và public reading link
        UI-->>Author: Chapter published successfully
    end
```


## 03-schedule-and-cancel

[Nguồn Mermaid](03-schedule-and-cancel.mmd) · [SVG](03-schedule-and-cancel.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Editor
    participant API as Chapters API
    participant Service as ChapterScheduleService
    participant DB as PostgreSQL
    Author->>UI: Chọn giờ tương lai, xác nhận và Publish later
    UI->>API: Tạo chapter với publication later hoặc POST chapterId/schedule
    API->>Service: Schedule selected content và expected version
    Service->>DB: BEGIN, khóa user/work/chapter, kiểm quyền, thời gian và nội dung
    alt Không đạt điều kiện
        Service->>DB: ROLLBACK
        API-->>UI: Lỗi, giữ editor
    else Đạt
        Service->>DB: Lưu revision và lịch cố định UTC, giữ published pointer, COMMIT
        API-->>UI: Scheduled và version mới
        UI-->>Author: Khóa editor, hiện Cancel scheduled publication
    end
    opt Save khi còn scheduled
        Author->>UI: Save
        UI-->>Author: The current version is scheduled for publication.
        Note over API,DB: API vẫn chặn Save trực tiếp khi có lịch
    end
    opt Hủy lịch
        Author->>UI: Cancel scheduled publication
        UI->>API: DELETE schedule với expectedVersion và Idempotency-Key
        Service->>DB: BEGIN, khóa giống worker, kiểm lịch và version
        alt Worker đã commit hoặc version cũ
            Service->>DB: ROLLBACK
            API-->>UI: 409, đọc lại trạng thái
        else Còn lịch
            Service->>DB: Hủy lịch, giữ draft/published, tăng version và COMMIT
            API-->>UI: Draft hoặc Published, editor mở lại
        end
    end
    Note over UI,DB: Không giới hạn số ngày hẹn trước, logout không hủy lịch
```


## 04-scheduled-worker

[Nguồn Mermaid](04-scheduled-worker.mmd) · [SVG](04-scheduled-worker.svg)

```mermaid
sequenceDiagram
    autonumber
    participant Timer as Chu kỳ server 1 giây
    participant Worker as Publication worker
    participant DB as PostgreSQL
    participant Gate as Background author access
    participant UI as Editor khi mở hoặc tải lại
    participant ReadAPI as Owned API
    Timer->>Worker: runOnce bounded batch
    Worker->>DB: Claim lịch đến hạn với lease và fence
    DB-->>Worker: Claimed schedules
    Worker->>Gate: Khóa user và kiểm quyền hiện hành, không dùng browser session
    Worker->>DB: BEGIN, khóa work, chapter, schedule và kiểm fence/pointer
    alt Lịch đã hủy, fence cũ hoặc work bị xóa
        Worker->>DB: Không publish, không tạo lại work
    else Bị hạn chế hoặc khóa hoặc Completed với chương chưa đăng
        Worker->>DB: Giữ published cũ, đánh blocked và kiểm lại sau60s
    else Có thể đăng
        Worker->>DB: Publish đúng scheduled revision, bỏ pointer lịch và cập nhật count/version
        Worker->>DB: Đánh done và COMMIT
    end
    opt Lỗi tạm thời
        Worker->>DB: Retry sau1,5,15,30,60s, không nhân đôi publication
    end
    UI->>ReadAPI: Đọc trạng thái khi mở hoặc kiểm tra cập nhật
    ReadAPI->>DB: Kiểm quyền rồi đọc chapter
    DB-->>ReadAPI: Trạng thái hiện hành
    ReadAPI-->>UI: Published, Scheduled hoặc lý do bị chặn
    Note over Timer,UI: Đóng browser/hết phiên không hủy lịch, không hứa thời gian tuyệt đối khi dịch vụ lỗi
```


## 05-import-zip

[Nguồn Mermaid](05-import-zip.mmd) · [SVG](05-import-zip.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Chapters hoặc Comic editor
    participant API as Chapter import API
    participant Storage as Private archive storage
    participant Worker as Import worker
    participant DB as PostgreSQL
    Author->>UI: Chọn ZIP
    UI->>API: POST works/workId/chapter-imports để cấp intent
    API->>DB: Kiểm owner, policy và tạo job
    API-->>UI: Upload grant theo job
    UI->>Storage: Upload ZIP gốc
    UI->>API: Xác nhận upload hoàn tất
    API->>Storage: Pin đúng source version
    Worker->>DB: Claim job với lease/fence
    Worker->>Storage: Đọc đúng version và kiểm ZIP/actual bytes/entry
    alt ZIP hoặc một entry lỗi
        Worker->>DB: Rejected và entry errors, không commit chương
        API-->>UI: Tên tệp/trang/nguyên nhân và totalErrors
    else Hợp lệ
        Worker->>DB: Prepared manifest và assets, trạng thái ready
        UI->>API: Poll trạng thái job
        API-->>UI: Ready
        alt Novel batch hoặc Comic đang chọn ZIP
            UI->>API: POST chapter-imports/importId/commit với expected version và Idempotency-Key
            API->>DB: Kiểm lại quyền/version, chèn block Novel hoặc lưu draft Comic nguyên tử
            DB-->>API: Đã commit
            API-->>UI: Draft đã lưu
        else Comic đang chọn Images
            UI->>UI: Giữ ZIP ready riêng, chưa autosave nguồn không chọn
        end
    end
    Note over API,DB: Không có quota tổng200 chương, max200 là số file trong một batch ZIP Novel
```


## 06-publish-selection

[Nguồn Mermaid](06-publish-selection.mmd) · [SVG](06-publish-selection.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Chapters
    participant API as chapter-publications API
    participant Service as Publication hoặc Schedule service
    participant DB as PostgreSQL
    Author->>UI: Chọn chương đã lưu, xác nhận guidelines và Publish now hoặc later
    UI->>API: POST works/workId/chapter-publications với kind, items, versions và Idempotency-Key
    API->>Service: Xử lý toàn bộ lựa chọn
    Service->>DB: BEGIN, khóa user, work và chapters theo UUID
    Service->>DB: Kiểm mọi item, quyền, lịch, version và nội dung
    alt Một item không hợp lệ
        Service->>DB: ROLLBACK cả nhóm
        API-->>UI: Lỗi, giữ lựa chọn
    else Tất cả hợp lệ
        Service->>DB: Publish cả nhóm hoặc tạo tất cả lịch, ghi receipt và COMMIT
        API-->>UI: Kết quả cả nhóm
        UI->>UI: Bỏ lựa chọn và cập nhật Chapters
    end
    Note over Service,DB: Max200 mỗi request, không giới hạn tổng số chapter
    Note over API,DB: Lịch đã tạo chạy và hủy độc lập từng chương
```


## 07-preview-and-leave

[Nguồn Mermaid](07-preview-and-leave.mmd) · [SVG](07-preview-and-leave.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant Editor as Novel hoặc Comic editor
    participant Temp as Snapshot và blob UI tạm
    participant Preview as Reader preview tab
    participant API as Auth và Owned API
    Author->>Editor: Preview nguồn đang chọn
    Editor->>Temp: Token, TTL30min, user/family và metadata text hoặc page slots
    Note over Editor,Temp: Blob dùng IndexedDB, không base64 cả bộ200MiB vào localStorage
    Editor->>Preview: Mở tab riêng
    Preview->>API: Kiểm phiên và quyền sở hữu
    API-->>Preview: Quyền hiện hành hoặc lỗi
    Preview->>Temp: Đọc đúng snapshot cùng user/family
    alt Snapshot, popup hoặc quyền lỗi
        Preview-->>Author: Preview unavailable, editor giữ nội dung
    else Hợp lệ
        Preview-->>Author: Novel text hoặc Comic pages theo source đã chọn
        Note over Preview,API: Không mutation, upload, history, comments hoặc lưu settings
        Author->>Preview: Close preview cuối trang
        Preview->>Preview: Đóng tab
    end
    opt Back to novel hoặc Back to story
        Author->>Editor: Rời editor
        Editor->>Editor: Về work đang quản lý, không tự Save
    end
    Note over Temp,API: Logout/đổi tài khoản loại snapshot và bỏ response cũ
```
