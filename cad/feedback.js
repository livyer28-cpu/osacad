/* =====================================================================
 * feedback.js — «اقترح فكرة / اطلب أداة»
 * Offline first: every request is stored in localStorage with status
 * pending / sent / fail. With no endpoint set the send button opens the
 * share sheet (WhatsApp / Telegram / e-mail) with the text ready.
 * Nothing blocks the UI on the network. No login. Latin digits, RTL.
 * ===================================================================== */
(function () {
  'use strict';
  var QKEY = 'osacad_fb_q', UKEY = 'osacad_fb_url';
  /* Default channel: the licence server's suggestions endpoint (Osama approved sending ideas to
     Telegram through the licence server). One constant to change when the final host is settled. */
  var DEFAULT_URL = 'https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence/api/suggest';
  var PAYLOAD_VERSION = 1;
  var FB = {
    ar: { btn: 'اقترح فكرة / اطلب أداة', idea: 'عندك فكرة؟', title: 'اقترح فكرة / اطلب أداة', type: 'نوع الطلب', tIdea: 'فكرة', tTool: 'أداة ناقصة', tBug: 'مشكلة', text: 'اكتب طلبك', textPh: 'اكتب التفاصيل (10 حروف على الأقل)', name: 'اسمك (اختياري)', contact: 'رقم أو إيميل (اختياري)', info: 'هيتبعت مع الطلب: إصدار التطبيق، نوع الجهاز، اللغة.', send: 'إرسال', sending: 'جاري الإرسال...', ok: 'اتبعت. شكرًا!', fail: 'ما اتبعتش، محفوظ وهيتبعت لوحده لما النت يرجع.', queue: 'اقتراحاتي', empty: 'مفيش اقتراحات لسه.', resend: 'إعادة إرسال', p: 'في الانتظار', s: 'اتبعت', f: 'فشل', min: 'اكتب 10 حروف على الأقل.', noUrl: 'مفيش سيرفر مضبوط، اختار طريقة الإرسال:', wa: 'واتساب', tg: 'تلجرام', mail: 'إيميل', save: 'حفظ', close: 'إغلاق', copied: 'النص اتنسخ، الصقه في أي برنامج.', del: 'حذف', busy: 'السيرفر مشغول دلوقتي، الطلب محفوظ وهيتبعت لوحده بعد شوية.' },
    en: { btn: 'Suggest an idea / request a tool', idea: 'Got an idea?', title: 'Suggest an idea / request a tool', type: 'Type', tIdea: 'Idea', tTool: 'Missing tool', tBug: 'Problem', text: 'Your request', textPh: 'Write the details (10 characters minimum)', name: 'Your name (optional)', contact: 'Phone or e-mail (optional)', info: 'Sent with the request: app version, device type, language.', send: 'Send', sending: 'Sending...', ok: 'Sent. Thank you!', fail: 'Not sent. Saved and will go automatically when the network is back.', queue: 'My requests', empty: 'No requests yet.', resend: 'Send again', p: 'Pending', s: 'Sent', f: 'Failed', min: 'Write at least 10 characters.', noUrl: 'No server set. Choose how to send:', wa: 'WhatsApp', tg: 'Telegram', mail: 'E-mail', save: 'Save', close: 'Close', copied: 'Copied. Paste it anywhere.', del: 'Delete', busy: 'The server is busy. Saved, and it will go by itself shortly.' },
    fr: { btn: 'Proposez une idée / demandez un outil', idea: 'Une idée ?', title: 'Proposez une idée / demandez un outil', type: 'Type', tIdea: 'Idée', tTool: 'Outil manquant', tBug: 'Problème', text: 'Votre demande', textPh: 'Écrivez les détails (10 caractères minimum)', name: 'Votre nom (facultatif)', contact: 'Téléphone ou e-mail (facultatif)', info: 'Envoyé avec la demande : version, type d\'appareil, langue.', send: 'Envoyer', sending: 'Envoi...', ok: 'Envoyé. Merci !', fail: 'Non envoyé. Enregistré et reparti dès le retour du réseau.', queue: 'Mes demandes', empty: 'Aucune demande.', resend: 'Renvoyer', p: 'En attente', s: 'Envoyé', f: 'Échec', min: 'Écrivez au moins 10 caractères.', noUrl: 'Aucun serveur réglé. Choisissez l\'envoi :', wa: 'WhatsApp', tg: 'Telegram', mail: 'E-mail', save: 'Enregistrer', close: 'Fermer', copied: 'Copié. Collez-le où vous voulez.', del: 'Supprimer', busy: 'Serveur occupé. Enregistré, reparti automatiquement.' }
  };
  function L() { var l = 'ar'; try { l = (typeof LANG !== 'undefined' && LANG) ? LANG : 'ar'; } catch (e) { if (typeof __sw === "function") __sw(e); } return FB[l] || FB.ar; }
  function dir() { return L() === 'ar' ? 'rtl' : 'ltr'; }
  function load() { try { var a = JSON.parse(localStorage.getItem(QKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function save(a) { try { localStorage.setItem(QKEY, JSON.stringify(a.slice(-200))); } catch (e) { if (typeof __sw === "function") __sw(e); } }
  /* 0.31.515: one endpoint, the one in this file. The stored override (UKEY) is no longer read at all - hiding the box
   stops a normal user, and not reading the key stops anyone who sets it by hand or through a debugger. */
  function endpoint() { return DEFAULT_URL; }
  function payload(item) { return { v: PAYLOAD_VERSION, id: item.id, ts: item.ts, type: item.type, text: item.text, name: item.name || '', contact: item.contact || '', app: item.app || '', dev: item.dev || '', lang: item.lang || 'ar' }; }
  function model() { try { var m = /Android[^;]*;\s*([^)]+)\)/.exec(navigator.userAgent); return m ? m[1].trim() : (navigator.platform || 'web'); } catch (e) { return 'web'; } }
  function ver() { try { if (window.AndroidBridge && AndroidBridge.versionName) return String(AndroidBridge.versionName()); } catch (e) { if (typeof __sw === "function") __sw(e); } try { return String(window.APP_VER || ''); } catch (e) { return ''; } }
  function langCode() { try { return (typeof LANG !== 'undefined' && LANG) ? String(LANG) : 'ar'; } catch (e) { return 'ar'; } }
  function devline() { return L().info + ' ' + ver() + ' · ' + model() + ' · ' + langCode(); }
  function body(item) {
    return L().type + ': ' + item.type + '\n' + item.text + (item.name ? '\n' + L().name + ': ' + item.name : '') + (item.contact ? '\n' + L().contact + ': ' + item.contact : '') + '\n' + devline();
  }
  function post(item) {
    return new Promise(function (res, rej) {
      var u = endpoint(); if (!u) { var ne = new Error('no-endpoint'); ne.status = 0; rej(ne); return; }
      var ctl = null, to = 0;
      try { if (window.AbortController) ctl = new AbortController(); } catch (e) { if (typeof __sw === "function") __sw(e); }
      to = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) { if (typeof __sw === "function") __sw(e); } }, 8000);
      fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(item)), signal: ctl ? ctl.signal : undefined })
        .then(function (r) { clearTimeout(to); if (!r.ok) { var er = new Error('HTTP ' + r.status); er.status = r.status; throw er; } res(true); })
        .catch(function (e) { clearTimeout(to); rej(e); });
    });
  }
  function flush() {
    var a = load(), pend = a.filter(function (x) { return x.status === 'p'; });
    if (!pend.length || !endpoint()) return;
    pend.forEach(function (it) {
      post(it).then(function () {
        var b = load(); b.forEach(function (x) { if (x.id === it.id) { x.status = 's'; x.sentAt = Date.now(); } }); save(b);
        try { if (window.__fbRefresh) window.__fbRefresh(); } catch (e) { if (typeof __sw === "function") __sw(e); }
      }).catch(function (e) {
        if (e && e.status === 429) return;
        var b = load(); b.forEach(function (x) { if (x.id === it.id) { x.status = 'f'; } }); save(b);
        try { if (window.__fbRefresh) window.__fbRefresh(); } catch (e) { if (typeof __sw === "function") __sw(e); }
      });
    });
  }
  function share(item) {
    var txt = body(item), t = L();
    var enc = encodeURIComponent(txt);
    var links = [
      ['wa', 'https://wa.me/?text=' + enc],
      ['tg', 'https://t.me/share/url?url=&text=' + enc],
      ['mail', 'mailto:?subject=' + encodeURIComponent(t.btn) + '&body=' + enc]
    ];
    var w = document.createElement('div'); w.id = 'fbshare'; w.dir = dir();
    w.style.cssText = 'position:fixed;inset:0;z-index:1000001;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px';
    var c = document.createElement('div'); c.style.cssText = 'background:#171a1f;color:#e8eef5;border:1px solid #33404d;border-radius:14px;padding:16px;max-width:420px;width:100%;display:flex;flex-direction:column;gap:10px';
    var h = document.createElement('div'); h.textContent = t.noUrl; h.style.cssText = 'font-weight:700;font-size:15px'; c.appendChild(h);
    links.forEach(function (p) {
      var b = document.createElement('button'); b.id = 'fbshare_' + p[0]; b.textContent = t[p[0]];
      b.style.cssText = 'min-height:46px;border-radius:10px;border:1px solid #46586b;background:#242c36;color:#e9f0f7;font-size:15px;font-weight:600';
      b.onclick = function () { try { if (window.AndroidBridge && AndroidBridge.openUrl) { AndroidBridge.openUrl(p[1]); } else { window.open(p[1], '_blank'); } } catch (e) { if (typeof __sw === "function") __sw(e); } };
      c.appendChild(b);
    });
    var cp = document.createElement('button'); cp.id = 'fbshare_copy'; cp.textContent = t.copied;
    cp.style.cssText = 'min-height:40px;border-radius:10px;border:1px solid #46586b;background:#1b222b;color:#9fb4c7;font-size:13px';
    cp.onclick = function () { try { if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) { if (typeof __sw === "function") __sw(e); } };
    c.appendChild(cp);
    var cl = document.createElement('button'); cl.textContent = t.close; cl.style.cssText = 'min-height:42px;border-radius:10px;background:#2a3542;color:#dfe8f2;border:0;font-size:14px';
    cl.onclick = function () { w.remove(); };
    c.appendChild(cl); w.appendChild(c); document.body.appendChild(w);
  }
  function openFeedback() {
    var t = L();
    var old = document.getElementById('fbp'); if (old) old.remove();
    var w = document.createElement('div'); w.id = 'fbp'; w.dir = dir(); w.className = 'wiz';
    w.style.cssText = 'position:fixed;inset:0;z-index:999999;background:var(--bg,#111);color:var(--tx,#e8eef5);overflow:auto;padding:14px 14px calc(var(--botb,96px) + 20px)';
    var h = document.createElement('h2'); h.textContent = t.title; h.style.cssText = 'font-size:17px;color:var(--ac,#2fe0b8);margin:4px 0 10px';
    w.appendChild(h);
    var ty = document.createElement('select'); ty.id = 'fb_type'; ty.style.cssText = 'width:100%;min-height:46px;border-radius:10px;background:#1b222b;color:#e8eef5;border:1px solid #46586b;font-size:15px';
    [['idea', t.tIdea], ['tool', t.tTool], ['bug', t.tBug]].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; ty.appendChild(op); });
    w.appendChild(ty);
    var ta = document.createElement('textarea'); ta.id = 'fb_text'; ta.rows = 5; ta.placeholder = t.textPh;
    ta.style.cssText = 'width:100%;margin-top:8px;border-radius:10px;background:#1b222b;color:#e8eef5;border:1px solid #46586b;font-size:15px;padding:10px;line-height:1.5';
    w.appendChild(ta);
    var nm = document.createElement('input'); nm.id = 'fb_name'; nm.placeholder = t.name; nm.style.cssText = 'width:100%;margin-top:8px;min-height:44px;border-radius:10px;background:#1b222b;color:#e8eef5;border:1px solid #46586b;font-size:15px;padding:0 10px';
    w.appendChild(nm);
    var ct = document.createElement('input'); ct.id = 'fb_contact'; ct.placeholder = t.contact; ct.inputMode = 'text'; ct.style.cssText = nm.style.cssText;
    w.appendChild(ct);
    var inf = document.createElement('div'); inf.id = 'fb_info'; inf.textContent = devline(); inf.style.cssText = 'font-size:12px;opacity:.75;margin:8px 0';
    w.appendChild(inf);
    var msg = document.createElement('div'); msg.id = 'fb_msg'; msg.style.cssText = 'font-size:13px;min-height:20px;color:#e6b34a;margin-bottom:6px';
    w.appendChild(msg);
    var send = document.createElement('button'); send.id = 'fb_send'; send.textContent = t.send;
    send.style.cssText = 'width:100%;min-height:48px;border-radius:12px;border:0;background:var(--ac,#2fe0b8);color:#06231d;font-size:16px;font-weight:700';
    send.onclick = function () {
      var txt = String(ta.value || '').trim();
      if (txt.length < 10) { msg.textContent = t.min; ta.focus(); return; }
      var item = { id: 'fb' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), type: ty.value, text: txt, name: String(nm.value || '').trim(), contact: String(ct.value || '').trim(), status: 'p', app: ver(), dev: model(), lang: L() };
      var a = load(); a.push(item); save(a);
      ta.value = ''; nm.value = ''; ct.value = '';
      msg.textContent = t.sending; send.disabled = true;
      post(item).then(function () { msg.textContent = t.ok; item.status = 's'; var b = load(); b.forEach(function (x) { if (x.id === item.id) { x.status = 's'; x.sentAt = Date.now(); } }); save(b); })
        .catch(function (e) { if (e && e.status === 429) { msg.textContent = t.busy; var b0 = load(); b0.forEach(function (x) { if (x.id === item.id) { x.status = 'p'; } }); save(b0); } else { msg.textContent = t.fail; try { share(item); } catch (x) { if (typeof __sw === "function") __sw(x); } } })
        .then(function () { send.disabled = false; draw(); });
    };
    w.appendChild(send);
    /* 0.31.515 (his words: «اخفيها اصلا اى بيانات حساسة»). The server settings block is gone from this screen: the
       endpoint is not shown, not editable and not overridable. It stays in the code below as DEFAULT_URL and nothing on
       any screen prints it. A value an older build stored under UKEY is cleared here, so an upgrade cannot inherit a
       redirect someone typed before. */
    try { localStorage.removeItem(UKEY); } catch (e) { if (typeof __sw === "function") __sw(e); }
    var qh = document.createElement('div'); qh.textContent = t.queue; qh.style.cssText = 'font-weight:700;margin:14px 0 6px;font-size:15px';
    w.appendChild(qh);
    var list = document.createElement('div'); list.id = 'fb_list'; w.appendChild(list);
    var cl = document.createElement('button'); cl.id = 'fb_close'; cl.textContent = t.close;
    cl.style.cssText = 'width:100%;margin-top:14px;min-height:44px;border-radius:10px;border:1px solid #46586b;background:#242c36;color:#e9f0f7;font-size:15px';
    cl.onclick = function () { w.remove(); };
    w.appendChild(cl);
    function draw() {
      list.innerHTML = '';
      var a = load().slice().reverse();
      if (!a.length) { var e = document.createElement('div'); e.textContent = t.empty; e.style.cssText = 'opacity:.7;font-size:13px'; list.appendChild(e); return; }
      a.forEach(function (it) {
        var row = document.createElement('div'); row.className = 'fbrow'; row.dataset.id = it.id;
        row.style.cssText = 'border:1px solid #33404d;border-radius:10px;padding:8px;margin-bottom:6px;background:#1b222b';
        var st = it.status === 's' ? '✓ ' + t.s : (it.status === 'f' ? '⚠ ' + t.f : '… ' + t.p);
        var head = document.createElement('div'); head.textContent = st + ' · ' + (it.type === 'idea' ? t.tIdea : it.type === 'tool' ? t.tTool : t.tBug) + ' · ' + new Date(it.ts).toLocaleString();
        head.style.cssText = 'font-size:12px;opacity:.85';
        var body1 = document.createElement('div'); body1.textContent = it.text.slice(0, 120); body1.style.cssText = 'font-size:13px;margin:4px 0';
        row.appendChild(head); row.appendChild(body1);
        if (it.status !== 's') {
          var rb = document.createElement('button'); rb.className = 'fbresend'; rb.textContent = t.resend;
          rb.style.cssText = 'min-height:36px;padding:0 12px;border-radius:8px;border:1px solid #46586b;background:#242c36;color:#e9f0f7;font-size:13px';
          rb.onclick = function () {
            if (!endpoint()) { share(it); return; }
            post(it).then(function () { var b = load(); b.forEach(function (x) { if (x.id === it.id) { x.status = 's'; x.sentAt = Date.now(); } }); save(b); draw(); })
              .catch(function (e) { if (e && e.status === 429) { draw(); return; } var b = load(); b.forEach(function (x) { if (x.id === it.id) { x.status = 'f'; } }); save(b); draw(); });
          };
          row.appendChild(rb);
        }
        list.appendChild(row);
      });
    }
    window.__fbRefresh = draw;
    draw();
    document.body.appendChild(w);
    flush();
    return w;
  }
  window.openFeedback = openFeedback;
  try { window.addEventListener('online', flush); } catch (e) { if (typeof __sw === "function") __sw(e); }
  try { setTimeout(flush, 2500); } catch (e) { if (typeof __sw === "function") __sw(e); }
})();
