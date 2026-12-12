// Dựng link từ mã trong kho: AI chỉ ghi mã lên phiếu, đường dẫn luôn lấy từ kho,
// nên không bao giờ có link bịa. Mã không có trong kho bị bỏ.
import type { Policy, Product } from "../../shared/knowledge-text";
import { contacts, policies, products } from "./index";

export interface SourceLink {
  id: string;
  title: string;
  url: string;
}

export interface ProductLink {
  id: string;
  name: string;
  url: string;
}

export interface Links {
  /** Mã sản phẩm hợp lệ. */
  productIds: Set<string>;
  /** Mã nguồn hợp lệ: mã sản phẩm và mã trang chính sách. */
  sourceIds: Set<string>;
  /** Danh sách mã → link sản phẩm; bỏ mã lạ, bỏ trùng, giữ thứ tự. */
  productLinks(ids: string[]): ProductLink[];
  /** Danh sách mã → link nguồn (trang sản phẩm hoặc chính sách); bỏ mã lạ, bỏ trùng. */
  sourceLinks(ids: string[]): SourceLink[];
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}

export function createLinks(productList: Product[], policyList: Policy[]): Links {
  const productById = new Map(productList.map((p) => [p.id, p]));
  const sourceById = new Map<string, SourceLink>([
    ...productList.map((p): [string, SourceLink] => [
      p.id,
      { id: p.id, title: p.name, url: new URL(p.url, contacts.website).toString() },
    ]),
    ...policyList.map((p): [string, SourceLink] => [
      p.id,
      { id: p.id, title: p.title, url: new URL(p.url, contacts.website).toString() },
    ]),
  ]);
  return {
    productIds: new Set(productById.keys()),
    sourceIds: new Set(sourceById.keys()),
    productLinks: (ids) =>
      unique(ids).flatMap((id) => {
        const p = productById.get(id);
        return p ? [{ id: p.id, name: p.name, url: new URL(p.url, contacts.website).toString() }] : [];
      }),
    sourceLinks: (ids) =>
      unique(ids).flatMap((id) => {
        const s = sourceById.get(id);
        return s ? [s] : [];
      }),
  };
}

/** Bộ dựng link theo kho đang đóng gói. */
export const links = createLinks(products, policies);
