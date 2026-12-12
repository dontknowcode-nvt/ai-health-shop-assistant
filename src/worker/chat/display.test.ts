// Phần hiện dưới câu trả lời. Nếu đỏ: sản phẩm mới được giới thiệu mà thiếu ghi chú
// "không phải là thuốc" (vi phạm quy định quảng cáo), hoặc khách lại thấy ghi chú, link lặp ở mọi lượt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksForLink, planDisplay, type NoteForDisplay } from "./display";
import { articles, contacts } from "../knowledge/index";

const backPain: NoteForDisplay = {
  category: "san_pham",
  product_ids: ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"],
  source_ids: ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"],
  purchase_intent: false,
  disclaimer: true,
};

test("ghi chú hiện một lần cho mỗi sản phẩm; sản phẩm mới ở lượt sau vẫn có ghi chú", () => {
  assert.equal(planDisplay([], backPain).disclaimer, true);
  // Lượt "tìm cho tôi": nhắc lại đúng các sản phẩm cũ → không lặp ghi chú.
  assert.equal(planDisplay([backPain], backPain).disclaimer, false);
  // Lượt sau giới thiệu thêm một sản phẩm chưa có ghi chú → phải hiện.
  const withNew = {
    ...backPain,
    product_ids: ["vien-uong-glucosamine-1500", "vien-uong-curcumin-boswellia"],
    source_ids: [],
  };
  assert.equal(planDisplay([backPain, backPain], withNew).disclaimer, true);
  // Phiếu không bật (ví dụ chỉ hỏi giá) thì không hiện; lượt sau nêu công dụng sản phẩm đó thì hiện.
  const priceOnly = {
    ...backPain,
    product_ids: ["vien-uong-sat-huu-co-folic"],
    source_ids: ["vien-uong-sat-huu-co-folic"],
    purchase_intent: true,
    disclaimer: false,
  };
  assert.equal(planDisplay([], priceOnly).disclaimer, false);
  assert.equal(planDisplay([priceOnly], { ...priceOnly, purchase_intent: false, disclaimer: true }).disclaimer, true);
});

test("link sản phẩm chỉ hiện lần đầu, hiện lại khi khách hỏi giá, cách mua; không có hàng nguồn trùng link sản phẩm", () => {
  const first = planDisplay([], backPain);
  assert.deepEqual(first.productIds, ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"]);
  assert.deepEqual(first.detailIds, []);
  assert.deepEqual(planDisplay([backPain], backPain).productIds, []);
  const price = {
    ...backPain,
    product_ids: ["vien-uong-glucosamine-1500"],
    source_ids: ["vien-uong-glucosamine-1500"],
    purchase_intent: true,
    disclaimer: false,
  };
  assert.deepEqual(planDisplay([backPain], price).productIds, ["vien-uong-glucosamine-1500"]);
});

test("khách xin link thì hiện lại link sản phẩm đang nói, kể cả khi phiếu lượt này không ghi sản phẩm", () => {
  assert.equal(asksForLink("link sản phẩm"), true);
  assert.equal(asksForLink("cho chị xin đường dẫn"), true);
  assert.equal(asksForLink("gui lien ket di em"), true);
  assert.equal(asksForLink("trẻ 3 tuổi uống được không?"), false);
  const empty = { ...backPain, product_ids: [], source_ids: [], disclaimer: false };
  assert.deepEqual(planDisplay([backPain], empty, true).productIds, ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"]);
  assert.deepEqual(planDisplay([backPain], { ...empty, product_ids: ["vien-uong-glucosamine-1500"] }, true).productIds, [
    "vien-uong-glucosamine-1500",
  ]);
  assert.deepEqual(planDisplay([backPain], empty, false).productIds, []);
});

test("trang chính sách và bài đọc thêm không lặp trong cùng cuộc", () => {
  const policy: NoteForDisplay = { category: "chinh_sach", product_ids: [], source_ids: ["doi-tra"], purchase_intent: false, disclaimer: false };
  assert.deepEqual(planDisplay([], policy).detailIds, ["doi-tra"]);
  assert.deepEqual(planDisplay([policy], policy).detailIds, []);

  const first = planDisplay([], backPain).readMore;
  assert.ok(first.length > 0, "nhóm xương khớp phải có bài đọc thêm");
  const article = articles.find((item) => item.title === first[0].title)!;
  assert.equal(first[0].url, new URL(article.url, contacts.website).toString());
  assert.deepEqual(planDisplay([backPain], backPain).readMore, []);
});
