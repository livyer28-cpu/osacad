/* =====================================================================
 * values.js — the engineering values table, read and never invented.
 *
 * Source of truth is the worker: GET /api/values names the sets, and
 * GET /api/values/<id> returns one set with its rev, sha256 and table.
 * The copy that ships inside the app is only a fallback for the same
 * edition: it never replaces a newer edition that is already cached.
 *
 * Four row states, four different behaviours. Getting them the wrong
 * way round produces either a stopped app or a wrong number, and the
 * wrong number is worse:
 *   stated     use the value.
 *   derived    use it, and every output that used it is marked derived.
 *   formula    the row is an expression, not a number: the engine
 *              computes it from the expression and stops, naming the
 *              input, when an input is missing.
 *   unsourced  stop and name the clause. Deliberate, and four rows.
 *
 * Nothing here fills a gap.
 * ===================================================================== */
(function (root) {
  var KEY = "osacad_values_v1";
  var BASE = (typeof window !== "undefined" && window.OSA_HOST) ? window.OSA_HOST : "https://osacad-licence.19lmiw.workers.dev";
  var state = { doc: null, source: "none", rev: 0, sha: "", fetched_at: 0, cache_seconds: 300, note: null };

  function parse(txt) {
    if (!txt) return null;
    var o = null;
    try { o = (typeof txt === "string") ? JSON.parse(txt) : txt; } catch (e) { return null; }
    /* a table with no rows is not a table: it would wipe a good one and leave every engine call stopping on a row
       that is not there. Empty is refused the same way a malformed answer is. */
    if (!o || !Array.isArray(o.values) || !o.values.length || !o.code_version_id) return null;
    return o;
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(KEY); if (!raw) return null;
      var o = JSON.parse(raw); if (!o || !o.doc) return null;
      var d = parse(o.doc); if (!d) return null;
      return { doc: d, rev: Number(o.rev) || 0, sha: String(o.sha || ""), fetched_at: Number(o.fetched_at) || 0 };
    } catch (e) { return null; }
  }
  function writeCache(doc, rev, sha) {
    try { localStorage.setItem(KEY, JSON.stringify({ doc: doc, rev: rev || 0, sha: sha || "", fetched_at: Date.now() })); } catch (e) { if (typeof __sw === "function") __sw(e); }
  }

  function adopt(doc, source, rev, sha) {
    state.doc = doc; state.source = source; state.rev = rev || 0; state.sha = sha || ""; state.fetched_at = Date.now();
    /* 0.31.525 (main, 20/12): which table the screen is reading, readable by a probe - worker means the server's own. */
    try { root.__VALUES_SRC = source; } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { if (root.__valuesApply) root.__valuesApply(); } catch (e) { if (typeof __sw === "function") __sw(e); }
  }

  var bundled = null;
  try { bundled = parse(root.__VALUES_BUNDLE || null); } catch (e) { bundled = null; }

  var cached = readCache();
  if (cached) adopt(cached.doc, "cache", cached.rev, cached.sha);
  else if (bundled) adopt(bundled, "bundle", 0, "");

  function norm(s) { return String(s == null ? "" : s).trim().toLowerCase(); }

  function row(idOrKey) {
    if (!state.doc) return null;
    var q = norm(idOrKey);
    for (var i = 0; i < state.doc.values.length; i++) {
      var r = state.doc.values[i];
      if (norm(r.id) === q || norm(r.key) === q) return r;
    }
    return null;
  }

  /* what kind of row this is, decided from the row itself and not from a name the caller passes */
  function kind(r) {
    if (!r) return "missing";
    if (r.status === "unsourced" || r.value == null || r.value === "") return "unsourced";
    if (typeof r.value === "object") return "table";
    if (r.status === "formula") return "formula";
    if (typeof r.value === "string" && /[=]/.test(r.value)) return "formula";
    if (r.status === "derived") return "derived";
    return "stated";
  }

  function fail(code, r, id, reason) {
    var e = new Error(code === "VALUE_FORMULA" ? "value is a formula: " + id : "value missing: " + id);
    e.code = code;
    e.id = id || (r && r.id) || null;
    e.clause = r ? (r.clause || null) : null;
    e.equation = r ? (r.equation || null) : null;
    e.reason = reason || null;
    return e;
  }

  var API = {
    version: function () { return state.doc ? state.doc.code_version_id : null; },
    title: function () { return state.doc ? state.doc.code : null; },
    edition: function () { return state.doc ? state.doc.code_edition : null; },
    source: function () { return state.source; },
    rev: function () { return state.rev; },
    sha: function () { return state.sha; },
    rows: function () { return state.doc ? state.doc.values.slice() : []; },
    findings: function () { return state.doc && state.doc.findings ? state.doc.findings.slice() : []; },
    row: row,
    kind: function (idOrKey) { return kind(row(idOrKey)); },
    clause: function (idOrKey) { var r = row(idOrKey); return r ? (r.clause || null) : null; },

    /* a number, or a stop that names the row and its clause. Never a substitute. */
    need: function (idOrKey, sub) {
      var r = row(idOrKey), k = kind(r);
      if (k === "missing" || k === "unsourced") throw fail("VALUE_MISSING", r, idOrKey, k === "missing" ? "no row" : "unsourced");
      if (k === "formula") throw fail("VALUE_FORMULA", r, idOrKey, "compute it from the expression");
      if (k === "table") {
        if (sub == null) throw fail("VALUE_MISSING", r, idOrKey, "needs a key");
        if (r.value[sub] == null) throw fail("VALUE_MISSING", r, idOrKey + "[" + sub + "]", "no such key");
        return r.value[sub];
      }
      return r.value;
    },
    /* the expression behind a formula row, with the inputs it needs, so the engine can compute and name a gap */
    expr: function (idOrKey) {
      var r = row(idOrKey), k = kind(r);
      if (k !== "formula") throw fail(k === "missing" || k === "unsourced" ? "VALUE_MISSING" : "VALUE_NOT_FORMULA", r, idOrKey, k);
      var text = String(r.formula || r.value || "");
      var inputs = [];
      var m = text.match(/[a-zA-Z_][a-zA-Z_0-9]*/g) || [];
      for (var i = 0; i < m.length; i++) {
        var w = m[i];
        if (["sqrt", "min", "max", "abs", "pow"].indexOf(w) >= 0) continue;
        if (inputs.indexOf(w) < 0) inputs.push(w);
      }
      return { id: r.id, text: text, inputs: inputs, clause: r.clause || null, equation: r.equation || null };
    },
    /* was this number derived rather than stated? every output that used a derived row is marked with it */
    derived: function (idOrKey) { return kind(row(idOrKey)) === "derived"; },

    /* why the table on screen is the table on screen, when it did not come cleanly from the worker */
    note: function () { return state.note ? { code: state.note.code, id: state.note.id, at: state.note.at } : null; },
    /* which table is still in use, in words a launch line can print */
    inUse: function () {
      if (!state.doc) return "no table";
      var src = { bundle: "\u0627\u0644\u0646\u0633\u062e\u0629 \u0627\u0644\u0645\u062f\u0645\u062c\u0629", cache: "\u0646\u0633\u062e\u0629 \u0645\u062d\u0641\u0648\u0638\u0629", worker: "\u0645\u0646 \u0627\u0644\u0633\u064a\u0631\u0641\u0631" }[state.source] || state.source;
      return src + " " + (state.doc.code_version_id || "") + (state.rev ? " rev " + state.rev : "");
    },

    /* a line any screen prints beside a schedule, so the numbers can be traced to the edition behind them */
    stamp: function () {
      if (!state.doc) return "no values table";
      var src = { bundle: "المدمج", cache: "محفوظ", worker: "من السيرفر" }[state.source] || state.source;
      return (state.doc.code_edition || state.doc.code_version_id) + " · " + (state.doc.code_version_id || "") + " · " + src + (state.rev ? " rev " + state.rev : "");
    },

    /* two requests: the list names the sets, then the one set. A bad answer at either step leaves what we have.
       The two kinds of bad answer are kept apart, because they are two different sentences for him: no answer at all
       means he may be out of coverage, while a server that answers and refuses its own designation means the table he
       is working on is still the right one and the server is wrong. Neither one adopts anything, and neither one
       quietly replaces a newer cached set with the bundled copy. */
    refresh: function (force) {
      return new Promise(function (resolve) {
        var now = Date.now();
        if (!force && state.source === "worker" && state.fetched_at && (now - state.fetched_at) < state.cache_seconds * 1000) return resolve(true);
        var done = false, ctl = null;
        function finish(ok) { if (done) return; done = true; resolve(!!ok); }
        function note(code, id) {
          state.note = { code: code, id: id || null, at: Date.now() };
          try { root.__VALUES_SRC = "fallback:" + code; console.warn("SILENT values " + code + (id ? " " + id : "")); } catch (e) { if (typeof __sw === "function") __sw(e); }
          try { if (root.__valuesApply) root.__valuesApply(); } catch (e) { if (typeof __sw === "function") __sw(e); }
        }
        function clearNote() {
          if (!state.note) return;
          state.note = null;
          try { if (root.__valuesApply) root.__valuesApply(); } catch (e) { if (typeof __sw === "function") __sw(e); }
        }
        /* null means we never heard from the server. An object means it answered, even when the answer was no. */
        function get(url) {
          return fetch(url, { cache: "no-store", signal: ctl.signal }).then(function (r) {
            if (!r) return null;
            return r.json().then(function (j) { return { status: r.status, ok: !!r.ok, body: j }; },
                                 function () { return { status: r.status, ok: !!r.ok, body: null }; });
          }).catch(function () { return null; });
        }
        function refusal(res) {
          var b = res && res.body, e = b && b.error ? String(b.error) : "";
          return { code: e || ("http_" + (res ? res.status : 0)), id: (b && b.id) ? String(b.id) : null };
        }
        try {
          ctl = new AbortController();
          setTimeout(function () { try { ctl.abort(); } catch (e) { if (typeof __sw === "function") __sw(e); } finish(false); }, 6000);
          get(BASE + "/api/values").then(function (list) {
            if (!list) { note("offline"); return finish(false); }
            var b = list.body;
            if (!list.ok || !b || b.ok !== true) { var rf = refusal(list); return note(rf.code, rf.id), finish(false); }
            if (!Array.isArray(b.sets) || !b.sets.length) { note("latest_unset"); return finish(false); }
            /* the designated set is the only set we read: picking sets[0] when the server named none would be adopting
               a table nobody designated, which is the plausible-but-wrong table this whole module exists to avoid. */
            var id = b.latest;
            if (!id) { note("latest_unset"); return finish(false); }
            var set = null;
            for (var i = 0; i < b.sets.length; i++) if (b.sets[i] && b.sets[i].id === id) set = b.sets[i];
            if (!set) { note("latest_missing", id); return finish(false); }
            if (state.doc && state.source !== "bundle" && set.rev === state.rev && set.sha256 === state.sha) { clearNote(); return finish(true); }
            return get(BASE + "/api/values/" + encodeURIComponent(id)).then(function (one) {
              if (!one) { note("offline"); return finish(false); }
              var ob = one.body;
              if (!one.ok || !ob || ob.ok !== true) { var rf2 = refusal(one); return note(rf2.code, rf2.id || id), finish(false); }
              var d = parse(ob.table);
              if (!d) { note("bad_table", id); return finish(false); }
              /* the bundle is a fallback for the same edition, never a silent downgrade from a newer one */
              if (d.code_version_id !== id) { note("id_mismatch", id); return finish(false); }
              adopt(d, "worker", Number(ob.rev) || Number(set.rev) || 0, String(ob.sha256 || set.sha256 || ""));
              writeCache(d, state.rev, state.sha);
              clearNote();
              finish(true);
            });
          }).catch(function () { note("offline"); finish(false); });
        } catch (e) { finish(false); }
      });
    }
  };

  root.VALUES = API;
  try { API.refresh(false); } catch (e) { if (typeof __sw === "function") __sw(e); }
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) { try { API.refresh(false); } catch (e) { if (typeof __sw === "function") __sw(e); } } }); } catch (e) { if (typeof __sw === "function") __sw(e); }
})(typeof window !== "undefined" ? window : this);
