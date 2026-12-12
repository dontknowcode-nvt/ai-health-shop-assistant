// Lớp che 1 (docs/04-basic-design.md mục 4.6): quy tắc nhận dạng, chạy bằng code
// TRƯỚC khi gửi cho AI và TRƯỚC khi lưu. Che thông tin định danh, giữ nội dung sức khỏe.
//
//   số điện thoại          → [SĐT]
//   email                  → [EMAIL]
//   chuỗi từ 9 chữ số trở lên (CCCD, số tài khoản, số thẻ…) → [SỐ]
//
// Không phụ thuộc thư viện ngoài để kiểm thử chạy thẳng trên máy.

/** Email: phần tên @ tên miền có dấu chấm. */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/**
 * Số điện thoại Việt Nam, cho phép dấu cách, chấm, gạch giữa các chữ số:
 * - đầu 0 hoặc +84 / 84 / (+84)
 * - di động: 3, 5, 7, 8, 9 + 8 chữ số (tổng 10 số với đầu 0)
 * - cố định: 2 + 9 chữ số (tổng 11 số với đầu 0)
 * Hotline dạng 1800.xxxx, 1900.xxxx không bị coi là SĐT cá nhân (không có đầu 0/84).
 */
const PHONE = /(?<![\w+])(?:\(?\+?84\)?[ .-]?|0)(?:[35789](?:[ .-]?\d){8}|2(?:[ .-]?\d){9})(?!\d)/g;

/** Một dãy chữ số, có thể ngăn bởi một dấu cách, chấm, phẩy hoặc gạch. */
const DIGIT_RUN = /(?<!\d)\d(?:[ .,-]?\d)*(?!\d)/g;

/** Số tiền viết kiểu Việt Nam: 1–3 chữ số đầu (không bắt đầu bằng 0), sau đó các nhóm .000 */
const PRICE = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/;

const MIN_DIGITS = 9;

function maskDigitRun(run: string): string {
  const digits = run.replace(/\D/g, "").length;
  if (digits < MIN_DIGITS) return run;
  // Ngoại lệ: hai giá trở lên đứng cạnh nhau ("452.000 - 540.000", "452.000 540.000")
  // bị nối thành một dãy dài nhưng thực chất là các con số tiền riêng lẻ.
  const parts = run.split(/[ -]/).filter(Boolean);
  if (parts.length >= 2 && parts.every((p) => PRICE.test(p) && p.replace(/\D/g, "").length < MIN_DIGITS)) {
    return run;
  }
  return "[SỐ]";
}

/** Che SĐT, email, chuỗi số dài. Thứ tự: email trước (email có thể chứa số), rồi SĐT, rồi số dài. */
export function maskPII(text: string): string {
  return text.replace(EMAIL, "[EMAIL]").replace(PHONE, "[SĐT]").replace(DIGIT_RUN, maskDigitRun);
}
