// Bước kiểm tra đầu vào, chạy TRƯỚC khi gọi AI (docs/04-basic-design.md mục 1.5, 4.6).
// Đây là "ổ cắm" thứ ba trong kiến trúc: danh sách các bước kiểm tra chạy lần lượt;
// sau này thêm Turnstile hay router (Clef) bằng cách thêm một bước vào CHECKS.
import type { Env } from "../index";

export type BlockReason = "bot_off" | "too_long" | "rate_minute" | "rate_session" | "rate_ip" | "daily_cap";

/** Số liệu cần để quyết định, đọc từ database và tin nhắn. */
export interface GuardInput {
  botEnabled: boolean;
  messageLength: number;
  /** Số tin của khách trong phiên, 60 giây gần nhất. */
  sessionLastMinute: number;
  /** Tổng số tin của khách trong phiên. */
  sessionTotal: number;
  /** Số tin của khách từ cùng IP (đã băm) trong ngày, theo giờ Việt Nam. */
  ipToday: number;
}

export interface GuardLimits {
  maxChars: number;
  ratePerMin: number;
  maxPerSession: number;
  maxPerIpDay: number;
}

type Check = (i: GuardInput, l: GuardLimits) => BlockReason | null;

/** Thứ tự cố định theo kế hoạch: bot bật → độ dài → tần suất phút → tổng tin phiên → tin mỗi ngày của IP. */
const CHECKS: Check[] = [
  (i) => (i.botEnabled ? null : "bot_off"),
  (i, l) => (i.messageLength > l.maxChars ? "too_long" : null),
  (i, l) => (i.sessionLastMinute >= l.ratePerMin ? "rate_minute" : null),
  (i, l) => (i.sessionTotal >= l.maxPerSession ? "rate_session" : null),
  (i, l) => (i.ipToday >= l.maxPerIpDay ? "rate_ip" : null),
];

/** Trả về lý do chặn đầu tiên, hoặc null nếu tin được đi tiếp. */
export function checkGuard(input: GuardInput, limits: GuardLimits): BlockReason | null {
  for (const check of CHECKS) {
    const reason = check(input, limits);
    if (reason) return reason;
  }
  return null;
}

/** Lời nhắn hiện cho khách khi bị chặn; widget hiện kèm các nút liên hệ nhân viên. */
export function blockMessage(reason: BlockReason, limits: GuardLimits): string {
  switch (reason) {
    case "bot_off":
      return "Trợ lý đang tạm nghỉ. Anh/chị vui lòng liên hệ nhân viên tư vấn qua:";
    case "too_long":
      return `Tin nhắn dài quá ${limits.maxChars} ký tự. Anh/chị vui lòng rút gọn câu hỏi giúp em ạ.`;
    case "rate_minute":
      return "Xin lỗi, anh/chị đang gửi tin hơi nhanh. Anh/chị vui lòng thử lại sau ít phút, hoặc liên hệ nhân viên tư vấn qua:";
    case "rate_session":
      return "Xin lỗi, cuộc trò chuyện đã đạt giới hạn số tin của bản demo. Anh/chị vui lòng liên hệ nhân viên tư vấn qua:";
    case "rate_ip":
      return "Xin lỗi, hôm nay đã đạt giới hạn số tin của bản demo. Anh/chị vui lòng liên hệ nhân viên tư vấn qua:";
    case "daily_cap":
      return "Xin lỗi, bản demo đã đạt giới hạn sử dụng của hôm nay nên tạm nghỉ, sẽ mở lại từ 0 giờ ngày mai. Anh/chị vui lòng liên hệ nhân viên tư vấn qua:";
  }
}

export function limitsFromEnv(env: Env): GuardLimits {
  return {
    maxChars: Number(env.MAX_CHARS),
    ratePerMin: Number(env.RATE_PER_MIN),
    maxPerSession: Number(env.MAX_PER_SESSION),
    maxPerIpDay: Number(env.MAX_PER_IP_DAY),
  };
}

/** Đầu ngày hôm nay theo giờ Việt Nam (UTC+7), dạng ISO UTC để so với created_at. */
export function startOfVietnamDay(now: Date): string {
  const OFFSET = 7 * 3600_000;
  const vn = new Date(now.getTime() + OFFSET);
  vn.setUTCHours(0, 0, 0, 0);
  return new Date(vn.getTime() - OFFSET).toISOString();
}

/** IP băm kèm IP_SALT (SHA-256). Không lưu IP gốc. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Số tin của khách từ một IP (đã băm) trong ngày. Tham số: ip_hash, mốc phiên, đầu ngày.
 * Đi từ chỉ mục idx_sessions_ip (chỉ các phiên của IP này) rồi idx_messages_session. CROSS JOIN buộc
 * đi từ sessions; dấu + trước is_simulated để SQLite không chọn idx_messages_created. Thiếu hai thứ đó,
 * SQLite chọn đọc MỌI tin trong ngày của mọi IP ở mỗi tin nhắn (đã thấy bằng EXPLAIN QUERY PLAN).
 * Mốc phiên = đầu ngày trừ 24 giờ: phiên hết hạn sau SESSION_IDLE_MIN phút không có tin và tối đa
 * MAX_PER_SESSION tin (30 × 30 phút = 15 giờ), nên phiên có tin hôm nay luôn bắt đầu sau mốc này.
 */
export const IP_TODAY_SQL = `SELECT COUNT(*) AS v FROM sessions s CROSS JOIN messages m
  WHERE s.ip_hash = ? AND s.started_at >= ? AND m.session_id = s.id
    AND m.created_at >= ? AND m.role = 'user' AND +m.is_simulated = 0`;

/** Đọc số liệu cho bước kiểm tra trong một lượt gọi database. Chỉ đếm dữ liệu thật. */
export async function readGuardInput(
  db: D1Database,
  args: { sessionId: string; sessionTotal: number; ipHash: string; messageLength: number; now: Date },
): Promise<GuardInput> {
  const minuteAgo = new Date(args.now.getTime() - 60_000).toISOString();
  const dayStart = startOfVietnamDay(args.now);
  const sessionsSince = new Date(Date.parse(dayStart) - 86400_000).toISOString();
  const [setting, lastMinute, ipToday] = await db.batch<{ v: string | number }>([
    db.prepare("SELECT value AS v FROM settings WHERE key = 'bot_enabled'"),
    db
      .prepare("SELECT COUNT(*) AS v FROM messages WHERE session_id = ? AND role = 'user' AND created_at >= ?")
      .bind(args.sessionId, minuteAgo),
    db.prepare(IP_TODAY_SQL).bind(args.ipHash, sessionsSince, dayStart),
  ]);
  return {
    // Không có dòng cài đặt thì coi như bot bật (migration luôn tạo dòng này).
    botEnabled: String(setting.results[0]?.v ?? "1") === "1",
    messageLength: args.messageLength,
    sessionLastMinute: Number(lastMinute.results[0]?.v ?? 0),
    sessionTotal: args.sessionTotal,
    ipToday: Number(ipToday.results[0]?.v ?? 0),
  };
}
