# UC3.2 — Cập nhật trạng thái

**Tình trạng:** Backend đã triển khai và có kiểm thử tích hợp; giao diện Author chưa nối API. Xem [báo cáo triển khai](../../superpowers/implementation/2026-11-12-uc3-backend-status.md).

**Căn cứ:** [use case](../../use-case/3.2.cap-nhat-trang-thai-truyen.md), [thiết kế](../../superpowers/specs/2026-11-11-uc32-publication-status-design.md), [hồ sơ chuẩn bị và kiểm thử](../../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).

Nguồn nghiệp vụ là bộ `khiem` và các quyết định đã duyệt; không dùng các mô tả UC3.x cũ của main để ghi đè. Novel/Comic dùng chung quyền, trạng thái, version và transaction; chỉ payload chapter text/pages khác nhau. API trong sơ đồ dùng prefix `/api/v1`. OpenAPI đã đồng bộ cho các API thuộc UC này; sơ đồ không thay thế kiểm thử giao diện.

Khóa ghi: user → work UUID tăng dần → chapter UUID tăng dần → media assets → references/receipt; không giữ khóa claim job trong lúc chờ khóa work. Giữ snapshot theo nguồn đang chọn. 401 có thể refresh theo cơ chế phiên; 403/404 không lặp refresh; 409 giữ form để đối soát, không ghi đè. Thành công chỉ sau commit, mất phản hồi không chứng minh rollback. Preview là dữ liệu UI tạm, không phải nguồn phân quyền. Media URL đã cấp có TTL, không thể thu hồi bytes người đọc đã tải.

## 01-change-status

[Nguồn Mermaid](01-change-status.mmd) · [SVG](01-change-status.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Author as Tác giả
    participant UI as Details
    participant API as API và Session Guard
    participant Users as Users preferences
    participant Service as PublicationStatusService
    participant DB as PostgreSQL
    Author->>UI: Change status
    UI->>API: GET me/preferences/publication-status-warnings
    API->>Users: get current account preferences
    Users->>DB: Kiểm phiên và đọc lựa chọn theo user
    DB-->>Users: Preferences của user
    Users-->>API: Dữ liệu lựa chọn
    API-->>UI: Completed và Hiatus đã bỏ cảnh báo hay chưa
    Author->>UI: Chọn trạng thái rồi Confirm
    opt Completed hoặc Hiatus chưa bỏ cảnh báo
        UI-->>Author: Cảnh báo, Back, Confirm và bỏ cảnh báo lần sau
        Author->>UI: Confirm
    end
    UI->>API: PATCH works/workId/publication-status với status và expectedVersion
    API->>Service: changeStatus principal và input
    Service->>DB: BEGIN, khóa user rồi work, kiểm quyền và version
    alt Không có quyền hoặc work không còn khả dụng
        Service->>DB: ROLLBACK
        API-->>UI: 401 hoặc 403 hoặc 404
    else Version cũ hoặc chưa có chương đăng
        Service->>DB: ROLLBACK
        API-->>UI: 409, giữ lựa chọn
    else Chọn Completed và có lịch active cho chương chưa từng đăng
        Service->>DB: ROLLBACK, không hủy lịch
        API-->>UI: 409, yêu cầu hủy lịch trước
    else Trạng thái hiện tại
        Service->>DB: COMMIT không thay Updated hoặc version
        API-->>UI: 200 trạng thái hiện tại
    else Có thể đổi
        Service->>DB: UPDATE status, updatedAt, version, audit và COMMIT
        API-->>UI: 200 OwnedWork mới
        UI->>UI: Cập nhật status, giữ metadata dirty và kiểm xung đột
        opt Chọn bỏ cảnh báo lần sau
            UI->>API: PUT me/preferences/publication-status-warnings/status
            API->>Users: set dismissed cho user hiện tại
            Users->>DB: Lưu lựa chọn theo tài khoản
            alt Lưu được
                API-->>UI: 200 preferences
            else Lưu preference lỗi
                API-->>UI: Báo lỗi riêng, status đã commit vẫn giữ
            end
        end
    end
    Note over Service,DB: Cùng quy tắc cho Novel và Comic, không thay visibility hoặc chapter revisions
```
