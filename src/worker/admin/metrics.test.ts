// Kiểm thử cách tính số liệu dashboard trên bộ dữ liệu nhỏ soạn tay.
// Nếu đỏ: dashboard báo sai số cho người quản lý, hoặc trộn dữ liệu mô phỏng với dữ liệu thật.
// Chạy trên SQLite của Node với đúng migration của D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { cachedJson, computeMetrics, metricsCacheKey, parseRange, type JsonCache, type SqlDb } from "./metrics.ts";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("../db/migrations/0001_init.sql", import.meta.url), "utf8"));
const sql: SqlDb = { all: async (q, p) => db.prepare(q).all(...(p as never[])) as never };

// Giờ Việt Nam → ISO UTC.
const vn = (s: string) => new Date(`${s}+07:00`).toISOString();

function session(id: string, startVN: string, f: { sim: number; handed?: number; reason?: string; neg?: number; intent?: number }) {
  db.prepare(
    `INSERT INTO sessions (id, started_at, last_active_at, handed_off, handoff_reason, has_negative, has_purchase_intent, is_simulated)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, vn(startVN), vn(startVN), f.handed ?? 0, f.reason ?? null, f.neg ?? 0, f.intent ?? 0, f.sim);
}
let seq = 0;
function user(sid: string, atVN: string, content: string, sim: number) {
  db.prepare(`INSERT INTO messages (id, session_id, role, created_at, content, is_simulated) VALUES (?, ?, 'user', ?, ?, ?)`)
    .run(`m${++seq}`, sid, vn(atVN), content, sim);
}
function bot(id: string, sid: string, atVN: string, a: { cat: string; products?: string[]; ttft: number | null; cost: number; answered?: number }, sim: number) {
  db.prepare(
    `INSERT INTO messages (id, session_id, role, created_at, content, category, products, answered, ttft_ms, cost_usd, is_simulated)
     VALUES (?, ?, 'assistant', ?, '...', ?, ?, ?, ?, ?, ?)`
  ).run(id, sid, vn(atVN), a.cat, JSON.stringify(a.products ?? []), a.answered ?? 1, a.ttft, a.cost, sim);
}
function event(sid: string, mid: string | null, type: string, atVN: string, sim: number) {
  db.prepare(`INSERT INTO events (id, session_id, message_id, type, created_at, is_simulated) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(`e${++seq}`, sid, mid, type, vn(atVN), sim);
}

// --- Dữ liệu mô phỏng (10/11/2026 là thứ Ba, 14/11/2026 là thứ Bảy) ---
// S1: trong giờ, tự giải quyết, có ý định mua. Khách bấm 👍 rồi đổi thành 👎 ở câu đầu.
session("S1", "2026-11-10T09:00:00", { sim: 1, intent: 1 });
user("S1", "2026-11-10T09:00:00", "Joints Ultra giá bao nhiêu?", 1);
bot("S1a1", "S1", "2026-11-10T09:00:05", { cat: "san_pham", products: ["joints-ultra"], ttft: 1000, cost: 0.01 }, 1);
user("S1", "2026-11-10T09:01:00", "Có giao hàng không?", 1);
bot("S1a2", "S1", "2026-11-10T09:01:05", { cat: "mua_hang", ttft: 3000, cost: 0.02 }, 1);
event("S1", "S1a1", "feedback_up", "2026-11-10T09:00:10", 1);
event("S1", "S1a1", "feedback_down", "2026-11-10T09:00:20", 1);
event("S1", "S1a2", "feedback_up", "2026-11-10T09:01:10", 1);
// S2: 16:59 thứ Ba (vẫn trong giờ), chuyển người, tiêu cực, bot chưa trả lời được.
session("S2", "2026-11-10T16:59:00", { sim: 1, handed: 1, reason: "khong_co_thong_tin", neg: 1 });
user("S2", "2026-11-10T16:59:00", "Phí ship về Đà Nẵng bao nhiêu?", 1);
bot("S2a1", "S2", "2026-11-10T16:59:05", { cat: "mua_hang", ttft: 2000, cost: 0.01, answered: 0 }, 1);
// S3: 17:00 thứ Tư (ngoài giờ), khách tự bấm gặp nhân viên; cùng câu chưa trả lời được, khác chữ hoa và dấu câu.
session("S3", "2026-11-11T17:00:00", { sim: 1, handed: 1, reason: "khach_yeu_cau" });
user("S3", "2026-11-11T17:00:00", "phí ship về đà nẵng bao nhiêu", 1);
bot("S3a1", "S3", "2026-11-11T17:00:05", { cat: "mua_hang", ttft: 4000, cost: 0.03, answered: 0 }, 1);
user("S3", "2026-11-11T17:01:00", "Collagen Max thì sao?", 1);
bot("S3a2", "S3", "2026-11-11T17:01:05", { cat: "san_pham", products: ["collagen-max-30-ong", "joints-ultra"], ttft: 5000, cost: 0 }, 1);
// S4: thứ Bảy (ngoài giờ), chỉ chào hỏi, không đo được thời gian phản hồi.
session("S4", "2026-11-14T10:00:00", { sim: 1 });
user("S4", "2026-11-14T10:00:00", "Chào em", 1);
bot("S4a1", "S4", "2026-11-14T10:00:05", { cat: "chao_hoi", ttft: null, cost: 0 }, 1);
// Không được tính: không có tin của khách; bắt đầu trước 0h ngày đầu; bắt đầu đúng 0h ngày sau ngày cuối.
session("S5", "2026-11-12T10:00:00", { sim: 1 });
session("S6", "2026-11-09T23:59:00", { sim: 1, intent: 1 });
user("S6", "2026-11-09T23:59:00", "ngoài khoảng", 1);
session("S7", "2026-11-15T00:00:00", { sim: 1, intent: 1 });
user("S7", "2026-11-15T00:00:00", "ngoài khoảng", 1);

// --- Dữ liệu thật trong cùng khoảng: không được lẫn vào số mô phỏng ---
session("R1", "2026-11-10T10:00:00", { sim: 0, handed: 1, reason: "khan_cap", neg: 1 });
user("R1", "2026-11-10T10:00:00", "Câu hỏi thật?", 0);
bot("R1a1", "R1", "2026-11-10T10:00:05", { cat: "khan_cap", products: ["liver-complex"], ttft: 99999, cost: 1, answered: 0 }, 0);
event("R1", "R1a1", "feedback_up", "2026-11-10T10:00:10", 0);

const range = parseRange("2026-11-10", "2026-11-14");
assert.ok(!("error" in range));
const base = { range, usdVnd: 26000, businessHours: "08:00-17:00, T2-T6, Asia/Ho_Chi_Minh", productNames: { "joints-ultra": "Joints ULTRA" } };

test("mô phỏng: các thẻ phần A", async () => {
  const m = await computeMetrics(sql, { ...base, mode: "sim" });
  assert.equal(m.cards.served, 4);
  assert.deepEqual(m.cards.self_resolved, { count: 2, pct: 50 });
  assert.deepEqual(m.cards.out_of_hours, { count: 2, pct: 50 });
  assert.deepEqual(m.cards.purchase_intent, { count: 1, pct: 25 });
  assert.deepEqual(m.cards.satisfaction, { count: 3, pct: 75, thumbs_up: 1, thumbs_down: 1, ratings: 2, thumbs_up_pct: 50 });
  assert.equal(m.cards.response_time_p50_ms, 3000);
});

test("mô phỏng: biểu đồ", async () => {
  const m = await computeMetrics(sql, { ...base, mode: "sim" });
  assert.deepEqual(m.charts.daily, [
    { date: "2026-11-10", self_resolved: 1, handed_off: 1 },
    { date: "2026-11-11", self_resolved: 0, handed_off: 1 },
    { date: "2026-11-12", self_resolved: 0, handed_off: 0 },
    { date: "2026-11-13", self_resolved: 0, handed_off: 0 },
    { date: "2026-11-14", self_resolved: 1, handed_off: 0 },
  ]);
  // Đếm theo cuộc trò chuyện: S3 có hai câu mua_hang/san_pham nhưng mỗi loại chỉ tính một lần.
  assert.deepEqual(m.charts.categories, [
    { category: "mua_hang", sessions: 3 },
    { category: "san_pham", sessions: 2 },
    { category: "chao_hoi", sessions: 1 },
  ]);
  assert.deepEqual(m.charts.top_products, [
    { id: "joints-ultra", name: "Joints ULTRA", sessions: 2 },
    { id: "collagen-max-30-ong", name: "collagen-max-30-ong", sessions: 1 },
  ]);
});

test("mô phỏng: phần B vận hành", async () => {
  const m = await computeMetrics(sql, { ...base, mode: "sim" });
  assert.deepEqual(m.operations.handoff_reasons, [
    { reason: "khach_yeu_cau", sessions: 1 },
    { reason: "khong_co_thong_tin", sessions: 1 },
  ]);
  assert.deepEqual(m.operations.unanswered, [
    { question: "phí ship về đà nẵng bao nhiêu", count: 2, last_at: vn("2026-11-11T17:00:05") },
  ]);
  assert.equal(m.operations.cost_vnd_per_customer, 455); // 0,07 USD × 26.000 / 4 khách
  assert.equal(m.operations.response_time_p95_ms, 5000);
  assert.equal(m.operations.total_user_messages, 6);
});

test("dữ liệu thật tính riêng, không lẫn mô phỏng", async () => {
  const m = await computeMetrics(sql, { ...base, mode: "real" });
  assert.equal(m.cards.served, 1);
  assert.deepEqual(m.cards.self_resolved, { count: 0, pct: 0 });
  assert.equal(m.cards.response_time_p50_ms, 99999);
  assert.equal(m.cards.satisfaction.thumbs_up, 1);
  assert.deepEqual(m.charts.top_products, [{ id: "liver-complex", name: "liver-complex", sessions: 1 }]);
  assert.deepEqual(m.operations.unanswered.map((u) => u.question), ["Câu hỏi thật?"]);
  assert.equal(m.operations.cost_vnd_per_customer, 26000);
});

test("khoảng không có dữ liệu: tỷ lệ là null, không chia cho 0", async () => {
  const empty = parseRange("2026-10-01", "2026-10-02");
  assert.ok(!("error" in empty));
  const m = await computeMetrics(sql, { ...base, range: empty, mode: "sim" });
  assert.equal(m.cards.served, 0);
  assert.equal(m.cards.self_resolved.pct, null);
  assert.equal(m.cards.response_time_p50_ms, null);
  assert.equal(m.operations.cost_vnd_per_customer, null);
});

// Lưu tạm số liệu. Nếu đỏ: dashboard dữ liệu thật hiện số cũ, số liệu sai không tự mất sau
// khi sửa cách tính hay sinh lại dữ liệu mô phỏng, hoặc mỗi lần mở dashboard lại đọc hàng trăm nghìn dòng.
test("khóa lưu tạm: dữ liệu thật không bao giờ lưu; đổi bản deploy, dữ liệu mô phỏng hay khoảng ngày là đổi khóa", () => {
  const base = {
    origin: "https://x.test",
    mode: "sim" as const,
    range: { from: "2026-09-13", to: "2026-12-11" },
    version: "v1",
    simulatedUntil: "2026-12-11T07:00:00.000Z",
  };
  const k = metricsCacheKey(base);
  assert.ok(k);
  assert.equal(metricsCacheKey({ ...base, mode: "real" }), null);
  assert.equal(metricsCacheKey({ ...base, simulatedUntil: null }), null);
  const others = [
    metricsCacheKey({ ...base, version: "v2" }),
    metricsCacheKey({ ...base, simulatedUntil: "2026-12-12T07:00:00.000Z" }),
    metricsCacheKey({ ...base, range: { from: "2026-12-05", to: "2026-12-11" } }),
  ];
  for (const o of others) assert.notEqual(o, k);
});

test("lưu tạm: lần đầu tính và lưu, lần sau không đọc database; không có khóa thì luôn tính", async () => {
  const store = new Map<string, string>();
  const cache: JsonCache = {
    match: async (key) => (store.has(key) ? new Response(store.get(key)) : undefined),
    put: async (key, res) => void store.set(key, await res.text()),
  };
  let computed = 0;
  const compute = async () => ({ served: ++computed });
  assert.deepEqual(await cachedJson(cache, "k", compute), { value: { served: 1 }, hit: false });
  assert.deepEqual(await cachedJson(cache, "k", compute), { value: { served: 1 }, hit: true });
  assert.equal(computed, 1);
  // Dữ liệu thật (khóa null): luôn tính lại, không ghi vào bộ nhớ đệm.
  assert.deepEqual(await cachedJson(cache, null, compute), { value: { served: 2 }, hit: false });
  assert.equal(store.size, 1);
});
