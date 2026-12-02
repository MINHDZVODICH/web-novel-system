# UC6.1 — Public discovery

Các sơ đồ mô tả hợp đồng backend, frontend local chưa nối API.

## 01-header-search

![Sơ đồ](01-header-search.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Header Search
    participant API as Discovery API
    participant Service as DiscoveryService
    participant DB as PostgreSQL
    participant Media as Media port
    User->>UI: Nhập tiêu đề
    UI->>API: GET works/suggestions q và contentMode
    API->>Service: Validate query strict
    alt q rỗng
        API-->>UI: 200 danh sách rỗng
    else q hợp lệ
        Service->>DB: RR snapshot, literal ILIKE, public và safe/all, limit 8
        DB-->>Service: Public columns, metrics, owner public counts, taxonomies
        Service->>Media: URL bìa có hạn ngoài transaction
        Media-->>Service: URLs hoặc null nếu ký lỗi
        Service->>DB: Kiểm public mới nhất
        Service-->>API: Chỉ public whitelist
        API-->>UI: 200 hoặc 503 nếu truy vấn lỗi
    end
    User->>UI: Chọn kết quả
    UI->>API: GET catalog/works/medium/slug và contentMode
    API-->>UI: Public story hoặc 404
    Note over UI,API: Frontend hiện chưa nối API,<br/>cần adapter cho URL filters.
```

## 02-discover-and-filter

![Sơ đồ](02-discover-and-filter.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Discovery / Home
    participant API as Public API
    participant Service as Discovery / Home service
    participant DB as PostgreSQL
    participant Media as Media port
    User->>UI: Chọn filter hoặc sort, tải thêm
    UI->>API: GET works (filters, page, limit, seed)
    API->>Service: Strict DTO, seed UUID khi random chưa có
    alt Filter không hợp lệ
        API-->>UI: 400
    else Hợp lệ
        Service->>DB: RR snapshot, public và published EXISTS trước count/page
        Note over Service,DB: AND genres/tags, OR<br/>type/status, year và published<br/>count
        Note over Service,DB: View tổng, bucket 7 ngày,<br/>rating snapshot, public<br/>timestamps
        DB-->>Service: IDs theo sort và title/ID tie-break, public sources
        Service->>Media: Chuẩn bị bìa cho các ID khác nhau
        Media-->>Service: URL hoặc null
        Service->>DB: Kiểm lại public sau signing
        API-->>UI: Items và meta (total/page/limit/seed/asOf) hoặc 503
    end
    opt Home
        UI->>API: GET home medium và contentMode
        Service->>DB: Cùng snapshot/cutoff, 5 sort, cap 12 mỗi kệ
        Service->>Media: Bìa một lần cho mỗi work
        Service->>DB: Kiểm public trước trả
        API-->>UI: 5 kệ, rỗng nếu không có dữ liệu
    end
    Note over UI,API: Không JSON fallback, frontend<br/>local chưa nối API.
```
