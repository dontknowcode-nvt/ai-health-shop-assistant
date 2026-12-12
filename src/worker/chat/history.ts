// Dựng lịch sử hội thoại gửi cho Claude.
//
// Trước đây mỗi câu trả lời cũ của bot chỉ được gửi lại phần chữ. Claude thấy các lượt trước
// "không điền phiếu" nên bắt chước, từ lượt thứ 3 hay quên gọi ghi_phieu (thăm dò: 20/38 lượt
// có phiếu). Nay mỗi câu trả lời cũ được gửi kèm lời gọi ghi_phieu đã ghi (dựng lại từ các cột
// phiếu trong database) và kết quả công cụ ở tin kế tiếp của khách (thăm dò: 38/38 lượt có phiếu).
import type Anthropic from "@anthropic-ai/sdk";
import { NOTE_TOOL_NAME } from "./note";

/** Một dòng trong bảng messages, theo thứ tự thời gian tăng dần. */
export interface HistoryRow {
  id: string;
  role: "user" | "assistant";
  content: string;
  category: string | null;
  products: string | null;
  sources: string | null;
  purchase_intent: number | null;
  needs_handoff: number | null;
  handoff_reason: string | null;
  handoff_summary: string | null;
  answered: number | null;
  sentiment: string | null;
  disclaimer: number | null;
}

const NOTE_RESULT = "Đã ghi phiếu.";

function ids(json: string | null): string[] {
  try {
    const v = JSON.parse(json ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Lời gọi ghi_phieu của một câu trả lời cũ, dựng lại từ các cột phiếu đã lưu. */
function noteCall(row: HistoryRow, userMessage: string): Anthropic.ToolUseBlockParam {
  return {
    type: "tool_use",
    id: `phieu_${row.id.replace(/[^A-Za-z0-9_-]/g, "")}`,
    name: NOTE_TOOL_NAME,
    input: {
      category: row.category ?? "khac",
      product_ids: ids(row.products),
      source_ids: ids(row.sources),
      purchase_intent: row.purchase_intent === 1,
      needs_handoff: row.needs_handoff === 1,
      handoff_reason: row.needs_handoff === 1 ? (row.handoff_reason ?? "") : "",
      handoff_summary: row.needs_handoff === 1 ? (row.handoff_summary ?? "") : "",
      answered: row.answered !== 0,
      sentiment: row.sentiment ?? "trung_tinh",
      disclaimer: row.disclaimer === 1,
      masked_user_message: userMessage,
    },
  };
}

/**
 * Lịch sử (cũ → mới) + tin mới của khách → danh sách tin gửi Claude.
 * Quy tắc của API: lượt đầu là của khách; sau một lời gọi công cụ, tin kế tiếp của khách
 * phải mở đầu bằng kết quả công cụ đó.
 */
export function buildMessages(rows: HistoryRow[], newMessage: string): Anthropic.MessageParam[] {
  const kept = rows.filter((r) => r.content.trim() !== "");
  // Cửa sổ lịch sử có thể cắt giữa chừng: bỏ các câu trả lời đứng trước tin đầu tiên của khách.
  while (kept.length && kept[0].role !== "user") kept.shift();

  const messages: Anthropic.MessageParam[] = [];
  let pendingToolId: string | null = null;
  let lastUser = "";
  const pushUser = (text: string) => {
    if (pendingToolId) {
      messages.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: pendingToolId, content: NOTE_RESULT },
          { type: "text", text },
        ],
      });
      pendingToolId = null;
    } else {
      messages.push({ role: "user", content: text });
    }
  };

  for (const row of kept) {
    if (row.role === "user") {
      pushUser(row.content);
      lastUser = row.content;
    } else {
      const call = noteCall(row, lastUser);
      messages.push({ role: "assistant", content: [{ type: "text", text: row.content }, call] });
      pendingToolId = call.id;
    }
  }
  pushUser(newMessage);
  return messages;
}
