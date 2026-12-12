// Kho kiến thức cho trang admin (chỉ xem, docs/04-basic-design.md mục 3.3)
// và bảng tra mã → tên, link để hiển thị phiếu ghi chú trong trang Hội thoại.
import type { Context } from "hono";
import type { Env } from "../index";
import contacts from "../../../knowledge/contacts.json";
import products from "../../../knowledge/products.json";
import policies from "../../../knowledge/policies.json";

type Ref = { id: string; title: string; url: string };

const productRefs = new Map<string, Ref>(
  products.map((p) => [p.id, { id: p.id, title: p.name, url: new URL(p.url, contacts.website).toString() }])
);
const policyRefs = new Map<string, Ref>(
  policies.map((p) => [p.id, { id: p.id, title: p.title, url: new URL(p.url, contacts.website).toString() }])
);

export const productNames: Record<string, string> = Object.fromEntries(
  products.map((p) => [p.id, p.name])
);

/** Tra mã sản phẩm hoặc chính sách. Mã không có trong kho trả null (không dựng link). */
export function lookupRef(id: string): Ref | null {
  return productRefs.get(id) ?? policyRefs.get(id) ?? null;
}

export function lookupProduct(id: string): Ref | null {
  return productRefs.get(id) ?? null;
}

// GET /api/admin/knowledge
export function getKnowledge(c: Context<{ Bindings: Env }>) {
  return c.json({
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      categories: p.categories.map((x) => x.name),
      url: new URL(p.url, contacts.website).toString(),
      price_text: p.price_text,
      in_stock: p.in_stock,
      collected_at: p.collected_at,
      reviewed: p.reviewed,
    })),
    policies: policies.map((p) => ({
      id: p.id,
      title: p.title,
      url: new URL(p.url, contacts.website).toString(),
      collected_at: p.collected_at,
    })),
  });
}
