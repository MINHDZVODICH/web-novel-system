# UC3.5 — Quản lý chi tiết truyện

**Tình trạng:** Backend đã triển khai và có kiểm thử tích hợp; giao diện Author chưa nối API. Xem [báo cáo triển khai](../../superpowers/implementation/2026-11-12-uc3-backend-status.md).

**Căn cứ:** [use case](../../use-case/3.5.quan-ly-chi-tiet-truyen.md), [thiết kế](../../superpowers/specs/2026-11-11-uc35-work-details-design.md), [hồ sơ chuẩn bị và kiểm thử](../../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).

Nguồn nghiệp vụ là bộ `khiem` và các quyết định đã duyệt; không dùng các mô tả UC3.x cũ của main để ghi đè. Novel/Comic dùng chung quyền, trạng thái, version và transaction; chỉ payload chapter text/pages khác nhau. API trong sơ đồ dùng prefix `/api/v1`. OpenAPI đã đồng bộ cho các API thuộc UC này; sơ đồ không thay thế kiểm thử giao diện.

Khóa ghi: user → work UUID tăng dần → chapter UUID tăng dần → media assets → references/receipt; không giữ khóa claim job trong lúc chờ khóa work. Giữ snapshot theo nguồn đang chọn. 401 có thể refresh theo cơ chế phiên; 403/404 không lặp refresh; 409 giữ form để đối soát, không ghi đè. Thành công chỉ sau commit, mất phản hồi không chứng minh rollback. Preview là dữ liệu UI tạm, không phải nguồn phân quyền. Media URL đã cấp có TTL, không thể thu hồi bytes người đọc đã tải.

## 01-save-details

[Nguồn Mermaid](01-save-details.mmd) · [SVG](01-save-details.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Details
    participant API as API và Session Guard
    participant Catalog as WorkDetailsService
    participant Media as Media ports
    participant DB as PostgreSQL
    UI->>API: GET works/workId/manuscript
    API-->>UI: OwnedWork và version
    Author->>UI: Sửa title, synopsis, cover, genres và warnings
    Author->>UI: Save
    UI->>UI: Kiểm toàn bộ form
    opt Chọn bìa mới
        UI->>Media: Upload và xác minh bìa như UC3.1
        Media-->>UI: coverId ready hoặc lỗi ảnh
    end
    UI->>API: PATCH works/workId với metadata và expectedVersion
    API->>Catalog: updateDetails principal và payload
    Catalog->>DB: BEGIN, khóa user rồi work, kiểm owner, lock, version
    alt Quyền hoặc version không đạt
        Catalog->>DB: ROLLBACK
        API-->>UI: 401,403,404 hoặc409, giữ form
    else Được sửa
        Catalog->>Media: lockReadyCover với owner và coverId
        Catalog->>DB: Kiểm metadata sau merge và taxonomy
        alt Có dữ liệu không hợp lệ
            Catalog->>DB: ROLLBACK cả metadata và genres
            API-->>UI: Lỗi từng trường
        else Hợp lệ
            Catalog->>DB: Lưu metadata, genres, warnings và effective rating
            Catalog->>DB: Cập nhật reference bìa, version, Updated và COMMIT
            API-->>UI: 200 OwnedWork mới
            UI-->>Author: Saved tại Details
        end
    end
    Note over Catalog,DB: Giữ medium/type, slug, status, visibility và chapter revisions
    Note over API,DB: GET public sau commit thấy metadata mới, không cần cùng phiên đăng nhập
    Note over Media,DB: PATCH lỗi giữ bìa cũ, bìa mới không gắn được sẽ được GC dọn
```


## 02-preview-and-independent-actions

[Nguồn Mermaid](02-preview-and-independent-actions.mmd) · [SVG](02-preview-and-independent-actions.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant Form as Details đang sửa
    participant Store as Snapshot UI theo user và session family
    participant Preview as Tab preview
    participant API as Owned API
    Author->>Form: Preview
    Form->>Store: Snapshot metadata và cover local, token, TTL30min
    alt Popup hoặc storage lỗi
        Form-->>Author: Báo lỗi và giữ form
    else Tab được mở
        Preview->>API: Kiểm phiên, owner và work còn khả dụng
        API-->>Preview: Quyền và published chapter summaries
        Preview->>Store: Đọc snapshot đúng user và family
        alt Snapshot thiếu, hết hạn hoặc sai tài khoản
            Preview-->>Author: Preview unavailable
        else Hợp lệ
            Preview-->>Author: Metadata chưa Save và các published summaries
            Note over Preview,API: Khóa đọc chapter, bình luận, bookmark, rating, history và mọi mutation
            Author->>Preview: Lightbox ảnh hoặc Close preview
            Preview->>Preview: Đóng ảnh hoặc tab, không Save
        end
    end
    opt Action status hoặc visibility khi form dirty
        Author->>Form: Thực hiện Action độc lập
        Form->>API: Gửi action và expectedVersion, không gửi metadata dirty
        API-->>Form: OwnedWork có version mới
        alt Metadata nền vẫn khớp
            Form->>Form: Giữ bản sửa, cập nhật base version
        else Phiên khác đã đổi metadata
            Form-->>Author: Báo conflict, không âm thầm ghi đè với version mới
        end
    end
```
