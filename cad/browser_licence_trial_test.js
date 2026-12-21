// RC86 licence contract: a trial is an ordinary code whose term the service owns.
// The service is stubbed in the page with a throwaway Ed25519 key, so the real signature path is exercised.
const { spawn } = require("child_process"), crypto = require("crypto"), fs = require("fs");
const URLP = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900); /* a fixed port lands every read on a stale headless Chrome from an earlier run */
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/prof_lic_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 200); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  // the Android bridge, so the app believes it is the packaged build; the device id is the ANDROID_ID the bridge returns
  const pre = `window.__writes=[];window.AndroidBridge={edition:()=>"full",deviceId:()=>"ANDROIDID1234567890",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>{window.__writes.push(String(j).slice(0,120));localStorage.setItem("__lic",j)}};` +
    `localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URLP }); await sleep(2600);
  if (String(await E("typeof window.AndroidBridge")) !== "object") { console.log("FAIL the page did not load its bridge (stale browser on the debug port)"); ch.kill(); process.exit(1); }

  // a stubbed service: mode decides what the first and the second host answer
  const install = async (mode, payload) => {
    await E(`(()=>{
      window.LIC.cfg.pub=${JSON.stringify(spki)};
      window.__mode=${JSON.stringify(mode)}; window.__pay=${JSON.stringify(payload || null)};
      const enc=new TextEncoder();
      window.__mk=(host,body)=>{
        const nonce=body.nonce, ts=body.ts; const o=Object.assign({},body); delete o.nonce; delete o.ts;
        return JSON.stringify(o)+"."+nonce+"."+ts;
      };
      window.fetch=async(url,opt)=>{
        const host=/netlify/.test(url)?"netlify":"supabase";
        const body=JSON.parse((opt&&opt.body)||"{}");
        const ans=(window.__ans&&window.__ans[host])||window.__ans&&window.__ans.default;
        if(!ans) return {status:503,ok:false,text:async()=>"",json:async()=>({}),headers:{get:()=>""}};
        const full=Object.assign({},ans,{nonce:body.nonce,ts:Date.now()});
        const txt=JSON.stringify(full); window.__last={raw:txt,sig:p.sig,host:host};
        const sig=window.__sig(window.__mk(host,full));
        return {status:200,ok:true,text:async()=>txt,json:async()=>full,headers:{get:(h)=>h==="x-signature"?sig:h==="x-nonce"?full.nonce:h==="x-ts"?String(full.ts):""}};
      };
      window.__sig=null;
      return 1;})()`);
    // the signature is computed in Node, so the page asks for it through a small bridge
    await E(`(()=>{ window.__sig = (msg)=>window.__sigB64(msg); return 1; })()`);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "" });
    const raw = await E("window.__needsNode=1");
    return raw;
  };
  // expose the signing call: the page posts the message, node answers synchronously via a global we fill below
  const sigBridge = async (msg) => crypto.sign(null, Buffer.from(msg), privateKey).toString("base64");

  const setup = async (answers) => {
    // answers: {netlify: {...}, supabase: {...}} ; each may be null
    await E(`(()=>{ window.__ans=${JSON.stringify(answers)}; return 1; })()`);
    await E(`(()=>{ window.__sigB64=null; return 1; })()`);
    // a synchronous signer is impossible over CDP, so precompute the signature per (host, body) shape:
    // the body is fixed per host here, so sign it now with the nonce the page will use.
    return true;
  };

  // ---- case 1: a trial code, first activation, on the second host (the first answers unknown_token)
  const mkAns = (o) => Object.assign({ valid: true, devicesUsed: 1, deviceLimit: 100000 }, o);
  const trialAns = mkAns({ kind: "trial", plan: "trial", reason: "activated", trialStartedAt: "2026-12-12T05:29:05.837Z", trialEndsAt: "2027-01-11T05:29:05.837Z", daysLeft: 30, lease: { exp: new Date(Date.now() + 86400000).toISOString(), offlineUntil: new Date(Date.now() + 3 * 86400000).toISOString() } });
  const unknownAns = { valid: false, reason: "unknown_token" };
  // precompute signatures for the exact bodies the page will send: it deletes nonce/ts from the answer and signs
  // that plus the nonce and ts. The nonce is random per request, so the page must sign at call time; we emulate the
  // service by having the page call back into node through a blocking-free round trip is not possible, so instead
  // we run the stub inside the page with the private key handed to it.
  const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
  await E(`(()=>{
    window.__priv=${JSON.stringify(pkcs8)};
    window.__importKey=async()=>{ if(window.__k)return window.__k; const der=Uint8Array.from(atob(window.__priv),c=>c.charCodeAt(0));
      window.__k=await crypto.subtle.importKey("pkcs8",der,{name:"Ed25519"},false,["sign"]); return window.__k; };
    window.__signNow=async(msg)=>{ const k=await window.__importKey(); const s=await crypto.subtle.sign({name:"Ed25519"},k,new TextEncoder().encode(msg)); return btoa(String.fromCharCode(...new Uint8Array(s))); };
    return 1;})()`);
  await E("window.LIC.cfg.pub=" + JSON.stringify(spki) + ";1");
  const canSign = await E("typeof window.__signNow");
  ok("the page can sign with a throwaway key (test harness)", canSign === "function");

  // the page verifies with a pure-JS Ed25519 and cannot sign, so Node signs the exact answer bodies here.
  const sign = (ans, nonce, ts) => crypto.sign(null, Buffer.from(JSON.stringify(ans) + "." + nonce + "." + ts), privateKey).toString("base64");
  let nseq = 0;
  const runCheck = async (token, answers) => {
    const packed = {}, NONCE = "a1b2c3d4e5f607" + String(++nseq).padStart(2, "0"), TS = Date.now();
    for (const h of Object.keys(answers)) { if (answers[h]) packed[h] = { ans: answers[h], sig: sign(answers[h], NONCE, TS) }; }
    await E(`(()=>{ window.__pack=${JSON.stringify(packed)}; window.__nonce=${JSON.stringify(NONCE)}; window.__ts=${TS};
      window.__hits=[];
      window.fetch=async(url,opt)=>{
        const host=/netlify/.test(url)?"netlify":"supabase";
        window.__hits.push(host); (window.__trace=window.__trace||[]).push({host:host,reason:(window.__pack[host]&&window.__pack[host].ans&&window.__pack[host].ans.reason)||null,n:window.__nonce});
        const p=window.__pack[host];
        if(!p) return {status:503,ok:false,text:async()=>"",json:async()=>({}),headers:{get:()=>""}};
        const full=Object.assign({},p.ans,{nonce:window.__nonce,ts:window.__ts});
        const txt=JSON.stringify(full); window.__last={raw:txt,sig:p.sig,host:host};
        return {status:200,ok:true,text:async()=>txt,json:async()=>full,headers:{get:(h)=>h==="x-signature"?p.sig:h==="x-nonce"?window.__nonce:h==="x-ts"?String(window.__ts):""}};
      };
      return 1;})()`);
    return await E("LIC.check(" + JSON.stringify(token) + ")");
  };

  const r1 = await runCheck("TRIAL-ABC-123", { netlify: unknownAns, supabase: trialAns });
  const st1 = await E("LIC.state()"), rec1 = await E("JSON.stringify(LIC.rec())"), msg1 = await E("((document.getElementById('msg')||{}).textContent||'') + ' | ' + ((document.getElementById('licmsg')||{}).textContent||'')");
  ok("a trial code activates through the second host after unknown_token on the first (state " + st1 + ")", r1 === true && st1 === "ok");
  const R1 = rec1 ? JSON.parse(rec1) : {};
  ok("the record carries the trial term from the signed answer (kind " + R1.kind + ", daysLeft " + R1.daysLeft + ")", R1.kind === "trial" && R1.daysLeft === 30 && !!R1.trialEndsAt && !!R1.offlineUntil);
  ok("the app shows the remaining days in Arabic (" + String(msg1).slice(0, 60) + ")", /نسخة تجريبية/.test(String(msg1)) && /30/.test(String(msg1)));
  ok("the trial unlocks the drawing tools", (await E("window.__LK('LINE')")) === false);

  // ---- case 1b: a mistyped code must not take a working trial away (his rule)
  await runCheck("OTHER-CODE-999", { netlify: unknownAns, supabase: unknownAns });
  const stBad = await E("LIC.state()"), msgBad = await E("(document.getElementById('msg')||{}).textContent||''");
  ok("a wrong code keeps the working trial (" + stBad + ")", stBad === "ok");
  ok("the wrong-code line says the copy keeps working (" + String(msgBad).slice(0, 46) + ")", /الكود مش صح/.test(String(msgBad)) && /شغال زي ما هو/.test(String(msgBad)));
  ok("measuring stays open after a wrong code", (await E("window.__LK('DIST')")) === false);
  ok("drawing stays open after a wrong code", (await E("window.__LK('LINE')")) === false);
  ok("the record was not touched by the wrong code", (await E("String(LIC.rec().ok)")) === "1" && (await E("String(LIC.rec().token)")) === "TRIAL-ABC-123");

  // ---- case 2: a later open, twelve days left
  const later = mkAns({ kind: "trial", plan: "trial", reason: "known_device", trialStartedAt: "2026-12-12T05:29:05.837Z", trialEndsAt: new Date(Date.now() + 12 * 86400000).toISOString(), daysLeft: 12, lease: { exp: new Date(Date.now() + 86400000).toISOString(), offlineUntil: new Date(Date.now() + 3 * 86400000).toISOString() } });
  await runCheck("TRIAL-ABC-123", { netlify: later, supabase: later });
  const msg2 = await E("((document.getElementById('msg')||{}).textContent||'') + ' | ' + ((document.getElementById('licmsg')||{}).textContent||'')");
  ok("a later open shows the days the service sent (" + String(msg2).slice(0, 60) + ")", /12/.test(String(msg2)) && /نسخة تجريبية/.test(String(msg2)));

  // ---- case 2b: no network at all never locks the copy (his rule: «لا ما يقفلش»)
  await E(`(()=>{ window.fetch=async()=>{ throw new TypeError("Failed to fetch"); }; return 1; })()`);
  const rOff = await E("licCheck('TRIAL-ABC-123')");
  const stOff = await E("LIC.state()"), msgOff = await E("(document.getElementById('msg')||{}).textContent||''");
  ok("with no network the app keeps working (state " + stOff + ")", rOff === true && stOff === "offline");
  ok("the offline line says it keeps working (" + String(msgOff).slice(0, 40) + ")", /آخر تحقق/.test(String(msgOff)));
  ok("drawing stays open with no network", (await E("window.__LK('LINE')")) === false);

  // ---- case 2c: the device counter ends the month on its own, even if the service would still say yes
  const counterOver = mkAns({ kind: "trial", plan: "trial", reason: "known_device", trialStartedAt: new Date(Date.now() - 31 * 86400000).toISOString(), trialEndsAt: new Date(Date.now() - 86400000).toISOString(), daysLeft: 0, lease: { exp: new Date(Date.now() + 86400000).toISOString(), offlineUntil: new Date(Date.now() + 3 * 86400000).toISOString() } });
  await runCheck("TRIAL-ABC-123", { netlify: counterOver, supabase: counterOver });
  const lkCounter = await E("window.__LK('LINE')"), msgCounter = await E("(document.getElementById('msg')||{}).textContent||''");
  /* his decision (13/12): an ended trial never closes drawing. It closes the three Pro groups only. */
  const lkPro = await E("window.__LK('VOL')");
  ok("the device counter ends the month on its own and only the Pro groups close (LINE " + lkCounter + ", VOL " + lkPro + ")", lkCounter === false && lkPro === true);
  ok("and the app says the trial ended", /التجربة خلصت/.test(String(msgCounter)));

  // ---- case 3: the term is over: it locks like the trial edition and says so
  const over = { valid: false, reason: "trial_expired", trialEndsAt: "2026-12-12T05:29:05.837Z", daysLeft: 0 };
  await runCheck("TRIAL-ABC-123", { netlify: over, supabase: over });
  await sleep(300); /* licShow defers the gate overlay to an idle callback */
  const st3 = await E("LIC.state()"), msg3 = await E("((document.getElementById('msg')||{}).textContent||'') + ' | ' + ((document.getElementById('licp')||{}).innerText||'')");
  const lkDraw = await E("window.__LK('LINE')"), lkDist = await E("window.__LK('DIST')"), lkFit = await E("window.__LK('fit')");
  ok("an expired trial is refused (" + st3 + ")", st3 === "none");
  ok("the app says the trial has ended (" + String(msg3).slice(0, 50) + ")", /التجربة خلصت/.test(String(msg3)));
  const lkVol2 = await E("window.__LK('VOL')"), lkV3d = await E("window.__LK('v3d')");
  ok("an expired trial keeps drawing and measuring open and closes the Pro groups (LINE " + lkDraw + ", DIST " + lkDist + ", fit " + lkFit + ", VOL " + lkVol2 + ", 3D " + lkV3d + ")", lkDraw === false && lkDist === false && lkFit === false && lkVol2 === true && lkV3d === true);

  // ---- case 4: the device already had its month
  const used = { valid: false, reason: "trial_already_used", trialStartedAt: "2026-11-01T00:00:00.000Z", trialEndsAt: "2026-12-01T00:00:00.000Z", daysLeft: 0 };
  await runCheck("TRIAL-ABC-123", { netlify: used, supabase: used });
  const msg4 = await E("((document.getElementById('msg')||{}).textContent||'') + ' | ' + ((document.getElementById('licmsg')||{}).textContent||'')");
  ok("a device that already had its month is told so (" + String(msg4).slice(0, 50) + ")", /اتعملت/.test(String(msg4)));

  ok("no page errors", errs.length === 0);
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
