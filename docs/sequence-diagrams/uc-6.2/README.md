# UC6.2 — Published reading, activity và history

Frontend local chưa nối API; sơ đồ mô tả hợp đồng backend đã triển khai. Settings và công cụ trình duyệt giữ ở UI.

## 01-load-published-chapter

![Sơ đồ](01-load-published-chapter.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Reader
    participant UI
    participant API as Public chapter API
    participant Chapters as ChapterReadService
    participant DB as PostgreSQL
    participant Media as Media port
    Reader->>UI: Mở chương theo ID hoặc số chương
    UI->>API: GET work/chapter, contentMode
    API->>Chapters: Đọc published snapshot
    Chapters->>DB: REPEATABLE READ: public work, number resolve, revision, neighbors
    DB-->>Chapters: Snapshot text hoặc ordered asset IDs
    alt Không public hoặc không có chương
        API-->>UI: 404, không trả working copy
    else Snapshot hợp lệ
        opt Comic
            Chapters->>Media: URL verified pages có hạn, ngoài transaction
            Media-->>Chapters: URLs theo thứ tự published
        end
        Chapters->>DB: Kiểm public và contentMode mới nhất
        API-->>UI: 200 published content, previous/next, no-store
    end
    Note over API,DB: GET không tạo Guest, view hoặc<br/>history. Preview không xin<br/>ticket.
```

## 02-progress-and-bookmark

![Sơ đồ](02-progress-and-bookmark.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Reader
    participant UI as Reader client
    participant API as Reading / Library API
    participant Service as Reading / History / Library
    participant DB as PostgreSQL
    Note over UI,API: Hợp đồng backend, frontend<br/>local chưa nối API
    UI->>API: POST ticket (workId, chapterId, contentMode)
    API->>Service: Resolve session hoặc Guest cookie
    Service->>DB: Khóa work/chapter, kiểm public, quota, lưu hash ticket
    DB-->>UI: Ticket, expiresAt, minimumViewAgeMs
    UI->>API: POST events (ticket, UUID, kind, endVisible)
    Service->>DB: Kiểm actor/current public, receipt, tuổi server, quota
    alt Chưa đủ tuổi
        API-->>UI: 200 too_early và retryAfterMs
    else Vượt quota
        API-->>UI: 429 và Retry-After, vẫn đọc nội dung
    else Sự kiện hợp lệ hoặc đáng ngờ
        Service->>DB: Unique actor/chapter/ngày UTC/kind, receipt
        opt Eligible lần đầu
            Service->>DB: Cùng transaction tăng view/minute bucket/daily achievement
        end
        API-->>UI: counted / duplicate / quarantined
    end
    opt Member lưu tiến độ độc lập
        UI->>API: PUT me/history/workId (chapterId, percent, UUID)
        Service->>DB: Session, public, GREATEST progress, cursor, receipt
        API-->>UI: HistoryEntry, percent 100 không tạo thành tích
    end
    opt Member bookmark hoặc rating
        UI->>API: PUT/DELETE bookmark hoặc PUT rating, expectedVersion
        Service->>DB: Public/state/version, bookmark count và dirty generation
        API-->>UI: LibraryState hoặc 409
    end
```

## 03-navigation-and-tools

![Sơ đồ](03-navigation-and-tools.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Reader
    participant UI as Reader frontend
    participant API as Chapter / Reading API
    participant DB as PostgreSQL
    Reader->>UI: Previous / Next / chọn chương
    UI->>API: GET chương bằng stable ID hoặc number URL
    API->>DB: Published revision và hàng xóm, kiểm public
    API-->>UI: Chương hợp lệ hoặc 404
    UI->>UI: Giữ Settings, render nội dung mới
    opt Đã hiển thị nội dung
        UI->>API: Xin ticket mới cho chương đang đọc
    end
    Reader->>UI: Settings / Listen / Fullscreen / Continuous scroll
    UI->>UI: Xử lý khả năng trình duyệt, lỗi tương ứng nếu không hỗ trợ
    Note over UI,API: UI local chưa nối Reading API.<br/>Settings thuộc UC12.2.
    Note over API,DB: Admin duyệt quarantine riêng,<br/>cleanup không xóa total/daily<br/>achievement.
```
