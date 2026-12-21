/* The store+ack chain, driven by the page's own licVerifyCode/licReqActivate. The wire is stubbed for /api/keys
   and /ack only (the real worker never issues a code for this throwaway browser's device), and the code is signed
   with a throwaway Ed25519 key that the stubbed key service names. Everything after the wire is the shipped code:
   the kid lookup, the signature over the payload text, the device match, the store, the ack call. */
const { spawn } = require("child_process"), fs = require("fs"), crypto = require("crypto");
const PROF = "/tmp/profgs_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const b64u = b => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
(async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "jwk" }).x;            // 32-byte raw key, base64url
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21066", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21066/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');
    localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_lang','ar');
    window.__KEYS_MODE = 'mine'; window.__ACKS = [];
    const real = window.fetch.bind(window);
    window.fetch = async (u, o) => {
      const s = String(u);
      if (s.indexOf('/api/keys') >= 0) {
        const pub = window.__KEYS_MODE === 'mine' ? ${JSON.stringify(raw)} : '2KjbfD1E3VRiq1KKwDa9K7sL0Ue6Lg1iLK5FzScchgs';
        return new Response(JSON.stringify({ ok:true, keys:[{ kid:'kt', pubkey: pub }] }), { status:200 });
      }
      if (s.indexOf('/ack') >= 0) { window.__ACKS.push(String((o&&o.headers&&(o.headers['x-request-secret']||o.headers['X-Request-Secret']))||'')); return new Response('{"ok":true,"collected":true}',{status:200}); }
      return real(u, o);
    };` });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2800);
  const dev = await E("licDevPlain()");
  ok("the page has a device code to bind the code to: " + dev, /^[0-9A-Z]{12}$/.test(String(dev)));
  const payload = { v: 1, kid: "kt", dev: String(dev), kind: "trial", exp: "2027-01-15", iat: Math.floor(Date.now() / 1000), lid: "0123456789abcdef" };
  const body = b64u(JSON.stringify(payload));
  const sig = b64u(crypto.sign(null, Buffer.from(body, "utf8"), privateKey));
  const code = "OSA1." + body + "." + sig;
  const secret = "a".repeat(64);
  const r1 = await E(`(async()=>{ localStorage.setItem('osacad_req_v1', JSON.stringify({id:'testreq000000001', secret:'${secret}', at:Date.now()}));
    const done = await licReqActivate(${JSON.stringify({ code: code, kind: 'trial', days: 30 })});
    const act = JSON.parse(localStorage.getItem('osacad_act')||'null');
    return JSON.stringify({done:done, kind:act&&act.kind, exp:act&&act.exp, lid:act&&act.lid, acks:window.__ACKS.length, secretOk: window.__ACKS[0]==='${secret}'}); })()`);
  ok("the page verifies the code, stores kind/expiry/lid and acks with the request secret: " + r1, /"done":true/.test(String(r1)) && /"kind":"trial"/.test(String(r1)) && /"exp":"2027-01-15"/.test(String(r1)) && /"lid":"0123456789abcdef"/.test(String(r1)) && /"acks":1/.test(String(r1)) && /"secretOk":true/.test(String(r1)));
  // the same code against the real service key must not verify: the kid lookup is real, not "any key will do"
  const r2 = await E(`(async()=>{ window.__KEYS_MODE='server'; localStorage.removeItem('osacad_act'); const done = await licReqActivate(${JSON.stringify({ code: code, kind: 'trial', days: 30 })}); const act = localStorage.getItem('osacad_act'); return JSON.stringify({done:done, stored: !!act}); })()`);
  ok("the same code is refused when the key service names the real key: " + r2, /"done":false/.test(String(r2)) && /"stored":false/.test(String(r2)));
  // an expired code never activates
  const pay2 = { ...payload, exp: "2020-01-01" };
  const b2 = b64u(JSON.stringify(pay2)), s2 = b64u(crypto.sign(null, Buffer.from(b2, "utf8"), privateKey));
  const r3 = await E(`(async()=>{ window.__KEYS_MODE='mine'; const done = await licReqActivate(${JSON.stringify({ code: "OSA1." + b2 + "." + s2, kind: 'trial', days: 30 })}); return JSON.stringify({done:done, stored: !!localStorage.getItem('osacad_act')}); })()`);
  ok("an expired code is refused and nothing is stored: " + r3, /"done":false/.test(String(r3)) && /"stored":false/.test(String(r3)));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
