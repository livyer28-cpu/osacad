/* PDF vector import: reads a vector PDF and writes DXF R12 text.
   Scope: real vector geometry only. No OCR, no raster tracing (that is a separate command). */
const PDFIMPORT = (function () {
  function latin1(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }
  function isWS(c) { return c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00; }
  function isDelim(c) { return c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25; }

  async function inflateFmt(u8, fmt) {
    const ds = new DecompressionStream(fmt);
    const w = ds.writable.getWriter(); w.write(u8); w.close().catch(function (e) { if (typeof __sw === "function") __sw(e); });
    const reader = ds.readable.getReader(); const chunks = []; let total = 0;
    try { for (;;) { const r = await reader.read(); if (r.done) break; if (r.value && r.value.length) { chunks.push(r.value); total += r.value.length; } } }
    catch (e) { /* PDFs often carry padding after the stream end: keep what decoded */ }
    const out = new Uint8Array(total); let off = 0;
    chunks.forEach(function (c) { out.set(c, off); off += c.length; });
    return out;
  }
  async function inflate(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('NO_INFLATE');
    let out = await inflateFmt(u8, 'deflate');
    if (!out.length) { try { out = await inflateFmt(u8, 'deflate-raw'); } catch (e) { if (typeof __sw === "function") __sw(e); } }
    if (!out.length) throw new Error('INFLATE_FAILED');
    return out;
  }

  /* ---------- object scanning ---------- */
  /* ---------- stream filters (filter chains) ---------- */
  function a85Bytes(str) {
    const out = []; let buf = 0, n = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c === 0x7e) break;
      if (c <= 0x20) continue;
      if (c === 0x7a && n === 0) { out.push(0, 0, 0, 0); continue; }
      if (c < 0x21 || c > 0x75) continue;
      buf = buf * 85 + (c - 33); n++;
      if (n === 5) { out.push((buf >>> 24) & 255, (buf >>> 16) & 255, (buf >>> 8) & 255, buf & 255); buf = 0; n = 0; }
    }
    if (n > 0) {
      for (let k = n; k < 5; k++) buf = buf * 85 + 84;
      out.push((buf >>> 24) & 255, (buf >>> 16) & 255, (buf >>> 8) & 255, buf & 255);
      out.length -= (5 - n);
    }
    return out;
  }
  function lzwBytes(bytes) {
    const out = []; let dict = [], codeLen = 9, next = 258, prev = null;
    for (let k = 0; k < 256; k++) dict[k] = [k];
    dict[256] = null; dict[257] = null;
    let bitBuf = 0, bitCnt = 0, i = 0;
    while (i < bytes.length) {
      while (bitCnt < codeLen && i < bytes.length) { bitBuf = (bitBuf << 8) | bytes[i++]; bitCnt += 8; }
      if (bitCnt < codeLen) break;
      const code = (bitBuf >>> (bitCnt - codeLen)) & ((1 << codeLen) - 1);
      bitCnt -= codeLen;
      if (code === 256) { dict = dict.slice(0, 258); codeLen = 9; next = 258; prev = null; continue; }
      if (code === 257) break;
      let entry;
      if (code < next && dict[code]) entry = dict[code];
      else if (prev) entry = prev.concat([prev[0]]);
      else break;
      for (let k = 0; k < entry.length; k++) out.push(entry[k]);
      if (prev) dict[next++] = prev.concat([entry[0]]);
      prev = entry;
      if (next + 1 >= (1 << codeLen) && codeLen < 12) codeLen++;
    }
    return out;
  }
  function rlBytes(bytes) {
    const out = []; let i = 0;
    while (i < bytes.length) {
      const n = bytes[i++];
      if (n === 128) break;
      if (n < 128) { for (let k = 0; k <= n && i < bytes.length; k++) out.push(bytes[i++]); }
      else if (i < bytes.length) { const b = bytes[i++]; for (let k = 0; k < 257 - n; k++) out.push(b); }
    }
    return out;
  }
  function hexBytes(str) {
    const h = str.replace(/[^0-9a-fA-F]/g, ''); const out = [];
    for (let i = 0; i + 1 < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
    return out;
  }
  function filterList(o) {
    const f = o && o.dict && o.dict.Filter;
    if (!f) return [];
    if (f.name) return [f.name];
    if (Array.isArray(f)) return f.map(function (x) { return x && x.name ? x.name : String(x); }).filter(Boolean);
    return [];
  }
  async function decodeStream(o, warn, label) {
    if (!o || !o.raw) return null;
    let bytes = new Uint8Array(o.raw.length);
    for (let i = 0; i < o.raw.length; i++) bytes[i] = o.raw.charCodeAt(i) & 255;
    const fs = filterList(o);
    for (let k = 0; k < fs.length; k++) {
      const f = fs[k];
      try {
        if (f === 'FlateDecode' || f === 'Fl') { let out = await inflateFmt(bytes, 'deflate'); if (!out || !out.length) out = await inflateFmt(bytes, 'deflate-raw'); bytes = out; }
        else if (f === 'ASCII85Decode' || f === 'A85') bytes = new Uint8Array(a85Bytes(latin1(bytes)));
        else if (f === 'LZWDecode' || f === 'LZW') bytes = new Uint8Array(lzwBytes(Array.prototype.slice.call(bytes)));
        else if (f === 'RunLengthDecode' || f === 'RL') bytes = new Uint8Array(rlBytes(Array.prototype.slice.call(bytes)));
        else if (f === 'ASCIIHexDecode' || f === 'AHx') bytes = new Uint8Array(hexBytes(latin1(bytes)));
        else { if (warn) warn.push((label || 'stream') + ': filter ' + f + ' not supported'); return null; }
      } catch (e) { if (warn) warn.push((label || 'stream') + ': cannot decode ' + f + ' (' + e.message + ')'); return null; }
    }
    return latin1(bytes);
  }
  async function expandObjStm(objs, warn) {
    const add = [];
    for (const [num, o] of objs) {
      if (!o.dict || !o.dict.Type || o.dict.Type.name !== 'ObjStm' || !o.raw) continue;
      const src = await decodeStream(o, warn, 'ObjStm ' + num);
      if (!src) continue;
      const n = +(o.dict.N || 0), first = +(o.dict.First || 0);
      if (!n || !first) continue;
      const head = src.slice(0, first).trim().split(/\s+/).map(Number);
      for (let k = 0; k + 1 < head.length && k / 2 < n; k += 2) {
        const onum = head[k], off = head[k + 1];
        const nextOff = (k + 3 < head.length) ? head[k + 3] : (src.length - first);
        const body = src.slice(first + off, first + (nextOff || 0)).trim();
        if (!body || objs.has(onum)) continue;
        if (body.slice(0, 2) === '<<') add.push([onum, { dict: parseDict(body), dictSrc: body }]);
        else add.push([onum, { value: parseValue(body) }]);
      }
    }
    add.forEach(function (p) { objs.set(p[0], p[1]); });
    return add.length;
  }
  function pageObjects(objs) {
    const pages = [], seen = {};
    let rootNum = null;
    for (const [num, o] of objs) {
      if (o.dict && o.dict.Type && o.dict.Type.name === 'Pages' && !o.dict.Parent) { rootNum = num; break; }
    }
    function kidsOf(o) {
      const src = (o && (o.dictSrc || '')) || '';
      const m = /\/Kids\s*\[([^\]]*)\]/.exec(src);
      const out = [];
      if (m) { const re = /(\d+)\s+\d+\s+R/g; let x; while ((x = re.exec(m[1]))) out.push(+x[1]); }
      return out;
    }
    (function walk(num) {
      if (num == null || seen[num]) return; seen[num] = 1;
      const o = objs.get(num); if (!o || !o.dict) return;
      const t = o.dict.Type && o.dict.Type.name;
      if (t === 'Page') { pages.push(num); return; }
      kidsOf(o).forEach(walk);
    })(rootNum);
    if (!pages.length) for (const [num, o] of objs) if (o.dict && o.dict.Type && o.dict.Type.name === 'Page') pages.push(num);
    return pages;
  }

  function findObjects(text) {
    const objs = new Map(); const re = /(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(text))) {
      const num = +m[1]; const start = m.index + m[0].length;
      const endIdx = text.indexOf('endobj', start);
      if (endIdx < 0) continue;
      const body = text.slice(start, endIdx);
      const sIdx = body.indexOf('stream');
      if (sIdx >= 0) {
        let dictTxt = body.slice(0, sIdx);
        let ds = sIdx + 6;
        if (body[ds] === '\r') ds++;
        if (body[ds] === '\n') ds++;
        let len = null;
        const lm = /\/Length\s+(\d+)/.exec(dictTxt);
        if (lm && !new RegExp('\\/Length\\s+' + lm[1] + '\\s+\\d+\\s+R').test(dictTxt)) len = +lm[1];
        const lref = /\/Length\s+(\d+)\s+\d+\s+R/.exec(dictTxt);
        let dataEnd;
        const eIdx = body.lastIndexOf('endstream');
        if (len != null && ds + len <= body.length && /^\s*$/.test(body.slice(ds + len, Math.min(body.length, ds + len + 20)).replace('endstream', ''))) dataEnd = ds + len;
        else dataEnd = eIdx >= 0 ? eIdx : body.length;
        objs.set(num, { dict: parseDict(dictTxt), dictSrc: dictTxt, raw: body.slice(ds, dataEnd) });
      } else {
        const b = body.trim();
        if (b.startsWith('<<')) objs.set(num, { dict: parseDict(b), value: b });
        else objs.set(num, { value: parseValue(b) });
      }
    }
    // second pass: resolve indirect /Length references
    objs.forEach(function (o) {
      if (!o.dict || !o.raw) return;
      const lref = /\/Length\s+(\d+)\s+\d+\s+R/.exec(o.dictSrc || '');
      if (lref) { const l = objs.get(+lref[1]); const n = l && (typeof l.value === 'number' ? l.value : +String(l.value).trim()); if (n > 0 && n <= o.raw.length) o.raw = o.raw.slice(0, n); }
    });
    return objs;
  }
  function parseValue(s) {
    s = s.trim();
    if (s.startsWith('<<')) return parseDict(s);
    if (s.startsWith('[')) {
      const inner = s.slice(1, s.endsWith(']') ? -1 : undefined);
      const out = []; const re = /\/[^\s\/\[\]<>()]+|-?\d*\.?\d+|\btrue\b|\bfalse\b|\bnull\b|<<[\s\S]*?>>|\[[^\]]*\]/g; let m;
      while ((m = re.exec(inner))) out.push(atom(m[0]));
      return out;
    }
    if (s.startsWith('/')) return { name: s.slice(1) };
    return atom(s);
  }
  function atom(t) {
    if (/^-?\d*\.?\d+$/.test(t)) return +t;
    if (t === 'true') return true; if (t === 'false') return false; if (t === 'null') return null;
    if (t.startsWith('/')) return { name: t.slice(1) };
    if (t.startsWith('<<')) return parseDict(t);
    return t;
  }
  function parseDict(t) {
    const d = {}; const re = /\/([^\s\/\[\]<>()]+)\s*(<<|\[[^\]]*\]|\/[^\s\/\[\]<>()]+|-?\d*\.?\d+|\btrue\b|\bfalse\b)/g; let m;
    while ((m = re.exec(t))) {
      const k = m[1]; let v = m[2];
      if (v === '<<') { const s0 = m.index + m[0].length - 2; let depth = 0, i = s0; for (; i < t.length; i++) { if (t[i] === '<' && t[i + 1] === '<') { depth++; i++; } else if (t[i] === '>' && t[i + 1] === '>') { depth--; i++; if (!depth) break; } } d[k] = parseDict(t.slice(s0, i + 1)); re.lastIndex = i + 1; continue; }
      if (v.startsWith('[')) { d[k] = parseValue(v); continue; }
      if (/^-?\d+$/.test(v)) {
        const rest = t.slice(re.lastIndex); const rm = /^\s+(\d+)\s+R\b/.exec(rest);
        if (rm) { d[k] = { ref: +v }; re.lastIndex += rm[0].length; continue; }
      }
      d[k] = atom(v);
    }
    return d;
  }

  function decodeText(s, fontName, fonts) {
    const map = fonts && fontName && fonts[fontName];
    if (!map) return s;
    let out = '';
    for (let i = 0; i < s.length; i++) { const code = s.charCodeAt(i); out += (map[code] != null ? map[code] : String.fromCharCode(code)); }
    return out;
  }
  function parseCMap(txt) {
    const m = {};
    const bf = /beginbfchar([\s\S]*?)endbfchar/g; let x;
    while ((x = bf.exec(txt))) {
      const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g; let y;
      while ((y = re.exec(x[1]))) m[parseInt(y[1], 16)] = String.fromCharCode(parseInt(y[2].slice(0, 4), 16));
    }
    const br = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((x = br.exec(txt))) {
      const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g; let y;
      while ((y = re.exec(x[1]))) { const a = parseInt(y[1], 16), b = parseInt(y[2], 16), c = parseInt(y[3].slice(0, 4), 16); for (let k = a; k <= b && k - a < 512; k++) m[k] = String.fromCharCode(c + (k - a)); }
    }
    return m;
  }

  /* ---------- content stream interpretation ---------- */
  function mul(a, b) { return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]; }
  function apply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

  const HARMLESS = { TL: 1, Tc: 1, Tw: 1, Tz: 1, Ts: 1, Tr: 1, Tf: 1, Td: 1, TD: 1, Tm: 1, 'T*': 1, BT: 1, ET: 1, q: 1, Q: 1, cm: 1, w: 1, RG: 1, rg: 1, g: 1, G: 1, k: 1, K: 1, m: 1, l: 1, c: 1, v: 1, y: 1, re: 1, h: 1, S: 1, s: 1, f: 1, F: 1, 'f*': 1, B: 1, b: 1, 'B*': 1, 'b*': 1, n: 1, Do: 1, Tj: 1, TJ: 1, "'": 1, '"': 1, d0: 1, d1: 1, BDC: 1, EMC: 1, BMC: 1, ri: 1, i: 1 };
  function runContent(src, m0, out, warn, xobjs, fonts, stats) {
    let i = 0, stack = [], ops = [], st = { m: m0, w: 1, col: [0, 0, 0], layer: '0', clip: null, clipPend: null };
    const gs = [];
    let path = [], subpaths = [], pathCurved = false, cur = null, startPt = null, text = null;
    function num(a) { return typeof a === 'number' ? a : 0; }
    function pushLine(p1, p2) { out.push({ t: 'LINE', a: p1, b: p2, layer: st.layer }); }
    /* A clip in a PDF is a PATH, not the box around it. 0.31.342: until now the clip was honoured as the bounding
       box of the clipping path, which is exact for the rectangles most files use and wrong for every other shape -
       geometry inside the box but outside the path came in, and the report still said nothing had been dropped. The
       clip is kept as the rings of the clipping paths now (one entry per W/W*, intersected, as PDF specifies), with
       the box kept as the cheap pre-test and as the fast path for the rectangular case, which is the common one. */
    function ringBox(pts) { let x0 = 1e30, y0 = 1e30, x1 = -1e30, y1 = -1e30; for (const q of pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } return [x0, y0, x1, y1]; }
    function clipMerge(a, b) { if (!a) return b; return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; }
    function inBox(p, c) { return p[0] >= c[0] - 1e-6 && p[0] <= c[2] + 1e-6 && p[1] >= c[1] - 1e-6 && p[1] <= c[3] + 1e-6; }
    /* four distinct corners, every one of them on a corner of the ring's own box: the ring is that rectangle */
    function isRectRing(ring, box) {
      if (ring.length < 4 || ring.length > 5) return false;
      const t = 1e-6, seen = [];
      for (const q of ring) {
        const cx = Math.abs(q[0] - box[0]) <= t ? '0' : (Math.abs(q[0] - box[2]) <= t ? '2' : null);
        const cy = Math.abs(q[1] - box[1]) <= t ? '0' : (Math.abs(q[1] - box[3]) <= t ? '3' : null);
        if (cx === null || cy === null) return false;
        const k = cx + cy; if (seen.indexOf(k) < 0) seen.push(k);
      }
      return seen.length === 4;
    }
    function makeClip(rings, evenOdd, prev) {
      const all = rings.reduce(function (a, b) { return a.concat(b); }, []);
      const b = ringBox(all.length ? all : [[0, 0]]);
      const op = { rings: rings, evenOdd: !!evenOdd, box: b };
      const ops = prev ? prev.ops.concat([op]) : [op];
      const box = prev ? clipMerge(prev.box, b) : b;
      let rectOnly = true;
      for (const o of ops) { if (o.rings.length !== 1 || !isRectRing(o.rings[0], o.box)) { rectOnly = false; break; } }
      return { box: box, ops: ops, rectOnly: rectOnly };
    }
    /* inside one clipping path: even-odd for W*, winding for W, over all of that path's subpaths together, which is
       what makes a hole in a clip path a hole */
    function insideOp(p, op) {
      let wn = 0, cn = 0;
      for (const ring of op.rings) {
        for (let k = 0, n = ring.length; k < n; k++) {
          const a = ring[k], b = ring[(k + 1) % n];
          if ((a[1] <= p[1] && b[1] > p[1]) || (b[1] <= p[1] && a[1] > p[1])) {
            const t = (p[1] - a[1]) / (b[1] - a[1]);
            if (a[0] + t * (b[0] - a[0]) > p[0]) { cn++; wn += b[1] > a[1] ? 1 : -1; }
          }
        }
      }
      return op.evenOdd ? (cn & 1) === 1 : wn !== 0;
    }
    function insideClip(p, clip) { for (const op of clip.ops) if (!insideOp(p, op)) return false; return true; }
    /* Liang-Barsky: the part of a segment that lies inside the clip rectangle, or null when none of it does.
       0.31.272: a segment that crossed the clip edge used to be kept whole, so geometry the PDF hides came in
       anyway whenever it happened to cross the boundary. Now it is cut at the edge and the cut is counted. */
    function clipSeg(p1, p2, c) {
      let t0 = 0, t1 = 1; const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
      const pp = [-dx, dx, -dy, dy], qq = [p1[0] - c[0], c[2] - p1[0], p1[1] - c[1], c[3] - p1[1]];
      for (let k = 0; k < 4; k++) {
        if (pp[k] === 0) { if (qq[k] < 0) return null; continue; }
        const r = qq[k] / pp[k];
        if (pp[k] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
        else { if (r < t0) return null; if (r < t1) t1 = r; }
      }
      return [[p1[0] + t0 * dx, p1[1] + t0 * dy], [p1[0] + t1 * dx, p1[1] + t1 * dy]];
    }
    /* the true clip: cut the segment wherever it crosses any ring edge, then keep the pieces whose midpoint is
       inside the clipping path. Returns 0, 1 or more pieces. */
    function clipSegPath(p1, p2, clip) {
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
      const ts = [0, 1];
      for (const op of clip.ops) for (const ring of op.rings) {
        for (let k = 0, n = ring.length; k < n; k++) {
          const a = ring[k], b = ring[(k + 1) % n];
          const ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
          if (!den) continue;
          const t = ((a[0] - p1[0]) * ey - (a[1] - p1[1]) * ex) / den;
          if (t <= 1e-9 || t >= 1 - 1e-9) continue;
          const u = ((a[0] - p1[0]) * dy - (a[1] - p1[1]) * dx) / den;
          if (u < -1e-9 || u > 1 + 1e-9) continue;
          ts.push(t);
        }
      }
      ts.sort(function (a, b) { return a - b; });
      const out = [];
      for (let k = 1; k < ts.length; k++) {
        const t0 = ts[k - 1], t1 = ts[k];
        if (t1 - t0 < 1e-9) continue;
        const tm = (t0 + t1) / 2;
        if (!insideClip([p1[0] + tm * dx, p1[1] + tm * dy], clip)) continue;
        out.push([[p1[0] + t0 * dx, p1[1] + t0 * dy], [p1[0] + t1 * dx, p1[1] + t1 * dy]]);
      }
      return out;
    }
    function applyClipPend() {
      if (!st.clipPend) return;
      st.clip = makeClip(st.clipPend.rings, st.clipPend.evenOdd, st.clip);
      if (st.clipPend.curved && stats) stats.clipCurved = (stats.clipCurved || 0) + 1;
      st.clipPend = null;
      if (stats) { stats.clipRegions = (stats.clipRegions || 0) + 1; if (!st.clip.rectOnly) stats.clipShaped = (stats.clipShaped || 0) + 1; }
    }
    function flush(stroke) {
      if (path.length > 1) {
        for (let k = 1; k < path.length; k++) {
          let p1 = path[k - 1], p2 = path[k];
          if (st.clip) {
            /* the box first: it is four comparisons and it settles most segments without touching the rings */
            if (!st.clip.rectOnly && !inBox(p1, st.clip.box) && !inBox(p2, st.clip.box)) { if (stats) stats.clipDropped = (stats.clipDropped || 0) + 1; continue; }
            if (st.clip.rectOnly) {
              if (!inBox(p1, st.clip.box) || !inBox(p2, st.clip.box)) {
                const cut = clipSeg(p1, p2, st.clip.box);
                if (!cut) { if (stats) stats.clipDropped = (stats.clipDropped || 0) + 1; continue; }
                if (stats) stats.clipTrimmed = (stats.clipTrimmed || 0) + 1;
                p1 = cut[0]; p2 = cut[1];
              }
            } else if (!(insideClip(p1, st.clip) && insideClip(p2, st.clip))) {
              const parts = clipSegPath(p1, p2, st.clip);
              if (!parts.length) { if (stats) stats.clipDropped = (stats.clipDropped || 0) + 1; continue; }
              if (stats) stats.clipTrimmed = (stats.clipTrimmed || 0) + 1;
              for (const q of parts) if (Math.abs(q[0][0] - q[1][0]) > 1e-9 || Math.abs(q[0][1] - q[1][1]) > 1e-9) pushLine(q[0], q[1]);
              continue;
            }
            if (Math.abs(p1[0] - p2[0]) < 1e-9 && Math.abs(p1[1] - p2[1]) < 1e-9) continue; /* cut down to a point */
          }
          pushLine(p1, p2);
        }
      }
      path = []; subpaths = []; pathCurved = false;
    }
    while (i < src.length) {
      const c = src.charCodeAt(i);
      if (isWS(c)) { i++; continue; }
      if (c === 0x25) { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === 0x28) { // string
        let d = 1, s = ''; i++;
        while (i < src.length && d > 0) { const ch = src[i]; if (ch === '\\') { s += src[i + 1] || ''; i += 2; continue; } if (ch === '(') d++; else if (ch === ')') { d--; if (!d) { i++; break; } } s += ch; i++; }
        ops.push(s); continue;
      }
      if (c === 0x5b || c === 0x5d) { i++; continue; }
      if (c === 0x2f) { // /Name
        let j2 = i + 1; while (j2 < src.length && !isWS(src.charCodeAt(j2)) && !isDelim(src.charCodeAt(j2))) j2++;
        ops.push({ name: src.slice(i + 1, j2) }); i = j2; continue;
      }
      if (c === 0x3c) { // <hex string>
        let j2 = i + 1, hx = '';
        while (j2 < src.length && src[j2] !== '>') { hx += src[j2]; j2++; }
        i = j2 + 1;
        const bytes = (hx.replace(/[^0-9a-fA-F]/g, '') + '0').slice(0, -1).match(/../g) || [];
        ops.push({ hex: bytes.map(function (b) { return parseInt(b, 16); }) }); continue;
      }
      if (c === 0x3c && src[i + 1] === 0x3c) { // inline dict, skip
        let d = 0; while (i < src.length) { if (src[i] === '<' && src[i + 1] === '<') { d++; i += 2; continue; } if (src[i] === '>' && src[i + 1] === '>') { d--; i += 2; if (!d) break; continue; } i++; } continue;
      }
      let j = i; while (j < src.length && !isWS(src.charCodeAt(j)) && !isDelim(src.charCodeAt(j))) j++;
      if (j === i) { i++; continue; } // stray delimiter: always advance
      const tok = src.slice(i, j); i = j;
      if (/^-?\d*\.?\d+$/.test(tok)) { ops.push(+tok); continue; }
      switch (tok) {
        case 'q': gs.push({ m: st.m.slice(), w: st.w, col: st.col.slice(), layer: st.layer, clip: st.clip ? { box: st.clip.box.slice(), rectOnly: st.clip.rectOnly, ops: st.clip.ops.slice() } : null, clipPend: null }); break;
        case 'Q': { const g = gs.pop(); if (g) st = g; break; }
        case 'cm': { const a = ops.slice(-6); st.m = mul(a.map(num), st.m); break; }
        case 'w': st.w = num(ops[ops.length - 1]); break;
        case 'RG': { const a = ops.slice(-3).map(num); st.col = a; st.layer = 'C' + a.map(function (v) { return Math.round(v * 255); }).join('_'); break; }
        case 'rg': { const a = ops.slice(-3).map(num); st.col = a; st.layer = 'C' + a.map(function (v) { return Math.round(v * 255); }).join('_'); break; }
        case 'm': { const a = ops.slice(-2).map(num); if (path.length > 1) subpaths.push(path); cur = apply(st.m, a[0], a[1]); startPt = cur; path = [cur]; break; }
        case 'l': { const a = ops.slice(-2).map(num); const p = apply(st.m, a[0], a[1]); if (!path.length) path = [p]; path.push(p); cur = p; break; }
        case 'c': case 'v': case 'y': {
          const a = ops.slice(-6).map(num);
          let p0 = cur || [0, 0], p1, p2, p3;
          if (tok === 'c') { p1 = apply(st.m, a[0], a[1]); p2 = apply(st.m, a[2], a[3]); p3 = apply(st.m, a[4], a[5]); }
          else if (tok === 'v') { p1 = p0; p2 = apply(st.m, a[0], a[1]); p3 = apply(st.m, a[2], a[3]); }
          else { p1 = apply(st.m, a[0], a[1]); p2 = apply(st.m, a[2], a[3]); p3 = p2; }
          const N = 12; pathCurved = true;
          for (let k = 1; k <= N; k++) { const t = k / N, u = 1 - t; const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]; const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]; path.push([x, y]); }
          cur = p3; break;
        }
        case 're': { const a = ops.slice(-4).map(num); const p1 = apply(st.m, a[0], a[1]), p2 = apply(st.m, a[0] + a[2], a[1]), p3 = apply(st.m, a[0] + a[2], a[1] + a[3]), p4 = apply(st.m, a[0], a[1] + a[3]); path = [p1, p2, p3, p4, p1]; cur = p1; startPt = p1; break; }
        case 'h': if (path.length) { path.push(path[0]); cur = path[0]; } break;
        /* 2026-12-16: W / W* set a clip. It was silently dropped before, so geometry outside the clip was
           imported as if it were inside, and the file was reported clean. The clip is now honoured as the
           bounding box of the clipping path, and anything it removes is counted and reported. */
        case 'W': case 'W*': {
          /* every subpath of this path is part of the clip, and they count together: a nested subpath is a hole
             under W*, and the region is the union of the subpaths, never the box around them */
          const rings = [];
          for (const rp of subpaths) if (rp.length > 2) rings.push(rp.slice());
          if (path.length > 2) rings.push(path.slice());
          if (rings.length) st.clipPend = { rings: rings, evenOdd: tok === 'W*', curved: pathCurved };
          break; }
        case 'S': case 's': case 'f': case 'F': case 'f*': case 'B': case 'b':
          applyClipPend();
          flush(true); break;
        case 'n': applyClipPend(); path = []; subpaths = []; pathCurved = false; break;
        case 'Do': {
          const nm = ops.length && typeof ops[ops.length - 1] === 'string' ? ops[ops.length - 1] : null;
          if (nm && xobjs && xobjs[nm] && !xobjs[nm]._busy) {
            const xo = xobjs[nm]; xo._busy = true;
            try { runContent(xo.src, mul(xo.matrix || [1, 0, 0, 1, 0, 0], st.m), out, warn, xobjs, fonts, stats); }
            finally { xo._busy = false; }
          } else if (nm && !(xobjs && xobjs[nm])) { warn.push('form ' + nm + ': not found'); }
          break;
        }
        case 'BT': text = { tm: [1, 0, 0, 1, 0, 0], lm: [1, 0, 0, 1, 0, 0], size: 12 }; break;
        case 'ET': text = null; break;
        case 'Tf': if (text) { text.size = num(ops[ops.length - 1]); const fn = ops[ops.length - 2]; text.font = fn && fn.name ? fn.name : text.font; } break;
        case 'Tm': if (text) { const a = ops.slice(-6).map(num); text.tm = a; text.lm = a.slice(); } break;
        case 'Td': if (text) { const a = ops.slice(-2).map(num); text.lm = mul([1, 0, 0, 1, a[0], a[1]], text.lm); text.tm = text.lm.slice(); } break;
        case 'TD': if (text) { const a = ops.slice(-2).map(num); text.lm = mul([1, 0, 0, 1, a[0], a[1]], text.lm); text.tm = text.lm.slice(); } break;
        case 'T*': if (text) { text.lm = mul([1, 0, 0, 1, 0, -text.size * 1.2], text.lm); text.tm = text.lm.slice(); } break;
        case 'Tj': case "'": case '"': {
          if (text && typeof ops[ops.length - 1] === 'string') {
            const s = decodeText(ops[ops.length - 1], text.font, fonts); const p = apply(mul(text.tm, st.m), 0, 0);
            out.push({ t: 'TEXT', p: p, h: text.size * Math.hypot(st.m[0], st.m[1]) * Math.hypot(text.tm[0], text.tm[1]) || text.size, s: s, layer: st.layer });
          }
          break;
        }
        case 'TJ': {
          if (text) {
            let raw = '';
            for (let k = 0; k < ops.length; k++) if (typeof ops[k] === 'string') raw += ops[k];
            const s = decodeText(raw, text.font, fonts);
            if (s) { const p = apply(mul(text.tm, st.m), 0, 0); out.push({ t: 'TEXT', p: p, h: text.size, s: s, layer: st.layer }); }
          }
          break;
        }
        case 'g': case 'G': {
          const v = Math.round(num(ops[ops.length - 1]) * 255);
          st.col = [v / 255, v / 255, v / 255]; st.layer = 'C' + v + '_' + v + '_' + v; break;
        }
        case 'k': case 'K': {
          const a = ops.slice(-4).map(num);
          const rgbv = [Math.round(255 * (1 - Math.min(1, a[0] + a[1]))), Math.round(255 * (1 - Math.min(1, a[0] + a[2]))), Math.round(255 * (1 - Math.min(1, a[0] + a[3])))];
          st.col = [rgbv[0] / 255, rgbv[1] / 255, rgbv[2] / 255]; st.layer = 'C' + rgbv.join('_'); break;
        }
        default:
          if (stats && tok && !HARMLESS[tok]) stats.skipped[tok] = (stats.skipped[tok] || 0) + 1;
          break;
      }
      ops = [];
    }
  }

  /* ---------- DXF R12 writer ---------- */
  function dxf(ents, meta) {
    const layers = {}; ents.forEach(function (e) { layers[e.layer] = 1; });
    const L = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(Object.keys(layers).length + 1)];
    Object.keys(layers).forEach(function (n) { L.push('0', 'LAYER', '2', n, '70', '0', '62', '7', '6', 'CONTINUOUS'); });
    L.push('0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
    function P(x, y) { return [x, meta.flip ? -y : y]; }
    ents.forEach(function (e) {
      if (e.t === 'LINE') { const a = P(e.a[0], e.a[1]), b = P(e.b[0], e.b[1]); L.push('0', 'LINE', '8', e.layer, '10', String(a[0]), '20', String(a[1]), '30', '0', '11', String(b[0]), '21', String(b[1]), '31', '0'); }
      else if (e.t === 'TEXT') { const p = P(e.p[0], e.p[1]); L.push('0', 'TEXT', '8', e.layer, '10', String(p[0]), '20', String(p[1]), '30', '0', '40', String(e.h || 2.5), '1', String(e.s).replace(/[\r\n]/g, ' ')); }
    });
    L.push('0', 'ENDSEC', '0', 'EOF');
    return L.join('\n') + '\n';
  }

  async function convert(buf, opts) {
    opts = opts || {};
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const text = latin1(u8);
    if (text.slice(0, 5) !== '%PDF-') throw new Error('NOT_PDF');
    const objs = findObjects(text);
    const warn = [];
    await expandObjStm(objs, warn);
    const pages = pageObjects(objs);
    const totalPages = pages.length || 1;
    const startPage = Math.max(1, Math.min(totalPages, +opts.startPage || 1));
    const endPage = Math.max(startPage, Math.min(totalPages, +opts.endPage || totalPages));
    const stats = { skipped: {}, pages: 0 };
    const contents = [];
    objs.forEach(function (o) {
      if (o.dict && o.dict.Type && o.dict.Type.name === 'Page') {
        const dt = typeof o.value === 'string' ? o.value : '';
        const m = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(dt);
        if (m) (m[1].match(/\d+\s+\d+\s+R/g) || []).forEach(function (r) { contents.push(+r.trim().split(/\s+/)[0]); });
        let refs = o.dict.Contents;
        if (refs && !Array.isArray(refs)) refs = [refs];
        (refs || []).forEach(function (r) { if (r && typeof r === 'object' && r.ref && contents.indexOf(r.ref) < 0) contents.push(r.ref); });
      }
    });
    if (!contents.length) { // fallback: every stream that looks like content
      objs.forEach(function (o, k) { if (o.raw && /(^|\s)(m|l|re)\s/.test(o.raw)) contents.push(k); });
    }
    const ents = [];
    // font resource name -> ToUnicode map
    const fonts = {};
    const fontRes = {};
    const frRe = /\/Font\s*<<([\s\S]{0,3000}?)>>/g; let fm2;
    while ((fm2 = frRe.exec(text))) {
      const nRe2 = /\/([^\s\/\[\]<>()]+)\s+(\d+)\s+\d+\s+R/g; let nm3;
      while ((nm3 = nRe2.exec(fm2[1]))) fontRes[nm3[1]] = +nm3[2];
    }
    for (const [nm3, num3] of Object.entries(fontRes)) {
      const fo = objs.get(num3); if (!fo || !fo.dictSrc) continue;
      const tu = /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(fo.dictSrc); if (!tu) continue;
      const to = objs.get(+tu[1]); if (!to || !to.raw) continue;
      const src2 = await decodeStream(to, warn, 'ToUnicode ' + tu[1]);
      if (src2 == null) continue;
      fonts[nm3] = parseCMap(src2);
    }
    // collect form XObjects (name -> decoded source); a global merge, collisions reported
    const xobjs = {};
    for (const [k, o] of objs) {
      if (!o.dict || !o.dict.Subtype || o.dict.Subtype.name !== 'Form' || !o.raw) continue;
      const src = await decodeStream(o, warn, 'form ' + k);
      if (src == null) continue;
      xobjs['#' + k] = { src: src, matrix: null };
    }
    // name -> object number, taken from every /XObject dictionary in the file
    const xoRe = /\/XObject\s*<<([\s\S]{0,4000}?)>>/g; let xm;
    while ((xm = xoRe.exec(text))) {
      const inner = xm[1]; const nRe = /\/([^\s\/\[\]<>()]+)\s+(\d+)\s+\d+\s+R/g; let nm2;
      while ((nm2 = nRe.exec(inner))) { if (xobjs['#' + nm2[2]]) xobjs[nm2[1]] = xobjs['#' + nm2[2]]; }
    }
    for (let p = startPage; p <= endPage; p++) {
      const pnum = pages[p - 1];
      const po = pnum != null ? objs.get(pnum) : null;
      const refs = [];
      if (po && po.dictSrc) {
        const m = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(po.dictSrc);
        if (m) (m[1].match(/\d+\s+\d+\s+R/g) || []).forEach(function (r) { refs.push(+r.trim().split(/\s+/)[0]); });
      }
      if (po && !refs.length && po.dict) {
        let c = po.dict.Contents; if (c && !Array.isArray(c)) c = [c];
        (c || []).forEach(function (r) { if (r && typeof r === 'object' && r.ref) refs.push(r.ref); });
      }
      const list = refs.length ? refs : (pages.length ? [] : contents);
      for (const n of list) {
        const o = objs.get(n); if (!o || !o.raw) continue;
        const src = await decodeStream(o, warn, 'page ' + p + ' stream ' + n);
        if (src == null) continue;
        runContent(src, [1, 0, 0, 1, 0, 0], ents, warn, xobjs, fonts, stats);
      }
      stats.pages++;
      if (typeof opts.cancelled === 'function' && opts.cancelled()) { const e = new Error('PDF_CANCELLED'); e.__pdfCancel = true; throw e; }
      if (typeof opts.onProgress === 'function') { try { opts.onProgress({ page: p, total: endPage - startPage + 1, done: p - startPage + 1, entities: ents.length }); } catch (e) { if (typeof __sw === "function") __sw(e); } }
      await new Promise(function (r) { setTimeout(r, 0); });
    }
    if (!ents.length) warn.push('no vector geometry found (the page may be a scan or an image only)');
    /* the count and the warning agree: if a clip removed geometry, the message says how many regions and
       how many segments never came in, and the file is still usable. */
    if (stats.clipRegions) warn.push('clip: ' + stats.clipRegions + ' region(s) in the PDF, ' + (stats.clipDropped || 0) + ' segment(s) outside the clip were not imported, ' + (stats.clipTrimmed || 0) + ' segment(s) were cut at the clip edge');
    if (stats.clipShaped) warn.push('clip: ' + stats.clipShaped + ' of those region(s) are not rectangular; their own outline was followed, not the box around it');
    if (stats.clipCurved) warn.push('clip: a clipped region has curved edges; they are followed as short straight segments, so the edge is close but not exact');
    /* the counts travel as numbers too, so the page can say it in the user's language instead of parsing text */
    const clipInfo = stats.clipRegions ? { regions: stats.clipRegions, dropped: stats.clipDropped || 0, trimmed: stats.clipTrimmed || 0, shaped: stats.clipShaped || 0 } : null;
    return { dxf: dxf(ents, { flip: opts.flip === true }), ents: ents, warnings: warn, clip: clipInfo, pages: stats.pages, totalPages: totalPages, startPage: startPage, endPage: endPage, unsupported: stats.skipped };
  }

  async function pageCount(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const text = latin1(u8);
    if (text.slice(0, 5) !== '%PDF-') throw new Error('NOT_PDF');
    const objs = findObjects(text);
    await expandObjStm(objs, []);
    return pageObjects(objs).length || 1;
  }

  return { convert: convert, pageCount: pageCount, _findObjects: findObjects, _runContent: runContent };
})();
if (typeof module !== 'undefined') module.exports = PDFIMPORT;
