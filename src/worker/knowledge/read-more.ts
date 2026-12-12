// Mục "Đọc thêm": code chọn theo quy tắc, không để AI chọn.
// Chỉ khi câu hỏi loại "sản phẩm" và có mã sản phẩm; tối đa 2 bài đã duyệt, mới nhất,
// cùng chuyên mục với sản phẩm (qua category-map.json, đã loại chuyên mục về bệnh).
import { articles, categoryMap, contacts, products } from "./index";

export interface ReadMoreLink {
  title: string;
  url: string;
}

const MAX_READ_MORE = 2;

export function pickReadMore(category: string, productIds: string[]): ReadMoreLink[] {
  if (category !== "san_pham" || productIds.length === 0) return [];

  const articleCategories = new Set<string>();
  for (const id of productIds) {
    const product = products.find((p) => p.id === id);
    for (const c of product?.categories ?? []) {
      for (const ac of categoryMap[c.slug] ?? []) articleCategories.add(ac);
    }
  }
  if (articleCategories.size === 0) return [];

  const seen = new Set<string>();
  return articles
    .filter((a) => a.approved && articleCategories.has(a.category))
    .sort((a, b) => b.published.localeCompare(a.published))
    .filter((a) => (seen.has(a.url) ? false : (seen.add(a.url), true)))
    .slice(0, MAX_READ_MORE)
    .map((a) => ({ title: a.title, url: new URL(a.url, contacts.website).toString() }));
}
