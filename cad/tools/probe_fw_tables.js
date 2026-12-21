/* 0.31.354: SHUTTER carries the manufacturer formwork tables (FWT) and reads them by lookup.
   Fails on 0.31.353: SHF:FW_* are unbound there and SHFINFO still says there is no manufacturer data.
   The expected numbers are read from the delivered formwork-tables.json, not typed into this probe. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_fw_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
const DATA = process.env.FWDATA || (__dirname + "/formwork-tables.json");
(async () => {
  const T = JSON.parse(fs.readFileSync(DATA, "utf8")).tables;
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21041", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21041/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 90000);

  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3400);
  const run = async src => E(`(async()=>{ try { const r = OSALISP.run(${JSON.stringify(src)}); if (r && r.then) await r; return 'ok'; } catch(e) { return 'ERR '+e.message } })()`);
  await E("(function(){ try { shutEnsureLoaded(); return 1 } catch(e){ return 'ERR '+e.message } })()"); await sleep(700);
  const log = () => E("(function(){ try { return String(lispLog.join('')); } catch(e){ return ''; } })()");
  const clearLog = () => E("(function(){ try { lispLog.length=0; return 1 } catch(e){ return 0; } })()");
  const say = async src => { await clearLog(); const r = await run(src); await sleep(120); return { r: r, out: await log() }; };
  const val = async src => { const s = await say(`(princ (strcat "\\n<<V>>" ${src} "\\n<<E>>"))`); const m = /<<V>>([\s\S]*?)<<E>>/.exec(s.out); return m ? m[1].trim() : "NONE(" + s.r + ":" + s.out.slice(0, 120) + ")"; };

  ok("the tables are loaded into the LISP (Dokaflex 20 secondary-beam rows: " + (await val("(itoa (length SHF:FW_DK20_C))")) + ")", (await val("(itoa (length SHF:FW_DK20_C))")) === String(T.dokaflex20_max_secondary_beam_spacing.length));
  ok("primary-beam rows " + (await val("(itoa (length SHF:FW_DK20_B))")) + " and prop rows " + (await val("(itoa (length SHF:FW_DK20_A))")) + " match the data file",
    (await val("(itoa (length SHF:FW_DK20_B))")) === String(T.dokaflex20_primary_beam_spacing.length) && (await val("(itoa (length SHF:FW_DK20_A))")) === String(T.dokaflex20_prop_spacing.length));

  /* a case that is in all three tables: 18 cm, 3-SO 21mm, l/500 */
  const cExp = T.dokaflex20_max_secondary_beam_spacing.find(r => r.slab_thickness_cm === 18 && r.sheeting === "3-SO 21mm" && r.deflection_limit === "l/500").max_secondary_beam_spacing_c_m;
  /* the onerous side is a smaller slab thickness and a wider spacing, so: thickness <= chosen, spacing >= chosen */
  const bRow = T.dokaflex20_primary_beam_spacing.filter(r => r.slab_thickness_cm === 18 && r.secondary_beam_spacing_c_m >= cExp).sort((x, y) => x.secondary_beam_spacing_c_m - y.secondary_beam_spacing_c_m)[0];
  const aRow = T.dokaflex20_prop_spacing.filter(r => r.slab_thickness_cm === 18 && r.primary_beam_spacing_b_m >= bRow.max_primary_beam_spacing_b_m).sort((x, y) => x.primary_beam_spacing_b_m - y.primary_beam_spacing_b_m)[0];
  const got = await val('(progn (setq __r (shf:fw-calc 1.0 18.0 "3-SO 21mm" "l/500")) (if __r (strcat (rtos (car __r) 2 3) "|" (rtos (cadr __r) 2 3) "|" (rtos (nth 2 __r) 2 3)) "nil"))');
  const want = [cExp, bRow.max_primary_beam_spacing_b_m, aRow.max_prop_spacing_a_m].map(v => v.toFixed(3)).join("|");
  ok("the three spacings match the manufacturer table (" + got + " vs " + want + ")", got === want);

  /* a thickness that is not in the secondary table takes the next smaller row, and says which */
  const got20 = await val('(progn (setq __r (shf:fw-calc 1.0 20.0 "3-SO 21mm" "l/500")) (if __r (strcat (rtos (car __r) 2 3) "|" (rtos (car (nth 3 __r)) 2 0)) "nil"))');
  ok("20 cm is answered from the 18 cm row, not interpolated (" + got20 + ")", got20 === "0.667|18");

  /* nothing in the table: refuse, do not invent */
  const gotLow = await val('(progn (setq __r (shf:fw-calc 1.0 5.0 "3-SO 21mm" "l/500")) (if __r "GOT" "nil"))');
  ok("a slab thinner than every tabulated row is refused (" + gotLow + ")", gotLow === "nil");

  /* the TRIO evenness column is a line name, never a pressure */
  const trioP = await val('(progn (setq r (car SHF:FW_TRIO_P)) (strcat (rtos (nth 2 r) 2 1) "|" (nth 3 r)))');
  ok("TRIO row 1: pressure 67.5 kN/m2 beside evenness \"line 7\", the two kept apart (" + trioP + ")", trioP === "67.5|line 7");
  const trioCount = await val("(itoa (length SHF:FW_TRIO_P))");
  ok("all seven TRIO pressure rows are present (" + trioCount + ")", trioCount === String(T.peri_trio_fresh_concrete_pressure.length));

  /* SHFINFO now names the manufacturer documents and carries the warning */
  const info = await say("(c:SHFINFO)");
  ok("SHFINFO prints the Doka document number and the PERI editions", /999776002/.test(info.out) && /Edition 01 \| 2017/.test(info.out));
  ok("SHFINFO says the spacings are maximum permitted and a procurement estimate", /حد أقصى مسموح/.test(info.out) && /تقدير شراء/.test(info.out));
  ok("SHFINFO no longer claims there is no manufacturer data", !/مفيش داتا مصنع متحققة/.test(info.out));

  /* the line the message element will hold: numbers first, caveat last, short enough to be read */
  const line = await val('(shf:fw-line (shf:fw-calc 1.0 18.0 "3-SO 21mm" "l/500"))');
  ok("the one-line summary puts the numbers first and the caveat last (" + line + ")", /^c=0\.667 · b=2\.800 · a=1\.070/.test(line) && /مش تصميم$/.test(line) && line.length <= 140);
  const ref = await val('(shf:fw-refuse 5.0)');
  ok("the refusal line says it refuses and does not print a number (" + ref + ")", /مرفوض/.test(ref) && !/c=|b=|a=/.test(ref) && ref.length <= 160);

  const cmds = await E("(function(){ try { const s=['SHSH','SHFW','SHDEMO','SHFINFO','SHFTAB']; return s.filter(function(c){ return OSALISP.commandTable && OSALISP.commandTable.has && OSALISP.commandTable.has(c); }).join(','); } catch(e){ return 'ERR '+e.message } })()");
  ok("the existing commands still exist and SHFTAB is new (" + cmds + ")", cmds === "SHSH,SHFW,SHDEMO,SHFINFO,SHFTAB");

  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
