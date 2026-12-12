// Đăng nhập admin (docs/04-basic-design.md mục 4.6):
// - mật khẩu so sánh theo cách chống đoán thời gian (so hai mã HMAC cùng độ dài, không dừng sớm);
// - cookie có chữ ký bằng SESSION_SECRET, chỉ máy chủ đọc (HttpOnly), chỉ gửi qua HTTPS (Secure),
//   chỉ gửi trong cùng trang (SameSite=Strict), chỉ gửi tới /api/admin, hết hạn sau ADMIN_SESSION_HOURS;
// - sai LOGIN_MAX_FAILS lần liên tiếp thì khóa LOGIN_LOCK_MIN phút theo IP đã băm.
import type { Context, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Env } from "../index";

type Ctx = Context<{ Bindings: Env }>;

const COOKIE = "admin_session";
const COOKIE_PATH = "/api/admin";
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** So hai dãy byte, luôn duyệt hết để thời gian không lộ vị trí sai. */
function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** So mật khẩu: băm cả hai cùng một khóa rồi so mã băm (cùng độ dài dù mật khẩu dài ngắn khác nhau). */
export async function passwordMatches(secret: string, input: string, expected: string): Promise<boolean> {
  if (!expected || !secret) return false;
  const [a, b] = await Promise.all([hmac(secret, `pw:${input}`), hmac(secret, `pw:${expected}`)]);
  return equalBytes(a, b);
}

/** Giá trị cookie: "<hạn dùng, mili giây>.<chữ ký>". */
export async function signSession(secret: string, expiresAtMs: number): Promise<string> {
  return `${expiresAtMs}.${b64url(await hmac(secret, `admin:${expiresAtMs}`))}`;
}

export async function verifySession(secret: string, value: string | undefined, nowMs: number): Promise<boolean> {
  if (!value || !secret) return false;
  const dot = value.indexOf(".");
  if (dot <= 0) return false;
  const expStr = value.slice(0, dot);
  if (!/^\d+$/.test(expStr)) return false;
  const exp = Number(expStr);
  if (exp <= nowMs) return false;
  const expected = await signSession(secret, exp);
  return equalBytes(enc.encode(expected), enc.encode(value));
}

/** Băm IP kèm IP_SALT; không lưu IP gốc. */
export async function hashIp(salt: string, ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(`${salt}:${ip}`));
  return b64url(new Uint8Array(digest));
}

// POST /api/admin/login, body { password }
export async function handleLogin(c: Ctx) {
  const env = c.env;
  const ipHash = await hashIp(env.IP_SALT, c.req.header("CF-Connecting-IP") ?? "unknown");
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const row = await env.DB.prepare(
    "SELECT fail_count, locked_until FROM login_attempts WHERE ip_hash = ?"
  )
    .bind(ipHash)
    .first<{ fail_count: number; locked_until: string | null }>();

  if (row?.locked_until && row.locked_until > nowIso) {
    const retry = Math.ceil((Date.parse(row.locked_until) - now) / 1000);
    return c.json({ error: "locked", retry_after_sec: retry }, 429);
  }

  let password = "";
  try {
    const body = await c.req.json<{ password?: unknown }>();
    if (typeof body.password === "string") password = body.password.slice(0, 200);
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  if (await passwordMatches(env.SESSION_SECRET, password, env.ADMIN_PASSWORD)) {
    await env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash = ?").bind(ipHash).run();
    const expiresAt = now + Number(env.ADMIN_SESSION_HOURS) * 3600 * 1000;
    setCookie(c, COOKIE, await signSession(env.SESSION_SECRET, expiresAt), {
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      path: COOKIE_PATH,
      maxAge: Number(env.ADMIN_SESSION_HOURS) * 3600,
    });
    return c.json({ ok: true, expires_at: new Date(expiresAt).toISOString() });
  }

  // Sai mật khẩu. Đã hết hạn khóa trước đó thì đếm lại từ đầu.
  const maxFails = Number(env.LOGIN_MAX_FAILS);
  const fails = (row && !row.locked_until ? row.fail_count : 0) + 1;
  const lockedUntil =
    fails >= maxFails ? new Date(now + Number(env.LOGIN_LOCK_MIN) * 60 * 1000).toISOString() : null;
  await env.DB.prepare(
    `INSERT INTO login_attempts (ip_hash, fail_count, last_failed_at, locked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT (ip_hash) DO UPDATE SET fail_count = excluded.fail_count,
       last_failed_at = excluded.last_failed_at, locked_until = excluded.locked_until`
  )
    .bind(ipHash, lockedUntil ? 0 : fails, nowIso, lockedUntil)
    .run();

  if (lockedUntil) {
    return c.json({ error: "locked", retry_after_sec: Number(env.LOGIN_LOCK_MIN) * 60 }, 429);
  }
  return c.json({ error: "wrong_password", remaining_attempts: maxFails - fails }, 401);
}

// POST /api/admin/logout
export function handleLogout(c: Ctx) {
  deleteCookie(c, COOKIE, { path: COOKIE_PATH, secure: true });
  return c.body(null, 204);
}

/** Chặn mọi /api/admin/* trừ đăng nhập khi thiếu cookie hợp lệ. */
export async function requireAdmin(c: Ctx, next: Next) {
  if (c.req.path === "/api/admin/login") return next();
  const ok = await verifySession(c.env.SESSION_SECRET, getCookie(c, COOKIE), Date.now());
  if (!ok) return c.json({ error: "unauthorized" }, 401);
  return next();
}
