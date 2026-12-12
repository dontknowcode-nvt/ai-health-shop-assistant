# 03. User flow

Trạng thái: **đã chốt** 17/11/2026

Mọi bước đều ghi sự kiện để thống kê. Phiên tự đóng sau 30 phút không hoạt động.

## 1. Luồng của khách

```mermaid
flowchart TD
  S([Khách mở trang demo]) --> G["Widget: lời chào · câu hỏi gợi ý<br/>· thông báo dữ liệu · nút Gặp nhân viên"]
  G --> Q[/Khách gõ câu hỏi/]
  G --> HB["Bấm Gặp nhân viên"] --> HO
  Q --> V{"Kiểm tra đầu vào<br/>bot bật? · tần suất · độ dài"}
  V -- "Không đạt" --> HO
  V -- "Đạt" --> B["Claude phân loại và trả lời<br/>(cùng một lượt)"]
  B --> C{Loại câu hỏi}
  C -- "Khẩn cấp" --> E["Hướng dẫn gọi 115 ngay + hotline<br/>Không tư vấn sản phẩm"]
  C -- "Sản phẩm, mua hàng" --> A["Trả lời + link nguồn<br/>+ câu cảnh báo khi nói công dụng"]
  C -- "Sức khỏe nhạy cảm" --> SH["Nhắc đối tượng, lưu ý trên nhãn<br/>+ khuyên hỏi bác sĩ + đề nghị chuyển người"]
  C -- "Không có thông tin,<br/>cần hệ thống nội bộ" --> HO
  C -- "Ngoài phạm vi" --> R["Từ chối lịch sự + gợi ý"]
  A --> F["👍/👎 · hỏi tiếp"]
  SH --> F
  R --> F
  F --> Q
  HO["Chuyển người: nút Zalo · Messenger · Hotline"]
```

## 2. Luồng của admin

```mermaid
flowchart TD
  L([Mở /admin]) --> P{Mật khẩu đúng?}
  P -- "Không" --> L
  P -- "Có" --> D["Dashboard chỉ số<br/>(dữ liệu thật + dữ liệu mô phỏng có nhãn)"]
  D --> CV["Danh sách hội thoại<br/>(đã che SĐT, email)"]
  D --> UQ["Câu hỏi chưa trả lời được"]
  D --> KS["Bật/tắt bot"]
  KS -- "Tắt" --> OFF["Widget chỉ hiện các kênh liên hệ"]
  UQ -. "ngoài ứng dụng" .-> UPD["Bổ sung knowledge/ → chạy kiểm thử → deploy"]
```

## 3. Không làm ở bản này

- Admin chat trực tiếp với khách
- Gửi hội thoại sang Zalo/Messenger qua API
- Sửa dữ liệu kiến thức trên trang admin
- Đăng nhập hoặc định danh khách
