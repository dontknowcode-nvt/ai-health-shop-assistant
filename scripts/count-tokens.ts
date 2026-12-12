// Đếm token văn bản kho kiến thức bằng API đếm token của Anthropic (model claude-haiku-5-5),
// rồi ghi kết quả vào mục "Số token" của knowledge/REVIEW.md.
//
// API key đọc từ .dev.vars ở thư mục gốc (không in ra). API đếm token không tính phí.
// Chạy: npm run count-tokens (trong scripts/), sau npm run check.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { buildKnowledgeText, productText, policyText, type Policy, type Product } from "../src/shared/knowledge-text.ts";
import { REVIEW_PATH, TOKENS_END, TOKENS_START } from "./check-knowledge.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const MODEL = "claude-haiku-5-5";
const LIMIT = 90_000; // Khi kho vượt ngưỡng, cân nhắc rút gọn hoặc truy xuất theo nhiều bước.

function apiKey(): string | null {
  const file = join(ROOT, ".dev.vars");
  if (!existsSync(file)) return null;
  const m = readFileSync(file, "utf8").match(/^\s*ANTHROPIC_API_KEY\s*=\s*"?([^"\r\n]*)"?\s*$/m);
  return m && m[1].trim() ? m[1].trim() : null;
}

async function main() {
  const key = apiKey();
  if (!key) {
    console.log("Chưa đếm token: chưa có ANTHROPIC_API_KEY trong .dev.vars.");
    return;
  }
  const products = JSON.parse(readFileSync(join(ROOT, "knowledge/products.json"), "utf8")) as Product[];
  const policies = JSON.parse(readFileSync(join(ROOT, "knowledge/policies.json"), "utf8")) as Policy[];
  const client = new Anthropic({ apiKey: key });
  const count = async (text: string) =>
    (await client.messages.countTokens({ model: MODEL, messages: [{ role: "user", content: text }] })).input_tokens;

  const full = buildKnowledgeText(products, policies);
  const total = await count(full);
  const productsOnly = await count(products.map(productText).join("\n\n"));
  const policiesOnly = await count(policies.map(policyText).join("\n\n"));
  const empty = await count(".");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const [y, m, d] = today.split("-");

  const block = [
    TOKENS_START,
    `Đếm ngày ${d}/${m}/${y} bằng API đếm token của Anthropic, model \`${MODEL}\`, văn bản dựng bởi \`buildKnowledgeText\` (\`src/shared/knowledge-text.ts\`).`,
    "",
    "| Phần | Token |",
    "|---|---|",
    `| Toàn bộ kho (${products.length} sản phẩm + ${policies.length} chính sách) | **${total.toLocaleString("vi-VN")}** |`,
    `| Chỉ sản phẩm | ${productsOnly.toLocaleString("vi-VN")} |`,
    `| Chỉ chính sách | ${policiesOnly.toLocaleString("vi-VN")} |`,
    `| Ký tự | ${full.length.toLocaleString("vi-VN")} |`,
    "",
    `Mỗi lần đếm có khoảng ${empty} token khung tin nhắn đi kèm. Ngưỡng tham khảo: ${LIMIT.toLocaleString("vi-VN")} token → ${
      total > LIMIT ? "**vượt ngưỡng, cân nhắc rút gọn hoặc truy xuất theo nhiều bước**" : "dưới ngưỡng, giữ cách nạp toàn bộ kho vào prompt"
    }.`,
    TOKENS_END,
  ].join("\n");

  if (existsSync(REVIEW_PATH)) {
    const md = readFileSync(REVIEW_PATH, "utf8");
    if (md.includes(TOKENS_START) && md.includes(TOKENS_END)) {
      writeFileSync(REVIEW_PATH, md.slice(0, md.indexOf(TOKENS_START)) + block + md.slice(md.indexOf(TOKENS_END) + TOKENS_END.length));
      console.log("Đã ghi số token vào knowledge/REVIEW.md.");
    } else {
      console.warn("REVIEW.md không có chỗ ghi số token; chạy npm run check trước.");
    }
  }
  console.log(`Token toàn bộ kho: ${total} (sản phẩm ${productsOnly}, chính sách ${policiesOnly}); ngưỡng ${LIMIT}.`);
  if (total > LIMIT) process.exitCode = 2;
}

main().catch((e) => {
  // Không in đối tượng lỗi đầy đủ (có thể chứa header); chỉ in loại và thông điệp.
  const name = e instanceof Anthropic.APIError ? `${e.constructor.name} ${e.status ?? ""}` : (e as Error).name;
  console.error(`Đếm token lỗi: ${name}: ${(e as Error).message}`);
  process.exit(1);
});
