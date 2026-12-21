/* OSAACADTS - the bridge from an acad-ts CadDocument to the plain object DWGIMPORT.toDoc expects.
 *
 * The page already has one importer: DWGIMPORT.toDoc(db, readCode) in dwgimport.js. It owns the
 * drawing, the carried / view-only / not-carried lists and every message the user reads. This file
 * does not replace it; it feeds it. acad-ts reads the DWG and hands back a CadDocument, and toDb()
 * turns that into the same db shape the LibreDWG path produced, so nothing downstream changes.
 *
 * NOT WIRED YET. openDwg() still calls the wasm path. Nothing loads this file at present.
 *
 * What is covered (measured on plan-osama-ac1032.dwg, 8,823 entities):
 *   LINE, CIRCLE, ARC, ELLIPSE, LWPOLYLINE, SPLINE, POINT, TEXT,
 *   MTEXT, INSERT (block reference), HATCH (solid, straight-edge and polyline boundaries).
 * What is not covered yet, and is reported instead of guessed:
 *   DIMENSION (acad-ts DimensionLinear / DimensionAligned / ...), SOLID, TRACE, 3DFACE, MLINE,
 *   LEADER, MLEADER, IMAGE, WIPEOUT, VIEWPORT, XLINE, RAY, REGION, and the AEC / proxy objects.
 *   Each of those lands in db.unmapped under its own class name, with a count, so the wiring run can
 *   hand them to the existing not-carried report and the user sees the type that was lost.
 * Also a stub: the layer off / frozen state and the dimension-style fields. Both are read from class
 * properties whose names are not yet confirmed against acad-ts, so they are left at their safe default
 * rather than guessed. The test run fixes them.
 */
const OSAACADTS = (function () {
  "use strict";

  /* The bundle built from @node-projects/acad-ts 3.10.0 (MIT), esbuild 0.23.0:
   * --format=iife --minify --keep-names --target=es2020, entry `window.OSA_ACADTS = require(...)`.
   * 1,301,209 bytes minified, 276,167 gzipped. Class names are kept on purpose: the mapping below
   * reads them, and a mangled build would report every entity as unmapped. */
  const BUNDLE_ASSET = "acadts-bundle.js";
  const LIB = "OSA_ACADTS";
  let _lib = null, _loading = null;

  function lib() { return window[LIB] || null; }

  /* Loads the bundle once, on first use, from the app's own assets. Resolves with the namespace. */
  function load() {
    if (lib()) return Promise.resolve(lib());
    if (_loading) return _loading;
    _loading = new Promise(function (res, rej) {
      const s = document.createElement("script");
      s.src = BUNDLE_ASSET;
      s.async = true;
      s.onload = function () { const L = lib(); L ? res(L) : rej(new Error("acad-ts loaded but " + LIB + " is missing")); };
      s.onerror = function () { _loading = null; rej(new Error("acad-ts bundle could not be loaded (" + BUNDLE_ASSET + ")")); };
      document.head.appendChild(s);
    });
    return _loading;
  }

  /* Reads the DWG bytes with acad-ts. Synchronous inside the library, wrapped so the caller gets a
   * promise whether or not the bundle was already there. */
  function read(arrayBuffer) {
    return load().then(function (L) {
      const doc = L.DwgReader.readFromStream(arrayBuffer);   // returns a CadDocument, not a callback
      if (!doc) throw new Error("acad-ts returned no document");
      return doc;
    });
  }

  /* ---- small readers: never throw, never invent a value ---- */
  const num = function (v) { return typeof v === "number" && isFinite(v) ? v : null; };
  const pt = function (v) { return v && num(v.x) != null && num(v.y) != null ? { x: num(v.x), y: num(v.y), z: num(v.z == null ? 0 : v.z) } : null; };
  const xy = function (v) { return v && num(v.x) != null && num(v.y) != null ? { x: num(v.x), y: num(v.y) } : null; };
  const handleOf = function (e) {
    const h = e && e.handle;
    if (typeof h !== "number" || !isFinite(h) || h < 0) return null;
    return h.toString(16).toUpperCase();
  };
  const layerOf = function (e) {
    const l = e && e.layer;
    if (!l) return "0";
    if (typeof l === "string") return l || "0";
    return (typeof l.name === "string" && l.name) || "0";
  };
  const lineTypeOf = function (e) {
    const t = e && e.lineType;
    if (!t) return null;
    if (typeof t === "string") return t;
    return typeof t.name === "string" ? t.name : null;
  };
  /* 256 is "by layer" and 0 is "by block" in the app's model; acad-ts reports the same numbers. */
  const colorIndexOf = function (e) {
    const c = e && e.color;
    if (!c) return 256;
    if (c.isByLayer === true) return 256;
    if (c.isByBlock === true) return 0;
    const i = num(c.index);
    return i != null ? i : 256;
  };
  /* The plane test in toDoc reads extrusionDirection. A plain (0,0,1) plane is left off: toDoc treats
   * a missing vector as the normal plane, and sending it would only add noise. */
  const normalOf = function (e) {
    const n = e && e.normal;
    if (!n || num(n.x) == null || num(n.y) == null || num(n.z) == null) return undefined;
    if (Math.abs(n.x) < 1e-12 && Math.abs(n.y) < 1e-12 && Math.abs(n.z - 1) < 1e-12) return undefined;
    return { x: num(n.x), y: num(n.y), z: num(n.z) };
  };
  const base = function (e, type) {
    const r = { type: type, layer: layerOf(e), colorIndex: colorIndexOf(e), isVisible: !(e.isInvisible === true) };
    const h = handleOf(e); if (h) r.handle = h;
    const lt = lineTypeOf(e); if (lt) r.lineType = lt;
    const lw = num(e.lineWeight); if (lw != null) r.lineweight = lw;
    const n = normalOf(e); if (n) r.extrusionDirection = n;
    return r;
  };

  /* ---- HATCH boundaries ----
   * acad-ts: path.edges[] where each edge has a `type` (0 polyline, 1 line, 2 arc, 3 ellipse, 4 spline).
   * toDoc wants either a polyline path (boundaryPathTypeFlag & 2, vertices, isClosed) or straight line
   * edges ({type:1, start, end}). A path holding any arc / ellipse / spline edge is not carried: toDoc
   * would reject it anyway, and reporting it here keeps the reason attached to the type. */
  function hatchPaths(paths) {
    if (!Array.isArray(paths) || !paths.length) return { why: "boundary missing" };
    const out = [];
    for (let i = 0; i < paths.length; i++) {
      const P = paths[i];
      const edges = P && Array.isArray(P.edges) ? P.edges : null;
      if (!edges || !edges.length) return { why: "boundary edges missing" };
      const flags = num(P.flags) != null ? num(P.flags) : 0;
      const kinds = edges.map(function (q) { return q ? q.type : null; });
      if (kinds.every(function (k) { return k === 1; })) {
        const es = edges.map(function (q) { const a = xy(q.start), b = xy(q.end); return a && b ? { type: 1, start: a, end: b } : null; });
        if (es.some(function (x) { return !x; })) return { why: "boundary edge with bad coordinates" };
        out.push({ boundaryPathTypeFlag: flags, edges: es, numberOfEdges: es.length });
        continue;
      }
      if (kinds.length === 1 && kinds[0] === 0) {
        const E = edges[0];
        const vs = Array.isArray(E.vertices) ? E.vertices : null;
        const bl = E.bulges;
        if (!vs || vs.length < 3) return { skip: true };   /* 0.31.365: an empty boundary is nothing to draw, not a fault to report */
        const verts = vs.map(function (v, k) { const p = pt(v); return p ? { x: p.x, y: p.y, bulge: bl && num(bl[k]) != null ? num(bl[k]) : 0 } : null; });
        if (verts.some(function (x) { return !x; })) return { why: "boundary polyline with bad coordinates" };
        out.push({ boundaryPathTypeFlag: (flags | 2), vertices: verts, isClosed: E.isClosed !== false });
        continue;
      }
      /* 0.31.361: arc, ellipse and spline edges are carried through with the field names the decoder really uses,
         so the importer can flatten them at a recorded tolerance. The names were read off a DWG written by
         libredwg's dwgwrite from an ezdxf DXF (tools/fixtures/curved_hatch.dwg). */
      const em = edges.map(function (q) {
        if (!q) return null; const k = q.type;
        if (k === 1) { const a = xy(q.start), b = xy(q.end); return a && b ? { type: 1, start: a, end: b } : null; }
        if (k === 2) { const c = xy(q.center); return c && num(q.radius) != null && num(q.startAngle) != null && num(q.endAngle) != null ? { type: 2, center: c, radius: num(q.radius), startAngle: num(q.startAngle), endAngle: num(q.endAngle), counterClockWise: q.counterClockWise !== false } : null; }
        if (k === 3) { const c = xy(q.center), m = xy(q.majorAxisEndPoint); return c && m && num(q.minorToMajorRatio) != null && num(q.startAngle) != null && num(q.endAngle) != null ? { type: 3, center: c, majorAxisEndPoint: m, minorToMajorRatio: num(q.minorToMajorRatio), startAngle: num(q.startAngle), endAngle: num(q.endAngle), counterClockWise: q.counterClockWise !== false } : null; }
        if (k === 4) { const F = (q.fitPoints || []).map(xy).filter(Boolean); return F.length >= 2 ? { type: 4, fitPoints: F, degree: num(q.degree) } : null; }
        return null;
      });
      if (em.some(function (x) { return !x; })) return { why: "boundary has arc, ellipse or spline edges that could not be read" };
      out.push({ boundaryPathTypeFlag: flags, edges: em, numberOfEdges: em.length });
      continue;
    }
    return { paths: out };
  }

  /* ---- one entity -> one record in toDoc's shape, or a reason it is not carried ---- */
  function mapEntity(e) {
    const T = String((e && e.constructor && e.constructor.name) || "?");
    switch (T) {
      case "Line": {
        const a = pt(e.startPoint), b = pt(e.endPoint);
        if (!a || !b) return { why: "bad coordinates" };
        const r = base(e, "LINE"); r.startPoint = a; r.endPoint = b; return r;
      }
      case "Circle": {
        const c = pt(e.center), rad = num(e.radius);
        if (!c || !(rad > 0)) return { why: "bad coordinates" };
        const r = base(e, "CIRCLE"); r.center = c; r.radius = rad; return r;
      }
      case "Arc": {
        const c = pt(e.center), rad = num(e.radius), a0 = num(e.startAngle), a1 = num(e.endAngle);
        if (!c || !(rad > 0) || a0 == null || a1 == null) return { why: "bad coordinates" };
        const r = base(e, "ARC"); r.center = c; r.radius = rad; r.startAngle = a0; r.endAngle = a1; return r;   // radians, as toDoc expects
      }
      case "Ellipse": {
        const c = pt(e.center), m = pt(e.majorAxisEndPoint), q = num(e.radiusRatio);
        const p0 = num(e.startParameter), p1 = num(e.endParameter);
        if (!c || !m || !(q > 0) || p0 == null || p1 == null) return { why: "bad coordinates" };
        const r = base(e, "ELLIPSE");
        r.center = c; r.majorAxisEndPoint = m; r.axisRatio = q; r.startAngle = p0; r.endAngle = p1;   // the parameters are the same angles toDoc reads
        return r;
      }
      case "LwPolyline": {
        const vs = Array.isArray(e.vertices) ? e.vertices : null;
        if (!vs || vs.length < 2) return { why: "bad coordinates" };
        /* acad-ts LwPolyline vertices are LwPolylineVertex objects: the point is on .location, next to
         * .bulge, .startWidth and .endWidth. Reading x/y off the vertex itself gave no coordinates, which
         * is why every polyline was rejected as bad data. Hatch boundary polylines use plain points, so
         * both shapes are accepted here. */
        const verts = vs.map(function (v) { const q = v && v.location ? v.location : v; const p = pt(q); return p ? { x: p.x, y: p.y, bulge: num(v.bulge) != null ? num(v.bulge) : 0 } : null; });
        if (verts.some(function (x) { return !x; })) return { why: "bad coordinates" };
        const closed = e.isClosed === true || ((num(e.flags) || 0) & 1) === 1;   // PolylineFlags.Closed = 1
        const r = base(e, "LWPOLYLINE");
        r.vertices = verts; r.flag = closed ? 512 : 0;                            // 512 is the flag toDoc tests
        const cw = num(e.constantWidth); if (cw) r.constantWidth = cw;
        const el = num(e.elevation); if (el) r.elevation = el;
        return r;
      }
      case "Spline": {
        const F = Array.isArray(e.fitPoints) ? e.fitPoints.map(pt) : [];
        const C = Array.isArray(e.controlPoints) ? e.controlPoints.map(pt) : [];
        const K = Array.isArray(e.knots) ? e.knots.map(num) : [];
        const deg = num(e.degree);
        const r = base(e, "SPLINE");
        r.fitPoints = F.filter(Boolean); r.controlPoints = C.filter(Boolean); r.knots = K.filter(function (k) { return k != null; });
        r.degree = deg;
        r.numberOfControlPoints = r.controlPoints.length;
        r.numberOfKnots = r.knots.length;
        r.numberOfFitPoints = r.fitPoints.length;
        r.flag = 8;                                        // 3D spline flag; toDoc only maps flag 9 with fit points
        const d0 = pt(e.startTangent), d1 = pt(e.endTangent);
        if (d0) r.startTangent = d0;
        if (d1) r.endTangent = d1;
        const kt = num(e.knotTolerance), ct = num(e.controlPointTolerance), ft = num(e.fitTolerance);
        if (kt != null) r.knotTolerance = kt;
        if (ct != null) r.controlTolerance = ct;
        if (ft != null) r.fitTolerance = ft;
        /* acad-ts does not expose whether a spline is rational: there is no rational flag in SplineFlags
         * or SplineFlags1, and the weights array alone does not settle it. toDoc needs that state to
         * decide whether it can keep a control-point spline as raw DXF, so it is left unknown and those
         * splines are reported as not carried instead of being written as if they were ordinary ones.
         * A fit-point spline does not need it and is mapped normally above. */
        r.nativeSpline = null;
        return r;
      }
      case "Point": {
        /* acad-ts keeps a POINT's coordinates in `location`, not in `position`: reading the wrong name is
           what refused every POINT in the owner's file as «bad coordinates», 21 of them inside *D blocks. */
        const p = pt(e.location || e.position);
        if (!p) return { why: "bad coordinates" };
        const r = base(e, "POINT"); r.position = p;
        const th = num(e.thickness); if (th != null) r.thickness = th;
        const an = num(e.angle); if (an != null) r.angle = an;
        return r;
      }
      case "Text":
      case "TextEntity": {
        const p = pt(e.insertPoint || e.startPoint || e.position), h = num(e.height), txt = typeof e.value === "string" ? e.value : null;
        if (!p || !(h > 0) || txt == null) return { why: "bad coordinates, height or text" };
        const r = base(e, "TEXT");
        r.startPoint = p; r.textHeight = h; r.text = txt;
        const rot = num(e.rotation); if (rot) r.rotation = rot;
        const xs = num(e.widthFactor); if (xs != null) r.xScale = xs;
        const ob = num(e.obliqueAngle); if (ob) r.obliqueAngle = ob;
        return r;
      }
      case "MText": {
        const p = pt(e.insertPoint), h = num(e.height);
        const txt = typeof e.value === "string" ? e.value : (typeof e.plainText === "string" ? e.plainText : null);
        if (!p || !(h > 0) || txt == null) return { why: "bad coordinates, height or text" };
        const r = base(e, "MTEXT");
        r.insertionPoint = p; r.textHeight = h; r.text = txt;
        const rw = num(e.rectangleWidth); r.w = rw;                        // kept for reference; toDoc reads rectWidth
        if (rw != null) r.rectWidth = rw;
        const ls = num(e.lineSpacing); if (ls != null) r.lineSpacing = ls;
        const lss = num(e.lineSpacingStyle); if (lss != null) r.lineSpacingStyle = lss;
        const ap = num(e.attachmentPoint); if (ap != null) r.attachmentPoint = ap;
        const dd = num(e.drawingDirection); if (dd != null) r.drawingDirection = dd;
        const rot = num(e.rotation) || 0;
        r.rotation = rot;
        r.direction = { x: Math.cos(rot), y: Math.sin(rot), z: 0 };         // the unit vector toDoc checks against the rotation
        if (e.backgroundFillFlags) r.backgroundFill = true;
        if (e.hasColumns === true || (num(e.columnCount) || 0) > 1) r.columnType = true;
        return r;
      }
      case "Insert": {
        const p = pt(e.insertPoint);
        const nm = e.block && typeof e.block.name === "string" ? e.block.name : null;
        if (!p || !nm) return { why: "bad insertion point or block name" };
        const r = base(e, "INSERT");
        r.insertionPoint = p; r.name = nm;
        r.xScale = num(e.xScale); r.yScale = num(e.yScale); r.zScale = num(e.zScale);
        r.rotation = num(e.rotation) || 0;
        r.columnCount = num(e.columnCount) || 1;
        r.rowCount = num(e.rowCount) || 1;
        if (Array.isArray(e.attributes) && e.attributes.length) r.attribs = e.attributes;
        return r;
      }
      /* Dimensions: the importer does not draw them. It keeps each one as raw DXF pairs with its drawing
       * block and dimension style and reports it as view-only, which is how they arrived before the swap.
       * acad-ts names the fields differently, so they are translated here: firstPoint/secondPoint are the
       * two extension line origins, textMiddlePoint is the text position, style.name is the dimension
       * style name, and block.name is the *D drawing block the importer rebuilds. */
      case "DimensionLinear":
      case "DimensionAligned": {
        const blk = e.block && typeof e.block.name === "string" ? e.block.name : null;
        const st = e.style && typeof e.style.name === "string" ? e.style.name : null;
        const p1 = pt(e.firstPoint), p2 = pt(e.secondPoint), dp = pt(e.definitionPoint), tp = pt(e.textMiddlePoint);
        if (!blk || !st || !p1 || !p2 || !dp || !tp) return { why: "missing block, style or points" };
        const r = base(e, "DIMENSION");
        r.subclassMarker = e.subclassMarker;
        r.dimensionType = (num(e.flags) || 0) & 7;
        r.name = blk; r.styleName = st;
        r.definitionPoint = dp; r.textPoint = tp;
        r.subDefinitionPoint1 = p1; r.subDefinitionPoint2 = p2;
        const m = num(e.measurement); if (m == null) return { why: "no measurement" }; r.measurement = m;
        r.rotationAngle = num(e.rotation) || 0;
        r.obliqueAngle = 0;
        r.textRotation = num(e.textRotation) || 0;
        r.text = typeof e.text === "string" ? e.text : "";
        const ap = num(e.attachmentPoint); if (ap != null) r.attachmentPoint = ap;
        const lss = num(e.lineSpacingStyle); if (lss != null) r.textLineSpacingStyle = lss;
        const lsf = num(e.lineSpacingFactor); if (lsf != null) r.textLineSpacingFactor = lsf;
        const ip = pt(e.insertionPoint); if (ip && (ip.x || ip.y)) r.insertionPoint = ip;
        return r;
      }
      case "Hatch": {
        /* 0.31.365 (his file): a gradient fill is carried as a solid fill in its dominant colour and the report says so.
           Dropping it left a hole exactly where the fill makes a piles plan read as a drawing - 298 of them in his file,
           114 on the main plan block alone. A pattern fill is still not carried: that is a real texture we cannot draw. */
        const grad = e.gradientColor && e.isSolid !== true;
        if (e.isSolid !== true && !grad) return { why: "pattern fill, only solid fill is carried" };
        /* a gradient hatch in a real file does not always carry the same boundary member a solid one does */
        const pathsIn = e.paths != null ? e.paths : (e.boundaryPaths != null ? e.boundaryPaths : []);
        const H = hatchPaths(pathsIn);
        if (H.skip) return { skip: true };
        if (H.why) return { why: H.why };
        if (!H.paths || !H.paths.length) return { skip: true };
        const r = base(e, "HATCH");
        r.solidFill = 1; r.gradientFlag = 0;
        if (grad) { r.gradientToSolid = 1; const g = e.gradientColor; const c = g && (g.color != null ? g.color : (g.index != null ? g.index : null)); if (typeof c === "number") r.colorIndex = c; }
        r.boundaryPaths = H.paths; r.numberOfBoundaryPaths = H.paths.length;
        const el = num(e.elevation); if (el != null) r.elevation = el;
        r.associativity = e.isAssociative === true ? 1 : 0;
        return r;
      }
      default:
        return { unmapped: T };
    }
  }

  /* ---- the whole document -> db ----
   * db.entities           the model space records, in file order
   * db.header.INSUNITS    the units code (0 when the file does not state one)
   * db.tables.LAYER.entries        {name, colorIndex}
   * db.tables.BLOCK_RECORD.entries {name, handle, entities}   (*Model_Space included)
   * db.tables.DIMSTYLE.entries     stub, names only (see the header note)
   * db.unmapped           {ClassName: count} for everything mapEntity did not carry
   * db.stats              counts, so the wiring run can compare against the LibreDWG numbers */
  function toDb(doc) {
    if (!doc) throw new Error("acad-ts: no document");
    const unmapped = {};
    const stats = { entities: 0, mapped: 0, notCarried: 0, blocks: 0, layers: 0 };
    const all = function (collection) { try { return collection ? Array.from(collection) : []; } catch (e) { return []; } };

    const mapList = function (list, where, ownerOf) {
      const out = [];
      list.forEach(function (e) {
        const r = mapEntity(e);
        if (r && r.skip) { stats.skipped = (stats.skipped || 0) + 1; return; }
        if (r && r.unmapped) {
          const k = where ? where + ":" + r.unmapped : r.unmapped;
          unmapped[k] = (unmapped[k] || 0) + 1;
          stats.notCarried++;
          return;
        }
        if (r && r.why) {
          const k = (where ? where + ":" : "") + String(e.constructor.name) + " (" + r.why + ")";
          unmapped[k] = (unmapped[k] || 0) + 1;
          stats.notCarried++;
          return;
        }
        /* toDoc keeps an entity only when its owner is the model space block record, compared by the
         * record handle (ownerBlockRecordSoftId === msH). acad-ts holds the owning BlockRecord on the
         * entity itself, so the real owner is passed through and toDoc applies the same rule it always
         * has: model space is carried, paper space and other owners are reported as not in model space. */
        if (ownerOf) { const oh = ownerOf(e); if (oh) r.ownerBlockRecordSoftId = oh; }
        out.push(r); stats.mapped++;
      });
      return out;
    };

    /* The document's own entity list is taken first, before the block records are walked: acad-ts
     * resolves it lazily and reading the blocks first changes what it returns. */
    const docEnts = all(doc.entities);

    /* Layers */
    const layerEntries = all(doc.layers).map(function (l) {
      const name = l && typeof l.name === "string" ? l.name : null;
      if (!name) return null;
      const c = num(l.color && l.color.index);
      const e = { name: name, colorIndex: c != null ? Math.abs(c) : 7 };
      /* off / frozen are deliberately not set yet: the property names are not confirmed against
       * acad-ts, and a wrong guess would hide geometry. See the header note. */
      return e;
    }).filter(Boolean);
    stats.layers = layerEntries.length;

    /* Block records, model space included. Every block's entities are mapped the same way, so an
     * INSERT can be resolved by toDoc exactly as before. */
    const blockEntries = all(doc.blockRecords).map(function (b) {
      const name = b && typeof b.name === "string" ? b.name : null;
      if (!name) return null;
      const rec = { name: name };
      const h = handleOf(b); if (h) rec.handle = h;
      /* The importer places each block's geometry by its base point, and refuses a block whose base
       * point is missing or not flat. acad-ts keeps it on the block's own Block entity, so it is read
       * from there; when it is absent the entry is left without one and the importer says so. */
      let bp = null;
      try { const be = b.blockEntity; bp = be && pt(be.basePoint); } catch (e) { bp = null; }
      if (bp) rec.basePoint = bp;
      rec.entities = mapList(all(b.entities), name, null);
      return rec;
    }).filter(Boolean);
    stats.blocks = blockEntries.length;

    /* doc.entities is the whole entity list the reader delivers (8,823 on his file 1: model space plus the
     * paper-space entities the old path also saw and reported as not in model space). Taking it from here
     * keeps the count and the reporting identical to the LibreDWG path instead of quietly dropping the
     * entities that live outside model space. */
    const ownerOf = function (e) { const o = e && e.owner; return o ? handleOf(o) : null; };
    const entities = mapList(docEnts, null, ownerOf);
    stats.entities = entities.length;

    const header = { INSUNITS: num(doc.header && doc.header.insUnits) != null ? num(doc.header.insUnits) : 0 };

    /* The importer rebuilds each dimension's drawing block and checks that the dimension style points at
     * the Standard text style, so the text style table and that one link have to be present. Everything
     * else the style holds is left for the importer's own not-carried report rather than invented here. */
    const styleEntries = all(doc.textStyles).map(function (t) {
      if (!t || typeof t.name !== "string") return null;
      const h = handleOf(t); return h ? { name: t.name, handle: h } : { name: t.name };
    }).filter(Boolean);
    const dimStyles = all(doc.dimensionStyles).map(function (d) {
      if (!d || typeof d.name !== "string") return null;
      const rec = { name: d.name };
      /* acad-ts names the dimension style's properties in camelCase and does not call this one DIMTXSTY,
       * so the text style is found by what it is: the property holding a TextStyle object. The importer
       * needs that handle to check the style points at Standard. */
      let ts = null;
      try { for (const k of Object.keys(d)) { const v = d[k]; if (v && typeof v === "object" && v.constructor && v.constructor.name === "TextStyle") { ts = v; break; } } } catch (e) { ts = null; }
      if (ts) { const h = handleOf(ts); if (h) rec.DIMTXSTY = h; }
      return rec;
    }).filter(Boolean);

    return {
      entities: entities,
      header: header,
      tables: {
        LAYER: { entries: layerEntries },
        BLOCK_RECORD: { entries: blockEntries },
        DIMSTYLE: { entries: dimStyles },
        STYLE: { entries: styleEntries }
      },
      /* 0.31.365: the census keys every model-space entry twice - once under *Model_Space and once bare - and that
         doubling is what made his not-carried list show two rows for the same 353 hatches and what made the banner's
         total 467 higher than the truth. One entry per thing. */
      unmapped: (function (u) { const out = {}; Object.keys(u).forEach(function (k) { const bare = k.replace(/^\*Model_Space:/i, ""); if (bare !== k && u[bare] != null) { out[bare] = u[bare]; return; } out[k] = u[k]; }); return out; })(unmapped),
      stats: stats
    };
  }

  return { load: load, read: read, toDb: toDb, bundleAsset: BUNDLE_ASSET, libName: LIB };
})();

if (typeof window !== "undefined") window.OSAACADTS = OSAACADTS;
