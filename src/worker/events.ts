// POST /api/events: ghi hành động của khách.
// Body { session_id, message_id?, type, data? }, trả 204. Widget gọi mà không chờ, nên lỗi chỉ trả mã ngắn.
import type { Context } from "hono";
import type { Env } from "./index";
import { todayVN } from "./admin/metrics";
import { bumpUsageSql, dailyLimitsFromEnv, eventAllowed, READ_USAGE_SQL, SESSION_EVENTS_SQL, usageFromRow, type Usage } from "./usage";

export const EVENT_TYPES = new Set([
  "feedback_up",
  "feedback_down",
  "click_source",
  "click_product",
  "click_read_more",
  "click_suggestion",
  "handoff_open",
  "handoff_zalo",
  "handoff_messenger",
  "handoff_hotline",
  "copy_summary",
  "rate_limited",
  "bot_off_shown",
]);

const MAX_ID_LEN = 100;
const MAX_DATA_LEN = 1000;

export async function handleEvent(c: Context<{ Bindings: Env }>) {
  let body: { session_id?: unknown; message_id?: unknown; type?: unknown; data?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const { session_id, message_id, type, data } = body;
  if (typeof session_id !== "string" || !session_id || session_id.length > MAX_ID_LEN) {
    return c.json({ error: "invalid_session_id" }, 400);
  }
  if (typeof type !== "string" || !EVENT_TYPES.has(type)) return c.json({ error: "invalid_type" }, 400);
  if (message_id !== undefined && message_id !== null && (typeof message_id !== "string" || message_id.length > MAX_ID_LEN)) {
    return c.json({ error: "invalid_message_id" }, 400);
  }
  let dataJson: string | null = null;
  if (data !== undefined && data !== null) {
    if (typeof data !== "object") return c.json({ error: "invalid_data" }, 400);
    dataJson = JSON.stringify(data);
    if (dataJson.length > MAX_DATA_LEN) return c.json({ error: "data_too_large" }, 400);
  }

  const db = c.env.DB;
  // Chỉ nhận phiên thật đã có; phiên mô phỏng chỉ do script sinh dữ liệu ghi.
  const session = await db
    .prepare("SELECT id FROM sessions WHERE id = ? AND is_simulated = 0")
    .bind(session_id)
    .first<{ id: string }>();
  if (!session) return c.json({ error: "session_not_found" }, 404);
  if (typeof message_id === "string") {
    const msg = await db
      .prepare("SELECT id FROM messages WHERE id = ? AND session_id = ?")
      .bind(message_id, session_id)
      .first();
    if (!msg) return c.json({ error: "message_not_found" }, 404);
  }

  // Quá trần ngày hoặc phiên đã đủ số hành động thì bỏ qua, không ghi.
  const day = todayVN();
  const [usageRes, countRes] = await db.batch<Record<string, unknown>>([
    db.prepare(READ_USAGE_SQL).bind(day),
    db.prepare(SESSION_EVENTS_SQL).bind(session_id),
  ]);
  const usage = usageFromRow(usageRes.results[0] as Partial<Usage> | undefined);
  const sessionEvents = Number(countRes.results[0]?.v ?? 0);
  if (!eventAllowed({ usage, sessionEvents }, dailyLimitsFromEnv(c.env))) return c.json({ error: "limit" }, 429);

  const stmts = [
    db.prepare(bumpUsageSql("events")).bind(day),
    db
      .prepare("INSERT INTO events (id, session_id, message_id, type, data, created_at, is_simulated) VALUES (?, ?, ?, ?, ?, ?, 0)")
      .bind(crypto.randomUUID(), session_id, typeof message_id === "string" ? message_id : null, type, dataJson, new Date().toISOString()),
  ];
  // Bấm link sản phẩm → cuộc trò chuyện có ý định mua (thẻ "Khách có ý định mua").
  if (type === "click_product") {
    stmts.push(db.prepare("UPDATE sessions SET has_purchase_intent = 1 WHERE id = ?").bind(session_id));
  }
  // Mở màn hình chuyển người (kể cả khách tự bấm "Gặp nhân viên") → tính là đã chuyển nhân viên
  // Giữ lý do đã có nếu bot đề nghị chuyển người trước đó.
  if (type === "handoff_open") {
    stmts.push(
      db
        .prepare("UPDATE sessions SET handed_off = 1, handoff_reason = COALESCE(handoff_reason, 'khach_yeu_cau') WHERE id = ?")
        .bind(session_id)
    );
  }
  await db.batch(stmts);
  return c.body(null, 204);
}
