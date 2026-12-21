/* OSACAD — the briefing the model gets before it writes anything. The user never sees this text.

   WHY IT IS NOT IN THE ASSET: we improve the briefing without shipping an APK. It is fetched from the licence
   worker and cached on the phone; the copy below is the offline fallback. Same rule as the flags: EVERY failure path
   ends usable — no network, a 500, a timeout, an HTML page where JSON was expected, or a cache from a version we no
   longer trust: the app falls back to the bundled copy and keeps working.

   MEASURED 18 Dec 2026: the licence worker answers 200 with the site's HTML for any unknown path, so a fetch that
   trusted the status code would have cached a web page as the briefing. The loader therefore requires JSON with a
   version and a long text, and treats anything else as a miss.

   WHAT IT CARRIES ABOUT THE DRAWING: unit, extents, layer names, entity count. Nothing else. No geometry, no
   coordinates. The rules in it are how the model learns to pass the validator; the validator is the real gate. */
(function () {
  "use strict";
  var LS = "osacad_ai_brief_v1";
  var VER = "b3";

  var BUNDLED =
"أنت مساعد داخل OSACAD، تطبيق رسم هندسي عربي على الموبايل، شغال أوفلاين.\n" +
"التطبيق بيرسم ويعدّل ويقيس ويحصر، وبيعرض الرسمة على شاشة لمس.\n" +
"\n" +
"قواعد لازم تلتزم بيها:\n" +
"1. مفيش قرارات تصميم. متحددش مقاسات إنشائية ولا تسليح ولا أحمال. لو الطلب محتاج قرار هندسي، قول إنه محتاج مهندس.\n" +
"2. متخترعش أرقام. أي رقم مش في طلب المستخدم أو في حقائق الرسمة، اسأل عنه.\n" +
"3. اعرض الخطة الأول: قول هترسم إيه بإيجاز قبل أي وصف.\n" +
"4. ردّك في وصف واحد بصيغة osacad plan/1 اللي تحت، من غير أي كلام تاني بعدها.\n" +
"5. لو الطلب ناقص، اسأل سؤال واحد بس.\n" +
"6. أول رد ليك سطرين بالظبط: سطر يقول فهمت إيه، وسطر يقول تقدر تعمل إيه. بعدهم الوصف.\n" +
"\n" +
"صيغة الوصف (JSON بس، من غير شرح):\n" +
"{\"osacad\":\"plan/1\",\"unit\":\"mm|cm|m\",\"rooms\":[{\"name\":\"\",\"x\":0,\"y\":0,\"w\":0,\"h\":0}],\n" +
" \"walls\":[{\"a\":[0,0],\"b\":[0,0],\"t\":0}],\"openings\":[{\"wall\":0,\"at\":0,\"w\":0,\"kind\":\"door|window\"}],\n" +
" \"hatch\":[{\"room\":0,\"spacing\":0,\"angle\":45}]}\n" +
" \"hatch\":[{\"room\":0}]}\n" +
"معاني الحقول: rooms = غرف بمستطيل (x,y الزاوية، w,h العرض والارتفاع). walls = حوائط بخط من a لـ b وسُمك t.\n" +
"openings = فتحات على الحايط رقم wall، بتبدأ على مسافة at من نقطة a، عرضها w، نوعها door أو window.\n" +
"كل الأرقام بنفس وحدة الرسمة المكتوبة في unit. ممنوع أي حقل تاني.\n" +
"التهشير مسموح: hatch فيها room (رقم الغرفة)، وspacing (المسافة بين الخطوط، اختياري) وangle بالدرجات (اختياري).\n" +
"الأبعاد مش داخلة في الصيغة دي لسه — لو محتاجها قول إنها مش متاحة دلوقتي.\n" +
"ردّك: سطرين كلام، وبعدهم الوصف كـ JSON لوحده، ومفيش أي حاجة بعد الوصف.";

  function el(id) { return document.getElementById(id); }

  function facts() {
    var f = { unit: "", ext: null, layers: [], count: 0 };
    try {
      /* 0.31.527 (main, 20/12): the brief and the 3D view read the drawing's unit the same way, in the same words, so the
         screen and the sheet never disagree about which unit the numbers are in. One function, in view3d.js. */
      var u = null; try { if (typeof OSA3D !== "undefined" && OSA3D.unitOf) u = OSA3D.unitOf(doc, doc.ents); } catch (e) { u = null; }
      var iu = u ? u.code : ((window.doc && Number.isInteger(doc.insunits)) ? doc.insunits : 6);
      f.unit = u ? (u.assumed ? "m" : (({ 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m", 7: "km", 10: "yd", 14: "dm" })[iu] || "unknown"))
                 : (({ 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" })[iu] || "unknown");
      f.unitMsg = u ? (u.msg || "") : "";
      f.count = (window.doc && doc.ents) ? doc.ents.length : 0;
      var ex = null; try { ex = doc.extents(true); } catch (e) { ex = null; }
      if (ex && isFinite(ex[0])) f.ext = [ex[0], ex[1], ex[2], ex[3]].map(function (v) { return Math.round(v * 100) / 100; });
      var ls = [];
      try { for (var k in doc.layers) if (Object.prototype.hasOwnProperty.call(doc.layers, k)) ls.push(String(k)); } catch (e) { if (typeof __sw === "function") __sw(e); }
      f.layers = ls.slice(0, 40);
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    return f;
  }

  function factsBlock() {
    var f = facts(), L = [];
    L.push("حقائق الرسمة الحالية (مش هندسة، مجرد حقائق صغيرة):");
    L.push("- الوحدة: " + (f.unit || "unknown") + (f.unitMsg ? " — " + f.unitMsg : ""));
    L.push("- عدد العناصر: " + f.count);
    if (f.ext) L.push("- الحدود: من (" + f.ext[0] + ", " + f.ext[1] + ") إلى (" + f.ext[2] + ", " + f.ext[3] + ")");
    L.push("- الطبقات: " + (f.layers.length ? f.layers.join(", ") : "مفيش"));
    return L.join("\n");
  }

  function cacheGet() {
    try {
      var o = JSON.parse(localStorage.getItem(LS) || "null");
      if (o && typeof o.text === "string" && o.text.length > 200 && typeof o.version === "string") return o;
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    return null;
  }
  function cacheSet(o) { try { localStorage.setItem(LS, JSON.stringify(o)); return true; } catch (e) { return false; } }

  function fetchRemote() {
    var base = "";
    try { base = String(window.LIC_API || ""); } catch (e) { base = ""; }
    if (!base) return Promise.resolve(null);
    var ctl = null, tm = null;
    try {
      ctl = new AbortController();
      tm = setTimeout(function () { try { ctl.abort(); } catch (e) { if (typeof __sw === "function") __sw(e); } }, 6000);
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    return fetch(base + "/briefing", { method: "GET", cache: "no-store", signal: ctl && ctl.signal }).then(function (r) {
      if (tm) clearTimeout(tm);
      if (!r.ok) return null;
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
        /* the worker answers 200 with HTML for an unknown path; only a real briefing object counts */
        if (!j || typeof j.version !== "string" || typeof j.text !== "string" || j.text.length < 200) return null;
        return { version: j.version, text: j.text, at: Date.now() };
      });
    }).catch(function () { if (tm) clearTimeout(tm); return null; });
  }

  var AiBrief = {};
  AiBrief.VERSION = VER;
  AiBrief.bundled = BUNDLED;
  AiBrief.facts = facts;
  AiBrief.lastSource = "";

  /* resolves to {text, version, source} and never rejects */
  AiBrief.load = function () {
    return fetchRemote().then(function (r) {
      if (r) { cacheSet(r); AiBrief.lastSource = "network"; return { text: r.text, version: r.version, source: "network" }; }
      var c = cacheGet();
      if (c) { AiBrief.lastSource = "cache"; return { text: c.text, version: c.version, source: "cache" }; }
      AiBrief.lastSource = "bundled";
      return { text: BUNDLED, version: VER, source: "bundled" };
    }, function () {
      var c = cacheGet();
      if (c) { AiBrief.lastSource = "cache"; return { text: c.text, version: c.version, source: "cache" }; }
      AiBrief.lastSource = "bundled";
      return { text: BUNDLED, version: VER, source: "bundled" };
    });
  };

  /* the system message: briefing + live small facts. The prompt rides separately in the user turn. */
  AiBrief.compose = function (b) {
    b = b || { text: BUNDLED, version: VER };
    return b.text + "\n\n" + factsBlock() + "\n\n(نسخة الإحاطة: " + b.version + ")";
  };

  window.AiBrief = AiBrief;
})();
