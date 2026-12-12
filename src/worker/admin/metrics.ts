// Số liệu dashboard (docs/04-basic-design.md mục 3.2).
//
// Quy ước chung cho mọi chỉ số:
// - Ngày tính theo giờ Việt Nam (UTC+7, không có giờ mùa hè). `from`, `to` là ngày, tính cả hai đầu.
// - Phạm vi = các cuộc trò chuyện BẮT ĐẦU trong khoảng ngày, có ít nhất một tin của khách,
//   và cùng loại dữ liệu (`mode`: sim = mô phỏng, real = thật). Không bao giờ trộn hai loại.
//   Tin nhắn, sự kiện, chi phí đều tính theo cuộc trò chuyện thuộc phạm vi này.
// - Tỷ lệ % làm tròn 1 chữ số thập phân; không có cuộc trò chuyện nào thì trả null.
//
// Quy tắc tính chỉ số:
// - Khách tự bấm "Gặp nhân viên" cũng tính là đã chuyển nhân viên (ghi ở /api/events).
// - "Khách hỏi về gì" đếm theo cuộc trò chuyện: mỗi cuộc tính mỗi loại câu hỏi một lần.
// - "Tổng số tin" chỉ đếm tin của khách.
//
// File này chỉ import kiểu (bị xóa khi chạy), không phụ thuộc thư viện hay file JSON, để kiểm thử chạy thẳng bằng Node
// trên SQLite (D1 cũng là SQLite).

import type { Context } from "hono";
import type { Env } from "../index";

export type Mode = "sim" | "real";

/** Lớp mỏng chạy câu SQL; D1 trên Worker, SQLite của Node khi kiểm thử. */
export interface SqlDb {
  all<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export function d1Db(db: D1Database): SqlDb {
  return {
    async all<T>(sql: string, params: unknown[]) {
      const res = await db.prepare(sql).bind(...params).all<T>();
      return res.results;
    },
  };
}

const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86400 * 1000;
const MAX_RANGE_DAYS = 366;

export type Range = {
  from: string; // YYYY-MM-DD, giờ Việt Nam
  to: string;
  startUtc: string; // ISO, tính từ (bao gồm)
  endUtc: string; // ISO, đến (không bao gồm)
  days: string[];
};

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export function todayVN(now = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Kiểm tra và đổi khoảng ngày (giờ Việt Nam) sang mốc giờ UTC. Thiếu thì mặc định 7 ngày gần nhất. */
export function parseRange(
  from: string | undefined,
  to: string | undefined,
  now = new Date()
): Range | { error: string } {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const toDay = to ?? todayVN(now);
  const toStart = Date.parse(`${toDay}T00:00:00+07:00`);
  const fromDay = from ?? new Date(toStart - 6 * DAY_MS + VN_OFFSET_MS).toISOString().slice(0, 10);
  const fromStart = Date.parse(`${fromDay}T00:00:00+07:00`);
  if (!re.test(fromDay) || !re.test(toDay) || Number.isNaN(fromStart) || Number.isNaN(toStart)) {
    return { error: "invalid_date" };
  }
  if (fromStart > toStart) return { error: "from_after_to" };
  const count = Math.round((toStart - fromStart) / DAY_MS) + 1;
  if (count > MAX_RANGE_DAYS) return { error: "range_too_long" };
  const days: string[] = [];
  for (let i = 0; i < count; i++) {
    days.push(new Date(fromStart + i * DAY_MS + VN_OFFSET_MS).toISOString().slice(0, 10));
  }
  return {
    from: fromDay,
    to: toDay,
    startUtc: new Date(fromStart).toISOString(),
    endUtc: new Date(toStart + DAY_MS).toISOString(),
    days,
  };
}

export function parseMode(mode: string | undefined): Mode | null {
  if (mode === undefined || mode === "sim") return "sim";
  if (mode === "real") return "real";
  return null;
}

/** Đọc giờ hành chính từ cấu hình "08:00-17:00, T2-T6, Asia/Ho_Chi_Minh" → phút trong ngày. Ngày làm việc cố định T2–T6. */
export function parseBusinessHours(s: string): { startMin: number; endMin: number } {
  const m = /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(s);
  if (!m) return { startMin: 8 * 60, endMin: 17 * 60 };
  return { startMin: +m[1] * 60 + +m[2], endMin: +m[3] * 60 + +m[4] };
}

/** Chuẩn hóa câu hỏi để gộp: chữ thường, bỏ dấu câu, gộp khoảng trắng. Giữ dấu tiếng Việt. */
export function normalizeQuestion(s: string): string {
  return s
    .toLowerCase()
    .replace(/\p{P}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

export type MetricsOptions = {
  mode: Mode;
  range: Range;
  usdVnd: number;
  businessHours: string;
  productNames: Record<string, string>;
};

// Cuộc trò chuyện thuộc phạm vi. Tham số: is_simulated, startUtc, endUtc.
const SCOPE = `WITH s AS (
  SELECT * FROM sessions
  WHERE is_simulated = ? AND started_at >= ? AND started_at < ?
    AND EXISTS (SELECT 1 FROM messages m WHERE m.session_id = sessions.id AND m.role = 'user')
)`;

export async function computeMetrics(db: SqlDb, o: MetricsOptions) {
  const scope = [o.mode === "sim" ? 1 : 0, o.range.startUtc, o.range.endUtc];
  const { startMin, endMin } = parseBusinessHours(o.businessHours);
  const vnMinutes = `(CAST(strftime('%H', started_at, '+7 hours') AS INTEGER) * 60 + CAST(strftime('%M', started_at, '+7 hours') AS INTEGER))`;
  const outside = `(strftime('%w', started_at, '+7 hours') IN ('0', '6') OR ${vnMinutes} < ? OR ${vnMinutes} >= ?)`;

  const [cardsRow] = await db.all<{
    served: number;
    self_resolved: number | null;
    intent: number | null;
    not_negative: number | null;
    out_of_hours: number | null;
  }>(
    `${SCOPE} SELECT COUNT(*) AS served,
       SUM(handed_off = 0) AS self_resolved,
       SUM(has_purchase_intent = 1) AS intent,
       SUM(has_negative = 0) AS not_negative,
       SUM(CASE WHEN ${outside} THEN 1 ELSE 0 END) AS out_of_hours
     FROM s`,
    [...scope, startMin, endMin]
  );
  const served = cardsRow?.served ?? 0;
  const selfResolved = cardsRow?.self_resolved ?? 0;
  const intent = cardsRow?.intent ?? 0;
  const notNegative = cardsRow?.not_negative ?? 0;
  const outOfHours = cardsRow?.out_of_hours ?? 0;

  const [daily, categories, products, reasons, totals, thumbs, unansweredRows, ttftCountRow] =
    await Promise.all([
      db.all<{ d: string; self: number; handed: number }>(
        `${SCOPE} SELECT date(started_at, '+7 hours') AS d,
           SUM(handed_off = 0) AS self, SUM(handed_off = 1) AS handed
         FROM s GROUP BY d`,
        scope
      ),
      db.all<{ category: string; sessions: number }>(
        `${SCOPE} SELECT m.category AS category, COUNT(DISTINCT m.session_id) AS sessions
         FROM messages m JOIN s ON s.id = m.session_id
         WHERE m.role = 'assistant' AND m.category IS NOT NULL
         GROUP BY m.category ORDER BY sessions DESC, category`,
        scope
      ),
      db.all<{ id: string; sessions: number }>(
        `${SCOPE} SELECT j.value AS id, COUNT(DISTINCT m.session_id) AS sessions
         FROM messages m JOIN s ON s.id = m.session_id,
           json_each(CASE WHEN json_valid(m.products) THEN m.products ELSE '[]' END) j
         WHERE m.role = 'assistant'
         GROUP BY j.value ORDER BY sessions DESC, id LIMIT 5`,
        scope
      ),
      db.all<{ reason: string | null; sessions: number }>(
        `${SCOPE} SELECT handoff_reason AS reason, COUNT(*) AS sessions
         FROM s WHERE handed_off = 1 GROUP BY handoff_reason ORDER BY sessions DESC, reason`,
        scope
      ),
      db.all<{ cost_usd: number | null; user_messages: number | null }>(
        `${SCOPE} SELECT SUM(CASE WHEN m.role = 'assistant' THEN m.cost_usd END) AS cost_usd,
           SUM(m.role = 'user') AS user_messages
         FROM messages m JOIN s ON s.id = m.session_id`,
        scope
      ),
      // 👍/👎: mỗi câu trả lời chỉ lấy lần bấm cuối cùng (khách đổi ý thì tính lựa chọn sau).
      db.all<{ type: string; n: number }>(
        `${SCOPE} SELECT type, COUNT(*) AS n FROM (
           SELECT e.type, ROW_NUMBER() OVER (
             PARTITION BY COALESCE(e.message_id, e.id) ORDER BY e.created_at DESC, e.id DESC
           ) AS rn
           FROM events e JOIN s ON s.id = e.session_id
           WHERE e.type IN ('feedback_up', 'feedback_down')
         ) WHERE rn = 1 GROUP BY type`,
        scope
      ),
      // Câu bot chưa trả lời được: câu của khách ngay trước câu trả lời có answered = 0.
      db.all<{ created_at: string; question: string | null }>(
        `${SCOPE} SELECT a.created_at AS created_at,
           (SELECT u.content FROM messages u
            WHERE u.session_id = a.session_id AND u.role = 'user' AND u.created_at <= a.created_at
            ORDER BY u.created_at DESC LIMIT 1) AS question
         FROM messages a JOIN s ON s.id = a.session_id
         WHERE a.role = 'assistant' AND a.answered = 0`,
        scope
      ),
      db.all<{ n: number }>(
        `${SCOPE} SELECT COUNT(*) AS n FROM messages m JOIN s ON s.id = m.session_id
         WHERE m.role = 'assistant' AND m.ttft_ms IS NOT NULL`,
        scope
      ),
    ]);

  // Thời gian phản hồi: tính trên từng câu trả lời của bot (ttft_ms).
  const nTtft = ttftCountRow[0]?.n ?? 0;
  const ttftAt = async (offset: number, limit: number) =>
    (
      await db.all<{ v: number }>(
        `${SCOPE} SELECT m.ttft_ms AS v FROM messages m JOIN s ON s.id = m.session_id
         WHERE m.role = 'assistant' AND m.ttft_ms IS NOT NULL
         ORDER BY m.ttft_ms LIMIT ? OFFSET ?`,
        [...scope, limit, offset]
      )
    ).map((r) => r.v);
  let p50: number | null = null;
  let p95: number | null = null;
  if (nTtft > 0) {
    // Trung vị: số đứng giữa; số lượng chẵn thì lấy trung bình hai số giữa.
    const mid = await ttftAt(Math.floor((nTtft - 1) / 2), nTtft % 2 === 1 ? 1 : 2);
    p50 = Math.round(mid.reduce((a, b) => a + b, 0) / mid.length);
    // p95: giá trị mà 95% số lượt bằng hoặc nhanh hơn (xếp hạng gần nhất).
    p95 = (await ttftAt(Math.ceil(0.95 * nTtft) - 1, 1))[0];
  }

  const byDay = new Map(daily.map((r) => [r.d, r]));
  const up = thumbs.find((t) => t.type === "feedback_up")?.n ?? 0;
  const down = thumbs.find((t) => t.type === "feedback_down")?.n ?? 0;
  const costUsd = totals[0]?.cost_usd ?? 0;

  // Gộp câu chưa trả lời được theo chữ thường, bỏ dấu câu; hiển thị câu gốc gần nhất.
  const groups = new Map<string, { question: string; count: number; last_at: string }>();
  for (const r of unansweredRows) {
    if (!r.question) continue;
    const key = normalizeQuestion(r.question);
    if (!key) continue;
    const g = groups.get(key);
    if (!g) groups.set(key, { question: r.question, count: 1, last_at: r.created_at });
    else {
      g.count++;
      if (r.created_at > g.last_at) {
        g.last_at = r.created_at;
        g.question = r.question;
      }
    }
  }
  const unanswered = [...groups.values()]
    .sort((a, b) => b.count - a.count || b.last_at.localeCompare(a.last_at))
    .slice(0, 20);

  return {
    mode: o.mode,
    from: o.range.from,
    to: o.range.to,
    usd_vnd: o.usdVnd,
    business_hours: o.businessHours,
    cards: {
      served,
      self_resolved: { count: selfResolved, pct: pct(selfResolved, served) },
      response_time_p50_ms: p50,
      out_of_hours: { count: outOfHours, pct: pct(outOfHours, served) },
      purchase_intent: { count: intent, pct: pct(intent, served) },
      satisfaction: {
        count: notNegative,
        pct: pct(notNegative, served),
        thumbs_up: up,
        thumbs_down: down,
        ratings: up + down,
        thumbs_up_pct: pct(up, up + down),
      },
    },
    charts: {
      daily: o.range.days.map((d) => ({
        date: d,
        self_resolved: byDay.get(d)?.self ?? 0,
        handed_off: byDay.get(d)?.handed ?? 0,
      })),
      categories: categories.map((r) => ({ category: r.category, sessions: r.sessions })),
      top_products: products.map((r) => ({
        id: r.id,
        name: o.productNames[r.id] ?? r.id,
        sessions: r.sessions,
      })),
    },
    operations: {
      handoff_reasons: reasons.map((r) => ({ reason: r.reason, sessions: r.sessions })),
      unanswered,
      cost_usd_total: costUsd,
      cost_vnd_per_customer: served > 0 ? Math.round((costUsd * o.usdVnd) / served) : null,
      response_time_p95_ms: p95,
      total_user_messages: totals[0]?.user_messages ?? 0,
    },
  };
}

// Lưu tạm số liệu dashboard. Dữ liệu mô phỏng không đổi sau khi sinh, nên số liệu của một
// khoảng ngày chỉ cần tính một lần: lần mở đầu đọc database (khung 90 ngày khoảng 421 nghìn dòng),
// các lần sau lấy từ bộ nhớ đệm của Cloudflare (Cache API), chỉ tốn một dòng đọc để lấy mốc dữ liệu.
// Dữ liệu thật KHÔNG lưu tạm: luôn tính lại để mới và đúng.
// Khóa gồm mã phiên bản Worker (đổi mỗi lần deploy, nên sửa cách tính là số liệu cũ tự bỏ) và mốc
// cuối của dữ liệu mô phỏng (sinh lại dữ liệu là đổi khóa).

/** Giữ trong bộ nhớ đệm tối đa 30 ngày; Cloudflare có thể bỏ sớm hơn, khi đó tính lại. */
export const METRICS_CACHE_SECONDS = 30 * 86400;

/** Khóa lưu tạm (dạng URL, theo yêu cầu của Cache API); null = không lưu tạm. */
export function metricsCacheKey(o: {
  origin: string;
  mode: Mode;
  range: Pick<Range, "from" | "to">;
  version: string;
  simulatedUntil: string | null;
}): string | null {
  if (o.mode !== "sim" || !o.simulatedUntil) return null;
  const parts = [o.version, o.simulatedUntil, o.range.from, o.range.to].map(encodeURIComponent);
  return `${o.origin}/__cache/metrics/${parts.join("/")}`;
}

/** Bộ nhớ đệm tối thiểu cần dùng (Cache API của Cloudflare có đủ). */
export interface JsonCache {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
}

/** Có trong bộ nhớ đệm thì trả luôn; không thì tính rồi lưu. key = null thì luôn tính. */
export async function cachedJson<T>(
  cache: JsonCache | undefined,
  key: string | null,
  compute: () => Promise<T>,
  onPutError: (err: unknown) => void = () => {}
): Promise<{ value: T; hit: boolean }> {
  if (cache && key) {
    const hit = await cache.match(key);
    if (hit) return { value: (await hit.json()) as T, hit: true };
  }
  const value = await compute();
  if (cache && key) {
    const res = new Response(JSON.stringify(value), {
      headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${METRICS_CACHE_SECONDS}` },
    });
    // Lưu không được thì vẫn trả số liệu vừa tính.
    await cache.put(key, res).catch(onPutError);
  }
  return { value, hit: false };
}

// GET /api/admin/metrics?from&to&mode. Tên sản phẩm truyền vào từ index.ts để file này
// không phải đọc kho kiến thức (giữ cho kiểm thử chạy thẳng bằng Node).
export async function getMetrics(c: Context<{ Bindings: Env }>, productNames: Record<string, string>) {
  const mode = parseMode(c.req.query("mode"));
  if (!mode) return c.json({ error: "invalid_mode" }, 400);
  const range = parseRange(c.req.query("from"), c.req.query("to"));
  if ("error" in range) return c.json(range, 400);
  let key: string | null = null;
  if (mode === "sim") {
    // Đọc qua chỉ mục (is_simulated, started_at): một dòng.
    const sim = await c.env.DB.prepare("SELECT MAX(started_at) AS t FROM sessions WHERE is_simulated = 1").first<{
      t: string | null;
    }>();
    key = metricsCacheKey({
      origin: new URL(c.req.url).origin,
      mode,
      range,
      version: c.env.CF_VERSION_METADATA?.id ?? "dev",
      simulatedUntil: sim?.t ?? null,
    });
  }
  const { value, hit } = await cachedJson(
    typeof caches === "undefined" ? undefined : (caches as unknown as { default: JsonCache }).default,
    key,
    () =>
      computeMetrics(d1Db(c.env.DB), {
        mode,
        range,
        usdVnd: Number(c.env.USD_VND),
        businessHours: c.env.BUSINESS_HOURS,
        productNames,
      }),
    (err) => console.error("Không lưu tạm được số liệu", err)
  );
  c.header("X-Metrics-Cache", hit ? "hit" : key ? "miss" : "off");
  return c.json(value);
}
