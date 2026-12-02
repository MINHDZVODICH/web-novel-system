# Chikari frontend

Next.js frontend with a local reader account and Author Studio. This is a browser-local preview: accounts, manuscripts and published chapters do not sync across devices. Use test credentials.

## Run

Node.js 22 is recorded in `.nvmrc` (Next.js requires at least 20.9).

```bash
cd frontend
npm ci
npm run dev
```

If Node 18 is still the system default, use `npx --yes --package=node@22 -c 'npm run dev'` instead. Open http://127.0.0.1:3001.

Existing demo login: **DemoReader / Demo123!**. `/signup` also creates separate local reader accounts. Registration does not grant admin privileges or send verification email.

## Try Author Studio

1. Log in, open **Account → Author Studio** (or `/author`), then **Enable Author Studio**. Reader features remain available.
2. Start with **Load example draft**, or **Create novel**. A cover upload needs JPG/PNG up to 5 MB. Actual browser storage capacity may be lower.
3. Create the novel through Information → Content → Publication. Creation saves a draft and opens the chapter editor; it does not publish immediately.
4. Give the chapter a unique title and number, write at least 300 characters, confirm the guidelines, then publish. Follow **Read published chapter** to open the existing Chikari reader with your actual text.
5. Public novels with published chapters appear in `/novels` under **From local authors** and `/search?medium=novel`. Private/hidden novels are available only to their owner in the app. Guests may read public novels on this same browser.
6. Use **Manage novel** to edit metadata, save genres independently, review chapters, change status, hide/restore, or delete with an exact-title confirmation. Status and visibility actions now use three steps with a final confirmation.

### Routes and implementation

| Route | Purpose | Source |
|---|---|---|
| `/author` | Enable author access and manage library | `components/author/studio.tsx` |
| `/author/new` | Three-step novel creation | `components/author/create-novel.tsx` |
| `/author/works/[id]` | Chapters, details, genres, status, visibility, deletion | `components/author/manage-novel.tsx` |
| `/author/works/[id]/write` | New chapter / resume draft | `components/author/chapter-editor.tsx` |
| `/author/works/[id]/write/[chapterId]` | Edit a saved chapter | same editor |
| `/novels/local-[id]` | Local novel detail | `components/author/local-novel.tsx` |
| `/novels/local-[id]/[number]` | Read actual local chapter | same adapter + `components/public/reader.tsx` |

State and ownership checks: `components/author/author-store.tsx`. Local account registry/session: `lib/local-account.ts`. Manuscript styling: `app/author/studio.css`.

## Coverage of author use cases

- **3.1:** Information → Content → Publication; validations and a live requirements checklist; duplicate-title badge; Save draft stays on the form and updates the same draft with a saved time. Continue setup resumes it. Creating a novel saves its opening chapter as a draft and opens that exact chapter with a creation confirmation. The local workspace limit is currently 50 draft novels; the use-case document does not prescribe a numeric limit.
- **3.2:** Choose novel → Choose status → Confirm in the existing dialog; Back retains selections without saving. Completion requires a published final chapter. Save returns to the library with a success message and a local statistics link.
- **3.3:** Choose novel → Choose hide/restore/delete → Confirm. Only public novels can be hidden. Permanent deletion requires the exact title and acknowledgment, cleans related member/guest bookmarks, history, read marks, lists, comments/reviews, votes, saved references, reports, clubs and notifications, and returns to the library. Multi-record write failures attempt to roll back completed writes; Web Storage is not a cross-tab ACID database.
- **3.4:** Search/filter/page through owned novels; Write new chapter always starts a new chapter, while Continue draft/Edit opens a specific saved chapter. Save draft retains the current editor step. Publication/scheduling/pending review returns to Choose novel and updates Recent chapters. Completed and locked novels block posting; hiatus does not add a restriction absent from the use case. The follower checkbox creates in-app alerts for following accounts on this browser, respecting their New Chapters preference.
- **3.5:** A separate Genres tab saves 1–3 genres without requiring unrelated draft metadata. Clear all, preview, validation and a requirements checklist are included.

`/author/preview` contains clearly labeled, local-only controls for simulating a review lock and setting review terms on your own novels. The default artificial test marker is `[review]`. Matching chapter content is stored as Pending review, not published, with a statistics link. These controls do not grant administrator privileges or claim remote moderation.

`/author/works/[id]/stats` shows actual local chapter/content counts. It does not invent reader traffic analytics.

Remaining backend limits: real authentication/authorization, remote moderation, email/push delivery, automatic timed publication, cross-device storage. Schedules require manual publication. Temporary review locks and pending states are simulated locally. Public reading uses application guards, not server authentication; unavailable local IDs display an in-app unavailable state rather than server HTTP 404.

The optional example manuscript is synthetic demonstration content and reuses an existing catalog cover. No new production artwork was generated. Authored chapter text is rendered as text, not injected HTML.

## Verify

```bash
npm run typecheck
npm run build
npm test -- tests/author-studio.spec.ts tests/author-use-cases.spec.ts
npm test
```

Playwright runs desktop and mobile projects and starts the dev server automatically. It uses installed Google Chrome by default. For another Chromium executable:

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/microsoft/msedge/msedge npm test
```

Use Node 22 for these commands as above. `tests/author-studio.spec.ts` covers registration/ownership, creating and publishing a novel, private access, status safeguards, hiding/restoring, deletion, schedule validation, duplicate chapters and corrupt/full storage. Screenshots are written to `.impeccable/review/`; traces and diagnostics to `test-results/` on failure. Tests use isolated browser contexts and do not change the user's normal browser storage.

The use-case flow regression suite is `tests/author-use-cases.spec.ts`; it covers in-place draft saving/resume, distinct new/draft chapters, three-step status confirmation, cross-account deletion, independent genres, local follower alerts, review locks/pending publication and rollback on storage failure.


Verification on 2026-10-19 (Node 22, Edge Chromium): TypeScript and production build passed. The affected author/use-case/account/member-boundary suites verified 40 distinct desktop/mobile cases: 39 passed initially; the remaining case reloaded before client navigation completed. Waiting for the edit URL fixed that test synchronization. All 6 affected schedule/deletion/rollback checks passed on rerun, including preservation of unrelated comment votes.

## Tài khoản demo quản trị

Đăng nhập tại `/login` bằng **Admin** hoặc **admin@local.test**, mật khẩu **AdminDemo2026!**. Sau đăng nhập, tài khoản mở `/admin/users`; menu tài khoản có mục **Admin dashboard**.

Tài khoản này chỉ dùng cho bản demo frontend, có thông tin đăng nhập cố định và dữ liệu trình duyệt riêng với DemoReader. Kiểm tra vai trò ở frontend chỉ điều khiển giao diện; khi có backend, phải xác thực và kiểm tra quyền quản trị ở server.

Trong dashboard, **Feedback** hiển thị nội dung phản hồi, bộ lọc, trạng thái xử lý và ghi chú nội bộ ngay tại chỗ. Danh sách lấy từ snapshot cộng đồng và bài phản hồi của các tài khoản local. **Policy** hiển thị Rules/Privacy, cho sửa nội dung, lưu, hủy và khôi phục bản gốc; bản lưu cũng xuất hiện ở trang chính sách công khai trên cùng trình duyệt. Trạng thái/ghi chú và chính sách chỉ lưu trong `localStorage`, chưa đồng bộ server hay gửi phản hồi cho người dùng.

**Contact** tại `/admin/contact` nhận tin nhắn được gửi từ form `/contact`, bao gồm tên/email/tiêu đề tùy chọn, nội dung và thời điểm gửi. Admin xem nội dung tại chỗ, tìm/lọc, đổi trạng thái New/In Progress/Dismissed/Resolved và lưu ghi chú nội bộ. Hộp thư cập nhật khi có tin mới từ tab khác trên cùng trình duyệt, giữ bản nháp đang xử lý và báo lỗi nếu không lưu được. Dữ liệu chỉ lưu cục bộ; không gửi email hoặc đồng bộ giữa các thiết bị.

## Nội dung đã dựng

- **AI Story Advisor (Tư vấn truyện):** Nút nổi `Find a story` hỗ trợ tìm kiếm và gợi ý tiểu thuyết từ thư viện local 100 truyện (`frontend/data/public/chikari/chikari-novels.json`), kết nối AI Engine qua OpenCode Docker cục bộ (OpenAI GPT-6 Luna). Phân tích nhu cầu, lọc ứng viên trên trình duyệt, trả thẻ kết quả kèm bằng chứng xác minh từ metadata nguồn qua SSE stream độc lập với dịch thuật. Giới hạn tối đa 5 thẻ/lượt, 30 ứng viên, 2.000 ký tự input và 90 giây timeout.
- Trang chủ đầy đủ 11 khu vực: Trending, Most Bookmarked, General Chat, khối tạo tài khoản, Popular, Top Rated, Complete & Bingeable, Latest Lists, Recently Updated, Recently Added, Popular Lists.
- Màu Kasumi, font Inter lưu cục bộ, chiều rộng nội dung 1120px, 6 cột desktop, 4 cột tablet, kệ cuộn ngang trên điện thoại, menu và thanh điều hướng dưới.
- Tìm nhanh bằng `Ctrl+K` / `⌘K` cho truyện và người dùng; tìm kiếm comics/novels với bộ chọn thể loại, tag, loại truyện, trạng thái xuất bản, năm và số chương tối thiểu. Có kết quả rỗng và xếp hạng snapshot.
- Bookmark và lựa chọn loại truyện lưu bằng `localStorage`; danh sách bookmark có thể xem và xóa trên điện thoại.
- Trang chủ tiểu thuyết, chi tiết truyện/tiểu thuyết, review và trang review riêng; trang tác giả.
- Hai reader với chapter picker, settings, font/cỡ chữ/giãn dòng, độ rộng/gap ảnh, màu nền/chữ, bình luận, progress, auto-scroll, đọc liên tục, TTS của trình duyệt và lưu lịch sử. Có hai chương mẫu cho mỗi medium; reader tiểu thuyết dùng văn bản minh họa nguyên bản, không phát hành lại toàn văn chương đã fetch.
- Community feed, board, post, chat snapshot; danh sách và chi tiết list; leaderboard với ba bảng xếp hạng; hồ sơ công khai cùng followers/following/lists/saved-lists.
- Đăng nhập/đăng ký, quên mật khẩu, contact, request, rules và privacy. Form kiểm tra dữ liệu cục bộ và phản hồi rõ khi cần backend.
- Tùy chọn medium/loại truyện/rating, loại trừ genre/tag, ẩn và sắp xếp các khu vực trang chủ; lưu trên thiết bị.
- Hộp thoại hỗ trợ Escape/focus, bộ lọc dùng phím mũi tên, ảnh có mô tả, hỗ trợ giảm chuyển động.

## Phạm vi dữ liệu

Dữ liệu, ảnh, font là snapshot khảo sát ngày **17/10/2026 (Asia/Bangkok)**. Trang local không cần gọi API chikari khi tải giao diện. Catalog mở rộng có **293 đầu truyện, 523 hồ sơ cơ bản và 62 list**. The Boxer và Lord of the Mysteries có chi tiết/review/chapter metadata; các title khác hiển thị dữ liệu thực có và trạng thái thiếu dữ liệu rõ ràng.

Bookmark, đánh dấu chương đã đọc, lịch sử đọc, saved list và preferences lưu trên trình duyệt. Chat/feed là snapshot. Đăng nhập, OAuth, email reset, gửi contact/request/post, bình chọn và follow/block/report chưa kết nối backend; không gửi dữ liệu hay mật khẩu tới chikari. List like là trạng thái minh họa cục bộ. Những thứ tự người theo dõi không có timestamp nguồn được vô hiệu hóa.

Các trang tài khoản/staff và link cần token không thuộc phạm vi công khai đã dựng. Đường dẫn `/notifications` chuyển tới đăng nhập như bản gốc; `/profile/bookmarks` vẫn là tiện ích bookmark trên thiết bị.

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `app/` | Các route Next.js App Router, layout và CSS |
| `components/` | Header, hộp thoại, card, kệ truyện, tìm kiếm, auth và chi tiết |
| `components/public/` | Reader, cộng đồng, danh sách, hồ sơ công khai, form, search và preferences mở rộng |
| `lib/catalog.ts` | Kiểu dữ liệu, catalog và điều hướng |
| `lib/public-data.ts`, `lib/history.ts` | Snapshot có kiểu dữ liệu và trạng thái lưu trên thiết bị |
| `data/` | Snapshot catalog, các khoảng xếp hạng, chi tiết và chương The Boxer |
| `data/public/` | Dữ liệu chuẩn hóa từ lượt fetch mở rộng, reader mẫu và policy text |
| `../storage/public/assets/` | Ảnh bìa, avatar, banner, font và favicon cục bộ |
| `research/` | Evidence REA, script trình duyệt đã xuất, DOM, nguồn ảnh, ảnh đối chiếu |
| `tests/` | Kiểm thử tương tác và responsive bằng Playwright |

Xem [báo cáo dịch ngược](research/FINDINGS.md) và [nguồn tài nguyên](research/asset-sources.json). Ảnh gốc và bản dựng: `research/original-desktop.png`, `research/original-mobile.png`, `research/final-desktop.png`, `research/final-mobile.png`.

Để cập nhật dữ liệu công khai từ các nguồn đã khảo sát:

```powershell
node scripts/prepare-data.mjs
node scripts/capture-periods.mjs
```

Lệnh đầu tái tạo catalog từ DOM đã lưu; lệnh sau tải snapshot xếp hạng và chi tiết The Boxer mới. Chúng không thu thập lại DOM hoặc tự làm mới danh sách nội dung trang chủ.

Để tái tạo dữ liệu cho các màn hình mở rộng từ hồ sơ fetch đã lưu:

```powershell
node scripts/prepare-public-ui.mjs
node scripts/prepare-info-pages.mjs
node scripts/prepare-name-fonts.mjs
```

`prepare-public-ui.mjs` tải ảnh tham chiếu còn thiếu. Script policy mở HTML local với JavaScript và HTTP request bị chặn. Script font tải font và giấy phép OFL. Sau kiểm thử route, `node scripts/report-public-implementation.mjs` tạo lại báo cáo/gallery triển khai.

Tài nguyên hình ảnh và thương hiệu giữ nguồn chikari trong hồ sơ khảo sát. Nguồn tài nguyên bổ sung: `research/public-ui-asset-sources.json`, `research/public-ui-font-sources.json`. Font Inter sử dụng SIL Open Font License; giấy phép nằm ở `../storage/public/assets/INTER-LICENSE.txt`. Các font tên/reader bổ sung có OFL trong `../storage/public/assets/name-fonts/`. Tài liệu framework tham chiếu: [Next.js App Router](https://nextjs.org/docs/app/getting-started/installation).

Feedback và Contact dùng chung trạng thái New/In Progress/Dismissed/Resolved. Bấm tin New tự chuyển sang In Progress; nhãn New được làm nổi. Ghi chú nội bộ lưu cùng thao tác Dismiss hoặc Resolve; không còn ô Review status hay nút Save/Discard trong hai hộp thư này.

## AI Translate (OpenCode in Isolated Container)

OpenCode chạy trong một Docker container cách ly (`novel-ai-engine-opencode-1`) với filesystem bị giới hạn nghiêm ngặt, giữ frontend Next.js và pairing helper bên ngoài trên host.

### Kiến trúc cách ly (Container Isolation)

- **Docker Compose Stack:** Project `novel-ai-engine` độc lập tại `infra/opencode/compose.yaml`. Không dùng chung stack hay network với backend PostgreSQL.
- **Bảo mật & Quyền:**
  - Chạy dưới user không đặc quyền UID/GID `10001:10001`.
  - Root filesystem ở chế độ chỉ đọc (`read_only: true`).
  - Toàn bộ Linux capabilities bị thu hồi (`cap_drop: [ALL]`), kích hoạt `no-new-privileges: true`.
  - Workspace `/workspace` là named volume rỗng, mount read-only (`:ro`).
  - Tuyệt đối không mount thư mục cá nhân host, repository, `.ssh`, credential host hay Docker socket.
  - State lưu bền vững trong named volume riêng `opencode-state` tại `/home/opencode` (chứa `service.json`, `opencode.db`).
  - Logs khởi động container không in token, mật khẩu hoặc secret.
- **Luồng kết nối:**
  - Browser frontend gọi trực tiếp OpenCode API và SSE tại `http://127.0.0.1:4096`.
  - Pairing helper trên host (`127.0.0.1:43127`) chỉ điều khiển đúng container qua `docker compose exec -T --workdir /workspace opencode opencode pair --url http://127.0.0.1:4096` với fixed argv, kiểm tra origin bắt buộc `http://127.0.0.1:4096`.
  - Helper báo lỗi rõ ràng nếu Docker daemon chưa bật hoặc image chưa chuẩn bị.
- **Provider Connection:**
  - Credential của host không tự sao chép vào container. Admin đăng nhập provider (OpenAI qua API Key hoặc device code OAuth) một lần trong Admin Config.
  - Dữ liệu provider và password server được lưu an toàn trong volume `opencode-state`, tồn tại qua container restart và `docker compose down` (giữ volumes).

### Các lệnh quản lý AI Engine

```bash
# Trong thư mục frontend/
npm run ai:setup   # Build image novel-ai-engine-opencode:2.2.6 từ Dockerfile tối thiểu
npm run ai:up      # Khởi động OpenCode container ở chế độ background
npm run ai:check   # Kiểm tra toàn diện siêu dữ liệu container, canary host và quyền filesystem
npm run ai:down    # Dừng OpenCode container (giữ nguyên volume dữ liệu, KHÔNG dùng -v)
```

### Quy trình Rollback (Khôi phục instance host)

Mở giao diện terminal OpenCode từ thư mục gốc repository:

```powershell
docker compose -p novel-ai-engine -f infra/opencode/compose.yaml exec -e TMPDIR=/home/opencode -w /workspace opencode opencode
```

`/tmp` được Docker mount với `noexec`; OpenTUI cần nạp thư viện native giải nén bởi Bun. Chỉ lệnh TUI dùng `TMPDIR=/home/opencode` (volume riêng đã cho phép ghi), giữ nguyên `noexec` trên `/tmp`, root filesystem và workspace chỉ đọc. Không cần build lại image.

Giao diện Start/Stop chỉ điều khiển stack container. Không dùng URL/token của instance Windows trong giao diện này. Rollback sang instance host cần khôi phục phiên bản ứng dụng hỗ trợ cấu hình host thủ công; chỉ đổi `.env.local` không thay đổi đích của Start engine. Dừng stack bằng `npm run ai:down`, không thêm `-v`. Instance Windows và credential host không bị sửa.

## AI Translate (OpenCode)

Administrators manage AI under **Admin → Config** (`/admin/config`). **Start engine** starts the prepared Docker container, obtains and redeems a pairing link automatically, and always saves the connection in this browser's localStorage. The button becomes **Stop engine**. Stop immediately forgets browser credentials, then stops only the OpenCode service; provider credentials and server identity remain in the private Docker volume for the next start. A failed stop keeps Stop engine available for retry. Reload restores and checks a saved connection before showing Stop engine. Old host connections are cleared when opening Config so lifecycle actions consistently target the container.

Server URL and Server token are read-only. The token is masked by default; **Show/Hide** controls visibility. Manual Pairing link, Remember connection and Forget connection controls have been removed. **Test connection** checks the saved connection; **Save settings** persists model selection. The default model is `openai/gpt-6-luna`, reasoning `none`. OpenCode uses HTTP Basic username `opencode` and the pairing token as password. Remembering is browser-local; stored tokens are readable by scripts on the same origin. The existing admin gate remains demo browser-local authorization.

Every chapter opens in its original language, including reloads, revisits and chapter navigation. Translation only starts after an explicit language selection for that chapter; remembered AI engine credentials do not enable automatic translation. Readers choose a target language and see **Translating chapter…** or a short retry message in reader settings. No completed-translation banner appears in the chapter. Server URLs, pairing, tokens, model names, reasoning and raw errors are hidden from reader settings and chapter details. The original text remains available through Show original. Each completed paragraph is displayed immediately, while unfinished paragraphs keep their original text. The full chapter is sent in one prompt/session. The browser subscribes to `/api/event` before sending the prompt, receives `session.text.delta`, and decodes complete NDJSON paragraph records as they arrive. Paragraphs are never sent as separate translation requests. Only fully translated chapters enter the cache after `session.execution.succeeded` and final transcript/model validation. The event stream is live-only; if it disconnects, completed paragraphs remain visible and Retry is offered without automatic resubmission. A chapter-level deadline of ten minutes bounds the job. Provider context/output limits still apply to a whole chapter. Translation affects body paragraphs only and TTS reads the displayed text. Comics and Author Preview are excluded.

All requests go directly from the browser to OpenCode V2. Allow the frontend origin in OpenCode CORS. For example: `opencode serve --hostname 127.0.0.1 --port 4096 --cors http://127.0.0.1:3001`. Existing background services can use another port; check `opencode api GET /api/info`.

**Provider Connection** appears above **Model Selection**. Refresh providers to load OpenCode integrations and connection methods. Connect with an API key, or start OAuth to open the provider sign-in window automatically (a manual sign-in link remains available when popups are blocked); code-based flows include an authorization-code field. Pending OAuth attempts can be cancelled and expire after five minutes in this UI. After connection, available models refresh. Provider API keys are cleared from the form after success and are never written to browser storage. Methods requiring additional custom fields or non-browser authentication must be configured through OpenCode. The removed Server configuration panel no longer reads or changes shell/global configuration.

Mount allowlist regression checks: `npm run test:ai-container`. Runtime filesystem checks: `npm run ai:check`.

Verify with `npm run typecheck`, `npm run build`, and `npm test -- tests/admin-opencode.spec.ts tests/reader-translation.spec.ts tests/opencode-stream.spec.ts tests/reader-reference.spec.ts`. Automated cases use mock OpenCode responses. Live Chrome pairing and authenticated catalog access have separately returned HTTP 200; a live GPT-6 Luna reader smoke test against the earlier Windows instance completed a 15-paragraph chapter using exactly one prompt, with the first translated paragraph visible while the final paragraph was still raw. These earlier live results do not verify the container provider connection. The container needs its own provider sign-in, followed by a live translation check; very long chapter quality and context limits remain unverified.

### Automatic local pairing

In **Admin → Config**, select **Start engine**. The helper starts the service and runs the fixed `opencode pair --url http://127.0.0.1:4096` command inside `/workspace`. The browser redeems the one-time link. **Stop engine** forgets browser credentials and runs `docker compose stop opencode`; volumes are retained. Helper protocol version 3 adds `/start` and `/stop`; older helpers must be restarted. Both operations require the exact local-origin allowlist and custom header, share a single-operation lock, and accept no user-supplied commands.

`npm run dev` and `npm start` start the helper automatically alongside Next.js. For an already-running frontend, run `npm run pair:helper` once in the frontend directory. Node and Docker Compose must be installed and on PATH, Docker Desktop must be running, and `npm run ai:setup` must have completed. The host OpenCode CLI is only needed for manual pairing with a Windows instance. Nothing is installed as a Windows startup service; start the app again after restarting the machine. A remembered valid connection does not need pairing again.

The helper listens only on `127.0.0.1:43127`, accepts pairing POSTs only from `http://127.0.0.1:3001` or `http://localhost:3001`, requires a custom header, executes no user-supplied commands, waits up to 60 seconds for the container listener, and limits each Docker command to 35 seconds. The browser allows 120 seconds for the pairing request. It stays idle between clicks, spawns the CLI only for pairing, and handles no translation traffic. This is a trusted local-origin bridge, not a remotely authenticated admin API; the existing local admin gate controls the UI. Do not expose or proxy the helper to a public network. A remotely hosted site or another frontend origin is not supported by this allowlist.

Helper checks: `npm run test:pair-helper`. Lifecycle regression covers Start/Stop failures, automatic persistence, read-only fields, Show/Hide and reload. A live Chrome Start → reload → Stop → Start check verified that the container stopped, browser settings were cleared, and OpenAI credentials survived. Automatic admin pairing is covered by `tests/admin-opencode.spec.ts`; a real Chrome click was also verified against the installed CLI and live OpenCode server.


### OpenCode streaming evidence

Container live verification (2026-11-09): headless Chrome exercised the real reader with an isolated local fixture of 50 paragraphs, 3,400 words and 20,339 characters. OpenAI `gpt-6-luna` / `none` translated it through exactly one prompt; the first complete paragraph appeared after 5.7 seconds while the final paragraph was still raw, and all paragraphs completed after 121.2 seconds. Reload and navigation to chapter 2 restored raw content without additional prompts. No completed-translation banner or browser page errors appeared. The fixture existed only in a separate browser context. This checks streaming and lifecycle behavior, not literary translation quality or the model's maximum chapter length. Local artifacts: `test-results/live-container/report.json`, `streaming.png`, `completed.png`.

The local `opencode/build/client.md` documents `client.event.subscribe()` and its live-only/no-replay contract. `opencode/openapi.json` exposes `GET /api/event` with `text/event-stream`. The current official [session-event schema](https://github.com/anomalyco/opencode/blob/dev/packages/schema/src/session-event.ts) defines `session.text.delta` / `session.text.ended`. Runtime OpenCode 2.2.6 emitted these events with payload under `event.data`, plus `session.execution.succeeded` when done. The implementation uses authenticated fetch streaming so Basic headers work in the browser, handles split UTF-8/SSE frames, filters by session ID, ignores reasoning/tool events, and validates full paragraph records before rendering text.


## Real Chikari novel collection

The novel catalog now displays 100 real titles captured from Chikari, with per-title cover, description, authors, genres, tags, status, year, ratings/counts, views and chapter metadata. Covers are stored locally under `../storage/public/assets/chikari-novels/`; normalized data and source timestamp are in `data/public/chikari-novels.json`. The capture also retains unmodified detail responses in local `research/chikari-novels/raw.json` (research is ignored by Git). No database is used or modified.

Refresh with `npm run capture:novels` from `frontend/`. The script fetches the novel-filtered paginated list and 100 detail responses with four workers, retries transient failures, validates the medium and keeps the previous catalog if capture fails. The collection includes Weapons of Mass Destruction, Lord of the Mysteries and Shadow Slave, plus popular source titles. This is a dated local snapshot, not a live mirror or a claim to contain the entire Chikari library.

The page uses each title's actual metadata instead of shared synopsis/tags/statistics. Source-provided chapter head/tail entries are previews, not the complete chapter listing. Full chapter text, comments and reviews are not downloaded by this command; unrelated reference discussion content is omitted for captured titles. Existing chapter reader behavior is outside this metadata import.

Checks: `npm run test:novel-capture`, `npm test -- tests/chikari-novels.spec.ts`, `npm run typecheck`, `npm run build`.

## AI Story Advisor (Tư vấn truyện)

Nút nổi `Find a story` hiển thị ở các trang công khai (trang chủ, tìm kiếm, chi tiết tiểu thuyết) hỗ trợ người đọc tìm truyện theo sở thích bằng ngôn ngữ tự nhiên.

### Nguồn dữ liệu & Giới hạn
- **Nguồn duy nhất:** Thư viện 100 tiểu thuyết thật từ snapshot `data/public/chikari/chikari-novels.json`. Không truy vấn toàn kho Chikari thời gian thực, không sử dụng dữ liệu do model tự bịa và không dùng database. Làm mới dữ liệu bằng `npm run capture:novels`.
- **AI Engine:** Kết nối trực tiếp từ browser tới container OpenCode cục bộ qua authenticated fetch & SSE. Mặc định `openai/gpt-6-luna`, variant `none`. Không mở quyền tool, filesystem hay shell cho model.
- **Ngân sách hội thoại & Context:** Tối đa 2 prompt mỗi lượt (phân tích intent và xếp hạng gợi ý). Tối đa 30 ứng viên được lọc trực tiếp trên browser theo điều kiện hard filters trước khi gửi AI. Metadata ứng viên tối đa 24.000 ký tự, input tối đa 2.000 ký tự, tối đa 5 thẻ kết quả mỗi lượt, timeout 90 giây/lượt.
- **Không tự bịa & Xử lý phủ định:** Thẻ kết quả được dựng hoàn toàn từ metadata đã xác thực; model chỉ trả `bookKey` và bằng chứng (`evidence`). Thiếu tag (ví dụ: không có tag Harem) không được coi là bằng chứng chắc chắn tác phẩm không có yếu tố đó; điều kiện phủ định chưa xác minh được hỏi làm rõ thay vì khẳng định sai.
- **Session & Cách ly:** Mỗi cuộc trò chuyện giữ remote session riêng biệt. Hủy lượt chat (`Stop generating` hoặc `New chat`) chỉ interrupt/delete session của Story Advisor, hoàn toàn không ảnh hưởng tới các session dịch thuật (AI Translate) đang chạy song song.
- **Khi engine không khả dụng:** Hiển thị thông báo thân thiện `Story advisor is unavailable right now`, giữ câu hỏi của người dùng và cho phép `Retry` mà không gây treo ứng dụng.

Kiểm tra: `npx playwright test tests/story-advisor-catalog.spec.ts tests/story-advisor-session.spec.ts tests/story-advisor.spec.ts`.


Story advisor verification (2026-11-09): malformed intent JSON now fails without submitting ranking; about/similar references must pass the same visibility checks as recommendations. Both stages require the matching assistant ID, configured model, completed stop finish and a transcript consistent with streamed text; a missing tail can be recovered from the final transcript. Regression includes missing/incomplete/changed/wrong-ID transcripts in both stages and NSFW/genre/tag exclusions in about queries.

Fresh validation: 106 browser/protocol/session/regression cases passed across desktop/mobile; typecheck, production build, 7 helper tests and live container isolation checks passed. Live Chrome/OpenAI produced three grounded fantasy cards, then three completed fantasy cards on follow-up. A simultaneous 15-paragraph Translate completed after cancelling chat, with no interrupt sent to the translation session. Local evidence: `test-results/advisor-live-fix/final-report.json` and `final-chat.png`. Model wording can vary; card membership and hard filters were checked against the local source snapshot.


### Story advisor context policy and 100-scenario evaluation

The scenario matrix is `tests/fixtures/story-advisor-100.json`; the readable catalog is `../docs/superpowers/specs/2026-11-09-story-advisor-100-cases.md`. Standalone topic queries such as Romance fantasy start a fresh search, while explicit refinements retain confirmed criteria. Bare status/range requests and exact known-title metadata questions have source-grounded handling. Conflicting or unverifiable criteria ask for clarification without poisoning the confirmed filters. Active filters are visible with Clear filters. Errors render one specific notice and one Retry action rather than duplicate interrupted/unavailable notices.

Policy checks use expected intents as test inputs; separate recorded real-model regressions preserve the responses that exposed errors. `node scripts/evaluate-story-advisor.mjs` runs 90 real intent/filter checks (inference usage; no full ranking stage). The other ten scenarios describe simulated failure recovery, not ten forced outages of the real engine. Live evaluation results are local under `test-results/advisor-evaluation/`; there is no guarantee of correctness for arbitrary unseen questions.

The novel home grid now constrains its column width so horizontally scrolling shelves do not expand the mobile layout viewport and push the fixed chat launcher off-screen. Browser tests click it normally, without force.


Story-advisor recommendation replies require an AI-written conversational introduction before cards. The ranking prompt asks for a grounded 2–3 sentence English explanation; the client buffers early cards until that message arrives. A response without an introduction is reported as an unverified reply, with no canned introduction or automatic additional model request. Card reasons prioritize the actual requested genres/tags instead of blindly displaying the book's first genre (often Action). Bare Vietnamese horror/romance topic requests normalize to the source Horror/Romance genres and start a fresh search. Candidate synopsis excerpts allow up to 360 characters within the existing total context budget.

Live Chrome verification on 2026-11-10: both “Tiểu thuyết kinh dị” and “Tiểu thuyết lãng mạn” returned their own AI-written English introductions and five cards each. Every card was checked against source genre metadata and its first reason label matched Horror/Romance respectively. Evidence: `test-results/advisor-natural-live/report.json`, `horror.png`, `romance.png`.

## Removed legacy Community

Community feed, board, post and chat components and their local snapshot have been removed. Their URLs return 404. Story reviews and their captured comments remain in the story detail data. Admin Feedback starts empty and can still review previously saved local submissions; no example entries are seeded. Demo login credentials and ownership assignments remain because account and leaderboard screens still use them.
