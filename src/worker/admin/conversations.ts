// Hội thoại, chỉ xem (docs/04-basic-design.md mục 3.5).
// Danh sách dùng cùng phạm vi với dashboard: cuộc trò chuyện bắt đầu trong khoảng ngày (giờ Việt Nam),
// có ít nhất một tin của khách, đúng loại dữ liệu (mô phỏng / thật). Mới nhất ở trên.
import type { Context } from "hono";
import type { Env } from "../index";
import { parseMode, parseRange } from "./metrics";
import { lookupProduct, lookupRef } from "./knowledge";
import { noteFromRow, planDisplay, type NoteForDisplay } from "../chat/display";

type Ctx = Context<{ Bindings: Env }>;

const PAGE_SIZE_DEFAULT = 50;
const PAGE_SIZE_MAX = 100;

/**
 * Chủ đề chính (chốt 18/11/2026): loại câu hỏi xuất hiện nhiều nhất trong cuộc, bỏ qua chào hỏi;
 * hòa thì lấy loại xuất hiện trước. Chỉ có chào hỏi thì là chào hỏi.
 */
export function mainCategory(categories: string[]): string | null {
  const counts = new Map<string, number>();
  for (const c of categories) if (c !== "chao_hoi") counts.set(c, (counts.get(c) ?? 0) + 1);
  let best: string | null = null;
  for (const [c, n] of counts) if (best === null || n > counts.get(best)!) best = c;
  return best ?? (categories.length ? "chao_hoi" : null);
}

/** Cảm xúc của cả cuộc: có lượt tiêu cực → tiêu cực; không thì có lượt tích cực → tích cực; còn lại trung tính. */
function sessionSentiment(hasNegative: number, sentiments: string[]): string {
  if (hasNegative) return "tieu_cuc";
  return sentiments.includes("tich_cuc") ? "tich_cuc" : "trung_tinh";
}

function parseIds(json: string | null): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// GET /api/admin/conversations?from&to&mode&page&page_size
export async function listConversations(c: Ctx) {
  const mode = parseMode(c.req.query("mode"));
  if (!mode) return c.json({ error: "invalid_mode" }, 400);
  const range = parseRange(c.req.query("from"), c.req.query("to"));
  if ("error" in range) return c.json(range, 400);
  const page = Math.max(1, Math.floor(Number(c.req.query("page") ?? 1)) || 1);
  const pageSize = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, Math.floor(Number(c.req.query("page_size") ?? PAGE_SIZE_DEFAULT)) || PAGE_SIZE_DEFAULT)
  );

  const where = `s.is_simulated = ? AND s.started_at >= ? AND s.started_at < ?
    AND EXISTS (SELECT 1 FROM messages m WHERE m.session_id = s.id AND m.role = 'user')`;
  const scope = [mode === "sim" ? 1 : 0, range.startUtc, range.endUtc];
  const db = c.env.DB;

  const [totalRow, rows] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM sessions s WHERE ${where}`).bind(...scope).first<{ n: number }>(),
    db
      .prepare(
        `SELECT s.id, s.started_at, s.handed_off, s.handoff_reason, s.has_negative, s.has_purchase_intent,
           (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id AND m.role = 'user') AS user_messages
         FROM sessions s WHERE ${where}
         ORDER BY s.started_at DESC, s.id LIMIT ? OFFSET ?`
      )
      .bind(...scope, pageSize, (page - 1) * pageSize)
      .all<{
        id: string;
        started_at: string;
        handed_off: number;
        handoff_reason: string | null;
        has_negative: number;
        has_purchase_intent: number;
        user_messages: number;
      }>(),
  ]);

  const ids = rows.results.map((r) => r.id);
  const notes = new Map<string, { categories: string[]; sentiments: string[] }>();
  if (ids.length) {
    const { results } = await db
      .prepare(
        `SELECT session_id, category, sentiment FROM messages
         WHERE role = 'assistant' AND session_id IN (${ids.map(() => "?").join(",")})
         ORDER BY created_at`
      )
      .bind(...ids)
      .all<{ session_id: string; category: string | null; sentiment: string | null }>();
    for (const r of results) {
      const n = notes.get(r.session_id) ?? { categories: [], sentiments: [] };
      if (r.category) n.categories.push(r.category);
      if (r.sentiment) n.sentiments.push(r.sentiment);
      notes.set(r.session_id, n);
    }
  }

  return c.json({
    mode,
    from: range.from,
    to: range.to,
    page,
    page_size: pageSize,
    total: totalRow?.n ?? 0,
    items: rows.results.map((r) => {
      const n = notes.get(r.id) ?? { categories: [], sentiments: [] };
      return {
        id: r.id,
        started_at: r.started_at,
        user_messages: r.user_messages,
        main_category: mainCategory(n.categories),
        handed_off: r.handed_off === 1,
        handoff_reason: r.handoff_reason,
        sentiment: sessionSentiment(r.has_negative, n.sentiments),
        purchase_intent: r.has_purchase_intent === 1,
      };
    }),
  });
}

type MessageRow = {
  id: string;
  role: "user" | "assistant";
  created_at: string;
  content: string;
  category: string | null;
  products: string | null;
  sources: string | null;
  needs_handoff: number | null;
  handoff_reason: string | null;
  handoff_summary: string | null;
  answered: number | null;
  sentiment: string | null;
  purchase_intent: number | null;
  model: string | null;
  ttft_ms: number | null;
  total_ms: number | null;
  cost_usd: number | null;
  note_missing: number;
  disclaimer: number | null;
};

// GET /api/admin/conversations/:id: toàn bộ tin theo thứ tự, phiếu ghi chú dưới mỗi câu trả lời,
// hành động của khách xen theo thời gian.
export async function getConversation(c: Ctx) {
  const id = c.req.param("id");
  const db = c.env.DB;
  const session = await db
    .prepare(
      `SELECT id, started_at, last_active_at, message_count, handed_off, handoff_reason,
         has_negative, has_purchase_intent, is_simulated FROM sessions WHERE id = ?`
    )
    .bind(id)
    .first<{
      id: string;
      started_at: string;
      last_active_at: string;
      message_count: number;
      handed_off: number;
      handoff_reason: string | null;
      has_negative: number;
      has_purchase_intent: number;
      is_simulated: number;
    }>();
  if (!session) return c.json({ error: "not_found" }, 404);

  const [messages, events] = await Promise.all([
    db
      .prepare(
        `SELECT id, role, created_at, content, category, products, sources, needs_handoff, handoff_reason,
           handoff_summary, answered, sentiment, purchase_intent, model, ttft_ms, total_ms, cost_usd, note_missing, disclaimer
         FROM messages WHERE session_id = ? ORDER BY created_at, role DESC`
      )
      .bind(id)
      .all<MessageRow>(),
    db
      .prepare("SELECT id, message_id, type, data, created_at FROM events WHERE session_id = ? ORDER BY created_at")
      .bind(id)
      .all<{ id: string; message_id: string | null; type: string; data: string | null; created_at: string }>(),
  ]);

  // Ghi chú "không phải là thuốc" hiện đúng như khách đã thấy: mỗi sản phẩm một lần trong cuộc.
  const shownDisclaimer = new Map<string, boolean>();
  const past: NoteForDisplay[] = [];
  for (const m of messages.results) {
    if (m.role !== "assistant") continue;
    const n = noteFromRow(m);
    shownDisclaimer.set(m.id, planDisplay(past, n).disclaimer);
    past.push(n);
  }

  const timeline = [
    ...messages.results.map((m) => ({
      kind: "message" as const,
      id: m.id,
      role: m.role,
      created_at: m.created_at,
      content: m.content,
      note:
        m.role === "assistant"
          ? {
              category: m.category,
              products: parseIds(m.products).flatMap((p) => lookupProduct(p) ?? []),
              sources: parseIds(m.sources).flatMap((s) => lookupRef(s) ?? []),
              needs_handoff: m.needs_handoff === 1,
              handoff_reason: m.handoff_reason,
              handoff_summary: m.handoff_summary,
              answered: m.answered === null ? null : m.answered === 1,
              sentiment: m.sentiment,
              purchase_intent: m.purchase_intent === null ? null : m.purchase_intent === 1,
              note_missing: m.note_missing === 1,
              disclaimer: shownDisclaimer.get(m.id) ?? false,
            }
          : null,
      tech:
        m.role === "assistant"
          ? { model: m.model, ttft_ms: m.ttft_ms, total_ms: m.total_ms, cost_usd: m.cost_usd }
          : null,
    })),
    ...events.results.map((e) => {
      let data: unknown = null;
      try {
        data = e.data ? JSON.parse(e.data) : null;
      } catch {
        data = null;
      }
      return { kind: "event" as const, id: e.id, type: e.type, message_id: e.message_id, created_at: e.created_at, data };
    }),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at));

  return c.json({
    session: {
      id: session.id,
      started_at: session.started_at,
      last_active_at: session.last_active_at,
      handed_off: session.handed_off === 1,
      handoff_reason: session.handoff_reason,
      has_negative: session.has_negative === 1,
      purchase_intent: session.has_purchase_intent === 1,
      is_simulated: session.is_simulated === 1,
    },
    timeline,
  });
}
