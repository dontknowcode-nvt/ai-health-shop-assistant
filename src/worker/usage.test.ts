// Trần cứng toàn hệ thống và chi phí đọc của các truy vấn chạy ở mỗi tin nhắn.
// Nếu đỏ: spam làm hết quota D1 miễn phí của cả tài khoản (demo và các dự án khác ngừng chạy trong ngày,
// hoặc thành tiền nếu lên gói trả phí), hoặc khách thật bị chặn oan.
// Chạy trên SQLite của Node với đúng migration của D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IP_TODAY_SQL } from "./chat/guard";
import {
  bumpUsageSql,
  checkChatStart,
  eventAllowed,
  IP_SESSIONS_TODAY_SQL,
  READ_USAGE_SQL,
  SESSION_EVENTS_SQL,
  usageFromRow,
  type DailyLimits,
} from "./usage";
import { PURGE_LOGIN_SQL, PURGE_ROUND_SQL, PURGE_USAGE_SQL } from "./retention";
import { freshDb } from "./db/test-db";

const L: DailyLimits = {
  maxSessionsDay: 300,
  maxMessagesDay: 1000,
  maxEventsDay: 3000,
  maxSessionsPerIpDay: 100,
  maxEventsPerSession: 100,
};
const ZERO = { sessions: 0, messages: 0, events: 0 };

test("trần ngày: cho qua đến sát trần, chặn từ trần; phiên đang chạy không bị trần phiên chặn", () => {
  const start = (usage: Partial<typeof ZERO>, newSession: boolean, ipSessionsToday = 0) =>
    checkChatStart({ usage: { ...ZERO, ...usage }, newSession, ipSessionsToday }, L);
  assert.equal(start({ messages: 999 }, true), null);
  assert.equal(start({ messages: 1000 }, false), "daily_cap");
  assert.equal(start({ sessions: 299 }, true), null);
  assert.equal(start({ sessions: 300 }, true), "daily_cap");
  // Hết lượt phiên mới nhưng khách đang trò chuyện vẫn hỏi tiếp được.
  assert.equal(start({ sessions: 300 }, false), null);
  // Một IP liên tục xin phiên mới (không gửi session_id) bị chặn ở phiên thứ 101.
  assert.equal(start({}, true, 99), null);
  assert.equal(start({}, true, 100), "rate_ip");
  assert.equal(start({}, false, 100), null);
});

test("hành động của khách: chặn khi hết trần ngày hoặc phiên đã đủ số hành động", () => {
  assert.equal(eventAllowed({ usage: { ...ZERO, events: 2999 }, sessionEvents: 99 }, L), true);
  assert.equal(eventAllowed({ usage: { ...ZERO, events: 3000 }, sessionEvents: 0 }, L), false);
  assert.equal(eventAllowed({ usage: ZERO, sessionEvents: 100 }, L), false);
});

test("bộ đếm ngày cộng dồn đúng từng loại và tách theo ngày", () => {
  const db = freshDb();
  const read = (day: string) => usageFromRow(db.prepare(READ_USAGE_SQL).get(day) as never);
  assert.deepEqual(read("2026-12-11"), ZERO);
  for (let i = 0; i < 3; i++) db.prepare(bumpUsageSql("messages")).run("2026-12-11");
  db.prepare(bumpUsageSql("sessions")).run("2026-12-11");
  db.prepare(bumpUsageSql("events")).run("2026-12-12");
  assert.deepEqual(read("2026-12-11"), { sessions: 1, messages: 3, events: 0 });
  assert.deepEqual(read("2026-12-12"), { sessions: 0, messages: 0, events: 1 });
});

test("đếm tin theo IP trong ngày: tính phiên bắt đầu hôm qua, bỏ IP khác, tin của bot, dữ liệu mô phỏng", () => {
  const db = freshDb();
  const ses = (id: string, ip: string, at: string, sim = 0) =>
    db.prepare("INSERT INTO sessions (id, started_at, last_active_at, ip_hash, is_simulated) VALUES (?, ?, ?, ?, ?)").run(id, at, at, ip, sim);
  let n = 0;
  const msg = (sid: string, role: string, at: string, sim = 0) =>
    db.prepare("INSERT INTO messages (id, session_id, role, created_at, content, is_simulated) VALUES (?, ?, ?, ?, '.', ?)").run(`m${++n}`, sid, role, at, sim);
  const dayStart = "2026-12-10T17:00:00.000Z"; // 0 giờ 11/12 giờ Việt Nam
  ses("A", "ip1", "2026-12-10T16:50:00.000Z"); // 23:50 hôm qua, còn nhắn sang hôm nay
  msg("A", "user", "2026-12-10T16:50:00.000Z"); // hôm qua: không tính
  msg("A", "user", "2026-12-10T17:05:00.000Z");
  msg("A", "assistant", "2026-12-10T17:05:05.000Z");
  ses("B", "ip1", "2026-12-11T02:00:00.000Z");
  msg("B", "user", "2026-12-11T02:00:00.000Z");
  ses("C", "ip2", "2026-12-11T02:00:00.000Z"); // IP khác
  msg("C", "user", "2026-12-11T02:00:00.000Z");
  ses("D", "ip1", "2026-12-11T03:00:00.000Z", 1); // mô phỏng
  msg("D", "user", "2026-12-11T03:00:00.000Z", 1);
  const since = new Date(Date.parse(dayStart) - 86400_000).toISOString();
  assert.deepEqual({ ...(db.prepare(IP_TODAY_SQL).get("ip1", since, dayStart) as object) }, { v: 2 });
  assert.deepEqual({ ...(db.prepare(IP_SESSIONS_TODAY_SQL).get("ip1", dayStart) as object) }, { v: 2 });
});

test("các truy vấn chạy ở mỗi tin nhắn, mỗi hành động và khi dọn dữ liệu đều đi theo chỉ mục", () => {
  // Một câu quét cả bảng ở đây là đúng kiểu lỗi làm tốn hàng trăm tỷ dòng đọc khi dữ liệu lớn.
  const db = freshDb();
  const queries = [
    IP_TODAY_SQL,
    IP_SESSIONS_TODAY_SQL,
    SESSION_EVENTS_SQL,
    READ_USAGE_SQL,
    "SELECT COUNT(*) AS v FROM messages WHERE session_id = ? AND role = 'user' AND created_at >= ?",
    "SELECT id FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
    ...PURGE_ROUND_SQL,
    PURGE_USAGE_SQL,
    PURGE_LOGIN_SQL,
  ];
  for (const q of queries) {
    const plan = (db.prepare(`EXPLAIN QUERY PLAN ${q}`).all() as { detail: string }[]).map((r) => r.detail);
    assert.ok(!plan.some((d) => /^SCAN /.test(d)), `${q}\n→ ${plan.join(" | ")}`);
    // Đếm tin theo IP phải đi từ phiên của IP đó, không đọc mọi tin trong ngày.
    if (q === IP_TODAY_SQL) assert.ok(plan.some((d) => d.includes("idx_messages_session")), plan.join(" | "));
  }
});
