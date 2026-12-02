# Danh sách use case

Bảng tra cứu trung tâm cho 40 đặc tả use case đang hoạt động của NovelVerse. Mỗi dòng ứng với một tệp
trong thư mục này, tên tệp có dạng `<mã use case>.<tên-kebab-case>.md`.

- `Đã triển khai`: luồng chạy được trong frontend hiện tại.
- `Một phần`: chỉ một phần luồng, hoặc chạy với dữ liệu mô phỏng/lưu cục bộ.
- *(Các use case không tồn tại trong giao diện thực tế như đổi mật khẩu, xóa tài khoản, quản lý thể loại, quản lý gỡ nội dung, thông báo bảo trì đã được loại bỏ).*

## Tác nhân

| ID | Actor | Mô tả ngắn |
| --- | --- | --- |
| Ac1 | Guest | Người chưa đăng nhập; có thể duyệt, tìm kiếm và đọc nội dung công khai |
| Ac2 | Reader | Người dùng đã đăng nhập; có thể lưu truyện, theo dõi tiến độ đọc, đánh giá và tham gia cộng đồng. Có mọi quyền của Guest |
| Ac3 | Author | Người sáng tác hoặc đăng truyện; có thể quản lý tác phẩm, chương và thông tin truyện. Có mọi quyền của Reader |
| Ac4 | Admin | Người quản trị hệ thống; quản lý tài khoản, nội dung và hoạt động cộng đồng. Có mọi quyền của Author |

## Bảng use case

| ID | Use case | Tác nhân chính | Mô tả ngắn | Trạng thái | Route |
| --- | --- | --- | --- | --- | --- |
| [1.1](1.1.dang-ky.md) | Đăng ký | Ac1, Ac2, Ac3 | Tạo tài khoản cục bộ bằng tên đăng nhập, email và mật khẩu | Đã triển khai | `/signup` |
| [1.2](1.2.dang-nhap.md) | Đăng nhập | Ac2, Ac3, Ac4 | Đăng nhập bằng tên đăng nhập hoặc email và mật khẩu | Đã triển khai | `/login` |
| [1.3](1.3.khoi-phuc-mat-khau.md) | Khôi phục mật khẩu | Ac2, Ac3, Ac4 | Gửi liên kết đặt lại mật khẩu khi quên mật khẩu | Một phần | `/login/reset` |
| [1.4](1.4.doi-mat-khau.md) | Đổi mật khẩu | Ac2, Ac3 | Thay đổi mật khẩu của tài khoản đang đăng nhập | Đã triển khai | Hộp thoại `Change password` từ menu tài khoản |
| [1.5](1.5.hien-thi-danh-sach-nguoi-dung.md) | Hiển thị danh sách người dùng | Ac4 | Xem danh sách người dùng kèm vai trò, lượt đọc, vi phạm và trạng thái | Một phần | `/admin/users` |
| [1.6](1.6.kich-hoat-vo-hieu-hoa-tai-khoan.md) | Kích hoạt/Vô hiệu hóa tài khoản | Ac4 | Khóa hoặc mở khóa tài khoản để chặn đăng nhập | Một phần | `/admin/users` |
| [2.1](2.1.tuy-chinh-but-danh.md) | Tùy chỉnh bút danh, tiểu sử | Ac3 | Tác giả thay đổi bút danh và tiểu sử của mình | Một phần | `/u/[username]` |
| [2.2](2.2.tuy-chinh-anh-dai-dien.md) | Tùy chỉnh ảnh đại diện | Ac2, Ac3 | Tải lên, thay đổi hoặc xóa ảnh đại diện và chỉnh kiểu hiển thị | Đã triển khai | `/u/[username]`, `/profile/customization` |
| [3.1](3.1.tao-truyen-moi.md) | Tạo truyện mới | Ac3 | Tạo truyện mới với tiêu đề, tóm tắt, thể loại, cảnh báo và ảnh bìa | Backend đã có; UI chạy local | `/author/new` |
| [3.2](3.2.cap-nhat-trang-thai-truyen.md) | Cập nhật trạng thái truyện | Ac3 | Đặt truyện thành Ongoing, Hiatus hoặc Completed | Backend đã có; UI chạy local | `/author/works/[id]` |
| [3.3](3.3.an-xoa-truyen.md) | Ẩn/xóa truyện | Ac3, Ac4 | Ẩn truyện khỏi công khai hoặc xóa truyện khỏi thư viện | Backend đã có; UI chạy local | `/author/works/[id]`, `/author` |
| [3.4](3.4.quan-ly-chuong-truyen.md) | Quản lý chương truyện | Ac3 | Soạn/sửa, lưu nháp, preview, nhập ZIP, xuất bản và hẹn giờ một/nhiều chương | Backend đã có; editor UI chạy local | `/author/works/[id]`, `/author/works/[id]/write`, `/author/works/[id]/write/[chapterId]` |
| [3.5](3.5.quan-ly-chi-tiet-truyen.md) | Quản lý chi tiết truyện | Ac3 | Sửa metadata và genres, xem trước dữ liệu chưa lưu trong tab mới | Backend đã có; preview UI chạy local | `/author/works/[id]` (Details), `/author/novel-preview?token=[token]` |
| [4.2](4.2.quan-ly-feedback.md) | Quản lý feedback | Ac4 | Xem, đổi trạng thái và ghi chú nội bộ cho feedback | Đã triển khai | `/admin/feedback` |
| [4.5](4.5.quan-ly-chinh-sach.md) | Quản lý chính sách | Ac4 | Xem, sửa và khôi phục Rules và Privacy Policy | Đã triển khai | `/admin/policy` |
| [6.1](6.1.kham-pha-truyen.md) | Khám phá truyện | Ac1, Ac2 | Lọc và tìm kiếm truyện theo thể loại, tag, nội dung và tác giả | Đã triển khai | `/`, `/search`, `/novels`, `/lists` |
| [6.2](6.2.doc-truyen.md) | Đọc truyện | Ac1, Ac2 | Đọc truyện, chuyển chương và xem danh sách chương | Đã triển khai | `/series/[slug]/[chapter]`, `/novels/[slug]/[chapter]` |
| [6.3](6.3.quan-ly-truyen-ca-nhan.md) | Quản lý truyện cá nhân | Ac2 | Theo dõi hoặc bỏ theo dõi truyện, đặt trạng thái đọc | Đã triển khai | `/series/[slug]`, `/novels/[slug]` |
| [6.4](6.4.xem-lich-su-doc-truyen.md) | Xem lịch sử đọc truyện | Ac2 | Xem, tìm kiếm, xóa và khôi phục lịch sử đọc | Đã triển khai | `/continue-reading`, `/profile/history` |
| [6.5](6.5.xem-danh-sach-truyen-theo-doi.md) | Xem danh sách truyện theo dõi | Ac2 | Xem danh sách truyện đã bookmark kèm bộ lọc và trạng thái | Đã triển khai | `/profile/bookmarks` |
| [6.6](6.6.tuong-tac.md) | Tương tác | Ac2, Ac3 | Bình luận, trả lời, thích/không thích và chia sẻ | Đã triển khai | `/series/[slug]`, `/novels/[slug]`, trình đọc |
| [6.7](6.7.xem-leaderboard.md) | Xem Leaderboard | Ac2, Ac3, Ac4 | Xem bảng xếp hạng truyện, tác giả và người đọc | Đã triển khai | `/leaderboard` |
| [7.1](7.1.chuyen-doi-giao-dien-hien-thi.md) | Chuyển đổi giao diện hiển thị | Ac2, Ac3, Ac4 | Chuyển sáng/tối, bảng màu và giao diện đọc | Đã triển khai | `/profile/customization`, trình đọc |
| [7.2](7.2.xem-danh-sach-thong-bao.md) | Xem danh sách thông báo | Ac2, Ac3, Ac4 | Xem, lọc và đánh dấu đã đọc thông báo | Đã triển khai | `/notifications` |
| [8.5](8.5.bao-cao-noi-dung.md) | Báo cáo nội dung | Ac2, Ac3 | Gửi báo cáo bài đăng, bình luận, người dùng hoặc danh sách | Đã triển khai | Toàn site (hộp thoại Report) |
| [9.1](9.1.tao-va-quan-ly-danh-sach-truyen.md) | Tạo và quản lý danh sách truyện | Ac2 | Tạo, sửa, sắp xếp và xóa danh sách truyện cá nhân | Đã triển khai | `/profile/lists`, `/profile/lists/[id]` |
| [9.2](9.2.luu-danh-sach-cua-nguoi-khac.md) | Lưu danh sách của người khác | Ac2 | Lưu hoặc bỏ lưu danh sách công khai | Đã triển khai | `/profile/saved-lists`, `/lists/[slug]` |
| [9.3](9.3.xem-danh-sach-cong-khai.md) | Xem danh sách công khai | Ac1, Ac2 | Duyệt, lọc và xem chi tiết danh sách công khai | Đã triển khai | `/lists`, `/lists/[slug]`, `/u/[username]/lists` |
| [9.4](9.4.quan-ly-bookmark.md) | Quản lý bookmark | Ac2 | Xem thống kê, sửa hàng loạt, xuất và nhập bookmark | Đã triển khai | `/profile/bookmarks`, `/profile/bookmarks/import` |
| [10.1](10.1.xem-ho-so-nguoi-dung-cong-khai.md) | Xem hồ sơ người dùng công khai | Ac1, Ac2 | Xem hồ sơ, tiểu sử, thống kê và tác phẩm của người dùng | Đã triển khai | `/u/[username]` |
| [10.2](10.2.theo-doi-bo-theo-doi-nguoi-dung.md) | Theo dõi / bỏ theo dõi người dùng | Ac2 | Theo dõi hoặc bỏ theo dõi một người dùng | Đã triển khai | `/u/[username]` |
| [10.3](10.3.chan-bo-chan-nguoi-dung.md) | Chặn / bỏ chặn người dùng | Ac2 | Chặn người dùng và quản lý danh sách đã chặn | Đã triển khai | `/u/[username]`, `/profile/blocked-users` |
| [10.4](10.4.xem-trang-tac-gia-cong-khai.md) | Xem trang tác giả công khai | Ac1, Ac2 | Xem trang tác giả với tác phẩm, số chương và điểm trung bình | Đã triển khai | `/authors/[slug]` |
| [10.5](10.5.ca-nhan-hoa.md) | Cá nhân hóa | Ac2 | Tùy chỉnh màu tên, font, kiểu avatar và nút hồ sơ | Đã triển khai | `/profile/customization` |
| [12.2](12.2.cai-dat-trinh-doc.md) | Cài đặt trình đọc | Ac1, Ac2 | Chỉnh theme, font, cỡ chữ, giãn dòng và TTS | Đã triển khai | Hộp thoại Reader settings |
| [13.1](13.1.gui-lien-he.md) | Gửi liên hệ | Ac1, Ac2 | Gửi tin nhắn tới hộp thư Contact của quản trị viên | Đã triển khai | `/contact` |
| [13.2](13.2.gui-yeu-cau-them-truyen.md) | Gửi yêu cầu thêm truyện | Ac1, Ac2 | Tìm truyện và gửi yêu cầu bổ sung vào hàng đợi | Đã triển khai | `/request` |
| [13.3](13.3.xem-rules-va-privacy.md) | Xem Rules và Privacy | Ac1, Ac2, Ac3, Ac4 | Đọc quy định cộng đồng và chính sách quyền riêng tư | Đã triển khai | `/rules`, `/privacy` |
| [14.2](14.2.xem-thong-ke-truyen.md) | Xem thống kê truyện | Ac3 | Xem số chương theo trạng thái và tổng số ký tự bản thảo | Đã triển khai | `/author/works/[id]/stats` |
| [15.1](15.1.quan-ly-hop-thu-lien-he.md) | Quản lý hộp thư liên hệ | Ac4 | Xem, đổi trạng thái và ghi chú tin nhắn liên hệ | Đã triển khai | `/admin/contact` |

## Tài liệu liên quan

- [`README.md`](README.md) — quy ước và mẫu chung của bộ tài liệu.
- [`kiem-thu-use-case.md`](kiem-thu-use-case.md) — kết quả kiểm thử 23 use case và bảng đối chiếu đặc tả gốc với bản triển khai.
