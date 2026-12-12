/* Rule-based guided chat (Arabic / English, offline, no AI service). Builds a plan spec through questions, then hands it to PLANGEN. */
const PLANCHAT = (() => {
  const AR = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";
  const norm = s => String(s).replace(/[\u0660-\u0669]/g, c => String(AR.indexOf(c))).replace(/\u066B/g, ".").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[\u0623\u0625\u0622]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064A").replace(/[\u060C\u061B]/g, " ").toLowerCase();
  const hasAr = s => /[\u0600-\u06ff]/.test(s);
  const NUMW = { "واحد": 1, "واحده": 1, "اتنين": 2, "اثنين": 2, "تلاته": 3, "ثلاثه": 3, "تلات": 3, "اربعه": 4, "اربع": 4, "خمسه": 5, "خمس": 5, "سته": 6, "ست": 6, "سبعه": 7, "سبع": 7, "تمانيه": 8, "ثمانيه": 8, "تمن": 8, "تسعه": 9, "تسع": 9, "عشره": 10, "عشر": 10, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10 };
  const UW = [["mm", /^(مم|ملي|ملّي|mm)$/], ["cm", /^(سم|سنتي|cm)$/], ["m", /^(م|متر|امتار|أمتار|m|meter|meters|metre|metres)$/]];
  const TOM = { m: 1, cm: 0.01, mm: 0.001 };
  const ROOMS = [["اوضه نوم", "Bedroom"], ["اوضه الضيوف", "Guest"], ["غرفه نوم", "Bedroom"], ["غرفه معيشه", "Living"], ["اوضه معيشه", "Living"], ["غرفه سفره", "Dining"], ["سفره", "Dining"], ["صاله", "Living"], ["ريسبشن", "Reception"], ["استقبال", "Reception"], ["مطبخ", "Kitchen"], ["حمام", "Bath"], ["دورة مياه", "Bath"], ["تواليت", "Bath"], ["طرقه", "Corridor"], ["ممر", "Corridor"], ["مدخل", "Entry"], ["بلكونه", "Balcony"], ["مخزن", "Store"], ["مكتب", "Office"], ["جراج", "Garage"], ["سلم", "Stair"], ["bedroom", "Bedroom"], ["living", "Living"], ["kitchen", "Kitchen"], ["bath", "Bath"], ["toilet", "Bath"], ["corridor", "Corridor"], ["hall", "Hall"], ["balcony", "Balcony"], ["store", "Store"], ["office", "Office"], ["garage", "Garage"], ["dining", "Dining"], ["reception", "Reception"], ["entry", "Entry"], ["room", "Room"], ["اوضه", "Room"], ["غرفه", "Room"]];
  const SIDEW = [["S", /(جنوب|تحت|south|down|bottom)/], ["N", /(فوق|north|up|top)/], ["E", /(يمين|شرق|east|right)/], ["W", /(يسار|غرب|west|left)/]];
  const T = { // messages: [ar, en]
    start: ["اهلا. هنبني المسقط سؤال سؤال. الاول: الرسم بالمتر ولا بالسنتي ولا بالمللي؟", "Hi. We will build the plan step by step. First: should the drawing be in metres, centimetres or millimetres?"],
    askUnits: ["الوحدة: متر ولا سم ولا مم؟", "Units: metres, cm or mm?"],
    askWall: u => ["سمك الحيطة كام؟ (مثلا 20 سم)", "Wall thickness? (for example 20 cm)"],
    askText: ["حجم حروف الكتابة في الرسم كام؟ (مثلا 25 سم)", "Text height in the drawing? (for example 25 cm)"],
    askRoom: ["قولي على اوضة: الاسم والعرض في العمق. مثال: صالة 5 في 4 متر", "Tell me a room: name and width x depth. Example: Living 5 x 4"],
    badNum: ["مفهمتش الرقم. اكتبه كده: 5 او 20 سم", "I did not get the number. Write it like 5 or 20 cm"],
  };
  const newState = () => ({ spec: { units: null, wall: null, text: null, title: "", rooms: [], openings: [], heights: {} }, hpend: false, hdone: false, pend: null, draft: null, lang: "ar", started: false, ready: null });
  const L = (st, k, ...a) => { const t = typeof T[k] === "function" ? T[k](...a) : T[k]; return t[st.lang === "ar" ? 0 : 1]; };
  /* numbers: returns [{v, unit, i, end}] */
  function nums(s) {
    const out = [], re = /(\d+(?:\.\d+)?|\.\d+)|([^\s\d.,:;*x×=()]+)/g; const toks = []; let m; while ((m = re.exec(s))) toks.push({ t: m[0], n: m[1] !== undefined, i: m.index, e: m.index + m[0].length });
    for (let k = 0; k < toks.length; k++) { const t = toks[k]; let v = null;
      if (t.n) v = parseFloat(t.t); else if (NUMW[t.t] !== undefined && !(k > 0 && toks[k - 1].n)) v = NUMW[t.t]; if (v === null) continue;
      let e = t.e, unit = null, j = k + 1; if (!t.n && NUMW[t.t] !== undefined) { /* word number */ }
      if (toks[j] && /^(و?نص|و?نصف|half)$/.test(toks[j].t)) { v += 0.5; e = toks[j].e; j++; } else if (toks[j] && /^(وربع)$/.test(toks[j].t)) { v += 0.25; e = toks[j].e; j++; }
      if (toks[j] && !toks[j].n) { for (const [u, re2] of UW) if (re2.test(toks[j].t)) { unit = u; e = toks[j].e; j++; break; } }
      out.push({ v, unit, i: t.i, end: e }); } return out; }
  const toUnits = (x, units) => x.unit ? x.v * TOM[x.unit] / TOM[units] : x.v;
  const r4 = v => Math.round(v * 10000) / 10000;
  function findRoomWord(s) { for (const [k, en] of ROOMS) { const re = new RegExp("(^|[^\\u0600-\\u06ffa-z])" + k + "(?=$|[^\\u0600-\\u06ffa-z])"); const m = re.exec(s); if (m) return { key: k, en, idx: m.index + m[1].length }; } return null; }
  function mkName(st, base) { const n = st.spec.rooms.filter(r => r.base === base).length; return n ? base + "_" + (n + 1) : base; }
  function roomRef(st, s) { // an existing room mentioned in s
    let best = null; for (const r of st.spec.rooms) { const keys = [r.name.toLowerCase().replace(/_/g, " "), r.name.toLowerCase(), (r.disp || "")]; for (const k of keys) { if (k && s.includes(k)) { const re = /_(\d+)$/.exec(r.name); if (!best || k.length > best.k.length) best = { r, k }; } } }
    if (best) return best.r;
    const w = findRoomWord(s); if (w) { const c = st.spec.rooms.filter(r => r.base === w.en); const mm = nums(s.slice(w.idx + w.key.length, w.idx + w.key.length + 8)); if (c.length === 1) return c[0]; if (c.length > 1 && mm.length && mm[0].v >= 1 && mm[0].v <= c.length && !mm[0].unit) return c[mm[0].v - 1]; if (c.length > 1) return { ambiguous: c }; } return null; }
  function sideOf(s) { for (const [k, re] of SIDEW) if (re.test(s)) return k; return null; }
  function reset(st) { const lang = st.lang; Object.assign(st, newState()); st.lang = lang; }
  function summary(st) { const sp = st.spec; const l = [(st.lang === "ar" ? "الملخص: " : "Summary: ") + sp.units + ", wall " + sp.wall + ", text " + sp.text]; sp.rooms.forEach(r => l.push(r.name + "  " + r.w + " x " + r.d + "  @ (" + r4(r.x) + ", " + r4(r.y) + ")")); sp.openings.forEach(o => l.push(o.kind + " " + o.room + " " + o.side + " off " + o.off + " w " + o.wd + (o.kind === "door" ? " " + o.swing : ""))); return l.join("\n"); }
  function toDsl(sp) { const q = n => /\s|[^\x20-\x7e]/.test(n) ? '"' + n + '"' : n; const o = ["units " + sp.units, "wall " + sp.wall, "text " + sp.text]; if (sp.title) o.push("title " + sp.title); for (const k of ["wall", "door", "window", "sill", "slab"]) if (sp.heights && sp.heights[k] > 0) o.push("height " + k + " " + sp.heights[k]); sp.rooms.forEach(r => o.push("room " + q(r.name) + " " + r4(r.x) + " " + r4(r.y) + " " + r.w + " " + r.d));
    sp.openings.forEach(p => o.push(p.kind + " " + q(p.room) + " " + p.side + " " + r4(p.off) + " " + r4(p.wd) + (p.kind === "door" ? " " + p.swing + " " + p.hinge : ""))); return o.join("\n") + "\n"; }
  const HSC = { m: 1, cm: 100, mm: 1000 }, HDEF = { wall: 3.0, door: 2.1, window: 1.2, sill: 0.9, slab: 0.2 }, HAR = { wall: "الحيطة", door: "الباب", window: "الشباك", sill: "الشباك من الارض", slab: "البلاطة" };
  const hShow = (st, lang) => { const sp = st.spec, k = HSC[sp.units] || 1; return ["wall", "door", "window", "sill", "slab"].map(n => { const g = sp.heights[n] > 0; const v = g ? sp.heights[n] : r4(HDEF[n] * k); return (lang === "ar" ? HAR[n] : n) + " " + v + " " + sp.units + (g ? "" : (lang === "ar" ? " (مفترضة)" : " (ASSUMED)")); }).join("، "); };
  function parseHeights(st, s) { const sp = st.spec, got = {}; const parts = s.split(/[\n,;]+|\s+(?=(?:ال)?(?:حيط|جدار|باب|شباك|بلاط|سقف|wall|door|window|sill|slab|floor)|and\s)/);
    for (const c of parts) { const ns = nums(c).filter(x => x.v > 0); if (!ns.length) continue; const U = x => r4(toUnits(x, sp.units)); const sm = /(من الارض|عن الارض|sill|اساس الشباك|above (?:the )?floor)/.exec(c);
      if (sm) { const after = ns.find(x => x.i >= sm.index), before = ns.filter(x => x.i < sm.index).pop(); if (after) { got.sill = U(after); if (before && /(شباك|window)/.test(c)) got.window = U(before); } else if (before) got.sill = U(before); continue; }
      const n = ns[0]; let k = null; if (/(شباك|window)/.test(c)) k = "window"; else if (/(باب|door)/.test(c)) k = "door"; else if (/(بلاط|سقف|slab|ارضيه|floor)/.test(c)) k = "slab"; else if (/(حيط|جدار|wall|ارتفاع المبني|ceiling|ارتفاع)/.test(c)) k = "wall";
      if (k) got[k] = U(n); } return got; }
  const HDEFW = /(افتراضي|default|assumed|سيب|عادي|skip|تخطي|كمل|اوكي|ok|okay|زي ما هي|خلاص|تم|done)/;
  /* ---------- the turn ---------- */
  function step(st, msg0) {
    const R = []; const say = (ar, en) => R.push(st.lang === "ar" ? ar : en);
    const raw = String(msg0 || "").trim(); if (hasAr(raw)) st.lang = "ar"; else if (/[a-z]/i.test(raw)) st.lang = "en"; const s = norm(raw), sp = st.spec; st.ready = null;
    if (!st.started) { st.started = true; if (!raw) { R.push(L(st, "start")); return R; } }
    const has = re => re.test(s);
    // controls
    if (has(/^(ابدا من جديد|من الاول|reset|restart|start over)/)) { reset(st); st.started = true; R.push(L(st, "start")); return R; }
    if (has(/^(تراجع|undo|الغي اخر|امسح اخر)/)) { if (sp.openings.length && (!sp.rooms.length || sp.openings[sp.openings.length - 1].seq > sp.rooms[sp.rooms.length - 1].seq)) { const o = sp.openings.pop(); say("مسحت " + (o.kind === "door" ? "الباب" : "الشباك") + " الاخير.", "Removed the last " + o.kind + "."); } else if (sp.rooms.length) { const r = sp.rooms.pop(); sp.openings = sp.openings.filter(o => o.room !== r.name); say("مسحت الاوضة " + r.name + " ومعاها فتحاتها.", "Removed room " + r.name + " and its openings."); } else say("مفيش حاجة امسحها.", "Nothing to undo."); st.pend = null; st.draft = null; return R; }
    if (has(/^(ملخص|summary|show|اعرض)/)) { R.push(summary(st)); return R; }
    const delm = /^(امسح|شيل|delete|remove)\s+(.*)$/.exec(s); if (delm && !/^(اخر)/.test(delm[2])) { const r = roomRef(st, delm[2]); if (r && r.name) { sp.rooms = sp.rooms.filter(x => x !== r); sp.openings = sp.openings.filter(o => o.room !== r.name); say("مسحت " + r.name + ".", "Removed " + r.name + "."); } else say("اي اوضة؟", "Which room?"); return R; }
    if (!st.hpend && st.hdone && has(/(ارتفاع|height)/) && !has(/(ifc|revit|ريفت|ريفيت)/)) { const g2 = parseHeights(st, s); if (Object.keys(g2).length) { Object.assign(sp.heights, g2); const R0 = R.length; finish(st, R); if (st.ready) say("ارتفاعات الـ IFC: " + hShow(st, "ar") + ". دوس زرار IFC عشان تحفظ الملف.", "IFC heights: " + hShow(st, "en") + ". Tap the IFC button to save the file."); return R; } }
    if (has(/(ifc|revit|ريفت|ريفيت)/) && !st.hpend) { if (!sp.units || !(sp.wall > 0) || !sp.rooms.length) { say("عشان ملف Revit لازم تكون ضفت اوضة على الاقل (وحدة وسمك حيطة). كمل الاول وبعدين قول ريفت.", "For the Revit file I need at least one room (with units and wall thickness). Finish those first, then say Revit."); return R; }
      if (st.hdone) { return finish(st, R); }
      st.hpend = true; say("ملف Revit (IFC) محتاج ارتفاعات. قولي: ارتفاع الحيطة، ارتفاع الباب، ارتفاع الشباك، الشباك من الارض كام، وسمك البلاطة. مثال: حيطة 3 م، باب 2.1، شباك 1.2 من الارض 0.9، بلاطة 20 سم. اللي مش هتقوله هيتحط بقيمة مفترضة (مش من عندك، ومكتوبة مفترضة): " + hShow(st, "ar") + ". او اكتب «افتراضي» ناخدهم كلهم كده.", "The Revit file (IFC) needs heights. Tell me: wall height, door height, window height, window sill height, slab thickness. Example: wall 3 m, door 2.1, window 1.2, sill 0.9, slab 20 cm. Anything you skip gets an ASSUMED value (not yours, and marked assumed): " + hShow(st, "en") + ". Or type default to take them all."); return R; }
    if (st.hpend) { const got = parseHeights(st, s), isDef = HDEFW.test(s);
      if (!Object.keys(got).length && !isDef) { say("مفهمتش الارتفاعات. اكتبها كده: حيطة 3 م، باب 2.1 او اكتب افتراضي.", "I did not get the heights. Write like: wall 3 m, door 2.1, or type default."); return R; }
      Object.assign(sp.heights, got); st.hpend = false; st.hdone = true;
      const n0 = R.length; finish(st, R); if (st.ready) { say("ارتفاعات الـ IFC: " + hShow(st, "ar") + ". دوس زرار IFC عشان تحفظ الملف.", "IFC heights: " + hShow(st, "en") + ". Tap the IFC button to save the file."); } return R; }
    if (has(/^(خلاص|تم|كفايه|ولد|ابني|اطلع|اعمل الملف|done|finish|generate|build)/)) return finish(st, R);
    // pending question first
    if (st.pend === "units" || !sp.units) { let u = null; const w = s.split(/\s+/).map(x => x.replace(/[^\u0600-\u06ffa-z]/g, "")); for (const x of w) for (const [k, re] of UW) if (re.test(x)) u = u || k; if (/متر/.test(s)) u = u || "m"; if (/(سم|سنتي)/.test(s)) u = "cm"; if (/(مم|ملي)/.test(s)) u = "mm"; if (!u) { R.push(L(st, "askUnits")); return R; } sp.units = u; say("تمام، الوحدة " + u + ".", "OK, units " + u + "."); st.pend = null; }
    if (!(sp.wall > 0)) { const n = nums(s); const w = n.find(x => x.v > 0); if (has(/(سمك|حيط|جدار|wall|الطوب)/) && w || st.pend === "wall" && w) { sp.wall = r4(toUnits(w, sp.units)); st.pend = null; say("سمك الحيطة " + sp.wall + " " + sp.units + ".", "Wall thickness " + sp.wall + " " + sp.units + "."); } else { st.pend = "wall"; R.push(L(st, "askWall")); return R; } }
    if (!(sp.text > 0)) { const n = nums(s); const w = n.find(x => x.v > 0); if (st.pend === "text" && w) { sp.text = r4(toUnits(w, sp.units)); st.pend = null; say("حجم الكتابة " + sp.text + " " + sp.units + ". قولي على الاوضة الاولى.", "Text height " + sp.text + " " + sp.units + ". Tell me the first room."); return R; } else { st.pend = "text"; R.push(L(st, "askText")); return R; } }
    // wall / text height changes at any time
    { const n = nums(s); if (n.length === 1 && has(/(سمك|wall thickness|سمك الحيطه)/) && !has(/(باب|شباك|door|window)/)) { sp.wall = r4(toUnits(n[0], sp.units)); say("غيرت سمك الحيطة لـ " + sp.wall + ". الاوض اللي اتحطت قبل كده لسه على مكانها.", "Wall thickness is now " + sp.wall + ". Rooms already placed keep their positions."); return R; } }
    // continuing a draft
    if (st.draft) { const d = st.draft; return d.kind === "room" ? roomTurn(st, s, R, d) : openTurn(st, s, R, d); }
    // new item
    if (has(/(باب|door)/) && !has(/(اوضه باب)/)) return openTurn(st, s, R, { kind: "door" }, true);
    if (has(/(شباك|window|شبابيك)/)) return openTurn(st, s, R, { kind: "window" }, true);
    const tm = /^(عنوان|اسم المشروع|title)\s+(.*)$/.exec(raw); if (tm) { sp.title = tm[2].replace(/"/g, ""); say("العنوان: " + sp.title, "Title: " + sp.title); return R; }
    return roomTurn(st, s, R, { kind: "room" }, true);
  }
  function roomTurn(st, s, R, d, first) {
    const sp = st.spec, say = (ar, en) => R.push(st.lang === "ar" ? ar : en); const n = nums(s);
    if (first) { const w = findRoomWord(s); const nm = /(?:اسمها|اسمه|name)\s+([^\s]+)/.exec(s);
      if (w) { d.base = w.en; d.disp = w.key; } else if (nm) { d.base = nm[1]; d.disp = nm[1]; }
      else if (n.length >= 1 && !sp.rooms.length) { d.base = "Room"; d.disp = "اوضه"; } else if (!n.length) { say("مفهمتش. قولي على اوضة (الاسم والعرض في العمق) او اكتب خلاص لو خلصنا.", "I did not understand. Tell me a room (name and width x depth) or type done."); return R; } else { d.base = "Room"; d.disp = "room"; }
      const num0 = n.filter(x => !(w && false)); const wd = /(عرض|width)\D{0,8}(\d+(?:\.\d+)?)/.exec(s); const dp = /(عمق|طول|depth|length)\D{0,8}(\d+(?:\.\d+)?)/.exec(s);
      const nn = n.filter(x => x.v > 0); const pl = /(?:عند|at)\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/.exec(s);
      let dims = nn.filter(x => !(pl && x.i >= pl.index)); if (/(?:ونص|نص)/.test(s)) { /* handled in nums */ }
      if (dims.length >= 2) { d.w = r4(toUnits(dims[0], sp.units)); d.d = r4(toUnits(dims[1], sp.units)); if (wd && dp && wd.index > dp.index) { const t = d.w; d.w = d.d; d.d = t; } }
      else if (dims.length === 1) { d.w = r4(toUnits(dims[0], sp.units)); d.needD = true; }
      if (pl) { d.x = parseFloat(pl[1]); d.y = parseFloat(pl[2]); d.abs = true; }
      if (d.base === "Room" && !w) d.needName = true; if (!sp.rooms.length && !d.abs) { d.x = 0; d.y = 0; d.abs = true; d.auto0 = true; } st.draft = d; d.placeTried = false; }
    else { // answer to a pending question
      if (d.ask === "name") { const w = findRoomWord(s); d.base = w ? w.en : s.split(/\s+/)[0]; d.disp = w ? w.key : s.split(/\s+/)[0]; d.needName = false; }
      else if (d.ask === "dims") { const nn = nums(s).filter(x => x.v > 0); if (nn.length >= 2) { d.w = r4(toUnits(nn[0], sp.units)); d.d = r4(toUnits(nn[1], sp.units)); d.needD = false; } else if (nn.length === 1 && d.needD) { d.d = r4(toUnits(nn[0], sp.units)); d.needD = false; } }
      else if (d.ask === "place") { applyPlacement(st, s, d); } }
    if (!d.placeTried && !d.abs) applyPlacement(st, s, d, true);
    if (d.needName) { d.ask = "name"; say("اسم الاوضة ايه؟ (صالة، مطبخ، اوضة نوم، حمام...)", "What is this room called? (living, kitchen, bedroom, bath...)"); return R; }
    if (!(d.w > 0) || d.needD || !(d.d > 0)) { d.ask = "dims"; if (d.w > 0) say("العرض " + d.w + ". والعمق كام؟", "Width " + d.w + ". And the depth?"); else say("المقاس كام؟ اكتبه كده: 5 في 4", "What size? Write it like 5 x 4"); return R; }
    if (!d.abs && d.x === undefined) { d.ask = "place"; const last = sp.rooms[sp.rooms.length - 1]; say("الاوضة دي فين؟ مثال: يمين " + last.name + " او تحت " + last.name + " او فوق او يسار. (ممكن كمان: عند 0 0)", "Where does this room go? Example: right of " + last.name + ", below, above or left. (or: at 0 0)"); return R; }
    const name = mkName(st, d.base); const room = { name, base: d.base, disp: d.disp, w: d.w, d: d.d, x: r4(d.x), y: r4(d.y), seq: (st.seq = (st.seq || 0) + 1) }; sp.rooms.push(room); st.draft = null;
    say("تمام: " + name + " " + d.w + " في " + d.d + " عند (" + room.x + "، " + room.y + (d.auto0 ? ") — الاوضة الاولى بدأتها من نقطة الاصل" : ")") + ". عايز تزود باب او شباك او اوضة تانية؟ (او اكتب خلاص)", "Added " + name + " " + d.w + " x " + d.d + " at (" + room.x + ", " + room.y + ")" + (d.auto0 ? " (first room starts at the origin)" : "") + ". Add a door, a window, another room, or type done.");
    if (/[\u0600-\u06ff]/.test(room.name)) say("ملحوظة: الاسم عربي، ممكن يظهر مقلوب في بعض البرامج.", "Note: Arabic name may display reversed in some programs.");
    return R;
  }
  function applyPlacement(st, s, d, soft) {
    const sp = st.spec; d.placeTried = true; const ref = roomRef(st, s) || (sp.rooms.length ? null : null); const side = sideOf(s);
    if (/(شمال)\b/.test(s) && !side) { d.ask = "place"; return; }
    if (!side) return; let A = ref && ref.name ? ref : (ref && ref.ambiguous ? null : sp.rooms[sp.rooms.length - 1]); if (!A) return; const t = sp.wall;
    if (side === "E") { d.x = A.x + A.w + t; d.y = A.y; } else if (side === "W") { d.x = A.x - t - d.w; d.y = A.y; } else if (side === "N") { d.x = A.x; d.y = A.y + A.d + t; } else { d.x = A.x; d.y = A.y - t - d.d; }
    d.placedRef = A.name;
  }
  function openTurn(st, s, R, d, first) {
    const sp = st.spec, say = (ar, en) => R.push(st.lang === "ar" ? ar : en); const n = nums(s).filter(x => x.v >= 0);
    if (!sp.rooms.length) { st.draft = null; say("اضيف اوضة الاول وبعدين الباب.", "Add a room first, then the door."); return R; }
    if (first) { d.swing = /(برا|خارج|out)/.test(s) ? "out" : "in"; d.hinge = /(end|اخر الضلع)/.test(s) ? "end" : "start"; st.draft = d; }
    const ref = roomRef(st, s); if (ref && ref.name) d.room = ref.name; else if (ref && ref.ambiguous && !d.room) { d.ask = "room"; say("انهي واحدة: " + ref.ambiguous.map(r => r.name).join(" او ") + "؟", "Which one: " + ref.ambiguous.map(r => r.name).join(" or ") + "?"); return R; }
    if (!d.room && sp.rooms.length === 1) d.room = sp.rooms[0].name;
    if (d.ask === "room" && !d.room) { const nm = sp.rooms.find(r => s.includes(r.name.toLowerCase())); if (nm) d.room = nm.name; }
    const sd = sideOf(s); if (sd && !d.side) d.side = sd; if (/(شمال)\b/.test(s) && !d.side && !sd) { d.ask = "side"; say("شمال يعني فوق ولا يسار؟", "Does شمال mean top or left?"); return R; }
    const wm = /(?:عرض|width)\s*(\d+(?:\.\d+)?|[^\s\d]+)/.exec(s), om = /(?:بعد|من الركن|من|offset|at)\s*(\d+(?:\.\d+)?)/.exec(s); const mid = /(في النص|فى النص|نص الضلع|center|middle|centre)/.test(s);
    const vals = n.filter(x => !/^(0)$/.test(String(x.v)) || true); let lab = {};
    if (wm) { const k = n.find(x => x.i >= wm.index && x.i <= wm.index + wm[0].length); if (k) lab.w = k; } if (om) { const k2 = n.find(x => x.i >= om.index && x.i <= om.index + om[0].length && x !== lab.w); if (k2) lab.o = k2; }
    const free = n.filter(x => x !== lab.w && x !== lab.o);
    if (lab.w) d.wd = r4(toUnits(lab.w, sp.units)); if (lab.o) d.off = r4(toUnits(lab.o, sp.units)); if (mid) d.mid = true;
    if (free.length && !(d.ask === "room" || d.ask === "side")) { const f = free.map(x => r4(toUnits(x, sp.units))); if (d.wd === undefined && d.off === undefined && !d.mid && f.length >= 2) { d.off = f[0]; d.wd = f[1]; } else if (d.wd === undefined && (d.off !== undefined || d.mid)) d.wd = f[0]; else if (d.off === undefined && d.wd !== undefined && !d.mid) d.off = f[0]; else if (d.wd === undefined && d.off === undefined && f.length === 1) { if (d.ask === "off") d.off = f[0]; else d.wd = f[0]; } }
    const label = d.kind === "door" ? (st.lang === "ar" ? "الباب" : "door") : (st.lang === "ar" ? "الشباك" : "window");
    if (!d.room) { d.ask = "room"; say("على انهي اوضة؟ " + sp.rooms.map(r => r.name).join("، "), "Which room? " + sp.rooms.map(r => r.name).join(", ")); return R; }
    if (!d.side) { d.ask = "side"; say(label + " على انهي ضلع في " + d.room + "؟ (فوق / تحت / يمين / يسار)", "Which side of " + d.room + "? (top / bottom / right / left)"); return R; }
    if (!(d.wd > 0)) { d.ask = "wd"; say("عرض " + label + " كام؟", "Width of the " + label + "?"); return R; }
    const room = sp.rooms.find(r => r.name === d.room), len = (d.side === "S" || d.side === "N") ? room.w : room.d;
    if (d.off === undefined && d.mid) d.off = r4((len - d.wd) / 2);
    if (d.off === undefined) { d.ask = "off"; say(label + " يبدأ بعد كام من ركن الضلع؟ (الضلع طوله " + len + "). او قول: في النص", "How far from the start of the side? (the side is " + len + " long). Or say: in the middle"); return R; }
    if (d.off + d.wd > len + 1e-6) { d.ask = "off"; d.off = undefined; d.mid = false; say("ده طالع برا الضلع (طوله " + len + "). قولي بعد كام تاني او العرض.", "That goes past the side (" + len + " long). Give the offset again."); return R; }
    const o = { kind: d.kind, room: d.room, side: d.side, off: d.off, wd: d.wd, swing: d.swing || "in", hinge: d.hinge || "start", seq: (st.seq = (st.seq || 0) + 1) }; sp.openings.push(o); st.draft = null;
    const sn = { S: "تحت", N: "فوق", E: "يمين", W: "يسار" }[o.side];
    say("تمام: " + label + " في " + o.room + " ضلع " + sn + "، بعد " + o.off + " وعرض " + o.wd + (o.kind === "door" ? "، يفتح " + (o.swing === "in" ? "لجوه" : "لبرا") + " (لو عايز عكسه قول تراجع وكرر مع «برا»)" : "") + ". كمان حاجة؟ (او خلاص)", (o.kind === "door" ? "Door" : "Window") + " in " + o.room + " side " + o.side + ", offset " + o.off + ", width " + o.wd + (o.kind === "door" ? ", opens " + (o.swing === "in" ? "inward" : "outward") + " (say undo and repeat with 'out' to flip)" : "") + ". Anything else? (or done)");
    return R;
  }
  function finish(st, R) {
    const say = (ar, en) => R.push(st.lang === "ar" ? ar : en); const sp = st.spec;
    /* RC72f: whatever he did not give in the chat comes from the drawing setup (units, text height, wall), so the plan's
       sizes match the drawing he is working in. Default when the drawing carries no scale: 2.5 mm printed at 1:1000. */
    try { st.setup = st.setup || (typeof drawingSetup === "function" ? drawingSetup() : null); } catch (e) { st.setup = null; }
    if (st.setup) { const su = st.setup;
      if (!sp.units && su.units) { sp.units = su.units; say("خدت الوحدة من الرسمة: " + su.units + ".", "Units from the drawing: " + su.units + "."); }
      if (!(sp.text > 0) && su.text > 0) { sp.text = r4(su.text); say("حجم الكتابة من " + (su.textFrom.indexOf("assumed") === 0 ? "الافتراض 1:1000" : "إعداد الرسمة") + ": " + r4(su.text) + ".", "Text height from " + su.textFrom + ": " + r4(su.text) + "."); }
      if (!(sp.wall > 0) && su.wall > 0) sp.wall = r4(su.wall); }
    if (!sp.units || !(sp.wall > 0) || !(sp.text > 0) || !sp.rooms.length) { say("لسه ناقص: " + [!sp.units && "الوحدة", !(sp.wall > 0) && "سمك الحيطة", !(sp.text > 0) && "حجم الكتابة", !sp.rooms.length && "اوضة واحدة على الاقل"].filter(Boolean).join("، ") + ".", "Still missing: " + [!sp.units && "units", !(sp.wall > 0) && "wall thickness", !(sp.text > 0) && "text height", !sp.rooms.length && "at least one room"].filter(Boolean).join(", ") + "."); return R; }
    const dsl = toDsl(sp), P = PLANGEN.parse(dsl, st.setup);
    if (P.errors.length) { say("فيه مشكلة في المقاسات:", "There is a problem with the sizes:"); P.errors.forEach(e => R.push("- " + e)); say("صلحها (امسح اوضة او غيّر مكانها) وقول خلاص تاني.", "Fix it (delete a room or move it) and say done again."); return R; }
    const out = PLANGEN.toLisp(P, "app"); const ifcR = PLANGEN.toIfc(P); st.ready = { ifc: ifcR.ifc, ifcStats: ifcR.stats, ifcConfirmed: !!st.hdone, hAssumed: Object.keys(P.cfg.hAssumed || {}), dsl, lsp: out.lsp, lspAutocad: PLANGEN.toLisp(P, "autocad").lsp, lspApp: PLANGEN.toLisp(P, "app", true).lsp, ents: out.ents, bbox: out.bbox, warnings: P.warnings };
    R.push(summary(st)); P.warnings.forEach(w => R.push("! " + w)); ((out && out.warnings) || []).forEach(w => R.push("! " + w)); if (P.cfg && P.cfg.assumed) { const A = Object.keys(P.cfg.assumed); if (A.length) R.push((st.lang === "ar" ? "قيم مأخوذة من الرسمة (تقدر تغيرها): " : "Values taken from the drawing (you can change them): ") + A.join(", ")); }
    say("الملف جاهز: " + out.ents.length + " عنصر على 6 طبقات. دوس «شغل» وهيترسم.", "File ready: " + out.ents.length + " objects on 6 layers. Tap Run to draw it.");
    if (!st.hdone) say("لو عايزه في Revit اكتب «ريفت» وهسألك عن الارتفاعات وبعدين تحفظ ملف IFC.", "For Revit, type Revit: I will ask for the heights and then you can save an IFC file.");
    return R;
  }
  return { newState, step, toDsl, nums, norm };
})();
if (typeof module !== "undefined") { module.exports = PLANCHAT; global.PLANGEN = global.PLANGEN || require("./plangen.js"); }
