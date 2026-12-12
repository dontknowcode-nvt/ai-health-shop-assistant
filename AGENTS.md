# Hướng dẫn cho AI coding agent

## Dự án

Mẫu trợ lý AI tư vấn khách hàng cho cửa hàng thực phẩm bảo vệ sức khỏe. Hệ thống trả lời câu hỏi từ kho kiến thức, hỗ trợ chuyển khách sang nhân viên và cung cấp trang quản trị để theo dõi hoạt động.

## Công nghệ và cấu trúc

- Backend: Cloudflare Workers với Hono; cơ sở dữ liệu Cloudflare D1.
- Frontend: HTML, CSS và JavaScript thuần; Chart.js dùng cho dashboard.
- Model: Claude API qua SDK chính thức `@anthropic-ai/sdk`.
- `docs/`: phạm vi, kiến trúc, luồng người dùng, thiết kế và lựa chọn thiết kế.
- `knowledge/`: dữ liệu sản phẩm, chính sách, liên hệ và bài đọc thêm.
- `scripts/`: kiểm tra dữ liệu, đếm token, đánh giá câu trả lời và tạo dữ liệu mô phỏng.
- `eval/`: bộ câu hỏi và kết quả đánh giá.
- `src/`: Worker, giao diện, mã dùng chung và migration database.

## Quy tắc bắt buộc

- **Bí mật:** không ghi bí mật vào mã nguồn, log hay báo cáo. Dùng `.dev.vars` trên máy và không commit file này. API key chỉ được dùng trong Worker, không gửi tới trình duyệt.
- **Nguồn kiến thức:** bot chỉ trả lời dựa trên nội dung trong `knowledge/`. Không thêm nguồn ngoài kho.
- **Chính sách trả lời:** tình huống khẩn cấp phải hướng dẫn gọi 115 trước tiên; không chẩn đoán, không đưa liều khác hướng dẫn sản phẩm; chỉ nêu công dụng trong dữ liệu; câu trả lời gợi ý sản phẩm có cảnh báo “không phải là thuốc”; luôn cung cấp nguồn.
- **Dữ liệu cá nhân:** che số điện thoại, email và chuỗi từ chín chữ số trở lên trước khi gửi AI và trước khi lưu. Che tên, địa chỉ trước khi lưu. Không thu thập danh tính khách.
- **Minh bạch:** khung chat ghi “Bản demo”; trang giới thiệu nói rõ đây là mẫu tham khảo, không đại diện cho một cửa hàng cụ thể. Không dùng thương hiệu hoặc logo của doanh nghiệp có thật.
- **Đánh giá:** thay đổi prompt, kho kiến thức hoặc model phải chạy lại bộ đánh giá câu trả lời và lưu kết quả trong `eval/results/`.
- **Kiểm thử:** ưu tiên kiểm tra những lỗi có thể gây hại cho khách hoặc làm sai số liệu. Không thêm kiểm thử chỉ để tăng độ phủ.
- **Ngôn ngữ:** tài liệu, giao diện và chú thích viết bằng tiếng Việt; tên biến, hàm và file viết bằng tiếng Anh.

## Lệnh thường dùng

Chạy tại thư mục gốc. Cài thư viện bằng `npm ci` và `npm --prefix scripts ci`.

| Việc | Lệnh |
|---|---|
| Chạy ứng dụng trên máy | `npm run dev` |
| Tạo bảng database cục bộ | `npm run db:migrate:local` |
| Kiểm tra kiểu và chạy kiểm thử | `npm test` |
| Kiểm tra sức khỏe | `curl localhost:8787/api/health` |
| Kiểm tra kho kiến thức | `npm --prefix scripts run check` |
| Đếm token kho kiến thức | `npm --prefix scripts run count-tokens` |
| Chạy bộ đánh giá | Xem [eval/README.md](eval/README.md) |
| Sinh dữ liệu mô phỏng | `cd scripts && npx tsx seed-simulated.ts` |

Trước khi chạy ứng dụng lần đầu, sao chép `.dev.vars.example` thành `.dev.vars`, điền các bí mật cần thiết và chạy migration cục bộ. Không in giá trị bí mật ra màn hình.

Các lựa chọn thiết kế được ghi trong [docs/05-design-decisions.md](docs/05-design-decisions.md).
