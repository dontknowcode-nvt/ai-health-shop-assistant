// Điều phối một lượt chat (docs/02-architecture.md mục 3):
// phiên → kiểm tra đầu vào → che lớp 1 → gọi Claude dạng stream → đọc phiếu → lưu → note → done.
import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "../index";
import { contacts, getKnowledge, products } from "../knowledge/index";
import { links } from "../knowledge/links";
import { asksForLink, noteFromRow, planDisplay } from "./display";
import { blockMessage, checkGuard, hashIp, limitsFromEnv, readGuardInput, startOfVietnamDay, type BlockReason } from "./guard";
import { todayVN } from "../admin/metrics";
import {
  bumpUsageSql,
  checkChatStart,
  dailyLimitsFromEnv,
  IP_SESSIONS_TODAY_SQL,
  READ_USAGE_SQL,
  usageFromRow,
  type Usage,
} from "../usage";
import { buildMessages, type HistoryRow } from "./history";
import { stripDisclaimerTail } from "../../shared/disclaimer";
import { NOTE_TOOL, NOTE_TOOL_NAME, productsFromText, validateNote, type HandoffReason, type Note } from "./note";
import { maskPII } from "./pii";
import { buildSystemPrompt } from "./prompt";

/** Gửi một sự kiện SSE cho widget. */
export type Emit = (event: string, data: unknown) => Promise<void>;

export interface ChatInput {
  sessionId?: string;
  message: string;
  /** Số câu trả lời đang hiện trên màn hình khách (tải lại trang thì về 0). Không gửi: coi như thấy hết. */
  screenTurns?: number;
  ip: string;
}

/**
 * Haiku 5.5 dùng suy nghĩ thích ứng, effort thấp. Model khác có thể có cấu hình riêng.
 */
function thinkingFor(model: string): Pick<Anthropic.MessageCreateParams, "thinking" | "output_config"> {
  return model === "claude-sonnet-5-5"
    ? { thinking: { type: "between_tools" } }
    : { thinking: { type: "adaptive" }, output_config: { effort: "low" } };
}

/**
 * Khi tắt suy nghĩ, thỉnh thoảng model viết lệnh gọi phiếu thành chữ ("ghi_phieu(...)") thay vì
 * gọi công cụ (đã gặp 1/10 lần khi thử). Giữ lại vài ký tự cuối trước khi gửi để chữ đó không bao
 * giờ hiện cho khách; gặp thì cắt từ đó, phiếu coi như thiếu (note_missing = 1).
 */
const LEAK_MARKER = NOTE_TOOL_NAME;

/** Đủ cho câu trả lời 3–5 câu + phiếu; câu trả lời chi tiết vẫn còn dư. */
const MAX_TOKENS = 4096;

/**
 * Giá USD cho 1 triệu token. Nguồn: https://platform.claude.com/docs/en/about-claude/pricing
 * (tra ngày 18/11/2026). Haiku 5.5 có hai mức theo độ dài prompt (ngưỡng 100.000 token).
 * Cache ghi 5 phút = 1,25 × giá đầu vào; cache đọc = 0,1 × (Sonnet 5.5: 0,05 ×).
 */
interface Rate {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}
const PRICES: Record<string, { base: Rate; long?: { threshold: number; rate: Rate } }> = {
  "claude-haiku-5-5": {
    base: { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
    long: { threshold: 100_000, rate: { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 } },
  },
  "claude-sonnet-5-5": { base: { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 } },
};

export function costUsd(model: string, u: Anthropic.Usage): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const input = u.input_tokens;
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  const prompt = input + write + read;
  const r = price.long && prompt > price.long.threshold ? price.long.rate : price.base;
  return (input * r.input + write * r.cacheWrite + read * r.cacheRead + u.output_tokens * r.output) / 1_000_000;
}

const ERROR_MESSAGE = "Xin lỗi, hệ thống đang gặp sự cố. Anh/chị vui lòng thử lại sau ít phút hoặc liên hệ nhân viên tư vấn qua:";
const FALLBACK_TEXT =
  "Xin lỗi, em chưa thể hỗ trợ câu hỏi này. Anh/chị có thể trao đổi trực tiếp với nhân viên tư vấn qua Zalo, Messenger hoặc hotline (các nút bên dưới).";

/** Bị chặn vì vượt giới hạn hoặc bot tắt thì phiên được tính là đã chuyển cho nhân viên. */
const BLOCK_HANDOFF: Partial<Record<BlockReason, HandoffReason>> = {
  bot_off: "bot_tat",
  rate_minute: "vuot_gioi_han",
  rate_session: "vuot_gioi_han",
  rate_ip: "vuot_gioi_han",
  daily_cap: "vuot_gioi_han",
};

const SESSION_ID = /^[A-Za-z0-9-]{8,64}$/;

let systemPrompt: Anthropic.TextBlockParam[] | null = null;
function getSystemPrompt(question: string): Anthropic.TextBlockParam[] {
  // Kho hiện trả toàn bộ, không phụ thuộc câu hỏi: dựng một lần cho mỗi bản Worker.
  systemPrompt ??= buildSystemPrompt(getKnowledge(question), contacts.hotline, contacts.brand_name);
  return systemPrompt;
}

const iso = (ms: number) => new Date(ms).toISOString();
const bit = (b: boolean) => (b ? 1 : 0);

/**
 * Lấy phiên còn hạn, hoặc tạo phiên mới (mã thiếu, không tồn tại, hoặc quá SESSION_IDLE_MIN phút).
 * Trước khi ghi bất cứ gì: kiểm trần ngày toàn hệ thống và số phiên mới của IP.
 * Bị chặn thì trả lý do, không tạo phiên, không ghi gì.
 */
async function resolveSession(
  env: Env,
  requested: string | undefined,
  ipHash: string,
  now: number,
): Promise<{ id: string | null; messageCount: number; blocked: BlockReason | null }> {
  const day = todayVN(new Date(now));
  const [usageRes, sessionRes] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(READ_USAGE_SQL).bind(day),
    env.DB.prepare("SELECT id, last_active_at, message_count FROM sessions WHERE id = ? AND is_simulated = 0").bind(
      requested && SESSION_ID.test(requested) ? requested : "",
    ),
  ]);
  const usage: Usage = usageFromRow(usageRes.results[0] as Partial<Usage> | undefined);
  const row = sessionRes.results[0] as { id: string; last_active_at: string; message_count: number } | undefined;
  const idleMs = Number(env.SESSION_IDLE_MIN) * 60_000;
  const existing = row && now - Date.parse(row.last_active_at) <= idleMs ? row : null;

  const limits = dailyLimitsFromEnv(env);
  let ipSessionsToday = 0;
  if (!existing && usage.messages < limits.maxMessagesDay && usage.sessions < limits.maxSessionsDay) {
    const r = await env.DB.prepare(IP_SESSIONS_TODAY_SQL)
      .bind(ipHash, startOfVietnamDay(new Date(now)))
      .first<{ v: number }>();
    ipSessionsToday = Number(r?.v ?? 0);
  }
  const blocked = checkChatStart({ usage, newSession: !existing, ipSessionsToday }, limits);
  if (blocked) return { id: existing?.id ?? null, messageCount: existing?.message_count ?? 0, blocked };
  if (existing) return { id: existing.id, messageCount: existing.message_count, blocked: null };

  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sessions (id, started_at, last_active_at, ip_hash) VALUES (?, ?, ?, ?)").bind(
      id,
      iso(now),
      iso(now),
      ipHash,
    ),
    env.DB.prepare(bumpUsageSql("sessions")).bind(day),
  ]);
  return { id, messageCount: 0, blocked: null };
}

/** Cập nhật cờ chuyển người của phiên; giữ lý do đầu tiên. */
function markHandoff(env: Env, sessionId: string, reason: HandoffReason, now: number) {
  return env.DB.prepare(
    `UPDATE sessions SET handed_off = 1, handoff_reason = COALESCE(handoff_reason, ?), last_active_at = ?
     WHERE id = ?`,
  ).bind(reason, iso(now), sessionId);
}

/**
 * Ghi cờ chuyển người khi bị chặn, chỉ lần đầu của phiên (handed_off = 0). Gửi lại tin bị chặn
 * liên tục thì không ghi thêm dòng nào, để spam không thành số dòng ghi D1.
 */
function markBlockedHandoff(env: Env, sessionId: string, reason: HandoffReason, now: number) {
  return env.DB.prepare(
    `UPDATE sessions SET handed_off = 1, handoff_reason = COALESCE(handoff_reason, ?), last_active_at = ?
     WHERE id = ? AND handed_off = 0`,
  ).bind(reason, iso(now), sessionId);
}

export async function runChat(env: Env, input: ChatInput, emit: Emit, signal: AbortSignal): Promise<void> {
  const t0 = Date.now();
  let sessionId: string | null = null;
  try {
    const ipHash = await hashIp(input.ip, env.IP_SALT);
    const limits = limitsFromEnv(env);
    const resolved = await resolveSession(env, input.sessionId, ipHash, t0);
    if (resolved.id) await emit("session", { session_id: resolved.id });
    // Quá trần ngày hoặc IP tạo quá nhiều phiên: không ghi gì, không gọi Claude.
    if (resolved.blocked) {
      await emit("blocked", { reason: resolved.blocked, message: blockMessage(resolved.blocked, limits) });
      await emit("done", {});
      return;
    }
    const session = { id: resolved.id!, messageCount: resolved.messageCount };
    sessionId = session.id;

    // 1. Kiểm tra đầu vào, trước khi gọi AI.
    const guardInput = await readGuardInput(env.DB, {
      sessionId: session.id,
      sessionTotal: session.messageCount,
      ipHash,
      messageLength: input.message.length,
      now: new Date(t0),
    });
    const blocked = checkGuard(guardInput, limits);
    if (blocked) {
      // Tin quá dài không ghi gì; các lý do khác chỉ ghi cờ chuyển người lần đầu.
      const handoff = BLOCK_HANDOFF[blocked];
      if (handoff) await markBlockedHandoff(env, session.id, handoff, t0).run();
      await emit("blocked", { reason: blocked, message: blockMessage(blocked, limits) });
      await emit("done", {});
      return;
    }

    // 2. Che lớp 1 trước khi gửi AI và trước khi lưu. Lấy lịch sử (đã che) rồi lưu tin mới.
    const layer1 = maskPII(input.message);
    const userMessageId = crypto.randomUUID();
    // Lấy kèm các cột phiếu để gửi lại lời gọi ghi_phieu của mỗi câu trả lời cũ (history.ts).
    // Phiếu của mọi câu trả lời trước trong cuộc (không chỉ cửa sổ lịch sử) để không lặp ghi chú, link (display.ts).
    const [history, pastNotes] = await env.DB.batch<HistoryRow>([
      env.DB.prepare(
        `SELECT id, role, content, category, products, sources, purchase_intent, needs_handoff,
           handoff_reason, handoff_summary, answered, sentiment, disclaimer
         FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT ?`,
      ).bind(session.id, Number(env.HISTORY_MESSAGES)),
      env.DB.prepare(
        `SELECT category, products, sources, purchase_intent, disclaimer
         FROM messages WHERE session_id = ? AND role = 'assistant' ORDER BY created_at`,
      ).bind(session.id),
      env.DB.prepare(
        "INSERT INTO messages (id, session_id, role, created_at, content) VALUES (?, ?, 'user', ?, ?)",
      ).bind(userMessageId, session.id, iso(t0), layer1),
      env.DB.prepare("UPDATE sessions SET message_count = message_count + 1, last_active_at = ? WHERE id = ?").bind(
        iso(t0),
        session.id,
      ),
      env.DB.prepare(bumpUsageSql("messages")).bind(todayVN(new Date(t0))),
    ]);
    const messages = buildMessages(history.results.reverse(), layer1);

    // 3. Gọi Claude dạng stream, chuyển tiếp từng đoạn chữ.
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
    const stream = client.messages.stream(
      {
        model: env.MODEL,
        max_tokens: MAX_TOKENS,
        system: getSystemPrompt(layer1),
        tools: [NOTE_TOOL],
        tool_choice: { type: "auto" },
        ...thinkingFor(env.MODEL),
        messages,
      },
      { signal },
    );
    let text = "";
    let sent = 0;
    let leaked = false;
    let ttftMs: number | null = null;
    const flush = async (end: number) => {
      if (end <= sent) return;
      ttftMs ??= Date.now() - t0;
      await emit("delta", { text: text.slice(sent, end) });
      sent = end;
    };
    for await (const event of stream) {
      if (leaked || event.type !== "content_block_delta" || event.delta.type !== "text_delta") continue;
      text += event.delta.text;
      const at = text.indexOf(LEAK_MARKER);
      if (at >= 0) {
        leaked = true;
        text = text.slice(0, at);
        await flush(text.length);
      } else {
        await flush(text.length - (LEAK_MARKER.length - 1));
      }
    }
    await flush(text.length);
    text = text.trimEnd();
    const final = await stream.finalMessage();
    if (leaked) console.warn("Model viết phiếu thành chữ; đã chặn, không hiện cho khách");

    // 4. Đọc phiếu. Bị từ chối hoặc không có chữ: trả lời lịch sự và chuyển người.
    const tool = final.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === NOTE_TOOL_NAME);
    const checked = validateNote(final.stop_reason === "refusal" ? undefined : tool?.input, {
      productIds: links.productIds,
      sourceIds: links.sourceIds,
      layer1Message: layer1,
    });
    const note: Note = checked.note;
    if (!note.product_ids.length && !note.source_ids.some((id) => links.productIds.has(id))) {
      const named = productsFromText(text, products);
      if (named.length) {
        console.warn("Phiếu không ghi sản phẩm, lấy theo tên in đậm:", named.join(", "));
        note.product_ids = named;
      }
    }
    if (final.stop_reason === "refusal" || text.trim() === "") {
      const extra = (text.trim() ? "\n\n" : "") + FALLBACK_TEXT;
      ttftMs ??= Date.now() - t0;
      text += extra;
      await emit("delta", { text: extra });
      Object.assign(note, { needs_handoff: true, handoff_reason: "khong_co_thong_tin", answered: false });
      note.handoff_summary ??= `Khách hỏi: ${note.masked_user_message}`;
    }
    if (note.needs_handoff && !note.handoff_summary) note.handoff_summary = `Khách hỏi: ${note.masked_user_message}`;
    // Giao diện hiện ghi chú cảnh báo: bỏ đoạn cuối model tự chép lại câu đó (khung chat cũng bỏ khi nhận note).
    if (note.disclaimer) text = stripDisclaimerTail(text);

    // 5. Lưu: tin của khách (đã che lớp 1 và 2), tin của bot kèm phiếu, cờ của phiên.
    const doneAt = Date.now();
    const botMessageId = crypto.randomUUID();
    const u = final.usage;
    const cacheRead = u.cache_read_input_tokens ?? 0;
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE messages SET content = ? WHERE id = ?").bind(note.masked_user_message, userMessageId),
        env.DB.prepare(
          `INSERT INTO messages (id, session_id, role, created_at, content, category, products, sources,
             needs_handoff, handoff_reason, handoff_summary, answered, sentiment, purchase_intent,
             model, tokens_in, tokens_out, tokens_cached, cost_usd, ttft_ms, total_ms, note_missing, disclaimer)
           VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          botMessageId,
          session.id,
          iso(doneAt),
          text,
          note.category,
          JSON.stringify(note.product_ids),
          JSON.stringify(note.source_ids),
          bit(note.needs_handoff),
          note.handoff_reason,
          note.handoff_summary,
          bit(note.answered),
          note.sentiment,
          bit(note.purchase_intent),
          env.MODEL,
          // tokens_in: tổng token đầu vào (kể cả phần đọc từ cache); tokens_cached: phần đọc từ cache.
          u.input_tokens + (u.cache_creation_input_tokens ?? 0) + cacheRead,
          u.output_tokens,
          cacheRead,
          costUsd(env.MODEL, u),
          ttftMs,
          doneAt - t0,
          bit(checked.missing),
          bit(note.disclaimer),
        ),
        env.DB.prepare(
          `UPDATE sessions SET last_active_at = ?,
             handed_off = MAX(handed_off, ?),
             handoff_reason = CASE WHEN ? = 1 THEN COALESCE(handoff_reason, ?) ELSE handoff_reason END,
             has_negative = MAX(has_negative, ?),
             has_purchase_intent = MAX(has_purchase_intent, ?)
           WHERE id = ?`,
        ).bind(
          iso(doneAt),
          bit(note.needs_handoff),
          bit(note.needs_handoff),
          note.handoff_reason,
          bit(note.sentiment === "tieu_cuc"),
          bit(note.purchase_intent),
          session.id,
        ),
      ]);
    } catch (err) {
      // Lỗi ghi database không làm hỏng câu trả lời khách đã thấy.
      console.error("Lưu tin nhắn thất bại", err);
    }

    // 6. Phiếu đã xử lý cho widget: link do code dựng từ mã trong kho.
    // sources, products, disclaimer: đúng phiếu (bộ kiểm thử chấm). show: phần khung chat hiện, đã bỏ lặp.
    // Chỉ bỏ lặp so với những câu trả lời khách còn thấy trên màn hình: tải lại trang thì màn hình trống
    // nhưng cuộc trò chuyện vẫn tiếp tục, khi đó ghi chú và link phải hiện lại.
    const past = pastNotes.results.map(noteFromRow);
    const visible = input.screenTurns === undefined ? past : past.slice(past.length - Math.min(input.screenTurns, past.length));
    const show = planDisplay(visible, note, asksForLink(layer1));
    await emit("note", {
      message_id: botMessageId,
      category: note.category,
      sources: links.sourceLinks(note.source_ids),
      products: links.productLinks(note.product_ids),
      handoff: note.needs_handoff ? { reason: note.handoff_reason, summary: note.handoff_summary } : null,
      disclaimer: note.disclaimer,
      show: {
        disclaimer: show.disclaimer,
        products: links.productLinks(show.productIds),
        details: links.sourceLinks(show.detailIds),
        read_more: show.readMore,
      },
    });
    await emit("done", {});
  } catch (err) {
    if (signal.aborted) return; // Khách đóng trang giữa chừng: không còn ai để báo.
    console.error("Lỗi xử lý chat", err);
    if (sessionId) {
      await markHandoff(env, sessionId, "loi_he_thong", Date.now())
        .run()
        .catch((e) => console.error("Không cập nhật được phiên", e));
    }
    await emit("error", { message: ERROR_MESSAGE });
    await emit("done", {});
  }
}
