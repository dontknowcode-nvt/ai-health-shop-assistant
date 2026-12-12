-- Trần cứng toàn hệ thống mỗi ngày và dọn dữ liệu cũ, để spam không làm hết quota D1 miễn phí.

-- Bộ đếm theo ngày (giờ Việt Nam, YYYY-MM-DD): mỗi ngày một dòng, cộng dồn bằng UPSERT.
-- Kiểm tra trần chỉ đọc đúng một dòng này, không đếm lại cả bảng messages/events.
CREATE TABLE usage_daily (
  day      TEXT PRIMARY KEY,
  sessions INTEGER NOT NULL DEFAULT 0,   -- phiên mới tạo
  messages INTEGER NOT NULL DEFAULT 0,   -- tin của khách đã qua kiểm tra (được gửi AI)
  events   INTEGER NOT NULL DEFAULT 0    -- hành động ghi qua POST /api/events
);

-- Dọn dòng khóa đăng nhập cũ theo thời điểm sai gần nhất, đi theo chỉ mục.
CREATE INDEX idx_login_attempts_failed ON login_attempts (last_failed_at);
