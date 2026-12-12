// API cho widget chat: GET /api/config, POST /api/chat.
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { Env } from "../index";
import { contacts } from "../knowledge/index";
import { runChat } from "./orchestrator";

/** Nội dung hiển thị của widget (docs/04-basic-design.md mục 1.1). Giai đoạn 2: marketing tự sửa. */
export const WIDGET_COPY = {
  suggestions: [
    "Sản phẩm nào hỗ trợ xương khớp?",
    "Mua hàng và thanh toán thế nào?",
    "Chính sách đổi trả ra sao?",
    "Có giao hàng tận nơi không?",
  ],
  // Khách tắt được dòng này; lựa chọn được nhớ trên trình duyệt. Nhãn bản demo nằm ở tiêu đề khung chat.
  notice: "Vui lòng không nhập thông tin cá nhân.",
};

export const chatRoutes = new Hono<{ Bindings: Env }>();

chatRoutes.get("/api/config", async (c) => {
  const row = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'bot_enabled'").first<{ value: string }>();
  return c.json({
    bot_enabled: (row?.value ?? "1") === "1",
    greeting: `Em là trợ lý tư vấn ${contacts.brand_name}. Anh/chị cần tìm hiểu sản phẩm hay thủ tục mua hàng ạ?`,
    brand_name: contacts.brand_name,
    ...WIDGET_COPY,
    contacts: {
      brand_name: contacts.brand_name,
      website: contacts.website,
      zalo: contacts.zalo,
      messenger: contacts.messenger,
      hotline: contacts.hotline,
    },
    limits: { max_chars: Number(c.env.MAX_CHARS) },
  });
});

chatRoutes.post("/api/chat", async (c) => {
  const body = await c.req.json<unknown>().catch(() => null);
  const { session_id, message, screen_turns } = (body ?? {}) as { session_id?: unknown; message?: unknown; screen_turns?: unknown };
  if (typeof message !== "string" || message.trim() === "") {
    return c.json({ error: "invalid_message" }, 400);
  }
  const input = {
    sessionId: typeof session_id === "string" ? session_id : undefined,
    message: message.trim(),
    screenTurns: Number.isInteger(screen_turns) && (screen_turns as number) >= 0 ? (screen_turns as number) : undefined,
    ip: c.req.header("cf-connecting-ip") ?? "unknown",
  };

  return streamSSE(c, async (stream) => {
    // Khách đóng trang giữa chừng thì dừng gọi Claude để không tốn token.
    const abort = new AbortController();
    stream.onAbort(() => abort.abort());
    await runChat(
      c.env,
      input,
      (event, data) => stream.writeSSE({ event, data: JSON.stringify(data) }),
      abort.signal,
    );
  });
});
