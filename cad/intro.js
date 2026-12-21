/*!
 * OSACAD intro — «تطور الرسم»: ورق ١٩٨٥ ← كمبيوتر ١٩٩٥ ← لمس ٢٠٢٦ ← الشخصية والاسم.
 * وحدة UMD واحدة، من غير أي مكتبة أو ملف خارجي أو خط يتحمّل. كانفس 2D فقط.
 *
 * الاستخدام:
 *   var intro = OSACADIntro.init(container, { lang:"ar", onDone:function(info){ ... } });
 *   intro.play();          // أو OSACADIntro.play()
 *   intro.skip();          // أو OSACADIntro.skip() — فوري، من غير تأخير
 *   OSACADIntro.shouldPlay()  // مرة واحدة بعد التسطيب
 *   OSACADIntro.replay(container, opts)  // «المزيد» ← إعادة التشغيل (من غير ما يلمس علامة «اتشاف»)
 *
 * الشخصية: بتتاخد من opts.mascot (data URI أو عنصر صورة) وإلا من window.OSACAD_MARK (المتغيّر اللي في الصفحة). مفيش بديل: لو مش موجودة مش هترسم حاجة مكانها.
 * الوحدة بترسمها كما هي (موضع وحجم وشفافية بس) — من غير تلوين أو قص أو فلتر.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OSACADIntro = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ───────────── الثوابت: الألوان من TOKENS.txt بس ───────────── */
  var C = {
    bg: "#0d1014", sf: "#161a21", sf2: "#1f2530", ln: "#2a313d",
    ac: "#2fe0b8", ac2: "#14a98a", tx: "#e9eef5", mut: "#8b96a6",
    on: "#12493f", cmd: "#6cf5cf", paper: "#f2ecdd", paperEdge: "#cfc6b2",
    pencil: "#e0b64d", warm: "#ffd699"
  };
  /* 0.31.479 (his note «لغة الكتابة»): the intro uses the app's own stack, not a face of its own. This is the exact
     font-family the app's stylesheet sets on html,body - so the intro's words are set in the same face, at the same
     weights (600 / 700 / 800) the app's own labels use. */
  var FONT = 'system-ui,sans-serif';
  var DUR_S = 6.5;               /* طول التسلسل بالثواني (المقاييس كلها بالثواني على ده) */
  var CY = 395;                  /* مركز صندوق المحتوى الرأسي في فضاء التصميم */
  var BOX_W = 412, BOX_H = 730;  /* صندوق المحتوى: 412 × 730 (من y=30 لـ y=760) */

  /* هندسة الغرفة (فضاء التصميم) — ٤٫٠٠ × ٣٫٠٠ م، المتر = ٥٣ بكسل = مربعين شبكة */
  var PPM = 53, G = 26.5;
  var X0 = 100, X1 = 312, Y1 = 530, Y0 = 371;     /* Y0 = أعلى حد قبل السحب */
  var DX0 = 132, DX1 = 180, DR = 48;               /* فتحة الباب: المفصلة عند DX0 */
  var DIMY = Y1 + 26;                              /* خط القياس السفلي */
  var DRAG = 53;                                   /* السحب: متر واحد لفوق */

  var STR = {
    ar: { skip: "تخطي", eras: ["ورق", "كمبيوتر", "لمس"], tag: "رسم هندسي في جيبك", unit: "م²", snap: "نهاية" },
    en: { skip: "Skip", eras: ["Paper", "Desktop", "Touch"], tag: "Engineering drawing in your pocket", unit: "m²", snap: "Endpoint" },
    fr: { skip: "Passer", eras: ["Papier", "Ordinateur", "Tactile"], tag: "Le dessin d'ingénieur dans votre poche", unit: "m²", snap: "Extrémité" }
  };

  /* ───────────── أدوات صغيرة ───────────── */
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function seg(s, a, b) { return clamp((s - a) / (b - a), 0, 1); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function eIO(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function eO(x) { return 1 - Math.pow(1 - x, 3); }
  function eIOs(x) { return 0.5 - Math.cos(Math.PI * x) / 2; }
  function mix(c1, c2, k) {
    var a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    var r = Math.round(lerp(a >> 16, b >> 16, k)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k)), bl = Math.round(lerp(a & 255, b & 255, k));
    return "rgb(" + r + "," + g + "," + bl + ")";
  }
  function toAr(str) { return String(str).replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(+d); }); }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r); g.lineTo(x + r, y + h);
    g.arcTo(x, y + h, x, y + h - r, r); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
  }
  function txt(g, s, x, y, font, color, align, alpha, rtl) {
    g.save(); g.globalAlpha = alpha == null ? 1 : alpha; g.font = font; g.fillStyle = color;
    g.textAlign = align || "center"; g.textBaseline = "middle";
    try { g.direction = rtl ? "rtl" : "ltr"; } catch (e) { }
    g.fillText(s, x, y); g.restore();
  }
  function wob(seed, u, amp) { return amp * (Math.sin(u * 0.045 + seed) * 0.6 + Math.sin(u * 0.11 + seed * 2.3) * 0.4); }

  /* ───────────── خط اليد: أرقام بخطوط مفردة (من غير أي خط) ───────────── */
  var HAND = {
    "4": { adv: 0.95, s: [[[0.62, 0], [0.05, 0.68], [0.8, 0.68]], [[0.57, 0.2], [0.57, 1]]] },
    "0": { adv: 0.92, s: [(function () { var p = [], n = 20; for (var i = 0; i <= n; i++) { var a = -1.25 + (i / n) * (Math.PI * 2 + 0.3); p.push([0.42 + 0.34 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]); } return p; })()] },
    ".": { adv: 0.5, s: [[[0.14, 0.94], [0.2, 0.99]]] }
  };
  function handStrokes(str, cx, cy, h) {
    var total = 0, i, ch;
    for (i = 0; i < str.length; i++) total += (HAND[str.charAt(i)] || { adv: 0.8 }).adv * h;
    var x = cx - total / 2, out = [];
    for (i = 0; i < str.length; i++) {
      ch = HAND[str.charAt(i)]; if (!ch) { x += 0.8 * h; continue; }
      for (var k = 0; k < ch.s.length; k++) {
        out.push(ch.s[k].map(function (p) { return [x + p[0] * h + (0.5 - p[1]) * 0.22 * h, cy - h / 2 + p[1] * h]; }));
      }
      x += ch.adv * h;
    }
    return out;
  }
  function polyLen(pts) { var L = 0; for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
  /* بيرسم لحد تقدّم p (٠..١) على كل الضربات، ويرجّع طرف القلم */
  function drawHand(g, strokes, p) {
    var tot = 0, i, L = []; for (i = 0; i < strokes.length; i++) { L[i] = polyLen(strokes[i]); tot += L[i]; }
    var left = p * tot, tip = null;
    for (i = 0; i < strokes.length && left > 0; i++) {
      var pts = strokes[i], use = Math.min(left, L[i]); left -= use;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); tip = pts[0];
      var acc = 0;
      for (var j = 1; j < pts.length; j++) {
        var d = Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
        if (acc + d <= use + 1e-6) { g.lineTo(pts[j][0], pts[j][1]); tip = pts[j]; acc += d; }
        else { var k = (use - acc) / d; var x = lerp(pts[j - 1][0], pts[j][0], k), y = lerp(pts[j - 1][1], pts[j][1], k); g.lineTo(x, y); tip = [x, y]; break; }
      }
      g.stroke();
    }
    return tip;
  }

  /* ───────────── الجدول الزمني (بالثواني على ٤٫٥) ───────────── */
  var T = {
    paper: { top: [0.00, 0.30], right: [0.30, 0.52], bR: [0.52, 0.68], bL: [0.68, 0.75], left: [0.75, 0.95], leaf: [0.95, 1.00], arc: [1.00, 1.10], ext: [1.10, 1.15], dim: [1.15, 1.22], hand: [1.20, 1.40] },
    m1: [1.40, 1.75],
    cad: { top: [1.80, 1.92], right: [1.92, 2.04], bottom: [2.04, 2.18], left: [2.18, 2.30], jump: [2.30, 2.36], leaf: [2.36, 2.41], arc: [2.41, 2.50], ext: [2.46, 2.54], dim: [2.52, 2.62], lab: [2.60, 2.70] },
    m2: [2.62, 2.94],
    finger: [2.78, 3.02], touch: 3.02, drag: [3.06, 3.50], lift: [3.50, 3.64],
    phoneOut: [3.62, 3.95],
    /* 0.31.476 (his note: «على الأقل الصورة والاسم يكونوا هاديين»): the three stages keep their speed; the ending is
       stretched and settles - the character fades in over 0.84 s instead of 0.40, the name forms over a second, the rule
       is drawn calmly, and the finished frame is held still for the last 0.95 s before the app opens. */
    mascot: [3.66, 4.50], word: [3.90, 4.95], line: [4.60, 5.15], tag: [4.62, 5.45], hold: 6.50
  };

  /* ───────────── الرسم الأساسي: draw(ctx, t, view) ───────────── */
  function makeView(cw, ch, dpr, o) {
    var ins = o.insets || {}, top = ins.top || 0, bot = ins.bottom || 0;
    var availH = Math.max(100, ch - top - bot - 64); /* ٦٤ = مكان زرار «تخطي» تحت المحتوى */
    var sc = Math.min(cw / BOX_W, availH / BOX_H, 1.3);
    return {
      cw: cw, ch: ch, dpr: dpr, sc: sc,
      ox: cw / 2 - 206 * sc, oy: top + availH / 2 - CY * sc,
      year: Math.max(2026, +o.year || 2026),
      lang: o.lang || "ar", rtl: (o.lang || "ar") === "ar",
      S: STR[o.lang || "ar"] || STR.ar, mascot: o.mascot || null, bottom: bot, showSkip: o.showSkip !== false
    };
  }

  function draw(g, t, v) {
    t = clamp(t, 0, 1);
    var s = t * DUR_S;
    /* ١) الخلفية — بإحداثيات الشاشة */
    g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    g.globalAlpha = 1; g.fillStyle = C.bg; g.fillRect(0, 0, v.cw, v.ch);
    var rg = g.createRadialGradient(v.cw / 2, v.ch * 0.46, 0, v.cw / 2, v.ch * 0.46, Math.max(v.cw, v.ch) * 0.75);
    rg.addColorStop(0, "rgba(31,37,48,.55)"); rg.addColorStop(1, "rgba(13,16,20,0)");
    g.fillStyle = rg; g.fillRect(0, 0, v.cw, v.ch);
    /* ٢) فضاء التصميم */
    var lift = -84 * eIO(seg(s, 3.60, 4.10));
    g.setTransform(v.dpr * v.sc, 0, 0, v.dpr * v.sc, v.dpr * v.ox, v.dpr * (v.oy + lift * v.sc));

    var st = {}; /* حالة محسوبة بتتشارك بين الطبقات */
    st.drag = eIOs(seg(s, T.drag[0], T.drag[1]));
    st.y0 = Y0 - DRAG * st.drag;
    st.m1 = seg(s, T.m1[0], T.m1[1]);
    st.cadOn = s >= T.cad.top[0] - 0.02;
    st.endDim = 1 - seg(s, 3.66, 3.86);
    st.wallA = 1 - 0.5 * eIO(seg(s, 3.70, 4.15));
    st.touched = s >= T.touch && s < T.lift[1];

    drawTimeline(g, s, v);
    drawEra(g, s, v);

    var sheetA = 1 - eIO(seg(s, T.m1[0], T.m1[1] - 0.03));
    if (sheetA > 0.002) drawPaper(g, s, sheetA);

    var mk = eO(seg(s, T.m1[0], T.m1[0] + 0.45)) * (1 - eIO(seg(s, T.m2[0], T.m2[0] + 0.24)));
    var mA = seg(s, T.m1[0] + 0.02, T.m1[0] + 0.2) * (1 - seg(s, T.m2[0] + 0.06, T.m2[0] + 0.26));
    if (mA > 0.002 && mk > 0.002) drawMonitor(g, s, mk, mA, v);

    var pk = eO(seg(s, T.m2[0] + 0.04, T.m2[1] + 0.06));
    var pA = seg(s, T.m2[0] + 0.04, T.m2[0] + 0.2) * (1 - eIO(seg(s, T.phoneOut[0], T.phoneOut[1])));
    if (pA > 0.002 && pk > 0.002) drawPhone(g, s, pk, pA, st);

    /* غرفة واحدة بحد واحد — نفس الإحداثيات في التلات مشاهد */
    var pen = drawRoom(g, s, st, v);

    /* قلم الورق */
    var penA = 1 - eIO(seg(s, T.m1[0] - 0.02, T.m1[0] + 0.2));
    if (penA > 0.002 && pen) drawPencil(g, pen[0] + (1 - penA) * 36, pen[1] - (1 - penA) * 36, penA);

    /* مؤشر الكمبيوتر */
    drawCursor(g, s, v);

    /* صباع + عدسة */
    drawTouch(g, s, st);

    /* النهاية: الشخصية والاسم */
    drawFinale(g, s, v, st);

    /* تخطي — بإحداثيات الشاشة، ظاهر من أول إطار */
    if (v.showSkip) {
      g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
      var a = 1 - seg(s, 4.3, 4.5);
      if (a > 0.01) {
        g.save(); g.globalAlpha = a; g.font = "600 13px " + FONT;
        try { g.direction = v.rtl ? "rtl" : "ltr"; } catch (e) { }
        var w = g.measureText(v.S.skip).width + 36, h = 32, x = v.cw / 2 - w / 2, y = v.ch - v.bottom - 28 - h;
        rr(g, x, y, w, h, 16); g.fillStyle = "rgba(31,37,48,.82)"; g.fill();
        g.lineWidth = 1; g.strokeStyle = C.ln; g.stroke();
        g.fillStyle = C.tx; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(v.S.skip, v.cw / 2, y + h / 2 + 0.5);
        g.restore();
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ───── علامة الزمن: شريط ثلاث علامات + السنة الكبيرة ───── */
  function drawTimeline(g, s, v) {
    var a = 1 - seg(s, 3.60, 3.90); if (a <= 0.01) return;
    var d = v.rtl ? -1 : 1, xa = 206 - 130 * d, xb = 206 + 130 * d, y = 50;
    var idx = eIO(seg(s, T.m1[0], T.m1[1])) + eIO(seg(s, T.m2[0], T.m2[1]));
    var px = lerp(xa, xb, idx / 2);
    g.save(); g.globalAlpha = a;
    g.lineWidth = 1; g.strokeStyle = C.ln; g.beginPath(); g.moveTo(xa, y); g.lineTo(xb, y); g.stroke();
    g.strokeStyle = C.ac; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xa, y); g.lineTo(px, y); g.stroke();
    for (var i = 0; i < 3; i++) {
      var x = lerp(xa, xb, i / 2);
      /* 0.31.479: the dot grows and takes its colour over the whole travel of the head, instead of switching on at a
         threshold - the change is now continuous and there is no jump when it passes a dot */
      var p = i === 0 ? 1 : clamp(idx - (i - 1), 0, 1);
      g.fillStyle = mix(C.ln, C.ac, p); g.beginPath(); g.arc(x, y, lerp(2.5, 3.2, p), 0, 7); g.fill();
    }
    g.globalAlpha = a * 0.22; g.fillStyle = C.ac; g.beginPath(); g.arc(px, y, 9, 0, 7); g.fill();
    g.globalAlpha = a; g.fillStyle = C.ac; g.beginPath(); g.arc(px, y, 4.5, 0, 7); g.fill();
    g.restore();
  }
  function drawEra(g, s, v) {
    var years = ["1985", "1995", String(v.year || 2026)];
    /* 0.31.479 (his note «وتلكتابة»): the type changes on a fade, not on a cut. Each year fades out over 0.40 s and
       the next fades in over 0.45 s, meeting at zero exactly on the stage boundary so the two never print over each
       other; the word under it trails the year by 0.08 s, and both rise 16 px instead of 12. Sine easing, so the
       fade has no visible start or stop edge. */
    var W = [[-0.45, 1.05, 1.45], [1.45, 2.35, 2.75], [2.75, 3.55, 3.95]];
    for (var i = 0; i < 3; i++) {
      var wi = W[i], fin = wi[0], fout = wi[1], fend = wi[2];
      var ai = eIOs(seg(s, fin, fin + 0.45)), ao = eIOs(seg(s, fout, fend));
      var a = ai * (1 - ao); if (a <= 0.004) continue;
      var oy = (1 - ai) * 16 - ao * 14;
      var y = years[i]; if (v.lang === "ar") y = toAr(y);
      txt(g, y, 206, 92 + oy, "800 40px " + FONT, C.ac, "center", a, false);
      var wi2 = eIOs(seg(s, fin + 0.08, fin + 0.53));
      var wa = wi2 * (1 - ao); if (wa <= 0.004) continue;
      txt(g, v.S.eras[i], 206, 128 + (1 - wi2) * 16 - ao * 14, "600 13px " + FONT, C.mut, "center", wa, v.rtl);
    }
  }

  /* ───── المشهد ١: الورق ───── */
  function tsqY(s) {
    if (s < 0.30) return Y0;
    if (s < 0.40) return lerp(Y0, 300, eIO(seg(s, 0.30, 0.40)));
    if (s < 0.46) return 300;
    if (s < 0.54) return lerp(300, Y1, eIO(seg(s, 0.46, 0.54)));
    if (s < 0.76) return Y1;
    return lerp(Y1, 640, eIO(seg(s, 0.76, 0.90)));
  }
  function drawPaper(g, s, a) {
    g.save(); g.globalAlpha = a;
    var sx = 46, sy = 232, sw = 320, sh = 436;
    /* ظل الورقة */
    g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(sx + 1, sy + 9, sw + 3, sh + 1);
    g.fillStyle = "rgba(0,0,0,.30)"; g.fillRect(sx + 2, sy + 5, sw + 1, sh);
    g.fillStyle = C.paper; g.fillRect(sx, sy, sw, sh);
    /* شبكة ورق الرسم — نفس مربعات لوحة التطبيق، مرتكزة على ركن الغرفة */
    g.save(); g.beginPath(); g.rect(sx, sy, sw, sh); g.clip();
    g.strokeStyle = C.paperEdge; g.globalAlpha = a * 0.5; g.lineWidth = 0.6; g.beginPath();
    var k, x, y;
    for (k = -3; k < 14; k++) { x = X0 + k * G; if (x > sx && x < sx + sw) { g.moveTo(x, sy); g.lineTo(x, sy + sh); } }
    for (k = -9; k < 12; k++) { y = Y1 + k * G; if (y > sy && y < sy + sh) { g.moveTo(sx, y); g.lineTo(sx + sw, y); } }
    g.stroke();
    g.globalAlpha = a * 0.4; g.strokeStyle = C.sf2; g.lineWidth = 0.8; g.strokeRect(sx + 8, sy + 8, sw - 16, sh - 16);
    /* كارتوش الشيت */
    g.strokeRect(sx + sw - 120, sy + sh - 44, 112, 36);
    g.beginPath(); g.moveTo(sx + sw - 120, sy + sh - 26); g.lineTo(sx + sw - 8, sy + sh - 26); g.moveTo(sx + sw - 70, sy + sh - 44); g.lineTo(sx + sw - 70, sy + sh - 8); g.stroke();
    g.restore();
    g.globalAlpha = a; g.strokeStyle = C.paperEdge; g.lineWidth = 1; g.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    /* شريط لاصق */
    g.fillStyle = "rgba(207,198,178,.62)";
    g.save(); g.translate(sx + 6, sy + 4); g.rotate(-0.7); g.fillRect(-20, -5, 40, 11); g.restore();
    g.save(); g.translate(sx + sw - 6, sy + 4); g.rotate(0.7); g.fillRect(-20, -5, 40, 11); g.restore();
    /* مسطرة T */
    var ty = tsqY(s);
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(44, ty + 3, 348, 14);
    g.fillStyle = C.mut; g.fillRect(18, ty - 38, 26, 96);
    g.fillStyle = "rgba(233,238,245,.35)"; g.fillRect(18, ty - 38, 3, 96);
    g.fillStyle = mix(C.mut, C.sf2, 0.15); g.fillRect(44, ty, 348, 13);
    g.fillStyle = "rgba(233,238,245,.55)"; g.fillRect(44, ty, 348, 1.2);
    g.strokeStyle = "rgba(13,16,20,.45)"; g.lineWidth = 0.8; g.beginPath();
    for (x = 52; x < 388; x += 10) { g.moveTo(x, ty + 13); g.lineTo(x, ty + (((x - 52) % 50 === 0) ? 7 : 10)); }
    g.stroke();
    g.restore();
  }
  function drawPencil(g, x, y, a) {
    g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(-0.92);
    g.fillStyle = C.paperEdge; g.beginPath(); g.moveTo(0, 0); g.lineTo(24, -5.5); g.lineTo(24, 5.5); g.closePath(); g.fill();
    g.fillStyle = C.sf2; g.beginPath(); g.moveTo(0, 0); g.lineTo(7.5, -2); g.lineTo(7.5, 2); g.closePath(); g.fill();
    g.fillStyle = C.pencil; g.fillRect(24, -5.5, 88, 11);
    g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(24, -5.5, 88, 3);
    g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(24, 2, 88, 3.5);
    g.fillStyle = C.mut; g.fillRect(112, -5.5, 12, 11);
    g.fillStyle = C.paperEdge; rr(g, 124, -5.5, 10, 11, 3); g.fill();
    g.restore();
  }

  /* ───── الغرفة: جدران + باب + قياس، بنفس الإحداثيات في كل المشاهد ───── */
  function wallList(y0) {
    return [
      { id: "top", ax: X0, ay: y0, bx: X1, by: y0, oa: 16, ob: 16, seed: 1.3 },
      { id: "right", ax: X1, ay: y0, bx: X1, by: Y1, oa: 16, ob: 16, seed: 2.9 },
      { id: "bR", ax: X1, ay: Y1, bx: DX1, by: Y1, oa: 16, ob: 0, seed: 4.1 },
      { id: "bL", ax: DX0, ay: Y1, bx: X0, by: Y1, oa: 0, ob: 16, seed: 5.7 },
      { id: "left", ax: X0, ay: Y1, bx: X0, by: y0, oa: 16, ob: 16, seed: 6.4 }
    ];
  }
  function strokeRange(g, w, d0, d1, amp) {
    /* بيرسم من مسافة d0 لـ d1 على الخط الممدود (من نقطة قبل البداية بـ oa) */
    var L = Math.hypot(w.bx - w.ax, w.by - w.ay), ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L, nx = -uy, ny = ux;
    var sx = w.ax - ux * w.oa, sy = w.ay - uy * w.oa;
    if (d1 - d0 < 0.01) return;
    var n = Math.max(2, Math.ceil((d1 - d0) / 7));
    g.beginPath();
    for (var i = 0; i <= n; i++) {
      var d = lerp(d0, d1, i / n), o = amp ? wob(w.seed, d, amp) : 0;
      var x = sx + ux * d + nx * o, y = sy + uy * d + ny * o;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
  }
  function wallTip(w, p, amp) {
    var L = Math.hypot(w.bx - w.ax, w.by - w.ay), ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
    var d = p * (L + w.oa + w.ob), o = amp ? wob(w.seed, d, amp) : 0;
    return [w.ax - ux * w.oa + ux * d - uy * o, w.ay - uy * w.oa + uy * d + ux * o];
  }

  function drawRoom(g, s, st, v) {
    var walls = wallList(st.y0), m1 = st.m1, pen = [X0 - 16, Y0], i, w;
    var amp = 0.95 * (1 - eIO(m1)), ovA = 1 - eIO(seg(s, T.m1[0], T.m1[0] + 0.22));
    var inkCol = mix(C.sf2, C.mut, eIO(seg(s, T.m1[0] + 0.05, T.m1[1] - 0.05)));
    var lw = lerp(2.8, 2.2, eIO(m1));
    g.save(); g.lineCap = "round"; g.lineJoin = "round";

    /* مرحلة الورق: بنفس ترتيب رسم القلم */
    var paperOrder = ["top", "right", "bR", "bL", "left"];
    for (i = 0; i < walls.length; i++) {
      w = walls[i];
      var tp = T.paper[w.id], p = eIOs(seg(s, tp[0], tp[1]));
      if (p <= 0) continue;
      var L = Math.hypot(w.bx - w.ax, w.by - w.ay), tot = L + w.oa + w.ob, dEnd = p * tot;
      g.globalAlpha = (s < T.m1[1] ? 1 : 1) * st.wallA;
      /* خط الإنشاء الفاتح قبل الحد وبعده */
      if (ovA > 0.01) {
        g.strokeStyle = C.sf2; g.lineWidth = 1.1; g.globalAlpha = 0.3 * ovA * st.wallA;
        strokeRange(g, w, 0, Math.min(dEnd, w.oa), amp);
        if (w.ob > 0) strokeRange(g, w, w.oa + L, Math.max(w.oa + L, dEnd), amp);
      }
      /* حد الحيطة */
      g.globalAlpha = st.wallA;
      var selected = (w.id === "top" && st.touched);
      g.strokeStyle = inkCol; g.lineWidth = lw;
      strokeRange(g, w, w.oa, clamp(dEnd, w.oa, w.oa + L), amp);
      if (s < T.m1[0] + 0.05 || (s < T.cad.top[0])) { var tip = wallTip(w, p, amp); pen = tip; }
    }
    /* الباب: ضلفة + قوس */
    var pl = eIOs(seg(s, T.paper.leaf[0], T.paper.leaf[1])), pa = eIOs(seg(s, T.paper.arc[0], T.paper.arc[1]));
    g.strokeStyle = inkCol; g.globalAlpha = st.wallA * st.endDim;
    if (pl > 0) { g.lineWidth = lw * 0.75; g.beginPath(); g.moveTo(DX0, Y1); g.lineTo(DX0, Y1 - DR * pl); g.stroke(); if (pa <= 0 && s < T.cad.top[0]) pen = [DX0, Y1 - DR * pl]; }
    if (pa > 0) {
      g.lineWidth = lw * 0.6; g.beginPath(); g.arc(DX0, Y1, DR, -Math.PI / 2, -Math.PI / 2 + pa * Math.PI / 2); g.stroke();
      if (s < T.cad.top[0]) pen = [DX0 + DR * Math.sin(pa * Math.PI / 2), Y1 - DR * Math.cos(pa * Math.PI / 2)];
    }
    /* قياس الورق بخط اليد (بيتلاشى مع نقلة ١) */
    var pAlpha = 1 - eIO(seg(s, T.m1[0], T.m1[0] + 0.2));
    if (pAlpha > 0.01 && s >= T.paper.ext[0]) {
      g.globalAlpha = pAlpha * st.wallA; g.strokeStyle = C.sf2; g.lineWidth = 1.1;
      var pe = eIOs(seg(s, T.paper.ext[0], T.paper.ext[1])), pd = eIOs(seg(s, T.paper.dim[0], T.paper.dim[1]));
      g.beginPath();
      g.moveTo(X0, Y1 + 8); g.lineTo(X0, Y1 + 8 + (DIMY + 7 - Y1 - 8) * pe);
      g.moveTo(X1, Y1 + 8); g.lineTo(X1, Y1 + 8 + (DIMY + 7 - Y1 - 8) * pe);
      g.stroke();
      if (pd > 0) {
        g.beginPath(); g.moveTo(X0 - 6, DIMY); g.lineTo(lerp(X0 - 6, X1 + 6, pd), DIMY); g.stroke();
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(X0 - 4, DIMY + 4); g.lineTo(X0 + 4, DIMY - 4); if (pd > 0.9) { g.moveTo(X1 - 4, DIMY + 4); g.lineTo(X1 + 4, DIMY - 4); } g.stroke();
      }
      var hp = seg(s, T.paper.hand[0], T.paper.hand[1]);
      if (hp > 0) {
        g.lineWidth = 1.7; g.strokeStyle = C.sf2;
        var tip2 = drawHand(g, handStrokes("4.00", 206, DIMY + 17, 17), hp);
        if (tip2 && hp < 1 && s < T.m1[0]) pen = tip2;
        if (hp >= 1 && s < T.m1[0] + 0.2) pen = pen || tip2;
      }
    }

    /* مرحلة الكمبيوتر: إعادة الحبر بالتيل بعد المؤشر */
    if (s >= T.cad.top[0] - 0.03 && s < T.phoneOut[1] + 0.5) {
      var cw = 2.4, cadA = st.wallA;
      var ink = {
        top: eIOs(seg(s, T.cad.top[0], T.cad.top[1])), right: eIOs(seg(s, T.cad.right[0], T.cad.right[1])),
        bottom: eIOs(seg(s, T.cad.bottom[0], T.cad.bottom[1])), left: eIOs(seg(s, T.cad.left[0], T.cad.left[1]))
      };
      g.globalAlpha = cadA; g.lineWidth = cw;
      var topSel = st.touched;
      g.strokeStyle = C.ac;
      /* top */
      if (ink.top > 0) { g.strokeStyle = topSel ? C.cmd : C.ac; g.lineWidth = topSel ? 3.6 : cw; g.beginPath(); g.moveTo(X0, st.y0); g.lineTo(lerp(X0, X1, ink.top), st.y0); g.stroke(); }
      g.strokeStyle = C.ac; g.lineWidth = cw;
      if (ink.right > 0) { g.beginPath(); g.moveTo(X1, st.y0); g.lineTo(X1, lerp(st.y0, Y1, ink.right)); g.stroke(); }
      if (ink.bottom > 0) {
        var bx = lerp(X1, X0, ink.bottom);
        g.beginPath(); g.moveTo(X1, Y1); g.lineTo(Math.max(bx, DX1), Y1); g.stroke();
        if (bx < DX0) { g.beginPath(); g.moveTo(DX0, Y1); g.lineTo(bx, Y1); g.stroke(); }
      }
      if (ink.left > 0) { g.beginPath(); g.moveTo(X0, Y1); g.lineTo(X0, lerp(Y1, st.y0, ink.left)); g.stroke(); }
      var cl = seg(s, T.cad.leaf[0], T.cad.leaf[1]), ca = seg(s, T.cad.arc[0], T.cad.arc[1]);
      g.globalAlpha = cadA * st.endDim;
      if (cl > 0) { g.lineWidth = 1.8; g.beginPath(); g.moveTo(DX0, Y1); g.lineTo(DX0, Y1 - DR * cl); g.stroke(); }
      if (ca > 0) { g.lineWidth = 1.5; g.beginPath(); g.arc(DX0, Y1, DR, -Math.PI / 2, -Math.PI / 2 + ca * Math.PI / 2); g.stroke(); }
      var closeP = eO(seg(s, 3.70, 3.98));
      if (closeP > 0) { g.globalAlpha = cadA; g.strokeStyle = C.ac; g.lineWidth = cw; g.beginPath(); g.moveTo(DX0, Y1); g.lineTo(lerp(DX0, DX1, closeP), Y1); g.stroke(); }
      /* قياس الكمبيوتر — بيظهر لوحده */
      var ce = eIOs(seg(s, T.cad.ext[0], T.cad.ext[1])), cd = eIOs(seg(s, T.cad.dim[0], T.cad.dim[1])), cla = eO(seg(s, T.cad.lab[0], T.cad.lab[1]));
      g.globalAlpha = cadA * st.endDim; g.strokeStyle = C.ac; g.lineWidth = 1;
      if (ce > 0) { g.beginPath(); g.moveTo(X0, Y1 + 8); g.lineTo(X0, Y1 + 8 + (DIMY + 7 - Y1 - 8) * ce); g.moveTo(X1, Y1 + 8); g.lineTo(X1, Y1 + 8 + (DIMY + 7 - Y1 - 8) * ce); g.stroke(); }
      if (cd > 0) {
        var hw = (X1 - X0) / 2 * cd; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(206 - hw, DIMY); g.lineTo(206 + hw, DIMY); g.stroke();
        g.lineWidth = 1.8; g.beginPath(); g.moveTo(206 - hw - 4, DIMY + 4); g.lineTo(206 - hw + 4, DIMY - 4); g.moveTo(206 + hw - 4, DIMY + 4); g.lineTo(206 + hw + 4, DIMY - 4); g.stroke();
      }
      if (cla > 0) txt(g, "4.00", 206, DIMY + 17 - (1 - cla) * 5, "700 13px " + FONT, C.warm, "center", cla * cadA * st.endDim, false);
    }
    g.restore();
    return pen;
  }

  /* ───── المشهد ٢: الكمبيوتر ───── */
  var MON = { ox: 18, oy: 306, ow: 376, oh: 326, sx: 40, sy: 330, sw: 332, sh: 262 };
  function drawMonitor(g, s, k, a, v) {
    var rx = X0 - 16, ry = Y0 - 16, rw = X1 - X0 + 32, rh = Y1 - Y0 + 32 + 20;
    var ox = lerp(rx, MON.ox, k), oy = lerp(ry, MON.oy, k), ow = lerp(rw, MON.ow, k), oh = lerp(rh, MON.oh, k);
    g.save(); g.globalAlpha = a;
    /* القاعدة والرقبة */
    var baseA = seg(k, 0.6, 1);
    if (baseA > 0) {
      g.globalAlpha = a * baseA;
      g.fillStyle = C.sf2; g.beginPath(); g.moveTo(168, 632); g.lineTo(244, 632); g.lineTo(256, 652); g.lineTo(156, 652); g.closePath(); g.fill();
      rr(g, 118, 650, 176, 13, 6); g.fillStyle = C.ln; g.fill();
      g.fillStyle = "rgba(233,238,245,.12)"; g.fillRect(126, 651, 160, 1.2);
      g.globalAlpha = a;
    }
    /* الجسم */
    var bg = g.createLinearGradient(0, oy, 0, oy + oh); bg.addColorStop(0, "#2a313d"); bg.addColorStop(1, C.sf2);
    rr(g, ox, oy, ow, oh, lerp(6, 20, k));
    g.save(); g.globalAlpha = a * seg(k, 0.35, 0.95); g.fillStyle = bg; g.fill(); g.restore();
    g.lineWidth = 1.2; g.strokeStyle = mix(C.ac2, "#3a4350", seg(k, 0.2, 0.9)); g.globalAlpha = a * (0.35 + 0.65 * seg(k, 0, 0.5)); g.stroke(); g.globalAlpha = a;
    var inA = seg(k, 0.55, 1);
    if (inA > 0) {
      g.globalAlpha = a * inA;
      /* الزجاج */
      var sx = MON.sx, sy = MON.sy, sw = MON.sw, sh = MON.sh;
      rr(g, sx - 3, sy - 3, sw + 6, sh + 6, 15); g.fillStyle = "rgba(0,0,0,.45)"; g.fill();
      rr(g, sx, sy, sw, sh, 12); g.fillStyle = C.sf; g.fill();
      g.save(); rr(g, sx, sy, sw, sh, 12); g.clip();
      /* شبكة CAD: نقط على نفس مربعات الورق */
      g.fillStyle = C.ln; g.globalAlpha = a * inA * 0.9;
      for (var gx = X0 - 3 * G; gx < sx + sw; gx += G) for (var gy = Y1 - 7 * G; gy < sy + sh; gy += G) { if (gx > sx + 4 && gy > sy + 4) g.fillRect(gx - 0.7, gy - 0.7, 1.4, 1.4); }
      g.globalAlpha = a * inA;
      /* عمود الأدوات */
      g.fillStyle = "rgba(31,37,48,.9)"; g.fillRect(sx, sy, 28, sh);
      g.fillStyle = C.ln; g.fillRect(sx + 28, sy, 1, sh);
      for (var i = 0; i < 5; i++) {
        var iy = sy + 18 + i * 28, on = i === 0;
        if (on) { rr(g, sx + 4, iy - 11, 20, 22, 5); g.fillStyle = C.on; g.fill(); }
        g.strokeStyle = on ? C.ac : C.mut; g.lineWidth = 1.4; g.beginPath();
        if (i === 0) { g.moveTo(sx + 8, iy + 6); g.lineTo(sx + 20, iy - 6); }
        else if (i === 1) { g.rect(sx + 8, iy - 5, 12, 10); }
        else if (i === 2) { g.arc(sx + 14, iy, 6, 0, 7); }
        else if (i === 3) { g.moveTo(sx + 8, iy); g.lineTo(sx + 20, iy); g.moveTo(sx + 8, iy - 4); g.lineTo(sx + 8, iy + 4); g.moveTo(sx + 20, iy - 4); g.lineTo(sx + 20, iy + 4); }
        else { g.moveTo(sx + 8, iy - 4); g.lineTo(sx + 20, iy - 4); g.moveTo(sx + 8, iy); g.lineTo(sx + 20, iy); g.moveTo(sx + 8, iy + 4); g.lineTo(sx + 20, iy + 4); }
        g.stroke();
      }
      /* إحداثيات المؤشر */
      var cp = cursorPos(s), mx = cp ? (cp[0] - X0) / PPM : 0, my = cp ? (Y1 - cp[1]) / PPM : 0;
      var read = "X " + mx.toFixed(2) + "   Y " + my.toFixed(2);
      txt(g, read, sx + sw - 10, sy + sh - 12, "700 10.5px " + FONT, C.mut, "right", a * inA, false);
      /* انعكاس زجاج خفيف */
      var gl = g.createLinearGradient(sx, sy, sx + sw * 0.7, sy + sh * 0.7); gl.addColorStop(0, "rgba(233,238,245,.05)"); gl.addColorStop(0.5, "rgba(233,238,245,0)");
      g.fillStyle = gl; g.fillRect(sx, sy, sw, sh);
      g.restore();
      /* الشين: ليد + فتحات + زرار */
      g.globalAlpha = a * inA;
      g.fillStyle = C.ac; g.beginPath(); g.arc(358, 612, 3, 0, 7); g.fill();
      g.fillStyle = "rgba(233,238,245,.18)"; g.beginPath(); g.arc(334, 612, 5, 0, 7); g.fill();
      g.strokeStyle = "rgba(13,16,20,.6)"; g.lineWidth = 1.5; g.beginPath();
      for (var j = 0; j < 5; j++) { g.moveTo(44 + j * 8, 604); g.lineTo(44 + j * 8, 620); }
      g.stroke();
    }
    g.restore();
  }

  /* مؤشر الكمبيوتر: موضع حسب الزمن */
  function cursorPos(s) {
    var c = T.cad;
    if (s < 1.70 || s > 2.78) return null;
    if (s < c.top[0]) { var k = eO(seg(s, 1.70, c.top[0])); return [lerp(56, X0, k), lerp(340, Y0, k)]; }
    if (s < c.top[1]) return [lerp(X0, X1, eIOs(seg(s, c.top[0], c.top[1]))), Y0];
    if (s < c.right[1]) return [X1, lerp(Y0, Y1, eIOs(seg(s, c.right[0], c.right[1])))];
    if (s < c.bottom[1]) return [lerp(X1, X0, eIOs(seg(s, c.bottom[0], c.bottom[1]))), Y1];
    if (s < c.left[1]) return [X0, lerp(Y1, Y0, eIOs(seg(s, c.left[0], c.left[1])))];
    if (s < c.jump[1]) { var j = eIO(seg(s, c.jump[0], c.jump[1])); return [lerp(X0, DX0, j), lerp(Y0, Y1, j)]; }
    if (s < c.leaf[1]) return [DX0, lerp(Y1, Y1 - DR, seg(s, c.leaf[0], c.leaf[1]))];
    if (s < c.arc[1]) { var p = seg(s, c.arc[0], c.arc[1]) * Math.PI / 2; return [DX0 + DR * Math.sin(p), Y1 - DR * Math.cos(p)]; }
    var e = eIO(seg(s, c.arc[1], 2.72)); return [lerp(DX1, 296, e), lerp(Y1, 560, e)];
  }
  function drawCursor(g, s, v) {
    var cp = cursorPos(s); if (!cp) return;
    var a = seg(s, 1.70, 1.78) * (1 - seg(s, 2.66, 2.78));
    if (a <= 0.01) return;
    var c = T.cad, x = cp[0], y = cp[1];
    /* علامة الالتقاط عند الأركان */
    var corners = [[c.top[1], X1, Y0], [c.right[1], X1, Y1], [c.bottom[1], X0, Y1], [c.left[1], X0, Y0]];
    for (var i = 0; i < corners.length; i++) {
      var k = corners[i], sa = seg(s, k[0] - 0.03, k[0]) * (1 - seg(s, k[0] + 0.05, k[0] + 0.13));
      if (i === 0) sa = seg(s, k[0] - 0.03, k[0]) * (1 - seg(s, k[0] + 0.12, k[0] + 0.2));
      if (sa > 0.01) {
        g.save(); g.globalAlpha = sa; g.strokeStyle = C.cmd; g.lineWidth = 1.6;
        var q = 6 + (1 - sa) * 3; g.strokeRect(k[1] - q, k[2] - q, q * 2, q * 2);
        g.beginPath(); g.moveTo(k[1] - q - 5, k[2]); g.lineTo(k[1] - q, k[2]); g.moveTo(k[1] + q, k[2]); g.lineTo(k[1] + q + 5, k[2]); g.moveTo(k[1], k[2] - q - 5); g.lineTo(k[1], k[2] - q); g.moveTo(k[1], k[2] + q); g.lineTo(k[1], k[2] + q + 5); g.stroke();
        if (i === 0) {
          var tw = 56; rr(g, k[1] - tw / 2 + 4, k[2] - 36, tw, 19, 6); g.fillStyle = "rgba(31,37,48,.95)"; g.fill(); g.lineWidth = 1; g.strokeStyle = C.ln; g.stroke();
          txt(g, v.S.snap, k[1] + 4, k[2] - 26, "600 10.5px " + FONT, C.tx, "center", 1, v.rtl);
        }
        g.restore();
      }
    }
    /* السهم */
    g.save(); g.globalAlpha = a; g.translate(x, y);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 17); g.lineTo(4.3, 13.2); g.lineTo(7.4, 20); g.lineTo(10, 18.8); g.lineTo(7, 12.3); g.lineTo(12.5, 12.1); g.closePath();
    g.fillStyle = C.tx; g.fill(); g.lineWidth = 1.2; g.strokeStyle = C.bg; g.lineJoin = "round"; g.stroke();
    g.restore();
  }

  /* ───── المشهد ٣: الموبايل ───── */
  var PH = { ox: 62, oy: 168, ow: 288, oh: 564, sx: 70, sy: 176, sw: 272, sh: 548 };
  function drawPhone(g, s, k, a, st) {
    var rx = X0 - 16, ry = Y0 - 16, rw = X1 - X0 + 32, rh = Y1 - Y0 + 32;
    var sc = 1 - 0.035 * eIO(seg(s, T.phoneOut[0], T.phoneOut[1]));
    g.save(); g.translate(206, 450); g.scale(sc, sc); g.translate(-206, -450);
    var ox = lerp(rx, PH.ox, k), oy = lerp(ry, PH.oy, k), ow = lerp(rw, PH.ow, k), oh = lerp(rh, PH.oh, k);
    g.globalAlpha = a;
    rr(g, ox, oy, ow, oh, lerp(6, 40, k));
    g.save(); g.globalAlpha = a * seg(k, 0.35, 0.95); g.fillStyle = C.sf2; g.fill(); g.restore();
    g.lineWidth = 1.2; g.strokeStyle = mix(C.ac2, "#3a4350", seg(k, 0.2, 0.9)); g.globalAlpha = a * (0.35 + 0.65 * seg(k, 0, 0.5)); g.stroke(); g.globalAlpha = a;
    /* زرار جانبي */
    g.fillStyle = C.ln; g.fillRect(PH.ox + PH.ow, 290, 2.5, 46); g.fillRect(PH.ox - 2.5, 270, 2.5, 30);
    var inA = seg(k, 0.55, 1);
    if (inA > 0) {
      g.globalAlpha = a * inA;
      var sx = PH.sx, sy = PH.sy, sw = PH.sw, sh = PH.sh;
      rr(g, sx, sy, sw, sh, 32); g.fillStyle = C.bg; g.fill();
      g.save(); rr(g, sx, sy, sw, sh, 32); g.clip();
      /* شريط الحالة + ثقب الكاميرا */
      g.fillStyle = "#05070a"; rr(g, 206 - 7, sy + 9, 14, 14, 7); g.fill();
      /* شريط التطبيق */
      g.fillStyle = C.sf; g.fillRect(sx, sy + 28, sw, 44); g.fillStyle = C.ln; g.fillRect(sx, sy + 72, sw, 1);
      g.strokeStyle = C.mut; g.lineWidth = 1.8; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); g.moveTo(sx + 26, sy + 44); g.lineTo(sx + 19, sy + 50); g.lineTo(sx + 26, sy + 56); g.stroke();
      rr(g, 206 - 38, sy + 46, 76, 8, 4); g.fillStyle = C.ln; g.fill();
      g.beginPath(); g.arc(sx + sw - 24, sy + 50, 2, 0, 7); g.arc(sx + sw - 33, sy + 50, 2, 0, 7); g.arc(sx + sw - 42, sy + 50, 2, 0, 7); g.fillStyle = C.mut; g.fill();
      /* لوحة المربعات */
      g.save(); g.beginPath(); g.rect(sx, sy + 73, sw, sh - 73 - 64); g.clip();
      g.strokeStyle = C.ln; g.globalAlpha = a * inA * 0.75; g.lineWidth = 0.7; g.beginPath();
      var kx, ky;
      for (kx = -4; kx < 10; kx++) { var gxx = X0 + kx * G; if (gxx > sx && gxx < sx + sw) { g.moveTo(gxx, sy + 73); g.lineTo(gxx, sy + sh - 64); } }
      for (ky = -14; ky < 8; ky++) { var gyy = Y1 + ky * G; if (gyy > sy + 73 && gyy < sy + sh - 64) { g.moveTo(sx, gyy); g.lineTo(sx + sw, gyy); } }
      g.stroke(); g.restore();
      g.globalAlpha = a * inA;
      /* شريط الأدوات السفلي */
      var ry0 = sy + sh - 64; g.fillStyle = C.sf; g.fillRect(sx, ry0, sw, 64); g.fillStyle = C.ln; g.fillRect(sx, ry0, sw, 1);
      for (var i = 0; i < 5; i++) {
        var cx = sx + sw * (i + 0.5) / 5, cy = ry0 + 32, on = i === 0;
        if (on) { rr(g, cx - 21, cy - 19, 42, 38, 12); g.fillStyle = C.on; g.fill(); }
        g.strokeStyle = on ? C.ac : C.mut; g.fillStyle = on ? C.ac : C.mut; g.lineWidth = 1.7; g.beginPath();
        if (i === 0) { g.moveTo(cx - 9, cy + 7); g.lineTo(cx + 9, cy - 7); g.stroke(); g.beginPath(); g.arc(cx - 9, cy + 7, 2.2, 0, 7); g.arc(cx + 9, cy - 7, 2.2, 0, 7); g.fill(); }
        else if (i === 1) { g.moveTo(cx - 8, cy + 8); g.lineTo(cx - 8, cy - 8); g.moveTo(cx - 8, cy - 8); g.arc(cx - 8, cy + 8, 16, -Math.PI / 2, 0); g.stroke(); }
        else if (i === 2) { g.rect(cx - 9, cy - 7, 18, 14); g.moveTo(cx, cy - 7); g.lineTo(cx, cy + 7); g.stroke(); }
        else if (i === 3) { g.moveTo(cx - 10, cy); g.lineTo(cx + 10, cy); g.moveTo(cx - 10, cy - 5); g.lineTo(cx - 10, cy + 5); g.moveTo(cx + 10, cy - 5); g.lineTo(cx + 10, cy + 5); g.stroke(); }
        else { g.arc(cx - 8, cy, 1.8, 0, 7); g.moveTo(cx + 1.8, cy); g.arc(cx, cy, 1.8, 0, 7); g.moveTo(cx + 9.8, cy); g.arc(cx + 8, cy, 1.8, 0, 7); g.fill(); }
      }
      g.restore();
      /* مساحة الغرفة وهي بتتحدّث */
      var area = (X1 - X0) / PPM * ((Y1 - st.y0) / PPM);
      var la = seg(s, T.m2[0] + 0.2, T.m2[1]) * (1 - seg(s, 3.60, 3.80));
      if (la > 0.01) drawArea(g, area, 158, (st.y0 + Y1) / 2, a * inA * la, STRC.cur);
    }
    g.restore();
  }
  var STRC = { cur: STR.ar };
  function drawArea(g, area, cx, cy, a, S) {
    var num = area.toFixed(2), f1 = "800 24px " + FONT, f2 = "600 13px " + FONT;
    g.save(); g.font = f1; var w1 = g.measureText(num).width; g.font = f2; var w2 = g.measureText(S.unit).width; g.restore();
    var tw = w1 + 7 + w2, x = cx - tw / 2;
    txt(g, num, x, cy, f1, C.warm, "left", a, false);
    txt(g, S.unit, x + w1 + 7, cy + 2, f2, C.mut, "left", a, false);
  }

  /* ───── الصباع + العدسة ───── */
  function fingerTip(s) {
    var e = T.finger, d = T.drag, l = T.lift;
    var st = Y0 - DRAG * eIOs(seg(s, d[0], d[1]));
    if (s < e[1]) { var k = eO(seg(s, e[0], e[1])); return [lerp(352, 206, k), lerp(820, Y0, k)]; }
    if (s < l[0]) return [206, st];
    var u = eIO(seg(s, l[0], l[1])); return [lerp(206, 226, u), st + 46 * u];
  }
  function drawTouch(g, s, st) {
    if (s < T.finger[0] || s > T.lift[1]) return;
    var tp = fingerTip(s), x = tp[0], y = tp[1];
    var a = seg(s, T.finger[0], T.finger[0] + 0.1) * (1 - seg(s, T.lift[0] + 0.02, T.lift[1]));
    /* حلقة اللمس */
    var rp = seg(s, T.touch, T.touch + 0.2);
    if (rp > 0 && rp < 1) { g.save(); g.globalAlpha = (1 - rp) * 0.7 * a; g.strokeStyle = C.ac; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 8 + 26 * eO(rp), 0, 7); g.stroke(); g.restore(); }
    /* المقبض على الحيطة */
    if (s >= T.touch && s < T.lift[0] + 0.05) {
      g.save(); g.globalAlpha = a; g.fillStyle = C.ac; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.lineWidth = 2; g.strokeStyle = C.bg; g.stroke(); g.restore();
    }
    /* العدسة عند الصباع */
    var la = eO(seg(s, T.touch, T.touch + 0.08)) * (1 - seg(s, T.lift[0], T.lift[0] + 0.1));
    if (la > 0.01) {
      var R = 40 * (0.6 + 0.4 * la), lx = x - 66, ly = Math.max(y - 74, 296), Z = 2.3;
      g.save(); g.globalAlpha = la;
      g.beginPath(); g.arc(lx, ly, R + 4, 0, 7); g.fillStyle = "rgba(5,7,10,.7)"; g.fill();
      g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip();
      g.fillStyle = C.bg; g.fillRect(lx - R, ly - R, R * 2, R * 2);
      g.translate(lx, ly); g.scale(Z, Z); g.translate(-x, -y);
      g.strokeStyle = C.ln; g.lineWidth = 0.7; g.beginPath();
      var k0; for (k0 = -5; k0 < 12; k0++) { var gx = X0 + k0 * G; g.moveTo(gx, y - 40); g.lineTo(gx, y + 40); }
      for (k0 = -14; k0 < 8; k0++) { var gy = Y1 + k0 * G; g.moveTo(x - 40, gy); g.lineTo(x + 40, gy); }
      g.stroke();
      g.strokeStyle = C.cmd; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x - 40, y); g.lineTo(x + 40, y); g.stroke();
      g.fillStyle = C.ac; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill();
      g.restore();
      g.strokeStyle = C.ac; g.lineWidth = 2; g.beginPath(); g.arc(lx, ly, R, 0, 7); g.stroke();
      g.restore();
    }
    /* الصباع نفسه: ظل فاتح من غير لون جديد — ضفر وطيّة مفصل وطرف مدوّر */
    g.save(); g.globalAlpha = a * 0.93; g.translate(x, y); g.rotate(-0.36);
    var fg = g.createLinearGradient(0, 0, 0, 200); fg.addColorStop(0, "rgba(233,238,245,.97)"); fg.addColorStop(0.55, "rgba(139,150,166,.9)"); fg.addColorStop(1, "rgba(139,150,166,0)");
    var hw = 17;
    g.beginPath(); g.moveTo(-hw - 3, 240); g.lineTo(-hw, 20); g.arc(0, 20, hw, Math.PI, 0); g.lineTo(hw + 3, 240); g.closePath();
    g.fillStyle = fg; g.fill();
    g.strokeStyle = "rgba(13,16,20,.4)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-hw - 2, 150); g.lineTo(-hw, 20); g.arc(0, 20, hw, Math.PI, 0); g.lineTo(hw + 2, 150); g.stroke();
    /* ضفر */
    rr(g, -10, 8, 20, 27, 8); g.fillStyle = "rgba(255,255,255,.62)"; g.fill(); g.strokeStyle = "rgba(13,16,20,.28)"; g.lineWidth = 1; g.stroke();
    /* طيّات المفصل */
    g.strokeStyle = "rgba(13,16,20,.3)"; g.lineWidth = 1.2; g.beginPath();
    g.moveTo(-12, 96); g.quadraticCurveTo(0, 102, 12, 96); g.moveTo(-12, 112); g.quadraticCurveTo(0, 118, 12, 112); g.stroke();
    g.restore();
  }

  /* ───── النهاية: الشخصية فوق الرسمة، والاسم بخط رفيع بيتكوّن ───── */
  function drawFinale(g, s, v, st) {
    var mp = seg(s, T.mascot[0], T.mascot[1]);
    if (mp > 0) {
      var e = eIO(mp), cx = 206, cy = 420, M = 244;
      /* هالة خلفها: نفس هالة الدخلة الحالية */
      g.save(); g.globalAlpha = e;
      var gl = g.createRadialGradient(cx, cy, 0, cx, cy, 190); gl.addColorStop(0, "rgba(47,224,184,.16)"); gl.addColorStop(0.45, "rgba(47,224,184,.05)"); gl.addColorStop(1, "rgba(47,224,184,0)");
      g.fillStyle = gl; g.fillRect(cx - 200, cy - 200, 400, 400);
      g.restore();
      if (v.mascot && v.mascot.complete !== false && (v.mascot.naturalWidth || v.mascot.width)) {
        var sc = lerp(0.93, 1, e), sz = M * sc, rise = (1 - e) * 46;
        g.save(); g.globalAlpha = e;
        g.drawImage(v.mascot, cx - sz / 2, cy - sz / 2 + rise, sz, sz);
        g.restore();
      }
    }
    /* الاسم: خط رفيع بيمسح ويرسم الحروف (حدود ← تعبئة) */
    var wp = eIO(seg(s, T.word[0], T.word[1]));
    if (wp > 0) {
      var name = "OSACAD", font = "800 38px " + FONT, sp = 5, y = 628;
      g.save(); g.font = font; var ws = [], tw = 0, i;
      for (i = 0; i < name.length; i++) { ws[i] = g.measureText(name.charAt(i)).width; tw += ws[i] + (i < name.length - 1 ? sp : 0); }
      var x0 = 206 - tw / 2, band = 30, sweep = lerp(x0 - 24, x0 + tw + band + 6, wp);
      var tx = x0, xs = [];
      for (i = 0; i < name.length; i++) { xs[i] = tx; tx += ws[i] + sp; }
      g.textBaseline = "middle"; g.textAlign = "left"; try { g.direction = "ltr"; } catch (e2) { }
      /* تعبئة: وراء الخط بـ band */
      g.save(); g.beginPath(); g.rect(x0 - 10, y - 30, Math.max(0, sweep - band - (x0 - 10)), 60); g.clip();
      for (i = 0; i < name.length; i++) { g.fillStyle = i === name.length - 1 ? C.ac : C.tx; g.fillText(name.charAt(i), xs[i], y); }
      g.restore();
      /* حدود رفيعة */
      g.save(); g.beginPath(); g.rect(Math.max(x0 - 10, sweep - band), y - 30, Math.min(band, sweep - (x0 - 10)), 60); g.clip();
      g.lineWidth = 1.1; g.strokeStyle = C.ac; g.lineJoin = "round";
      for (i = 0; i < name.length; i++) g.strokeText(name.charAt(i), xs[i], y);
      g.restore();
      /* الخط المتحرك */
      var fa = 1 - seg(wp, 0.92, 1);
      if (fa > 0.01) {
        var lg = g.createLinearGradient(0, y - 28, 0, y + 28); lg.addColorStop(0, "rgba(47,224,184,0)"); lg.addColorStop(0.5, "rgba(47,224,184,.95)"); lg.addColorStop(1, "rgba(47,224,184,0)");
        g.fillStyle = lg; g.globalAlpha = fa; g.fillRect(sweep - 0.7, y - 28, 1.4, 56);
      }
      g.restore();
    }
    /* الخط الرفيع تحت الاسم */
    var lp = eO(seg(s, T.line[0], T.line[1]));
    if (lp > 0) {
      var lw2 = 186 * lp, ug = g.createLinearGradient(206 - lw2 / 2, 0, 206 + lw2 / 2, 0);
      ug.addColorStop(0, "rgba(47,224,184,0)"); ug.addColorStop(0.5, "rgba(47,224,184,1)"); ug.addColorStop(1, "rgba(47,224,184,0)");
      g.fillStyle = ug; g.fillRect(206 - lw2 / 2, 656, lw2, 2);
    }
    var tg = eIOs(seg(s, T.tag[0], T.tag[1]));
    if (tg > 0.004) {
      var tfont = "600 13px " + FONT;
      txt(g, v.S.tag, 206, 684 + (1 - tg) * 8, tfont, C.mut, "center", tg, v.rtl);
    }
  }

  /* ───────────── الواجهة: init / play / skip / onDone ───────────── */
  var HAS_DOM = typeof document !== "undefined" && typeof window !== "undefined";
  var current = null;
  var DEFAULTS = {
    lang: null, durationMs: 6500, holdMs: 280, fadeMs: 200, maxDpr: 2, insets: null,
    storageKey: "osacad_intro_seen_v2", mascot: null, respectAutomation: true, force: false, showSkip: true, onDone: null
  };
  function assign(a) { for (var i = 1; i < arguments.length; i++) { var o = arguments[i]; if (o) for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) a[k] = o[k]; } return a; }

  function shouldPlay(opts) {
    opts = opts || {};
    try { return !(window.localStorage && localStorage.getItem(opts.storageKey || DEFAULTS.storageKey)); } catch (e) { return true; }
  }
  function markSeen(opts) {
    try { localStorage.setItem((opts && opts.storageKey) || DEFAULTS.storageKey, "1"); } catch (e) { }
  }
  function automation() {
    try { return !!(navigator.webdriver || document.documentElement.getAttribute("data-nointro") === "1"); } catch (e) { return false; }
  }
  function pickLang(o) {
    var l = o.lang || (HAS_DOM && document.documentElement.getAttribute("lang")) || "ar";
    l = String(l).slice(0, 2).toLowerCase(); return STR[l] ? l : "ar";
  }
  function pickMascot(o) {
    var src = o.mascot || (HAS_DOM && window.OSACAD_MARK) || null;
    if (!src) return null;
    if (typeof src === "object") return src;
    var im = new Image(); im.src = src; return im;
  }

  function init(container, opts) {
    var o = assign({}, DEFAULTS, opts), lang = pickLang(o);
    STRC.cur = STR[lang];
    var inst = { onDone: o.onDone, state: "idle", destroyed: false };
    var cv = null, g = null, dpr = 1, cw = 0, ch = 0, view = null;
    var raf = 0, last = 0, elapsed = 0, holdT = 0, fadeT = 0, frames = 0, slow = 0, restorePos = null, listening = false;
    var mascot = pickMascot(o);

    function measure() {
      cw = cv.clientWidth || (container && container.clientWidth) || window.innerWidth || 412;
      ch = cv.clientHeight || (container && container.clientHeight) || window.innerHeight || 900;
      dpr = Math.min(o.maxDpr, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(cw * dpr)); cv.height = Math.max(1, Math.round(ch * dpr));
      view = makeView(cw, ch, dpr, { lang: lang, insets: o.insets, mascot: mascot, showSkip: o.showSkip, year: o.year || (new Date()).getFullYear() });
    }
    function build() {
      if (cv || !HAS_DOM) return;
      container = container || document.body;
      cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true");
      var fixed = container === document.body || container === document.documentElement;
      if (!fixed) { var pos = getComputedStyle(container).position; if (pos === "static") { restorePos = container.style.position; container.style.position = "relative"; } }
      cv.style.cssText = "position:" + (fixed ? "fixed" : "absolute") + ";left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;touch-action:none;opacity:1;transition:opacity " + o.fadeMs + "ms ease";
      container.appendChild(cv); g = cv.getContext("2d"); measure();
    }
    function render(t) { if (!cv) return; STRC.cur = STR[lang]; draw(g, t, view); }
    function onResize() { if (!cv) return; measure(); render(clamp(elapsed / o.durationMs, 0, 1)); }
    function onTap() { inst.skip(); }
    function onKey(e) { if (e && (e.key === "Escape" || e.key === "Back" || e.key === "Enter" || e.key === " ")) inst.skip(); }
    function listen(on) {
      if (!HAS_DOM || on === listening) return; listening = on;
      var f = on ? "addEventListener" : "removeEventListener";
      document[f]("pointerdown", onTap, { passive: true, capture: true });
      document[f]("touchstart", onTap, { passive: true, capture: true });
      document[f]("keydown", onKey, true);
      window[f]("resize", onResize);
      document[f]("visibilitychange", onVis);
    }
    function onVis() {
      if (inst.state !== "playing") return;
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    function cleanup() {
      listen(false); cancelAnimationFrame(raf); raf = 0; clearTimeout(holdT); clearTimeout(fadeT);
      if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
      if (restorePos !== null && container) container.style.position = restorePos;
      cv = null; g = null;
    }
    function finish(skipped, reason) {
      if (inst.state === "done") return; inst.state = "done";
      /* seen = it ran to its end, or he stopped it (tap, back key, reduced motion). Not a replay, and not the
         automation skip a browser makes on its own - that one is our test harness, not his eyes. */
      var why = String(reason || (skipped ? "tap" : "end"));
      if (!inst._replay && why !== "automation") markSeen(o);
      var fire = function () { cleanup(); var cb = inst.onDone; if (typeof cb === "function") { try { cb({ skipped: !!skipped, reason: reason || (skipped ? "tap" : "end") }); } catch (e) { } } };
      if (skipped || !cv) { fire(); return; }
      cv.style.opacity = "0"; fadeT = setTimeout(fire, o.fadeMs);
    }
    function frame(now) {
      raf = 0; if (inst.state !== "playing") return;
      var dt = Math.max(0, now - last); last = now; elapsed += dt; frames++;
      var t = clamp(elapsed / o.durationMs, 0, 1);
      /* حارس الأداء على موبايل ضعيف: لو متوسط الإطار بطيء نخفّض الدقة مرة واحدة */
      if (frames > 3 && frames <= 18) { slow += dt; if (frames === 18 && slow / 15 > 28 && dpr > 1.25) { o.maxDpr = 1.25; measure(); } }
      render(t);
      if (t >= 1) { holdT = setTimeout(function () { finish(false, "end"); }, o.holdMs); return; }
      raf = requestAnimationFrame(frame);
    }

    inst.play = function (po) {
      po = po || {};
      if (inst.destroyed || inst.state === "playing" || inst.state === "done") return inst;
      if (!HAS_DOM) return inst;
      if (!o.force && o.respectAutomation && automation()) { inst.state = "playing"; setTimeout(function () { finish(true, "automation"); }, 0); return inst; }
      build(); inst.state = "playing";
      /* 0.31.478: the seen mark is NOT written here. Writing it when the sequence starts means a start that fails
         later - a thrown frame, a canvas that never draws, the app closing - leaves the drawing marked as watched
         and he never sees it. It is written in finish(), on the two paths that mean he actually saw it: it reached
         its end, or he ended it himself. A replay never touches the mark. */
      inst._replay = !!(po.replay || o.replay);
      var reduce = false; try { reduce = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { }
      listen(true);
      if (reduce) { render(1); holdT = setTimeout(function () { finish(false, "reduced-motion"); }, 700); return inst; }
      render(0); /* أول رسم فوري، من غير انتظار */
      last = performance.now(); raf = requestAnimationFrame(frame);
      return inst;
    };
    inst.skip = function () { if (inst.state === "done" || inst.destroyed) return inst; if (inst.state === "idle") { inst.state = "playing"; } finish(true, "tap"); return inst; };
    inst.renderAt = function (t) { build(); render(clamp(t, 0, 1)); return inst; };
    inst.destroy = function () { inst.destroyed = true; inst.state = "done"; cleanup(); };
    inst.whenReady = function (cb) { if (!mascot || mascot.complete) { cb(); } else { mascot.onload = mascot.onerror = function () { cb(); }; } };
    current = inst;
    if (HAS_DOM) build();
    if (cv) render(0);
    return inst;
  }

  var API = {
    version: "1.0.0",
    init: init,
    play: function (o) { return current ? current.play(o) : null; },
    skip: function () { return current ? current.skip() : null; },
    replay: function (container, opts) { return init(container, assign({}, opts, { replay: true })).play({ replay: true }); },
    shouldPlay: shouldPlay, markSeen: markSeen,
    draw: draw, makeView: makeView, DURATION_S: DUR_S, TIMELINE: T,
    STRINGS: STR
  };
  Object.defineProperty(API, "onDone", { get: function () { return current ? current.onDone : null; }, set: function (f) { if (current) current.onDone = f; } });
  return API;
});
