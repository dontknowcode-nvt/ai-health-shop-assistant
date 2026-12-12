// Lấy câu trả lời của bot cho câu hỏi mẫu trên máy, lưu chữ trả lời và phiếu ghi chú
// vào seed-data/answers.json để seed-simulated.ts dùng trong hội thoại mô phỏng.
// Mỗi câu là một lần gọi Claude; --force để lấy lại tất cả câu đã có.
// Lưu ý: giới hạn MAX_PER_IP_DAY (100 tin/ngày/IP) tính cả các lần chạy này.
//
// Cách chạy (từ thư mục scripts/):
//   npx tsx capture-sim-answers.ts [--force] [--base http://localhost:8787]
// Các phiên được lưu như dữ liệu thật trong database cục bộ, tách biệt dữ liệu mô phỏng.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const QUESTIONS = join(HERE, "seed-data/questions.json");
const ANSWERS = join(HERE, "seed-data/answers.json");

const args = process.argv.slice(2);
const force = args.includes("--force");
const baseIdx = args.indexOf("--base");
const BASE = baseIdx >= 0 ? args[baseIdx + 1] : "http://localhost:8787";

type Question = { id: string; text: string };
type Note = {
  category: string;
  product_ids: string[];
  source_ids: string[];
  purchase_intent: boolean;
  needs_handoff: boolean;
  handoff_reason: string | null;
  handoff_summary: string | null;
  answered: boolean;
  sentiment: string;
};
type Answer = { text: string; note: Note; message_id: string; note_missing: boolean; captured_at: string };
type AnswersFile = { _note: string; model: string | null; answers: Record<string, Answer> };

const questions: Question[] = JSON.parse(readFileSync(QUESTIONS, "utf8")).questions;
const file: AnswersFile = existsSync(ANSWERS)
  ? JSON.parse(readFileSync(ANSWERS, "utf8"))
  : {
      _note: "Câu trả lời thật của bot cho câu hỏi mẫu, sinh bởi scripts/capture-sim-answers.ts. Dùng cho hội thoại mô phỏng.",
      model: null,
      answers: {},
    };

/** Gửi một câu, đọc luồng sự kiện (text/event-stream) tới khi `done`. */
async function ask(text: string): Promise<{ text: string; messageId: string }> {
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: text }),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let answer = "";
  let messageId = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      const event = /^event: ?(.*)$/m.exec(block)?.[1]?.trim();
      const data = block
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""))
        .join("\n");
      const payload = data ? JSON.parse(data) : {};
      if (event === "delta") answer += payload.text ?? "";
      else if (event === "note") messageId = payload.message_id;
      else if (event === "blocked") throw new Error(`bị chặn: ${payload.reason}`);
      else if (event === "error") throw new Error(`lỗi: ${payload.message}`);
    }
  }
  if (!messageId) throw new Error("không nhận được phiếu ghi chú (sự kiện note)");
  return { text: answer, messageId };
}

type Row = {
  id: string;
  content: string;
  category: string | null;
  products: string | null;
  sources: string | null;
  needs_handoff: number | null;
  handoff_reason: string | null;
  handoff_summary: string | null;
  answered: number | null;
  sentiment: string | null;
  purchase_intent: number | null;
  note_missing: number;
  model: string | null;
};

/** Đọc đủ các trường phiếu (kể cả trường không gửi về widget) từ database cục bộ. */
function readNotes(ids: string[]): Row[] {
  if (!ids.length) return [];
  const list = ids.map((id) => `'${id.replace(/'/g, "''")}'`).join(",");
  const out = execFileSync(
    "npx",
    [
      "wrangler", "d1", "execute", "DB", "--local", "--json", "--command",
      `SELECT id, content, category, products, sources, needs_handoff, handoff_reason, handoff_summary, answered, sentiment, purchase_intent, note_missing, model FROM messages WHERE id IN (${list})`,
    ],
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }
  );
  return (JSON.parse(out) as { results: Row[] }[])[0].results;
}

const todo = questions.filter((q) => force || !file.answers[q.id]);
console.log(`Bot: ${BASE}. Cần lấy ${todo.length}/${questions.length} câu.`);
const captured: { q: Question; messageId: string; text: string }[] = [];
for (const q of todo) {
  try {
    const r = await ask(q.text);
    captured.push({ q, ...r });
    console.log(`  ✓ ${q.id} ${q.text}`);
  } catch (e) {
    console.log(`  ✗ ${q.id} ${q.text}: ${(e as Error).message}`);
  }
}

const parse = (s: string | null): string[] => {
  try {
    const v = JSON.parse(s ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const rows = new Map(readNotes(captured.map((c) => c.messageId)).map((r) => [r.id, r]));
for (const c of captured) {
  const r = rows.get(c.messageId);
  if (!r) {
    console.log(`  ✗ ${c.q.id}: không tìm thấy tin ${c.messageId} trong database cục bộ`);
    continue;
  }
  file.model = r.model ?? file.model;
  file.answers[c.q.id] = {
    // Lấy bản đã lưu trong database (đúng nội dung bot đã trả lời), dự phòng bằng chữ nhận qua luồng.
    text: r.content || c.text,
    note: {
      category: r.category ?? "khac",
      product_ids: parse(r.products),
      source_ids: parse(r.sources),
      purchase_intent: r.purchase_intent === 1,
      needs_handoff: r.needs_handoff === 1,
      handoff_reason: r.handoff_reason,
      handoff_summary: r.handoff_summary,
      answered: r.answered !== 0,
      sentiment: r.sentiment ?? "trung_tinh",
    },
    message_id: c.messageId,
    note_missing: r.note_missing === 1,
    captured_at: new Date().toISOString(),
  };
}
writeFileSync(ANSWERS, JSON.stringify(file, null, 1) + "\n");
const missing = questions.filter((q) => !file.answers[q.id]).length;
console.log(`Đã ghi ${ANSWERS}. Có ${questions.length - missing}/${questions.length} câu; thiếu ${missing}.`);
