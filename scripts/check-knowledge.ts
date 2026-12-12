// Kiểm tra kho kiến thức soạn tay và ghi knowledge/REVIEW.md.
//
// - Kiểm tra cứng (sai thì thoát mã 1): có sản phẩm và mã không trùng, đủ 8 mục nội dung,
//   giá đọc được, có câu cảnh báo "không phải là thuốc", tất cả đã rà soát, 4–5 trang chính sách,
//   liên hệ đủ thông tin, bài viết ≤ 3 mỗi chuyên mục, mọi chuyên mục bài viết có trong category-map,
//   url lưu dạng đường dẫn tương đối (/...), không có lỗi mã hóa chữ hay trùng số XNQC/XNCB.
// - Giữ nguyên phần "Số token" do count-tokens.ts ghi.
//
// Chạy: npm run check (trong scripts/)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatDateVN, type Article, type Contacts, type Policy, type Product, type SectionKey } from "../src/shared/knowledge-text.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const K = join(HERE, "..", "knowledge");
export const REVIEW_PATH = join(K, "REVIEW.md");
export const TOKENS_START = "<!-- tokens:start -->";
export const TOKENS_END = "<!-- tokens:end -->";

type ShopContacts = Contacts & { brand_name?: string; website?: string };

const read = <T>(f: string): T => JSON.parse(readFileSync(join(K, f), "utf8")) as T;

const SECTIONS: [SectionKey, string][] = [
  ["thanh_phan", "Thành phần"],
  ["cong_dung", "Công dụng"],
  ["doi_tuong", "Đối tượng sử dụng"],
  ["cach_dung", "Cách dùng"],
  ["luu_y", "Lưu ý"],
  ["quy_cach", "Quy cách"],
  ["han_dung", "Hạn dùng"],
  ["bao_quan", "Bảo quản"],
];

const MIN_SECTION_CHARS = 10;
const MOJIBAKE = /\uFFFD|Ã[\u0080-\u00BF]|Ä[\u0080-\u00BF]|á»|áº|&#\d+;|&[a-z]+;/;
const RELATIVE_URL = /^\/[a-z0-9\-/]+\/$/;
const DISEASE_OR_SENSITIVE =
  /bệnh|điều trị|mang thai|cho con bú|trẻ sơ sinh|chống đông máu|xuất huyết|sỏi thận|tắc nghẽn/i;

function main() {
  const products = read<Product[]>("products.json");
  const policies = read<Policy[]>("policies.json");
  const articles = read<Article[]>("articles.json");
  const contacts = read<ShopContacts>("contacts.json");
  const categoryMap = read<Record<string, string[]>>("category-map.json");

  const failures: string[] = [];
  const check = (ok: boolean, msg: string) => {
    if (!ok) failures.push(msg);
    return ok;
  };

  const results: [string, boolean, string][] = [];
  const ids = new Set(products.map((p) => p.id));
  results.push([
    "Sản phẩm đầy đủ, mã không trùng",
    check(products.length >= 10 && products.length <= 20 && ids.size === products.length, `Có ${products.length} sản phẩm (${ids.size} mã khác nhau), cần 10–20 sản phẩm.`),
    `${products.length} sản phẩm, ${ids.size} mã`,
  ]);

  const missingSections = products.flatMap((p) =>
    SECTIONS.filter(([k]) => !(p.sections[k] ?? []).length).map(([, l]) => `${p.name}: thiếu "${l}"`),
  );
  results.push([
    "Mỗi sản phẩm đủ 8 mục",
    check(missingSections.length === 0, missingSections.join("; ")),
    missingSections.length ? missingSections.join("; ") : `${products.length}/${products.length}`,
  ]);

  const badPrice = products.filter((p) => !(typeof p.price_vnd === "number" && p.price_vnd > 0) && p.price_text !== "Liên hệ");
  const contactPrice = products.filter((p) => p.price_text === "Liên hệ");
  results.push([
    "Giá đọc được",
    check(badPrice.length === 0, `Giá không đọc được: ${badPrice.map((p) => p.name).join(", ")}`),
    `${products.length - contactPrice.length - badPrice.length} có giá, ${contactPrice.length} ghi "Liên hệ"`,
  ]);

  const noDisclaimer = products.filter(
    (p) => !p.has_disclaimer || !(p.sections.luu_y ?? []).some((l) => /không phải là thuốc/i.test(l)),
  );
  results.push([
    'Sản phẩm có câu "không phải là thuốc"',
    check(noDisclaimer.length === 0, `Thiếu câu cảnh báo: ${noDisclaimer.map((p) => p.name).join(", ")}`),
    `${products.length - noDisclaimer.length}/${products.length}`,
  ]);

  const notReviewed = products.filter((p) => !p.reviewed);
  results.push([
    "Trạng thái rà soát",
    check(notReviewed.length === 0, `Chưa rà soát: ${notReviewed.map((p) => p.name).join(", ")}`),
    `${products.length - notReviewed.length}/${products.length} đã duyệt`,
  ]);

  const badUrls = [
    ...products.filter((p) => !RELATIVE_URL.test(p.url)).map((p) => p.id),
    ...policies.filter((p) => !RELATIVE_URL.test(p.url)).map((p) => p.id),
    ...articles.filter((a) => !RELATIVE_URL.test(a.url)).map((a) => a.title),
  ];
  results.push([
    "Đường dẫn lưu dạng tương đối (/.../)",
    check(badUrls.length === 0, `Sai định dạng đường dẫn: ${badUrls.join(", ")}`),
    badUrls.length ? badUrls.join(", ") : "Tất cả hợp lệ",
  ]);

  const policyIds = new Set(policies.map((p) => p.id));
  results.push([
    "4–5 trang chính sách",
    check(policies.length >= 4 && policies.length <= 5 && policyIds.size === policies.length, `Có ${policies.length} trang chính sách.`),
    policies.map((p) => p.id).join(", "),
  ]);

  const contactOk = Boolean(contacts.brand_name && contacts.website && contacts.hotline && contacts.zalo && contacts.messenger);
  results.push([
    "Liên hệ đủ tên, website, hotline, Zalo, Messenger",
    check(contactOk, "Thiếu thông tin trong contacts.json."),
    `${contacts.brand_name ?? "?"} · ${contacts.hotline}`,
  ]);

  const perCat = new Map<string, number>();
  for (const a of articles) perCat.set(a.category, (perCat.get(a.category) ?? 0) + 1);
  const over = [...perCat].filter(([, n]) => n > 3);
  results.push([
    "Bài viết ≤ 3 mỗi chuyên mục",
    check(over.length === 0, `Quá 3 bài: ${over.map(([c]) => c).join(", ")}`),
    [...perCat].map(([c, n]) => `${c} ${n}`).join(", "),
  ]);

  const mapped = new Set(Object.values(categoryMap).flat());
  const orphan = articles.filter((a) => !mapped.has(a.category));
  const missingProductMap = products.flatMap((p) => p.categories).filter((c) => !(c.slug in categoryMap));
  results.push([
    "Chuyên mục khớp category-map.json",
    check(
      orphan.length === 0 && missingProductMap.length === 0,
      `Chưa khớp category-map: ${[...orphan.map((a) => a.category), ...missingProductMap.map((c) => c.slug)].join(", ")}`,
    ),
    `${Object.keys(categoryMap).length} chuyên mục sản phẩm`,
  ]);

  // Kiểm tra lỗi chữ, mục quá ngắn, trùng số đăng ký.
  const issues: string[] = [];
  for (const p of products) {
    if (MOJIBAKE.test(p.name)) issues.push(`${p.name}: lỗi mã hóa chữ ở tên`);
    for (const [k, label] of SECTIONS) {
      const text = (p.sections[k] ?? []).join(" ");
      if (text.length < MIN_SECTION_CHARS) issues.push(`${p.name}: mục "${label}" quá ngắn`);
      for (const line of p.sections[k] ?? []) {
        if (MOJIBAKE.test(line)) issues.push(`${p.name}: lỗi mã hóa chữ ở "${label}"`);
      }
    }
  }
  for (const field of ["xncb", "xnqc"] as const) {
    const seen = new Set<string>();
    for (const p of products) {
      if (!p[field]) continue;
      if (seen.has(p[field])) issues.push(`Trùng số ${field.toUpperCase()} ${p[field]}`);
      seen.add(p[field]);
    }
  }
  for (const pol of policies) {
    if (MOJIBAKE.test(pol.content) || MOJIBAKE.test(pol.title)) issues.push(`${pol.title}: lỗi mã hóa chữ`);
  }
  results.push([
    "Không lỗi chữ, không trùng số đăng ký",
    check(issues.length === 0, issues.join("; ")),
    issues.length ? issues.join("; ") : "Sạch",
  ]);

  // Lưu ý nhạy cảm để nhắc prompt.
  const sensitive: { name: string; label: string; line: string }[] = [];
  for (const p of products) {
    for (const [k, label] of [["cong_dung", "Công dụng"], ["doi_tuong", "Đối tượng"], ["luu_y", "Lưu ý"]] as const) {
      for (const line of p.sections[k] ?? []) if (DISEASE_OR_SENSITIVE.test(line)) sensitive.push({ name: p.name, label, line });
    }
  }

  const dates = [...new Set(products.map((p) => p.collected_at))].map(formatDateVN).join(", ");
  const approved = articles.filter((a) => a.approved).length;

  const prev = existsSync(REVIEW_PATH) ? readFileSync(REVIEW_PATH, "utf8") : "";
  const tokenBlock =
    prev.includes(TOKENS_START) && prev.includes(TOKENS_END)
      ? prev.slice(prev.indexOf(TOKENS_START), prev.indexOf(TOKENS_END) + TOKENS_END.length)
      : `${TOKENS_START}\nChưa đếm token. Chạy \`npm run count-tokens\` (cần ANTHROPIC_API_KEY trong .dev.vars).\n${TOKENS_END}`;

  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const md: string[] = [];
  md.push("# Rà soát kho kiến thức", "");
  md.push(
    `Trạng thái: **đã duyệt** (dữ liệu mẫu soạn tay ngày ${dates}). File này do \`scripts/check-knowledge.ts\` sinh ra; phần số token do \`scripts/count-tokens.ts\` ghi.`,
    "",
    "## 1. Tóm tắt",
    "",
    "| Mục | Số liệu |",
    "|---|---|",
    `| Sản phẩm | ${products.length} (còn hàng ${products.filter((p) => p.in_stock).length}, tạm hết hàng ${products.filter((p) => !p.in_stock).length}) |`,
    `| Trang chính sách | ${policies.length}: ${policies.map((p) => p.title).join(", ")} |`,
    `| Thương hiệu và liên hệ | ${contacts.brand_name ?? "—"} · ${contacts.website ?? "—"} · Hotline ${contacts.hotline} |`,
    `| Bài "Đọc thêm" | ${articles.length} bài (${perCat.size} chuyên mục bài viết), đã duyệt ${approved} |`,
    "",
    "## 2. Kiểm tra tự động",
    "",
    "| Tiêu chí | Kết quả | Chi tiết |",
    "|---|---|---|",
  );
  for (const [name, ok, detail] of results) md.push(`| ${name} | ${ok ? "Đạt" : "**Không đạt**"} | ${esc(detail)} |`);
  md.push("");

  md.push("## 3. Nội dung nhạy cảm (lưu ý cho chính sách trả lời)", "");
  md.push(
    "Các dòng dưới đây nhắc đến nhóm đối tượng nhạy cảm hoặc chống chỉ định; bot chỉ được trích đúng thông tin trên sản phẩm, không diễn giải thêm và đề nghị gặp nhân viên khi thuộc nhóm nhạy cảm.",
    "",
    "| Sản phẩm | Mục | Nội dung |",
    "|---|---|---|",
  );
  for (const s of sensitive) md.push(`| ${esc(s.name)} | ${s.label} | ${esc(s.line)} |`);
  md.push("");

  md.push('## 4. Bài "Đọc thêm"', "");
  md.push("| Chuyên mục sản phẩm | → Chuyên mục bài viết |", "|---|---|");
  for (const [pc, acs] of Object.entries(categoryMap)) md.push(`| ${pc} | ${acs.join(", ")} |`);
  md.push("", "| # | Chuyên mục | Ngày đăng | Tiêu đề | Duyệt? |", "|---|---|---|---|---|");
  articles.forEach((a, i) => {
    md.push(`| ${i + 1} | ${a.category} | ${formatDateVN(a.published)} | [${esc(a.title)}](${a.url}) | ${a.approved ? "Có" : "Không"} |`);
  });
  md.push("");

  md.push("## 5. Số token của kho kiến thức", "", tokenBlock, "");
  md.push(
    "## 6. Kiểm tra lại sau khi sửa kho",
    "",
    "```bash",
    "cd scripts",
    "npm run check        # kiểm tra và cập nhật knowledge/REVIEW.md",
    "npm run count-tokens # đếm token bằng API của Anthropic",
    "```",
    "",
  );

  const summary = `${products.length} sản phẩm, ${policies.length} chính sách, ${articles.length} bài (${approved} đã duyệt).`;
  if (process.argv.includes("--no-write")) {
    console.log(`Kiểm tra kho (không ghi REVIEW.md): ${summary}`);
  } else {
    writeFileSync(REVIEW_PATH, md.join("\n"));
    console.log(`Ghi knowledge/REVIEW.md: ${summary}`);
  }
  for (const [name, ok, detail] of results) console.log(`  ${ok ? "đạt " : "KHÔNG"}  ${name}: ${detail}`);
  if (failures.length) {
    console.error("\nKhông đạt:\n- " + failures.join("\n- "));
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
