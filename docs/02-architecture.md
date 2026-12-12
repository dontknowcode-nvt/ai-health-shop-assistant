# 02. Kiến trúc hệ thống

Ứng dụng dùng một Cloudflare Worker cho API và trang web tĩnh. Worker đọc kho kiến thức đã đóng gói cùng ứng dụng, gọi Claude để tạo câu trả lời, rồi ghi dữ liệu vận hành vào Cloudflare D1.

## 1. Sơ đồ tổng thể

```mermaid
flowchart LR
  K["Khách"] --> UI["Trang web và widget<br/>HTML/CSS/JavaScript"]
  A["Người quản lý"] --> ADM["Trang quản trị<br/>JavaScript + Chart.js"]
  UI --> API["Cloudflare Worker<br/>Hono"]
  ADM --> API
  API --> CHECK["Kiểm tra đầu vào<br/>trạng thái · giới hạn"]
  CHECK --> FLOW["Điều phối chat<br/>prompt · lịch sử · phiếu"]
  KB["knowledge/"] --> FLOW
  FLOW <--> CLAUDE["Claude API"]
  API --> DB[("Cloudflare D1")]
  UI -. "Nút chuyển người" .-> CONTACT["Các kênh liên hệ"]
```

## 2. Thành phần

| Thành phần | Trách nhiệm | Công nghệ |
|---|---|---|
| Trang khách và widget | Hiển thị hội thoại, gợi ý câu hỏi, nguồn, cảnh báo, đánh giá và kênh liên hệ | HTML, CSS, JavaScript |
| Trang quản trị | Hiển thị dashboard, hội thoại, kho kiến thức và cài đặt bot | HTML, JavaScript, Chart.js |
| API | Phục vụ trang tĩnh, tiếp nhận hội thoại và sự kiện, cung cấp dữ liệu quản trị | Cloudflare Workers, Hono |
| Kiểm tra đầu vào | Xác nhận bot đang bật và áp dụng giới hạn trước khi gọi AI | Worker |
| Điều phối hội thoại | Kết hợp quy tắc, kho kiến thức và lịch sử; gọi Claude; xử lý phiếu và liên kết | Worker, `@anthropic-ai/sdk` |
| Kho kiến thức | Lưu sản phẩm, chính sách, thông tin liên hệ và liên kết bài đọc thêm | JSON trong `knowledge/` |
| Cơ sở dữ liệu | Lưu phiên, tin nhắn, sự kiện, cài đặt và số liệu giới hạn | Cloudflare D1 |
| Bộ kiểm thử | Kiểm tra quy tắc bằng code và đánh giá chất lượng câu trả lời | `eval/`, script TypeScript |

## 3. Luồng một tin nhắn

1. Trình duyệt gửi tin nhắn cùng mã phiên ẩn danh đến Worker.
2. Worker kiểm tra trạng thái bot, giới hạn phiên và giới hạn tin nhắn. Tin không hợp lệ được trả lời bằng thông báo phù hợp, không gọi AI.
3. Với tin hợp lệ, Worker che thông tin định danh, rồi gửi quy tắc, kho kiến thức và các lượt hội thoại gần nhất cho Claude.
4. Câu trả lời được truyền dần về trình duyệt. Phiếu ghi chú kèm theo được xử lý để xác định loại câu hỏi, nguồn, sản phẩm, cảnh báo và việc chuyển người.
5. Worker dựng liên kết từ mã trong kho kiến thức, che dữ liệu cần thiết trước khi lưu và ghi sự kiện vào D1.

## 4. Hạ tầng và dữ liệu

- Worker phục vụ cả API lẫn giao diện tĩnh; D1 được gắn trực tiếp với Worker.
- Bí mật của ứng dụng được cấu hình phía máy chủ. Trình duyệt không nhận API key.
- Nội dung `knowledge/` được đóng gói cùng ứng dụng và chuyển thành văn bản đưa vào prompt. Cách này đơn giản khi kho còn gọn; cấu trúc kho tách biệt để có thể chuyển sang truy xuất theo hai bước nếu dữ liệu tăng đáng kể.
- Dữ liệu định danh được che trước khi gửi cho AI và trước khi ghi vào D1. IP gốc không được lưu.
- Dữ liệu thật và dữ liệu mô phỏng được đánh dấu riêng. Tác vụ định kỳ dọn dữ liệu thật quá hạn.
- Prompt caching giảm phần nội dung lặp lại giữa các lượt. Model và mức suy nghĩ được cấu hình trong Worker.

## 5. Bảo mật và giới hạn

- Tin nhắn khách là dữ liệu đầu vào, không thể ghi đè các quy tắc của hệ thống.
- Claude chỉ tạo câu trả lời và phiếu ghi chú; ứng dụng không cấp công cụ để thay đổi dữ liệu hay gửi thông tin ra ngoài.
- Giới hạn độ dài, tần suất, số lượt mỗi phiên và mức sử dụng toàn hệ thống giúp hạn chế lạm dụng.
- Trang quản trị yêu cầu mật khẩu; cookie đăng nhập được ký và giới hạn thời gian sử dụng.
- Liên kết sản phẩm và chính sách do code dựng từ dữ liệu đã kiểm tra, tránh phụ thuộc vào URL do AI tạo.

## 6. Khả năng mở rộng

Các ranh giới giữa API, điều phối hội thoại và kho kiến thức cho phép thay đổi từng phần mà không viết lại toàn bộ ứng dụng. Khi kho kiến thức lớn hơn, có thể truy xuất danh mục trước rồi chỉ đưa nội dung phù hợp vào prompt; các kênh khác cũng có thể dùng chung phần điều phối.

Các lựa chọn thiết kế và đánh đổi được ghi trong [05-design-decisions.md](./05-design-decisions.md).
