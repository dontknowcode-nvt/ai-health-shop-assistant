// Trang admin (docs/04-basic-design.md mục 3). JS thuần, không framework.
// Mọi số liệu lấy từ /api/admin/*; trang này không tự tính chỉ số.
// Phần chưa làm ghi "Giai đoạn 2" bằng chữ, không có nút giả.
"use strict";

// ---------- Nhãn tiếng Việt cho các mã ----------
const CATEGORY = {
  san_pham: "Sản phẩm",
  mua_hang: "Mua hàng, giao hàng, thanh toán",
  chinh_sach: "Chính sách (đổi trả, bảo mật)",
  suc_khoe_nhay_cam: "Sức khỏe nhạy cảm",
  khan_cap: "Khẩn cấp",
  ngoai_pham_vi: "Ngoài phạm vi",
  chao_hoi: "Chào hỏi",
  khac: "Khác",
};
const REASON = {
  khach_yeu_cau: "Khách yêu cầu",
  khong_co_thong_tin: "Không có thông tin",
  can_he_thong_noi_bo: "Cần hệ thống nội bộ",
  suc_khoe_nhay_cam: "Sức khỏe nhạy cảm",
  khan_cap: "Khẩn cấp",
  vuot_gioi_han: "Vượt giới hạn",
  bot_tat: "Bot đang tắt",
  loi_he_thong: "Lỗi hệ thống",
};
/** Ghi chú dưới câu trả lời gợi ý, nêu công dụng sản phẩm; cùng câu chữ với khung chat. */
const DISCLAIMER = "Lưu ý: Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.";
const SENTIMENT = { tich_cuc: "Tích cực", trung_tinh: "Trung tính", tieu_cuc: "Tiêu cực" };
const EVENT = {
  feedback_up: "Khách bấm 👍",
  feedback_down: "Khách bấm 👎",
  click_source: "Khách bấm link nguồn",
  click_product: "Khách bấm link sản phẩm",
  click_read_more: "Khách bấm bài Đọc thêm",
  click_suggestion: "Khách chọn câu hỏi gợi ý",
  handoff_open: "Khách mở màn hình gặp nhân viên",
  handoff_zalo: "Khách chọn Zalo",
  handoff_messenger: "Khách chọn Messenger",
  handoff_hotline: "Khách chọn gọi hotline",
  copy_summary: "Khách sao chép tóm tắt",
  rate_limited: "Khách bị giới hạn tần suất",
  bot_off_shown: "Khách thấy thông báo bot tắt",
};
const label = (map, code) => (code ? map[code] ?? code : "—");

// ---------- Định dạng kiểu Việt Nam ----------
const nf = new Intl.NumberFormat("vi-VN");
const nf1 = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const fmtNum = (n) => (n === null || n === undefined ? "—" : nf.format(n));
const fmtPct = (p) => (p === null || p === undefined ? "—" : `${nf1.format(p)}%`);
const fmtSec = (ms) => (ms === null || ms === undefined ? "—" : `${nf1.format(ms / 1000)} giây`);
const dtf = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const tf = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
const fmtDateTime = (iso) => (iso ? dtf.format(new Date(iso)) : "—");
const fmtDay = (ymd) => ymd.split("-").reverse().join("/");
const fmtDayShort = (ymd) => ymd.slice(8, 10) + "/" + ymd.slice(5, 7);

/** Chống chèn HTML: mọi chữ lấy từ dữ liệu đều đi qua hàm này. */
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
/** Chữ của bot: chống chèn HTML trước, rồi chỉ hỗ trợ **in đậm** (xuống dòng giữ nguyên bằng CSS). */
const richText = (v) => esc(v).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
/** Chỉ cho link http(s). */
const safeUrl = (u) => (/^https?:\/\//i.test(u ?? "") ? u : "#");

// ---------- Ngày theo giờ Việt Nam ----------
const DAY_MS = 86400000;
function todayVN() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}
function addDays(ymd, n) {
  return new Date(Date.parse(ymd + "T00:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
}

// ---------- Trạng thái chung ----------
const state = {
  mode: "sim", // sim | real; mặc định Mô phỏng (mục 3.2)
  preset: "7", // 7 | 30 | custom
  from: null,
  to: null,
  page: 1,
  settings: null,
  knowledge: null,
};
/** Mốc cuối của bộ lọc 7/30 ngày: chế độ Mô phỏng tính đến ngày cuối có dữ liệu mô phỏng (dữ liệu sinh một lần,
 * không cũ dần theo ngày xem); dữ liệu thật tính đến hôm nay. */
function rangeEnd() {
  const until = state.mode === "sim" ? state.settings?.simulated_until : null;
  return until && until < todayVN() ? until : todayVN();
}
function applyPreset(days) {
  state.to = rangeEnd();
  state.from = addDays(state.to, -(days - 1));
}
applyPreset(7);

let charts = [];
function destroyCharts() {
  charts.forEach((c) => c.destroy());
  charts = [];
}

const $ = (sel) => document.querySelector(sel);
const view = () => $("#view");

// ---------- Gọi API ----------
class Unauthorized extends Error {}
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401 && path !== "/api/admin/login") {
    showLogin();
    throw new Unauthorized();
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
function rangeQuery() {
  return `mode=${state.mode}&from=${state.from}&to=${state.to}`;
}
function showError(err) {
  if (err instanceof Unauthorized) return;
  view().innerHTML = `<div class="empty">Không tải được dữ liệu (${esc(err.message)}). Thử tải lại trang.</div>`;
}

// ---------- Đăng nhập ----------
function showLogin() {
  destroyCharts();
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#login-password").focus();
}
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  const errEl = $("#login-error");
  errEl.textContent = "";
  btn.disabled = true;
  try {
    await api("/api/admin/login", { method: "POST", body: JSON.stringify({ password: $("#login-password").value }) });
    $("#login-password").value = "";
    await start();
  } catch (err) {
    if (err.data?.error === "wrong_password") {
      errEl.textContent = `Sai mật khẩu. Còn ${err.data.remaining_attempts} lần thử trước khi bị khóa 15 phút.`;
    } else if (err.data?.error === "locked") {
      errEl.textContent = `Đã sai quá nhiều lần. Thử lại sau ${Math.ceil(err.data.retry_after_sec / 60)} phút.`;
    } else {
      errEl.textContent = "Không đăng nhập được. Thử lại sau.";
    }
  } finally {
    btn.disabled = false;
  }
});
$("#logout").addEventListener("click", async () => {
  await api("/api/admin/logout", { method: "POST" }).catch(() => {});
  state.settings = null;
  showLogin();
});

// ---------- Thanh công cụ ----------
function renderBotStatus() {
  const el = $("#bot-status");
  const on = state.settings?.bot_enabled;
  el.className = "pill " + (on ? "on" : "off");
  el.textContent = on ? "Bot đang bật" : "Bot đang tắt";
}
function renderToolbar(show) {
  $("#toolbar").hidden = !show;
  $("#sim-banner").hidden = !show || state.mode !== "sim";
  if (!show) return;
  renderBotStatus();
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));
  document.querySelectorAll("[data-range]").forEach((b) => b.classList.toggle("active", b.dataset.range === state.preset));
  $("#custom-range").hidden = state.preset !== "custom";
  $("#range-from").value = state.from;
  $("#range-to").value = state.to;
  $("#range-from").max = $("#range-to").max = todayVN();
  $("#range-label").textContent = `${fmtDay(state.from)} – ${fmtDay(state.to)} (giờ Việt Nam)`;
}
document.querySelectorAll("[data-mode]").forEach((b) =>
  b.addEventListener("click", () => {
    state.mode = b.dataset.mode;
    if (state.preset !== "custom") applyPreset(Number(state.preset)); // mốc cuối khác nhau giữa hai chế độ
    state.page = 1;
    route();
  })
);
document.querySelectorAll("[data-range]").forEach((b) =>
  b.addEventListener("click", () => {
    state.preset = b.dataset.range;
    if (state.preset === "custom") {
      renderToolbar(true); // chỉ mở ô chọn ngày; tải lại khi bấm Áp dụng
      $("#range-from").focus();
      return;
    }
    applyPreset(Number(state.preset));
    state.page = 1;
    route();
  })
);
$("#custom-range").addEventListener("submit", (e) => {
  e.preventDefault();
  const from = $("#range-from").value;
  const to = $("#range-to").value;
  if (!from || !to) return;
  if (from > to) {
    $("#range-label").textContent = "Ngày bắt đầu phải trước ngày kết thúc.";
    return;
  }
  if (Date.parse(to) - Date.parse(from) > 365 * DAY_MS) {
    $("#range-label").textContent = "Chọn tối đa 366 ngày.";
    return;
  }
  state.from = from;
  state.to = to;
  state.page = 1;
  route();
});

// ---------- Tổng quan ----------
const C1 = "#2a78d6"; // màu loạt 1 (xanh dương)
const C2 = "#eb6834"; // màu loạt 2 (cam)
Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
Chart.defaults.color = "#5f6b76";

function card(title, value, sub, how) {
  return `<div class="card"><div class="label">${esc(title)}</div><div class="value">${esc(value)}</div>
    <div class="sub">${sub}</div><div class="how">Cách tính: ${esc(how)}</div></div>`;
}

function barChart(canvas, labels, values, seriesName) {
  charts.push(
    new Chart(canvas, {
      type: "bar",
      data: { labels, datasets: [{ label: seriesName, data: values, backgroundColor: C1, borderRadius: 4, maxBarThickness: 22 }] },
      options: {
        indexAxis: "y",
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => `${seriesName}: ${nf.format(ctx.parsed.x)}` } },
        },
        scales: {
          x: { beginAtZero: true, ticks: { precision: 0, callback: (v) => nf.format(v) }, grid: { color: "#eef0f2" } },
          y: { grid: { display: false } },
        },
      },
    })
  );
}

async function renderOverview() {
  renderToolbar(true);
  view().innerHTML = `<div class="empty">Đang tải số liệu…</div>`;
  const m = await api(`/api/admin/metrics?${rangeQuery()}`);
  destroyCharts();
  const c = m.cards;

  if (c.served === 0) {
    view().innerHTML =
      state.mode === "real"
        ? `<div class="empty"><h3>Chưa có cuộc trò chuyện thật nào trong khoảng thời gian này</h3>
           <p>Hãy <a href="/">chat thử với trợ lý</a> rồi quay lại đây, hoặc chuyển sang <strong>Mô phỏng</strong> để xem dashboard đầy đủ.</p></div>`
        : `<div class="empty">Không có cuộc trò chuyện mô phỏng nào trong khoảng thời gian này.</div>`;
    return;
  }

  const op = m.operations;
  view().innerHTML = `
    <h1>Tổng quan</h1>
    <h2>Phần A. Hiệu quả kinh doanh</h2>
    <div class="cards">
      ${card("Khách được phục vụ", fmtNum(c.served), "cuộc trò chuyện", "số cuộc trò chuyện có ít nhất một tin của khách.")}
      ${card("Bot tự giải quyết", fmtPct(c.self_resolved.pct), `${fmtNum(c.self_resolved.count)} cuộc không chuyển nhân viên`, "% cuộc trò chuyện không chuyển cho nhân viên.")}
      ${card("Thời gian phản hồi", fmtSec(c.response_time_p50_ms), "trung vị", "trung vị thời gian từ lúc khách gửi đến lúc bot bắt đầu trả lời.")}
      ${card("Khách hỏi ngoài giờ hành chính", fmtPct(c.out_of_hours.pct), `${fmtNum(c.out_of_hours.count)} cuộc`, "% cuộc trò chuyện bắt đầu ngoài 8:00–17:00, thứ 2 đến thứ 6 (giờ Việt Nam).")}
      ${card("Khách có ý định mua", fmtPct(c.purchase_intent.pct), `${fmtNum(c.purchase_intent.count)} cuộc`, "% cuộc trò chuyện có hỏi giá, cách mua, giao hàng, thanh toán, hoặc có bấm link sản phẩm.")}
      ${card("Mức hài lòng", fmtPct(c.satisfaction.pct),
        `👍 ${fmtPct(c.satisfaction.thumbs_up_pct)} trên ${fmtNum(c.satisfaction.ratings)} lượt đánh giá`,
        "% cuộc trò chuyện không có lượt nào khách tỏ ra tiêu cực (AI đánh giá giọng điệu).")}
    </div>
    <div class="charts">
      <div class="panel wide"><h3>Khách theo ngày</h3><div class="chart-box"><canvas id="ch-daily" aria-label="Biểu đồ số cuộc trò chuyện theo ngày"></canvas></div></div>
      <div class="panel"><h3>Khách hỏi về gì</h3><div class="chart-box tall"><canvas id="ch-cat" aria-label="Biểu đồ loại câu hỏi"></canvas></div>
        <p class="muted small">Đếm theo cuộc trò chuyện: mỗi cuộc tính mỗi loại câu hỏi một lần.</p></div>
      <div class="panel"><h3>Top 5 sản phẩm được hỏi</h3><div class="chart-box tall"><canvas id="ch-prod" aria-label="Biểu đồ 5 sản phẩm được hỏi nhiều nhất"></canvas></div>
        <p class="muted small">Số cuộc trò chuyện có nhắc đến sản phẩm.</p></div>
    </div>

    <h2>Phần B. Vận hành bot</h2>
    <div class="charts">
      <div class="panel"><h3>Lý do chuyển người</h3>
        ${op.handoff_reasons.length ? `<div class="chart-box"><canvas id="ch-reason" aria-label="Biểu đồ lý do chuyển người"></canvas></div>` : `<p class="muted">Không có cuộc nào chuyển nhân viên.</p>`}
      </div>
      <div class="panel"><h3>Số liệu kỹ thuật</h3>
        <dl class="kv">
          <dt>Chi phí AI trung bình mỗi khách</dt><dd><strong>${op.cost_vnd_per_customer === null ? "—" : fmtNum(op.cost_vnd_per_customer) + " đ"}</strong>
            <div class="muted small">Tỷ giá giả định 1 USD = ${fmtNum(m.usd_vnd)} đ</div></dd>
          <dt>Thời gian phản hồi p95</dt><dd><strong>${fmtSec(op.response_time_p95_ms)}</strong>
            <div class="muted small">95% lượt trả lời bắt đầu nhanh hơn mức này</div></dd>
          <dt>Tổng số tin</dt><dd><strong>${fmtNum(op.total_user_messages)}</strong>
            <div class="muted small">Chỉ đếm tin của khách</div></dd>
        </dl>
      </div>
      <div class="panel wide"><h3>Câu hỏi bot chưa trả lời được</h3>
        ${op.unanswered.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Câu hỏi</th><th class="num">Số lần</th><th>Lần gần nhất</th></tr></thead>
          <tbody>${op.unanswered.map((u) => `<tr><td>${esc(u.question)}</td><td class="num">${fmtNum(u.count)}</td><td>${fmtDateTime(u.last_at)}</td></tr>`).join("")}</tbody>
        </table></div>
        <p class="muted small">Gộp các câu giống nhau (không phân biệt hoa thường, bỏ dấu câu); hiện 20 nhóm nhiều nhất.</p>` : `<p class="muted">Không có câu nào.</p>`}
      </div>
    </div>`;

  // Khách theo ngày: cột chồng tự giải quyết / chuyển nhân viên
  charts.push(
    new Chart($("#ch-daily"), {
      type: "bar",
      data: {
        labels: m.charts.daily.map((d) => fmtDayShort(d.date)),
        datasets: [
          { label: "Bot tự giải quyết", data: m.charts.daily.map((d) => d.self_resolved), backgroundColor: C1, borderColor: "#fff", borderWidth: { top: 2 }, borderSkipped: "bottom" },
          { label: "Chuyển nhân viên", data: m.charts.daily.map((d) => d.handed_off), backgroundColor: C2, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: "bottom" },
        ],
      },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", align: "start", labels: { boxWidth: 12, boxHeight: 12 } },
          tooltip: {
            callbacks: {
              title: (items) => fmtDay(m.charts.daily[items[0].dataIndex].date),
              label: (ctx) => `${ctx.dataset.label}: ${nf.format(ctx.parsed.y)}`,
              footer: (items) => `Tổng: ${nf.format(items.reduce((s, i) => s + i.parsed.y, 0))}`,
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0, callback: (v) => nf.format(v) }, grid: { color: "#eef0f2" } },
        },
      },
    })
  );
  barChart($("#ch-cat"), m.charts.categories.map((x) => label(CATEGORY, x.category)), m.charts.categories.map((x) => x.sessions), "Số cuộc");
  barChart($("#ch-prod"), m.charts.top_products.map((x) => x.name.replace(/^TPBVSK\s+/, "")), m.charts.top_products.map((x) => x.sessions), "Số cuộc");
  if (op.handoff_reasons.length) {
    barChart($("#ch-reason"), op.handoff_reasons.map((x) => label(REASON, x.reason)), op.handoff_reasons.map((x) => x.sessions), "Số cuộc");
  }
}

// ---------- Hội thoại: danh sách ----------
const PAGE_SIZE = 50;
function sentimentTag(s) {
  const cls = s === "tieu_cuc" ? "bad" : s === "tich_cuc" ? "ok" : "";
  return `<span class="tag ${cls}">${esc(label(SENTIMENT, s))}</span>`;
}
async function renderConversations() {
  renderToolbar(true);
  view().innerHTML = `<div class="empty">Đang tải hội thoại…</div>`;
  const d = await api(`/api/admin/conversations?${rangeQuery()}&page=${state.page}&page_size=${PAGE_SIZE}`);
  destroyCharts();
  const pages = Math.max(1, Math.ceil(d.total / d.page_size));
  if (d.total === 0) {
    view().innerHTML = `<h1>Hội thoại</h1>` + (state.mode === "real"
      ? `<div class="empty"><h3>Chưa có cuộc trò chuyện thật nào trong khoảng thời gian này</h3>
         <p>Hãy <a href="/">chat thử với trợ lý</a> rồi quay lại đây để xem cuộc trò chuyện được ghi nhận thế nào.</p></div>`
      : `<div class="empty">Không có cuộc trò chuyện mô phỏng nào trong khoảng thời gian này.</div>`);
    return;
  }
  view().innerHTML = `
    <h1>Hội thoại</h1>
    <p class="muted small">Chỉ xem. ${fmtNum(d.total)} cuộc trò chuyện, mới nhất ở trên. Bấm vào một dòng để xem chi tiết.
      Trả lời khách trực tiếp từ đây: Giai đoạn 2.</p>
    <div class="panel table-wrap"><table>
      <thead><tr><th>Thời điểm</th><th class="num">Số tin</th><th>Chủ đề chính</th><th>Chuyển người</th><th>Cảm xúc</th><th>Ý định mua</th></tr></thead>
      <tbody>${d.items.map((r) => `
        <tr class="clickable" data-id="${esc(r.id)}" tabindex="0">
          <td><a href="#conversations/${encodeURIComponent(r.id)}">${fmtDateTime(r.started_at)}</a></td>
          <td class="num">${fmtNum(r.user_messages)}</td>
          <td>${esc(label(CATEGORY, r.main_category))}</td>
          <td>${r.handed_off ? `<span class="tag warn">Có · ${esc(label(REASON, r.handoff_reason))}</span>` : "Không"}</td>
          <td>${sentimentTag(r.sentiment)}</td>
          <td>${r.purchase_intent ? "Có" : "Không"}</td>
        </tr>`).join("")}</tbody>
    </table></div>
    ${pages > 1 ? `<div class="pager">
      <button type="button" class="btn" id="prev" ${d.page <= 1 ? "disabled" : ""}>← Trang trước</button>
      <span class="muted small">Trang ${fmtNum(d.page)} / ${fmtNum(pages)}</span>
      <button type="button" class="btn" id="next" ${d.page >= pages ? "disabled" : ""}>Trang sau →</button>
    </div>` : ""}`;
  view().querySelectorAll("tr.clickable").forEach((tr) => {
    const open = () => (location.hash = `#conversations/${encodeURIComponent(tr.dataset.id)}`);
    tr.addEventListener("click", (e) => { if (!e.target.closest("a")) open(); });
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  if (pages > 1) {
    $("#prev").addEventListener("click", () => { state.page--; route(); });
    $("#next").addEventListener("click", () => { state.page++; route(); });
  }
}

// ---------- Hội thoại: chi tiết ----------
async function loadKnowledge() {
  if (!state.knowledge) state.knowledge = await api("/api/admin/knowledge");
  return state.knowledge;
}
function refName(id) {
  const k = state.knowledge;
  const p = k?.products.find((x) => x.id === id);
  if (p) return p.name;
  return k?.policies.find((x) => x.id === id)?.title ?? id;
}
function eventText(e) {
  const d = e.data ?? {};
  let extra = "";
  if (d.product_id) extra = refName(d.product_id);
  else if (d.source_id) extra = refName(d.source_id);
  else if (d.text) extra = `“${d.text}”`;
  else if (d.title) extra = d.title;
  else if (d.reason) extra = label(REASON, d.reason);
  return `${esc(label(EVENT, e.type))}${extra ? ": " + esc(extra) : ""} · ${tf.format(new Date(e.created_at))}`;
}
function links(refs) {
  return refs.length
    ? refs.map((r) => `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title)}</a>`).join(", ")
    : "—";
}
async function renderDetail(id) {
  renderToolbar(false);
  destroyCharts();
  view().innerHTML = `<div class="empty">Đang tải hội thoại…</div>`;
  let d;
  try {
    [d] = await Promise.all([api(`/api/admin/conversations/${encodeURIComponent(id)}`), loadKnowledge()]);
  } catch (err) {
    if (err.status === 404) {
      view().innerHTML = `<p><a href="#conversations">← Danh sách hội thoại</a></p><div class="empty">Không tìm thấy cuộc trò chuyện này.</div>`;
      return;
    }
    throw err;
  }
  const s = d.session;
  view().innerHTML = `
    <p><a href="#conversations">← Danh sách hội thoại</a></p>
    <h1>Chi tiết cuộc trò chuyện</h1>
    <div class="detail-head">
      <span class="tag ${s.is_simulated ? "warn" : "ok"}">${s.is_simulated ? "Mô phỏng" : "Dữ liệu thật"}</span>
      <span class="tag">Bắt đầu ${fmtDateTime(s.started_at)}</span>
      <span class="tag">${s.handed_off ? "Đã chuyển nhân viên · " + esc(label(REASON, s.handoff_reason)) : "Bot tự giải quyết"}</span>
      <span class="tag">${s.purchase_intent ? "Có ý định mua" : "Không có ý định mua"}</span>
      ${s.has_negative ? `<span class="tag bad">Có lượt khách tiêu cực</span>` : ""}
    </div>
    ${s.is_simulated ? `<div class="banner">Hội thoại mô phỏng: câu hỏi soạn sẵn, câu trả lời do bot thật tạo ra.</div>` : ""}
    <p class="muted small">Nội dung đã che thông tin định danh (số điện thoại, email, dãy số dài, tên, địa chỉ) trước khi lưu.</p>
    <div class="timeline">${d.timeline.map((t) => {
      if (t.kind === "event") return `<div class="event">${eventText(t)}</div>`;
      const time = tf.format(new Date(t.created_at));
      if (t.role === "user") {
        return `<div class="msg user"><div class="meta">Khách · ${time}</div>${esc(t.content)}</div>`;
      }
      const n = t.note;
      return `<div class="msg assistant"><div class="meta">Bot · ${time}${t.tech?.ttft_ms != null ? ` · bắt đầu trả lời sau ${fmtSec(t.tech.ttft_ms)}` : ""}</div>${
        t.content ? richText(t.content) : `<span class="empty-text">(Chưa có nội dung câu trả lời)</span>`}
        ${n.disclaimer ? `<p class="disclaimer">${DISCLAIMER}</p>` : ""}
        <dl class="fields">
          <dt>Loại câu hỏi</dt><dd>${esc(label(CATEGORY, n.category))}</dd>
          <dt>Nguồn đã dùng</dt><dd>${links(n.sources)}</dd>
          ${n.products.length ? `<dt>Sản phẩm</dt><dd>${links(n.products)}</dd>` : ""}
          <dt>Chuyển người</dt><dd>${n.needs_handoff ? `Có · ${esc(label(REASON, n.handoff_reason))}${n.handoff_summary ? `<div class="muted small">Tóm tắt cho nhân viên: ${esc(n.handoff_summary)}</div>` : ""}` : "Không"}</dd>
          <dt>Cảm xúc của khách</dt><dd>${sentimentTag(n.sentiment)}</dd>
          ${n.answered === false ? `<dt>Trả lời được</dt><dd><span class="tag warn">Chưa trả lời được</span></dd>` : ""}
          ${n.note_missing ? `<dt>Phiếu ghi chú</dt><dd><span class="tag warn">Bot không điền phiếu, dùng giá trị mặc định</span></dd>` : ""}
        </dl></div>`;
    }).join("")}</div>`;
}

// ---------- Kho kiến thức (Should, chỉ xem) ----------
async function renderKnowledge() {
  renderToolbar(false);
  destroyCharts();
  view().innerHTML = `<div class="empty">Đang tải…</div>`;
  const k = await loadKnowledge();
  const reviewed = k.products.filter((p) => p.reviewed).length;
  view().innerHTML = `
    <h1>Kho kiến thức</h1>
    <p class="muted">Bot chỉ trả lời dựa trên nội dung sản phẩm và chính sách dưới đây. Chỉ xem.</p>
    <h2>Sản phẩm (${fmtNum(k.products.length)}, đã rà soát ${fmtNum(reviewed)})</h2>
    <div class="panel table-wrap"><table>
      <thead><tr><th>Tên</th><th>Chuyên mục</th><th class="num">Giá tham khảo</th><th>Tình trạng</th><th>Ngày thu thập</th><th>Rà soát</th></tr></thead>
      <tbody>${k.products.map((p) => `<tr>
        <td><a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.name)}</a></td>
        <td>${esc(p.categories.join(", "))}</td>
        <td class="num">${esc(p.price_text ?? "—")}</td>
        <td>${p.in_stock ? "Còn hàng" : `<span class="tag warn">Tạm hết hàng</span>`}</td>
        <td>${fmtDay(p.collected_at)}</td>
        <td>${p.reviewed ? `<span class="tag ok">Đã rà soát</span>` : `<span class="tag warn">Chưa</span>`}</td>
      </tr>`).join("")}</tbody>
    </table></div>
    <h2>Trang chính sách (${fmtNum(k.policies.length)})</h2>
    <div class="panel table-wrap"><table>
      <thead><tr><th>Tiêu đề</th><th>Ngày thu thập</th></tr></thead>
      <tbody>${k.policies.map((p) => `<tr>
        <td><a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.title)}</a></td><td>${fmtDay(p.collected_at)}</td>
      </tr>`).join("")}</tbody>
    </table></div>
    <div class="note"><strong>Giai đoạn 2:</strong> thêm, sửa dữ liệu trực tiếp; tự cập nhật khi website thay đổi.</div>`;
}

// ---------- Cài đặt ----------
async function renderSettings() {
  renderToolbar(false);
  destroyCharts();
  view().innerHTML = `<div class="empty">Đang tải…</div>`;
  const [s, cfg] = await Promise.all([
    api("/api/admin/settings"),
    // Lời chào, câu gợi ý: một nguồn duy nhất là cấu hình của khung chat.
    fetch("/api/config").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  state.settings = s;
  const l = s.limits;
  view().innerHTML = `
    <h1>Cài đặt</h1>
    <div class="settings-grid">
      <div class="panel">
        <div class="setting">
          <div class="desc">
            <h3>Bật/tắt bot</h3>
            <p>Trạng thái: <span class="pill ${s.bot_enabled ? "on" : "off"}">${s.bot_enabled ? "Bot đang bật" : "Bot đang tắt"}</span></p>
            <p class="muted small">Khi tắt, khung chat báo khách bot tạm nghỉ và đưa kênh liên hệ nhân viên.
              ${s.bot_enabled_updated_at ? `Đổi lần cuối: ${fmtDateTime(s.bot_enabled_updated_at)}.` : ""}</p>
          </div>
          <button type="button" class="btn ${s.bot_enabled ? "" : "primary"}" id="toggle-bot">${s.bot_enabled ? "Tắt bot" : "Bật bot"}</button>
        </div>
        <div id="confirm-off" class="note" hidden>
          <p><strong>Tắt bot?</strong> Khách đang vào trang sẽ không chat được với bot cho đến khi bật lại.</p>
          <button type="button" class="btn danger" id="confirm-yes">Xác nhận tắt</button>
          <button type="button" class="btn" id="confirm-no">Hủy</button>
        </div>
        <p id="toggle-error" class="error" role="alert"></p>
      </div>

      <div class="panel"><h3>Model đang dùng</h3><p><code>${esc(s.model)}</code></p><p class="muted small">Chỉ hiển thị.</p></div>

      <div class="panel"><h3>Giới hạn chống spam</h3>
        <dl class="kv">
          <dt>Độ dài một tin</dt><dd>${fmtNum(l.max_chars)} ký tự</dd>
          <dt>Tần suất</dt><dd>${fmtNum(l.rate_per_min)} tin mỗi phút mỗi phiên</dd>
          <dt>Mỗi phiên</dt><dd>${fmtNum(l.max_per_session)} tin</dd>
          <dt>Mỗi địa chỉ IP</dt><dd>${fmtNum(l.max_per_ip_day)} tin mỗi ngày</dd>
          <dt>Phiên hết hạn</dt><dd>sau ${fmtNum(l.session_idle_min)} phút không hoạt động</dd>
        </dl><p class="muted small">Chỉ hiển thị.</p></div>

      <div class="panel"><h3>Kênh liên hệ nhân viên</h3>
        <dl class="kv">
          <dt>Zalo</dt><dd><a href="${esc(safeUrl(s.contacts.zalo))}" target="_blank" rel="noopener">${esc(s.contacts.zalo)}</a></dd>
          <dt>Messenger</dt><dd><a href="${esc(safeUrl(s.contacts.messenger))}" target="_blank" rel="noopener">${esc(s.contacts.messenger)}</a></dd>
          <dt>Hotline</dt><dd>${esc(s.contacts.hotline)}</dd>
        </dl><p class="muted small">Chỉ hiển thị.</p></div>

      <div class="panel"><h3>Lời chào và câu hỏi gợi ý</h3>
        ${cfg ? `<dl class="kv">
          <dt>Lời chào</dt><dd>${esc(cfg.greeting)}</dd>
          <dt>Câu gợi ý</dt><dd>${(cfg.suggestions ?? []).map((q) => `<div>• ${esc(q)}</div>`).join("") || "—"}</dd>
          ${cfg.notice ? `<dt>Dòng thông báo</dt><dd>${esc(cfg.notice)}</dd>` : ""}
        </dl>` : `<p class="muted">Chưa đọc được cấu hình khung chat (<code>/api/config</code>).</p>`}
        <p class="muted small">Chỉ hiển thị.</p>
        <span class="phase2">Giai đoạn 2: marketing tự sửa theo chiến dịch.</span></div>

      <div class="note"><strong>Giai đoạn 2:</strong>
        <ul>
          <li>Giờ làm việc của nhân viên, để báo khách khi hỏi ngoài giờ.</li>
          <li>Tính năng "Để lại số, nhân viên gọi lại", có xin khách đồng ý.</li>
        </ul></div>
    </div>`;

  const setBot = async (enabled) => {
    $("#toggle-error").textContent = "";
    try {
      state.settings = await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ bot_enabled: enabled }) });
      renderSettings().catch(showError);
    } catch (err) {
      if (!(err instanceof Unauthorized)) $("#toggle-error").textContent = "Không lưu được. Thử lại.";
    }
  };
  $("#toggle-bot").addEventListener("click", () => {
    if (s.bot_enabled) $("#confirm-off").hidden = false; // hỏi xác nhận khi tắt
    else setBot(true);
  });
  $("#confirm-yes").addEventListener("click", () => setBot(false));
  $("#confirm-no").addEventListener("click", () => ($("#confirm-off").hidden = true));
}

// ---------- Điều hướng ----------
async function route() {
  const hash = location.hash.replace(/^#/, "") || "overview";
  const [page, id] = hash.split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === page));
  try {
    if (page === "conversations" && id) await renderDetail(decodeURIComponent(id));
    else if (page === "conversations") await renderConversations();
    else if (page === "knowledge") await renderKnowledge();
    else if (page === "settings") await renderSettings();
    else await renderOverview();
  } catch (err) {
    showError(err);
  }
}
window.addEventListener("hashchange", () => {
  if (!$("#app").hidden) route();
});

async function start() {
  try {
    state.settings = await api("/api/admin/settings"); // 401 thì hiện màn hình đăng nhập
  } catch (err) {
    if (!(err instanceof Unauthorized)) showError(err);
    return;
  }
  if (state.preset !== "custom") applyPreset(Number(state.preset)); // đã biết ngày cuối có dữ liệu mô phỏng
  $("#login").hidden = true;
  $("#app").hidden = false;
  await route();
}
start();
