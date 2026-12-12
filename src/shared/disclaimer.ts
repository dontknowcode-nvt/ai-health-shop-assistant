// Ghi chú "không phải là thuốc": giao diện hiện dưới câu trả lời khi phiếu ghi disclaimer = true.
// Model đôi khi vẫn tự chép câu này vào đầu đoạn cuối; khi đó bỏ câu đó để khách không đọc hai lần.
// Chỉ xét đoạn CUỐI và chỉ bỏ đúng câu cảnh báo đứng đầu đoạn (kể cả dạng "Ghi chú: …"); phần còn lại
// của đoạn giữ nguyên. Dòng trích mục "Lưu ý" của nhãn (gạch đầu dòng, liệt kê bằng dấu ;) không bị đụng.
// widget.js có bản chép của biểu thức này (JS thuần, không dùng chung module được): sửa thì sửa cả hai.
export const DISCLAIMER_TEXT = "Lưu ý: Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.";

const TAIL_RE = /(\n\s*\n|\n)[ \t*_]*(?:(?:lưu ý|ghi chú):?\s*)?[^\n.;]{0,60}không phải là thuốc[^\n.]{0,80}(?:\.|$)[ \t]*([^\n]*)$/i;

export function stripDisclaimerTail(text: string): string {
  return text.trimEnd().replace(TAIL_RE, (_m, sep: string, rest: string) => (rest.trim() ? sep + rest.trim() : "")).trimEnd();
}
