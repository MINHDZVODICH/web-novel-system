# UC14.2 Xem thống kê truyện — sequence diagram

**Trạng thái:** backend đã triển khai, frontend Statistics hiện còn local và chưa nối endpoint. UI trên sơ đồ là luồng tích hợp đích, không phải bằng chứng đã kiểm thử browser/AWS.

**Route giao diện:** `/author/works/[id]/stats`. **API:** `GET /api/v1/works/{workId}/statistics`.

**Căn cứ:** [use case](../../use-case/14.2.xem-thong-ke-truyen.md), [thiết kế đã duyệt](../../superpowers/specs/2026-11-12-uc142-owned-work-statistics-design.md), [OpenAPI](../../openapi.yaml).

## Hợp đồng và cách đọc

Một GET trả title, medium và WorkStatistics; không gọi manuscript để lấy tên. SessionGuard và Author read access dùng phiên server; chỉ owner, không cấp quyền đọc truyện người khác cho Admin. Draft/Hidden/locked và write-ban còn quyền đọc vẫn được xem.

Counts và metadata đọc trong transaction REPEATABLE READ, READ ONLY, không khóa ghi Save/Publish. Novel tính UTF-16 của body bản đã Save; Comic đếm vị trí page slots của working revision có asset ready, cộng verified sizeBytes. Ảnh đang tải/lỗi/trống không tính, chuyển ready được tính khi GET tiếp. Cùng asset tại hai vị trí tính hai trang; không đếm trùng historical/published/scheduled revisions. Đây không phải hóa đơn storage.

Response discriminated theo medium: Novel có manuscriptCharacters và null pages/bytes; Comic có null characters, số trang nguyên và bytes decimal string. Counts/pages/characters phải là safe JSON integers. Published có thể giao Draft/Scheduled, không cộng các nhóm để suy ra total. Lịch queued/blocked/retry được tính theo current scheduled pointer; done/cancelled không tính. No-store, không poll/subscribe; không thay Updated, version hoặc hoạt động đọc.

## Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Author
    participant UI as Statistics UI
    participant API as Controller / SessionGuard
    participant Access as Author read access
    participant Service as WorkStatisticsService
    participant DB as PostgreSQL
    Author->>UI: Open Statistics for owned story
    UI->>API: GET /works/{workId}/statistics + access token
    API->>API: Verify session and UUID
    alt Invalid session or UUID
        API-->>UI: 401 or 400, no statistics
    else Valid request
        API->>Service: get(principal, workId)
        Service->>Access: assertAllowed(principal)
        alt No Author read access
            Access-->>API: 403 Author access is required.
            API-->>UI: 403, clear private data
        else Read access allowed
            Access-->>Service: Allowed, including write-ban
            Service->>DB: BEGIN REPEATABLE READ, READ ONLY
            Service->>DB: Find owner work, including locked
            alt Missing, deleted or foreign work
                DB-->>Service: No owned work
                Service->>DB: ROLLBACK
                Service-->>API: 404 Story not found.
                API-->>UI: 404, no title or counts
            else Owned work exists
                DB-->>Service: Title and medium from snapshot
                Service->>DB: Count chapters and current revision states
                Note over Service,DB: Published may overlap Draft or Scheduled, Scheduled has priority over Draft
                alt Novel
                    Service->>DB: Sum saved working bodies in UTF-16 units
                else Comic
                    Service->>DB: Count saved ready page positions and verified bytes
                    Note over Service,DB: Exclude cover, ZIP, unsaved uploads and historical revisions
                end
                DB-->>Service: Aggregates from same snapshot
                alt Database or invariant error
                    Service->>DB: ROLLBACK
                    Service-->>API: Safe generic service error
                    API-->>UI: 503, never substitute zero
                else Valid aggregate
                    Service->>DB: COMMIT read-only transaction
                    Service-->>API: WorkStatistics with title and medium
                    API-->>UI: 200 success envelope, Cache-Control no-store
                    UI-->>Author: Chapter counts and applicable content totals
                    Note over UI,Author: Empty totals are zero, no live update, reload reads a new snapshot
                end
            end
        end
    end
    opt Back to novel
        Author->>UI: Click Back to novel
        UI-->>Author: Navigate /author/works/[id]
    end
```

## Nhánh và lỗi

| Trường hợp | Phản hồi |
| --- | --- |
| Phiên thiếu/hết hạn/thu hồi | 401 theo auth hiện hữu; khi nối UI, Log in giữ next nội bộ và bỏ dữ liệu phiên cũ. |
| Không có Author read access | 403 AUTHOR_403, Author access is required. |
| UUID sai | 400 VALIDATION_400, Invalid story identifier. |
| Work thiếu/đã xóa/khác owner | 404 WORK_404, Story not found., không rò title/count. |
| Work chưa có chương | 200 và các tổng áp dụng bằng0. |
| DB lỗi/invariant ảnh/số vượt safe range | 503 generic, The service is currently unavailable.; log an toàn, không body/storage keys. |
| Đổi account/work khi response đang chạy | UI tích hợp phải bỏ response thuộc ngữ cảnh cũ. |
| Save/Publish/delete đồng thời | Response là một snapshot hợp lệ; GET tiếp theo thấy dữ liệu mới hoặc404. |
| Back to novel | Đi về `/author/works/[id]` cố định; không hứa quyền sửa locked. |

Source `.mmd` và Mermaid block trùng nhau; SVG là artifact render. Kiểm render không thay thế kiểm thử HTTP/PostgreSQL.
