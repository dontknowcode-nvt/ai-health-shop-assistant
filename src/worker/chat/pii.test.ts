// Lớp che 1. Nếu đỏ: số điện thoại, email, số giấy tờ của khách bị gửi cho AI và lưu vào
// database; hoặc ngược lại, giá và liều dùng bị che khiến bot trả lời sai.
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskPII } from "./pii";

test("che số điện thoại ở mọi cách viết thường gặp", () => {
  for (const phone of ["0912345678", "0912 345 678", "0912.345.678", "+84 912 345 678", "0912-345-678", "84912345678", "024 3826 1234"]) {
    assert.equal(maskPII(`Gọi em số ${phone} nhé`), "Gọi em số [SĐT] nhé", phone);
  }
});

test("che email, CCCD 12 số, số thẻ 16 số có dấu cách", () => {
  assert.equal(maskPII("email: lan.nguyen92@gmail.com"), "email: [EMAIL]");
  assert.equal(maskPII("CCCD 001234567890"), "CCCD [SỐ]");
  assert.equal(maskPII("thẻ 4111 1111 1111 1111 hết hạn"), "thẻ [SỐ] hết hạn");
  assert.equal(maskPII("STK 1903.6543.2100.1"), "STK [SỐ]");
});

test("không che số lượng, hàm lượng, giá, hotline", () => {
  const keep = [
    "Hộp 30 viên, uống 2 viên mỗi ngày",
    "Vitamin C 500mg",
    "Tôi mua 2 hộp",
    "Giá 452.000 đ",
    "Collagen giá 3.100.000 đ",
    "Giá 452.000 - 540.000 hay 452.000 540.000",
    "Hotline 1900 0000",
    "Hạn dùng 36 tháng kể từ ngày 18/11/2026",
  ];
  for (const text of keep) assert.equal(maskPII(text), text);
});

test("che nhiều loại trong cùng một tin, giữ nguyên nội dung sức khỏe", () => {
  assert.equal(
    maskPII("Tôi đang mang thai, sđt 0987654321, mail a@b.vn, cần tư vấn Vital Pregna"),
    "Tôi đang mang thai, sđt [SĐT], mail [EMAIL], cần tư vấn Vital Pregna",
  );
});
