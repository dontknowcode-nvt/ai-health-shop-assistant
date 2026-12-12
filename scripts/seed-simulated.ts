// Sinh dữ liệu mô phỏng 90 ngày (docs/04-basic-design.md mục 3.2 "Kịch bản dữ liệu mô phỏng", mục 4.7).
//
// Kịch bản: 40–80 cuộc trò chuyện mỗi ngày (cuối tuần thấp hơn); giờ cao điểm 9–11h và 20–22h;
// bot tự giải quyết 65–75%; hỏi ngoài giờ 35–45%; có ý định mua 30–40%; hài lòng khoảng 80%.
// Câu hỏi lấy từ seed-data/questions.json; câu trả lời lấy từ seed-data/answers.json nếu có
// (do capture-sim-answers.ts ghi), chưa có thì để trống nội dung bot. Không gọi AI.
//
// Mọi dòng ghi có is_simulated = 1. Trước khi ghi, xóa toàn bộ dữ liệu mô phỏng cũ (chỉ dòng is_simulated = 1).
// Số ngẫu nhiên có hạt giống cố định: chạy lại cho cùng kết quả (trừ việc mốc "hôm nay" dịch đi).
//
// Cách chạy (từ thư mục scripts/):
//   npx tsx seed-simulated.ts             # ghi vào database cục bộ (.wrangler/ ở thư mục gốc)
//   npx tsx seed-simulated.ts --dry-run   # chỉ sinh file SQL và in bảng tóm tắt
//   npx tsx seed-simulated.ts --remote    # database trên Cloudflare
//
// Gói miễn phí của D1 cho 100.000 dòng ghi mỗi ngày (đặt lại lúc 7h giờ Việt Nam); mỗi dòng mô phỏng tốn
// khoảng 4 dòng ghi (bảng + chỉ mục, đo ngày 18/11/2026), cả 90 ngày ~156.000. Vì vậy trên Cloudflare ghi hai phần,
// hai ngày khác nhau, cùng một mốc --now để hai phần ghép lại đúng như ghi một lần:
//   npx tsx seed-simulated.ts --remote --now 2026-11-18T14:00:00+07:00 --part recent   # 45 ngày gần nhất
//   npx tsx seed-simulated.ts --remote --now 2026-11-18T14:00:00+07:00 --part older    # 45 ngày cũ hơn, hôm sau
// Mỗi phần chỉ xóa và ghi dữ liệu mô phỏng thuộc khoảng ngày của phần đó.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const DAYS = 90;
const RECENT_DAYS = 45; // --part recent: 45 ngày gần nhất; --part older: phần còn lại
const WRITES_PER_ROW = 4; // dòng ghi D1 cho mỗi dòng dữ liệu (bảng + chỉ mục)
const REMOTE_WRITE_CAP = 90_000; // chừa ~10.000 dòng ghi trong ngày cho khung chat thật
const PART = opt("--part");
if (PART && PART !== "recent" && PART !== "older") throw new Error("--part chỉ nhận recent hoặc older");
const NOW_ARG = opt("--now");
if (NOW_ARG && Number.isNaN(Date.parse(NOW_ARG))) throw new Error(`--now không đọc được: ${NOW_ARG}`);
const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86400 * 1000;
const MODEL = "claude-haiku-5-5";

// --- Tham số kịch bản ---
const WEEKDAY_SESSIONS: [number, number] = [55, 80];
const WEEKEND_SESSIONS: [number, number] = [40, 55];
// Trọng số theo giờ (giờ Việt Nam, 0–23): cao điểm 9–11h và 20–22h. Chỉnh để tỷ lệ ngoài giờ ~40%.
const HOUR_WEIGHTS = [
  0.3, 0.15, 0.1, 0.1, 0.1, 0.2, 0.5, 1.2, // 0–7h
  3, 5.5, 6, 5.5, 3, 3, 3.5, 3.5, 3, // 8–16h
  1, 0.8, 1, 1.8, 2, 1.2, 0.3, // 17–23h
];
// Cuối tuần: cả ngày đều ngoài giờ hành chính, cao điểm buổi tối rõ hơn.
const WEEKEND_HOUR_WEIGHTS = [
  0.4, 0.2, 0.1, 0.1, 0.1, 0.2, 0.5, 1, // 0–7h
  2, 4, 4.5, 4, 2.5, 2, 2.5, 2.5, 2.5, // 8–16h
  2.5, 2.5, 3, 4.5, 5, 3.5, 1, // 17–23h
];
const TURN_WEIGHTS: [number, number][] = [[1, 30], [2, 35], [3, 22], [4, 13]];
const P_GREETING = 0.35;
const P_BOT_HANDOFF = 0.24; // bot đề nghị chuyển người
const P_BUTTON_HANDOFF = 0.06; // khách tự bấm "Gặp nhân viên"
const P_NEGATIVE = 0.15;
const P_INTENT = 0.14;
// Chi phí ước lượng cho dữ liệu mô phỏng (USD mỗi triệu token), kho kiến thức ~45.200 token đọc từ cache.
const KNOWLEDGE_TOKENS = 45200;
const PRICE = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };
const P_CACHE_HIT = 0.85;

const SUGGESTIONS = new Set([
  "Sản phẩm nào hỗ trợ xương khớp?",
  "Mua hàng và thanh toán thế nào?",
  "Chính sách đổi trả ra sao?",
  "Có giao hàng tận nơi không?",
]);

type Question = {
  id: string;
  text: string;
  category: string;
  product_ids: string[];
  source_ids: string[];
  purchase_intent: boolean;
  needs_handoff: boolean;
  handoff_reason: string | null;
  answered: boolean;
  sentiment: string;
};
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
type Answers = { answers: Record<string, { text: string; note: Note }> };

// --- Số ngẫu nhiên có hạt giống (mulberry32) ---
let seed = 20261118;
function rand(): number {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];
function weighted(weights: number[]): number {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}
function logNormal(median: number, sigma: number): number {
  const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  return median * Math.exp(sigma * z);
}
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");

// --- Đọc dữ liệu đầu vào ---
const questions: Question[] = JSON.parse(readFileSync(join(HERE, "seed-data/questions.json"), "utf8")).questions;
const answersPath = join(HERE, "seed-data/answers.json");
const answers: Answers["answers"] = existsSync(answersPath)
  ? (JSON.parse(readFileSync(answersPath, "utf8")) as Answers).answers
  : {};

const noteOf = (q: Question): Note =>
  answers[q.id]?.note ?? {
    category: q.category,
    product_ids: q.product_ids,
    source_ids: q.source_ids,
    purchase_intent: q.purchase_intent,
    needs_handoff: q.needs_handoff,
    handoff_reason: q.handoff_reason,
    handoff_summary: q.needs_handoff ? `Khách hỏi: "${q.text}"` : null,
    answered: q.answered,
    sentiment: q.sentiment,
  };

const greetPool = questions.filter((q) => q.category === "chao_hoi" && q.sentiment === "trung_tinh");
const handoffPool = questions.filter((q) => noteOf(q).needs_handoff);
const negPool = questions.filter((q) => !noteOf(q).needs_handoff && noteOf(q).sentiment === "tieu_cuc");
const intentPool = questions.filter(
  (q) => !noteOf(q).needs_handoff && noteOf(q).sentiment !== "tieu_cuc" && noteOf(q).purchase_intent
);
const neutralPool = questions.filter(
  (q) =>
    !noteOf(q).needs_handoff &&
    noteOf(q).sentiment !== "tieu_cuc" &&
    !noteOf(q).purchase_intent &&
    !greetPool.includes(q)
);

// --- Sinh dữ liệu ---
type Row = Record<string, string | number | null>;
const sessions: Row[] = [];
const messages: Row[] = [];
const events: Row[] = [];
const summary: { day: string; weekend: boolean; n: number }[] = [];
const hourCount = new Array(24).fill(0);
let nHanded = 0, nOutside = 0, nIntent = 0, nNegative = 0;

const now = NOW_ARG ? Date.parse(NOW_ARG) : Date.now();
const todayVnStart = Math.floor((now + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS;
const iso = (ms: number) => new Date(ms).toISOString();

for (let d = DAYS - 1; d >= 0; d--) {
  const dayStart = todayVnStart - d * DAY_MS; // 0h giờ Việt Nam
  const weekday = new Date(dayStart + VN_OFFSET_MS).getUTCDay(); // 0 = Chủ nhật
  const weekend = weekday === 0 || weekday === 6;
  const target = weekend ? int(...WEEKEND_SESSIONS) : int(...WEEKDAY_SESSIONS);
  let made = 0;

  for (let k = 0; k < target; k++) {
    const hour = weighted(weekend ? WEEKEND_HOUR_WEIGHTS : HOUR_WEIGHTS);
    let t = dayStart + hour * 3600_000 + int(0, 3599) * 1000;
    if (t > now) continue; // hôm nay: chỉ sinh tới thời điểm hiện tại

    // Chọn câu hỏi cho cuộc trò chuyện.
    const turns = TURN_WEIGHTS[weighted(TURN_WEIGHTS.map((w) => w[1]))][0];
    const r = rand();
    const botHandoff = r < P_BOT_HANDOFF;
    const buttonHandoff = !botHandoff && r < P_BOT_HANDOFF + P_BUTTON_HANDOFF;
    const middle: Question[] = [];
    if (rand() < P_NEGATIVE) middle.push(pick(negPool));
    if (rand() < P_INTENT) middle.push(pick(intentPool));
    const greet = rand() < P_GREETING ? [pick(greetPool)] : [];
    const last = botHandoff ? [pick(handoffPool)] : [];
    while (greet.length + middle.length + last.length < turns) middle.push(pick(neutralPool));
    middle.sort(() => rand() - 0.5);
    const asked = [...greet, ...middle, ...last];

    const sid = `sim-${hex(16)}`;
    let handedOff = 0, reason: string | null = null, negative = 0, intent = 0;
    const addEvent = (type: string, at: number, messageId: string | null, data: unknown = null) =>
      events.push({
        id: `sim-e-${hex(16)}`, session_id: sid, message_id: messageId, type,
        data: data === null ? null : JSON.stringify(data), created_at: iso(at), is_simulated: 1,
      });

    const firstAsk = asked.find((q) => q.category !== "chao_hoi");
    for (const q of asked) {
      if (q === firstAsk && SUGGESTIONS.has(q.text) && rand() < 0.6) {
        addEvent("click_suggestion", t - 2000, null, { text: q.text });
      }
      messages.push({
        id: `sim-m-${hex(16)}`, session_id: sid, role: "user", created_at: iso(t), content: q.text,
        category: null, products: null, sources: null, needs_handoff: null, handoff_reason: null,
        handoff_summary: null, answered: null, sentiment: null, purchase_intent: null, model: null,
        tokens_in: null, tokens_out: null, tokens_cached: null, cost_usd: null, ttft_ms: null, total_ms: null,
        is_simulated: 1,
      });

      const note = noteOf(q);
      const ttft = Math.round(Math.min(6000, Math.max(450, logNormal(1100, 0.35))));
      const total = ttft + int(1500, 5000);
      const hit = rand() < P_CACHE_HIT;
      const tokOut = int(150, 450);
      const tokIn = int(900, 2600) + (hit ? 0 : KNOWLEDGE_TOKENS);
      const cost =
        ((hit ? tokIn * PRICE.input + KNOWLEDGE_TOKENS * PRICE.cacheRead
              : (tokIn - KNOWLEDGE_TOKENS) * PRICE.input + KNOWLEDGE_TOKENS * PRICE.cacheWrite) +
          tokOut * PRICE.output) / 1e6;
      const mid = `sim-m-${hex(16)}`;
      const at = t + total;
      messages.push({
        id: mid, session_id: sid, role: "assistant", created_at: iso(at), content: answers[q.id]?.text ?? "",
        category: note.category, products: JSON.stringify(note.product_ids), sources: JSON.stringify(note.source_ids),
        needs_handoff: note.needs_handoff ? 1 : 0, handoff_reason: note.handoff_reason,
        handoff_summary: note.handoff_summary, answered: note.answered ? 1 : 0, sentiment: note.sentiment,
        purchase_intent: note.purchase_intent ? 1 : 0, model: MODEL, tokens_in: tokIn, tokens_out: tokOut,
        tokens_cached: hit ? KNOWLEDGE_TOKENS : 0, cost_usd: Math.round(cost * 1e6) / 1e6, ttft_ms: ttft,
        total_ms: total, is_simulated: 1,
      });
      if (note.needs_handoff) {
        handedOff = 1;
        reason ??= note.handoff_reason;
      }
      if (note.sentiment === "tieu_cuc") negative = 1;
      if (note.purchase_intent) intent = 1;

      // Hành động của khách sau câu trả lời.
      let et = at + int(3, 40) * 1000;
      const fb = rand();
      if (fb < (negative ? 0.25 : 0.04)) addEvent("feedback_down", et, mid);
      else if (fb < (negative ? 0.3 : 0.22)) addEvent("feedback_up", et, mid);
      if (note.product_ids.length && rand() < 0.15) {
        addEvent("click_product", (et += 5000), mid, { product_id: note.product_ids[0] });
        intent = 1;
      }
      if (note.source_ids.length && rand() < 0.08) addEvent("click_source", (et += 5000), mid, { source_id: note.source_ids[0] });
      if (note.category === "san_pham" && note.product_ids.length && rand() < 0.05) addEvent("click_read_more", (et += 5000), mid);
      if (note.needs_handoff && rand() < 0.7) {
        addEvent("handoff_open", (et += 3000), mid, { reason: note.handoff_reason });
        if (rand() < 0.65) addEvent(pick(["handoff_zalo", "handoff_zalo", "handoff_hotline", "handoff_messenger"]), (et += 4000), mid);
        if (rand() < 0.25) addEvent("copy_summary", (et += 2000), mid);
      }
      t = et + int(20, 120) * 1000;
    }
    if (buttonHandoff) {
      // Khách tự bấm "Gặp nhân viên" (tính là đã chuyển nhân viên, lý do khách yêu cầu).
      addEvent("handoff_open", t, null, { reason: "khach_yeu_cau" });
      if (rand() < 0.65) addEvent(pick(["handoff_zalo", "handoff_hotline", "handoff_messenger"]), t + 4000, null);
      handedOff = 1;
      reason ??= "khach_yeu_cau";
    }

    const start = Date.parse(messages.find((m) => m.session_id === sid && m.role === "user")!.created_at as string);
    sessions.push({
      id: sid, started_at: iso(start), last_active_at: iso(t), ip_hash: null, message_count: asked.length,
      handed_off: handedOff, handoff_reason: reason, has_negative: negative, has_purchase_intent: intent, is_simulated: 1,
    });
    made++;
    const vnStart = new Date(start + VN_OFFSET_MS);
    hourCount[vnStart.getUTCHours()]++;
    const minutes = vnStart.getUTCHours() * 60 + vnStart.getUTCMinutes();
    if (weekend || minutes < 8 * 60 || minutes >= 17 * 60) nOutside++;
    nHanded += handedOff;
    nIntent += intent;
    nNegative += negative;
  }
  summary.push({ day: iso(dayStart + VN_OFFSET_MS).slice(0, 10), weekend, n: made });
}

// --- Xuất SQL ---
const lit = (v: string | number | null) =>
  v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`;
// D1 giới hạn một câu lệnh 100 KB tính theo BYTE (chữ có dấu chiếm 2–3 byte), chia nhỏ cho an toàn.
const MAX_STMT_BYTES = 90_000;
const bytes = (s: string) => Buffer.byteLength(s, "utf8");
function inserts(table: string, rows: Row[]): string[] {
  if (!rows.length) return [];
  const cols = Object.keys(rows[0]);
  const head = `INSERT INTO ${table} (${cols.join(", ")}) VALUES\n`;
  const out: string[] = [];
  let buf: string[] = [];
  let size = bytes(head);
  for (const r of rows) {
    const v = `(${cols.map((c) => lit(r[c])).join(", ")})`;
    const vBytes = bytes(v);
    if (buf.length && size + vBytes > MAX_STMT_BYTES) {
      out.push(head + buf.join(",\n") + ";");
      buf = [];
      size = bytes(head);
    }
    buf.push(v);
    size += vBytes + 2;
  }
  out.push(head + buf.join(",\n") + ";");
  return out;
}
// --part: chỉ lấy các cuộc trò chuyện bắt đầu trong khoảng ngày của phần đó (mốc 0h giờ Việt Nam).
const cutoff = iso(todayVnStart - (RECENT_DAYS - 1) * DAY_MS);
const inPart = (s: Row) => !PART || (PART === "recent" ? (s.started_at as string) >= cutoff : (s.started_at as string) < cutoff);
const partSessions = sessions.filter(inPart);
const partIds = new Set(partSessions.map((s) => s.id));
const partMessages = messages.filter((m) => partIds.has(m.session_id));
const partEvents = events.filter((e) => partIds.has(e.session_id));
const scope = !PART
  ? ""
  : ` AND session_id IN (SELECT id FROM sessions WHERE is_simulated = 1 AND started_at ${PART === "recent" ? ">=" : "<"} '${cutoff}')`;
const sql = [
  "-- Dữ liệu mô phỏng, sinh bởi scripts/seed-simulated.ts. Chỉ xóa và ghi dòng is_simulated = 1.",
  `DELETE FROM events WHERE is_simulated = 1${scope};`,
  `DELETE FROM messages WHERE is_simulated = 1${scope};`,
  `DELETE FROM sessions WHERE is_simulated = 1${PART ? ` AND started_at ${PART === "recent" ? ">=" : "<"} '${cutoff}'` : ""};`,
  ...inserts("sessions", partSessions),
  ...inserts("messages", partMessages),
  ...inserts("events", partEvents),
].join("\n");
const estWrites = (partSessions.length + partMessages.length + partEvents.length) * WRITES_PER_ROW;
const cacheDir = join(HERE, ".cache");
mkdirSync(cacheDir, { recursive: true });
const sqlPath = join(cacheDir, "simulated.sql");
writeFileSync(sqlPath, sql);

// --- Bảng tóm tắt, đối chiếu kịch bản ---
const n = sessions.length;
const pct = (x: number) => Math.round((x / n) * 1000) / 10;
const full = summary.filter((s) => s.day !== summary[summary.length - 1].day); // bỏ hôm nay (chưa hết ngày)
const wd = full.filter((s) => !s.weekend).map((s) => s.n);
const we = full.filter((s) => s.weekend).map((s) => s.n);
const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
const topHours = (from: number, to: number) =>
  hourCount.map((c, h) => [h, c]).slice(from, to + 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h]) => h).sort((a, b) => a - b);
const morning = topHours(0, 16);
const evening = topHours(17, 23);
const check = (ok: boolean) => (ok ? "đạt" : "NGOÀI KHOẢNG");
const rows: [string, string, string, string][] = [
  ["Số ngày", String(summary.length), "90", check(summary.length === DAYS)],
  ["Cuộc trò chuyện / ngày (thấp nhất – cao nhất)", `${Math.min(...full.map((s) => s.n))} – ${Math.max(...full.map((s) => s.n))}`, "40 – 80", check(Math.min(...full.map((s) => s.n)) >= 40 && Math.max(...full.map((s) => s.n)) <= 80)],
  ["Trung bình ngày thường / cuối tuần", `${avg(wd)} / ${avg(we)}`, "cuối tuần thấp hơn", check(avg(we) < avg(wd))],
  ["Bot tự giải quyết", `${pct(n - nHanded)}%`, "65 – 75%", check(pct(n - nHanded) >= 65 && pct(n - nHanded) <= 75)],
  ["Hỏi ngoài giờ hành chính", `${pct(nOutside)}%`, "35 – 45%", check(pct(nOutside) >= 35 && pct(nOutside) <= 45)],
  ["Có ý định mua", `${pct(nIntent)}%`, "30 – 40%", check(pct(nIntent) >= 30 && pct(nIntent) <= 40)],
  ["Hài lòng (không có lượt tiêu cực)", `${pct(n - nNegative)}%`, "khoảng 80%", check(Math.abs(pct(n - nNegative) - 80) <= 5)],
  ["3 giờ đông nhất buổi sáng–chiều / buổi tối", `${morning.join(", ")}h / ${evening.join(", ")}h`, "9–11h / 20–22h", check(morning.join() === "9,10,11" && evening.join() === "20,21,22")],
];
console.log(`\nDữ liệu mô phỏng: ${n} cuộc trò chuyện, ${messages.length} tin, ${events.length} sự kiện; câu trả lời thật: ${Object.keys(answers).length}/${questions.length} câu mẫu.\n`);
console.log("| Chỉ số | Sinh ra | Kịch bản | Kết quả |\n|---|---|---|---|");
for (const r of rows) console.log(`| ${r.join(" | ")} |`);
console.log(`\nMốc "hôm nay": ${new Date(now + VN_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ")} giờ Việt Nam`);
console.log(
  `Phần ghi: ${PART ? `${PART === "recent" ? "từ" : "trước"} ${new Date(Date.parse(cutoff) + VN_OFFSET_MS).toISOString().slice(0, 10)} (${PART})` : "cả 90 ngày"}` +
    ` · ${partSessions.length} cuộc, ${partMessages.length} tin, ${partEvents.length} sự kiện · ước tính ${estWrites.toLocaleString("vi-VN")} dòng ghi D1`
);
console.log(`File SQL: ${sqlPath}`);

// --- Ghi vào database ---
if (args.includes("--dry-run")) process.exit(0);
const target = args.includes("--remote") ? "--remote" : "--local";
if (target === "--remote" && estWrites > REMOTE_WRITE_CAP && !args.includes("--force")) {
  console.error(
    `DỪNG: ước tính ${estWrites} dòng ghi, vượt ${REMOTE_WRITE_CAP} (gói miễn phí D1: 100.000 dòng/ngày). ` +
      "Ghi từng phần bằng --part recent / --part older vào hai ngày khác nhau."
  );
  process.exit(1);
}
console.log(`Đang ghi vào database ${target === "--remote" ? "trên Cloudflare" : "cục bộ"}...`);
execFileSync("npx", ["wrangler", "d1", "execute", "DB", target, "--yes", `--file=${sqlPath}`], {
  cwd: ROOT,
  stdio: ["ignore", "ignore", "inherit"],
});
console.log("Xong.");
