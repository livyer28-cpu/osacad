/* OSACAD: the host the LISP engine talks to. Points are [x,y,z], entities are DXF pairs. */
(function () {
  "use strict";
  if (typeof LispEngine === "undefined") return;
  function P(v) { return [v[0], v[1], v[2] || 0]; }
  function toData(e) {
    const L = e.layer || "0";
    if (e.t === "LINE") return [[0, "LINE"], [8, L], [10, P(e.a)], [11, P(e.b)]];
    if (e.t === "CIRCLE") return [[0, "CIRCLE"], [8, L], [10, P(e.c)], [40, e.r]];
    if (e.t === "ARC") return [[0, "ARC"], [8, L], [10, P(e.c)], [40, e.r], [50, (e.a0 || 0) * 180 / Math.PI], [51, (e.a1 || 0) * 180 / Math.PI]];
    if (e.t === "TEXT") return [[0, "TEXT"], [8, L], [10, P(e.p)], [40, e.h || 1], [1, e.s || ""], [50, (e.rot || 0) * 180 / Math.PI]];
    if (e.t === "PLINE") { const out = [[0, "LWPOLYLINE"], [8, L], [90, e.pts.length], [70, e.closed ? 1 : 0]]; e.pts.forEach(p => out.push([10, P(p)])); return out; }
    return [[0, String(e.t || "LINE")], [8, L]];
  }
  function g(data, code) { const r = data.filter(p => p[0] === code); return r.length ? r[r.length - 1][1] : null; }
  function fromData(data) {
    const t = String(g(data, 0) || "").toUpperCase(), layer = String(g(data, 8) || "0");
    const p10 = g(data, 10), p11 = g(data, 11);
    if (t === "LINE") return { t: "LINE", a: P(p10), b: P(p11), layer };
    if (t === "CIRCLE") return { t: "CIRCLE", c: P(p10), r: +g(data, 40) || 1, layer };
    if (t === "ARC") return { t: "ARC", c: P(p10), r: +g(data, 40) || 1, a0: (+g(data, 50) || 0) * Math.PI / 180, a1: (+g(data, 51) || 0) * Math.PI / 180, layer };
    if (t === "TEXT" || t === "MTEXT") return { t: "TEXT", p: P(p10), h: +g(data, 40) || 1, s: String(g(data, 1) || ""), rot: (+g(data, 50) || 0) * Math.PI / 180, layer };
    if (t === "LWPOLYLINE" || t === "POLYLINE") {
      const pts = data.filter(p => p[0] === 10).map(p => P(p[1]));
      return { t: "PLINE", pts, closed: !!(+g(data, 70) & 1), layer };
    }
    return null;
  }
  const fs = {};
  function ensureLayer(name) { if (!name) return "0"; const L = doc.layers[name]; if (!L) { doc.layers[name] = { color: 7 }; return name; } /* RC108: same layer rules as the inline engine: off and frozen refuse the write, a missing layer is created, locked is allowed */ if (L.off) throw new Error("layer is off: " + name); if (L.frz || L.frozen) throw new Error("layer is frozen: " + name); return name; }
  /* RC182 (Osama's item 7): a run may be limited to chosen layers. The host filters what the program can see and
     refuses every write outside the chosen set, so a routine never touches a layer the user left out. */
  const LSET = () => { try { const a = window.__lispLayerAllow; return a && a.size ? a : null; } catch (e) { return null; } };
  const lok = nm => { const a = LSET(); if (!a) return true; const n = String(nm == null ? "0" : nm); return a.has(n) || !(n in (doc.layers || {})); };
  const host = {
    doc: {
      layerList: () => Object.keys(doc.layers).map(n => ({ name: n, color: doc.layers[n].color, on: !doc.layers[n].off, frozen: !!doc.layers[n].frozen, locked: !!doc.layers[n].locked })),
      currentLayer: () => doc.clayer || "0",
      listEntities: () => doc.ents.filter(e => lok(e.layer || "0")).map(e => ({ id: e.id, layer: e.layer || "0", data: toData(e) })),
      getEntity: (id) => { const e = (doc.ents||[]).find(x=>String(x.id)===String(id)); if (!e || !lok(e.layer || "0")) return null; return { id: e.id, layer: e.layer || "0", data: toData(e) }; },
      addEntity: (data) => { const e = fromData(data); if (!e) return null; if (!lok(e.layer || "0")) { try { window.__lispLayerDeny = String(e.layer || "0"); } catch (x) { if (typeof __sw === "function") __sw(x); } return null; } e.layer = ensureLayer(e.layer); const id = doc.add(e); draw(); return id; },
      setEntity: (id, data) => { const e = fromData(data); if (!e) return false; { const cur = (doc.ents || []).find(x => String(x.id) === String(id)); if (cur && !lok(cur.layer || "0")) return false; } if (!lok(e.layer || "0")) return false; try { doc.setProps([id], { layer: ensureLayer(e.layer) }); } catch (err) { return false; } return true; },
      eraseEntity: (id) => { const cur = (doc.ents || []).find(x => String(x.id) === String(id)); if (cur && !lok(cur.layer || "0")) return false; doc.ents = doc.ents.filter(x => String(x.id) !== String(id)); draw(); return true; },
      addLayer: (name) => { if (!doc.layers[name]) doc.layers[name] = { color: 7 }; return true; },
      entitiesInBox: (x0, y0, x1, y1, crossing) => doc.ents.filter(e => lok(e.layer || "0")).filter(e => {
        const b = e.a ? [Math.min(e.a[0], e.b[0]), Math.min(e.a[1], e.b[1]), Math.max(e.a[0], e.b[0]), Math.max(e.a[1], e.b[1])] : [e.c ? e.c[0] - e.r : e.p ? e.p[0] : 0, e.c ? e.c[1] - e.r : e.p ? e.p[1] : 0, e.c ? e.c[0] + e.r : e.p ? e.p[0] : 0, e.c ? e.c[1] + e.r : e.p ? e.p[1] : 0];
        return crossing ? !(b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) : (b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1);
      }).map(e => e.id)
    },
    command: (name, args, ctx) => {
      const n = String(name || "").toUpperCase(), a = args || [];
      const put = (e) => { const lay = ctx && ctx.currentLayer ? ctx.currentLayer : (doc.clayer || "0"); if (!lok(lay)) { try { window.__lispLayerDeny = String(lay); } catch (x) { if (typeof __sw === "function") __sw(x); } return null; } e.layer = ensureLayer(lay); return doc.add(e); };
      const created = [];
      try {
        if (n === "LINE") { for (let i = 0; i + 1 < a.length; i += 2) { if (!a[i] || !a[i + 1]) break; created.push(put({ t: "LINE", a: P(a[i]), b: P(a[i + 1]) })); } }
        else if (n === "CIRCLE") { if (a[0] && a[1] != null) created.push(put({ t: "CIRCLE", c: P(a[0]), r: +a[1] })); }
        else if (n === "ARC") { if (a[0] && a[1] != null) created.push(put({ t: "ARC", c: P(a[0]), r: +a[1], a0: (+a[2] || 0) * Math.PI / 180, a1: (+a[3] || 0) * Math.PI / 180 })); }
        else if (n === "TEXT") { if (a[0]) created.push(put({ t: "TEXT", p: P(a[0]), h: +a[1] || 1, s: String(a[2] == null ? "" : a[2]) })); }
        else if (n === "RECTANG") { if (a[0] && a[1]) { const p = P(a[0]), q = P(a[1]); created.push(put({ t: "PLINE", pts: [[p[0], p[1]], [q[0], p[1]], [q[0], q[1]], [p[0], q[1]]], closed: true })); } }
        else if (n === "PLINE") { const pts = a.filter(x => Array.isArray(x)).map(P); if (pts.length > 1) created.push(put({ t: "PLINE", pts, closed: false })); }
        else if (n === "UNDO" || n === "ZOOM" || n === "REDRAW" || n === "REGEN") { return { ok: true, created: [], changed: [], erased: [] }; }
        else return { ok: false, error: "command " + n + " is not wired to the app yet" };
        draw();
        return { ok: true, created: created.filter(Boolean), changed: [], erased: [] };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    },
    /* 0.31.255: the drawing's DIMSTYLE, for a routine that asks (getvar "DIMTXT") / (getvar "DIMSCALE"). Same resolver the app's own DIM command uses; read only, nil when the drawing has no DIMSTYLE table. */
    dimVar: (n) => {
      try {
        if (!doc || typeof doc.drawingDimStyle !== "function") return null;
        const s = doc.drawingDimStyle(); if (!s) return null;
        if (n === "DIMTXT") return s.txt > 0 ? s.txt : null;
        if (n === "DIMSCALE") return s.scale > 0 ? s.scale : 1;
        if (n === "DIMASZ") return s.asz != null ? s.asz : null;
        if (n === "DIMEXO") return s.exo != null ? s.exo : null;
        if (n === "DIMEXE") return s.exe != null ? s.exe : null;
        if (n === "DIMGAP") return s.gap != null ? s.gap : null;
        if (n === "DIMLFAC") return s.lfac != null ? s.lfac : null;
        if (n === "DIMDEC") return s.dec != null ? s.dec : null;
        if (n === "DIMPOST") return s.post ? s.post : null;
        return null;
      } catch (e) { return null; }
    },
    vars: {
      get: (k) => { k = String(k || "").toUpperCase(); if (k === "CLAYER") return doc.clayer || "0"; if (k === "INSUNITS") return doc.insunits; if (k === "DIMSCALE") return 1; /* a routine that names its own output file reads these two */ if (k === "DWGPREFIX") return ""; if (k === "DWGNAME") { try { return (typeof fname !== "undefined" && fname) ? String(fname) : "drawing.dwg"; } catch (e) { return "drawing.dwg"; } } return null; },
      set: (k, v) => { k = String(k || "").toUpperCase(); if (k === "CLAYER") { ensureLayer(String(v)); doc.clayer = String(v); return true; } if (k === "INSUNITS") { doc.insunits = +v; return true; } return false; }
    },
    file: {
      exists: (p) => Object.prototype.hasOwnProperty.call(fs, p), read: (p) => (fs[p] == null ? null : fs[p]),
      write: (p, t) => { fs[p] = String(t); return true; }, delete: (p) => { delete fs[p]; return true; },
      rename: (a, b) => { fs[b] = fs[a]; delete fs[a]; return true; }, size: (p) => (fs[p] == null ? -1 : fs[p].length)
    },
    message: (txt) => { try { say(String(txt)); } catch (e) { if (typeof __sw === "function") __sw(e); } }
  };
  /* RC107: whatever a routine prints lands in the app's LISP log, so the panel and the tests see it the same way as before. */
  window.OSALISP = LispEngine.create({ host: host, log: function (ev) { try { if (!ev || typeof lispOut !== "function") return; if (ev.type === "message") { const d = ev.data; lispOut(typeof d === "string" ? d : (d && (d.text != null ? d.text : d.value)) || ""); } } catch (e) { if (typeof __sw === "function") __sw(e); } }, limits: { steps: 20000000, pump: 60000, depth: 800 } });
  window.OSALISP_files = fs;
})();
