// Dựng lịch sử gửi Claude. Nếu đỏ: lời gọi phiếu cũ không đi liền kết quả của nó thì API từ chối
// cả yêu cầu, MỌI khách gặp lỗi từ tin thứ hai; hoặc lời gọi phiếu cũ mất, bot lại quên phiếu ở
// hội thoại nhiều lượt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMessages, type HistoryRow } from "./history";

const user = (id: string, content: string): HistoryRow => ({
  id, role: "user", content, category: null, products: null, sources: null, purchase_intent: null,
  needs_handoff: null, handoff_reason: null, handoff_summary: null, answered: null, sentiment: null, disclaimer: null,
});
const bot = (id: string, content: string, extra: Partial<HistoryRow> = {}): HistoryRow => ({
  id, role: "assistant", content, category: "san_pham", products: '["joints-ultra"]', sources: '["joints-ultra"]',
  purchase_intent: 1, needs_handoff: 0, handoff_reason: null, handoff_summary: null, answered: 1,
  sentiment: "trung_tinh", disclaimer: null, ...extra,
});

test("mỗi câu trả lời cũ kèm lời gọi phiếu, tin kế tiếp của khách mở đầu bằng kết quả của nó", () => {
  const msgs = buildMessages(
    [
      user("u1", "Joints Ultra giá bao nhiêu?"),
      bot("b1", "Giá tham khảo 540.000 đ."),
      user("u2", "Ship về Cần Thơ bao nhiêu?"),
      bot("b2", "Em chưa có thông tin phí ship.", { needs_handoff: 1, handoff_reason: "khong_co_thong_tin", handoff_summary: "Khách hỏi phí ship." }),
    ],
    "Cho tôi gặp nhân viên",
  );
  assert.deepEqual(msgs.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
  for (const i of [1, 3]) {
    const content = msgs[i].content as Array<{ type: string; id?: string; input?: Record<string, unknown> }>;
    const call = content.find((b) => b.type === "tool_use")!;
    const next = msgs[i + 1].content as Array<{ type: string; tool_use_id?: string; text?: string }>;
    assert.equal(next[0].type, "tool_result");
    assert.equal(next[0].tool_use_id, call.id);
    assert.equal(call.input!.masked_user_message, i === 1 ? "Joints Ultra giá bao nhiêu?" : "Ship về Cần Thơ bao nhiêu?");
  }
  const second = (msgs[3].content as Array<{ type: string; input?: Record<string, unknown> }>)[1].input!;
  assert.equal(second.needs_handoff, true);
  assert.equal(second.handoff_reason, "khong_co_thong_tin");
  assert.equal((msgs[4].content as Array<{ text?: string }>)[1].text, "Cho tôi gặp nhân viên");
});

test("cửa sổ lịch sử cắt giữa chừng: bỏ câu trả lời đứng đầu, lượt đầu luôn là của khách", () => {
  const msgs = buildMessages([bot("b0", "Câu trả lời cũ bị cắt nửa cuộc."), user("u1", "Còn Collagen Max?")], "Mua ở đâu?");
  assert.equal(msgs[0].role, "user");
  assert.equal(msgs[0].content, "Còn Collagen Max?");
  assert.equal(msgs.at(-1)!.content, "Mua ở đâu?");
});
