# AI Health Shop Assistant

Mẫu trợ lý AI hỗ trợ khách hàng cho cửa hàng thực phẩm bảo vệ sức khỏe tại Việt Nam, dùng Claude để trả lời từ kho kiến thức đã cấu hình.

![Chat tư vấn sản phẩm](docs/images/chat-product.png)

![Dashboard dữ liệu mô phỏng](docs/images/dashboard.png)

## Điểm nổi bật

- **Chính sách an toàn cho hàng nhạy cảm:** tình huống khẩn cấp hướng dẫn gọi 115 trước tiên; bot không chẩn đoán, không tự đổi liều dùng và chỉ nêu công dụng có trong kho.
- **Đánh giá câu trả lời hai tầng:** cổng an toàn được kiểm tra bằng quy tắc; chất lượng nội dung được chấm riêng. Xem [bộ kiểm thử](eval/README.md).
- **Riêng tư và chi phí:** che dữ liệu định danh trước khi gửi AI/lưu trữ, giới hạn tần suất và đặt trần sử dụng theo ngày.

## Kiến trúc

```mermaid
flowchart LR
  C[Khách] --> W[Website và widget]
  A[Quản lý] --> D[Trang quản trị]
  W --> R[Cloudflare Worker + Hono]
  D --> R
  K[knowledge/] --> R
  R --> L[Claude API]
  R --> DB[(Cloudflare D1)]
```

## Chạy trên máy

1. Cài thư viện ở thư mục gốc: `npm ci`.
2. Cài thư viện cho script: `npm --prefix scripts ci`.
3. Sao chép `.dev.vars.example` thành `.dev.vars`, rồi điền `ANTHROPIC_API_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET` và `IP_SALT`. Không commit file này.
4. Tạo bảng D1 local: `npm run db:migrate:local`.
5. Chạy ứng dụng: `npm run dev`, sau đó mở `http://localhost:8787` (trang quản trị ở `/admin`).

Kiểm tra mã nguồn bằng `npm test`. Có thể tạo 90 ngày dữ liệu dashboard trên máy bằng `cd scripts && npx tsx seed-simulated.ts`.

## Thay thương hiệu và kho kiến thức

1. Sửa tên, website và kênh liên hệ trong `knowledge/contacts.json`.
2. Thay `knowledge/products.json` bằng sản phẩm của cửa hàng, giữ cấu trúc trường dữ liệu và chính sách trả lời.
3. Cập nhật bộ đề liên quan rồi chạy lại [đánh giá câu trả lời](eval/README.md) trước khi sử dụng.

## Deploy lên Cloudflare

1. Tạo D1: `npx wrangler d1 create ai-health-shop-assistant-db`, rồi điền `database_id` nhận được vào `wrangler.toml`.
2. Đặt bốn bí mật: `npx wrangler secret put ANTHROPIC_API_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `IP_SALT`.
3. Deploy: `npm run deploy`.

## Lưu ý

- Mỗi lượt chat gọi Claude API; các giới hạn trong `wrangler.toml` giúp kiểm soát chi phí nhưng chủ sở hữu vẫn cần theo dõi mức dùng thực tế.
- Khi kho vượt vài chục sản phẩm, nên chuyển từ đưa toàn bộ kho vào prompt sang tìm theo đoạn liên quan.
- Đây không phải công cụ tư vấn y tế và không thay thế nhân viên y tế.

## Điểm mở rộng

- Đổi nhà cung cấp model và chạy lại toàn bộ bộ kiểm thử.
- Cho nhân viên trả lời trực tiếp trong khung chat.
- Thêm màn hình soạn và kiểm duyệt kho kiến thức.

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [01. Phạm vi và chính sách](docs/01-requirements.md) | Bài toán, chính sách trả lời và quyền riêng tư |
| [02. Kiến trúc hệ thống](docs/02-architecture.md) | Thành phần, luồng xử lý và hạ tầng |
| [03. User flow](docs/03-user-flows.md) | Luồng khách và người quản lý |
| [04. Basic design](docs/04-basic-design.md) | Màn hình, API và dữ liệu |
| [05. Lựa chọn thiết kế](docs/05-design-decisions.md) | Lý do và đánh đổi kỹ thuật |
| [Bộ kiểm thử câu trả lời](eval/README.md) | Bộ đề, cách chạy và cách đọc kết quả |

Thương hiệu, sản phẩm và số liệu là giả lập để minh họa.

## Góp ý

Chào đón góp ý và báo lỗi qua Issues của repository.

## License

Phát hành theo [MIT License](LICENSE).

## English summary

This repository is a reference AI customer-support assistant for a Vietnamese health-supplement shop.
It runs on Cloudflare Workers and D1, with a Claude-powered assistant and a lightweight web interface.
Answers are restricted to the configured knowledge base and follow safety policies for sensitive products.
The project includes privacy masking, daily usage limits, an analytics dashboard, and answer evaluation.
Replace the sample contacts and products, then rerun the evaluation before using it for a real store.
