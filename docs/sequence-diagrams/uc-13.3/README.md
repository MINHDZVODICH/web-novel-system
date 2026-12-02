# UC13.3 — Đọc Rules và Privacy từ database

Trạng thái: luồng server đã triển khai; không yêu cầu đăng nhập. Căn cứ: [use case](../../use-case/13.3.xem-rules-va-privacy.md), [OpenAPI](../../openapi.yaml). API base `/api/v1`. Chính sách author-terms dùng chung service nhưng không đổi luồng author acceptance.

![Sequence diagram](01-read-policy.svg)

```mermaid
sequenceDiagram
    actor Reader as Guest / Reader / Author / Admin
    participant UI as Rules / Privacy page
    participant API as PoliciesController
    participant Service as PoliciesService
    participant DB as PostgreSQL
    Reader->>UI: Open /rules or /privacy
    UI->>UI: Loading, clear previous content
    UI->>API: GET /api/v1/policies/{slug} (no-store)
    API->>Service: getDocument(slug)
    alt Unsupported slug
        Service-->>API: POLICY_404
        API-->>UI: 404 error envelope
    else Supported slug
        Service->>DB: Read current document
        DB-->>Service: version + blocks + updatedAt, or failure
        Service->>Service: Validate allowlist and limits
        alt Valid document
            Service-->>API: PolicyDocument
            API-->>UI: 200 envelope, Cache-Control no-store
            UI-->>Reader: Escaped policy text
        else Missing / malformed / database unavailable
            Service-->>API: POLICY_503 (neutral message)
            API-->>UI: 503 error envelope, no-store
            UI-->>Reader: Unable to load this policy. Please try again. + Retry
            Reader->>UI: Retry
            UI->>API: GET same slug again
        end
    end
    Note over UI,Reader: Network or invalid response: error + Retry, no fallback
    Note over UI: Abort / ignore stale requests on navigation
    Note over UI,DB: Open page retains loaded document, no polling or live replacement
    Reader->>UI: Reload, reopen, or browser Back / Forward
    Note over UI: Persisted pageshow clears stale state and reloads policy
    UI->>API: New GET for current database version
    Note over Service,DB: GET never creates revisions, acceptances or notifications
```

Nguồn Mermaid: [01-read-policy.mmd](01-read-policy.mmd). Render từ backend: `node scripts/render-uc133-diagrams.mjs`. Trạng thái ứng dụng được đọc qua PoliciesService/Prisma, không có browser truy cập DB trực tiếp. Seed là lệnh vận hành riêng, không chạy trong GET. Admin publication/notification ngoài phạm vi.
