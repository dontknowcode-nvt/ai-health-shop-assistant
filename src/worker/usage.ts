// Trần cứng toàn hệ thống mỗi ngày. Mục đích: dù bị spam, số dòng ghi/đọc D1 mỗi ngày
// vẫn có trần, không làm hết quota miễn phí của cả tài khoản Cloudflare (và không thành tiền nếu sau
// này lên gói trả phí). Đếm bằng bảng usage_daily: mỗi ngày một dòng, kiểm tra chỉ đọc một dòng.
// Kiểm tra chạy TRƯỚC khi tạo phiên, ghi tin hay gọi Claude; quá trần thì không ghi gì thêm.
// Hai yêu cầu đến cùng lúc có thể cùng lọt ở sát trần (vượt vài đơn vị): chấp nhận, trần là chặn spam.
//
// File này chỉ import kiểu, để kiểm thử chạy thẳng bằng Node trên SQLite.
import type { Env } from "./index";

export type UsageField = "sessions" | "messages" | "events";
export type Usage = Record<UsageField, number>;

export interface DailyLimits {
  /** Tổng phiên mới mỗi ngày, mọi khách cộng lại. */
  maxSessionsDay: number;
  /** Tổng tin của khách được gửi AI mỗi ngày, mọi khách cộng lại. */
  maxMessagesDay: number;
  /** Tổng hành động ghi qua POST /api/events mỗi ngày. */
  maxEventsDay: number;
  /** Phiên mới mỗi ngày từ một IP (đã băm). */
  maxSessionsPerIpDay: number;
  /** Hành động tối đa của một phiên. */
  maxEventsPerSession: number;
}

export function dailyLimitsFromEnv(env: Env): DailyLimits {
  return {
    maxSessionsDay: Number(env.MAX_SESSIONS_DAY),
    maxMessagesDay: Number(env.MAX_MESSAGES_DAY),
    maxEventsDay: Number(env.MAX_EVENTS_DAY),
    maxSessionsPerIpDay: Number(env.MAX_SESSIONS_PER_IP_DAY),
    maxEventsPerSession: Number(env.MAX_EVENTS_PER_SESSION),
  };
}

export const READ_USAGE_SQL = "SELECT sessions, messages, events FROM usage_daily WHERE day = ?";

/** Cộng 1 vào bộ đếm của ngày; chưa có dòng của ngày thì tạo. Tham số: day. */
export function bumpUsageSql(field: UsageField): string {
  return `INSERT INTO usage_daily (day, ${field}) VALUES (?, 1)
    ON CONFLICT (day) DO UPDATE SET ${field} = ${field} + 1`;
}

/** Phiên mới từ một IP kể từ đầu ngày (chỉ đọc chỉ mục idx_sessions_ip). Tham số: ip_hash, đầu ngày. */
export const IP_SESSIONS_TODAY_SQL = "SELECT COUNT(*) AS v FROM sessions WHERE ip_hash = ? AND started_at >= ?";

/** Hành động đã ghi của một phiên (chỉ đọc chỉ mục idx_events_session). Tham số: session_id. */
export const SESSION_EVENTS_SQL = "SELECT COUNT(*) AS v FROM events WHERE session_id = ?";

export function usageFromRow(row: Partial<Usage> | null | undefined): Usage {
  return { sessions: Number(row?.sessions ?? 0), messages: Number(row?.messages ?? 0), events: Number(row?.events ?? 0) };
}

/**
 * Quyết định trước khi chat ghi bất cứ gì. `ipSessionsToday` chỉ cần khi phải tạo phiên mới.
 * - Hết lượt tin cả ngày, hoặc cần phiên mới mà hết lượt phiên cả ngày → "daily_cap" (demo tạm nghỉ).
 * - Cần phiên mới mà IP này đã tạo đủ số phiên trong ngày → "rate_ip".
 */
export function checkChatStart(
  i: { usage: Usage; newSession: boolean; ipSessionsToday: number },
  l: DailyLimits,
): "daily_cap" | "rate_ip" | null {
  if (i.usage.messages >= l.maxMessagesDay) return "daily_cap";
  if (!i.newSession) return null;
  if (i.usage.sessions >= l.maxSessionsDay) return "daily_cap";
  if (i.ipSessionsToday >= l.maxSessionsPerIpDay) return "rate_ip";
  return null;
}

/** Hành động của khách còn được ghi không: chưa hết trần ngày và phiên chưa đủ số hành động. */
export function eventAllowed(i: { usage: Usage; sessionEvents: number }, l: DailyLimits): boolean {
  return i.usage.events < l.maxEventsDay && i.sessionEvents < l.maxEventsPerSession;
}
