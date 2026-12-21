/* 0.31.277 (the parent's rule): a licence code that carries a field this build has never heard of must still
   verify. `lid` is being added, signed last. The parser reads the keys it needs and ignores the rest - and it
   must never rebuild the payload, because the signature is over the payload text exactly as it arrived. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proflic_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const REAL = [["trial", "OSA1.eyJ2IjoxLCJkZXYiOiIwMTIzNDU2Nzg5QUJDREVGMDEyMzQ1Njc4OUFCQ0RFRiIsImtpbmQiOiJ0cmlhbCIsImNyZWF0b3IiOiJtb3N0YWZhIiwiZXhwIjoiMjAyNy0wMS0xNSIsImlhdCI6MTc5NzQzNjUxNX0.96BmZIlfEXiwoe-Rd80ZjsQAiedDTEd9Z__gXdVQibN6fxJhHZgjAqRj0wJsdF_lzz7MjyxVkU3U-1KfqaaXCw", "0123456789ABCDEF0123456789ABCDEF"], ["creator", "OSA1.eyJ2IjoxLCJkZXYiOiJBQUJCQ0NEREVFRkYwMDExMjIzMzQ0NTU2Njc3ODg5OSIsImtpbmQiOiJjcmVhdG9yIiwiY3JlYXRvciI6Im1vc3RhZmEiLCJleHAiOiIyMDI3LTEyLTE3IiwiaWF0IjoxNzk3NDM2NDkwfQ.jsXDXSJ4u8Cld9Kvy9k9Tkkz_B1P5XxrrzV86-G3r32kr0FPU0kHUE49PH_Bep3OZF2OaEVvgqkPKXEoveriCg", "AABBCCDDEEFF00112233445566778899"], ["paid", "OSA1.eyJ2IjoxLCJkZXYiOiJGRUVERkFDRTEyMzQ1Njc4RkVFREZBQ0UxMjM0NTY3OCIsImtpbmQiOiJwYWlkIiwiZXhwIjoiMjAyNy0wMS0xNSIsImlhdCI6MTc5NzQzNjY1NX0.Th1sjMuTYC1hjvWrO_-9io67OzNr4hZ9Tud1qBpZNo_3SdPj0nUbYzmDJSdTX9RlgN5YN2MdVdpGlGaJgh1IDw", "FEEDFACE12345678FEEDFACE12345678"]];
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21064", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21064/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: URL }); await sleep(2400);
  const now = Date.now();

  // 1) the real signed codes still verify (no regression)
  for (const [name, code, dev] of REAL) {
    const r = await E("OSA_ACT.verify(" + JSON.stringify(code) + "," + JSON.stringify(dev) + "," + now + ").then(r=>JSON.stringify(r))");
    ok("the real " + name + " code still verifies: " + r, /"ok":true/.test(String(r)));
  }

  // 2) adding a field without re-signing must break the signature, never be quietly rebuilt
  const paid = REAL.find(x => x[0] === "paid");
  const tampered = await E(`(()=>{ const p=${JSON.stringify(paid[1])}.split('.'); const j=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/'))); j.lid='0011223344556677';
    const b=btoa(JSON.stringify(j)).replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,''); return 'OSA1.'+b+'.'+p[2]; })()`);
  const t = await E("OSA_ACT.verify(" + JSON.stringify(tampered) + "," + JSON.stringify(paid[2]) + "," + now + ").then(r=>JSON.stringify(r))");
  ok("a payload edited after signing fails the signature (" + t + ")", /"reason":"sig"/.test(String(t)));

  // 3) with the signature accepted, an unknown extra key must not stop the parse
  await E("window.__realVerify = OSA_ED.verifyAsync; OSA_ED.verifyAsync = async () => true; 1");
  const mk = o => E(`(()=>{ const b=btoa(JSON.stringify(${JSON.stringify(o)})).replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,''); return 'OSA1.'+b+'.AAAA'; })()`);
  const dev = "0123456789ABCDEF0123456789ABCDEF";
  const base = { v: 1, dev: dev, kind: "paid", exp: "2099-12-31", iat: 1765900000 };
  const cases = [
    ["baseline with no lid", base],
    ["lid signed last, as the host will send it", Object.assign({}, base, { lid: "0011223344556677" })],
    ["an entirely unknown key", Object.assign({}, base, { zzz: 1, another: { deep: true } })],
    ["keys in a different order", { lid: "0011223344556677", iat: 1765900000, exp: "2099-12-31", kind: "paid", dev: dev, v: 1 }],
    ["lid plus a creator", Object.assign({}, base, { kind: "creator", creator: "mostafa", lid: "aabbccddeeff0011" })]
  ];
  for (const [label, obj] of cases) {
    const code = await mk(obj);
    const r = await E("OSA_ACT.verify(" + JSON.stringify(code) + "," + JSON.stringify(dev) + "," + now + ").then(r=>JSON.stringify(r))");
    ok(label + " verifies: " + r, /"ok":true/.test(String(r)));
  }
  // 4) ignoring unknown keys must not mean ignoring required ones
  const missing = await mk({ v: 1, dev: dev, exp: "2099-12-31", iat: 1 });
  const m1 = await E("OSA_ACT.verify(" + JSON.stringify(missing) + "," + JSON.stringify(dev) + "," + now + ").then(r=>JSON.stringify(r))");
  ok("a payload with no kind is still rejected (" + m1 + ")", /"reason":"kind"/.test(String(m1)));
  const noDev = await mk({ v: 1, kind: "paid", exp: "2099-12-31", iat: 1 });
  const m2 = await E("OSA_ACT.verify(" + JSON.stringify(noDev) + "," + JSON.stringify(dev) + "," + now + ").then(r=>JSON.stringify(r))");
  ok("a payload with no device is still rejected (" + m2 + ")", /"reason":"device_required"/.test(String(m2)));
  // 5) lid is not displayed or used: the result object does not pretend to carry it
  const withLid = await mk(Object.assign({}, base, { lid: "0011223344556677" }));
  const r5 = await E("OSA_ACT.verify(" + JSON.stringify(withLid) + "," + JSON.stringify(dev) + "," + now + ").then(r=>JSON.stringify(Object.keys(r)))");
  ok("lid is ignored, not surfaced as a licence field: " + r5, !/lid/.test(String(r5)));
  await E("OSA_ED.verifyAsync = window.__realVerify; 1");
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
