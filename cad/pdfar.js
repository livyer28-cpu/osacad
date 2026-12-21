/* RC179 (Osama's report: the quantity table PDF printed Arabic layer names as «؟»).
   The page is now written with a real Arabic font instead of Helvetica/WinAnsi:
   the font that ships in arfont.js is embedded as a Type0 / Identity-H font with a
   ToUnicode map, so the Arabic is text in the file (searchable and copyable, not a
   picture), the letters are shaped (isolated / final / initial / medial, lam-alef
   ligatures) and each line is written in visual right-to-left order.
   Everything the writer emits stays ASCII (the font travels ASCII85-encoded), so the
   byte offsets in the xref table are exact. */
(function () {
  const F = (typeof window !== "undefined" && window.OSAFONT) || null;
  if (!F) { window.PDFAR = null; return; }
  const FORMS = F.forms, CLS = F.cls, LIG = F.lig, GID = F.gid, WID = F.w, UPEM = F.upem || 1000;
  const SC = 1000 / UPEM;
  const isAr = cp => (cp >= 0x600 && cp <= 0x6ff) || (cp >= 0x750 && cp <= 0x77f) || (cp >= 0xfb50 && cp <= 0xfeff);
  const isLat = cp => (cp >= 0x30 && cp <= 0x39) || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || cp === 0xb0 || cp === 0xd7 || cp === 0xf7;
  let usedGid = new Map();          /* glyph -> the character it came from (for ToUnicode) */

  function shape(cps) {            /* logical order in, presentation forms out */
    const out = [];
    for (let i = 0; i < cps.length; i++) {
      const c = cps[i], d = FORMS[c];
      if (!d) { out.push(c); continue; }
      const p = i ? cps[i - 1] : 0, n = i + 1 < cps.length ? cps[i + 1] : 0;
      const joinPrev = p && CLS[p] === "D";                 /* the letter before can connect forward */
      const joinNext = n && (CLS[n] === "D" || CLS[n] === "R"); /* the letter after accepts a connection */
      if (c === 0x644 && LIG[n]) { const l = LIG[n]; out.push(joinPrev ? (l.fin || l.iso) : l.iso); i++; continue; }
      out.push(joinPrev ? (joinNext ? d[3] : d[1]) : (joinNext ? d[2] : d[0]));
    }
    return out;
  }
  function runs(cps) {
    const out = []; let cur = null;
    for (const cp of cps) {
      const d = isAr(cp) ? 2 : (isLat(cp) ? 1 : 0);
      if (cur && (d === 0 || d === cur.d)) { cur.cps.push(cp); continue; }
      cur = { d: d || 1, cps: [cp] }; out.push(cur);
    }
    return out;
  }
  function visual(cps) {           /* shaped characters in visual order */
    let base = 1;
    for (const cp of cps) { if (isAr(cp)) { base = 2; break; } if (isLat(cp)) { base = 1; break; } }
    const rs = runs(cps), seq = base === 2 ? rs.slice().reverse() : rs, out = [];
    for (const r of seq) {
      if (r.d === 2) { for (let i = r.cps.length - 1; i >= 0; i--) out.push(r.cps[i]); }
      else for (const cp of r.cps) out.push(cp);
    }
    return out;
  }
  /* one string -> the hex string of its glyph ids and its width in em units */
  function enc(str) {
    const cps = []; for (const ch of String(str)) cps.push(ch.codePointAt(0));
    const vis = visual(shape(cps));
    let hex = "", w = 0;
    for (const cp of vis) {
      let g = GID[cp];
      if (g == null) { g = GID[0x3f]; if (g == null) continue; }
      if (!usedGid.has(g)) usedGid.set(g, cp);
      hex += ("000" + g.toString(16)).slice(-4).toUpperCase(); w += (WID[g] || 0) * SC;
    }
    return { hex: hex, w: w / 1000 };
  }
  function a85(u8) {
    let out = "", i = 0;
    const grp = v => { const c = []; for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(v % 85 + 33)); v = Math.floor(v / 85); } return c.join(""); };
    for (; i + 4 <= u8.length; i += 4) {
      const v = ((u8[i] << 24) | (u8[i + 1] << 16) | (u8[i + 2] << 8) | u8[i + 3]) >>> 0;
      out += v === 0 ? "z" : grp(v);
    }
    const rem = u8.length - i;
    if (rem) { const b = [u8[i], rem > 1 ? u8[i + 1] : 0, rem > 2 ? u8[i + 2] : 0, 0]; const v = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0; out += grp(v).slice(0, rem + 1); }
    return out + "~>";
  }
  function fontBytes() { const b = atob(F.b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  /* ToUnicode: a presentation form maps back to its base letter, so the text is searchable. A ligature (lam +
     alef) expands to two letters, and reversing a two-letter expansion inside a right-to-left run would swap
     them, so the ligature maps to itself and NFKC turns it into its two letters in the right place. */
  const uniHex = cp => {
    const s = String.fromCharCode(cp).normalize("NFKC");
    if ([...s].length !== 1) return ("000" + cp.toString(16)).slice(-4).toUpperCase();
    return ("000" + s.codePointAt(0).toString(16)).slice(-4).toUpperCase();
  };
  /* appends the five font objects to the PDF object list and returns the object number of the Type0 font */
  function addFont(objs) {
    const fnt = a85(fontBytes());
    const ff = objs.length + 1; objs.push("<< /Length " + fnt.length + " /Length1 " + fontBytes().length + " /Filter /ASCII85Decode >>\nstream\n" + fnt + "\nendstream");
    const fd = objs.length + 1; objs.push("<< /Type /FontDescriptor /FontName /OSACADAR /Flags 4 /FontBBox [" + F.bbox.join(" ") + "] /ItalicAngle 0 /Ascent " + Math.round(F.asc * SC) + " /Descent " + Math.round(F.desc * SC) + " /CapHeight " + Math.round(F.asc * SC) + " /StemV 80 /FontFile2 " + ff + " 0 R >>");
    const wtxt = "[" + [...usedGid.keys()].sort((a, b) => a - b).map(g => g + " [" + Math.round((WID[g] || 0) * SC) + "]").join(" ") + "]";
    const cid = objs.length + 1; objs.push("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /OSACADAR /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + fd + " 0 R /DW 600 /W " + wtxt + " /CIDToGIDMap /Identity >>");
    const gl = [...usedGid.entries()].sort((a, b) => a[0] - b[0]);
    let cm = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
    for (let i = 0; i < gl.length; i += 100) {
      const part = gl.slice(i, i + 100);
      cm += part.length + " beginbfchar\n" + part.map(([g, cp]) => "<" + ("000" + g.toString(16)).slice(-4).toUpperCase() + "> <" + uniHex(cp) + ">").join("\n") + "\nendbfchar\n";
    }
    cm += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
    const tu = objs.length + 1; objs.push("<< /Length " + cm.length + " >>\nstream\n" + cm + "\nendstream");
    const f0 = objs.length + 1; objs.push("<< /Type /Font /Subtype /Type0 /BaseFont /OSACADAR /Encoding /Identity-H /DescendantFonts [" + cid + " 0 R] /ToUnicode " + tu + " 0 R >>");
    return f0;
  }
  window.PDFAR = { enc: enc, addFont: addFont, ready: true, name: "OSACADAR" };
})();
