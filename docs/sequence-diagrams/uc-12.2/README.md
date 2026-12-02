# UC12.2 Cài đặt trình đọc — sequence diagrams

**Route:** Reader settings trong trang đọc novel/comic.

**Nguồn:** [Use case](../../use-case/12.2.cai-dat-trinh-doc.md), [API_SPEC](../../API_SPEC.md), [database](../../DATABASE.md).

Cài đặt đọc lưu ở localStorage `chikari-reader-settings` theo browser profile, không có backend đồng bộ. Guest và Member dùng chung bản lưu trong cùng trình duyệt. Đăng nhập/đăng xuất không thay bản này; đổi thiết bị/xóa storage có thể về mặc định. Lỗi đọc dùng defaults, lỗi ghi vẫn áp dụng state hiện tại. Preview tác giả không ghi storage/settings API hoặc hoạt động đọc. Các tùy chọn cảnh báo tác giả thuộc tài khoản là luồng riêng.

Font Default/Georgia/Lora/Dyslexic; fontSize12–32, lineHeight1.2–2.4, spacing0–3, textWidth20–100%; comic stripWidth10–100, stripGap0–100. Màu/enum được kiểm, số được clamp khi nạp. Reset đưa về defaults; reader theme độc lập theme website. Speaking/fullscreen/pin và ảnh nền là state tạm, không lưu server. Giọng/dịch dùng công cụ hiện có, không thay metadata truyện.

Continuous scroll chỉ điều hướng khi có next, panel đóng, chưa Comments/navigating, trang cuộn được, scrollY>100 và cách đáy toàn trang<=12px. Không nối các chương vào cùng DOM; chương ngắn có thể không đủ điều kiện. Comic Auto scroll Off/Creep/Jump cuộn trang, dừng khi mở panel hoặc reduced motion. Comments novel giữ chặn chuyển đến khi reader remount.

Nguồn `.mmd`, khối Mermaid dưới đây và `.svg` phải khớp. Render hình không chứng minh backend cài đặt tồn tại; UC này không cần database.

## Áp dụng và ghi nhớ

[Nguồn](01-display-settings.mmd) · [SVG](01-display-settings.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người đọc
    participant UI as Reader settings
    participant State as Reader state
    participant Store as Browser storage
    Note over UI,Store: Khi khởi tạo reader, nạp settings trước khi người dùng mở panel
    UI->>Store: Đọc chikari-reader-settings
    alt Bản lưu hợp lệ
        Store-->>UI: Settings đã parse, clamp số và kiểm enum, màu
    else Hỏng hoặc không đọc được
        Store-->>UI: Không dùng bản lưu, giữ defaults
    end
    User->>UI: Nhấn Settings hoặc s khi không nhập liệu
    UI-->>User: Settings, các tùy chọn theo novel hoặc comic
    User->>UI: Đổi Paper, Sepia, Night hoặc điều chỉnh hiển thị
    UI->>State: Áp dụng ngay nền, chữ, font, spacing hoặc kích thước ảnh
    Note over UI,State: Settings vùng đọc độc lập theme website, novel có Pin settings, ngôn ngữ dịch không sửa metadata truyện
    alt Author preview
        UI->>UI: Không ghi storage và không gửi API settings
    else Đọc thông thường
        UI->>Store: Ghi settings hợp lệ của trình đọc
        alt Lưu được
            Store-->>UI: Thành công
        else Lỗi lưu
            Store-->>UI: Lỗi storage
            UI->>State: Vẫn giữ tùy chọn trong trang, không hứa khôi phục sau reload
        end
    end
    opt Reset settings
        User->>UI: Nhấn Reset settings
        UI->>State: Áp dụng defaults, trở lại nội dung gốc nếu đang dịch
        UI->>Store: Ghi defaults nếu không preview và storage khả dụng
    end
    User->>UI: Close settings
    UI-->>User: Đóng panel, giữ thay đổi đang áp dụng
    Note over UI,Store: Lưu theo browser profile, dùng chung giữa tài khoản. Đăng nhập hoặc đăng xuất giữ settings, không gọi API settings
```

## Màu và công cụ trình duyệt

[Nguồn](02-background-and-browser-tools.mmd) · [SVG](02-background-and-browser-tools.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người đọc novel
    participant UI as Reader settings và Listen
    participant Browser as Browser APIs
    participant State as Reader state
    User->>UI: Chỉnh Background color, Auto text color hoặc Text color
    UI->>State: Áp dụng nền và màu chữ ngay trong vùng đọc
    Note over UI,State: Chọn Text color thủ công tắt Auto text color, không đổi theme website
    opt Text-to-speech hoặc Listen
        User->>UI: Bật hoặc tắt đọc thành tiếng
        alt Không hỗ trợ speechSynthesis
            UI-->>User: Text-to-speech is not supported in this browser.
        else Đang đọc và người dùng tắt
            UI->>Browser: Cancel speech
            UI->>State: speaking false
        else Bắt đầu đọc
            UI->>Browser: Speak văn bản chương bằng giọng trình duyệt
            alt Kết thúc bình thường
                Browser-->>UI: onend
                UI->>State: speaking false
            else Không có giọng hoặc speech lỗi
                Browser-->>UI: onerror
                UI-->>User: No speech voice is available in this browser.
            end
        end
    end
    opt Fullscreen
        User->>UI: Nhấn icon Fullscreen trên thanh bên phải
        UI->>Browser: Request hoặc exit fullscreen
        alt Thành công
            Browser-->>UI: Fullscreen state mới
        else Không hỗ trợ hoặc request bị từ chối
            Browser-->>UI: Không thực hiện được
            UI-->>User: Fullscreen is unavailable in this browser.
        end
    end
    Note over UI,Browser: Speech dùng ngôn ngữ hiện tại và Volume, không thay metadata truyện
    Note over User,UI: Dictionary temporarily unavailable bị khóa, Pin settings chỉ đổi layout tại trang
    Note over UI,Browser: Rời trang dừng speech, không ghi hoạt động trong author preview
```

## Continuous scroll và Auto scroll

[Nguồn](03-continuous-and-auto-scroll.mmd) · [SVG](03-continuous-and-auto-scroll.svg)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người đọc
    participant UI as Reader settings
    participant Page as Reader và scroll listener
    participant Router as Router
    participant API as Catalog API
    User->>UI: Bật Continuous scroll rồi Close settings
    UI->>Page: continuous true, panel đóng
    loop Mỗi scroll event khi chế độ bật
        Page->>Page: Kiểm next, panel, commentsActive, navigating và vị trí
        alt Không có next hoặc panel mở hoặc đã nhấn Comments
            Page->>Page: Không chuyển chương
        else Trang không cuộn được hoặc scrollY chưa hơn 100 hoặc cách đáy hơn 12 px
            Page->>Page: Không chuyển chương
        else Đủ tất cả điều kiện và chưa điều hướng
            Page->>Page: Đặt navigating true để tránh chuyển lặp
            Page->>Router: Mở chương next công khai
            Router->>API: Tải chương theo luồng UC6.2, kiểm lại quyền
            API-->>Router: PublishedChapter hoặc không khả dụng
            Router-->>Page: Hiển thị chương mới hoặc lỗi, giữ settings
        end
    end
    Note over User,Page: Đáy là đáy toàn trang gồm bình luận, không chỉ cuối văn bản. Chương ngắn có thể không đủ điều kiện
    opt Comic Auto scroll
        User->>UI: Chọn Off, Creep hoặc Jump
        UI->>Page: Cập nhật chế độ cuộn trang
        alt Off hoặc panel mở hoặc prefers-reduced-motion
            Page->>Page: Dừng timer, không tự cuộn
        else Creep
            Page->>Page: Cuộn 2 px mỗi 40 ms khi còn ở reader
        else Jump
            Page->>Page: Cuộn khoảng 80 phần trăm chiều cao màn hình mỗi 5 giây
        end
    end
    Note over UI,Page: Auto scroll tạo scroll event, chỉ Continuous scroll mới cho phép chuyển chương khi đủ điều kiện
    Note over Page,Router: Rời trang dọn timer và listener. Comments của novel giữ chặn chuyển cho đến khi remount reader
```
