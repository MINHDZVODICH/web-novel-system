# Kết quả kiểm thử 23 use case

> **Nguồn:** báo cáo Word `KIEM-THU-USECASE.docx` (nhánh `trinhson`, 31/10/2026), chuyển sang Markdown và giữ nguyên nội dung; ảnh chụp màn hình nằm trong `assets/`.
> **Mục đích:** đối chiếu đặc tả nghiệp vụ gốc ([`ban-goc/`](ban-goc/)) với bản triển khai thực tế để ghi nhận các điểm lệch trước khi chốt đặc tả hiện hành.
> **Đánh dấu:** ✅ khớp thiết kế · ⚠️ thiếu hoặc chưa xác minh được · ❌ không kiểm thử được.

- **Phạm vi kiểm thử:** frontend NovelVerse http://127.0.0.1:3001 (nhánh trinhson)
- **Phương pháp:** Playwright MCP — thao tác trình duyệt thật (đăng ký, đăng nhập, tạo truyện 3 bước, đọc truyện, điều hướng toàn bộ routes), chụp ảnh màn hình vào docs/screenshots/
- **Thời gian:** 28/10/2026 — 0 lỗi console
- **Kết luận tổng hợp:** 8 ✅ khớp thiết kế / 10 ⚠️ một phần / 5 ❌ chưa kiểm thử được (chặn quyền Admin) — phân tích đầy đủ xem docs/BAO-CAO-SO-SANH-THIET-KE-LAP-TRINH.md
- **Đánh dấu:** ✅ xác minh khớp · ⚠️ thiếu/chưa xác minh · ❌ không kiểm thử được

## 1.1 — Đăng ký

Đặc tả gốc: [`ban-goc/1.1.dang-ky.md`](ban-goc/1.1.dang-ky.md)

- ✅ Form đăng ký tại /signup hiển thị đủ: Username (helper “3–22 chars · letters, numbers, one underscore”), Email, Password + nút “Show password”, Confirm password, link quy tắc/quyền riêng tư, nút “Continue with Google”, link “browse as guest”

  ![](assets/hinh-01.png)
- ✅ Validation hoạt động đúng vị trí và nội dung: username “ab” → “Use 3–22 letters/numbers and at most one underscore.”; email “not-an-email” → “Enter a valid email.”; password “123” → “Password must be at least 8 characters long.”; confirm không khớp → “Passwords do not match.” — lỗi hiển thị dưới từng trường, trường lỗi được gắn thuộc tính [invalid].
- ✅ Đăng ký hợp lệ → hệ thống tạo tài khoản local và tự lưu, chuyển sang trạng thái đã đăng nhập ngay.
- ✅ Đăng ký trùng → “That username is already registered on this browser.” và “That email is already registered on this browser.”
- ✅ Giao diện thực tế bằng tiếng Anh (thiết kế mô tả tiếng Việt).
- ⚠️ KHÁC thiết kế: form thực tế không có trường upload ảnh đại diện dạng hình tròn.
- ⚠️ KHÁC thiết kế: quy tắc mật khẩu thực tế là tối thiểu 8 ký tự (thiết kế ghi ≥6 ký tự + bắt buộc chữ cái/chữ số/ký tự đặc biệt).
- ⚠️ KHÁC thiết kế: không có thông báo “Đã đăng ký thành công” tách riêng kèm nút “Đăng nhập” — hệ thống chuyển thẳng sang trạng thái đã đăng nhập.

## 1.2 — Đăng nhập

Đặc tả gốc: [`ban-goc/1.2.dang-nhap.md`](ban-goc/1.2.dang-nhap.md)

- ✅ Form đăng nhập tại /login hiển thị đủ: “Username or email”, “Password” + “Show password”, link “Forgot?” → /login/reset, nút “Log in”, “Continue with Google”, link “Sign up” + “browse as guest”

  ![](assets/hinh-02.png)
- ✅ Sai mật khẩu → hiển thị status “Invalid username or password.” (tương ứng thiết kế “Email hoặc mật khẩu không đúng”).
- ✅ Đăng nhập đúng → redirect về /, header chuyển sang trạng thái đăng nhập (badge “Notifications”, nút “Account”); ghi chú “Local preview · accounts and stories stay on this browser.” hiển thị trên trang.
- ⚠️ KHÁC thiết kế: không phân biệt “Email không tồn tại” với “sai mật khẩu” — chỉ có thông báo chung “Invalid username or password.”.
- ⚠️ Chưa xác minh được: trạng thái “Tài khoản đã bị vô hiệu hóa” không kiểm chứng được trên local preview (tài khoản local không có trường role/khóa tài khoản).
- ⚠️ Chưa xác minh được: trạng thái “Đang xử lý…” của nút Đăng nhập không quan sát được (xử lý quá nhanh trên local preview).

## 1.3 — Khôi phục mật khẩu

Đặc tả gốc: [`ban-goc/1.3.khoi-phuc-mat-khau.md`](ban-goc/1.3.khoi-phuc-mat-khau.md)

- ✅ Trang tồn tại tại /login/reset: tiêu đề “Reset your password”, form gồm trường Email + nút “Send reset link” + link “Log in” quay về màn hình đăng nhập.
- ⚠️ KHÁC thiết kế (đơn giản hơn nhiều): implement thực tế chỉ có luồng gửi link đặt lại mật khẩu qua email (mô phỏng); KHÔNG có luồng OTP (không có form nhập mã OTP), KHÔNG có form “Đặt lại mật khẩu” với Mật khẩu mới + Xác nhận mật khẩu mới.
- ⚠️ Chưa xác minh được: chưa thực hiện submit form khôi phục mật khẩu (chỉ xác minh giao diện trang).

## 1.4 — Đổi mật khẩu

*Tài liệu Word gốc:* `1.4.doi-mat-khau.docx` *(đã loại khỏi bộ đặc tả hiện hành do giao diện không triển khai màn hình này)*

- ⚠️ Chưa xác minh được trên frontend local preview: với tài khoản local mới tạo, mục “Đổi mật khẩu” không xuất hiện trong navigation của tài khoản — sidebar cài đặt chỉ có Profile / Customization / Bookmarks / History / My lists / Saved lists, không có mục Change password.
- ❌ Không kiểm thử được biểu mẫu đổi mật khẩu (không truy cập được mục Đổi mật khẩu trên local preview).
- ❌ Không kiểm chứng được kịch bản thành công chính, trạng thái “Đang xử lý…”, thông báo “Đổi mật khẩu thành công” và các trường hợp lỗi (sai mật khẩu hiện tại, xác nhận không khớp).

## 1.5 — Hiển thị danh sách người dùng

Đặc tả gốc: [`ban-goc/1.5.hien-thi-danh-sach-nguoi-dung.md`](ban-goc/1.5.hien-thi-danh-sach-nguoi-dung.md)

- ✅ Route /admin/users tồn tại và kiểm soát vai trò đúng thiết kế: truy cập bằng tài khoản thường trả về “Access denied” (yêu cầu Admin — Ac4)

  ![](assets/hinh-03.png)
- ✅ Các route /admin/users, /admin/feedback, /admin/policy, /admin/contact đều tồn tại nhưng bị gated theo vai trò; /admin gốc trả về 404.
- ⚠️ Chưa xác minh được luồng quản lý chi tiết (tìm kiếm, lọc vai trò/trạng thái, xem chi tiết, vô hiệu hóa/khôi phục/xóa): tài khoản local trên preview không có trường role nên không tạo được tài khoản Admin để test.
- ⚠️ Chưa xác minh được các trường hợp khác (thông báo lỗi kết nối, hộp xác nhận, chặn Admin tự khóa tài khoản, trạng thái đã bị vô hiệu hóa…).

## 2.1 — Tùy chỉnh bút danh, tiểu sử

Đặc tả gốc: [`ban-goc/2.1.tuy-chinh-but-danh.md`](ban-goc/2.1.tuy-chinh-but-danh.md)

- ✅ Trang “Customization” tồn tại tại /profile/customization.
- ✅ Dữ liệu hồ sơ được lưu vào localStorage: khóa chikari-member:{id} chứa các field bio, avatar, banner, visibility.
- ⚠️ Chưa xác minh đầy đủ trên UI: form chi tiết (trường Bút danh, bộ đếm ký tự tiểu sử tối đa 500 ký tự, khung xem trước) chưa được kiểm thử chi tiết.
- ⚠️ Chưa xác minh được các trường hợp lỗi: bút danh để trống, trùng bút danh, ký tự không hợp lệ, tiểu sử vượt 500 ký tự.
- ⚠️ Chưa xác minh được các thao tác nút Lưu / Huỷ / Khôi phục bản cũ và thông báo kết quả.

## 2.2 — Tùy chỉnh ảnh đại diện

Đặc tả gốc: [`ban-goc/2.2.tuy-chinh-anh-dai-dien.md`](ban-goc/2.2.tuy-chinh-anh-dai-dien.md)

- ✅ Field ảnh đại diện được lưu trong localStorage hồ sơ: khóa chikari-member:{id} chứa field avatar (cùng trang Customization /profile/customization với use-case 2.1).
- ⚠️ Chưa xác minh trên UI: luồng chọn ảnh từ máy / kéo thả ảnh, khung xem trước dạng tròn.
- ⚠️ Chưa xác minh được validation: định dạng JPG/PNG, dung lượng ≤ 2 MB, kích thước 256×256–2048×2048 px, ảnh tỉ lệ không vuông tự cắt tròn.
- ⚠️ Chưa xác minh được các nút Lưu / Huỷ / Khôi phục ảnh cũ / Xoá ảnh đại diện và thông báo “Cập nhật ảnh đại diện thành công”.

## 3.1 — Tạo truyện mới

Đặc tả gốc: [`ban-goc/3.1.tao-truyen-moi.md`](ban-goc/3.1.tao-truyen-moi.md)

- ✅ Luồng đầy đủ được xác minh tại http://127.0.0.1:3001/author/new — Author Studio cần bấm “Enable Author Studio” lần đầu (onboarding, local preview: “Your writing lives on this browser”).
- ✅ Thanh tiến trình 3 bước “1 Information, 2 Content, 3 Publication” (list “Progress”) — khớp design Thông tin / Nội dung / Xuất bản.
- ✅ Bước 1 “The story at a glance”: Novel title có bộ đếm “0/100 characters · minimum 3”; nhóm Genres dạng bộ đếm “0/3” — chọn đủ 3 thì counter “3/3” và TẤT cả checkbox còn lại bị [disabled], chặn thẻ thứ 4 đúng design; Synopsis có bộ đếm “0/500 characters · minimum 3”; yêu cầu cover “JPG or PNG · up to 5 MB · at least 600 × 800 px” — upload PNG 600×800 thành công, hiển thị “Selected cover” + nút “Remove cover”.
- ✅ Requirements checklist C1–C6 dạng Ready/Needed đúng design: C1 Title 3–100, C2 Choose 1–3 genres, C3 Synopsis 30–500, C4 Valid cover, C5 Valid chapter plan + language + opening text, C6 Content guidelines acknowledged.
- ✅ Live preview “Novel preview” hiển thị tiêu đề / thể loại / tóm tắt / ảnh; có nút “Save draft” và “Continue”.
- ✅ Bước 2 “Start with the first chapter”: Planned chapters (spinbutton mặc định 20), Language (English/Vietnamese/Other), First chapter textbox có bộ đếm “0 characters · minimum 100 to create a novel; 300 to publish”.
- ✅ Bước 3 “Before the first page”: Visibility (Public when a chapter is published / Only me), Content warnings (optional), checkbox “I have read the content guidelines…” — nút “Create novel” [disabled] khi C6 chưa đạt; tick checkbox → enable.
- ✅ Tạo thành công → redirect /author/works/<id>/write/<chapterId>?created=1 với trạng thái “Novel created successfully. Your first chapter is a draft.”
- ⚠️ Khác biệt so với design ở chi tiết: không có bước “Nhập thể loại qua ô chọn riêng ở bước Thông tin” tách biệt — thực tế thể loại đặt ngay Bước 1 cùng title (design ghi Thể loại ở Bước 1 → KHỚP về bản chất, chỉ khác cách diễn đạt).
- ⚠️ Kiểm tra trùng tiêu đề tác giả (cảnh báo “trùng tiêu đề”) CHƯA được test.
- ⚠️ Giao diện thực tế tiếng Anh (không phải tiếng Việt như design), dữ liệu lưu ở localStorage (local preview).

  ![](assets/hinh-04.png)

  ![](assets/hinh-05.png)

## 3.2 — Cập nhật trạng thái truyện

Đặc tả gốc: [`ban-goc/3.2.cap-nhat-trang-thai-truyen.md`](ban-goc/3.2.cap-nhat-trang-thai-truyen.md)

- ⚠️ Cơ chế status tồn tại: Author Studio có bộ lọc trạng thái trong mục “My novels” với 6 trạng thái (All / Draft / Ongoing / Completed / On hiatus / Hidden) — khớp khái niệm trạng thái truyện của design.
- ⚠️ Các nút thao tác trạng thái trên thẻ truyện CHƯA được kiểm thử chi tiết (cần có truyện đã tạo mới thấy được trên giao diện).
- ⚠️ Luồng 3 bước “Chọn truyện → Chọn trạng thái → Xác nhận” như design chưa được xác minh trực tiếp — đánh dấu ⚠️ “Cơ chế status tồn tại (filter 6 trạng thái); luồng 3 bước đổi trạng thái như design chưa xác minh trực tiếp”.
- Chưa có ảnh test riêng cho use-case này.

## 3.3 — Ẩn/xóa truyện

Đặc tả gốc: [`ban-goc/3.3.an-xoa-truyen.md`](ban-goc/3.3.an-xoa-truyen.md)

- ⚠️ Bộ lọc trạng thái trong Author Studio có mục “Hidden” — tồn tại khái niệm ẩn truyện, khớp design ở mức khái niệm.
- ⚠️ Luồng xóa truyện (nhập tên xác nhận + xác nhận cảnh báo xóa vĩnh viễn) CHƯA được kiểm thử chi tiết.
- ⚠️ Luồng 3 bước “Chọn truyện → Chọn hành động → Xác nhận” và phân vai Author/Admin CHƯA xác minh trực tiếp — đánh dấu ⚠️.
- Chưa có ảnh test riêng cho use-case này.

## 3.4 — Đăng tải chương truyện

Đặc tả gốc: [`ban-goc/3.4.dang-tai-chuong-truyen.md`](ban-goc/3.4.dang-tai-chuong-truyen.md)

- ✅ Xác minh tại http://127.0.0.1:3001/author/write: form 3 bước “1 Choose novel, 2 Write chapter, 3 Publish” — khớp design Chọn truyện / Soạn nội dung / Xuất bản.
- ✅ Bước 1: ô tìm kiếm “Search your novels…”, bộ lọc “Publishing status filter” (All / draft / releasing / completed / hiatus), radio chọn truyện — chọn “Test Novel Playwright” hiển thị chi tiết “1 chapters · draft, action, adventure, comedy · Updated 10/28/2026” kèm link “View novel”.
- ✅ Requirements C1–C6 khớp design: C1 Select an owned unlocked novel, C2 Unique chapter number from 1–200, C3 Unique title with 3–100 characters, C4 Content has 300–50,000 characters, C5 Valid publication time, C6 Content guidelines acknowledged — khớp thiết kế (nội dung 300–50.000 ký tự, số chương 1–200).
- ⚠️ CHƯA submit một chương hoàn chỉnh (chưa kiểm thử bước 3 Xuất bản và nút Đăng chương cuối luồng).

  ![](assets/hinh-05.png)

## 3.5 — Gán thể loại cho truyện

Đặc tả gốc: [`ban-goc/3.5.gan-the-loai-cho-truyen.md`](ban-goc/3.5.gan-the-loai-cho-truyen.md)

- ⚠️ Giới hạn 3 thể loại (C3) được xác minh ở form tạo truyện http://127.0.0.1:3001/author/new: bộ đếm “0/3” → “3/3”, checkbox các thẻ còn lại bị [disabled] khi đủ 3 — cơ chế chặn đúng design.
- ⚠️ Luồng gán thể loại RIÊNG cho truyện đã tồn tại (màn hình “Gán thể loại cho truyện” với danh sách thẻ bấm chọn, bộ đếm 2/3, nút Bỏ chọn tất cả, Lưu thể loại) CHƯA được kiểm thử — đánh dấu ⚠️.
- Chưa có ảnh test riêng cho use-case này.

## 4.1 — Quản lý thể loại

*Tài liệu Word gốc:* `4.1.quan-ly-the-loai.docx` *(đã loại khỏi bộ đặc tả hiện hành do giao diện không triển khai màn hình này)*

- ❌ Không kiểm thử được — yêu cầu vai trò Admin: truy cập /admin/genres cho kết quả “Access denied” với tài khoản thường.
- ❌ Nguyên nhân: tài khoản local preview (localStorage) không có chức năng tạo admin / không có role admin.
- ℹ️ Các route admin tồn tại đã kiểm tra: /admin/users, /admin/feedback, /admin/policy, /admin/contact (route /admin gốc trả 404). Không có route /admin/genres trong các route đã liệt kê.
- Chưa có ảnh test cho use-case này (không truy cập được màn hình).

## 4.2 — Quản lý feedback

Đặc tả gốc: [`ban-goc/4.2.quan-ly-feedback.md`](ban-goc/4.2.quan-ly-feedback.md)

- ❌ Không kiểm thử được — truy cập http://127.0.0.1:3001/admin/feedback cho kết quả “Access denied” với tài khoản thường (yêu cầu vai trò Admin; tài khoản local preview không có role admin).
- ✅ Đường công khai tương ứng cho người dùng gửi feedback: trang /contact (“Contact us”) hoạt động bình thường — CHƯA thực hiện submit feedback trong lần test.
- Chưa có ảnh test cho use-case này (không truy cập được màn hình quản trị).

## 4.3 — Quản lý yêu cầu gỡ nội dung

*Tài liệu Word gốc:* `4.3.quan-ly-yeu-cau-go-noi-dung.docx` *(đã loại khỏi bộ đặc tả hiện hành do giao diện không triển khai màn hình này)*

- ❌ Không kiểm thử được — màn hình quản trị yêu cầu gỡ nội dung bị gated theo vai trò Admin (“Access denied” với tài khoản thường; tài khoản local preview không có role admin).
- ℹ️ Lưu ý đã kiểm tra: trang /request (“Request a series”) hoạt động ✅ nhưng là trang YÊU CẦU THÊM truyện, KHÁC với yêu cầu gỡ nội dung của use-case này — không dùng để xác minh luồng này.
- Chưa có ảnh test cho use-case này (không truy cập được màn hình quản trị).

## 4.4 — Thông báo bảo trì hệ thống

*Tài liệu Word gốc:* `4.4.thong-bao-bao-tri-he-thong.docx` *(đã loại khỏi bộ đặc tả hiện hành do giao diện không triển khai màn hình này)*

- ❌ Không kiểm thử được — trang quản trị bị gated theo vai trò Admin (truy cập /admin gốc trả 404, các route /admin/... yêu cầu Admin; tài khoản local preview không có role admin).
- ℹ️ Ghi chú bổ sung từ test: ứng dụng có footer với content rating (Safe / 18+) và hệ thống notification hoạt động (badge thông báo, bộ lọc 15 loại) — chứng minh hệ thống thông báo tồn tại, nhưng luồng gửi banner bảo trì từ admin CHƯA xác minh được.
- Chưa có ảnh test cho use-case này (không truy cập được màn hình).

## 4.5 — Quản lý chính sách

Đặc tả gốc: [`ban-goc/4.5.quan-ly-chinh-sach.md`](ban-goc/4.5.quan-ly-chinh-sach.md)

- ❌ Không kiểm thử được — truy cập http://127.0.0.1:3001/admin/policy cho kết quả “Access denied” với tài khoản thường (yêu cầu vai trò Admin; tài khoản local preview không có role admin).
- ✅ Đường hiển thị công khai của chính sách hoạt động: trang /rules (“Rules”) ✅ và trang /privacy (“Privacy policy”) ✅ — khớp design “chính sách hiển thị công khai từ màn hình quản trị”.
- Chưa có ảnh test riêng cho màn hình quản trị (không truy cập được).

## 6.1 — 6.1. Khám phá truyện

Đặc tả gốc: [`ban-goc/6.1.kham-pha-truyen.md`](ban-goc/6.1.kham-pha-truyen.md)

- ✅ Trang /search hiển thị heading “Search”, bộ lọc Medium (Comics/Novels tabs), textbox “Search titles” (placeholder “Search manga…”), các nút Genres, Tags, Types (“Types · 3”), Statuses, “More filters”, và combobox Sort (“Sort series: Popularity”)

  ![](assets/hinh-06.png)
- ✅ Kết quả hiển thị dạng grid thẻ truyện kèm nút bookmark.
- ⚠️ KHÁC design: thiết kế gốc mô phỏng tag 3 trạng thái (tick xanh / gạch đỏ / bình thường khi bấm 3 lần) và 4 cách sắp xếp (gần nhất / hot tháng / tổng / lượt thích); bản implement dùng dropdown filter nhiều trường (Genres/Tags/Types/Statuses/More) + Sort combobox — chức năng lọc tổng thể hoạt động nhưng cơ chế “3 lần bấm mỗi tag” chưa xác minh được trên UI hiện tại.
- ⚠️ Phân trang 50 truyện/trang theo thiết kế chưa xác minh rõ do dữ liệu demo ít.
- ✅ Trang chủ / có các section Trending, Most Bookmarked, Popular, Top Rated, Complete & Bingeable, Latest Lists, Recently Updated, Recently Added, Popular Lists — mỗi section có link “view all” (/search?sort=...) dẫn tới trang khám phá/tìm kiếm

  ![](assets/hinh-07.png)

## 6.2 — 6.2. Đọc truyện

Đặc tả gốc: [`ban-goc/6.2.doc-truyen.md`](ban-goc/6.2.doc-truyen.md)

- ✅ Trang chi tiết /series/the-boxer: breadcrumb Home, heading, bìa, chapter link đầu, buttons Bookmark/Rate/Add to list/Mark as read/Clear history, links thể loại (Action/Adventure/…), badge Fanfiction, stats rating 8.2 (4) / views 7.1K / chapters 121, metadata Type/Status/Year/Author, synopsis

  ![](assets/hinh-08.png)
- ✅ Section “Chapters” với tabs Overview/All/Read/Unread, nút “Search chapters”, sort Oldest/Newest first, danh sách chương kèm link, tiêu đề, thời gian và nút “Mark read episode N”.
- ✅ Tabs Comments (17) và Reviews (2) hiển thị.
- ✅ Trình đọc /series/the-boxer/1: nav Reader (Settings, Fullscreen, Series details, Home, Comments), ảnh trang truyện (Page 1–12 preview), chapter navigation Previous/Chapter 1/Next, buttons Bookmark/Comments/Back to top, “Reading progress 0%”

  ![](assets/hinh-09.png)
- ✅ Reader settings dialog hiển thị đủ: Reading theme Paper/Sepia/Night, Strip width slider 10–100, Strip sizing Clamp/Natural, Strip gap 0–100, Continuous scroll switch, Auto scroll Off/Creep/Jump, Progress indicator switch.
- ⚠️ KHÁC design: đây là trình đọc TRANG ẢNH (webcomic) — thiết kế gốc mô tả trình đọc VĂN BẢN (phóng to/thu nhỏ cỡ chữ, sáng/tối). Font size control chưa thấy trong reader settings (chỉ có theme + strip width).
- ⚠️ “Đọc từ đầu” (nút riêng ở bước 1 theo thiết kế gốc) chưa thấy rõ trên UI — thay thế bằng chapter list + link Chapter 1.
- ✅ Console: 0 lỗi.

## 6.4 — 6.4. Xem lịch sử đọc truyện

Đặc tả gốc: [`ban-goc/6.4.xem-lich-su-doc-truyen.md`](ban-goc/6.4.xem-lich-su-doc-truyen.md)

- ✅ Trang /continue-reading hiển thị heading “Reading history”, note “Chapters opened on this device, newest first.”, nút “Clear history”

  ![](assets/hinh-10.png)
- ✅ Thẻ mục lịch sử hiển thị: tên truyện, “Episode 1”, progressbar “Chapter 1 progress” + “0% read”, “Last read 10/28/2026, 4:20:44 PM” — khớp thành tố A/B/C (thời gian, tên/chương, tiến độ).
- ✅ Link “Continue reading ch. 1” đọc tiếp đúng chương.
- ✅ Nút “Remove … from history” xóa mục khỏi lịch sử.
- ⚠️ Phân trang 50 mục/trang (5×10 theo thiết kế gốc) chưa kiểm thử vì dữ liệu demo ít (chỉ 1 mục lịch sử).
- ✅ Header có link Reading history → /continue-reading

  ![](assets/hinh-07.png)
- ✅ Lịch sử lưu theo tài khoản qua localStorage (member:{id}:chikari-reading-history).

## 6.7 — 6.7. Xem Leaderboard

Đặc tả gốc: [`ban-goc/6.7.xem-leaderboard.md`](ban-goc/6.7.xem-leaderboard.md)

- ✅ Trang /leaderboard hiển thị heading “Leaderboard”, ghi chú “Demo data: rankings and reading counts are simulated.” và “Ranked by chapter reads counted in the selected period.”

  ![](assets/hinh-11.png)
- ✅ Tablist “Leaderboard board”: Top reads (chọn mặc định) / Top authors / Featured series — khớp 3 loại bảng thiết kế (C2).
- ✅ Tablist “Leaderboard period”: Today / This week / This month (chọn mặc định) — khớp 3 kỳ thống kê (C3).
- ✅ Khu “Community rankings” với “Reputation is calculated based on upvotes and downvotes.” và các tab User reputation (mặc định) / Most Followers / Reading time.
- ⚠️ KHÁC design: thanh tìm kiếm theo tên (ô tìm kiếm trong thiết kế gốc) chưa thấy trên UI hiện tại.
- ⚠️ Yêu cầu đăng nhập: thiết kế yêu cầu đăng nhập (C1); kiểm thử thực tế truy cập được leaderboard khi đã đăng nhập — trường hợp chưa đăng nhập (Ac1) chưa được test.
- ⚠️ Chức năng “Xem truyện” / “Xem tác giả” (chuyển trang từ bảng) và khung vinh danh hạng 1 theo thiết kế gốc chưa được xác minh chi tiết trong lần kiểm thử này.

## 7.1 — 7.1. Chuyển đổi giao diện hiển thị

Đặc tả gốc: [`ban-goc/7.1.chuyen-doi-giao-dien-hien-thi.md`](ban-goc/7.1.chuyen-doi-giao-dien-hien-thi.md)

- ⚠️ Reader settings có Reading theme Paper/Sepia/Night — chuyển đổi ngay khi chọn, nút được đánh dấu [pressed]. Đây là phần hoạt động ✅ của việc chuyển đổi giao diện.
- ⚠️ “Theme hoạt động; font size/font family chưa xác minh (reader settings chỉ có theme/width/scroll)”. Thiết kế yêu cầu: Sáng/Tối, phông chữ, cỡ chữ 16–30px, lưu lựa chọn — cỡ chữ/phông chữ CHƯA thấy trong reader settings (chỉ có theme + strip width/size/gap + scroll).
- ✅ Content preferences button tồn tại ở header (chưa mở kiểm tra chi tiết).
- ✅ localStorage có lưu reading prefs (lựa chọn được ghi nhận để giữ cho lần truy cập sau).
- ⚠️ Tổng thể: một phần chức năng (theme) hoạt động đúng; font size/font family chưa được hiện thực hóa trên UI kiểm thử — đánh dấu ⚠️

  ![](assets/hinh-09.png)

## 7.2 — 7.2. Xem danh sách thông báo

Đặc tả gốc: [`ban-goc/7.2.xem-danh-sach-thong-bao.md`](ban-goc/7.2.xem-danh-sach-thong-bao.md)

- ✅ Trang /notifications hiển thị heading “Notifications”

  ![](assets/hinh-12.png)
- ✅ Combobox lọc “Notification type” hiển thị: All types và 7 loại (Comment replies, Mentions, Likes, Dislikes, New followers, List saves, New chapters).
- ✅ Buttons “Mark all read” và “Clear all” hiển thị.
- ✅ Các article thông báo hiển thị: loại thông báo, link nội dung, thời gian, nút “Mark as read” (trạng thái Unread).
- ✅ Header có bell Notifications với badge “2” (đánh dấu chưa đọc) — khớp thiết kế hiển thị trạng thái chưa đọc

  ![](assets/hinh-07.png)
- ✅ Sidebar “Member navigation”: Author Studio, Profile (/u/tester_cloud), Customization, Bookmarks, History, My lists, Saved lists.
- ✅ KHỚP design: danh sách thông báo, badge đếm chưa đọc, đọc tất cả, trạng thái đã đọc/chưa đọc hoạt động đúng.
- ⚠️ Trạng thái rỗng “Bạn không có thông báo nào” chưa được kiểm thử trực tiếp (dữ liệu demo luôn có thông báo).
