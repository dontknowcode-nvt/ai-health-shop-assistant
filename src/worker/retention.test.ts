// Dọn dữ liệu cũ. Nếu đỏ: database phình mãi (đọc và dung lượng tăng dần), hoặc tệ hơn,
// xóa nhầm dữ liệu mô phỏng mà dashboard cho người quản lý xem, hoặc xóa cuộc trò chuyện còn mới.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCH, purgeOldData, type ExecBatch } from "./retention";
import { freshDb } from "./db/test-db";

test("xóa cuộc trò chuyện thật quá hạn cùng tin và hành động; giữ dữ liệu mô phỏng và dữ liệu mới", async () => {
  const db = freshDb();
  const exec: ExecBatch = async (stmts) => {
    db.exec("BEGIN");
    try {
      const out = stmts.map(([sql, p]) => Number(db.prepare(sql).run(...(p as never[])).changes));
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const now = new Date("2026-12-11T07:00:00.000Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400_000).toISOString();
  const add = (id: string, at: string, sim: number) => {
    db.prepare("INSERT INTO sessions (id, started_at, last_active_at, is_simulated) VALUES (?, ?, ?, ?)").run(id, at, at, sim);
    db.prepare("INSERT INTO messages (id, session_id, role, created_at, content, is_simulated) VALUES (?, ?, 'user', ?, '.', ?)").run(`${id}-m`, id, at, sim);
    db.prepare("INSERT INTO events (id, session_id, type, created_at, is_simulated) VALUES (?, ?, 'feedback_up', ?, ?)").run(`${id}-e`, id, at, sim);
  };
  // Nhiều hơn một lô để kiểm vòng lặp theo lô.
  for (let i = 0; i < BATCH + 7; i++) add(`old${i}`, daysAgo(91 + i / 100), 0);
  add("fresh", daysAgo(89), 0);
  add("sim-old", daysAgo(120), 1);
  db.prepare("INSERT INTO usage_daily (day, messages) VALUES ('2026-09-01', 5), ('2026-12-10', 7)").run();
  db.prepare("INSERT INTO login_attempts (ip_hash, fail_count, last_failed_at, locked_until) VALUES (?, ?, ?, ?)").run("stale", 2, daysAgo(2), null);
  db.prepare("INSERT INTO login_attempts (ip_hash, fail_count, last_failed_at, locked_until) VALUES (?, ?, ?, ?)").run("recent", 2, daysAgo(0.1), null);

  const r = await purgeOldData(exec, now, 90);
  assert.deepEqual(r, { sessions: BATCH + 7, messages: BATCH + 7, events: BATCH + 7, usage: 1, logins: 1 });
  const ids = (t: string) => (db.prepare(`SELECT id FROM ${t} ORDER BY id`).all() as { id: string }[]).map((x) => x.id);
  assert.deepEqual(ids("sessions"), ["fresh", "sim-old"]);
  assert.deepEqual(ids("messages"), ["fresh-m", "sim-old-m"]);
  assert.deepEqual(ids("events"), ["fresh-e", "sim-old-e"]);
  assert.deepEqual(db.prepare("SELECT day FROM usage_daily").all().map((x) => ({ ...x })), [{ day: "2026-12-10" }]);
  assert.deepEqual(db.prepare("SELECT ip_hash FROM login_attempts").all().map((x) => ({ ...x })), [{ ip_hash: "recent" }]);
});
