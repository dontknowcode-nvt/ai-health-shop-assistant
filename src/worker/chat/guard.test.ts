// Giới hạn chống spam. Nếu đỏ: kẻ phá gửi tin không giới hạn làm tốn tiền API,
// hoặc khách thật bị chặn oan / nhận sai lời nhắn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGuard, startOfVietnamDay, type GuardInput } from "./guard";

const LIMITS = { maxChars: 500, ratePerMin: 10, maxPerSession: 30, maxPerIpDay: 100 };
const OK: GuardInput = { botEnabled: true, messageLength: 20, sessionLastMinute: 0, sessionTotal: 0, ipToday: 0 };

test("cho qua đúng đến giới hạn, chặn tin vượt giới hạn", () => {
  assert.equal(checkGuard({ ...OK, messageLength: 500 }, LIMITS), null);
  assert.equal(checkGuard({ ...OK, messageLength: 501 }, LIMITS), "too_long");
  // Đã có 9 tin trong phút → tin thứ 10 được gửi; đã có 10 → tin thứ 11 bị chặn.
  assert.equal(checkGuard({ ...OK, sessionLastMinute: 9 }, LIMITS), null);
  assert.equal(checkGuard({ ...OK, sessionLastMinute: 10 }, LIMITS), "rate_minute");
  assert.equal(checkGuard({ ...OK, sessionTotal: 29 }, LIMITS), null);
  assert.equal(checkGuard({ ...OK, sessionTotal: 30 }, LIMITS), "rate_session");
  assert.equal(checkGuard({ ...OK, ipToday: 99 }, LIMITS), null);
  assert.equal(checkGuard({ ...OK, ipToday: 100 }, LIMITS), "rate_ip");
});

test("kiểm tra theo đúng thứ tự: bot tắt → độ dài → phút → phiên → IP", () => {
  const all: GuardInput = { botEnabled: false, messageLength: 900, sessionLastMinute: 50, sessionTotal: 50, ipToday: 500 };
  assert.equal(checkGuard(all, LIMITS), "bot_off");
  assert.equal(checkGuard({ ...all, botEnabled: true }, LIMITS), "too_long");
  assert.equal(checkGuard({ ...all, botEnabled: true, messageLength: 10 }, LIMITS), "rate_minute");
  assert.equal(checkGuard({ ...all, botEnabled: true, messageLength: 10, sessionLastMinute: 0 }, LIMITS), "rate_session");
  assert.equal(checkGuard({ ...OK, ipToday: 500 }, LIMITS), "rate_ip");
});

test("ngày của giới hạn IP tính theo giờ Việt Nam", () => {
  // 23:59 ngày 18/11 giờ Việt Nam vẫn thuộc ngày 18/11 (bắt đầu 17:00 UTC ngày 17/11)
  assert.equal(startOfVietnamDay(new Date("2026-11-18T16:59:00Z")), "2026-11-17T17:00:00.000Z");
  // 00:00 ngày 19/11 giờ Việt Nam: sang ngày mới, bộ đếm làm lại
  assert.equal(startOfVietnamDay(new Date("2026-11-18T17:00:00Z")), "2026-11-18T17:00:00.000Z");
});
