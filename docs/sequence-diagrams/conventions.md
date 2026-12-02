# Quy ước thiết kế sequence diagram

Các sơ đồ trong thư mục này là thiết kế backend dự kiến, lấy từng use case làm căn cứ nghiệp vụ. Không coi browser storage hiện tại là database production, cũng không coi hợp đồng kiến trúc cũ là quyền để thay nghiệp vụ đã chốt.

## Mức chi tiết

- Tác nhân → Frontend → API (Guard/Controller) → Service → Database qua repository. Chỉ thêm worker/media/notification khi luồng cần.
- Gộp hạ tầng không thuộc trọng tâm vào lifeline có tên rõ; không tạo microservice chỉ vì có một lifeline.
- Database không gửi thẳng dữ liệu tới browser. Mũi tên trả về cần đi qua service và API.
- Dùng autonumber, tên tác vụ cụ thể, alt/opt/loop/par khi phù hợp. Không dựa vào cú pháp UML `ref` vì renderer Mermaid đang dùng không hỗ trợ.
- Mỗi UC có README riêng chứa nguồn nghiệp vụ, mapping API, giả định, nhánh lỗi và hậu điều kiện. Sơ đồ không cần lặp mọi thao tác hover nhưng không bỏ qua hiệu ứng lưu/điều hướng quan trọng.

## Quyền, version và transaction

- Kiểm tra token cùng phiên/tài khoản hiện hành ở request boundary; service recheck ownership/lock/deleted/version trong transaction. Không tin role, owner hoặc trạng thái từ localStorage.
- 404 khi không được phép khám phá tài nguyên; 403 khi có thể trả lỗi thiếu quyền mà không lộ tài nguyên. Version cũ là 409, không tự cập nhật expectedVersion rồi retry.
- Protocol khóa phải thống nhất: work trước chapter, nhiều chapter/work dùng thứ tự ID cố định. Quota theo tài khoản phối hợp khóa với mọi thao tác làm tăng số Draft.
- Commit toàn bộ metadata và liên kết cùng nhau; batch phải validate toàn nhóm trước commit. Không mô tả nhiều HTTP request độc lập như một transaction.
- API success chỉ sau DB commit. Ghi sự kiện bằng outbox trong cùng transaction, relay và các side effect sau commit, xử lý lặp an toàn.
- Timeout sau khi có thể đã commit là chưa biết kết quả, cần đối soát. Khóa nút hoặc X-Request-ID không đủ thay idempotency protocol.

## Tệp và kiểm tra

- `.mmd` là nguồn chỉnh sửa, `.svg` là bản xem. README chứa cùng nội dung Mermaid. Chỉnh xong phải đồng bộ cả ba.
- SVG chỉ là hình xuất từ Mermaid, không phải code frontend hay bằng chứng backend đã chạy.
- Mọi chỗ cần thêm endpoint, đổi request/response, nới giới hạn hoặc chọn policy phải ghi rõ là đề xuất. Không sửa OpenAPI/use case trong lúc vẽ nếu chưa được yêu cầu đồng bộ chúng.
