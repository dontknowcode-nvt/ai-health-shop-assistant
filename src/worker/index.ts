// Định tuyến của Worker. File tĩnh (src/public) do Cloudflare phục vụ trực tiếp;
// Worker chỉ nhận các đường dẫn /api/*.
import { Hono } from "hono";
import { handleEvent } from "./events";
import { handleLogin, handleLogout, requireAdmin } from "./admin/auth";
import { getMetrics } from "./admin/metrics";
import { getSettings, putSettings } from "./admin/settings";
import { getConversation, listConversations } from "./admin/conversations";
import { getKnowledge, productNames } from "./admin/knowledge";
import { chatRoutes } from "./chat/routes";
import { d1Exec, purgeOldData } from "./retention";

export type Env = {
  DB: D1Database;
  // Cấu hình chung (wrangler.toml, mục [vars])
  MODEL: string;
  MAX_CHARS: number;
  RATE_PER_MIN: number;
  MAX_PER_SESSION: number;
  MAX_PER_IP_DAY: number;
  SESSION_IDLE_MIN: number;
  HISTORY_MESSAGES: number;
  USD_VND: number;
  BUSINESS_HOURS: string;
  ADMIN_SESSION_HOURS: number;
  LOGIN_MAX_FAILS: number;
  LOGIN_LOCK_MIN: number;
  // Trần cứng toàn hệ thống và dọn dữ liệu cũ
  MAX_SESSIONS_DAY: number;
  MAX_MESSAGES_DAY: number;
  MAX_EVENTS_DAY: number;
  MAX_SESSIONS_PER_IP_DAY: number;
  MAX_EVENTS_PER_SESSION: number;
  RETENTION_DAYS: number;
  // Bí mật (.dev.vars trên máy, wrangler secret trên Cloudflare)
  ANTHROPIC_API_KEY: string;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  IP_SALT: string;
  // Mã phiên bản Worker, đổi mỗi lần deploy (wrangler.toml, mục [version_metadata]); dùng làm khóa lưu tạm.
  CF_VERSION_METADATA?: WorkerVersionMetadata;
};

const app = new Hono<{ Bindings: Env }>();

// Kiểm tra sức khỏe: Worker chạy và đọc được database.
app.get("/api/health", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY name"
  ).all<{ name: string }>();
  return c.json({ ok: true, tables: results.map((r) => r.name) });
});

// API chat cho khách: GET /api/config, POST /api/chat.
app.route("/", chatRoutes);

// Hành động của khách (widget gọi).
app.post("/api/events", handleEvent);

// Admin: mọi đường dẫn trừ đăng nhập đều cần cookie đăng nhập.
app.use("/api/admin/*", requireAdmin);
app.post("/api/admin/login", handleLogin);
app.post("/api/admin/logout", handleLogout);
app.get("/api/admin/metrics", (c) => getMetrics(c, productNames));
app.get("/api/admin/settings", getSettings);
app.put("/api/admin/settings", putSettings);
app.get("/api/admin/conversations", listConversations);
app.get("/api/admin/conversations/:id", getConversation);
app.get("/api/admin/knowledge", getKnowledge);

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ ok: false, error: "internal_error" }, 500);
});

export default {
  fetch: app.fetch,
  // Cron mỗi đêm (wrangler.toml, mục [triggers]): dọn dữ liệu thật quá RETENTION_DAYS ngày.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      purgeOldData(d1Exec(env.DB), new Date(), Number(env.RETENTION_DAYS)).then(
        (r) => console.log("Dọn dữ liệu cũ:", JSON.stringify(r)),
        (err) => console.error("Dọn dữ liệu cũ thất bại", err),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
