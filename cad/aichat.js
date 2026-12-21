/* OSACAD — the AI chat beside the drawing: prompt in, description back, geometry revealed on the canvas.

   His idea: the model works in its own space and sends something back; it lands in the chat next to the drawing,
   and the app loads it so it looks like it is being drawn now.

   THE RULES THIS FILE KEEPS:
   · the model sends a description (plan/1), never a DXF — AiPlan.validate() is the gate, and a rejection draws
     nothing and says why in Arabic;
   · the reveal is the real geometry: the whole entity list exists before the first batch, so interrupting leaves a
     complete drawing, never a half one that measures short;
   · every failure ends in a sentence — no spinner that never stops, no silence;
   · the briefing version is written into the conversation, so a report can say which briefing produced a bad answer. */
(function () {
  "use strict";
  var SPLIT = "osacad_aichat_split";
  var log = [];   /* the conversation on this device: {who:"you"|"ai"|"sys", t:text} */

  function el(tag, css, txt) { var n = document.createElement(tag); if (css) n.style.cssText = css; if (txt != null) n.textContent = txt; return n; }
  function isPhone() { return Math.min(window.innerWidth, window.innerHeight) < 700; }
  function splitGet() { try { return parseFloat(localStorage.getItem(SPLIT) || "") || 0; } catch (e) { return 0; } }
  function splitSet(v) { try { localStorage.setItem(SPLIT, String(v)); } catch (e) { if (typeof __sw === "function") __sw(e); } }

  var panel = null, listEl = null, inpEl = null, stEl = null, stopBtn = null, busy = false;
  var wanted = false;   /* the user asked for the chat; it is only rendered while the drawing is the active screen */

  /* every other screen the app can open. The chat is not drawn behind a z-index on top of them: it is not rendered. */
  var SCREENS = ["setp", "aikeyp", "codesp", "sgp", "assistp", "dxfchk", "guidep", "guide", "lispp", "licp", "profp", "exportp", "updatep", "volp", "takeoffp", "boqp", "planp", "reportp", "errlogp", "plotp"];

  /* a screen counts only when it is really on screen: a fixed element has no offsetParent, and some screens sit in
     the DOM hidden by class or opacity, so neither display nor offsetParent is enough on its own */
  function shown(el) {
    if (!el) return false;
    try {
      if (el.checkVisibility) return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getBoundingClientRect().height > 40;
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    var st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.05) return false;
    return el.getBoundingClientRect().height > 40;
  }
  function otherScreenOpen() {
    for (var i = 0; i < SCREENS.length; i++) if (shown(document.getElementById(SCREENS[i]))) return SCREENS[i];
    try { if (shown(document.querySelector(".wiz"))) return "wiz"; } catch (e) { if (typeof __sw === "function") __sw(e); }
    return null;
  }

  function syncVisible() {
    if (!panel) return;
    if (!wanted) { panel.style.display = "none"; return; }
    if (otherScreenOpen()) { panel.style.display = "none"; return; }
    panel.style.display = "flex";
    layout();
  }

  function paint() {
    if (!listEl) return;
    listEl.textContent = "";
    log.forEach(function (m) {
      var d = el("div", "margin:6px 0;padding:8px 10px;border-radius:8px;font-size:13.5px;line-height:1.7;white-space:pre-wrap;direction:rtl;text-align:right");
      /* no solid plate behind the words: the drawing stays visible, the text keeps a shadow so it reads over lines */
      d.style.background = "transparent";
      d.style.textShadow = "0 1px 2px #000, 0 0 5px #000";
      if (m.who === "you") { d.style.color = "#dff1ff"; d.style.fontWeight = "600"; }
      else if (m.who === "ai") { d.style.color = "#f2f4f6"; }
      else { d.style.color = "#ffd479"; d.style.fontSize = "12px"; d.style.padding = "2px 4px"; }
      d.textContent = m.t;
      listEl.appendChild(d);
    });
    listEl.scrollTop = listEl.scrollHeight;
  }
  function say(who, t) { log.push({ who: who, t: String(t) }); paint(); }

  function status(t) {
    if (!stEl) return;
    stEl.textContent = t || "";
    stEl.style.display = t ? "block" : "none";
  }

  function layout() {
    if (!panel) return;
    var v = splitGet();
    if (isPhone()) {
      var h = v ? Math.round(window.innerHeight * Math.min(0.75, Math.max(0.25, v))) : Math.round(window.innerHeight * 0.46);
      panel.style.left = "0"; panel.style.right = "0"; panel.style.bottom = "0"; panel.style.top = "auto";
      panel.style.width = "auto"; panel.style.height = h + "px";
    } else {
      var w = v ? Math.round(window.innerWidth * Math.min(0.7, Math.max(0.25, v))) : Math.round(window.innerWidth * 0.4);
      panel.style.top = "0"; panel.style.bottom = "0"; panel.style.left = "0"; panel.style.right = "auto";
      panel.style.height = "auto"; panel.style.width = w + "px";
    }
  }

  function buildPanel() {
    if (panel) return;
    panel = el("div", "position:fixed;z-index:1000060;background:transparent;display:flex;flex-direction:column;direction:rtl");
    panel.id = "aichat";
    var hd = el("div", "display:flex;align-items:center;gap:8px;padding:6px 10px");
    var grip = el("div", "flex:0 0 46px;height:6px;border-radius:3px;background:rgba(200,210,220,.55);margin:0 auto;cursor:grab");
    grip.id = "aichat_grip";
    var ttl = el("div", "font-size:13px;font-weight:700;color:#fff;text-shadow:0 1px 2px #000,0 0 6px #000", "اكتب اللي عايزه بالعربي");
    var x = el("button", "min-height:34px;padding:0 10px;border-radius:8px;border:1px solid #667;background:rgba(20,22,26,.85);color:#eee", "قفل");
    x.id = "aichat_close"; x.onclick = function () { hide(); };
    hd.append(ttl, x);
    var gripRow = el("div", "padding:2px 0");
    gripRow.appendChild(grip);
    listEl = el("div", "flex:1;overflow:auto;padding:8px 10px;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch");
    listEl.id = "aichat_list";
    stEl = el("div", "display:none;font-size:12.5px;color:#c9b06a;padding:4px 10px");
    stEl.id = "aichat_status";
    var row = el("div", "display:flex;gap:6px;padding:8px;background:#0d1013;border-top:1px solid #2a2f36");
    inpEl = document.createElement("input");
    inpEl.id = "aichat_in"; inpEl.type = "text"; inpEl.placeholder = "مثال: اعمل شقة 12×9 فيها 3 غرف وحمام";
    inpEl.style.cssText = "flex:1;min-height:44px;padding:8px 10px;font-size:15px;background:#000;color:#eee;border:1px solid #555;border-radius:8px;direction:rtl";
    var send = el("button", "min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #2c6b45;background:#16321f;color:#d6f5e3;font-weight:700", "ابعت");
    send.id = "aichat_send"; send.onclick = function () { onSend(); };
    stopBtn = el("button", "display:none;min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #6b2c2c;background:#2a1414;color:#ffb4b4", "وقّف");
    stopBtn.id = "aichat_stop"; stopBtn.onclick = function () { try { AiPlan.stopReveal(); } catch (e) { if (typeof __sw === "function") __sw(e); } status("وقف العرض — الرسمة بتكتمل."); };
    row.append(inpEl, send, stopBtn);
    var collapse = el("button", "min-height:34px;padding:0 10px;border-radius:8px;border:1px solid #667;background:rgba(20,22,26,.85);color:#eee", "—");
    collapse.id = "aichat_collapse";
    collapse.onclick = function () { setCollapsed(!collapsed); };
    hd.insertBefore(collapse, x);
    panel.append(hd, gripRow, listEl, stEl, row);
    panel.addEventListener("pointerdown", function (e) { e.stopPropagation(); }, true);
    panel.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });
    panel.addEventListener("touchmove", function (e) { e.stopPropagation(); }, { passive: true });
    document.body.appendChild(panel);

    /* drag: vertical on a phone, horizontal on a tablet */
    var drag = null;
    grip.addEventListener("pointerdown", function (e) {
      drag = { y: e.clientY, x: e.clientX, v: splitGet() || (isPhone() ? 0.46 : 0.4) };
      try { grip.setPointerCapture(e.pointerId); } catch (er) { if (typeof __sw === "function") __sw(er); }
      e.preventDefault();
    });
    grip.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var v;
      if (isPhone()) v = drag.v + (drag.y - e.clientY) / window.innerHeight;
      else v = drag.v + (e.clientX - drag.x) / window.innerWidth;
      v = Math.min(0.75, Math.max(0.25, v));
      splitSet(v); layout();
    });
    grip.addEventListener("pointerup", function () { drag = null; });
    layout();
  }

  var collapsed = false;
  function setCollapsed(v) {
    collapsed = !!v;
    if (!panel) return;
    var body = [document.getElementById("aichat_list"), document.getElementById("aichat_status"), panel.lastChild, document.getElementById("aichat_grip") ? document.getElementById("aichat_grip").parentNode : null];
    body.forEach(function (n) { if (n && n.style) n.style.display = collapsed ? "none" : ""; });
    if (collapsed) { panel.style.height = "44px"; panel.style.width = "auto"; panel.style.left = "0"; panel.style.right = "0"; panel.style.bottom = "0"; panel.style.top = "auto"; }
    else layout();
    try { var b = document.getElementById("aichat_collapse"); if (b) b.textContent = collapsed ? "+" : "—"; } catch (e) { if (typeof __sw === "function") __sw(e); }
  }
  window.__aiChatCollapse = setCollapsed;

  function show() {
    wanted = true;
    /* the chat owns the bottom of the screen while it is open: the command popup closes and the bottom trays step
       aside, so nothing else is drawn under the words he is reading */
    try { if (window.closePop) closePop(); } catch (e) { if (typeof __sw === "function") __sw(e); }
    ["dock", "tray", "lispchips", "botwrap", "tourcard", "tourring"].forEach(function (id) {
      var e = document.getElementById(id);
      if (e && e.style.display !== "none") { e.dataset.aichatHidden = "1"; e.style.display = "none"; }
    });
    buildPanel();
    syncVisible();
    paint();
    if (!log.length) say("sys", "اكتب طلبك بالعربي. اللي هيترسم بيتعرض على الرسمة، ولو الوصف مش مظبوط مش هيترسم حاجة وهقولك السبب.");
    say("sys", "التطبيق بيبعت تعليماته بنفسه عشان يفهم طلبك، مش بيسألك.");
    try { inpEl.focus(); } catch (e) { if (typeof __sw === "function") __sw(e); }
  }
  function hide() {
    wanted = false;
    if (panel) panel.style.display = "none";
    ["dock", "tray", "lispchips", "botwrap", "tourcard", "tourring"].forEach(function (id) {
      var e = document.getElementById(id);
      if (e && e.dataset && e.dataset.aichatHidden === "1") { e.style.display = ""; delete e.dataset.aichatHidden; }
    });
  }

  function drawIt(obj, v) {
    var built = AiPlan.build(obj);
    say("sys", "الوصف اتقبل: " + v.counts.walls + " حايط، " + v.counts.rooms + " غرفة، " + v.counts.openings + " فتحة → " + built.stats.entities + " عنصر. بيرسم…");
    stopBtn.style.display = "inline-block";
    return AiPlan.reveal(built.ents, { per: 25 }).then(function (res) {
      stopBtn.style.display = "none";
      status("");
      say("sys", res.cancelled ? "العرض اتوقف، والرسمة اتكملت (" + res.added + " عنصر)." : "خلصت (" + res.added + " عنصر).");
    });
  }

  function onSend() {
    if (busy) { status("لسه بيشتغل على اللي قبله…"); return; }
    var t = String(inpEl.value || "").trim();
    if (!t) { status("اكتب طلبك الأول."); return; }
    inpEl.value = "";
    say("you", t);
    busy = true;
    status("بيفكر…");
    AiBrief.load().then(function (b) {
      say("sys", "إحاطة " + b.version + " — " + (b.source === "network" ? "من الشبكة" : b.source === "cache" ? "من الكاش" : "من النسخة اللي في التطبيق"));
      var sys = AiBrief.compose(b);
      return AiKey.ask("طلب المستخدم: " + t, [], function (i, n, id) { status("بيجرب المزوّد " + i + " من " + n + "…"); }, sys);
    }).then(function (r) {
      busy = false;
      if (!r || !r.ok) { status(""); say("ai", (r && r.text) || "مفيش رد."); return; }
      status("");
      var sp = AiPlan.splitReply(r.text);
      if (sp.talk) say("ai", sp.talk);
      if (!sp.json) {
        say("sys", "الرد مفيهوش وصف، فمت رسمش حاجة.");
        return;
      }
      var v = AiPlan.validate(sp.json);
      if (!v.ok) {
        /* one repair round trip, then the gate stands: a small model forgets a field far more often than it gets a
           number wrong, and a second ask with the validator's own sentences fixes most of those. One retry only —
           a loop of retries is a spinner with extra steps. */
        say("sys", "الوصف مرفوض، بجرب أصححه مرة واحدة:");
        say("ai", v.errors.slice(0, 8).map(function (e) { return "• " + e; }).join("\n"));
        status("بيصحح الوصف…");
        var again = "طلب المستخدم: " + t + "\n\nالوصف اللي فات مرفوض للأسباب دي:\n" + v.errors.join("\n") + "\n\nابعت الوصف الصحيح بس بنفس الصيغة، من غير أي حقل زيادة.";
        return AiBrief.load().then(function (b2) {
          return AiKey.ask(again, [], null, AiBrief.compose(b2));
        }).then(function (r2) {
          status("");
          if (!r2 || !r2.ok) { say("ai", (r2 && r2.text) || "مفيش رد."); return; }
          var s2 = AiPlan.splitReply(r2.text);
          if (s2.talk) say("ai", s2.talk);
          if (!s2.json) { say("sys", "الرد التاني مفيهوش وصف، فمت رسمش حاجة."); return; }
          var v2 = AiPlan.validate(s2.json);
          if (!v2.ok) {
            say("sys", "الوصف مرفوض تاني، ومترسمش حاجة:");
            say("ai", v2.errors.slice(0, 8).map(function (e) { return "• " + e; }).join("\n"));
            return;
          }
          drawIt(s2.json, v2);
        });
      }
      drawIt(sp.json, v);
    }).catch(function (e) {
      busy = false; status("");
      say("ai", "حصلت مشكلة: " + (e && e.message ? e.message : "خطأ غير معروف"));
    });
  }

  try {
    var mo = new MutationObserver(function () { syncVisible(); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    setInterval(syncVisible, 500);
  } catch (e) { if (typeof __sw === "function") __sw(e); }

  window.AiChat = {
    open: show, close: hide, sync: syncVisible,
    visible: function () { return !!(panel && panel.style.display !== "none"); },
    log: function () { return log.slice(); },
    split: splitGet, setSplit: splitSet
  };
  window.openAiChat = show;
})();
