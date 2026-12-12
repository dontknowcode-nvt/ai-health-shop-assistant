# src/

Mã nguồn ứng dụng: một Cloudflare Worker phục vụ cả API lẫn trang web tĩnh (`docs/04-basic-design.md` mục 4.8).

| Thư mục | Nội dung |
|---|---|
| `worker/index.ts` | Định tuyến (Hono), `GET /api/health` |
| `worker/chat/` | `/api/chat`, `/api/config`: kiểm tra đầu vào (`guard.ts`), che dữ liệu (`pii.ts`), prompt, phiếu ghi chú (`note.ts`), dựng lịch sử (`history.ts`), điều phối (`orchestrator.ts`) |
| `worker/knowledge/` | "Ổ cắm" kho kiến thức, dựng link từ mã, chọn bài "Đọc thêm" |
| `worker/admin/` | Đăng nhập, số liệu dashboard, hội thoại, kho kiến thức, cài đặt |
| `worker/events.ts` | `POST /api/events` |
| `worker/db/migrations/` | Cấu trúc bảng D1 |
| `public/` | `index.html` + `widget.js`, `widget.css` (khung chat), `about.html` (Về dự án), `admin/` (trang admin), `vendor/` (Chart.js) |
| `shared/` | Dựng văn bản kho kiến thức, dùng chung cho Worker và script |

Kiểm thử nằm cạnh code (`*.test.ts`), chạy bằng `npm test` ở thư mục gốc.
