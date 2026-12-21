/* OSACAD — writing a new command with AI. Two paths, and the free one is the one a normal user ever touches.

   HIS RULE, FINAL: the end user enters nothing. No key, no signup, no first-run setup. He opens the app, writes,
   and it works. So:
     · aiAsk() with no key set goes through the free public endpoints, in a chain, and that is the normal path.
     · a key is an upgrade, not a gate: faster and steadier. It lives only behind «إعدادات متقدمة» in settings, and
       nothing in the app ever sends the user there.

   THE RULES ARE CODE HERE, NOT PROMISES ON A SCREEN:

   1. THE KEY NEVER LEAVES THE DEVICE. It lives in this app's own localStorage (app-private storage, never a file,
      never the .osacad package, never the error log). It is sent to exactly one host — the provider the user chose,
      in that provider's own auth header — and nowhere else. There is no OSACAD server in this path. If a key is ever
      seen on our side, that is the highest-severity bug we can have: it is the customer's credential.

   2. WHAT GOES OUT IS THE PROMPT AND THE COMMAND NAMES. aiRequestBody() is the only place a request body is built,
      and both paths use it. It carries the user's sentence and the names of the commands the app already has. No
      entity, no coordinate, no layer name, no file name, no drawing. The customer's drawing stays on the phone.
      If you are editing this and reaching for doc.ents, doc.layers or a file name — stop, that is the rule breaking.

   3. NO KEY, NOTHING DEGRADES. The free chain carries the same request. Every caller must work with no key at all.

   4. VALIDATION AT ENTRY, NOT AT USE. aiCheck() makes one cheap call that spends no tokens (the provider's own model
      list, or OpenRouter's key info) and reports plainly whether the key works, what it is, and the free limits.

   5. THE GUARD STILL APPLIES. Generated LISP is only text here. It goes to the existing review path — allowlist lint,
      Arabic preview, dry run, confirmation if it deletes, one undo snapshot per run, prompt and code logged locally —
      through openLisp()/lispRun(). A user's own key does not make his drawing safer.

   Measured 18 Dec 2026 from a page origin (Origin: null, what a file:// asset page sends) and from
   https://appassets.androidplatform.net: Gemini, Groq and OpenRouter answer CORS (Gemini echoes the origin, the other
   two answer "*"), and so do the three keyless endpoints below. Gemini requires the key to be restricted to
   generativelanguage.googleapis.com — unrestricted keys are rejected since 19 June 2026. */
(function () {
  "use strict";
  var LS = "osacad_ai_v1";
  var NOKEY = "مفيش مفتاح متسجل. التطبيق شغال عادي من غير مفتاح؛ المفتاح بيضيف كتابة أوامر جديدة بس.";
  var NETERR = "الطلب ما وصلش للمزوّد. اتأكد من النت، وإن التطبيق مسموح له يكلّم العنوان ده.";
  var BADKEY = "المزوّد رفض المفتاح";
  var FREE_FAIL = "الخدمة المجانية مش بترد دلوقتي. جرّب تاني بعد شوية، أو حط مفتاحك من «إعدادات متقدمة».";
  var FREE_LINE = "الوضع المجاني بيعدي على خدمة عامة على النت، فمتكتبش فيه حاجة خاصة.";

  function scrub(s) {
    s = String(s == null ? "" : s);
    s = s.replace(/([A-Za-z0-9_\-]{28,})/g, "…");
    return s.slice(0, 220);
  }

  /* one bounded fetch: a spinner that never ends is the one thing a failure must never look like */
  function fch(url, opt, ms) {
    var ctl = null, tm = null;
    try {
      ctl = new AbortController();
      opt = Object.assign({}, opt, { signal: ctl.signal });
      tm = setTimeout(function () { try { ctl.abort(); } catch (e) { if (typeof __sw === "function") __sw(e); } }, ms || 12000);
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    return fetch(url, opt).then(function (r) { if (tm) clearTimeout(tm); return r; },
      function (e) { if (tm) clearTimeout(tm); throw e; });
  }

  var SYS = "أنت مساعد داخل تطبيق رسم هندسي. اكتب AutoLISP قصير بس. استخدم الأوامر المتاحة اللي في آخر الرسالة لو ينفع. " +
            "لو الطلب مش واضح اسأل سؤال واحد. ردّ بالكود بس بين سطرين (defun) و(end).";

  /* The free chain. Shared endpoints run by individuals: they can disappear, they are rate-limited per IP (a whole
     office behind one NAT shares one quota), and whoever runs them can read every request. Treated as a convenience,
     never as infrastructure. Order is his: pollinations, flm, apillmfree. */
  var FREE = [
    { id: "flm", host: "flm.stonech.at", url: "https://flm.stonech.at/v1/chat/completions", model: "gpt-4o-mini" },
    { id: "apillmfree", host: "api.apillmfree.com", url: "https://api.apillmfree.com/v1/chat/completions", model: "gpt-4o-mini" }
  ];

  var PROVIDERS = [
    {
      id: "gemini", ar: "Google Gemini", host: "generativelanguage.googleapis.com", link: "https://aistudio.google.com/apikey",
      checkUrl: "https://generativelanguage.googleapis.com/v1beta/models",
      hdr: function (k) { return { "x-goog-api-key": k }; },
      genUrl: function (m) { return "https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent"; },
      pick: function (j) {
        var ms = (j && j.models) || [], out = [];
        for (var i = 0; i < ms.length; i++) {
          var n = String(ms[i].name || "").replace(/^models\//, "");
          if (!n) continue;
          var mtd = (ms[i].supportedGenerationMethods || []);
          if (mtd.length && mtd.indexOf("generateContent") < 0) continue;
          out.push(n);
        }
        var flash = out.filter(function (n) { return /flash/i.test(n) && !/lite|thinking/i.test(n); });
        return { model: flash[0] || out[0] || "", count: out.length };
      },
      okText: function (r) { return "المفتاح شغال: " + r.count + " موديل متاح، وهنستخدم " + r.model + "."; },
      note: "لو المفتاح من جوجل: لازم يكون مقيّد على generativelanguage.googleapis.com، وإلا جوجل بترفضه. من صفحة المفتاح في Google Cloud اختار API restrictions وحدد Generative Language API."
    },
    {
      id: "groq", ar: "Groq", host: "api.groq.com", link: "https://console.groq.com/keys",
      checkUrl: "https://api.groq.com/openai/v1/models",
      hdr: function (k) { return { Authorization: "Bearer " + k }; },
      genUrl: function () { return "https://api.groq.com/openai/v1/chat/completions"; },
      pick: function (j) {
        var ms = (j && j.data) || [], ids = [];
        for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id) ids.push(String(ms[i].id));
        var good = ids.filter(function (n) { return /gpt-oss-120b|gpt-oss-20b|qwen|llama-3\.3-70b/i.test(n); });
        return { model: good[0] || ids[0] || "", count: ids.length };
      },
      okText: function (r) { return "المفتاح شغال: " + r.count + " موديل متاح، وهنستخدم " + r.model + ". الحد المجاني 30 طلب في الدقيقة و1000 في اليوم."; },
      note: "Groq مجاني وبدون كارت."
    },
    {
      id: "openrouter", ar: "OpenRouter", host: "openrouter.ai", link: "https://openrouter.ai/keys",
      checkUrl: "https://openrouter.ai/api/v1/key",
      hdr: function (k) { return { Authorization: "Bearer " + k }; },
      genUrl: function () { return "https://openrouter.ai/api/v1/chat/completions"; },
      pick: function (j) {
        var d = (j && j.data) || {};
        return { model: "openrouter/free", count: 0, free: d.is_free_tier !== false, limit: d.limit, usage: d.usage };
      },
      okText: function (r) {
        var lim = (r.limit == null || r.limit === "") ? "الحدود على الموديلات المجانية: 50 طلب في اليوم." : ("الحد " + r.limit + " والمستخدم " + (r.usage || 0) + ".");
        return "المفتاح شغال. " + lim;
      },
      note: "OpenRouter بيختار موديل مجاني لوحده (openrouter/free)."
    }
  ];

  function prov(id) { for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i]; return PROVIDERS[0]; }
  function store() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { o = null; }
    if (!o || typeof o !== "object") o = {};
    if (!o.keys || typeof o.keys !== "object") o.keys = {};
    if (!prov(o.provider).id) o.provider = "gemini";
    return o;
  }
  function save(o) { try { localStorage.setItem(LS, JSON.stringify(o)); return true; } catch (e) { return false; } }

  var Ai = {};
  Ai.providers = PROVIDERS;
  Ai.freeList = FREE;
  Ai.FREE_LINE = FREE_LINE;
  Ai.FREE_FAIL = FREE_FAIL;
  Ai.provider = function () { return prov(store().provider).id; };
  Ai.setProvider = function (id) { var o = store(); o.provider = prov(id).id; return save(o); };
  Ai.key = function (id) { return String(store().keys[prov(id || Ai.provider()).id] || ""); };
  Ai.hasKey = function (id) { return Ai.key(id).length > 0; };
  Ai.setKey = function (k, id) {
    var o = store(), p = prov(id || o.provider), v = String(k == null ? "" : k).trim();
    if (!v) return false;
    o.keys[p.id] = v; o.provider = p.id;
    return save(o);
  };
  Ai.clearKey = function (id) {
    var o = store(), p = prov(id || Ai.provider());
    try { delete o.keys[p.id]; } catch (e) { o.keys[p.id] = ""; }
    return save(o);
  };

  /* RULE 2 lives here. Nothing else in the app may build a provider request body. */
  Ai.aiRequestBody = function (prompt, cmds) {
    var names = (cmds || []).slice(0, 400).map(function (c) { return String(c); });
    return { prompt: String(prompt || ""), commands: names };
  };

  Ai.check = function (id) {
    var p = prov(id || Ai.provider()), k = Ai.key(p.id);
    if (!k) return Promise.resolve({ ok: false, why: "nokey", text: NOKEY });
    return fch(p.checkUrl, { method: "GET", headers: p.hdr(k), cache: "no-store" }, 15000).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { if (typeof __sw === "function") __sw(e); }
        if (!r.ok) {
          var m = (j && j.error && (j.error.message || j.error)) || (j && j.message) || t;
          return { ok: false, why: "rejected", status: r.status, text: BADKEY + " (" + r.status + "): " + scrub(m) };
        }
        var pk = p.pick(j);
        if (!pk.model && p.id !== "openrouter") return { ok: false, why: "nomodel", text: "المفتاح اترفض أو مفيش موديل متاح للحساب ده." };
        return { ok: true, why: "ok", model: pk.model, count: pk.count, provider: p.id, text: p.okText(pk) };
      });
    }).catch(function () { return { ok: false, why: "network", text: NETERR }; });
  };

  function userMsg(body) { return body.prompt + "\n\nالأوامر المتاحة: " + body.commands.join(", "); }

  /* the free chain: same request body, first endpoint that answers wins, every failure ends in words */
  Ai.askFree = function (prompt, cmds, onStep, sysText) {
    var body = Ai.aiRequestBody(prompt, cmds), i = 0, tries = [];
    function next() {
      if (i >= FREE.length) return Promise.resolve({ ok: false, why: "free-failed", tries: tries, text: FREE_FAIL });
      var f = FREE[i++];
      if (onStep) { try { onStep(i, FREE.length, f.id); } catch (e) { if (typeof __sw === "function") __sw(e); } }
      var req = { model: f.model, messages: [{ role: "user", content: (sysText || SYS) + "\n\n" + userMsg(body) }] };
      return fch(f.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req), cache: "no-store" }, 12000)
        .then(function (r) { return r.text().then(function (t) { return { r: r, t: t }; }); })
        .then(function (o) {
          var j = null; try { j = JSON.parse(o.t); } catch (e) { if (typeof __sw === "function") __sw(e); }
          var txt = "";
          try { txt = ((((j.choices || [])[0] || {}).message) || {}).content || ""; } catch (e) { txt = ""; }
          tries.push({ id: f.id, status: o.r.status, ok: !!(o.r.ok && txt) });
          if (o.r.ok && txt) return { ok: true, why: "ok", via: "free", viaId: f.id, text: txt, tries: tries };
          return next();
        }, function () { tries.push({ id: f.id, status: 0, ok: false }); return next(); });
    }
    return next();
  };

  Ai.ask = function (prompt, cmds, onStep, sysText) {
    var p = prov(Ai.provider()), k = Ai.key(p.id);
    if (!k) return Ai.askFree(prompt, cmds, onStep, sysText);
    var body = Ai.aiRequestBody(prompt, cmds), req, url;
    if (p.id === "gemini") {
      url = p.genUrl(Ai.model(p.id) || "gemini-flash-latest");
      req = { contents: [{ role: "user", parts: [{ text: (sysText || SYS) + "\n\n" + userMsg(body) }] }] };
    } else {
      url = p.genUrl();
      req = { model: Ai.model(p.id) || "openrouter/free", messages: [{ role: "system", content: sysText || SYS }, { role: "user", content: userMsg(body) }] };
    }
    var h = p.hdr(k); h["Content-Type"] = "application/json";
    return fch(url, { method: "POST", headers: h, body: JSON.stringify(req), cache: "no-store" }, 20000).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { if (typeof __sw === "function") __sw(e); }
        if (!r.ok) {
          var m = (j && j.error && (j.error.message || j.error)) || t;
          return { ok: false, why: "rejected", status: r.status, text: BADKEY + " (" + r.status + "): " + scrub(m) };
        }
        var txt = "";
        try {
          if (p.id === "gemini") txt = (((j.candidates || [])[0] || {}).content || {}).parts.map(function (x) { return x.text || ""; }).join("");
          else txt = ((((j.choices || [])[0] || {}).message) || {}).content || "";
        } catch (e) { txt = ""; }
        if (!txt) return { ok: false, why: "empty", text: "المزوّد ردّ بدون كود." };
        return { ok: true, via: p.id, text: txt };
      });
    }).catch(function () { return { ok: false, why: "network", text: NETERR }; });
  };

  /* the model that validation found, kept so the generating call uses the same one the user was told about */
  Ai.model = function (id) { var o = store(); return (o.model && o.model[prov(id || o.provider()).id]) || ""; };
  Ai.setModel = function (m, id) { var o = store(); if (!o.model) o.model = {}; o.model[prov(id || o.provider()).id] = String(m || ""); return save(o); };

  Ai.checkAndRemember = function (id) {
    return Ai.check(id).then(function (r) { if (r.ok && r.model) Ai.setModel(r.model, id); return r; });
  };

  /* links open in the device browser, never inside our WebView: a user who logs into Google in here is a user we
     signed into something we do not control */
  Ai.openLink = function (u) {
    u = String(u || "");
    if (!/^https:\/\//.test(u)) return false;
    try { if (window.AndroidBridge && AndroidBridge.openUrl) { AndroidBridge.openUrl(u); return true; } } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { window.open(u, "_blank"); return true; } catch (e) { if (typeof __sw === "function") __sw(e); }
    return false;
  };

  window.AiKey = Ai;

  /* ---------------- the screen: «إعدادات متقدمة» ---------------- */
  function el(tag, css, txt) { var n = document.createElement(tag); if (css) n.style.cssText = css; if (txt != null) n.textContent = txt; return n; }

  window.openAiKey = function () {
    /* the command popup sits above this screen in z-order, so it is closed first: a screen with another panel
       floating over it is how a user taps the wrong thing */
    try { if (window.closePop) closePop(); } catch (e) { if (typeof __sw === "function") __sw(e); }
    var old = document.getElementById("aikeyp"); if (old) old.remove();
    var w = el("div", "position:fixed;inset:0;z-index:1000100;background:var(--bg,#111);color:var(--fg,#ddd);overflow:auto;padding:16px;direction:rtl;text-align:right");
    w.id = "aikeyp";
    w.appendChild(el("h2", "font-size:18px;font-weight:bold;margin:0 0 8px", "إعدادات متقدمة"));

    var free = el("div", "font-size:13.5px;line-height:1.75;background:#12281c;border:1px solid #2c6b45;border-radius:8px;padding:10px;margin-bottom:10px",
      "شغال من غير أي مفتاح ولا تسجيل. " + FREE_LINE);
    free.id = "aikey_free";
    w.appendChild(free);

    w.appendChild(el("div", "font-size:14px;font-weight:700;margin:14px 0 6px", "مفتاح (اختياري): أسرع وأثبت"));

    var head = el("div", "font-size:13.5px;line-height:1.75;background:#141a1f;border:1px solid #2a3a44;border-radius:8px;padding:10px;margin-bottom:10px",
      "المفتاح متخزن على التليفون بس، واللي بتطلبه بيروح للمزوّد اللي اخترته.");
    head.id = "aikey_head";
    w.appendChild(head);

    var st = el("div", "font-size:13px;font-weight:600;margin-bottom:8px", "");
    st.id = "aikey_state";
    w.appendChild(st);
    function paintState() {
      var p = prov(Ai.provider()), k = Ai.key(p.id);
      st.textContent = k ? ("مفتاح متسجل: " + p.ar + " (" + k.slice(0, 4) + "…" + k.slice(-4) + ")") : "مفيش مفتاح متسجل — التطبيق شغال بالوضع المجاني";
    }

    var provRow = el("div", "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px");
    PROVIDERS.forEach(function (p) {
      var b = el("button", "min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #445;background:#222;color:#ddd");
      b.id = "aikey_prov_" + p.id;
      b.textContent = p.ar;
      b.onclick = function () { Ai.setProvider(p.id); paintState(); paintNote(); paintLinks(); };
      provRow.appendChild(b);
    });
    w.appendChild(provRow);

    var links = el("div", "display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px");
    links.id = "aikey_links";
    w.appendChild(links);
    function paintLinks() {
      links.textContent = "";
      var p = prov(Ai.provider());
      if (!p.link) { links.appendChild(el("div", "font-size:12.5px;color:#9fb3bd", "صفحة المفتاح في حسابك على OpenRouter.")); return; }
      var b = el("button", "min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #3a6ea5;background:#12243a;color:#cfe4ff");
      b.id = "aikey_link_" + p.id;
      b.textContent = "افتح صفحة مفتاح " + p.ar;
      b.onclick = function () { Ai.openLink(p.link); };
      links.appendChild(b);
    }

    var note = el("div", "font-size:12.5px;line-height:1.7;color:#c9b06a;background:#241f10;border:1px solid #5a4a1c;border-radius:8px;padding:8px 10px;margin-bottom:10px", "");
    note.id = "aikey_note";
    w.appendChild(note);
    function paintNote() { note.textContent = prov(Ai.provider()).note; }

    var inp = document.createElement("input");
    inp.id = "aikey_in"; inp.type = "password"; inp.placeholder = "الصق المفتاح هنا"; inp.autocomplete = "off";
    inp.style.cssText = "width:100%;box-sizing:border-box;min-height:46px;padding:8px 10px;font-size:15px;background:#000;color:#eee;border:1px solid #555;border-radius:8px;margin-bottom:10px";
    w.appendChild(inp);

    var msg = el("div", "display:none;font-size:13.5px;line-height:1.7;border-radius:8px;padding:9px 10px;margin-bottom:10px");
    msg.id = "aikey_msg";
    w.appendChild(msg);
    function show(r) {
      msg.style.display = "block";
      msg.textContent = r.text;
      msg.style.background = r.ok ? "#12281c" : "#2a1414";
      msg.style.border = "1px solid " + (r.ok ? "#2c6b45" : "#6b2c2c");
      msg.style.color = r.ok ? "#9ee0b8" : "#ffb4b4";
    }

    var row = el("div", "display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px");
    var sv = el("button", "min-height:46px;padding:0 16px;border-radius:8px;border:1px solid #2c6b45;background:#16321f;color:#d6f5e3;font-weight:600");
    sv.id = "aikey_save"; sv.textContent = "احفظ وافحص";
    sv.onclick = function () {
      var v = inp.value.trim();
      if (!v) { show({ ok: false, text: "مفيش مفتاح في الخانة." }); return; }
      if (!Ai.setKey(v)) { show({ ok: false, text: "مش قادر أحفظ المفتاح على الجهاز." }); return; }
      inp.value = "";
      paintState();
      show({ ok: false, text: "بيفحص…" });
      Ai.checkAndRemember(Ai.provider()).then(function (r) { show(r); paintState(); });
    };
    var ck = el("button", "min-height:46px;padding:0 16px;border-radius:8px;border:1px solid #445;background:#222;color:#ddd");
    ck.id = "aikey_check"; ck.textContent = "افحص المفتاح";
    ck.onclick = function () {
      if (!Ai.hasKey()) { show({ ok: false, why: "nokey", text: NOKEY }); return; }
      show({ ok: false, text: "بيفحص…" });
      Ai.checkAndRemember(Ai.provider()).then(show);
    };
    var rm = el("button", "min-height:46px;padding:0 16px;border-radius:8px;border:1px solid #6b2c2c;background:#2a1414;color:#ffb4b4");
    rm.id = "aikey_remove"; rm.textContent = "شيل المفتاح";
    rm.onclick = function () {
      Ai.clearKey();
      paintState();
      show({ ok: true, text: "المفتاح اتشال من التليفون. التطبيق رجع شغال بالوضع المجاني." });
    };
    row.append(sv, ck, rm);
    w.appendChild(row);

    var cb = el("button", "margin-top:6px;padding:10px 24px");
    cb.id = "aikey_close"; cb.textContent = "قفل";
    cb.onclick = function () { w.remove(); };
    w.appendChild(cb);

    document.body.appendChild(w);
    paintState(); paintNote(); paintLinks();
  };
})();
