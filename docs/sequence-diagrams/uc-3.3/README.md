# UC3.3 — Ẩn, hiện, xóa vĩnh viễn

**Tình trạng:** Backend đã triển khai và có kiểm thử tích hợp; giao diện Author chưa nối API. Xem [báo cáo triển khai](../../superpowers/implementation/2026-11-12-uc3-backend-status.md).

**Căn cứ:** [use case](../../use-case/3.3.an-xoa-truyen.md), [thiết kế](../../superpowers/specs/2026-11-11-uc33-visibility-delete-design.md), [hồ sơ chuẩn bị và kiểm thử](../../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).

Nguồn nghiệp vụ là bộ `khiem` và các quyết định đã duyệt; không dùng các mô tả UC3.x cũ của main để ghi đè. Novel/Comic dùng chung quyền, trạng thái, version và transaction; chỉ payload chapter text/pages khác nhau. API trong sơ đồ dùng prefix `/api/v1`. OpenAPI đã đồng bộ cho các API thuộc UC này; sơ đồ không thay thế kiểm thử giao diện.

Khóa ghi: user → work UUID tăng dần → chapter UUID tăng dần → media assets → references/receipt; không giữ khóa claim job trong lúc chờ khóa work. Giữ snapshot theo nguồn đang chọn. 401 có thể refresh theo cơ chế phiên; 403/404 không lặp refresh; 409 giữ form để đối soát, không ghi đè. Thành công chỉ sau commit, mất phản hồi không chứng minh rollback. Preview là dữ liệu UI tạm, không phải nguồn phân quyền. Media URL đã cấp có TTL, không thể thu hồi bytes người đọc đã tải.

Xóa dữ liệu truyện trong database là vĩnh viễn và hoàn tất trước response thành công; cleanup objects ở nền. Admin cross-owner Hide/Delete dùng policy riêng.

## 01-hide-show

[Nguồn Mermaid](01-hide-show.mmd) · [SVG](01-hide-show.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Author hoặc Admin theo policy riêng
    participant UI as Details
    participant API as API và kiểm quyền
    participant Catalog as Visibility service
    participant DB as PostgreSQL
    Author->>UI: Hide hoặc Show
    UI->>API: PATCH visibility với expectedVersion
    API->>Catalog: Đổi visibility theo principal và phạm vi quyền
    Catalog->>DB: BEGIN, khóa user rồi work và đọc dữ liệu hiện hành
    alt Không quyền, khóa với Author, đã xóa hoặc version cũ
        Catalog->>DB: ROLLBACK
        API-->>UI: 401,403,404 hoặc409
    else Draft hoặc Show khi chưa có chương đăng
        Catalog->>DB: ROLLBACK
        API-->>UI: 409, giữ Private
    else Hợp lệ
        Catalog->>DB: Chỉ UPDATE visibility, updatedAt, version và COMMIT
        API-->>UI: OwnedWork mới
        UI-->>Author: Visibility updated successfully, giữ tại Details
    end
    Note over Catalog,DB: Public list, chapter và cấp media mới đều kiểm visibility
    Note over UI,API: Metadata chưa Save được giữ, response khác metadata nền phải báo conflict
    Note over Author,Catalog: Admin cross-owner chỉ Hide/Delete, không Show truyện người khác bị khóa
```


## 02-delete-one

[Nguồn Mermaid](02-delete-one.mmd) · [SVG](02-delete-one.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Operator as Author hoặc Admin theo policy riêng
    participant UI as Manage story
    participant API as API và kiểm quyền
    participant Delete as Work deletion service
    participant DB as PostgreSQL và cleanup jobs
    participant Worker as Media cleanup worker
    Operator->>UI: Delete và xác nhận một lần
    UI->>API: DELETE works/workId với tên hiện tại và expectedVersion
    API->>Delete: deleteOne principal và input
    Delete->>DB: BEGIN, khóa user, work, chapter và assets theo thứ tự
    alt Quyền, tên, lock hoặc version không đạt
        Delete->>DB: ROLLBACK
        API-->>UI: Lỗi, giữ trang và không báo đã xóa
    else Tất cả đạt
        Delete->>DB: Ghi cleanup manifests đúng object versions và chặn attach mới
        Delete->>DB: Xóa schedules, imports, revisions, receipts, joins và các tham chiếu liên quan
        Delete->>DB: Retire exclusive media rows qua cleanup manifest, DELETE work vật lý
        Delete->>DB: COMMIT dữ liệu và công việc dọn ảnh cùng nhau
        API-->>UI: 200 với deletedIds sau commit
        UI-->>Operator: Về My stories, báo xóa thành công
        Worker->>DB: Claim cleanup job không cần work còn tồn tại
        Worker->>Worker: Xóa exact source và verified versions không còn dùng
        Worker->>DB: Hoàn tất hoặc lưu retry khi object storage lỗi
    end
    Note over UI,Worker: Không có Undo, không đợi S3 mới báo thành công
    Note over API,DB: Mất phản hồi sau commit cần đối soát, không được tạo lại truyện
```


## 03-delete-selection

[Nguồn Mermaid](03-delete-selection.mmd) · [SVG](03-delete-selection.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as My stories
    participant API as Batch delete API
    participant Delete as Work deletion service
    participant DB as PostgreSQL
    Author->>UI: Chọn các truyện rồi xác nhận xóa
    Note over Author,UI: Giữ chọn qua search và page, không gửi khi chọn 0
    UI->>API: POST works/deletions với items và Idempotency-Key
    API->>Delete: deleteSelected principal và toàn bộ lựa chọn
    Delete->>DB: BEGIN, khóa user rồi các work theo UUID tăng dần
    Delete->>DB: Kiểm tất cả owner, lock, title và expectedVersion
    alt Một item không đạt hoặc quá giới hạn request
        Delete->>DB: ROLLBACK toàn bộ
        API-->>UI: Lỗi nhóm, không xóa phần còn lại
        UI->>UI: Giữ lựa chọn
    else Tất cả đạt
        Delete->>DB: Ghi manifests dọn tệp, xóa mọi dữ liệu nhóm theo thứ tự FK
        Delete->>DB: Ghi receipt không chứa nội dung truyện và COMMIT
        API-->>UI: 200 deletedIds cho cả nhóm
        UI->>UI: Bỏ lựa chọn, cập nhật danh sách
    end
    Note over API,DB: Không gọi nhiều DELETE độc lập, replay cùng key không xóa lần hai
```
