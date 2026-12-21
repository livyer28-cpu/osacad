/* =====================================================================
 * dxfver.js — موديول تحويل إصدارات DXF لتطبيق OSACAD
 * ---------------------------------------------------------------------
 * بياخد نص DXF بأي إصدار ويرجّعه نص DXF بالإصدار المطلوب:
 *   R12 = AC1009، 2000 = AC1015، 2004 = AC1018، 2007 = AC1021، 2010 = AC1024
 *
 * القراءة بـ CAD.loadDXF (قارئ التطبيق نفسه)، والكتابة بكاتب مستقل هنا
 * بيعرف كل إصدار على حدة. toDXF بتاع cadcore.js ما اتلمسش: مسار الحفظ
 * العادي في التطبيق زي ما هو.
 *
 * UMD بدون أي مكتبات: بيشتغل في Node (require) وفي WebView (window.DxfVer).
 * ملف واحد، ES5-ish، ومفيش فيه أي اعتماد على DOM.
 * ===================================================================== */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DxfVer = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var API_VERSION = "1.0.0";

  /* كود الرسمة بييجي من cadcore.js: في Node بـ require، وفي الصفحة من window.CAD */
  function getCAD() {
    if (root && root.CAD && typeof root.CAD.loadDXF === "function") return root.CAD;
    if (typeof require === "function") return require("./cadcore.js");
    throw new Error("CAD core is not loaded (window.CAD)");
  }

  /* ------------------------------------------------------------------
   * الإصدارات المدعومة وخصائص كل واحد
   * handles    : أكواد 5/330 (مقابض) — موجودة من R13 ورايح
   * sub        : علامات 100 AcDb... الفرعية — من R13 ورايح
   * objects    : قسم OBJECTS (القواميس والـ layouts) — من R13 ورايح
   * lwpoly     : LWPOLYLINE — من R14 ورايح (قبل كده POLYLINE+VERTEX)
   * mtext      : MTEXT — من R13 ورايح (قبل كده TEXT)
   * ellipse    : ELLIPSE — من R13 ورايح (قبل كده خط متعدد)
   * hatch      : HATCH — من R14 ورايح (قبل كده مفيش)
   * truecolor  : الكود 420 — من 2004 ورايح (قبل كده أقرب لون من 256)
   * lineweight : الكود 370 — من 2000 ورايح
   * utf8       : نص الملف UTF-8 — من 2007 ورايح (قبل كده \U+XXXX)
   * ------------------------------------------------------------------ */
  var BASE2000 = {
    key: "2000", acad: "AC1015", num: 1015,
    handles: true, sub: true, objects: true, lwpoly: true, mtext: true,
    ellipse: true, hatch: true, truecolor: false, lineweight: true,
    utf8: false, insunits: true, measurement: true
  };
  var VERSIONS = {
    R12: { key: "R12", acad: "AC1009", num: 1009, handles: false, sub: false, objects: false, lwpoly: false, mtext: false, ellipse: false, hatch: false, truecolor: false, lineweight: false, utf8: false, insunits: false, measurement: false },
    "2000": BASE2000,
    "2004": merge(BASE2000, { key: "2004", acad: "AC1018", num: 1018, truecolor: true }),
    "2007": merge(BASE2000, { key: "2007", acad: "AC1021", num: 1021, truecolor: true, utf8: true }),
    "2010": merge(BASE2000, { key: "2010", acad: "AC1024", num: 1024, truecolor: true, utf8: true })
  };
  function merge(a, b) { var o = {}, k; for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k]; for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k]; return o; }

  var ALIAS = {
    R12: "R12", "12": "R12", AC1009: "R12", "1009": "R12", "R-12": "R12",
    R2000: "2000", "2000": "2000", AC1015: "2000", "1015": "2000",
    R2004: "2004", "2004": "2004", AC1018: "2004", "1018": "2004",
    R2007: "2007", "2007": "2007", AC1021: "2007", "1021": "2007",
    R2010: "2010", "2010": "2010", AC1024: "2010", "1024": "2010"
  };

  /* اسم مقروء للإصدار الجاي من $ACADVER (حتى اللي مش من ضمن الخمسة بنعرضه باسمه) */
  var FROM_NAME = { AC1006: "R10", AC1009: "R12", AC1012: "R13", AC1014: "R14", AC1015: "2000", AC1018: "2004", AC1021: "2007", AC1024: "2010", AC1027: "2013", AC1032: "2018" };

  function normTarget(v) {
    if (v == null) return null;
    var k = String(v).trim().toUpperCase().replace(/\s+/g, "");
    if (ALIAS[k]) return VERSIONS[ALIAS[k]];
    if (/^AC1\d{3}$/.test(k)) { var n = k.slice(2); if (ALIAS[n]) return VERSIONS[ALIAS[n]]; }
    return null;
  }

  /* ------------------------------------------------------------------
   * أدوات صغيرة
   * ------------------------------------------------------------------ */
  function fnum(v) {
    var n = +v;
    if (!isFinite(n)) n = 0;
    if (n === 0) return "0.0";
    if (Math.abs(n) >= 1e15) return String(n);
    var s = n.toFixed(9).replace(/0+$/, "").replace(/\.$/, "");
    if (s.indexOf(".") < 0 && s.indexOf("e") < 0 && s.indexOf("E") < 0) s += ".0";
    return s;
  }
  function isFin(v) { return typeof v === "number" && isFinite(v); }
  function arr2(p) { return Array.isArray(p) && p.length >= 2 && isFin(p[0]) && isFin(p[1]); }

  /* ------------------------------------------------------------------
   * لوحة ألوان ACI (256) — لتحويل اللون الحقيقي 420 لأقرب لون منها
   * 1..9 ثابتة، 10..249: 24 درجة × 10 مستويات، 250..255 رمادي
   * ------------------------------------------------------------------ */
  var ACI = (function () {
    function hsv(h, s, v) {
      h = ((h % 360) + 360) % 360;
      var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, r = 0, g = 0, b = 0;
      if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
      else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
      return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
    }
    var t = [];
    t[1] = [255, 0, 0]; t[2] = [255, 255, 0]; t[3] = [0, 255, 0]; t[4] = [0, 255, 255];
    t[5] = [0, 0, 255]; t[6] = [255, 0, 255]; t[7] = [255, 255, 255]; t[8] = [128, 128, 128]; t[9] = [192, 192, 192];
    var LV = [1, 1, 0.65, 0.65, 0.5, 0.5, 0.3, 0.3, 0.15, 0.15];
    for (var hue = 0; hue < 24; hue++) for (var s2 = 0; s2 < 10; s2++) t[10 + hue * 10 + s2] = hsv(hue * 15, (s2 % 2) ? 0.5 : 1, LV[s2]);
    var grays = [[51, 51, 51], [80, 80, 80], [105, 105, 105], [130, 130, 130], [190, 190, 190], [255, 255, 255]];
    for (var i = 0; i < 6; i++) t[250 + i] = grays[i];
    return t;
  })();

  /* أقرب لون من 256 للون حقيقي (0xRRGGBB). المسافة إقليدية في RGB. */
  function nearestACI(rgb) {
    if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xFFFFFF) return 7;
    var r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255, best = 7, bd = Infinity;
    for (var i = 1; i <= 255; i++) {
      var c = ACI[i]; if (!c) continue;
      var dr = c[0] - r, dg = c[1] - g, db = c[2] - b, d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = i; if (d === 0) break; }
    }
    return best;
  }

  /* ------------------------------------------------------------------
   * قراءة معلومات من النص الأصلي (قبل loadDXF):
   *  - إصدار الملف من $ACADVER
   *  - الألوان الحقيقية 420 المرتبطة بمقبض كل كيان (القارئ بيحوّلها لأقرب
   *    لون ويسجل فقدان، فالتحويل بياخدها من النص الأصلي بالمقبض)
   * ------------------------------------------------------------------ */
  function detectVersion(text) {
    var m = /(?:^|\n)[ \t]*9[ \t]*\r?\n[ \t]*\$ACADVER[ \t]*\r?\n[ \t]*1[ \t]*\r?\n[ \t]*(AC\d{4})/i.exec(text);
    if (!m) return null;
    return m[1].toUpperCase();
  }

  function scanEntityTrueColors(text) {
    var out = { map: Object.create(null), count: 0, unbound: 0 };
    var L = String(text).split(/\r?\n/), sec = "", pending = false, cur = null;
    function close() {
      if (!cur || cur.rgb == null) return;
      out.count++;
      if (cur.h) out.map[cur.h] = cur.rgb; else out.unbound++;
    }
    for (var i = 0; i + 1 < L.length; i += 2) {
      var c = parseInt(L[i].trim(), 10);
      if (!isFinite(c)) { continue; }
      var v = L[i + 1];
      if (c === 0) {
        var t = String(v).trim();
        if (t === "SECTION") { close(); cur = null; pending = true; sec = ""; continue; }
        if (t === "ENDSEC") { close(); cur = null; sec = ""; continue; }
        if (sec === "ENTITIES") { close(); cur = { type: t, h: null, rgb: null }; }
        else { close(); cur = null; }
        continue;
      }
      if (pending && c === 2) { sec = String(v).trim(); pending = false; continue; }
      if (!cur) continue;
      if (c === 5) { if (cur.h == null) cur.h = String(v).trim().toUpperCase(); }
      else if (c === 420) { var q = parseInt(v, 10); if (q >= 0 && q <= 0xFFFFFF) cur.rgb = q; }
    }
    close();
    return out;
  }

  /* ------------------------------------------------------------------
   * سجل تحذيرات + إحصاءات التحويل
   * ------------------------------------------------------------------ */
  function Ctx() { this.list = []; this.seen = Object.create(null); this.st = Object.create(null); }
  Ctx.prototype.add = function (code, message) {
    if (this.seen[code]) return;
    this.seen[code] = 1;
    this.list.push({ code: code, message: message });
  };
  Ctx.prototype.bump = function (k, n) { this.st[k] = (this.st[k] || 0) + (n == null ? 1 : n); return this.st[k]; };

  /* ------------------------------------------------------------------
   * الكاتب: بيبني نص DXF حسب خصائص الإصدار
   * ------------------------------------------------------------------ */
  function Writer(prof, ctx) {
    this.p = prof;
    this.ctx = ctx;
    this.o = [];
    this.hn = 0xFFF;
    this.owner = "0";
    this.used = Object.create(null);
  }
  Writer.prototype.H = function () { this.hn++; return this.hn.toString(16).toUpperCase(); };
  Writer.prototype.noteHandle = function (h) {
    var n = parseInt(String(h).trim(), 16);
    if (isFinite(n) && n > this.hn) this.hn = n;
  };
  Writer.prototype.esc = function (v) {
    var t = String(v == null ? "" : v).replace(/\r\n|\r|\n/g, " ");
    t = t.replace(/\\(?=U\+[0-9A-Fa-f]{4})/g, "\\U+005C");
    if (this.p.utf8) return t;
    if (/[^\x00-\x7f]/.test(t)) {
      t = t.replace(/[^\x00-\x7f]/g, function (ch) {
        return "\\U+" + ("0000" + ch.charCodeAt(0).toString(16).toUpperCase()).slice(-4);
      });
    }
    return t;
  };
  Writer.prototype.g = function (c, v) {
    this.o.push(String(c));
    if (typeof v === "number") {
      if (!isFinite(v)) v = 0;
      this.o.push(Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : fnum(v));
    } else this.o.push(this.esc(v));
  };

  /* سجل كيان/عنصر جدول: codes بترتيب الملف الحديث، والكاتب بيشيل اللي
     الإصدار الهدف مش فيه (100 / 420 / 370) وبيضيف المقبض والمالك. */
  Writer.prototype.rec = function (type, codes, opt) {
    opt = opt || {};
    var P = this.p, h = null, i, c, v;
    this.o.push("0", String(type));
    if (P.handles) {
      if (opt.handle && !this.used[opt.handle]) { h = opt.handle; }
      else { if (opt.handle) this.ctx.add("HANDLE_DUPLICATE", "مقبض اتكرر (في الملف الأصلي أو بعد قراءته) فاتعمله مقبض جديد، عشان كل كيان يفضل بمقبض مميز في الملف."); h = this.H(); }
      this.used[h] = 1;
      this.o.push("5", h);
      if (P.sub) this.o.push("330", opt.owner || this.owner);
    }
    for (i = 0; i < codes.length; i++) {
      c = codes[i][0]; v = codes[i][1];
      if (c === 5 || c === 330) continue;
      if (c === 100 && !P.sub) continue;
      if (c === 420 && !P.truecolor) continue;
      if (c === 370 && !P.lineweight) continue;
      this.g(c, v);
    }
    return h;
  };

  /* سجل جايب من الملف الأصلي زي ما هو (كيان مش مدعوم في النموذج).
     في الإصدار الحديث بنضيف المقبض والمالك لو ناقصين، وعلامات 100 لو
     الملف الأصلي كان قديم ومفيهاش. */
  Writer.prototype.rawRec = function (type, pairs, opt) {
    opt = opt || {};
    var P = this.p, i, c, v, hasH = false, hasOwner = false, hasSub = false, layerAt = -1;
    var body = [];
    for (i = 0; i < pairs.length; i++) {
      c = pairs[i][0]; v = pairs[i][1];
      if (i === 0 && c === 0) continue;
      if (c === 5 || c === 105) { hasH = true; this.noteHandle(v); }
      if (c === 330) hasOwner = true;
      if (c === 100) hasSub = true;
      if (c === 8 && layerAt < 0) layerAt = body.length;
      body.push([c, v]);
    }
    this.o.push("0", String(type));
    if (P.handles) {
      if (!hasH) this.o.push("5", opt.handle || this.H());
      else {
        for (i = 0; i < body.length; i++) {
          if (body[i][0] === 5 || body[i][0] === 105) { this.o.push(String(body[i][0]), String(body[i][1])); body.splice(i, 1); break; }
        }
      }
      if (P.sub && !hasOwner) this.o.push("330", opt.owner || this.owner);
    }
    if (P.sub && !hasSub) {
      var subName = SUBCLASS[type] || null;
      var ins = layerAt >= 0 ? layerAt + 1 : body.length;
      body.splice(ins, 0, [100, "AcDbEntity"]);
      if (subName) body.splice(ins + 1, 0, [100, subName]);
      else this.ctx.add("RAW_NO_SUBCLASS", "بعض الكيانات غير المدعومة اتكتبت من غير علامة نوع AcDb... لأن نوعها مش معروف للمحوّل (" + type + ")؛ ممكن AutoCAD يرفضها. راجعها بعد الفتح.");
    }
    for (i = 0; i < body.length; i++) {
      c = body[i][0]; v = body[i][1];
      if (c === 100 && !P.sub) continue;
      if (c === 420 && !P.truecolor) { this.ctx.bump("truecolorRaw"); continue; }
      if (c === 370 && !P.lineweight) continue;
      if ((c === 5 || c === 105 || c === 330) && !P.handles) continue;
      this.g(c, v);
    }
  };

  /* علامة النوع لكل كيان مش مدعوم في النموذج (لملفات قديمة بدون 100) */
  var SUBCLASS = {
    LINE: "AcDbLine", CIRCLE: "AcDbCircle", ARC: "AcDbArc", POINT: "AcDbPoint",
    TEXT: "AcDbText", MTEXT: "AcDbMText", LWPOLYLINE: "AcDbPolyline",
    POLYLINE: "AcDb2dPolyline", VERTEX: "AcDbVertex", ELLIPSE: "AcDbEllipse",
    SPLINE: "AcDbSpline", HATCH: "AcDbHatch", INSERT: "AcDbBlockReference",
    DIMENSION: "AcDbDimension", SOLID: "AcDbTrace", TRACE: "AcDbTrace",
    "3DFACE": "AcDbFace", LEADER: "AcDbLeader", MLEADER: "AcDbMLeader",
    IMAGE: "AcDbRasterImage", VIEWPORT: "AcDbViewport", MLINE: "AcDbMline",
    ATTRIB: "AcDbAttribute", ATTDEF: "AcDbAttributeDefinition",
    REGION: "AcDbModelerGeometry", BODY: "AcDbModelerGeometry",
    "3DSOLID": "AcDbModelerGeometry", WIPEOUT: "AcDbWipeout", RAY: "AcDbRay",
    XLINE: "AcDbXline", HELIX: "AcDbHelix"
  };

  /* ------------------------------------------------------------------
   * أدوات نصوص
   * ------------------------------------------------------------------ */
  function plainMtext(s) {
    var CAD = null;
    try { CAD = getCAD(); } catch (e) { CAD = null; }
    if (CAD && typeof CAD.mtextPlain === "function") return CAD.mtextPlain(s);
    return String(s).replace(/\\P/g, "\n").replace(/\\~/g, " ")
      .replace(/\\[fFCcHhQqWwTtAa][^;]*;/g, "").replace(/\\[LlOoKk]/g, "")
      .replace(/\\S([^;^\\]*)[\^\/#]([^;]*);/g, "$1/$2").replace(/[{}]/g, "");
  }
  function chunkText(s, max) {
    var out = [], rest = String(s);
    while (rest.length > max) {
      var cut = rest.lastIndexOf(" ", max);
      if (cut <= 0) cut = max;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut).replace(/^[ \t]+/, "");
    }
    if (rest.length) out.push(rest);
    return out.length ? out : [""];
  }
  function styName(doc, e, info) {
    var nm = "STANDARD";
    if (e && e.sty && doc.tstyles && doc.tstyles[e.sty]) nm = doc.tstyles[e.sty].name;
    info.styles[nm] = 1;
    return nm;
  }
  function useLayer(e, info) {
    var nm = e && e.layer != null ? String(e.layer) : "0";
    if (!nm || /[\r\n]/.test(nm)) nm = "0";
    info.layers[nm] = 1;
    return nm;
  }
  function dnumOf(v) {
    var CAD = null;
    try { CAD = getCAD(); } catch (e) { CAD = null; }
    if (CAD && typeof CAD.dnum === "function") { try { return String(CAD.dnum(v)); } catch (e2) { if (typeof __sw === "function") __sw(e2); } }
    var s = Math.abs(v) >= 1000 ? String(Math.round(v * 1000) / 1000) : v.toFixed(3);
    return s.replace(/\.?0+$/, "") || "0";
  }

  /* ------------------------------------------------------------------
   * الأبعاد (DIM): نفس هندسة التطبيق + نص القياس + رأس السهم
   * ------------------------------------------------------------------ */
  /* نفس dimDefaultTxt بتاع التطبيق: 2.5 مم بوحدات الرسمة حسب $INSUNITS */
  function defaultTxtH(doc) {
    var iu = (doc && Number.isInteger(doc.insunits)) ? doc.insunits : 0;
    var mmPerUnit = iu === 4 ? 1 : iu === 5 ? 10 : iu === 6 ? 1000 : 1;
    return 2.5 / mmPerUnit;
  }
  function dimTextValue(L, st) {
    if (st && st.dec != null && st.dec !== "auto" && Number.isInteger(+st.dec) && +st.dec >= 0 && +st.dec <= 6) return L.toFixed(+st.dec);
    if (st && st.whole === true) return String(Math.round(L));
    return dnumOf(L);
  }
  function dimParts(doc, e) {
    var g = null;
    try { g = doc.dimensionGeometry(e.id); } catch (err) { return null; }
    if (!g || !g.points || !g.points[0] || !g.points[1]) return null;
    var L = g.measurement;
    if (!(L > 0) || !isFinite(L)) return null;
    var st = e.style || {};
    var th = (+st.th > 0 ? +st.th : defaultTxtH(doc)), sc = (+st.sc > 0 ? +st.sc : 1);
    var h = th * sc; // التطبيق بيرسم نص البعد بارتفاع dimH()*th*sc وdimH = 1، يعني الارتفاع = th*sc بوحدات الرسمة
    var q0 = g.points[0], q1 = g.points[1];
    var dx = q1[0] - q0[0], dy = q1[1] - q0[1], len = Math.hypot(dx, dy);
    if (!(len > 0)) return null;
    var ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    var ang = Math.atan2(dy, dx) * 180 / Math.PI;
    if (ang > 90 || ang <= -90) ang += 180;
    ang = ((ang % 360) + 360) % 360;
    var s = dimTextValue(L, st);
    var K = h;
    var lines = [];
    (g.lines || []).forEach(function (q) { if (q && arr2(q[0]) && arr2(q[1])) lines.push([q[0], q[1]]); });
    // رأس السهم على طرفي خط البعد (نفس رسم التطبيق)
    [[q0, 1], [q1, -1]].forEach(function (pr) {
      var p = pr[0], dr = pr[1];
      lines.push([p, [p[0] + dr * ux * K * 0.8 + nx * K * 0.25, p[1] + dr * uy * K * 0.8 + ny * K * 0.25]]);
      lines.push([p, [p[0] + dr * ux * K * 0.8 - nx * K * 0.25, p[1] + dr * uy * K * 0.8 - ny * K * 0.25]]);
    });
    var mid = [(q0[0] + q1[0]) / 2 + nx * h * 0.6, (q0[1] + q1[1]) / 2 + ny * h * 0.6];
    var tw = h * 0.3 * s.length, r = ang * Math.PI / 180;
    var tp = [mid[0] - Math.cos(r) * tw, mid[1] - Math.sin(r) * tw];
    return { lines: lines, L: L, text: { p: tp, h: h, s: s, rot: ang } };
  }

  /* ------------------------------------------------------------------
   * تقريب القطع الناقص بخط متعدد (R12 مفيهوش ELLIPSE)
   * ------------------------------------------------------------------ */
  function ellipsePts(e) {
    var TAU = Math.PI * 2, sw = e.p1 - e.p0;
    if (!(sw > 1e-9)) sw = TAU;
    if (sw > TAU) sw = TAU;
    var n = Math.max(24, Math.min(360, Math.ceil(sw / TAU * 128)));
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = e.p0 + sw * i / n, ct = Math.cos(t), st = Math.sin(t);
      out.push([e.c[0] + e.m[0] * ct - e.ratio * e.m[1] * st, e.c[1] + e.m[1] * ct + e.ratio * e.m[0] * st]);
    }
    return { pts: out, full: sw >= TAU - 1e-9 };
  }

  /* ------------------------------------------------------------------
   * تقريب SPLINE بخط متعدد (de Boor). بيرجّع null لو البيانات مش سليمة.
   * ------------------------------------------------------------------ */
  function splinePts(pairs) {
    var g = {}, all = {};
    pairs.forEach(function (p) { if (g[p[0]] == null) g[p[0]] = p[1]; (all[p[0]] = all[p[0]] || []).push(p[1]); });
    var deg = parseInt(g[71], 10), flags = parseInt(g[70] || "0", 10);
    var xs = (all[10] || []).map(Number), ys = (all[20] || []).map(Number), zs = (all[30] || []).map(Number);
    var kn = (all[40] || []).map(Number);
    var w = (flags & 4) ? (all[41] || []).map(Number) : null;
    var n = xs.length;
    if (!(deg >= 1 && deg <= 3) || !(n >= deg + 1)) return null;
    if (ys.length !== n || kn.length !== n + deg + 1) return null;
    if (zs.length && zs.some(function (z) { return Math.abs(z) > 1e-9; })) return null;
    if (g[210] != null && (Math.abs(+g[210]) > 1e-9 || Math.abs(+g[220] || 0) > 1e-9 || Math.abs((g[230] == null ? 1 : +g[230]) - 1) > 1e-9)) return null;
    if (w && w.length !== n) return null;
    var ctrl = [], i;
    for (i = 0; i < n; i++) { if (!isFinite(xs[i]) || !isFinite(ys[i])) return null; ctrl.push([xs[i], ys[i], w ? (isFinite(w[i]) && w[i] !== 0 ? w[i] : 1) : 1]); }
    for (i = 0; i < kn.length; i++) if (!isFinite(kn[i])) return null;
    for (i = 1; i < kn.length; i++) if (kn[i] < kn[i - 1]) return null;
    function at(u) {
      var s = deg;
      for (var j = deg; j < n; j++) { if (u >= kn[j] && u < kn[j + 1]) { s = j; break; } }
      if (u >= kn[n]) s = n - 1;
      var d = [], j2, j3;
      for (j2 = 0; j2 <= deg; j2++) { var c0 = ctrl[s - deg + j2]; if (!c0) return null; d.push([c0[0] * c0[2], c0[1] * c0[2], c0[2]]); }
      for (var r = 1; r <= deg; r++) {
        for (j3 = deg; j3 >= r; j3--) {
          var i3 = s - deg + j3, den = kn[i3 + deg - r + 1] - kn[i3];
          var a = den > 1e-12 ? (u - kn[i3]) / den : 0;
          d[j3] = [(1 - a) * d[j3 - 1][0] + a * d[j3][0], (1 - a) * d[j3 - 1][1] + a * d[j3][1], (1 - a) * d[j3 - 1][2] + a * d[j3][2]];
        }
      }
      var ww = d[deg][2];
      if (Math.abs(ww) < 1e-12) return null;
      return [d[deg][0] / ww, d[deg][1] / ww];
    }
    var pts = [], first = at(kn[deg]);
    if (!first) return null;
    pts.push(first);
    for (var s2 = deg; s2 < n; s2++) {
      if (!(kn[s2 + 1] > kn[s2])) continue;
      for (var k = 1; k <= 8; k++) {
        var u = kn[s2] + (kn[s2 + 1] - kn[s2]) * k / 8;
        if (k === 8 && s2 === n - 1) u = kn[n];
        var q = at(u);
        if (q) pts.push(q);
      }
    }
    if (pts.length < 2) return null;
    return { pts: pts, closed: (flags & 1) === 1 };
  }

  /* ------------------------------------------------------------------
   * MTEXT -> TEXT (R12)
   * ------------------------------------------------------------------ */
  function mtextToText(pairs, layer, out, info, sty) {
    var g = {}, chunks = [];
    pairs.forEach(function (p) {
      if (p[0] === 3) chunks.push(String(p[1]));
      else if (g[p[0]] == null) g[p[0]] = p[1];
    });
    var raw = chunks.join("") + String(g[1] == null ? "" : g[1]);
    var h = +g[40]; if (!(h > 0)) h = 1;
    var px = +g[10] || 0, py = +g[20] || 0;
    var rot = +g[50] || 0, att = parseInt(g[71] || "1", 10) || 1;
    var lines = [];
    plainMtext(raw).split("\n").forEach(function (ln) { chunkText(ln, 200).forEach(function (c) { lines.push(c); }); });
    if (!lines.length) return;
    var lh = h * 1.667, total = lines.length * lh;
    var vadj = att >= 7 ? 1 : (att >= 4 ? 0.5 : 0);
    var y0 = py + total * vadj - h;
    lines.forEach(function (ln, i) {
      if (!ln.length) return;
      out.push({ type: "TEXT", codes: [[8, layer], [10, px], [20, y0 - i * lh], [30, 0], [40, h], [1, ln], [50, rot], [7, sty]] });
    });
  }

  /* ------------------------------------------------------------------
   * كيان مدعوم -> سجلات DXF
   * ------------------------------------------------------------------ */
  function convEnt(doc, e, P, ctx, out, info) {
    if (!e || !e.t) return;
    var layer = useLayer(e, info);
    var rgb = (e.handle && info.tc && info.tc[e.handle] != null) ? info.tc[e.handle] : null;
    var hnd = (e.handle && /^[0-9A-F]+$/i.test(String(e.handle))) ? String(e.handle).toUpperCase() : null;
    function base(extra) {
      var c = [[100, "AcDbEntity"], [8, layer]], col = (e.col != null && e.col !== 256) ? +e.col : null;
      if (e.lt) c.push([6, e.lt]);
      if (rgb != null) {
        if (P.truecolor) c.push([420, rgb]);
        else { col = nearestACI(rgb); ctx.bump("truecolor"); }
      }
      if (col != null) c.push([62, col]);
      if (e.lw != null) { if (P.lineweight) c.push([370, Math.round(e.lw * 100)]); else ctx.bump("lwDropped"); }
      return c.concat(extra || []);
    }
    function put(type, codes) { out.push({ type: type, codes: codes, handle: hnd }); }

    if (e.t === "LINE") {
      if (!arr2(e.a) || !arr2(e.b)) { ctx.bump("invalid"); return; }
      var z = isFin(e.z) ? e.z : 0;
      put("LINE", base([[100, "AcDbLine"], [10, e.a[0]], [20, e.a[1]], [30, z], [11, e.b[0]], [21, e.b[1]], [31, z]]));
      ctx.bump("line");
    }
    else if (e.t === "PLINE") {
      var pts = (e.pts || []).filter(arr2);
      if (pts.length < 2) { ctx.bump("invalid"); return; }
      if (P.lwpoly) {
        var c1 = base([[100, "AcDbPolyline"], [90, pts.length], [70, e.closed ? 1 : 0]]);
        pts.forEach(function (p, i) { c1.push([10, p[0]], [20, p[1]]); var b = e.bul && e.bul[i]; if (b && Math.abs(b) > 1e-12) c1.push([42, b]); });
        put("LWPOLYLINE", c1);
        ctx.bump("lwpoly");
      } else {
        put("POLYLINE", [[8, layer], [66, 1], [10, 0], [20, 0], [30, 0], [70, e.closed ? 1 : 0]]);
        pts.forEach(function (p, i) {
          var vc = [[8, layer], [10, p[0]], [20, p[1]], [30, 0]], b = e.bul && e.bul[i];
          if (b && Math.abs(b) > 1e-12) vc.push([42, b]);
          vc.push([70, 0]);
          out.push({ type: "VERTEX", codes: vc, handle: null });
        });
        out.push({ type: "SEQEND", codes: [[8, layer]], handle: null });
        ctx.bump("polyToPolyline");
      }
    }
    else if (e.t === "CIRCLE") {
      if (!arr2(e.c) || !(e.r > 0)) { ctx.bump("invalid"); return; }
      put("CIRCLE", base([[100, "AcDbCircle"], [10, e.c[0]], [20, e.c[1]], [30, isFin(e.z) ? e.z : 0], [40, e.r]]));
      ctx.bump("circle");
    }
    else if (e.t === "ARC") {
      if (!arr2(e.c) || !(e.r > 0)) { ctx.bump("invalid"); return; }
      put("ARC", base([[100, "AcDbCircle"], [10, e.c[0]], [20, e.c[1]], [30, isFin(e.z) ? e.z : 0], [40, e.r], [100, "AcDbArc"], [50, e.a0], [51, e.a1]]));
      ctx.bump("arc");
    }
    else if (e.t === "POINT") {
      if (!arr2(e.p)) { ctx.bump("invalid"); return; }
      put("POINT", base([[100, "AcDbPoint"], [10, e.p[0]], [20, e.p[1]], [30, isFin(e.z) ? e.z : 0]]));
      ctx.bump("point");
    }
    else if (e.t === "ELLIPSE") {
      if (!arr2(e.c) || !arr2(e.m) || !(e.ratio > 0)) { ctx.bump("invalid"); return; }
      if (P.ellipse) {
        put("ELLIPSE", base([[100, "AcDbEllipse"], [10, e.c[0]], [20, e.c[1]], [30, isFin(e.z) ? e.z : 0], [11, e.m[0]], [21, e.m[1]], [31, 0], [210, 0], [220, 0], [230, 1], [40, Math.min(1, e.ratio)], [41, e.p0], [42, e.p1]]));
        ctx.bump("ellipse");
      } else {
        var ep = ellipsePts(e);
        put("POLYLINE", [[8, layer], [66, 1], [10, 0], [20, 0], [30, 0], [70, ep.full ? 1 : 0]]);
        ep.pts.forEach(function (p) { out.push({ type: "VERTEX", codes: [[8, layer], [10, p[0]], [20, p[1]], [30, 0], [70, 0]], handle: null }); });
        out.push({ type: "SEQEND", codes: [[8, layer]], handle: null });
        ctx.bump("ellipseToPoly");
      }
    }
    else if (e.t === "TEXT") {
      var s = e.s == null ? "" : String(e.s), h = +e.h;
      if (!(h > 0) || !arr2(e.p)) { ctx.bump("invalid"); return; }
      var st = styName(doc, e, info), rot = +e.rot || 0, tz = isFin(e.z) ? e.z : 0, i2;
      if (P.mtext && s.length > 250) {
        var parts = [], curP = "", curN = 0;
        for (i2 = 0; i2 < s.length; i2++) {
          var ch = s.charAt(i2), wgt = ch.charCodeAt(0) > 0x7f ? 7 : 1;
          if (curN + wgt > 240 && curP) { parts.push(curP); curP = ""; curN = 0; }
          curP += ch; curN += wgt;
        }
        if (curP) parts.push(curP);
        var cm = base([[100, "AcDbMText"], [10, e.p[0]], [20, e.p[1]], [30, tz], [40, h], [41, 0], [71, 1], [7, st]]);
        if (rot) cm.push([50, rot]);
        for (i2 = 0; i2 + 1 < parts.length; i2++) cm.push([3, parts[i2]]);
        cm.push([1, parts[parts.length - 1]]);
        put("MTEXT", cm);
        ctx.bump("mtextLong");
      } else if (!P.mtext && s.length > 200) {
        var chs = chunkText(s, 200), lh = h * 1.667;
        chs.forEach(function (ln, i3) {
          out.push({ type: "TEXT", codes: [[8, layer], [10, e.p[0]], [20, e.p[1] - i3 * lh], [30, tz], [40, h], [1, ln], [50, rot], [7, st]] });
        });
        ctx.bump("textSplit");
      } else {
        var ct = base([[100, "AcDbText"], [10, e.p[0]], [20, e.p[1]], [30, tz], [40, h], [1, s]]);
        if (rot) ct.push([50, rot]);
        ct.push([7, st], [100, "AcDbText"]);
        put("TEXT", ct);
      }
      ctx.bump("text");
    }
    else if (e.t === "HATCH") {
      var hp = (e.pts || []).filter(arr2);
      if (hp.length < 3) { ctx.bump("invalid"); return; }
      if (!P.hatch) { ctx.bump("hatchDropped"); return; }
      var ch2 = base([[100, "AcDbHatch"], [10, 0], [20, 0], [30, 0], [210, 0], [220, 0], [230, 1], [2, "SOLID"], [70, 1], [71, 0], [91, 1], [92, 3], [72, 0], [73, 1], [93, hp.length]]);
      hp.forEach(function (p) { ch2.push([10, p[0]], [20, p[1]]); });
      ch2.push([97, 0], [75, 0], [76, 1], [47, 1], [98, 0]);
      put("HATCH", ch2);
      ctx.bump("hatch");
    }
    else if (e.t === "INSERT") {
      var nm = String(e.name || "");
      if (!info.blockSet[nm]) { ctx.bump("blockMissing"); return; }
      info.usedBlocks[nm] = 1;
      if (!arr2(e.p)) { ctx.bump("invalid"); return; }
      var sc = +e.s > 0 ? +e.s : 1;
      var ci = base([[100, "AcDbBlockReference"], [2, nm], [10, e.p[0]], [20, e.p[1]], [30, 0], [41, sc], [42, sc], [43, sc]]);
      if (e.rot) ci.push([50, e.rot]);
      put("INSERT", ci);
      ctx.bump("insert");
    }
    else if (e.t === "DIM") {
      var dg = dimParts(doc, e);
      if (!dg) { ctx.bump("dimOrphan"); return; }
      var dly = layer, dst = "STANDARD", di, i4;
      if (P.sub) {
        var bnm = "*D" + (++info.dimN), brecs = [];
        dg.lines.forEach(function (l) { brecs.push({ type: "LINE", codes: [[100, "AcDbEntity"], [8, dly], [100, "AcDbLine"], [10, l[0][0]], [20, l[0][1]], [30, 0], [11, l[1][0]], [21, l[1][1]], [31, 0]], handle: null }); });
        brecs.push({ type: "TEXT", codes: [[100, "AcDbEntity"], [8, dly], [100, "AcDbText"], [10, dg.text.p[0]], [20, dg.text.p[1]], [30, 0], [40, dg.text.h], [1, dg.text.s], [50, dg.text.rot], [7, "STANDARD"], [100, "AcDbText"]], handle: null });
        info.dimBlocks.push({ name: bnm, base: [0, 0, 0], ents: brecs, flag: 1 });
        var g0 = dg.lines[0][0], g1 = dg.lines[1][0];
        var ang = e.kind === "horizontal" ? 0 : e.kind === "vertical" ? 90 : (function () {
          var dx = g1[0] - g0[0], dy = g1[1] - g0[1], a = Math.atan2(dy, dx) * 180 / Math.PI;
          if (a > 90 || a <= -90) a += 180;
          return ((a % 360) + 360) % 360;
        })();
        var payload = "";
        try {
          payload = JSON.stringify({ v: 1, kind: e.kind, refs: e.refs, offset: e.offset, status: e.status, style: e.style, lastResolved: e.lastResolved });
        } catch (err) { payload = ""; }
        var cd = base([[100, "AcDbDimension"], [2, bnm], [70, e.kind === "aligned" ? 33 : 32], [3, dst],
          [10, (dg.lines[2] ? (dg.lines[2][0][0] + dg.lines[2][1][0]) / 2 : dg.text.p[0])], [20, (dg.lines[2] ? (dg.lines[2][0][1] + dg.lines[2][1][1]) / 2 : dg.text.p[1])], [30, 0],
          [11, dg.text.p[0]], [21, dg.text.p[1]], [31, 0],
          [100, "AcDbAlignedDimension"],
          [13, g0[0]], [23, g0[1]], [33, 0], [14, g1[0]], [24, g1[1]], [34, 0], [50, ang]]);
        if (e.kind !== "aligned") cd.push([100, "AcDbRotatedDimension"]);
        if (payload) {
          cd.push([1001, "OSACAD_ASSOC"], [1000, "OSACAD_DIM_XDATA_V1"]);
          for (i4 = 0; i4 < payload.length; i4 += 240) cd.push([1000, payload.slice(i4, i4 + 240)]);
        }
        put("DIMENSION", cd);
        ctx.bump("dimBlock");
      } else {
        dg.lines.forEach(function (l) { out.push({ type: "LINE", codes: [[8, dly], [10, l[0][0]], [20, l[0][1]], [30, 0], [11, l[1][0]], [21, l[1][1]], [31, 0]], handle: null }); });
        out.push({ type: "TEXT", codes: [[8, dly], [10, dg.text.p[0]], [20, dg.text.p[1]], [30, 0], [40, dg.text.h], [1, dg.text.s], [50, dg.text.rot], [7, "STANDARD"]], handle: null });
        ctx.bump("dimExploded");
      }
    }
    else { ctx.bump("unknownEnt"); }
  }

  /* ------------------------------------------------------------------
   * ترقية POLYLINE (R12) إلى LWPOLYLINE عند الهدف الحديث: نفس الهندسة
   * لكن الخط يبقى قابل للتعديل في التطبيق. لو فيه أي حاجة مش بسيطة
   * (أوزان، أبعاد ثلاثية، رؤوس مش مستقيمة) السجل بيفضل زي ما هو.
   * ------------------------------------------------------------------ */
  function g1(pairs, code) {
    for (var i = 0; i < pairs.length; i++) if (pairs[i][0] === code) return pairs[i][1];
    return null;
  }
  function polyToLw(poly, verts) {
    var p = poly.pairs, flags = parseInt(g1(p, 70) || "0", 10);
    if (flags & ~1) return null;
    if (verts.length < 2) return null;
    var layer = String(g1(p, 8) == null ? "0" : g1(p, 8)).trim() || "0";
    var codes = [[100, "AcDbEntity"], [8, layer]];
    var lt = g1(p, 6); if (lt) codes.push([6, String(lt)]);
    var col = g1(p, 62); if (col != null && +col !== 256) codes.push([62, +col]);
    var lw = g1(p, 370); if (lw != null) codes.push([370, parseInt(lw, 10)]);
    codes.push([100, "AcDbPolyline"], [90, verts.length], [70, (flags & 1) ? 1 : 0]);
    for (var i = 0; i < verts.length; i++) {
      var vp = verts[i].pairs, vf = parseInt(g1(vp, 70) || "0", 10);
      if (vf !== 0) return null;
      if (g1(vp, 40) != null || g1(vp, 41) != null) return null;
      var x = +g1(vp, 10), y = +g1(vp, 20), z = +g1(vp, 30) || 0;
      if (!isFinite(x) || !isFinite(y) || Math.abs(z) > 1e-9) return null;
      codes.push([10, x], [20, y]);
      var b = +g1(vp, 42);
      if (isFinite(b) && Math.abs(b) > 1e-12) codes.push([42, b]);
    }
    return { type: "LWPOLYLINE", codes: codes, handle: null };
  }
  function upgradePolylines(recs, ctx) {
    var out = [], i = 0;
    while (i < recs.length) {
      var r = recs[i];
      if (!(r.raw && String(r.type).toUpperCase() === "POLYLINE")) { out.push(r); i++; continue; }
      var j = i + 1, verts = [];
      while (j < recs.length && recs[j].raw && String(recs[j].type).toUpperCase() === "VERTEX") { verts.push(recs[j]); j++; }
      var hasSeq = j < recs.length && recs[j].raw && String(recs[j].type).toUpperCase() === "SEQEND";
      var conv = hasSeq ? polyToLw(r, verts) : null;
      if (conv) { out.push(conv); ctx.bump("polyUpgraded"); i = j + 1; }
      else { out.push(r); i++; }
    }
    return out;
  }

  /* ------------------------------------------------------------------
   * كيان مش مدعوم في النموذج (raw) -> سجلات
   * ------------------------------------------------------------------ */
  function convRaw(doc, r, P, ctx, out, info) {
    var type = String(r.type || "").toUpperCase();
    if (!type) return;
    var g = {};
    r.pairs.forEach(function (p) { if (g[p[0]] == null) g[p[0]] = p[1]; });
    var layer = String(g[8] == null ? "0" : g[8]).trim() || "0";
    if (/[\r\n]/.test(layer)) layer = "0";
    info.layers[layer] = 1;
    if (type === "INSERT" || type === "DIMENSION") {
      var bn = String(g[2] == null ? "" : g[2]).trim();
      if (bn) {
        if (!info.blockSet[bn]) { ctx.bump("blockMissing"); return; }
        info.usedBlocks[bn] = 1;
      }
    }
    if (P.sub) { out.push({ raw: true, type: type, pairs: r.pairs }); return; }
    if (type === "MTEXT") { mtextToText(r.pairs, layer, out, info, "STANDARD"); ctx.bump("mtextToText"); return; }
    if (type === "SPLINE") {
      var sp = splinePts(r.pairs);
      if (!sp) { ctx.bump("splineDropped"); return; }
      out.push({ type: "POLYLINE", codes: [[8, layer], [66, 1], [10, 0], [20, 0], [30, 0], [70, sp.closed ? 1 : 0]], handle: null });
      sp.pts.forEach(function (p) { out.push({ type: "VERTEX", codes: [[8, layer], [10, p[0]], [20, p[1]], [30, 0], [70, 0]], handle: null }); });
      out.push({ type: "SEQEND", codes: [[8, layer]], handle: null });
      ctx.bump("splineApprox");
      return;
    }
    if (type === "HATCH") { ctx.bump("hatchDropped"); return; }
    if (type === "DIMENSION") { ctx.bump("dimRawExploded"); return; }
    if (type === "SOLID" || type === "TRACE" || type === "3DFACE" || type === "POINT" || type === "INSERT" || type === "POLYLINE" || type === "VERTEX" || type === "SEQEND") {
      out.push({ raw: true, type: type, pairs: r.pairs });
      return;
    }
    ctx.bump("dropped:" + type);
  }

  /* R12: أبعاد محفوظة كنص خام (DIMENSION) بتتحول لهندستها (خطوط + نصوص)
     بدل ما تتشال، عشان الرسمة تفضل شبه الأصل. */
  function explodeDims(doc, ctx, out, info) {
    var CAD = null;
    try { CAD = getCAD(); } catch (e) { return; }
    if (!CAD || typeof CAD.dimGeom !== "function") return;
    var gs = [];
    try { gs = CAD.dimGeom(doc) || []; } catch (e2) { gs = []; }
    var layer = info.dimLayer || "0";
    gs.forEach(function (q) {
      if (q.t === "LINE" && arr2(q.a) && arr2(q.b)) {
        out.push({ type: "LINE", codes: [[8, layer], [10, q.a[0]], [20, q.a[1]], [30, 0], [11, q.b[0]], [21, q.b[1]], [31, 0]], handle: null });
      } else if (q.t === "SOLID" && q.pts && q.pts.length === 4) {
        var c = [[8, layer]];
        [10, 11, 12, 13].forEach(function (k, i) { c.push([k, q.pts[i][0]], [k + 10, q.pts[i][1]], [k + 20, 0]); });
        out.push({ type: "SOLID", codes: c, handle: null });
      } else if (q.t === "DTEXT" && arr2(q.p) && q.h > 0) {
        out.push({ type: "TEXT", codes: [[8, layer], [10, q.p[0]], [20, q.p[1]], [30, 0], [40, q.h], [1, String(q.s || "")], [50, q.rot || 0], [7, "STANDARD"]], handle: null });
      }
    });
  }

  var LT_STD = { CONTINUOUS: { desc: "Solid line", pat: [] }, DASHED: { desc: "Dashed", pat: [0.5, -0.25] }, HIDDEN: { desc: "Hidden", pat: [0.25, -0.125] }, CENTER: { desc: "Center", pat: [1.25, -0.25, 0.25, -0.25] } };

  function ltName(doc, nm) {
    if (!nm) return "CONTINUOUS";
    var U = String(nm).toUpperCase();
    if (LT_STD[U]) return U;
    if (doc.xlt && doc.xlt[U]) return String(doc.xlt[U].name);
    return "CONTINUOUS";
  }

  function emitRec(W, r) {
    if (r.raw) W.rawRec(r.type, r.pairs);
    else W.rec(r.type, r.codes, { handle: r.handle });
  }

  /* ------------------------------------------------------------------
   * بناء نص DXF كامل
   * ------------------------------------------------------------------ */
  function buildDxf(doc, P, ctx, info, entRecs, rawRecs, blocks) {
    var W = new Writer(P, ctx), i, nm, k;

    function scanH(v) { var n = parseInt(String(v).trim(), 16); if (isFinite(n) && n > W.hn) W.hn = n; }
    (doc.raw || []).forEach(function (r) { r.pairs.forEach(function (p) { if (p[0] === 5 || p[0] === 105) scanH(p[1]); }); });
    (doc.ents || []).forEach(function (e) { if (e.handle) scanH(e.handle); });
    if (doc.xraw && doc.xraw.blocks) doc.xraw.blocks.forEach(function (b) { b.ents.forEach(function (q) { q.pairs.forEach(function (p) { if (p[0] === 5) scanH(p[1]); }); }); });

    var BB = (function () {
      var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      var put = function (x, y) { if (!isFinite(x) || !isFinite(y)) return; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
      (doc.ents || []).forEach(function (e) {
        if (e.t === "LINE") { put(e.a[0], e.a[1]); put(e.b[0], e.b[1]); }
        else if (e.t === "CIRCLE" || e.t === "ARC") { put(e.c[0] - e.r, e.c[1] - e.r); put(e.c[0] + e.r, e.c[1] + e.r); }
        else if (e.t === "PLINE" || e.t === "HATCH") { (e.pts || []).forEach(function (q) { put(q[0], q[1]); }); }
        else if (e.t === "TEXT") { var TR = (Number(e.h) || 0) * (String(e.s == null ? "" : e.s).length * 0.9 + 2); put(e.p[0] - TR, e.p[1] - TR); put(e.p[0] + TR, e.p[1] + TR); }   /* 0.31.477: same box rule as the main writer, so a text-only file is not written with a point for extents */
        else if (e.t === "INSERT" || e.t === "POINT") { put(e.p[0], e.p[1]); }
        else if (e.t === "ELLIPSE") { var mx = Math.abs(e.m[0]) + Math.abs(e.m[1]); put(e.c[0] - mx, e.c[1] - mx); put(e.c[0] + mx, e.c[1] + mx); }
        else if (e.t === "DIM") { var dg = dimParts(doc, e); if (dg) dg.lines.forEach(function (l) { put(l[0][0], l[0][1]); put(l[1][0], l[1][1]); }); }
      });
      /* الكيانات المحفوظة كنص خام (MTEXT/SPLINE/HATCH/DIMENSION ...) بتشارك في الحدود كمان */
      (doc.raw || []).forEach(function (r) {
        var px = null;
        r.pairs.forEach(function (p) {
          if (p[0] === 10 || p[0] === 11 || p[0] === 13 || p[0] === 14) { var v = +p[1]; px = isFinite(v) ? v : null; }
          else if ((p[0] === 20 || p[0] === 21 || p[0] === 23 || p[0] === 24) && px != null) put(px, +p[1]);
        });
      });
      if (!isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }
      return { x0: x0, y0: y0, x1: x1, y1: y1 };
    })();

    var HS = {};
    if (P.handles) ["modelBR", "paperBR", "rootDict", "layDict", "layModel", "layPaper", "plotM", "plotP", "vportT", "viewT", "ucsT"].forEach(function (n2) { HS[n2] = W.H(); });
    var allNames = ["*Model_Space", "*Paper_Space"].concat(blocks.map(function (b) { return b.name; }));
    var brh = {};
    if (P.handles) allNames.forEach(function (n2) { if (!brh[n2]) brh[n2] = W.H(); });

    /* ---------------- HEADER ---------------- */
    W.g(0, "SECTION"); W.g(2, "HEADER");
    W.g(9, "$ACADVER"); W.g(1, P.acad);
    if (P.handles) { W.g(9, "$HANDSEED"); W.g(5, "__HS__"); }
    if (!P.utf8) { W.g(9, "$DWGCODEPAGE"); W.g(3, "ANSI_1252"); }
    W.g(9, "$INSBASE"); W.g(10, 0); W.g(20, 0); W.g(30, 0);
    W.g(9, "$EXTMIN"); W.g(10, BB.x0); W.g(20, BB.y0); W.g(30, 0);
    W.g(9, "$EXTMAX"); W.g(10, BB.x1); W.g(20, BB.y1); W.g(30, 0);
    W.g(9, "$LIMMIN"); W.g(10, BB.x0); W.g(20, BB.y0);
    W.g(9, "$LIMMAX"); W.g(10, BB.x1); W.g(20, BB.y1);
    if (P.insunits) { W.g(9, "$INSUNITS"); W.g(70, Number.isInteger(doc.insunits) && doc.insunits >= 0 && doc.insunits <= 20 ? doc.insunits : 0); } /* 0.31.399: an unknown unit is written as unitless (0), not as metres: a wrong unit in the header is a factor of a thousand in every number the next program reads */
    W.g(9, "$LTSCALE"); W.g(40, (doc.hdr && doc.hdr.LTSCALE > 0) ? doc.hdr.LTSCALE : 1);
    if (!P.sub) {
      W.g(9, "$TEXTSTYLE"); W.g(7, "STANDARD");
      W.g(9, "$CLAYER"); W.g(8, (doc.cur && info.layers[doc.cur]) ? doc.cur : (info.layers["0"] ? "0" : Object.keys(info.layers)[0] || "0"));
      W.g(9, "$DIMSTYLE"); W.g(2, "STANDARD");
    }
    if (doc.hdr) {
      ["LUNITS", "LUPREC", "AUNITS", "AUPREC", "PDMODE", "PDSIZE"].forEach(function (hv) {
        if (doc.hdr[hv] != null) { W.g(9, "$" + hv); W.g(hv === "PDSIZE" || hv === "LTSCALE" ? 40 : 70, doc.hdr[hv]); }
      });
      if (P.measurement && doc.hdr.MEASUREMENT != null) { W.g(9, "$MEASUREMENT"); W.g(70, doc.hdr.MEASUREMENT); }
    }
    W.g(0, "ENDSEC");

    /* ---------------- TABLES ---------------- */
    W.g(0, "SECTION"); W.g(2, "TABLES");

    var xlt = [], xltSeen = {};
    Object.keys(doc.xlt || {}).forEach(function (key) { var D = doc.xlt[key]; if (!D || !D.name || LT_STD[String(D.name).toUpperCase()]) return; if (xltSeen[String(D.name).toUpperCase()]) return; xltSeen[String(D.name).toUpperCase()] = 1; xlt.push(D); });

    var tabH = { LTYPE: P.handles ? W.H() : null, LAYER: P.handles ? W.H() : null, STYLE: P.handles ? W.H() : null };
    var ltypeNames = ["CONTINUOUS", "DASHED", "HIDDEN", "CENTER"].concat(xlt.map(function (D) { return D.name; }));
    W.table("LTYPE", ltypeNames.length, tabH.LTYPE);
    ltypeNames.forEach(function (n2, idx) {
      var D = LT_STD[String(n2).toUpperCase()] || xlt.filter(function (q) { return String(q.name).toUpperCase() === String(n2).toUpperCase(); })[0];
      if (!D) D = LT_STD.CONTINUOUS;
      var pat = D.pat || [];
      var codes = [[100, "AcDbSymbolTableRecord"], [100, "AcDbLinetypeTableRecord"], [2, n2], [70, 0], [3, D.desc || n2], [72, 65], [73, pat.length], [40, pat.reduce(function (a, b) { return a + Math.abs(b); }, 0)]];
      pat.forEach(function (v) { codes.push([49, v], [74, 0]); });
      W.sym("LTYPE", codes, tabH.LTYPE);
    });
    W.o.push("0", "ENDTAB");

    var layerNames = Object.keys(info.layers);
    layerNames.forEach(function (n2) { if (!doc.layers[n2]) doc.layers[n2] = { color: 7 }; });
    W.table("LAYER", layerNames.length, tabH.LAYER);
    layerNames.forEach(function (n2) {
      var L = doc.layers[n2] || { color: 7 }, col = Number.isInteger(L.color) && L.color > 0 ? L.color : 7;
      var hasRgb = Number.isInteger(L.rgb) && L.rgb >= 0 && L.rgb <= 0xFFFFFF;
      if (hasRgb && !P.truecolor) { col = nearestACI(L.rgb); ctx.bump("truecolor"); }
      var codes = [[100, "AcDbSymbolTableRecord"], [100, "AcDbLayerTableRecord"], [2, n2],
        [70, (L.frz ? 1 : 0) | (L.lock ? 4 : 0)], [62, L.off ? -Math.abs(col) : col]];
      if (hasRgb && P.truecolor) codes.push([420, L.rgb]);
      codes.push([6, ltName(doc, L.lt)]);
      if (P.lineweight && L.lw != null) codes.push([370, Math.round(L.lw * 100)]);
      if (L.plot === false && P.sub) codes.push([290, 0]);
      W.sym("LAYER", codes, tabH.LAYER);
    });
    W.o.push("0", "ENDTAB");
    ctx.bump("layers", layerNames.length);

    /* STYLE */
    var stList = [{ name: "STANDARD", h: 0, w: 1, ob: 0, f70: 0, f71: 0, last: 0.2, font: "txt", big: "" }];
    var stSeen = { STANDARD: 1 };
    Object.keys(doc.tstyles || {}).forEach(function (key) {
      var r = doc.tstyles[key];
      if (!r || !r.name) return;
      var U = String(r.name).toUpperCase();
      if (stSeen[U]) return;
      stSeen[U] = 1;
      stList.push(r);
    });
    Object.keys(info.styles || {}).forEach(function (n2) {
      var U = String(n2).toUpperCase();
      if (!stSeen[U]) { stSeen[U] = 1; stList.push({ name: n2, h: 0, w: 1, ob: 0, f70: 0, f71: 0, last: 0.2, font: "txt", big: "" }); }
    });
    var stH = {};
    W.table("STYLE", stList.length, tabH.STYLE);
    stList.forEach(function (r) {
      var codes = [[100, "AcDbSymbolTableRecord"], [100, "AcDbTextStyleTableRecord"], [2, r.name],
        [70, Number.isInteger(r.f70) ? r.f70 : 0], [40, isFin(r.h) ? r.h : 0], [41, isFin(r.w) ? r.w : 1],
        [50, isFin(r.ob) ? r.ob : 0], [71, Number.isInteger(r.f71) ? r.f71 : 0], [42, isFin(r.last) ? r.last : 0.2],
        [3, r.font == null ? "txt" : String(r.font)], [4, r.big == null ? "" : String(r.big)]];
      var h = W.sym("STYLE", codes, tabH.STYLE);
      stH[String(r.name).toUpperCase()] = h;
    });
    W.o.push("0", "ENDTAB");

    /* VPORT */
    W.table("VPORT", 1, HS.vportT);
    var vp = [[100, "AcDbSymbolTableRecord"], [100, "AcDbViewportTableRecord"], [2, "*Active"], [70, 0],
      [10, 0], [20, 0], [11, 1], [21, 1], [12, BB.x0 + (BB.x1 - BB.x0) / 2], [22, BB.y0 + (BB.y1 - BB.y0) / 2],
      [13, 0], [23, 0], [14, 10], [24, 10], [15, 10], [25, 10], [16, 0], [26, 0], [36, 1], [17, 0], [27, 0], [37, 0],
      [40, Math.max(BB.y1 - BB.y0, 1)], [41, 1.5], [42, 50], [43, 0], [44, 0], [50, 0], [51, 0], [71, 0], [72, 1000],
      [73, 1], [74, 3], [75, 0], [76, 0], [77, 0], [78, 0]];
    // أكواد R2000+ في سجل VPORT مش موجودة في R12، فمش بتتكتب فيه
    if (P.sub) vp.push([281, 0], [65, 1], [110, 0], [120, 0], [130, 0], [111, 1], [121, 0], [131, 0], [112, 0], [122, 1], [132, 0], [79, 0], [146, 0]);
    W.sym("VPORT", vp, HS.vportT);
    W.o.push("0", "ENDTAB");

    W.table("VIEW", 0, HS.viewT); W.o.push("0", "ENDTAB");
    W.table("UCS", 0, HS.ucsT); W.o.push("0", "ENDTAB");

    /* APPID */
    var appids = ["ACAD", "OSACAD_ASSOC"];
    W.table("APPID", appids.length, P.handles ? (HS.appT = W.H()) : null);
    appids.forEach(function (n2) {
      W.sym("APPID", [[100, "AcDbSymbolTableRecord"], [100, "AcDbRegAppTableRecord"], [2, n2], [70, 0]], HS.appT);
    });
    W.o.push("0", "ENDTAB");

    /* DIMSTYLE */
    var dsList = [];
    if (P.sub && doc.xraw && doc.xraw.dimstyles && doc.xraw.dimstyles.length) dsList = doc.xraw.dimstyles.slice();
    var dsSeen = {};
    dsList.forEach(function (d) { dsSeen[String(d.name).toUpperCase()] = 1; });
    if (!dsSeen.STANDARD) dsList.unshift({ name: "STANDARD", pairs: [[70, 0]] });
    W.table("DIMSTYLE", dsList.length, P.handles ? (HS.dimT = W.H()) : null);
    if (P.sub) { W.o.push("100", "AcDbDimStyleTable"); W.o.push("71", "0"); }
    dsList.forEach(function (d) {
      var codes = [[100, "AcDbSymbolTableRecord"], [100, "AcDbDimStyleTableRecord"], [2, d.name]];
      (d.pairs || []).forEach(function (p) {
        if (p[0] === 5 || p[0] === 105 || p[0] === 330 || p[0] === 340 || p[0] === 0) return;
        codes.push([p[0], p[1]]);
      });
      W.sym("DIMSTYLE", codes, HS.dimT);
    });
    W.o.push("0", "ENDTAB");

    /* BLOCK_RECORD (من R13 ورايح) */
    if (P.sub) {
      W.table("BLOCK_RECORD", allNames.length, P.handles ? (HS.blockRecT = W.H()) : null);
      allNames.forEach(function (n2) {
        W.sym("BLOCK_RECORD", [[100, "AcDbSymbolTableRecord"], [100, "AcDbBlockTableRecord"], [2, n2], [70, 0]], HS.blockRecT);
      });
      W.o.push("0", "ENDTAB");
    }
    W.g(0, "ENDSEC");

    /* ---------------- BLOCKS ---------------- */
    W.g(0, "SECTION"); W.g(2, "BLOCKS");
    var blockList = [{ name: "*Model_Space", base: [0, 0], ents: [], raw: [], flag: 0 }, { name: "*Paper_Space", base: [0, 0], ents: [], raw: [], flag: 0 }].concat(blocks);
    blockList.forEach(function (b) {
      var bnm = b.name;
      W.o.push("0", "BLOCK");
      if (P.handles) { W.o.push("5", W.H()); W.o.push("330", brh[b.name] || HS.modelBR); }
      if (P.sub) { W.o.push("100", "AcDbEntity"); W.o.push("8", "0"); W.o.push("100", "AcDbBlockBegin"); }
      else W.o.push("8", "0");
      W.o.push("2", W.esc(bnm));
      W.g(70, b.flag || 0);
      W.g(10, b.base && isFin(b.base[0]) ? b.base[0] : 0); W.g(20, b.base && isFin(b.base[1]) ? b.base[1] : 0); W.g(30, 0);
      W.o.push("3", W.esc(bnm)); W.o.push("1", "");
      W.owner = brh[b.name] || HS.modelBR || "0";
      (b.ents || []).forEach(function (r) { emitRec(W, r); });
      (b.raw || []).forEach(function (r) { emitRec(W, r); });
      W.o.push("0", "ENDBLK");
      if (P.handles) { W.o.push("5", W.H()); W.o.push("330", brh[b.name] || HS.modelBR); }
      if (P.sub) { W.o.push("100", "AcDbEntity"); W.o.push("8", "0"); W.o.push("100", "AcDbBlockEnd"); }
      else W.o.push("8", "0");
    });
    W.g(0, "ENDSEC");

    /* ---------------- ENTITIES ---------------- */
    W.g(0, "SECTION"); W.g(2, "ENTITIES");
    W.owner = brh["*Model_Space"] || "0";
    entRecs.forEach(function (r) { emitRec(W, r); });
    rawRecs.forEach(function (r) { emitRec(W, r); });
    W.g(0, "ENDSEC");

    /* ---------------- OBJECTS (R13 ورايح) ---------------- */
    if (P.sub) {
      W.g(0, "SECTION"); W.g(2, "OBJECTS");
      W.o.push("0", "DICTIONARY", "5", HS.rootDict, "330", "0", "100", "AcDbDictionary", "281", "1", "3", "ACAD_LAYOUT", "350", HS.layDict);
      W.o.push("0", "DICTIONARY", "5", HS.layDict, "330", HS.rootDict, "100", "AcDbDictionary", "281", "1");
      W.o.push("3", "Model", "350", HS.layModel, "3", "Layout1", "350", HS.layPaper);
      function layoutObj(h, name, order, brhH, ps) {
        W.o.push("0", "LAYOUT", "5", h, "330", HS.layDict, "100", "AcDbPlotSettings", "1", "", "2", "none_device", "4", "", "6", "");
        W.o.push("40", "0.0", "41", "0.0", "42", "0.0", "43", "0.0", "44", "0.0", "45", "0.0", "46", "0.0", "47", "0.0", "48", "0.0", "49", "0.0");
        W.o.push("140", "0.0", "141", "0.0", "142", "1.0", "143", "1.0", "70", "688", "72", "1", "73", "0", "74", "5", "7", "", "75", "16", "147", "1.0", "148", "0.0", "149", "0.0");
        W.o.push("100", "AcDbLayout", "1", name, "70", ps ? "0" : "1", "71", String(order));
        W.o.push("12", "0.0", "22", "0.0", "32", "0.0");
        W.o.push("14", fnum(BB.x0), "24", fnum(BB.y0), "34", "0.0", "15", fnum(BB.x1), "25", fnum(BB.y1), "35", "0.0");
        W.o.push("146", "0.0", "13", "0.0", "23", "0.0", "33", "0.0", "16", "1.0", "26", "0.0", "36", "0.0", "17", "0.0", "27", "1.0", "37", "0.0");
        W.o.push("76", "0", "340", brhH);
      }
      layoutObj(HS.layModel, "Model", 0, brh["*Model_Space"], false);
      layoutObj(HS.layPaper, "Layout1", 1, brh["*Paper_Space"], true);
      function plotObj(h, name) {
        W.o.push("0", "PLOTSETTINGS", "5", h, "330", HS.layDict, "100", "AcDbPlotSettings", "1", name, "2", "none_device", "4", "", "6", "");
        W.o.push("40", "0.0", "41", "0.0", "42", "0.0", "43", "0.0", "44", "0.0", "45", "0.0", "46", "0.0", "47", "0.0", "48", "0.0", "49", "0.0");
        W.o.push("140", "0.0", "141", "0.0", "142", "1.0", "143", "1.0", "70", "688", "72", "1", "73", "0", "74", "5", "7", "", "75", "16", "147", "1.0", "148", "0.0", "149", "0.0");
      }
      plotObj(HS.plotM, "Model"); plotObj(HS.plotP, "Layout1");
      W.g(0, "ENDSEC");
    }
    W.g(0, "EOF");

    var out = W.o.join("\n") + "\n";
    out = out.replace("__HS__", (W.hn + 1).toString(16).toUpperCase());
    return out;
  }

  /* ------------------------------------------------------------------
   * سجلات الجداول
   * ------------------------------------------------------------------ */
  Writer.prototype.table = function (name, count, handle) {
    this.o.push("0", "TABLE", "2", String(name));
    if (this.p.handles) {
      this.o.push("5", handle || this.H());
      if (this.p.sub) this.o.push("100", "AcDbSymbolTable");
    }
    this.o.push("70", String(count));
  };
  Writer.prototype.sym = function (type, codes, owner) {
    var P = this.p, i, c, v, h = null;
    this.o.push("0", String(type));
    if (P.handles) {
      h = this.H();
      this.o.push(type === "DIMSTYLE" ? "105" : "5", h);
      if (P.sub) this.o.push("330", owner || "0");
    }
    for (i = 0; i < codes.length; i++) {
      c = codes[i][0]; v = codes[i][1];
      if (c === 100 && !P.sub) continue;
      if (c === 420 && !P.truecolor) continue;
      if (c === 370 && !P.lineweight) continue;
      this.g(c, v);
    }
    return h;
  };

  /* ------------------------------------------------------------------
   * التحذيرات المجمّعة في آخر التحويل (بالأرقام)
   * ------------------------------------------------------------------ */
  function summarize(ctx, P) {
    var s = ctx.st;
    function n(k) { return s[k] || 0; }
    if (n("polyToPolyline")) ctx.add("LWPOLYLINE_TO_POLYLINE", n("polyToPolyline") + " خط متعدد اتحول POLYLINE + VERTEX + SEQEND، لأن R12 مفيهوش LWPOLYLINE.");
    if (n("mtextToText")) ctx.add("MTEXT_TO_TEXT", n("mtextToText") + " نص MTEXT اتحول TEXT. التنسيق الغني (خط/لون/ارتفاع جزئي/أعمدة) مش موجود في TEXT، والسطور اتقسمت نصوص مستقلة. المحاذاة الأفقية والعرض مش محفوظين.");
    if (n("hatchDropped")) ctx.add("HATCH_DROPPED", n("hatchDropped") + " هاتش اتشال: R12 مفيهوش HATCH، ومفيش تحويل أمين له (تحويله لخطوط تظليل بيغيّر الرسمة).");
    if (n("truecolor")) ctx.add("TRUE_COLOR_TO_ACI", n("truecolor") + " لون حقيقي (420) اتحول لأقرب لون من الـ256. الفرق البصري ممكن يبان في التدرجات.");
    if (n("polyUpgraded")) ctx.add("POLYLINE_UPGRADED", n("polyUpgraded") + " خط متعدد قديم (POLYLINE) اتحول LWPOLYLINE: نفس النقاط والانحناءات، وبقى قابل للتعديل في التطبيق.");
    if (n("lwDropped")) ctx.add("LINEWEIGHT_DROPPED", n("lwDropped") + " كيان كان فيه وزن خط (370) — R12 مفيهوش أوزان خطوط، فالكيان اترسم بالوزن الافتراضي.");
    if (n("ellipseToPoly")) ctx.add("ELLIPSE_TO_POLYLINE", n("ellipseToPoly") + " قطع ناقص اتحول خط متعدد (حتى 128 ضلع للدورة الكاملة): الشكل قريب مش مطابق رياضياً.");
    if (n("dimBlock")) ctx.add("DIM_AS_BLOCK", n("dimBlock") + " بعد (DIM) اتكتب كـ DIMENSION حقيقي + بلوك رسم متولّد باسم *Dn، وبيانات البعد الترابطي محفوظة في XDATA بتاعة OSACAD. AutoCAD بيعرضه كبعد عادي (مش ترابطي مع الخطوط).");
    if (n("dimExploded")) ctx.add("DIM_EXPLODED", n("dimExploded") + " بعد (DIM) اتفكك لخطوط ونص: R12 مفيهوش البعد الترابطي، والشكل اتحفظ لكن الربط بالكائنات مش محفوظ.");
    if (n("dimRawExploded")) ctx.add("DIM_RAW_EXPLODED", n("dimRawExploded") + " بعد محفوظ كنص خام (DIMENSION) اتحول لهندسته (خطوط/نصوص) بدل ما يتشال؛ الربط بالكائنات ومقاسات الستايل مش محفوظين.");
    if (n("dimOrphan")) ctx.add("DIM_ORPHAN", n("dimOrphan") + " بعد (DIM) مش قادر يحسب هندسته (مرجع ناقص)، فاتشال من الناتج.");
    if (n("splineApprox")) ctx.add("SPLINE_APPROX", n("splineApprox") + " سبلاين اتحول خط متعدد بتقريب نقاط (8 نقاط لكل وصلة). الانحراف مش مقاس، فلو فيه تفاوت مهم راجعه.");
    if (n("splineDropped")) ctx.add("SPLINE_DROPPED", n("splineDropped") + " سبلاين اتشال: بياناته مش سليمة أو ثلاثي الأبعاد/مستوى مائل، ومفيش تحويل أمين ليه في R12.");
    if (n("textSplit")) ctx.add("TEXT_SPLIT", n("textSplit") + " نص أطول من 200 حرف اتقسم كذا سطر TEXT (R12 مفيهوش MTEXT).");
    if (n("mtextLong")) ctx.add("MTEXT_LONG", n("mtextLong") + " نص أطول من 250 حرف اتكتب MTEXT بأجزاء (حد DXF لسطر النص).");
    if (n("blockMissing")) ctx.add("BLOCK_MISSING", n("blockMissing") + " إدراج (INSERT/DIMENSION) اتشال: البلوك اللي بيشاور عليه مش موجود في الملف، وكتابته كانت هتخلي الملف غير صالح.");
    if (n("invalid")) ctx.add("ENTITY_INVALID", n("invalid") + " كيان بأرقام ناقصة/غير صالحة اتشال من الناتج.");
    if (n("unknownEnt")) ctx.add("ENTITY_UNKNOWN", n("unknownEnt") + " كيان من نوع مش معروف للمحوّل اتشال من الناتج.");
    var dropped = Object.keys(s).filter(function (k) { return k.indexOf("dropped:") === 0; });
    if (dropped.length) {
      var parts = dropped.map(function (k) { return k.slice(8) + " × " + s[k]; });
      ctx.add("ENTITY_TYPE_DROPPED", "أنواع كيانات مش موجودة في R12 اتشالت: " + parts.join("، ") + ".");
    }
    if (n("truecolorRaw")) ctx.add("TRUE_COLOR_RAW", n("truecolorRaw") + " لون حقيقي (420) جوه كيان محفوظ كنص خام اتشال لأن الإصدار الهدف مفيهوش 420.");
  }

  /* ------------------------------------------------------------------
   * convertDxf
   * ------------------------------------------------------------------ */
  function convertDxf(text, targetVersion, opts) {
    opts = opts || {};
    var res = { text: "", from: null, to: null, warnings: [], ok: false, stats: {} };
    var P = normTarget(targetVersion);
    if (!P) {
      res.warnings.push({ code: "UNKNOWN_TARGET", message: "إصدار الهدف غير مدعوم: " + String(targetVersion) + ". المدعوم: R12 و2000 و2004 و2007 و2010 (أو AC1009/AC1015/AC1018/AC1021/AC1024)." });
      return res;
    }
    res.to = P.key;
    if (typeof text !== "string" || !text.trim()) {
      res.warnings.push({ code: "EMPTY_INPUT", message: "مفيش نص DXF في المدخل، مفيش تحويل." });
      return res;
    }
    var src = detectVersion(text);
    res.from = src ? (FROM_NAME[src] || src) : "unknown";
    if (src && FROM_NAME[src] === P.key) {
      res.text = text;
      res.ok = true;
      res.warnings.push({ code: "ALREADY_TARGET", message: "الملف أصلاً بإصدار " + P.key + "، رجعناه زي ما هو من غير إعادة كتابة (عشان ما نضيّعش بيانات في رحلة ملهاش لازمة)." });
      return res;
    }
    if (!src) res.warnings.push({ code: "VERSION_UNKNOWN", message: "الملف مفيهوش $ACADVER، فإصداره الأصلي مش معروف؛ اتعاملنا معاه كملف حديث." });
    var CAD;
    try { CAD = getCAD(); } catch (e) {
      res.warnings.push({ code: "NO_CORE", message: "كود الرسمة (cadcore.js) مش محمّل، فمفيش قراءة ولا تحويل: " + (e && e.message) });
      return res;
    }
    var doc;
    try { doc = CAD.loadDXF(text); } catch (e2) {
      res.warnings.push({ code: "NOT_A_DXF", message: "الملف مش DXF صالح، أو تالف/مقطوع: " + (e2 && e2.message) + " — مفيش تحويل." });
      return res;
    }

    var ctx = new Ctx();
    var tc = { map: Object.create(null), count: 0, unbound: 0 };
    try { tc = scanEntityTrueColors(text); } catch (e3) { if (typeof __sw === "function") __sw(e3); }
    var info = {
      layers: { "0": 1 }, styles: {}, blockSet: Object.create(null), usedBlocks: Object.create(null),
      dimBlocks: [], dimN: 0, tc: tc.map, dimLayer: null
    };
    Object.keys(doc.layers || {}).forEach(function (nm) { info.layers[nm] = 1; });
    Object.keys(doc.blocks || {}).forEach(function (nm) { info.blockSet[nm] = 1; });
    if (P.sub && doc.xraw && doc.xraw.blocks) doc.xraw.blocks.forEach(function (b) { info.blockSet[b.name] = 1; });
    (doc.raw || []).forEach(function (r) {
      if (r.type !== "DIMENSION" || info.dimLayer) return;
      var q = r.pairs.filter(function (p) { return p[0] === 8; })[0];
      if (q) info.dimLayer = String(q[1]).trim() || "0";
    });
    if (doc.loss && doc.loss.length) {
      var l0 = doc.loss.slice(0, 3).map(function (m) { return "- " + m; }).join(" ");
      ctx.add("READER_LOSS", "قارئ التطبيق سجّل " + doc.loss.length + " ملاحظة فقدان أثناء القراءة (بيانات في الملف مش داخلة في نموذج الرسمة، فمش هتتحول): " + l0 + (doc.loss.length > 3 ? " ..." : ""));
    }
    if (tc.unbound) ctx.add("TRUECOLOR_UNBOUND", tc.unbound + " كيان فيه لون حقيقي (420) من غير مقبض، فمش ممكن نربطه بالكيان: اللون مش محفوظ.");
    if (!P.sub && /\n\s*100\s*\r?\n/.test(text)) ctx.add("SUBCLASS_DROPPED", "علامات الأنواع الفرعية (100 AcDbEntity / AcDbLine ...) اتشالت: R12 مفيهاش الأكواد دي.");

    var entRecs = [], rawRecs = [], blocks = [];
    try {
      (doc.ents || []).forEach(function (e) { convEnt(doc, e, P, ctx, entRecs, info); });
      (doc.raw || []).forEach(function (r) { convRaw(doc, r, P, ctx, rawRecs, info); });
      if (!P.sub) explodeDims(doc, ctx, rawRecs, info);
      else rawRecs = upgradePolylines(rawRecs, ctx);
      Object.keys(doc.blocks || {}).forEach(function (nm) {
        var b = doc.blocks[nm] || {}, recs = [], raws = [];
        (b.ents || []).forEach(function (e) { convEnt(doc, e, P, ctx, recs, info); });
        (b.raw || []).forEach(function (r) { convRaw(doc, r, P, ctx, raws, info); });
        if (P.sub) raws = upgradePolylines(raws, ctx);
        blocks.push({ name: nm, base: b.base || [0, 0], ents: recs, raw: raws, flag: 0 });
      });
      if (P.sub && doc.xraw && doc.xraw.blocks) {
        doc.xraw.blocks.forEach(function (b) {
          blocks.push({ name: b.name, base: [0, 0], ents: [], raw: b.ents.map(function (q) { return { raw: true, type: q.type, pairs: q.pairs }; }), flag: /^\*D\d+$/i.test(b.name) ? 1 : 0 });
        });
      }
      info.dimBlocks.forEach(function (b) { blocks.push(b); });
    } catch (e4) {
      res.warnings.push({ code: "CONVERT_FAILED", message: "التحويل وقف على كيان مش متوقع: " + (e4 && e4.message) + " — الناتج فاضي." });
      return res;
    }

    var outText;
    try { outText = buildDxf(doc, P, ctx, info, entRecs, rawRecs, blocks); }
    catch (e5) {
      res.warnings.push({ code: "BUILD_FAILED", message: "كتابة ملف DXF فشلت: " + (e5 && e5.message) + " — الناتج فاضي." });
      return res;
    }
    summarize(ctx, P);
    res.text = outText;
    res.ok = true;
    res.warnings = ctx.list;
    res.stats = {
      from: res.from, to: P.key,
      entitiesIn: (doc.ents || []).length, rawIn: (doc.raw || []).length,
      recordsOut: entRecs.length + rawRecs.length, blocks: blocks.length,
      layers: Object.keys(info.layers).length,
      counts: ctx.st
    };
    return res;
  }

  /* ------------------------------------------------------------------
   * batchConvert — مصفوفة {name, text} -> مصفوفة نتايج بنفس الشكل
   * ------------------------------------------------------------------ */
  function batchConvert(files, targetVersion, opts) {
    if (!Array.isArray(files)) {
      return [{ name: "", text: "", from: null, to: null, ok: false, warnings: [{ code: "BAD_INPUT", message: "batchConvert بياخد مصفوفة من {name, text}." }], stats: {} }];
    }
    var out = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i] || {}, nm = f.name == null ? ("file" + (i + 1)) : String(f.name), r;
      try { r = convertDxf(f.text, targetVersion, opts); }
      catch (e) {
        r = { text: "", from: null, to: null, ok: false, stats: {}, warnings: [{ code: "INTERNAL", message: "خطأ غير متوقع في " + nm + ": " + (e && e.message) }] };
      }
      out.push({ name: nm, text: r.text, from: r.from, to: r.to, ok: r.ok, warnings: r.warnings, stats: r.stats });
    }
    return out;
  }

  /* ------------------------------------------------------------------
   * تقرير الدفعة: نص عربي لكل ملف + CSV (للعرض أو الحفظ من الواجهة)
   * ------------------------------------------------------------------ */
  function fmtNum(n) { return String(n == null ? 0 : n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function csvCell(v) {
    var t = String(v == null ? "" : v);
    return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  function batchReport(results, opts) {
    opts = opts || {};
    var rows = Array.isArray(results) ? results : [], okN = 0, failN = 0, lines = [];
    var csv = ["file,from,to,result,entities_in,records_out,warnings,codes"];
    rows.forEach(function (r) {
      var w = (r && r.warnings) || [], st = (r && r.stats) || {}, c = st.counts || {};
      if (r && r.ok) okN++; else failN++;
      lines.push("الملف: " + (r.name || ""));
      lines.push("  من " + (r.from || "?") + " إلى " + (r.to || "?"));
      lines.push("  النتيجة: " + (r.ok ? "تم" : "فشل، مفيش ملف ناتج"));
      if (r.ok) {
        lines.push("  الكيانات: " + fmtNum(st.entitiesIn) + " كيان داخل، " + fmtNum(st.recordsOut) + " سطر خارج، " + fmtNum(st.rawIn) + " سجل خام مقروء");
        lines.push("  الطبقات: " + fmtNum(st.layers) + " — البلوكات: " + fmtNum(st.blocks));
      }
      if (!w.length) lines.push("  تحذيرات: مفيش");
      else {
        lines.push("  تحذيرات: " + w.length);
        w.forEach(function (x) { lines.push("    - " + x.code + ": " + x.message); });
      }
      lines.push("");
      csv.push([r.name, r.from || "", r.to || "", r.ok ? "ok" : "failed", st.entitiesIn || 0, st.recordsOut || 0, w.length, w.map(function (x) { return x.code; }).join(" ")].map(csvCell).join(","));
    });
    var head = "تقرير تحويل دفعة: " + rows.length + " ملف — " + okN + " تم، " + failN + " فشل" + (opts.target ? " (الإصدار الهدف " + opts.target + ")" : "");
    return { text: head + "\n\n" + lines.join("\n"), csv: csv.join("\n"), ok: okN, failed: failN, total: rows.length };
  }

  /* ==================================================================
   * الاختبار الذاتي: node dxfver.js --selftest
   * كل حالة بتطبع PASS/FAIL، والكود بيرجّع false لو فيه أي FAIL.
   * ================================================================== */
  function runSelfTest() {
    var CAD = getCAD();
    var cases = [], pass = 0, fail = 0, i;
    function add(name, fn) { cases.push({ name: name, fn: fn }); }
    function HDR(ver) { return "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\n" + ver + "\n0\nENDSEC\n"; }
    function WRAP(ver, body) { return HDR(ver) + "0\nSECTION\n2\nENTITIES\n" + body + "0\nENDSEC\n0\nEOF\n"; }
    function L(a, b, extra) {
      return "0\nLINE\n" + (extra || "") + "8\n0\n10\n" + a[0] + "\n20\n" + a[1] + "\n30\n0.0\n11\n" + b[0] + "\n21\n" + b[1] + "\n31\n0.0\n";
    }
    function codes(r) { return r.warnings.map(function (w) { return w.code; }); }
    function has(r, c) { return codes(r).indexOf(c) >= 0; }

    /* 1 */
    add("R12 → 2000: خط/دائرة/قوس/نص/خط متعدد", function () {
      var src = WRAP("AC1009", L([0, 0], [10, 0]) +
        "0\nCIRCLE\n8\n0\n10\n5.0\n20\n5.0\n30\n0.0\n40\n2.5\n" +
        "0\nARC\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n40\n3.0\n50\n0.0\n51\n90.0\n" +
        "0\nTEXT\n8\n0\n10\n1.0\n20\n1.0\n30\n0.0\n40\n2.5\n1\nHELLO\n" +
        "0\nPOLYLINE\n8\n0\n66\n1\n10\n0.0\n20\n0.0\n30\n0.0\n70\n1\n0\nVERTEX\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n0\nVERTEX\n8\n0\n10\n4.0\n20\n0.0\n30\n0.0\n0\nVERTEX\n8\n0\n10\n4.0\n20\n3.0\n30\n0.0\n0\nSEQEND\n8\n0\n");
      var r = convertDxf(src, "2000");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (r.text.indexOf("\nAC1015\n") < 0) return { ok: false, detail: "مفيش AC1015" };
      if (r.text.indexOf("\nLWPOLYLINE\n") < 0) return { ok: false, detail: "مفيش LWPOLYLINE" };
      if (!/\n5\n[0-9A-F]+\n/.test(r.text)) return { ok: false, detail: "مفيش مقابض" };
      if (!has(r, "POLYLINE_UPGRADED")) return { ok: false, detail: "مفيش تحذير POLYLINE_UPGRADED" };
      var d = CAD.loadDXF(r.text);
      var t = d.ents.map(function (e) { return e.t; }).sort().join(",");
      if (t !== "ARC,CIRCLE,LINE,PLINE,TEXT") return { ok: false, detail: "الأنواع بعد إعادة القراءة: " + t };
      var pl = d.ents.filter(function (e) { return e.t === "PLINE"; })[0];
      if (!pl || pl.pts.length !== 3 || !pl.closed) return { ok: false, detail: "الخط المتعدد ضاع أو فقد إغلاقه" };
      return true;
    });

    /* 2 */
    add("2000 → R12: LWPOLYLINE يتحول POLYLINE والعلامات الفرعية والمقابض تتشال", function () {
      var src = WRAP("AC1015", "0\nLWPOLYLINE\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbPolyline\n90\n4\n70\n1\n10\n0.0\n20\n0.0\n10\n4.0\n20\n0.0\n10\n4.0\n20\n3.0\n10\n0.0\n20\n3.0\n");
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (r.text.indexOf("\nAC1009\n") < 0) return { ok: false, detail: "مفيش AC1009" };
      if (r.text.indexOf("LWPOLYLINE") >= 0) return { ok: false, detail: "لسه فيه LWPOLYLINE" };
      if (r.text.indexOf("\nPOLYLINE\n") < 0) return { ok: false, detail: "مفيش POLYLINE" };
      if (r.text.indexOf("\nVERTEX\n") < 0 || r.text.indexOf("\nSEQEND\n") < 0) return { ok: false, detail: "مفيش VERTEX/SEQEND" };
      if (/\n100\r?\n/.test(r.text)) return { ok: false, detail: "لسه فيه 100" };
      if (/\n5\r?\n[0-9A-F]+\r?\n/.test(r.text)) return { ok: false, detail: "لسه فيه مقابض" };
      if (r.text.indexOf("OBJECTS") >= 0) return { ok: false, detail: "فيه قسم OBJECTS" };
      if (!has(r, "LWPOLYLINE_TO_POLYLINE")) return { ok: false, detail: "مفيش تحذير LWPOLYLINE_TO_POLYLINE" };
      var d = CAD.loadDXF(r.text);
      var raw = d.raw.map(function (x) { return x.type; });
      if (raw.indexOf("POLYLINE") < 0) return { ok: false, detail: "POLYLINE مش مقروء كسجل خام" };
      if (raw.filter(function (x) { return x === "VERTEX"; }).length !== 4) return { ok: false, detail: "عدد VERTEX غلط: " + raw.join(",") };
      return true;
    });

    /* 3 */
    add("MTEXT + HATCH + LWPOLYLINE → R12", function () {
      var src = WRAP("AC1015", "0\nMTEXT\n5\n30\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbMText\n10\n2.0\n20\n2.0\n30\n0.0\n40\n2.5\n71\n1\n3\nسطر أول\\P\n1\nسطر تاني\n" +
        "0\nHATCH\n5\n31\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbHatch\n10\n0.0\n20\n0.0\n30\n0.0\n2\nSOLID\n70\n1\n71\n0\n91\n1\n92\n3\n72\n0\n73\n1\n93\n4\n10\n0.0\n20\n0.0\n10\n5.0\n20\n0.0\n10\n5.0\n20\n5.0\n10\n0.0\n20\n5.0\n97\n0\n75\n0\n76\n1\n47\n1\n98\n0\n" +
        "0\nLWPOLYLINE\n5\n32\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbPolyline\n90\n2\n70\n0\n10\n0.0\n20\n0.0\n10\n1.0\n20\n1.0\n");
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (!has(r, "HATCH_DROPPED")) return { ok: false, detail: "مفيش تحذير HATCH_DROPPED" };
      if (!has(r, "MTEXT_TO_TEXT")) return { ok: false, detail: "مفيش تحذير MTEXT_TO_TEXT" };
      if (r.text.indexOf("\nHATCH\n") >= 0) return { ok: false, detail: "الهاتش لسه موجود" };
      if (r.text.indexOf("\nMTEXT\n") >= 0) return { ok: false, detail: "الـMTEXT لسه موجود" };
      if (r.text.indexOf("سطر أول") >= 0) return { ok: false, detail: "النص العربي اتكتب UTF-8 بدل ما يتشفّر" };
      var d = CAD.loadDXF(r.text);
      var txts = d.ents.filter(function (e) { return e.t === "TEXT"; }).map(function (e) { return e.s; });
      if (txts.length !== 2) return { ok: false, detail: "عدد نصوص MTEXT بعد التحويل: " + txts.length + " [" + txts.join("|") + "]" };
      if (txts[0] !== "سطر أول" || txts[1] !== "سطر تاني") return { ok: false, detail: "النص مش مطابق: " + txts.join("|") };
      return true;
    });

    /* 4 */
    add("لون حقيقي 420 → أقرب لون من 256 في R12، وبيتحفظ في 2004", function () {
      var src = WRAP("AC1018", "0\nLINE\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n420\n16711680\n100\nAcDbLine\n10\n0.0\n20\n0.0\n30\n0.0\n11\n1.0\n21\n0.0\n31\n0.0\n");
      var r12 = convertDxf(src, "R12");
      if (!r12.ok) return { ok: false, detail: "ok=false (R12)" };
      if (!has(r12, "TRUE_COLOR_TO_ACI")) return { ok: false, detail: "مفيش تحذير TRUE_COLOR_TO_ACI" };
      var d = CAD.loadDXF(r12.text);
      if (!d.ents.length) return { ok: false, detail: "الخط ضاع" };
      if (d.ents[0].col !== 1) return { ok: false, detail: "الأحمر (16711680) اتحول للون " + d.ents[0].col + " بدل 1" };
      var r4 = convertDxf(src, "2004");
      if (!r4.ok) return { ok: false, detail: "ok=false (2004)" };
      if (r4.text.indexOf("\n420\n16711680\n") < 0) return { ok: false, detail: "اللون 420 مش محفوظ في 2004" };
      return true;
    });

    /* 5 */
    add("ملف تالف: مفيش استثناء، تحذير NOT_A_DXF وناتج فاضي", function () {
      var r = convertDxf("0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n5\n", "R12");
      if (r.ok) return { ok: false, detail: "اعتبره ناجح" };
      if (!has(r, "NOT_A_DXF")) return { ok: false, detail: "مفيش تحذير NOT_A_DXF: " + codes(r).join(",") };
      if (r.text !== "") return { ok: false, detail: "رجّع نص مش فاضي" };
      var r2 = convertDxf(null, "R12");
      if (r2.ok || !has(r2, "EMPTY_INPUT")) return { ok: false, detail: "المدخل الفاضي مش متعامل معاه" };
      return true;
    });

    /* 6 */
    add("2000 → 2010 → 2000: عدد الكيانات ثابت", function () {
      var src = WRAP("AC1015", L([0, 0], [1, 1], "5\n2A\n330\n1F\n100\nAcDbEntity\n") + "0\nCIRCLE\n5\n2B\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbCircle\n10\n3.0\n20\n3.0\n30\n0.0\n40\n1.0\n");
      var a = convertDxf(src, "2010");
      if (!a.ok) return { ok: false, detail: "ok=false" };
      if (a.text.indexOf("\nAC1024\n") < 0) return { ok: false, detail: "مفيش AC1024" };
      var b = convertDxf(a.text, "2000");
      if (!b.ok) return { ok: false, detail: "الرجوع لـ2000 فشل" };
      var n1 = CAD.loadDXF(src).ents.length, n2 = CAD.loadDXF(b.text).ents.length;
      if (n1 !== n2 || n2 !== 2) return { ok: false, detail: "العدد: " + n1 + " → " + n2 };
      return true;
    });

    /* 7 */
    add("الأرقام محفوظة: قوس (مركز/نصف قطر/زوايا) وR12 → 2000", function () {
      var src = WRAP("AC1009", "0\nARC\n8\n0\n10\n12.5\n20\n-7.25\n30\n0.0\n40\n3.75\n50\n15.0\n51\n215.5\n");
      var r = convertDxf(src, "2000");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      var d = CAD.loadDXF(r.text), a = d.ents[0];
      if (!a || a.t !== "ARC") return { ok: false, detail: "مفيش قوس" };
      if (a.c[0] !== 12.5 || a.c[1] !== -7.25 || a.r !== 3.75 || a.a0 !== 15 || a.a1 !== 215.5) return { ok: false, detail: JSON.stringify([a.c, a.r, a.a0, a.a1]) };
      return true;
    });

    /* 8 */
    add("ELLIPSE → R12: خط متعدد + تحذير", function () {
      var src = WRAP("AC1015", "0\nELLIPSE\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbEllipse\n10\n0.0\n20\n0.0\n30\n0.0\n11\n5.0\n21\n0.0\n31\n0.0\n210\n0.0\n220\n0.0\n230\n1.0\n40\n0.5\n41\n0.0\n42\n6.283185307179586\n");
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (!has(r, "ELLIPSE_TO_POLYLINE")) return { ok: false, detail: "مفيش تحذير ELLIPSE_TO_POLYLINE" };
      if (r.text.indexOf("\nELLIPSE\n") >= 0) return { ok: false, detail: "لسه فيه ELLIPSE" };
      var d = CAD.loadDXF(r.text);
      var vs = d.raw.filter(function (x) { return x.type === "VERTEX"; }).length;
      if (vs < 24) return { ok: false, detail: "عدد رؤوس التقريب: " + vs };
      return true;
    });

    /* 9 */
    add("نص طويل: MTEXT في 2000 وTEXT مقسّم في R12", function () {
      var long = "";
      for (var i2 = 0; i2 < 40; i2++) long += "ABCDEFGHIJ";
      var src = WRAP("AC1015", "0\nTEXT\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbText\n10\n0.0\n20\n0.0\n30\n0.0\n40\n2.5\n1\n" + long + "\n");
      var m = convertDxf(src, "2007");
      if (!m.ok) return { ok: false, detail: "ok=false" };
      if (m.text.indexOf("\nMTEXT\n") < 0) return { ok: false, detail: "مفيش MTEXT" };
      if (m.text.indexOf("\n3\n") < 0) return { ok: false, detail: "مفيش أجزاء 3" };
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false (R12)" };
      if (!has(r, "TEXT_SPLIT")) return { ok: false, detail: "مفيش تحذير TEXT_SPLIT" };
      var d = CAD.loadDXF(r.text);
      var t = d.ents.filter(function (e) { return e.t === "TEXT"; });
      if (t.length < 2) return { ok: false, detail: "مفيش تقسيم" };
      if (t.map(function (e) { return e.s; }).join("") !== long) return { ok: false, detail: "النص اتقطع في نصه" };
      return true;
    });

    /* 10 */
    add("بلوك + INSERT: البلوك بيتكتب والمدرج بيتحفظ", function () {
      var src = HDR("AC1015") +
        "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n5\n20\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbBlockBegin\n2\nDOOR\n70\n0\n10\n0.0\n20\n0.0\n30\n0.0\n3\nDOOR\n1\n\n" +
        "0\nLINE\n5\n21\n330\n20\n100\nAcDbEntity\n8\n0\n100\nAcDbLine\n10\n0.0\n20\n0.0\n30\n0.0\n11\n1.0\n21\n0.0\n31\n0.0\n" +
        "0\nENDBLK\n5\n22\n330\n20\n100\nAcDbEntity\n8\n0\n100\nAcDbBlockEnd\n0\nENDSEC\n" +
        "0\nSECTION\n2\nENTITIES\n0\nINSERT\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbBlockReference\n2\nDOOR\n10\n5.0\n20\n5.0\n30\n0.0\n41\n1.0\n42\n1.0\n43\n1.0\n0\nENDSEC\n0\nEOF\n";
      var d0 = CAD.loadDXF(src);
      if (!d0.blocks.DOOR) return { ok: false, detail: "البلوك مش مقروء من الأصل" };
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (r.text.indexOf("\nDOOR\n") < 0) return { ok: false, detail: "اسم البلوك مش موجود" };
      if (r.text.indexOf("\nINSERT\n") < 0) return { ok: false, detail: "INSERT مش موجود" };
      if (!/\n2\r?\nDOOR\r?\n/.test(r.text)) return { ok: false, detail: "INSERT مش بيشاور على DOOR" };
      if (has(r, "BLOCK_MISSING")) return { ok: false, detail: "اتشال كأن البلوك ناقص" };
      return true;
    });

    /* 11 */
    add("batchConvert: 3 ملفات منهم تالف", function () {
      var good1 = WRAP("AC1009", L([0, 0], [1, 0]));
      var good2 = WRAP("AC1015", L([0, 0], [1, 0], "5\n2A\n330\n1F\n100\nAcDbEntity\n"));
      var out = batchConvert([{ name: "a.dxf", text: good1 }, { name: "b.dxf", text: good2 }, { name: "bad.dxf", text: "0\nLINE\n" }], "2004");
      if (out.length !== 3) return { ok: false, detail: "عدد النتايج " + out.length };
      if (out[0].name !== "a.dxf" || out[1].name !== "b.dxf") return { ok: false, detail: "الأسماء مش مطابقة" };
      if (!out[0].ok || !out[1].ok) return { ok: false, detail: "ملف سليم فشل" };
      if (out[2].ok) return { ok: false, detail: "التالف عدّى" };
      if (out[0].text.indexOf("\nAC1018\n") < 0) return { ok: false, detail: "الهدف مش AC1018" };
      return true;
    });

    /* 12 */
    add("نص عربي: بيتشفر \\U+ في R12 وبيرجع زي ما هو", function () {
      var src = WRAP("AC1009", "0\nTEXT\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n40\n2.5\n1\nبند 12\n");
      var r = convertDxf(src, "2000");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (r.text.indexOf("بند") >= 0) return { ok: false, detail: "الملف 2000 اتكتب UTF-8 بدل \\U+" };
      if (r.text.indexOf("\\U+0628") < 0) return { ok: false, detail: "مفيش ترميز \\U+ للنص العربي" };
      var d = CAD.loadDXF(r.text);
      if (!d.ents.length || d.ents[0].s !== "بند 12") return { ok: false, detail: "النص رجع: " + JSON.stringify(d.ents[0] && d.ents[0].s) };
      var r10 = convertDxf(r.text, "2010");
      if (!r10.ok) return { ok: false, detail: "ok=false (2010)" };
      if (r10.text.indexOf("بند 12") < 0) return { ok: false, detail: "ملف 2010 مش UTF-8" };
      return true;
    });

    /* 13 */
    add("إصدار هدف غير مدعوم: تحذير من غير استثناء", function () {
      var r = convertDxf(WRAP("AC1009", L([0, 0], [1, 0])), "R14");
      if (r.ok) return { ok: false, detail: "اعتبره ناجح" };
      if (!has(r, "UNKNOWN_TARGET")) return { ok: false, detail: "مفيش UNKNOWN_TARGET" };
      if (r.text !== "") return { ok: false, detail: "رجّع نص" };
      var r2 = convertDxf(WRAP("AC1009", L([0, 0], [1, 0])), "ac1018");
      if (!r2.ok || r2.text.indexOf("\nAC1018\n") < 0) return { ok: false, detail: "الاسم AC1018 مش مقبول" };
      return true;
    });

    /* 14 */
    add("الملف أصلاً بالإصدار المطلوب: يرجعه زي ما هو", function () {
      var src = WRAP("AC1009", L([0, 0], [1, 0]));
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (r.text !== src) return { ok: false, detail: "النص اتغيّر" };
      if (!has(r, "ALREADY_TARGET")) return { ok: false, detail: "مفيش ALREADY_TARGET" };
      return true;
    });

    /* 15 */
    add("بعد ترابطي (DIM): DIMENSION + بلوك في 2000، ومفكوك في R12", function () {
      var doc = new CAD.Doc();
      var l1 = doc.line([0, 0], [10, 0]);
      doc.dimAssociative("aligned", [{ id: l1, feature: "line-end", end: 0 }, { id: l1, feature: "line-end", end: 1 }], 2);
      var src = CAD.toDXF(doc);
      var m = convertDxf(src, "2010");
      if (!m.ok) return { ok: false, detail: "ok=false" };
      if (!has(m, "DIM_AS_BLOCK")) return { ok: false, detail: "مفيش تحذير DIM_AS_BLOCK" };
      if (m.text.indexOf("\nDIMENSION\n") < 0) return { ok: false, detail: "مفيش DIMENSION" };
      if (m.text.indexOf("\n*D1\n") < 0) return { ok: false, detail: "مفيش بلوك *D1" };
      var dm = CAD.loadDXF(m.text);
      var dims = dm.ents.filter(function (e) { return e.t === "DIM"; });
      if (dims.length !== 1) return { ok: false, detail: "البعد مش رجع ترابطي بعد إعادة القراءة (" + dims.length + ")" };
      if (Math.abs(dims[0].lastResolved.measurement - 10) > 1e-6) return { ok: false, detail: "القياس غلط: " + dims[0].lastResolved.measurement };
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false (R12)" };
      if (!has(r, "DIM_EXPLODED")) return { ok: false, detail: "مفيش تحذير DIM_EXPLODED" };
      if (r.text.indexOf("\nDIMENSION\n") >= 0) return { ok: false, detail: "لسه فيه DIMENSION في R12" };
      var d2 = CAD.loadDXF(r.text);
      var lines = d2.ents.filter(function (e) { return e.t === "LINE"; });
      var txt = d2.ents.filter(function (e) { return e.t === "TEXT"; });
      if (lines.length < 4) return { ok: false, detail: "خطوط البعد: " + lines.length };
      if (txt.length !== 1 || txt[0].s !== "10") return { ok: false, detail: "نص القياس: " + JSON.stringify(txt.map(function (e) { return e.s; })) };
      return true;
    });

    /* 16 */
    add("رسمة فاضية: ملف صالح بلا كيانات", function () {
      var src = CAD.toDXF(new CAD.Doc());
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      var d = CAD.loadDXF(r.text);
      if (d.ents.length !== 0 || d.raw.length !== 0) return { ok: false, detail: "طلع كيانات: " + d.ents.length + "/" + d.raw.length };
      if (r.text.indexOf("\nLAYER\n") < 0) return { ok: false, detail: "جدول الطبقات ناقص" };
      if (r.text.indexOf("\n0\n") < 0) return { ok: false, detail: "طبقة 0 ناقصة" };
      return true;
    });

    /* 17 */
    add("2007/2010: الملف UTF-8 ومن غير ترميز \\U+، و2004 بـ\\U+", function () {
      var src = WRAP("AC1009", "0\nTEXT\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n40\n2.5\n1\nمرحبا\n");
      var r7 = convertDxf(src, "2007");
      if (!r7.ok) return { ok: false, detail: "ok=false (2007)" };
      if (r7.text.indexOf("\nAC1021\n") < 0) return { ok: false, detail: "مفيش AC1021" };
      if (r7.text.indexOf("مرحبا") < 0) return { ok: false, detail: "2007 مش UTF-8" };
      var r4 = convertDxf(src, "2004");
      if (r4.text.indexOf("مرحبا") >= 0) return { ok: false, detail: "2004 اتكتب UTF-8" };
      if (r4.text.indexOf("\\U+0645") < 0) return { ok: false, detail: "2004 مش مرمّز" };
      var d = CAD.loadDXF(r4.text);
      if (!d.ents.length || d.ents[0].s !== "مرحبا") return { ok: false, detail: "النص مش راجع صح من 2004" };
      return true;
    });

    /* 18 */
    add("SPLINE → R12: تقريب لخط متعدد", function () {
      var src = WRAP("AC1015", "0\nSPLINE\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbSpline\n70\n8\n71\n3\n72\n8\n73\n6\n74\n0\n" +
        "40\n0.0\n40\n0.0\n40\n0.0\n40\n0.0\n40\n1.0\n40\n2.0\n40\n2.0\n40\n2.0\n40\n2.0\n40\n2.0\n" +
        "10\n0.0\n20\n0.0\n10\n2.0\n20\n4.0\n10\n5.0\n20\n-2.0\n10\n8.0\n20\n3.0\n10\n10.0\n20\n1.0\n10\n12.0\n20\n0.0\n");
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (!has(r, "SPLINE_APPROX")) return { ok: false, detail: "مفيش تحذير SPLINE_APPROX: " + codes(r).join(",") };
      var d = CAD.loadDXF(r.text);
      var vs = d.raw.filter(function (x) { return x.type === "VERTEX"; }).length;
      if (vs < 10) return { ok: false, detail: "عدد نقاط التقريب: " + vs };
      var m = convertDxf(src, "2010");
      if (m.text.indexOf("\nSPLINE\n") < 0) return { ok: false, detail: "السبلاين مش محفوظ في 2010" };
      return true;
    });

    /* 19 */
    add("إدراج لبلوك مش موجود: بيتشال بتحذير والملف يفضل صالح", function () {
      var src = WRAP("AC1015", "0\nINSERT\n5\n2A\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbBlockReference\n2\nNOPE\n10\n5.0\n20\n5.0\n30\n0.0\n41\n1.0\n42\n1.0\n43\n1.0\n" +
        "0\nLINE\n5\n2B\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbLine\n10\n0.0\n20\n0.0\n30\n0.0\n11\n1.0\n21\n0.0\n31\n0.0\n");
      var r = convertDxf(src, "R12");
      if (!r.ok) return { ok: false, detail: "ok=false" };
      if (!has(r, "BLOCK_MISSING")) return { ok: false, detail: "مفيش تحذير BLOCK_MISSING" };
      if (r.text.indexOf("\nINSERT\n") >= 0) return { ok: false, detail: "الإدراج لسه موجود" };
      var d = CAD.loadDXF(r.text);
      if (d.ents.filter(function (e) { return e.t === "LINE"; }).length !== 1) return { ok: false, detail: "الخط ضاع" };
      var m = convertDxf(src, "2010");
      if (!m.ok || m.text.indexOf("\nINSERT\n") >= 0) return { ok: false, detail: "نفس المشكلة في 2010" };
      return true;
    });

    /* 20 */
    add("تقرير الدفعة: نص عربي + CSV لكل ملف", function () {
      var good = WRAP("AC1009", L([0, 0], [1, 0]));
      var res = batchConvert([{ name: "a.dxf", text: good }, { name: "bad, file.dxf", text: "0\nLINE\n" }], "2010");
      var rep = batchReport(res, { target: "2010" });
      if (rep.total !== 2 || rep.ok !== 1 || rep.failed !== 1) return { ok: false, detail: "العدّ: " + rep.ok + "/" + rep.failed };
      if (rep.text.indexOf("a.dxf") < 0 || rep.text.indexOf("bad, file.dxf") < 0) return { ok: false, detail: "أسماء الملفات مش في التقرير" };
      if (rep.text.indexOf("1 تم، 1 فشل") < 0) return { ok: false, detail: "السطر الإجمالي مش مظبوط" };
      var cl = rep.csv.split("\n");
      if (cl.length !== 3) return { ok: false, detail: "أسطر CSV: " + cl.length };
      if (cl[0] !== "file,from,to,result,entities_in,records_out,warnings,codes") return { ok: false, detail: "رأس CSV غلط" };
      if (cl[2].indexOf('"bad, file.dxf"') < 0) return { ok: false, detail: "اسم فيه فاصلة مش محاط بعلامات: " + cl[2] };
      return true;
    });

    for (i = 0; i < cases.length; i++) {
      var res = null, ok = false, detail = "";
      try {
        res = cases[i].fn();
        ok = res === true || (res && res.ok === true);
        if (res && res.detail) detail = res.detail;
      } catch (e) {
        ok = false;
        detail = "استثناء: " + (e && e.message);
      }
      if (ok) { pass++; console.log((i + 1) + ") " + cases[i].name + " ... PASS"); }
      else { fail++; console.log((i + 1) + ") " + cases[i].name + " ... FAIL — " + detail); }
    }
    console.log("");
    console.log("النتيجة: " + pass + "/" + cases.length + " PASS، " + fail + " FAIL");
    return fail === 0;
  }

  return {
    API_VERSION: API_VERSION,
    VERSIONS: VERSIONS,
    convertDxf: convertDxf,
    batchConvert: batchConvert,
    batchReport: batchReport,
    selftest: runSelfTest,
    nearestACI: nearestACI,
    detectVersion: detectVersion,
    versionInfo: function (v) { var P = normTarget(v); return P ? { key: P.key, acad: P.acad } : null; }
  };
});

/* ----------------------------------------------------------------------
 * أداة سطر أوامر للمطوّر (مش جزء من التطبيق، وبتشتغل في Node بس):
 *   node cad/dxfver.js --selftest
 *   node cad/dxfver.js in.dxf 2010 [-o out.dxf]
 *   node cad/dxfver.js --batch <مجلد> 2010 [-o <مجلد الناتج>]
 * -------------------------------------------------------------------- */
if (typeof module === "object" && module.exports && typeof require === "function" && require.main === module) {
  var argv = process.argv.slice(2);
  if (argv.indexOf("--selftest") >= 0) {
    process.exit(module.exports.selftest() ? 0 : 1);
  } else {
    var fs = require("fs"), path = require("path"), V = module.exports;
    var out = null, rest = [], i;
    for (i = 0; i < argv.length; i++) {
      if (argv[i] === "-o" || argv[i] === "--out") { out = argv[i + 1]; i++; } else rest.push(argv[i]);
    }
    var outName = function (f, t) { return path.basename(String(f)).replace(/\.dxf$/i, "") + "-" + String(t).toLowerCase() + ".dxf"; };
    var USAGE = "الاستخدام:\n  node cad/dxfver.js --selftest\n  node cad/dxfver.js in.dxf 2010 [-o out.dxf]\n  node cad/dxfver.js --batch <folder> 2010 [-o <outFolder>]";
    if (rest[0] === "--batch") {
      var dir = rest[1], target = rest[2];
      if (!dir || !target) { console.log(USAGE); process.exit(2); }
      var outDir = out || dir;
      try { fs.mkdirSync(outDir, { recursive: true }); } catch (e) { if (typeof __sw === "function") __sw(e); }
      var names = fs.readdirSync(dir).filter(function (f) { return /\.dxf$/i.test(f); });
      var inputs = names.map(function (f) { return { name: f, text: fs.readFileSync(path.join(dir, f), "utf8") }; });
      var res = V.batchConvert(inputs, target);
      res.forEach(function (r) { if (r.ok) fs.writeFileSync(path.join(outDir, outName(r.name, target)), r.text, "utf8"); });
      var rep = V.batchReport(res, { target: target });
      fs.writeFileSync(path.join(outDir, "conversion-report.txt"), rep.text, "utf8");
      fs.writeFileSync(path.join(outDir, "conversion-report.csv"), rep.csv, "utf8");
      console.log(rep.text);
      process.exit(rep.failed ? 1 : 0);
    }
    var inp = rest[0], tgt = rest[1];
    if (!inp || !tgt) { console.log(USAGE); process.exit(2); }
    var r = V.convertDxf(fs.readFileSync(inp, "utf8"), tgt);
    if (r.ok) {
      var op = out || outName(inp, tgt);
      fs.writeFileSync(op, r.text, "utf8");
      console.log("تم: " + op + " (" + r.from + " → " + r.to + "، " + r.warnings.length + " تحذير)");
    } else {
      console.log("فشل: مفيش ملف ناتج");
    }
    r.warnings.forEach(function (w) { console.log("  - " + w.code + ": " + w.message); });
    process.exit(r.ok ? 0 : 1);
  }
}
