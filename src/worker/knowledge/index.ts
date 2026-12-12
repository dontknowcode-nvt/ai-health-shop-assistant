// Khối "Kho kiến thức". Kho nằm trong knowledge/ và được đóng gói cùng Worker khi deploy.
//
// Đây là ranh giới truy cập kho kiến thức: phần còn lại của hệ thống chỉ gọi getKnowledge(câu hỏi).
// Hiện tại trả về TOÀN BỘ kho (khoảng 45.000 token, nằm trong phần prompt được cache).
// Khi cần hai tầng hoặc RAG, chỉ đổi bên trong hàm này.
import { buildKnowledgeText, type Article, type Contacts, type Policy, type Product } from "../../shared/knowledge-text";
import productsJson from "../../../knowledge/products.json";
import policiesJson from "../../../knowledge/policies.json";
import articlesJson from "../../../knowledge/articles.json";
import contactsJson from "../../../knowledge/contacts.json";
import categoryMapJson from "../../../knowledge/category-map.json";

export const products = productsJson as Product[];
export const policies = policiesJson as Policy[];
export const articles = articlesJson as Article[];
export const contacts = contactsJson as Contacts;
/** Chuyên mục sản phẩm → chuyên mục bài viết (đã loại chuyên mục về bệnh). */
export const categoryMap = categoryMapJson as Record<string, string[]>;

let cachedText: string | null = null;

/**
 * Lấy kiến thức cho câu hỏi. Hiện bỏ qua câu hỏi và trả toàn bộ kho, dựng một lần rồi giữ lại
 * (văn bản phải giống hệt nhau giữa các lượt để prompt caching hoạt động).
 */
export function getKnowledge(_question?: string): string {
  cachedText ??= buildKnowledgeText(products, policies);
  return cachedText;
}
