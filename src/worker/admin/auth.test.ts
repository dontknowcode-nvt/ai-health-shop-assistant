// Kiểm thử cookie đăng nhập admin. Nếu đỏ: người ngoài có thể giả cookie hoặc dùng cookie hết hạn để vào admin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordMatches, signSession, verifySession } from "./auth.ts";

const SECRET = "bi-mat-thu";
const now = Date.UTC(2026, 10, 18, 8);

test("cookie hợp lệ được nhận; sửa, hết hạn, sai khóa đều bị từ chối", async () => {
  const value = await signSession(SECRET, now + 3600_000);
  assert.equal(await verifySession(SECRET, value, now), true);
  // Đổi hạn dùng để kéo dài phiên: chữ ký không còn khớp.
  const forged = value.replace(/^\d+/, String(now + 999 * 3600_000));
  assert.equal(await verifySession(SECRET, forged, now), false);
  assert.equal(await verifySession(SECRET, value, now + 3600_000), false);
  assert.equal(await verifySession("khoa-khac", value, now), false);
  assert.equal(await verifySession(SECRET, undefined, now), false);
});

test("mật khẩu: đúng thì nhận, sai hoặc chưa đặt mật khẩu thì từ chối", async () => {
  assert.equal(await passwordMatches(SECRET, "mat-khau", "mat-khau"), true);
  assert.equal(await passwordMatches(SECRET, "mat-khaU", "mat-khau"), false);
  assert.equal(await passwordMatches(SECRET, "", ""), false);
});
