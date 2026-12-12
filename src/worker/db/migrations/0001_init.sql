-- Cấu trúc database ban đầu (docs/04-basic-design.md mục 4.1).
-- Thời gian lưu dạng chuỗi ISO 8601 theo giờ UTC (ví dụ 2026-11-17T08:30:00.000Z);
-- quy đổi sang giờ Việt Nam khi tính số liệu.
-- is_simulated = 1: dữ liệu mô phỏng; 0: dữ liệu thật. Không bao giờ trộn khi tính số liệu.

-- Mỗi dòng là một cuộc trò chuyện.
CREATE TABLE sessions (
  id                  TEXT PRIMARY KEY,               -- mã ngẫu nhiên, trình duyệt của khách giữ
  started_at          TEXT NOT NULL,
  last_active_at      TEXT NOT NULL,
  ip_hash             TEXT,                           -- IP đã băm kèm IP_SALT, không lưu IP gốc
  message_count       INTEGER NOT NULL DEFAULT 0,     -- số tin của khách
  handed_off          INTEGER NOT NULL DEFAULT 0,
  handoff_reason      TEXT,                           -- mã lý do chuyển người (mục 3.2 kế hoạch)
  has_negative        INTEGER NOT NULL DEFAULT 0,
  has_purchase_intent INTEGER NOT NULL DEFAULT 0,
  is_simulated        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sessions_started ON sessions (is_simulated, started_at);
CREATE INDEX idx_sessions_ip ON sessions (ip_hash, started_at);

-- Mỗi tin nhắn của khách (role = 'user') hoặc của bot (role = 'assistant').
CREATE TABLE messages (
  id              TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  created_at      TEXT NOT NULL,
  content         TEXT NOT NULL,                      -- đã che theo 4 lớp (mục 4.6)
  -- Các cột dưới chỉ dùng ở tin của bot: phiếu ghi chú
  category        TEXT,
  products        TEXT,                               -- danh sách mã sản phẩm, dạng JSON
  sources         TEXT,                               -- danh sách mã nguồn, dạng JSON
  needs_handoff   INTEGER,
  handoff_reason  TEXT,
  handoff_summary TEXT,                               -- tóm tắt cho nhân viên (phiếu, mục 3.3 kế hoạch)
  answered        INTEGER,
  sentiment       TEXT,
  purchase_intent INTEGER,
  -- Chỉ ở tin của bot: model, lượng chữ, chi phí, thời gian phản hồi
  model           TEXT,
  tokens_in       INTEGER,
  tokens_out      INTEGER,
  tokens_cached   INTEGER,
  cost_usd        REAL,
  ttft_ms         INTEGER,                            -- thời gian tới chữ đầu tiên
  total_ms        INTEGER,
  note_missing    INTEGER NOT NULL DEFAULT 0,         -- 1 = bot quên điền phiếu, dùng giá trị mặc định
  is_simulated    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_messages_session ON messages (session_id, created_at);
CREATE INDEX idx_messages_created ON messages (is_simulated, created_at);

-- Hành động của khách: 👍/👎, bấm link, chọn kênh liên hệ, bị giới hạn...
CREATE TABLE events (
  id           TEXT PRIMARY KEY,
  session_id   TEXT NOT NULL REFERENCES sessions(id),
  message_id   TEXT,
  type         TEXT NOT NULL,                         -- mã sự kiện (mục 3.2 kế hoạch)
  data         TEXT,                                  -- trường data tùy chọn của POST /api/events, dạng JSON
  created_at   TEXT NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_events_session ON events (session_id, created_at);
CREATE INDEX idx_events_type ON events (is_simulated, type, created_at);
CREATE INDEX idx_events_created ON events (is_simulated, created_at);

-- Cài đặt chạy thật. Hiện chỉ có bot_enabled.
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO settings (key, value, updated_at)
VALUES ('bot_enabled', '1', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- Số lần đăng nhập admin sai theo IP băm, để khóa tạm.
CREATE TABLE login_attempts (
  ip_hash        TEXT PRIMARY KEY,
  fail_count     INTEGER NOT NULL DEFAULT 0,
  last_failed_at TEXT,
  locked_until   TEXT
);
