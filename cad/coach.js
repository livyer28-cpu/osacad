/* =====================================================================
 * coach.js — تلميحات أول استخدام
 *
 * قرار 16/12/2026: كروت الكوتش الأربعة full-screen اتشالت من أول تشغيل.
 * المحتوى بقى تلميح مرة واحدة، بيظهر في سطر الرسائل وقت أول استخدام
 * للفعل نفسه: أول ما تفتح مجموعة من الشريط، أول ما تكتب في خانة الأوامر،
 * وأول ما تسحب على الرسمة لتحديد مستطيل.
 * كل تلميح بيتسجّل بمفتاحه، فمش بيتكرر. «شوف التعليم تاني» بيعيد تسليحهم.
 * ===================================================================== */
(function () {
  'use strict';
  var PREFIX = 'osacad_hint_';
  var T = {
    ar: {
      rail: 'كل مجموعة أدوات في الشريط الجانبي: رسم، تعديل، قياس، طبقات، ملفات. اضغط المجموعة تفتح أدواتها. ومن حافة الشاشة اللي فيها الشريط تقدر تسحب القائمة لجوه.',
      cmd: 'في الشريط اللي تحت: LINE أو PL أو C أو أي أمر، وبعدين Enter. أو اختار الأداة من غير كتابة.',
      box: 'السحب على مكان فاضي بيعمل مربع تحديد: يمين = اللي جوه المربع بس، شمال = أي عنصر يلمس المربع.'
    },
    en: {
      rail: 'Every tool group is on the side rail: draw, edit, measure, layers, files. Tap a group to open its tools. You can also drag the menu in from the edge that carries the rail.',
      cmd: 'In the bar below: LINE, PL, C or any command, then Enter. Or pick the tool without typing.',
      box: 'Drag on an empty spot to make a selection box: right = only what is inside, left = anything the box touches.'
    },
    fr: {
      rail: "Chaque groupe d'outils est sur la barre latérale : dessin, édition, mesure, calques, fichiers. Touchez un groupe pour ouvrir ses outils. Vous pouvez aussi tirer le menu depuis le bord qui porte la barre.",
      cmd: 'Dans la barre du bas : LINE, PL, C ou toute commande, puis Entrée. Ou choisissez l\'outil sans taper.',
      box: 'Glissez sur une zone vide pour tracer un cadre : à droite = seulement l\'intérieur, à gauche = tout ce que le cadre touche.'
    }
  };
  function L() {
    var g = 'ar';
    try { g = (typeof LANG !== 'undefined' && LANG) ? LANG : 'ar'; } catch (e) { g = 'ar'; }
    return T[g] || T.ar;
  }
  function used(key) {
    try { return localStorage.getItem(PREFIX + key) === '1'; } catch (e) { return true; }
  }
  function mark(key) {
    try { localStorage.setItem(PREFIX + key, '1'); } catch (e) { if (typeof __sw === "function") __sw(e); }
  }
  function sayIt(msg) {
    try { if (typeof say === 'function') { say(msg); } else return false; } catch (e) { return false; }
    /* 0.31.473 (his report: a hint bar was still up long after its moment and sat over a button in a panel). A hint is
       not a message he has to keep: it clears itself after three seconds unless something else has replaced it. */
    try {
      setTimeout(function () {
        var el = document.getElementById('msg');
        if (!el) return;
        if (String(el.textContent || '').trim() !== String(msg || '').trim()) return;
        el.classList.add('gone'); el.textContent = '';
      }, 3000);
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    return true;
  }
  /* One hint, once, at the moment the user does the thing. */
  function hint(key) {
    if (used(key)) return false;
    var msg = L()[key];
    if (!msg) return false;
    if (!sayIt(msg)) return false;
    mark(key);
    return true;
  }
  window.coachHint = hint;

  /* each hint waits ~0.45 s so the app's own line for that action lands first and the hint is the line that stays */
  /* the rail: a tap on a group, or a drag in from the edge that carries it */
  document.addEventListener('click', function (ev) {
    var el = ev.target;
    if (!el || !el.closest) return;
    if (el.closest('#dock')) setTimeout(function () { hint('rail'); }, 450);
  }, true);

  /* the command bar: a touch on it counts, because the app's own focus handling swallows focus events */
  /* 0.31.374: the command hint used to land 450 ms after the bar was touched, so it overwrote the answer the app had just
     given for the command that was typed - an unknown command came back as the generic "LINE or PL or C" hint and the
     person could not tell what went wrong. It only speaks on an empty bar now. */
  function cmdBarEmpty() { try { var i = document.getElementById('cmd'); if (i && String(i.value || '').trim()) return false; } catch (e) { if (typeof __sw === "function") __sw(e); }
    /* and never in the second and a half after a command ran: the app's own answer for that command is the line that matters */
    try { if (Date.now() - (window.__cmdRanAt || 0) < 1500) return false; } catch (e2) { if (typeof __sw === "function") __sw(e2); }
    return true; }
  document.addEventListener('pointerdown', function (ev) {
    var el = ev.target;
    if (el && el.closest && el.closest('#cmdrow')) setTimeout(function () { if (cmdBarEmpty()) hint('cmd'); }, 450);
  }, true);
  document.addEventListener('focusin', function (ev) {
    var el = ev.target;
    if (el && el.id === 'cmd') setTimeout(function () { if (cmdBarEmpty()) hint('cmd'); }, 450);
  }, true);

  /* a drag on the drawing that is not a tap: that is the selection box */
  var down = null;
  document.addEventListener('pointerdown', function (ev) {
    if (ev.target && ev.target.id === 'cv') down = { x: ev.clientX, y: ev.clientY };
  }, true);
  document.addEventListener('pointerup', function (ev) {
    if (!down) return;
    var dx = ev.clientX - down.x, dy = ev.clientY - down.y;
    down = null;
    if (Math.abs(dx) > 40 || Math.abs(dy) > 40) setTimeout(function () { hint('box'); }, 450);
  }, true);

  /* kept so the settings entry «شوف التعليم تاني» still works: it re-arms the hints */
  window.coachStart = function (force) {
    if (force) window.coachReset();
    return false;
  };
  window.coachDone = function () {
    return used('rail') && used('cmd') && used('box');
  };
  window.coachReset = function () {
    ['rail', 'cmd', 'box'].forEach(function (k) { try { localStorage.removeItem(PREFIX + k); } catch (e) { if (typeof __sw === "function") __sw(e); } });
    try { localStorage.removeItem('osacad_coach_v1'); } catch (e) { if (typeof __sw === "function") __sw(e); }
  };
})();
