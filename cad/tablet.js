/* =====================================================================
 * tablet.js — وضع العرض على التابلت
 *  - present mode: the whole chrome goes away, the drawing stays.
 *  - temporary ink: draw over the drawing with a pen or a finger; the
 *    strokes live on their own layer and are wiped, never saved.
 *  - pen vs finger: a palm resting on the glass while the pen writes is
 *    ignored; the drawing handlers never see those touches.
 * Nothing here changes a drawing entity, so nothing here can be saved by
 * accident.
 * ===================================================================== */
(function () {
  'use strict';
  var STR = {
    ar: { present: 'وضع العرض', exit: 'خروج من العرض', ink: 'حبر مؤقت', inkOff: 'قلم الرسم', wipe: 'امسح الحبر', hint: 'إصبعين للنقل · القلم يرسم · راحة اليد بتتجاهل' },
    en: { present: 'Present', exit: 'Exit present', ink: 'Temporary ink', inkOff: 'Drawing pen', wipe: 'Wipe the ink', hint: 'Two fingers pan · pen draws · palm is ignored' },
    fr: { present: 'Présenter', exit: 'Quitter', ink: 'Encre temporaire', inkOff: 'Stylet', wipe: 'Effacer l\'encre', hint: 'Deux doigts déplacent · le stylet dessine · la paume est ignorée' }
  };
  function L() { try { return STR[(typeof LANG !== 'undefined' && LANG) ? LANG : 'ar'] || STR.ar; } catch (e) { return STR.ar; } }
  var inkOn = false, present = false;
  var penDownAt = 0, inkLayer = null, inkCtx = null, strokes = [], cur = null, wipeTimer = 0;

  function el(tag, id, css) { var e = document.createElement(tag); if (id) e.id = id; if (css) e.style.cssText = css; return e; }

  function ensureInk() {
    if (inkLayer) return inkLayer;
    var wrap = document.getElementById('cvwrap') || document.body;
    inkLayer = el('canvas', 'inkcv', 'position:absolute;inset:0;width:100%;height:100%;z-index:9;pointer-events:none;touch-action:none');
    wrap.appendChild(inkLayer);
    inkCtx = inkLayer.getContext('2d');
    sizeInk();
    return inkLayer;
  }
  function sizeInk() {
    if (!inkLayer) return;
    var r = inkLayer.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    inkLayer.width = Math.max(1, Math.round(r.width * dpr));
    inkLayer.height = Math.max(1, Math.round(r.height * dpr));
    inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintInk();
  }
  function paintInk() {
    if (!inkCtx) return;
    var r = inkLayer.getBoundingClientRect();
    inkCtx.clearRect(0, 0, r.width, r.height);
    inkCtx.lineCap = 'round'; inkCtx.lineJoin = 'round';
    inkCtx.strokeStyle = '#ffd166'; inkCtx.lineWidth = 2.5;
    strokes.forEach(function (s) {
      if (s.length < 2) return;
      inkCtx.beginPath(); inkCtx.moveTo(s[0][0], s[0][1]);
      for (var i = 1; i < s.length; i++) inkCtx.lineTo(s[i][0], s[i][1]);
      inkCtx.stroke();
    });
  }
  function wipeInk() { strokes = []; cur = null; if (inkCtx) paintInk(); }
  function armWipe() {
    if (wipeTimer) clearTimeout(wipeTimer);
    /* the ink is temporary: it goes by itself a few seconds after the last stroke */
    wipeTimer = setTimeout(function () { wipeInk(); }, 8000);
  }

  function setInk(on) {
    inkOn = !!on;
    var l = ensureInk();
    l.style.pointerEvents = inkOn ? 'auto' : 'none';
    var b = document.getElementById('inkbtn');
    if (b) { b.textContent = inkOn ? L().ink : L().inkOff; b.classList.toggle('on', inkOn); }
    if (!inkOn) { if (wipeTimer) clearTimeout(wipeTimer); }
    else armWipe();
  }

  function setPresent(on) {
    present = !!on;
    document.body.classList.toggle('present', present);
    var b = document.getElementById('presentbtn');
    if (b) b.textContent = present ? L().exit : L().present;
    var bar = document.getElementById('presbar');
    if (!bar && present) {
      bar = el('div', 'presbar', 'position:fixed;top:8px;inset-inline-end:8px;z-index:100050;display:flex;gap:8px;align-items:center');
      var ink = el('button', 'inkbtn', 'min-height:44px;border-radius:12px;padding:0 14px;font:600 14px system-ui;border:1px solid #46586b;background:#242c36cc;color:#e9f0f7');
      ink.textContent = L().inkOff; ink.onclick = function () { setInk(!inkOn); };
      var wipe = el('button', 'wipebtn', 'min-height:44px;border-radius:12px;padding:0 14px;font:600 14px system-ui;border:1px solid #46586b;background:#242c36cc;color:#e9f0f7');
      wipe.textContent = L().wipe; wipe.onclick = function () { wipeInk(); };
      var exit = el('button', 'presentexit', 'min-height:44px;border-radius:12px;padding:0 14px;font:700 14px system-ui;border:1px solid transparent;background:#2fe0b8;color:#06231d');
      exit.textContent = L().exit; exit.onclick = function () { setPresent(false); };
      bar.appendChild(ink); bar.appendChild(wipe); bar.appendChild(exit);
      document.body.appendChild(bar);
      var hint = el('div', 'preshint', 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:100050;font:600 12px system-ui;color:#cfe;background:#000000a8;padding:8px 12px;border-radius:10px;pointer-events:none');
      hint.textContent = L().hint; document.body.appendChild(hint);
      setTimeout(function () { var h = document.getElementById('preshint'); if (h) h.remove(); }, 4000);
    } else if (bar && !present) {
      bar.remove();
      var h2 = document.getElementById('preshint'); if (h2) h2.remove();
      setInk(false); wipeInk();
    }
    try { if (window.dispatchEvent) window.dispatchEvent(new Event('resize')); } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { if (typeof draw === 'function') draw(); } catch (e) { if (typeof __sw === "function") __sw(e); }
    return present;
  }

  /* ---- pen vs finger, palm rejection ---- */
  function wire() {
    var cv = document.getElementById('cv');
    if (!cv || cv.__penWired) return;
    cv.__penWired = true;
    /* A palm is a touch that arrives while the pen is on the glass. Only that window is blocked, and only by
       stopping the event - never by cancelling it - so two-finger pan and pinch stay untouched. */
    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'pen') { penDownAt = Date.now(); }
    }, true);
    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      if (Date.now() - penDownAt < 500) { e.stopImmediatePropagation(); }
    }, true);
    /* ink layer: pen and finger draw on it only while the ink is armed */
    var l = ensureInk();
    function pos(e) { var r = l.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    l.addEventListener('pointerdown', function (e) {
      if (!inkOn) return;
      if (e.pointerType === 'touch' && Date.now() - penDownAt < 500) return;
      cur = [pos(e)]; strokes.push(cur); try { l.setPointerCapture(e.pointerId); } catch (x) { if (typeof __sw === "function") __sw(x); } e.preventDefault(); armWipe();
    });
    l.addEventListener('pointermove', function (e) {
      if (!inkOn || !cur) return;
      cur.push(pos(e)); paintInk(); e.preventDefault(); armWipe();
    });
    l.addEventListener('pointerup', function (e) { cur = null; e.preventDefault(); armWipe(); });
    l.addEventListener('pointercancel', function () { cur = null; });
    window.addEventListener('resize', function () { if (inkLayer) sizeInk(); });
  }

  window.osacadPresent = function (on) { return setPresent(on === undefined ? !present : on); };
  window.osacadInk = function (on) { setInk(on === undefined ? !inkOn : on); };
  window.osacadInkClear = wipeInk;
  window.osacadPen = { isPresent: function () { return present; }, isInk: function () { return inkOn; }, strokes: function () { return strokes.length; } };

  function boot() { wire(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setTimeout(boot, 800);
})();
