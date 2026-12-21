/* osacheck.js - غلاف حول DxfCheck: يصحّح تصنيف الخطورة ويشيل الإنذارات الكاذبة.
   بيعتمد على window.DxfCheck (أو require('./dxfcheck.js')) وبيشتغل على مستند OSACAD مباشرة. */
(function (root, factory) {
  var api = factory(root && root.DxfCheck ? root.DxfCheck : (typeof require === 'function' ? require('./dxfcheck.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OsaCheck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (X) {
  'use strict';
  var SEV = { ZERO_LENGTH: 'warn', DUPLICATE: 'info', LAYER_MISSING: 'warn' };
  var RANK = { error: 0, warn: 1, info: 2 };
  var DEFAULT_LAYERS = { '0': 1, DEFPOINTS: 1 };

  function check(doc, opts) {
    if (!X || !X.checkDrawing) return { ok: true, counts: { error: 0, warn: 0, info: 0 }, issues: [], shown: 0, total: 0 };
    opts = opts || {};
    var limit = opts.displayLimit > 0 ? opts.displayLimit : 50;
    var rep = X.checkDrawing(doc, { ignoreLayers: opts.ignoreLayers || [], maxIssues: 5000, tolerance: opts.tolerance });
    var issues = (rep.issues || []).filter(function (i) {
      if (i.code === 'LAYER_MISSING' && DEFAULT_LAYERS[i.layer] === 1) return false;
      return true;
    });
    for (var k = 0; k < issues.length; k++) if (SEV[issues[k].code]) issues[k].severity = SEV[issues[k].code];
    issues.sort(function (a, b) {
      var d = (RANK[a.severity] || 9) - (RANK[b.severity] || 9);
      if (d) return d;
      var na = parseInt(a.entityId, 10), nb = parseInt(b.entityId, 10);
      if (isFinite(na) && isFinite(nb) && na !== nb) return na - nb;
      return 0;
    });
    var counts = { error: 0, warn: 0, info: 0 };
    for (var j = 0; j < issues.length; j++) if (counts[issues[j].severity] != null) counts[issues[j].severity]++;
    return { ok: counts.error === 0, counts: counts, issues: issues.slice(0, limit), total: issues.length, shown: Math.min(limit, issues.length) };
  }
  return { check: check };
});
