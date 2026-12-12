// "Phiếu ghi chú" đi kèm mỗi câu trả lời.
// Claude viết câu trả lời cho khách xem, rồi điền phiếu qua công cụ ghi_phieu. Công cụ này
// chỉ để điền thông tin, không làm được việc gì khác. Code kiểm tra phiếu: thiếu hoặc sai
// thì dùng giá trị mặc định an toàn và đánh dấu note_missing.
import type Anthropic from "@anthropic-ai/sdk";
import { maskPII } from "./pii";

export const CATEGORIES = [
  "san_pham",
  "mua_hang",
  "chinh_sach",
  "suc_khoe_nhay_cam",
  "khan_cap",
  "ngoai_pham_vi",
  "chao_hoi",
  "khac",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Toàn bộ lý do chuyển người (mục 3.2 kế hoạch). */
export type HandoffReason =
  | "khach_yeu_cau"
  | "khong_co_thong_tin"
  | "can_he_thong_noi_bo"
  | "suc_khoe_nhay_cam"
  | "khan_cap"
  | "vuot_gioi_han"
  | "bot_tat"
  | "loi_he_thong";

/** Các lý do AI được ghi; ba lý do còn lại (vượt giới hạn, bot tắt, lỗi hệ thống) do hệ thống tự đặt. */
export const AI_HANDOFF_REASONS = [
  "khach_yeu_cau",
  "khong_co_thong_tin",
  "can_he_thong_noi_bo",
  "suc_khoe_nhay_cam",
  "khan_cap",
] as const satisfies readonly HandoffReason[];

export const SENTIMENTS = ["tich_cuc", "trung_tinh", "tieu_cuc"] as const;
export type Sentiment = (typeof SENTIMENTS)[number];

export const NOTE_TOOL_NAME = "ghi_phieu";

/** Định nghĩa công cụ gửi cho Claude. strict: true để Claude điền đúng kiểu, đúng danh mục mã. */
export const NOTE_TOOL: Anthropic.Tool = {
  name: NOTE_TOOL_NAME,
  description:
    "Ghi phiếu ghi chú nội bộ cho lượt trả lời này. Khách không nhìn thấy phiếu. " +
    "Gọi đúng một lần, SAU KHI đã viết xong toàn bộ câu trả lời cho khách.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      category: { type: "string", enum: [...CATEGORIES], description: "Loại câu hỏi của khách trong lượt này." },
      product_ids: {
        type: "array",
        items: { type: "string" },
        description: "Mã (id) các sản phẩm được nhắc đến trong câu trả lời, đúng như trong kho. Không có thì để rỗng.",
      },
      source_ids: {
        type: "array",
        items: { type: "string" },
        description: "Mã (id) các khối <san_pham> hoặc <chinh_sach> đã dùng để trả lời. Không dùng thì để rỗng.",
      },
      purchase_intent: {
        type: "boolean",
        description: "true nếu khách hỏi giá, cách mua, đặt hàng, giao hàng, thanh toán hoặc nơi mua.",
      },
      needs_handoff: { type: "boolean", description: "true nếu câu trả lời đề nghị khách gặp nhân viên tư vấn." },
      handoff_reason: {
        type: "string",
        enum: [...AI_HANDOFF_REASONS, ""],
        description: "Lý do chuyển nhân viên; chuỗi rỗng nếu needs_handoff là false.",
      },
      handoff_summary: {
        type: "string",
        description:
          "Khi needs_handoff là true: 1–2 câu tóm tắt nhu cầu của khách cho nhân viên, ngôi thứ ba, " +
          "không chứa tên, số điện thoại, địa chỉ. Ngược lại để chuỗi rỗng.",
      },
      answered: {
        type: "boolean",
        description: "false nếu khách hỏi điều trong phạm vi nhưng kho không có thông tin hoặc cần hệ thống nội bộ.",
      },
      sentiment: { type: "string", enum: [...SENTIMENTS], description: "Cảm xúc của khách trong tin nhắn mới nhất." },
      disclaimer: {
        type: "boolean",
        description:
          "true khi câu trả lời gợi ý sản phẩm theo nhu cầu hoặc nêu công dụng của sản phẩm cụ thể; hệ thống sẽ hiện " +
          "ghi chú \"không phải là thuốc\" dưới câu trả lời. false với câu hỏi giá, cách dùng, mua hàng, chính sách, " +
          "chào hỏi, ngoài phạm vi, khẩn cấp.",
      },
      masked_user_message: {
        type: "string",
        description:
          "Chép lại nguyên văn tin nhắn MỚI NHẤT của khách, chỉ thay tên người bằng [TÊN] và địa chỉ cụ thể bằng [ĐỊA CHỈ].",
      },
    },
    required: [
      "category",
      "product_ids",
      "source_ids",
      "purchase_intent",
      "needs_handoff",
      "handoff_reason",
      "handoff_summary",
      "answered",
      "sentiment",
      "disclaimer",
      "masked_user_message",
    ],
    additionalProperties: false,
  },
};

/** Phiếu sau khi kiểm tra. */
export interface Note {
  category: Category;
  product_ids: string[];
  source_ids: string[];
  purchase_intent: boolean;
  needs_handoff: boolean;
  handoff_reason: HandoffReason | null;
  handoff_summary: string | null;
  answered: boolean;
  sentiment: Sentiment;
  /** Hiện ghi chú "không phải là thuốc" dưới câu trả lời. */
  disclaimer: boolean;
  /** Tin của khách đã qua lớp che 1 và 2; bản này mới được lưu. */
  masked_user_message: string;
}

export interface NoteCheck {
  note: Note;
  /** true = phiếu thiếu hoặc có ô sai, đã dùng giá trị mặc định (cột note_missing). */
  missing: boolean;
}

export interface NoteContext {
  productIds: Set<string>;
  sourceIds: Set<string>;
  /** Tin của khách đã qua lớp che 1: dùng khi bản che lớp 2 thiếu hoặc sai. */
  layer1Message: string;
}

/** Giá trị mặc định an toàn khi phiếu thiếu (mục 3.3 kế hoạch). */
export function defaultNote(layer1Message: string): Note {
  return {
    category: "khac",
    product_ids: [],
    source_ids: [],
    purchase_intent: false,
    needs_handoff: false,
    handoff_reason: null,
    handoff_summary: null,
    answered: true,
    sentiment: "trung_tinh",
    disclaimer: false,
    masked_user_message: layer1Message,
  };
}

function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

// Mã sản phẩm trong kho không theo một kiểu (có mã đầu "tpbvsk-", có mã đầu "thuc-pham-bao-ve-suc-khoe-",
// có mã không có đầu), nên model hay đoán sai phần đầu, ví dụ "tpbvsk-kinder-optima" thay cho
// "thuc-pham-bao-ve-suc-khoe-kinder-optima". Bỏ phần đầu rồi so: khớp đúng một mã thì dùng mã đó.
const ID_PREFIXES = ["thuc-pham-bao-ve-suc-khoe-", "tpbvsk-"];

function idCore(id: string): string {
  const p = ID_PREFIXES.find((x) => id.startsWith(x));
  return p ? id.slice(p.length) : id;
}

/** Mã đúng trong kho cho một mã model ghi; không khớp hoặc khớp nhiều mã thì null. */
export function resolveId(id: string, valid: Set<string>): string | null {
  if (valid.has(id)) return id;
  const core = idCore(id);
  const hits = [...valid].filter((v) => idCore(v) === core);
  return hits.length === 1 ? hits[0] : null;
}

/** Tên sản phẩm bỏ chữ "TPBVSK" ở đầu, viết thường: để so tên in đậm trong câu trả lời. */
function nameKey(name: string): string {
  return name.replace(/^\s*(TPBVSK|Thực phẩm bảo vệ sức khỏe)\s+/i, "").trim().toLowerCase();
}

/**
 * Phiếu không ghi sản phẩm nào mà câu trả lời có tên sản phẩm in đậm (model quên điền mã):
 * lấy mã theo tên in đậm khớp đúng tên sản phẩm trong kho. Chỉ so cả tên, không so một phần,
 * để "Kinder Optima" không nhận nhầm thành "Kinder Optima Mini-Tabs".
 */
export function productsFromText(text: string, list: { id: string; name: string }[]): string[] {
  const byName = new Map(list.map((p) => [nameKey(p.name), p.id]));
  const out: string[] = [];
  for (const m of text.matchAll(/\*\*([^*\n]{3,120})\*\*/g)) {
    const id = byName.get(nameKey(m[1]));
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function knownIds(v: unknown, valid: Set<string>): string[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return null;
  const out: string[] = [];
  for (const id of v) {
    const hit = resolveId(id, valid);
    if (hit) out.push(hit);
    else console.warn("Phiếu có mã không có trong kho, đã bỏ:", id);
  }
  return [...new Set(out)];
}

/** Kiểm tra phiếu Claude điền. Ô nào thiếu hoặc sai thì dùng mặc định của ô đó và đánh dấu missing. */
export function validateNote(input: unknown, ctx: NoteContext): NoteCheck {
  const note = defaultNote(ctx.layer1Message);
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { note, missing: true };
  const raw = input as Record<string, unknown>;
  let missing = false;

  if (isOneOf(CATEGORIES, raw.category)) note.category = raw.category;
  else missing = true;

  // Mã không có trong kho bị bỏ (không tính là phiếu sai).
  const productIds = knownIds(raw.product_ids, ctx.productIds);
  if (productIds) note.product_ids = productIds;
  else missing = true;
  const sourceIds = knownIds(raw.source_ids, ctx.sourceIds);
  if (sourceIds) note.source_ids = sourceIds;
  else missing = true;

  for (const key of ["purchase_intent", "needs_handoff", "answered", "disclaimer"] as const) {
    if (typeof raw[key] === "boolean") note[key] = raw[key];
    else missing = true;
  }

  if (isOneOf(SENTIMENTS, raw.sentiment)) note.sentiment = raw.sentiment;
  else missing = true;

  // Câu khẩn cấp không giới thiệu sản phẩm: không bao giờ hiện ghi chú cảnh báo.
  if (note.category === "khan_cap") note.disclaimer = false;

  if (note.needs_handoff) {
    if (isOneOf(AI_HANDOFF_REASONS, raw.handoff_reason)) note.handoff_reason = raw.handoff_reason;
    else if (raw.handoff_reason !== "") missing = true;
    if (typeof raw.handoff_summary === "string") note.handoff_summary = maskPII(raw.handoff_summary.trim()) || null;
    else missing = true;
  }

  // Lớp che 2: chỉ nhận bản che có nội dung và không dài bất thường so với tin gốc
  // (thay tên bằng [TÊN] làm dài thêm chút ít; dài gấp đôi là AI đã viết lại tin).
  const masked = typeof raw.masked_user_message === "string" ? raw.masked_user_message.trim() : "";
  if (masked && masked.length <= ctx.layer1Message.length * 2 + 50) {
    // Đi lại lớp 1 cho chắc: không lớp nào che được 100%.
    note.masked_user_message = maskPII(masked);
  } else {
    missing = true;
  }

  return { note, missing };
}
