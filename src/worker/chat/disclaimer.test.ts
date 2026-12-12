// Nếu đỏ: khách đọc câu "không phải là thuốc" hai lần (trong lời và ở ghi chú), hoặc tệ hơn,
// một đoạn nội dung thật bị cắt mất khỏi câu trả lời.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stripDisclaimerTail } from "../../shared/disclaimer";

test("bỏ đoạn cuối chỉ lặp lại câu cảnh báo, giữ nguyên mọi nội dung khác", () => {
  const body = "Bên em có:\n- **Joints ULTRA**: hỗ trợ sức khỏe của khớp và sụn.";
  assert.equal(stripDisclaimerTail(`${body}\n\nThực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.`), body);
  assert.equal(stripDisclaimerTail(`${body}\n\nLưu ý: Thực phẩm bảo vệ sức khỏe không phải là thuốc.\n`), body);
  // Câu cảnh báo nằm giữa đoạn trả lời (khách hỏi có bỏ thuốc được không): là nội dung, giữ nguyên.
  const answer = "Anh/chị không nên tự bỏ thuốc. Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh, anh/chị hỏi bác sĩ đang điều trị nhé.";
  assert.equal(stripDisclaimerTail(answer), answer);
  assert.equal(stripDisclaimerTail(body), body);
  assert.equal(stripDisclaimerTail(`${body}\n\nGhi chú: Thông tin chỉ mang tính tham khảo, không phải là thuốc.`), body);
  // Trích nguyên mục "Lưu ý" của nhãn (nhãn có câu này): là nội dung nhãn, giữ nguyên.
  const label = `${body}\n- Lưu ý: không dùng cho người mẫn cảm với bất kỳ thành phần nào; không sử dụng vượt quá liều lượng đã khuyến cáo; thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.`;
  assert.equal(stripDisclaimerTail(label), label);
  // Đoạn cuối mở đầu bằng câu cảnh báo rồi đến lời khuyên khác: chỉ bỏ câu cảnh báo.
  assert.equal(
    stripDisclaimerTail(`${body}\n\nThực phẩm bảo vệ sức khỏe không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh. Anh/chị nên hỏi bác sĩ trước khi chọn.`),
    `${body}\n\nAnh/chị nên hỏi bác sĩ trước khi chọn.`,
  );
});
