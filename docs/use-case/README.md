# Đặc tả use case — NovelVerse

Bộ tài liệu use case đã được hợp nhất từ các nhánh `khiem`, `trinhson`, `zap` và toàn bộ tệp Word
(`.docx`) đã được chuyển sang Markdown. Các tệp `<mã>.<tên>.md` dùng chung một mẫu; phần đặc tả
tác giả được mô tả trong bộ 3.x bên dưới.

## Cấu trúc thư mục

```
docs/use-case/
├── README.md              quy ước mô tả luồng
├── use-case-list.md       bảng tra cứu tác nhân, use case và route
├── kiem-thu-use-case.md   báo cáo kiểm thử
└── <mã>.<tên>.md          đặc tả hiện hành
```

Tên tệp theo mẫu `<mã use case>.<tên-kebab-case>.md`, ví dụ `1.1.dang-ky.md`. Mã use case dùng
dấu chấm giữa chương và số thứ tự (`3.4`, `14.2`), giữ nguyên như bảng use case.

## Mẫu mô tả luồng use case

Bộ use case 3.x mô tả thao tác của người dùng và phản hồi của giao diện theo thứ tự:

1. Bảng đầu: mã, route hiện tại, tác nhân, trạng thái triển khai.
2. Mục đích.
3. Tiền điều kiện: trạng thái cần có trước khi bắt đầu.
4. Luồng thành công chính: bảng bước, thao tác, phản hồi.
5. Luồng thay thế, hủy và lỗi: sự kiện cụ thể và phản hồi tương ứng.
6. Hậu điều kiện thành công, hủy và thất bại.

Kiểm tra trường nhập và hạn mức nằm tại nhánh của thao tác tạo/lưu/xuất bản. Không dùng bảng
“Điều kiện cần và đủ”, bảng Rules hoặc tham chiếu C#/R# trong 3.x. Giữ nguyên nhãn giao diện,
viết diễn giải bằng tiếng Việt. Chi tiết triển khai nằm trong tài liệu kỹ thuật riêng.

## Bộ use case tác giả

- [3.1 — Tạo truyện mới](3.1.tao-truyen-moi.md).
- [3.2 — Cập nhật trạng thái truyện](3.2.cap-nhat-trang-thai-truyen.md).
- [3.3 — Ẩn, hiện và xóa truyện](3.3.an-xoa-truyen.md).
- [3.4 — Quản lý chương truyện](3.4.quan-ly-chuong-truyen.md).
- [3.5 — Quản lý chi tiết truyện](3.5.quan-ly-chi-tiet-truyen.md).

## Nguồn thống nhất UC3.x

Bộ 3.x lấy nhánh `khiem` và các quyết định đã duyệt làm căn cứ. Đặc tả mô tả luồng đích; trường Tình trạng phân biệt backend đã có với UI chưa nối API. 14.1 nằm trong 3.5; 14.3 nằm trong 3.4. Các trang địa chỉ cũ chỉ chuyển tiếp. Xem [hồ sơ chuẩn bị](../superpowers/implementation/2026-11-12-uc3-backend-readiness.md).
