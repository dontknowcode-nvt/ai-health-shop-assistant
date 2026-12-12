// Dọn dữ liệu thật cũ, chạy mỗi đêm bằng cron trigger (wrangler.toml, mục [triggers]).
// - Cuộc trò chuyện thật bắt đầu quá RETENTION_DAYS ngày: xóa cùng tin nhắn và hành động của nó.
//   Dữ liệu mô phỏng (is_simulated = 1) giữ nguyên: dashboard cần đủ 90 ngày.
// - Bộ đếm usage_daily quá RETENTION_DAYS ngày; dòng khóa đăng nhập đã hết khóa và sai lần cuối quá 1 ngày.
// Xóa theo lô (mỗi lô BATCH cuộc, tối đa MAX_ROUNDS lô một đêm) để số dòng ghi mỗi đêm có trần.
// Mọi câu DELETE đi theo chỉ mục (kiểm thử retention.test.ts kiểm cả kế hoạch truy vấn).
// Thứ tự hành động → tin → phiên, vì D1 bật kiểm tra khóa ngoại.
//
// File này không import gì, để kiểm thử chạy thẳng bằng Node trên SQLite.

export const BATCH = 50;
export const MAX_ROUNDS = 20;
const DAY_MS = 86400_000;
const VN_OFFSET_MS = 7 * 3600_000;

/** Một lô câu SQL chạy trong một giao dịch; trả số dòng bị đổi của từng câu. */
export type ExecBatch = (stmts: [sql: string, params: unknown[]][]) => Promise<number[]>;

export function d1Exec(db: D1Database): ExecBatch {
  return async (stmts) => {
    const res = await db.batch(stmts.map(([sql, params]) => db.prepare(sql).bind(...params)));
    return res.map((r) => r.meta.changes ?? 0);
  };
}

/** Cuộc trò chuyện thật cũ nhất, bắt đầu trước mốc. Tham số: mốc. */
const OLD_SESSIONS = `SELECT id FROM sessions WHERE is_simulated = 0 AND started_at < ? ORDER BY started_at LIMIT ${BATCH}`;

export const PURGE_ROUND_SQL = [
  `DELETE FROM events WHERE session_id IN (${OLD_SESSIONS})`,
  `DELETE FROM messages WHERE session_id IN (${OLD_SESSIONS})`,
  `DELETE FROM sessions WHERE id IN (${OLD_SESSIONS})`,
];
export const PURGE_USAGE_SQL = "DELETE FROM usage_daily WHERE day < ?";
export const PURGE_LOGIN_SQL =
  "DELETE FROM login_attempts WHERE last_failed_at < ? AND (locked_until IS NULL OR locked_until < ?)";

export async function purgeOldData(exec: ExecBatch, now: Date, retentionDays: number) {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const cutoffIso = cutoff.toISOString();
  const cutoffDay = new Date(cutoff.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
  let sessions = 0;
  let messages = 0;
  let events = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const [e, m, s] = await exec(PURGE_ROUND_SQL.map((sql) => [sql, [cutoffIso]]));
    events += e;
    messages += m;
    sessions += s;
    if (s < BATCH) break;
  }
  const nowIso = now.toISOString();
  const [usage, logins] = await exec([
    [PURGE_USAGE_SQL, [cutoffDay]],
    [PURGE_LOGIN_SQL, [new Date(now.getTime() - DAY_MS).toISOString(), nowIso]],
  ]);
  return { sessions, messages, events, usage, logins };
}
