// Cài đặt (docs/04-basic-design.md mục 3.4): chỉ bật/tắt bot là chạy thật; phần còn lại chỉ hiển thị.
// Lời chào và câu gợi ý: trang admin đọc từ GET /api/config (một nguồn duy nhất, của khung chat).
import type { Context } from "hono";
import type { Env } from "../index";
import contacts from "../../../knowledge/contacts.json";
import { todayVN } from "./metrics";

type Ctx = Context<{ Bindings: Env }>;

async function readSettings(c: Ctx) {
  const row = await c.env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = 'bot_enabled'")
    .first<{ value: string; updated_at: string }>();
  // Ngày cuối có dữ liệu mô phỏng (giờ Việt Nam): trang admin lấy làm mốc cho bộ lọc 7/30 ngày.
  // Đọc qua chỉ mục (is_simulated, started_at) nên chỉ tốn một dòng.
  const sim = await c.env.DB.prepare("SELECT MAX(started_at) AS t FROM sessions WHERE is_simulated = 1")
    .first<{ t: string | null }>();
  const env = c.env;
  return {
    bot_enabled: row?.value !== "0",
    bot_enabled_updated_at: row?.updated_at ?? null,
    simulated_until: sim?.t ? todayVN(new Date(sim.t)) : null,
    model: env.MODEL,
    limits: {
      max_chars: Number(env.MAX_CHARS),
      rate_per_min: Number(env.RATE_PER_MIN),
      max_per_session: Number(env.MAX_PER_SESSION),
      max_per_ip_day: Number(env.MAX_PER_IP_DAY),
      session_idle_min: Number(env.SESSION_IDLE_MIN),
    },
    contacts: {
      zalo: contacts.zalo,
      messenger: contacts.messenger,
      hotline: contacts.hotline,
      hotline_tel: contacts.hotline_tel,
    },
    usd_vnd: Number(env.USD_VND),
    business_hours: env.BUSINESS_HOURS,
  };
}

// GET /api/admin/settings
export async function getSettings(c: Ctx) {
  return c.json(await readSettings(c));
}

// PUT /api/admin/settings, body { bot_enabled: boolean }. Chỉ đổi được bot_enabled.
export async function putSettings(c: Ctx) {
  let body: { bot_enabled?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (typeof body.bot_enabled !== "boolean") return c.json({ error: "bot_enabled_required" }, 400);
  await c.env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('bot_enabled', ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(body.bot_enabled ? "1" : "0", new Date().toISOString())
    .run();
  return c.json(await readSettings(c));
}
