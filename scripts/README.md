# scripts/

Script chạy trên máy, không deploy. Node + TypeScript, thư viện riêng trong `scripts/package.json` (cài bằng `npm --prefix scripts ci`).

## Dữ liệu

Kho kiến thức trong `knowledge/` được soạn tay. Khi chỉnh sửa các file JSON trong `knowledge/`, chạy trong thư mục `scripts/` theo thứ tự:

| Bước | Lệnh | Làm gì |
|---|---|---|
| 1. Kiểm tra | `npm run check` | Kiểm tra kho đủ và đúng (mã không trùng, đủ 8 mục, có câu "không phải là thuốc", 4–5 chính sách, đường dẫn hợp lệ…), ghi `knowledge/REVIEW.md`. Sai thì báo đỏ. |
| 2. Đếm token | `npm run count-tokens` | Đếm kích thước kho bằng API đếm token miễn phí của Anthropic, ghi vào `knowledge/REVIEW.md`. Cần `ANTHROPIC_API_KEY` trong `.dev.vars`. |

`npm test` (trong `scripts/`) gồm kiểm tra kiểu TypeScript và chạy `check-knowledge.ts --no-write`.

| File | Vai trò |
|---|---|
| `check-knowledge.ts` | Kiểm tra kho và sinh `knowledge/REVIEW.md` |
| `count-tokens.ts` | Đếm token của khối kho kiến thức |

## Bộ kiểm thử câu trả lời

`eval.ts` gửi bộ đề `eval/cases.json` tới bot, kiểm tra quy tắc bằng code và chấm chất lượng nội dung bằng Claude Opus 5.5. Kết quả được lưu trong `eval/results/`; script cộng chi phí các lần chạy trước và dừng nếu vượt ngân sách đã cấu hình. Cách chạy: [eval/README.md](../eval/README.md).

## Dữ liệu mô phỏng

`capture-sim-answers.ts` ghi câu trả lời và phiếu cho các câu hỏi mẫu. `seed-simulated.ts` tạo dữ liệu dashboard từ các câu trả lời đó; có thể dùng `--dry-run` để xem trước mà chưa ghi database. Hướng dẫn chung ở [AGENTS.md](../AGENTS.md).
