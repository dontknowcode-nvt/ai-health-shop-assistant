// Phiếu ghi chú và dựng link. Nếu đỏ: khách thấy link bịa hoặc link hỏng; dashboard đếm sai
// (chuyển người, câu chưa trả lời được); hoặc tin chưa che tên/địa chỉ bị lưu vào database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { productsFromText, validateNote } from "./note";
import { links } from "../knowledge/links";
import { contacts, products, policies } from "../knowledge/index";

const ctx = {
  productIds: links.productIds,
  sourceIds: links.sourceIds,
  layer1Message: "Chị Lan ở 12 Lý Thường Kiệt hỏi giá Viên uống Glucosamine 1500",
};

const good = {
  category: "san_pham",
  product_ids: ["vien-uong-glucosamine-1500"],
  source_ids: ["vien-uong-glucosamine-1500"],
  purchase_intent: true,
  needs_handoff: false,
  handoff_reason: "",
  handoff_summary: "",
  answered: true,
  sentiment: "trung_tinh",
  disclaimer: false,
  masked_user_message: "Chị [TÊN] ở [ĐỊA CHỈ] hỏi giá Viên uống Glucosamine 1500",
};

test("mã không có trong kho bị bỏ; link chỉ lấy từ kho", () => {
  const { note, missing } = validateNote(
    {
      ...good,
      product_ids: ["vien-uong-glucosamine-1500", "vien-uong-glucosamine-1500-fake", "vien-uong-glucosamine-1500"],
      source_ids: ["doi-tra", "https://other.example/abc", "vien-uong-glucosamine-1500"],
    },
    ctx,
  );
  assert.equal(missing, false);
  assert.deepEqual(note.product_ids, ["vien-uong-glucosamine-1500"]);
  assert.deepEqual(note.source_ids, ["doi-tra", "vien-uong-glucosamine-1500"]);

  const glucosamine = products.find((p) => p.id === "vien-uong-glucosamine-1500")!;
  const doiTra = policies.find((p) => p.id === "doi-tra")!;
  assert.deepEqual(links.productLinks(["la-hoan-toan", "vien-uong-glucosamine-1500"]), [
    {
      id: "vien-uong-glucosamine-1500",
      name: glucosamine.name,
      url: new URL(glucosamine.url, contacts.website).toString(),
    },
  ]);
  assert.deepEqual(
    links.sourceLinks(note.source_ids).map((s) => s.url),
    [new URL(doiTra.url, contacts.website).toString(), new URL(glucosamine.url, contacts.website).toString()],
  );
  // Link đưa cho khách luôn trỏ tới website đã cấu hình, không trỏ ngược về ứng dụng.
  for (const id of links.sourceIds) {
    const source = links.sourceLinks([id])[0];
    const original = [...products, ...policies].find((item) => item.id === id)!;
    assert.equal(source.url, new URL(original.url, contacts.website).toString());
  }
});

test("mã đoán sai phần đầu được đối chiếu về mã thật, không nhầm sản phẩm gần tên", () => {
  // Nếu đỏ: khách hỏi sản phẩm nhưng model đoán sai tiền tố nên mất link.
  const { note } = validateNote(
    {
      ...good,
      product_ids: ["tpbvsk-vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"],
      source_ids: ["thuc-pham-bao-ve-suc-khoe-vien-uong-glucosamine-1500", "doi-tra", "glucosamine-fake"],
    },
    ctx,
  );
  assert.deepEqual(note.product_ids, ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"]);
  assert.deepEqual(note.source_ids, ["vien-uong-glucosamine-1500", "doi-tra"]);
});

test("phiếu quên ghi sản phẩm: lấy theo tên in đậm khớp đúng cả tên", () => {
  // Nếu đỏ: câu trả lời giới thiệu sản phẩm mà không có link, hoặc gắn nhầm link.
  const text =
    "Với xương khớp, bên em có **Viên uống Glucosamine 1500** và **TPBVSK Viên uống Canxi Vitamin D3 & K2**. **Lưu ý:** không vượt liều. **Glucosamine**";
  assert.deepEqual(productsFromText(text, products), ["vien-uong-glucosamine-1500", "vien-uong-canxi-vitamin-d3-k2"]);
  assert.deepEqual(productsFromText("Bên em chưa có sản phẩm cho nhu cầu này.", products), []);
});

test("không có phiếu: dùng mặc định an toàn, lưu bản che lớp 1, đánh dấu note_missing", () => {
  for (const input of [undefined, null, "không phải phiếu", []]) {
    const { note, missing } = validateNote(input, ctx);
    assert.equal(missing, true);
    assert.deepEqual(note, {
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
      masked_user_message: ctx.layer1Message,
    });
  }
});

test("ô sai thì chỉ ô đó dùng mặc định; không chuyển người thì không ghi lý do", () => {
  const { note, missing } = validateNote({ ...good, category: "quang_cao", sentiment: 5, handoff_reason: "khan_cap" }, ctx);
  assert.equal(missing, true);
  assert.equal(note.category, "khac");
  assert.equal(note.sentiment, "trung_tinh");
  assert.equal(note.purchase_intent, true);
  assert.equal(note.handoff_reason, null);
  assert.equal(note.masked_user_message, good.masked_user_message);
});

test("bản che lớp 2 rỗng hoặc bị viết lại thì lưu bản lớp 1; bản che vẫn đi qua lớp 1", () => {
  assert.equal(validateNote({ ...good, masked_user_message: "  " }, ctx).note.masked_user_message, ctx.layer1Message);
  assert.equal(validateNote({ ...good, masked_user_message: "x".repeat(500) }, ctx).missing, true);
  assert.equal(
    validateNote({ ...good, masked_user_message: "[TÊN] gọi 0912345678" }, ctx).note.masked_user_message,
    "[TÊN] gọi [SĐT]",
  );
});

test("chuyển người: giữ lý do và tóm tắt (đã che lớp 1)", () => {
  const { note, missing } = validateNote(
    { ...good, needs_handoff: true, handoff_reason: "khong_co_thong_tin", handoff_summary: "Khách hỏi phí ship ra Đà Nẵng, số 0912345678." },
    ctx,
  );
  assert.equal(missing, false);
  assert.equal(note.handoff_reason, "khong_co_thong_tin");
  assert.equal(note.handoff_summary, "Khách hỏi phí ship ra Đà Nẵng, số [SĐT].");
});

// Nếu đỏ: mất ghi chú "không phải là thuốc" khi bot gợi ý sản phẩm, hoặc ghi chú hiện ở câu khẩn cấp.
test("ghi chú cảnh báo: thiếu thì không hiện và đánh dấu phiếu thiếu; khẩn cấp không bao giờ hiện", () => {
  const { disclaimer: _omit, ...noDisclaimer } = { ...good, disclaimer: true };
  const missingCase = validateNote(noDisclaimer, ctx);
  assert.equal(missingCase.note.disclaimer, false);
  assert.equal(missingCase.missing, true);
  assert.equal(validateNote({ ...good, disclaimer: true }, ctx).note.disclaimer, true);
  const emergency = validateNote({ ...good, category: "khan_cap", disclaimer: true }, ctx);
  assert.equal(emergency.note.disclaimer, false);
  assert.equal(emergency.missing, false);
});
