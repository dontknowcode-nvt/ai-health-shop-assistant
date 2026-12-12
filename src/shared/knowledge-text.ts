// Kho kiến thức → văn bản đưa vào system prompt.
//
// Dùng chung cho Worker và script trên máy (đếm token). Không phụ thuộc thư viện ngoài.
// Văn bản KHÔNG chứa đường dẫn URL: link do code dựng từ mã sản phẩm/chính sách.

export type SectionKey =
  | "thanh_phan"
  | "cong_dung"
  | "doi_tuong"
  | "cach_dung"
  | "luu_y"
  | "quy_cach"
  | "han_dung"
  | "bao_quan";

export interface Product {
  /** Mã sản phẩm = slug trên website, ví dụ "joints-ultra". */
  id: string;
  name: string;
  url: string;
  categories: { slug: string; name: string }[];
  /** Giá trên website (VNĐ); null khi website ghi "Liên hệ". */
  price_vnd: number | null;
  /** Giá như hiển thị, ví dụ "540.000 đ" hoặc "Liên hệ". */
  price_text: string;
  in_stock: boolean;
  xnqc: string;
  xncb: string;
  /** Tiêu đề cột hàm lượng của bảng thành phần, ví dụ "Hàm lượng 1 viên". */
  ingredients_basis: string | null;
  /** Mỗi mục là các dòng giữ nguyên câu chữ trên website. */
  sections: Record<SectionKey, string[]>;
  /** Trang có câu "Thực phẩm này không phải là thuốc…". */
  has_disclaimer: boolean;
  /** Ngày thu thập, dạng YYYY-MM-DD (giờ Việt Nam). */
  collected_at: string;
  reviewed: boolean;
  /** Bất thường phát hiện khi làm sạch (đưa vào knowledge/REVIEW.md). */
  review_notes: string[];
  /** Ghi chú sau khi rà soát (nếu có). */
  review_decision?: string;
}

export interface Policy {
  id: string;
  title: string;
  url: string;
  content: string;
  collected_at: string;
  /** Điểm cần lưu ý khi rà soát (nếu có). */
  review_notes?: string[];
}

export interface Article {
  title: string;
  url: string;
  /** Chuyên mục bài viết (slug), nối với chuyên mục sản phẩm qua category-map.json. */
  category: string;
  /** Ngày đăng, YYYY-MM-DD. */
  published: string;
  approved: boolean;
}

export interface Contacts {
  brand_name: string;
  website: string;
  hotline: string;
  hotline_tel: string;
  zalo: string;
  messenger: string;
  source: string;
  collected_at: string;
}

const SECTION_LABELS: [SectionKey, string][] = [
  ["cong_dung", "Công dụng"],
  ["doi_tuong", "Đối tượng sử dụng"],
  ["cach_dung", "Cách dùng"],
  ["luu_y", "Lưu ý"],
  ["quy_cach", "Quy cách"],
  ["han_dung", "Hạn dùng"],
  ["bao_quan", "Bảo quản"],
];

/** "2026-11-17" → "17/11/2026". */
export function formatDateVN(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

/** Một dòng thì viết liền sau nhãn; nhiều dòng thì gạch đầu dòng. */
function field(label: string, lines: string[] | undefined): string | null {
  const ls = (lines ?? []).map((l) => l.trim()).filter(Boolean);
  if (ls.length === 0) return null;
  if (ls.length === 1) return `${label}: ${ls[0]}`;
  return `${label}:\n${ls.map((l) => `- ${l}`).join("\n")}`;
}

export function productText(p: Product): string {
  const out: string[] = [`<san_pham id="${p.id}">`, `Tên: ${p.name}`];
  if (p.categories.length) out.push(`Chuyên mục: ${p.categories.map((c) => c.name).join(", ")}`);
  out.push(
    `Giá tham khảo: ${p.price_text} (trên website ngày ${formatDateVN(p.collected_at)}) · Tình trạng: ${
      p.in_stock ? "còn hàng" : "tạm hết hàng"
    }`,
  );
  const reg = [p.xnqc && `Số XNQC: ${p.xnqc}`, p.xncb && `Số XNCB: ${p.xncb}`].filter(Boolean);
  if (reg.length) out.push(reg.join(" · "));
  const tp = field(p.ingredients_basis ? `Thành phần (${p.ingredients_basis})` : "Thành phần", p.sections.thanh_phan);
  if (tp) out.push(tp);
  for (const [key, label] of SECTION_LABELS) {
    const f = field(label, p.sections[key]);
    if (f) out.push(f);
  }
  out.push("</san_pham>");
  return out.join("\n");
}

export function policyText(p: Policy): string {
  return [`<chinh_sach id="${p.id}">`, `Tiêu đề: ${p.title}`, `Nội dung:\n${p.content}`, "</chinh_sach>"].join("\n");
}

/** Toàn bộ kho kiến thức thành một khối văn bản cho prompt. */
export function buildKnowledgeText(products: Product[], policies: Policy[]): string {
  return [...products.map(productText), ...policies.map(policyText)].join("\n\n");
}
