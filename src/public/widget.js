// Widget chat (thiết kế: docs/04-basic-design.md; API: /api/config và /api/chat).
// JS thuần, không thư viện. Mọi chữ từ máy chủ được đưa vào bằng textContent, không chèn HTML thô.
(function () {
  "use strict";

  var SESSION_KEY = "dh_session";
  var NOTICE_KEY = "dh_notice_closed"; // khách đã tắt dòng nhắc "không nhập thông tin cá nhân"
  // Phiên trên máy chủ hết hạn sau 30 phút không hoạt động (SESSION_IDLE_MIN); quá hạn thì không dùng lại mã cũ.
  var SESSION_IDLE_MS = 30 * 60 * 1000;
  var NETWORK_MESSAGE = "Không kết nối được tới trợ lý. Anh/chị kiểm tra kết nối mạng rồi gửi lại giúp em ạ.";
  var DISCLAIMER = "Lưu ý: Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.";
  // Bản chép của TAIL_RE trong src/shared/disclaimer.ts: sửa thì sửa cả hai.
  var DISCLAIMER_TAIL_RE = /(\n\s*\n|\n)[ \t*_]*(?:(?:lưu ý|ghi chú):?\s*)?[^\n.;]{0,60}không phải là thuốc[^\n.]{0,80}(?:\.|$)[ \t]*([^\n]*)$/i;
  var HANDOFF_LEAD = "Anh/chị có thể trao đổi trực tiếp với nhân viên tư vấn qua:";

  var config = null;
  var busy = false;
  var pendingEvents = []; // sự kiện xảy ra khi chưa có mã phiên; gửi khi máy chủ cấp phiên

  // ---------- Tiện ích ----------

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "text") node.textContent = v;
        else if (k === "className") node.className = v;
        else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (s && s.id && Date.now() - s.at < SESSION_IDLE_MS) return s.id;
    } catch (e) { /* trình duyệt chặn bộ nhớ: dùng phiên mới */ }
    return null;
  }
  function saveSession(id) {
    sessionId = id;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ id: id, at: Date.now() })); } catch (e) { /* bỏ qua */ }
  }
  var sessionId = loadSession();
  var screenTurns = 0; // số câu trả lời đã hiện trong lần mở trang này

  /** Ghi hành động của khách; không chờ, không chặn giao diện, lỗi thì bỏ qua. */
  function logEvent(type, data, messageId) {
    var ev = { type: type };
    if (messageId) ev.message_id = messageId;
    if (data) ev.data = data;
    if (!sessionId) { pendingEvents.push(ev); return; }
    postEvent(ev);
  }
  function postEvent(ev) {
    var body = { session_id: sessionId, type: ev.type };
    if (ev.message_id) body.message_id = ev.message_id;
    if (ev.data) body.data = ev.data;
    try {
      fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(function () {});
    } catch (e) { /* bỏ qua */ }
  }
  function flushEvents() {
    var list = pendingEvents;
    pendingEvents = [];
    list.forEach(postEvent);
  }

  /** Hiển thị chữ an toàn: **đậm**, xuống dòng, gạch đầu dòng, danh sách số. Không biến chữ thành link. */
  function renderText(container, text) {
    container.textContent = "";
    var lines = text.replace(/\r/g, "").split("\n");
    var para = null;
    var list = null;
    function inline(target, s) {
      s.split(/(\*\*[^*\n]+\*\*)/).forEach(function (part) {
        if (/^\*\*[^*\n]+\*\*$/.test(part)) target.appendChild(el("strong", { text: part.slice(2, -2) }));
        else if (part) target.appendChild(document.createTextNode(part));
      });
    }
    lines.forEach(function (line) {
      var bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
      var numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
      if (bullet || numbered) {
        var kind = bullet ? "ul" : "ol";
        if (!list || list.tagName.toLowerCase() !== kind) {
          list = el(kind);
          if (numbered && numbered[1] !== "1") list.setAttribute("start", numbered[1]);
          container.appendChild(list);
        }
        var li = el("li");
        inline(li, bullet ? bullet[1] : numbered[2]);
        list.appendChild(li);
        para = null;
        return;
      }
      list = null;
      if (!line.trim()) { para = null; return; }
      if (para) para.appendChild(el("br"));
      else { para = el("p"); container.appendChild(para); }
      inline(para, line.replace(/^#+\s+/, ""));
    });
  }

  // ---------- Khung giao diện ----------

  var root = el("div", { className: "dh-root" });
  var live = el("div", { className: "dh-sr", "aria-live": "polite", "aria-atomic": "true" });
  var launcher = el("button", {
    className: "dh-launcher", type: "button", "aria-label": "Mở khung chat với trợ lý tư vấn",
    onclick: function () { setOpen(true); },
  });
  launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';

  var staffBtn = el("button", {
    className: "dh-staff", type: "button", text: "Gặp nhân viên",
    onclick: function () { openHandoff({ source: "button" }); },
  });
  var closeBtn = el("button", {
    className: "dh-close", type: "button", "aria-label": "Thu nhỏ khung chat", text: "×",
    onclick: function () { setOpen(false); },
  });
  var header = el("div", { className: "dh-header" }, [
    el("div", { className: "dh-title" }, [
      el("strong", { id: "dh-title", text: "Trợ lý tư vấn" }),
      el("span", { text: "Bản demo" }),
    ]),
    staffBtn,
    closeBtn,
  ]);
  var noticeText = el("span");
  var notice = el("div", { className: "dh-notice", hidden: true }, [
    noticeText,
    el("button", {
      className: "dh-notice-close", type: "button", "aria-label": "Ẩn dòng nhắc", text: "×",
      onclick: function () {
        notice.hidden = true;
        try { localStorage.setItem(NOTICE_KEY, "1"); } catch (e) { /* bỏ qua */ }
      },
    }),
  ]);
  function noticeClosed() {
    try { return localStorage.getItem(NOTICE_KEY) === "1"; } catch (e) { return false; }
  }
  var log = el("div", { className: "dh-log", role: "log", "aria-label": "Nội dung trò chuyện", tabindex: "0" });

  var input = el("textarea", {
    className: "dh-input", rows: "1", "aria-label": "Nhập câu hỏi", "aria-describedby": "dh-counter dh-hint",
    placeholder: "Nhập câu hỏi…",
  });
  var sendBtn = el("button", { className: "dh-send", type: "submit", text: "Gửi" });
  var counter = el("span", { id: "dh-counter" });
  var hint = el("span", { id: "dh-hint", text: "Enter để gửi · Shift+Enter xuống dòng" });
  var composer = el("form", { className: "dh-composer" }, [
    el("div", { className: "dh-input-row" }, [input, sendBtn]),
    el("div", { className: "dh-meta" }, [hint, counter]),
  ]);

  var panel = el("section", { className: "dh-panel", role: "dialog", "aria-labelledby": "dh-title" }, [
    header, notice, log, composer,
  ]);
  root.appendChild(launcher);
  root.appendChild(panel);
  root.appendChild(live);

  function isMobile() { return window.matchMedia("(max-width: 639px)").matches; }

  function setOpen(open) {
    root.classList.toggle("dh-open", open);
    panel.setAttribute("aria-modal", open && isMobile() ? "true" : "false");
    if (open) {
      if (!input.disabled && composer.isConnected) input.focus();
      else closeBtn.focus();
    } else {
      launcher.focus();
    }
  }

  function scrollToEnd() { log.scrollTop = log.scrollHeight; }
  function nearBottom() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
  function announce(text) { live.textContent = ""; setTimeout(function () { live.textContent = text; }, 50); }

  // ---------- Ô nhập ----------

  function maxChars() { return (config && config.limits && config.limits.max_chars) || 500; }

  function updateComposer() {
    var len = input.value.length;
    counter.textContent = len + "/" + maxChars();
    counter.className = len > maxChars() ? "dh-over" : "";
    hint.textContent = len > maxChars()
      ? "Tin nhắn dài quá " + maxChars() + " ký tự, anh/chị rút gọn giúp em ạ."
      : "Enter để gửi · Shift+Enter xuống dòng";
    hint.className = len > maxChars() ? "dh-over" : "";
    sendBtn.disabled = busy || !input.value.trim();
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight + 2, 140) + "px";
  }

  input.addEventListener("input", updateComposer);
  input.addEventListener("keydown", function (e) {
    // isComposing: đang gõ dấu tiếng Việt bằng bộ gõ, Enter lúc đó không phải là gửi.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  composer.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
  panel.addEventListener("keydown", function (e) {
    if (e.key === "Escape") setOpen(false);
  });

  function submit() {
    if (busy) return;
    var text = input.value;
    if (!text.trim()) return;
    if (text.trim().length > maxChars()) {
      addSystem("Tin nhắn dài quá " + maxChars() + " ký tự. Anh/chị vui lòng rút gọn câu hỏi giúp em ạ.", true);
      return;
    }
    send(text.trim());
  }

  function setBusy(b) {
    busy = b;
    log.setAttribute("aria-busy", b ? "true" : "false");
    Array.prototype.forEach.call(log.querySelectorAll(".dh-suggestion"), function (s) { s.disabled = b; });
    updateComposer();
  }

  // ---------- Tin nhắn ----------

  function addUser(text) {
    log.appendChild(el("div", { className: "dh-msg dh-user", text: text }));
    scrollToEnd();
  }

  function addSystem(text, warn) {
    var node = el("div", { className: "dh-msg dh-system" + (warn ? " dh-warn" : ""), text: text });
    log.appendChild(node);
    scrollToEnd();
    announce(text);
    return node;
  }

  function addBot(text) {
    var bubble = el("div", { className: "dh-msg dh-bot" });
    var body = el("div");
    bubble.appendChild(body);
    if (text) renderText(body, text);
    log.appendChild(bubble);
    scrollToEnd();
    return { bubble: bubble, body: body };
  }

  // Biểu tượng nút liên hệ: hình vẽ đơn giản, không dùng logo tải từ ngoài.
  var ICONS = {
    zalo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.8 2 11.5c0 2.6 1.4 4.9 3.6 6.5L5 21l3.4-1.7c1.1.3 2.3.5 3.6.5 5.5 0 10-3.8 10-8.5S17.5 3 12 3z"/><text x="12" y="13.6" text-anchor="middle" font-size="6.2" font-weight="700" font-family="system-ui,sans-serif" fill="#0068ff">Zalo</text></svg>',
    messenger: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5C6.6 2.5 2.5 6.4 2.5 11.4c0 2.7 1.2 5 3.2 6.6V21.5l3-1.6c1 .3 2.1.4 3.3.4 5.4 0 9.5-3.9 9.5-8.9S17.4 2.5 12 2.5z"/><path fill="#7b3fe4" d="M6.6 14.2l3-4.7 2.6 2 3.2-2-3 4.7-2.6-2z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/></svg>',
  };

  /** Nút liên hệ gọn trên một hàng: Zalo, Messenger dạng biểu tượng, hotline chỉ hiện số. */
  function contactButtons(source, messageId) {
    var c = (config && config.contacts) || {};
    function link(cls, label, href, type, blank, icon, text) {
      var a = el("a", {
        className: "dh-contact dh-contact-" + cls, href: href,
        target: blank ? "_blank" : null, rel: blank ? "noopener noreferrer" : null,
        "aria-label": blank ? label + " (mở trang mới)" : label, title: label,
        onclick: function () { logEvent(type, { source: source }, messageId); },
      });
      a.innerHTML = ICONS[icon];
      if (text) a.appendChild(el("span", { text: text }));
      return a;
    }
    var items = [];
    if (c.zalo) items.push(link("zalo", "Zalo", c.zalo, "handoff_zalo", true, "zalo"));
    if (c.messenger) items.push(link("messenger", "Messenger", c.messenger, "handoff_messenger", true, "messenger"));
    if (c.hotline) {
      items.push(link("hotline", "Gọi hotline " + c.hotline, "tel:" + String(c.hotline).replace(/[^\d+]/g, ""),
        "handoff_hotline", false, "phone", String(c.hotline)));
    }
    return el("div", { className: "dh-contacts" }, items);
  }

  /**
   * Màn hình chuyển người (mục 2.2), hiện ngay trong cuộc trò chuyện.
   * Dùng khi bot không nói câu mời trước đó: khách bấm "Gặp nhân viên", hết lượt tin, lỗi hệ thống.
   * opts: { source: "button" | "blocked" | "error", lead? }
   * Không có đoạn tóm tắt để khách sao chép; nhân viên xem lại cuộc trò chuyện trong trang quản trị.
   */
  function openHandoff(opts) {
    if (!root.classList.contains("dh-open")) setOpen(true);
    var lead = opts.lead || HANDOFF_LEAD;
    var card = el("div", { className: "dh-msg dh-system dh-handoff", role: "group", "aria-label": "Liên hệ nhân viên tư vấn" });
    card.appendChild(el("p", { text: lead }));
    card.appendChild(contactButtons(opts.source));
    log.appendChild(card);
    scrollToEnd();
    if (opts.source === "button") {
      logEvent("handoff_open", { source: "button" });
      announce(lead + " Zalo, Messenger, Hotline.");
      var first = card.querySelector("a");
      if (first) first.focus();
    }
    return card;
  }

  /** Ghi chú, link sản phẩm, "Xem chi tiết", "Đọc thêm", chuyển người (nếu có), 👍/👎 — chỉ hiện sau khi chữ chạy xong.
   *  note.show do Worker tính, đã bỏ những gì đã hiện ở lượt trước trong cuộc. */
  function renderNote(bot, note) {
    var extras = el("div", { className: "dh-extras" });
    var id = note.message_id;
    var show = note.show || {};
    // Ghi chú bắt buộc khi gợi ý, nêu công dụng sản phẩm; mỗi sản phẩm hiện một lần trong cuộc.
    if (show.disclaimer) {
      extras.appendChild(el("p", { className: "dh-disclaimer", text: DISCLAIMER }));
    }
    function linkRow(label, items, type, cls, titleOf) {
      if (!items || !items.length) return;
      extras.appendChild(el("div", { className: "dh-extras-label", text: label }));
      extras.appendChild(el("div", { className: "dh-chips" }, items.map(function (it) {
        return el("a", {
          className: "dh-chip" + (cls ? " " + cls : ""), href: it.url, target: "_blank", rel: "noopener noreferrer",
          text: titleOf(it), title: titleOf(it) + " (mở trang mới)",
          onclick: function () {
            var data = { url: it.url };
            if (it.id) data.id = it.id;
            logEvent(type, data, id);
          },
        });
      })));
    }
    // Link sản phẩm cũng là nguồn của thông tin sản phẩm; trang chính sách hiện ở "Xem chi tiết".
    linkRow("Xem sản phẩm", show.products, "click_product", "dh-chip-product", function (p) { return p.name; });
    linkRow("Xem chi tiết", show.details, "click_source", "", function (s) { return s.title; });
    linkRow("Đọc thêm", show.read_more, "click_read_more", "", function (r) { return r.title; });

    var up = el("button", { type: "button", "aria-label": "Câu trả lời hữu ích", "aria-pressed": "false", text: "👍" });
    var down = el("button", { type: "button", "aria-label": "Câu trả lời chưa hữu ích", "aria-pressed": "false", text: "👎" });
    var thanks = el("span");
    function vote(btn, type) {
      btn.setAttribute("aria-pressed", "true");
      up.disabled = true;
      down.disabled = true;
      thanks.textContent = "Cảm ơn anh/chị đã góp ý";
      announce(thanks.textContent);
      logEvent(type, null, id);
    }
    up.addEventListener("click", function () { vote(up, "feedback_up"); });
    down.addEventListener("click", function () { vote(down, "feedback_down"); });
    extras.appendChild(el("div", { className: "dh-feedback" }, [up, down, thanks]));
    bot.bubble.appendChild(extras);

    // Bot đã nói câu mời gặp nhân viên ("các nút bên dưới"): gắn hàng nút ngay dưới câu trả lời,
    // không mở thêm thẻ có câu dẫn lặp lại.
    if (note.handoff) {
      bot.bubble.insertBefore(el("div", { className: "dh-handoff-inline" }, [contactButtons("note", id)]), extras);
      var data = { source: "note" };
      if (note.handoff.reason) data.reason = note.handoff.reason;
      logEvent("handoff_open", data, id);
      scrollToEnd();
    }
  }

  // ---------- Gửi tin và đọc stream ----------

  /** Đọc text/event-stream từ fetch, gọi onEvent(tên, dữ liệu) cho từng sự kiện. */
  function readStream(res, onEvent) {
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buf = "";
    function handleBlock(block) {
      var name = "message";
      var data = [];
      block.split("\n").forEach(function (line) {
        if (line.indexOf("event:") === 0) name = line.slice(6).trim();
        else if (line.indexOf("data:") === 0) data.push(line.slice(5).replace(/^ /, ""));
      });
      if (!data.length) return;
      var parsed;
      try { parsed = JSON.parse(data.join("\n")); } catch (e) { return; }
      onEvent(name, parsed);
    }
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          if (buf.trim()) handleBlock(buf);
          return;
        }
        buf += decoder.decode(r.value, { stream: true }).replace(/\r\n/g, "\n");
        var idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          handleBlock(buf.slice(0, idx));
          buf = buf.slice(idx + 2);
        }
        return pump();
      });
    }
    return pump();
  }

  function send(text, fromSuggestion) {
    hideSuggestions();
    addUser(text);
    input.value = "";
    setBusy(true);

    if (!navigator.onLine) {
      networkFailed(null, text);
      return;
    }

    var bot = addBot("");
    var typing = el("span", { className: "dh-typing", role: "status", "aria-label": "Trợ lý đang trả lời" }, [
      el("i"), el("i"), el("i"),
    ]);
    bot.body.appendChild(typing);
    var answer = "";
    var finished = false;
    var outcome = null; // "answered" | "blocked" | "error"

    // screen_turns: số câu trả lời đang hiện trên màn hình, để Worker không bỏ ghi chú hoặc link mà khách không còn thấy.
    var body = { message: text, screen_turns: screenTurns };
    if (sessionId) body.session_id = sessionId;
    if (fromSuggestion) logEvent("click_suggestion", { text: text });

    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
    }).then(function (res) {
      if (!res.ok || !res.body) throw new Error("HTTP " + res.status);
      return readStream(res, function (name, data) {
        if (name === "session") {
          if (data.session_id) saveSession(data.session_id);
          flushEvents();
        } else if (name === "delta") {
          var stick = nearBottom();
          answer += data.text || "";
          renderText(bot.body, answer);
          if (stick) scrollToEnd();
        } else if (name === "blocked") {
          outcome = "blocked";
          bot.bubble.remove();
          handleBlocked(data);
        } else if (name === "note") {
          outcome = "answered";
          screenTurns++;
          if (data.disclaimer) {
            // Ghi chú đã hiện bên dưới: bỏ đoạn cuối nếu model tự chép lại câu cảnh báo (src/shared/disclaimer.ts).
            var trimmed = answer.trimEnd().replace(DISCLAIMER_TAIL_RE, function (m, sep, rest) {
              return rest.trim() ? sep + rest.trim() : "";
            }).trimEnd();
            if (trimmed !== answer) { answer = trimmed; renderText(bot.body, answer); }
          }
          renderNote(bot, data);
          scrollToEnd();
        } else if (name === "error") {
          outcome = "error";
          if (!answer) bot.bubble.remove();
          openHandoff({ source: "error", lead: data.message || "Xin lỗi, hệ thống đang gặp sự cố." });
          announce(data.message || "Xin lỗi, hệ thống đang gặp sự cố.");
        } else if (name === "done") {
          finished = true;
        }
      });
    }).then(function () {
      if (!finished) throw new Error("stream cut");
      if (outcome === "answered" || (outcome === null && answer)) announce("Trợ lý trả lời: " + answer);
      setBusy(false);
      // Điện thoại: không tự focus để bàn phím ảo không che câu trả lời.
      if (!isMobile()) input.focus();
    }).catch(function () {
      if (outcome === "blocked" || outcome === "error") { setBusy(false); return; }
      networkFailed(answer ? null : bot, text);
    });
  }

  function networkFailed(botToRemove, text) {
    if (botToRemove) botToRemove.bubble.remove();
    addSystem(NETWORK_MESSAGE, true);
    // Trả lại câu hỏi vào ô nhập để khách gửi lại không phải gõ lại.
    if (!input.value) input.value = text;
    setBusy(false);
  }

  function handleBlocked(data) {
    var reason = data.reason;
    var message = data.message || "";
    if (reason === "too_long") {
      addSystem(message, true);
      return;
    }
    if (reason === "bot_off") {
      showBotOff(message);
      return;
    }
    // Vượt tần suất / số tin: lời xin lỗi + nút liên hệ nhân viên.
    logEvent("rate_limited", { reason: reason });
    openHandoff({ source: "blocked", lead: message });
    announce(message);
  }

  // ---------- Lời chào, gợi ý, trạng thái đặc biệt ----------

  var suggestionsBox = null;
  function hideSuggestions() {
    if (suggestionsBox) { suggestionsBox.remove(); suggestionsBox = null; }
  }

  function showWelcome() {
    addBot(config.greeting);
    suggestionsBox = el("div", { className: "dh-suggestions", role: "group", "aria-label": "Câu hỏi gợi ý" },
      (config.suggestions || []).map(function (q) {
        return el("button", {
          className: "dh-suggestion", type: "button", text: q,
          onclick: function () { if (!busy) send(q, true); },
        });
      }));
    log.appendChild(suggestionsBox);
  }

  /** Bot đang tắt (mục 1.6): chỉ hiện lời nhắn và các nút liên hệ. */
  function showBotOff(message) {
    log.textContent = "";
    hideSuggestions();
    composer.remove();
    staffBtn.remove();
    var box = el("div", { className: "dh-msg dh-system dh-handoff" }, [
      el("p", { text: message || "Trợ lý đang tạm nghỉ. Anh/chị vui lòng liên hệ nhân viên tư vấn qua:" }),
      contactButtons("bot_off"),
    ]);
    log.appendChild(box);
    announce(box.firstChild.textContent);
    logEvent("bot_off_shown");
  }

  function showLoadError() {
    composer.remove();
    staffBtn.remove();
    log.appendChild(el("div", { className: "dh-msg dh-system dh-warn" }, [
      el("p", { text: "Không tải được trợ lý. Anh/chị kiểm tra kết nối mạng rồi tải lại trang giúp em ạ." }),
      el("button", { className: "dh-copy", type: "button", text: "Tải lại", onclick: function () { location.reload(); } }),
    ]));
  }

  // ---------- Khởi động ----------

  function start() {
    document.body.appendChild(root);
    updateComposer();
    // Máy tính: mở sẵn. Điện thoại: chỉ hiện nút tròn, bấm vào mới mở toàn màn hình.
    if (!isMobile()) root.classList.add("dh-open");
    fetch("/api/config")
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (cfg) {
        config = cfg;
        var title = "Trợ lý " + cfg.brand_name;
        root.querySelector("#dh-title").textContent = title;
        launcher.setAttribute("aria-label", "Mở khung chat với " + title);
        noticeText.textContent = cfg.notice || "";
        notice.hidden = !cfg.notice || noticeClosed();
        updateComposer();
        if (!cfg.bot_enabled) showBotOff();
        else showWelcome();
      })
      .catch(showLoadError);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
