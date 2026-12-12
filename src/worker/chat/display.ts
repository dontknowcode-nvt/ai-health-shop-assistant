// Phần hiện dưới câu trả lời: ghi chú "không phải là thuốc", link sản phẩm, link trang chính sách,
// bài "Đọc thêm". Code quyết theo lịch sử cuộc trò chuyện, không để model quyết, để không lặp:
// - Ghi chú: hiện khi phiếu bật VÀ lượt này có sản phẩm chưa từng kèm ghi chú trong cuộc trò chuyện
//   (lượt không gắn sản phẩm nào: chỉ hiện nếu cuộc chưa từng hiện ghi chú).
// - Link sản phẩm: sản phẩm nhắc lần đầu; hoặc lượt khách hỏi giá, cách mua (lúc khách cần bấm nhất);
//   hoặc lượt khách xin link.
//   Link sản phẩm cũng là nguồn của thông tin sản phẩm, nên không còn hàng "Nguồn" riêng cho khách.
// - Link trang chính sách ("Xem chi tiết") và bài "Đọc thêm": chỉ những link chưa đưa trong cuộc.
// Phiếu lưu trong database giữ nguyên giá trị model ghi để gửi lại cho Claude; trang admin dùng
// lại hàm này để hiện đúng cái khách đã thấy.
import { links } from "../knowledge/links";
import { pickReadMore, type ReadMoreLink } from "../knowledge/read-more";

/** Phiếu của một câu trả lời (lượt cũ đọc từ database, lượt mới từ validateNote). */
export interface NoteForDisplay {
  category: string | null;
  product_ids: string[];
  source_ids: string[];
  purchase_intent: boolean;
  disclaimer: boolean;
}

export interface Display {
  disclaimer: boolean;
  productIds: string[];
  /** Mã trang chính sách (không phải sản phẩm) cần hiện. */
  detailIds: string[];
  readMore: ReadMoreLink[];
}

/** Sản phẩm của một lượt: mã sản phẩm trên phiếu, cộng trang sản phẩm được trích làm nguồn. */
function productsOf(n: NoteForDisplay): string[] {
  return [...new Set([...n.product_ids, ...n.source_ids.filter((id) => links.productIds.has(id))])];
}

function readMoreOf(n: NoteForDisplay): ReadMoreLink[] {
  return pickReadMore(n.category ?? "", productsOf(n));
}

// Khách xin link ("link sản phẩm", "cho xin đường dẫn"…): hiện lại link dù đã hiện ở lượt trước.
const ASK_LINK = /\b(link|url)\b|liên kết|lien ket|đường dẫn|duong dan|trang sản phẩm|trang san pham/i;

export function asksForLink(message: string): boolean {
  return ASK_LINK.test(message);
}

/** past: phiếu các câu trả lời trước trong cùng cuộc trò chuyện, cũ → mới.
 *  askedLink: tin của khách ở lượt này xin link sản phẩm. */
export function planDisplay(past: NoteForDisplay[], note: NoteForDisplay, askedLink = false): Display {
  const mentioned = new Set<string>();
  const disclaimed = new Set<string>();
  const details = new Set<string>();
  const articles = new Set<string>();
  let anyDisclaimer = false;
  // Đi lần lượt để biết lượt cũ nào đã thật sự hiện ghi chú (lượt cũ cũng có thể bị bỏ vì lặp).
  for (const p of past) {
    if (planOne(p, mentioned, disclaimed, details, articles, anyDisclaimer).disclaimer) anyDisclaimer = true;
  }
  const shown = planOne(note, mentioned, disclaimed, details, articles, anyDisclaimer);
  if (askedLink) {
    // Phiếu lượt này không ghi sản phẩm nào: lấy sản phẩm của câu trả lời gần nhất có sản phẩm.
    let prods = productsOf(note);
    for (let i = past.length - 1; !prods.length && i >= 0; i--) prods = productsOf(past[i]);
    shown.productIds = prods;
  }
  return shown;
}

function planOne(
  n: NoteForDisplay,
  mentioned: Set<string>,
  disclaimed: Set<string>,
  details: Set<string>,
  articles: Set<string>,
  anyDisclaimer: boolean,
): Display {
  const prods = productsOf(n);
  const disclaimer = n.disclaimer && (prods.length ? prods.some((id) => !disclaimed.has(id)) : !anyDisclaimer);
  const productIds = n.purchase_intent ? prods : prods.filter((id) => !mentioned.has(id));
  const detailIds = n.source_ids.filter((id) => !links.productIds.has(id) && !details.has(id));
  const readMore = readMoreOf(n).filter((a) => !articles.has(a.url));

  for (const id of prods) mentioned.add(id);
  if (disclaimer) for (const id of prods) disclaimed.add(id);
  for (const id of detailIds) details.add(id);
  for (const a of readMore) articles.add(a.url);
  return { disclaimer, productIds, detailIds, readMore };
}

/** Đọc mảng mã JSON trong database; hỏng thì coi như rỗng. */
export function parseIds(json: string | null): string[] {
  try {
    const v = JSON.parse(json ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Một dòng câu trả lời trong database → phiếu dùng để tính phần hiện. */
export function noteFromRow(r: {
  category: string | null;
  products: string | null;
  sources: string | null;
  purchase_intent: number | null;
  disclaimer: number | null;
}): NoteForDisplay {
  return {
    category: r.category,
    product_ids: parseIds(r.products),
    source_ids: parseIds(r.sources),
    purchase_intent: r.purchase_intent === 1,
    disclaimer: r.disclaimer === 1,
  };
}
