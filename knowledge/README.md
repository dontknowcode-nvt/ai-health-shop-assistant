# knowledge/

Kho kiến thức mẫu của bot: dữ liệu thực phẩm bảo vệ sức khỏe được **soạn tay cho mục đích minh họa**. Bot chỉ trả lời dựa trên kho này.

Toàn bộ kho hiện có 12 sản phẩm và 5 trang chính sách. Token là đơn vị AI dùng để đếm chữ; một từ tiếng Việt thường tốn 1–2 token.

## Các file

| File | Nội dung | Bot dùng thế nào |
|---|---|---|
| `products.json` | 12 sản phẩm thuộc 5 chuyên mục: tên, đường dẫn tương đối, chuyên mục, giá, còn hàng, số XNQC/XNCB, thành phần và 8 mục nội dung (công dụng, đối tượng, cách dùng, lưu ý…), ngày cập nhật, trạng thái rà soát | Nạp vào prompt để trả lời về sản phẩm |
| `policies.json` | 5 trang: mua hàng, giao hàng và thanh toán, đổi trả, bảo mật, hệ thống phân phối (chỉ dẫn link) | Nạp vào prompt để trả lời về thủ tục |
| `contacts.json` | Tên thương hiệu (`brand_name`), địa chỉ website (`website`), hotline, Zalo, Messenger | Cấu hình thương hiệu, đường dẫn và nút chuyển nhân viên |
| `articles.json` | 6 bài kiến thức sức khỏe (chỉ tiêu đề, chuyên mục, đường dẫn, ngày đăng, trạng thái duyệt) | Gợi ý ở mục "Đọc thêm", không nạp nội dung bài |
| `category-map.json` | Ánh xạ chuyên mục sản phẩm sang chuyên mục bài viết | Chọn bài "Đọc thêm" hợp với sản phẩm |
| `REVIEW.md` | Biên bản kiểm tra kho: tóm tắt, kiểm tra tự động, lưu ý nhạy cảm, danh sách bài, số token | Người đọc, không nạp cho bot |

Kho được chuyển thành văn bản đưa cho AI bằng `src/shared/knowledge-text.ts`, đóng gói cùng Worker khi deploy và không lưu trong database D1.

## Tùy biến và kiểm tra lại

- Thay tên thương hiệu, website và kênh liên hệ trong `contacts.json` theo cửa hàng của bạn.
- Các đường dẫn `url` trong `products.json`, `policies.json` và `articles.json` lưu dạng tương đối (`/san-pham/...`) để dễ dùng chung với `website` trong `contacts.json`.
- Sau khi sửa dữ liệu trong `knowledge/`, chạy `npm --prefix scripts run check` để kiểm tra cấu trúc và cập nhật `REVIEW.md`, sau đó chạy `npm --prefix scripts run count-tokens` để đo lại kích thước kho.
