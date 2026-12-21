// 0.31.228: renders the icon sheet Fakhri reviews. The sections come from cad/icon-sections.json, which is the approved
// grouping - the sheet, the side menu and anything added later all read that one list, so a second grouping cannot appear.
// Run from cad/:  node tools/icon-sheet.js /downloads/icon-sheet.png
const { spawn } = require("child_process"); const fs = require("fs"); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 35700 + (process.pid % 200); const OUT = process.argv[2] || "/downloads/icon-sheet-0.31.226.png";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port="+PORT,"--user-data-dir=/tmp/sh2_"+Date.now(),"about:blank"], { stdio: "ignore" });
  let ws; for (let i=0;i<60;i++){ try { const t = await (await fetch("http://127.0.0.1:"+PORT+"/json")).json(); const pg=t.find(x=>x.type==="page"); if(pg){ws=new WebSocket(pg.webSocketDebuggerUrl);break;} } catch(e){} await sleep(200); }
  await new Promise(r => ws.onopen = r); let id=0; const pend={};
  ws.onmessage = m => { const d=JSON.parse(m.data); if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];} };
  const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}));});
  const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result; if(r.exceptionDetails){console.log('EXC', (r.exceptionDetails.exception&&r.exceptionDetails.exception.description||'').slice(0,300)); return 900;} return r.result?r.result.value:900;};
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride",{width:430,height:900,deviceScaleFactor:2,mobile:true});
  await send("Page.addScriptToEvaluateOnNewDocument",{source:"try{localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');}catch(e){}"});
  await send("Page.navigate",{url:"file://"+process.cwd()+"/cad.html"}); await sleep(2800);
  await E("setLang('ar');1"); await sleep(200);
  await E(`(()=>{document.querySelectorAll('div').forEach(d=>{if((d.textContent||'').includes('اسحب من الحافة')||(d.textContent||'').includes('خانة الأوامر'))d.remove()});return 1})()`);
  const H = await E(`(()=>{
    const G_APPROVED = ${JSON.stringify(require("./../icon-sections.json").sections.map(s => [s.title, s.tools]))};
  const G = [
      ["رسم", ["LINE","PLINE","RECTANG","CIRCLE","ARC","ELLIPSE","POLYGON","HATCH","WALL","TEXT","cDraw"]],
      ["تعديل", ["MOVE","COPY","ROTATE","MIRROR","OFFSET","TRIM","EXTEND","FILLET","CHAMFER","MATCHPROP","STRETCH","BREAK","LENGTHEN","ALIGN","erase","join","array","POLARRAY","PATHARRAY","explode"]],
      ["قياس وأبعاد", ["DIST","AREA","AREAPTS","MEASRAD","MEASDIA","MEASOBJ","VOL","DIM","DIMLIN","DIMFREE","DIMRAD","DIMDIA","dimall","dimtext","dimstyle","leveldiff"]],
      ["التقاط", ["snap","sn_snap","sn_end","sn_mid","sn_cen","sn_int","sn_qua","sn_per","sn_tan","sn_ext","sn_nea","sn_ortho","sn_polar"]],
      ["مشروع", ["wizard","design","defproj","bld","planchat","proj","rooms","room","levels","zones"]],
      ["كميات وحصر", ["takeoff","wallqty","boq","qtytable","rebar","formwork","stake","survey","sheets","report","handover","mats","furnlib","trades","trade"]],
      ["ملفات ومشاركة", ["open","save","savedwg","savedfiles","sharedxf","expkg","pdfimport","convert","plot","plotwin","pnote","photo","voice","tasks","print"]],
      ["شاشات وأدوات", ["settings","guide","about","profile","sign","lisp","fit","layers","props","levels","cView","cMod","cAnn","more","eng","chev","boxsel","selbylayer","zoom","zoomout","explain","design","dimstyle","array","hatch"]]
    ];
    const w=document.createElement('div'); w.id='sheet';
    w.style.cssText='position:absolute;top:0;left:0;right:0;z-index:99999;background:#0d0f12;color:#e8eef5;padding:8px;font:11px system-ui';
    const seen=new Set();
    G_APPROVED.concat([["أخرى", Object.keys(ICO)]]).forEach(([title,keys])=>{
      const use=keys.filter(k=>ICO[k]&&!seen.has(k)); if(!use.length) return; use.forEach(k=>seen.add(k));
      const hd=document.createElement('div'); hd.textContent=title;
      hd.style.cssText='margin:10px 2px 4px;font-weight:800;color:#2fe0b8;font-size:13px;border-bottom:1px solid #232a31;padding-bottom:3px'; w.appendChild(hd);
      const grid=document.createElement('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(5,1fr);gap:4px';
      use.forEach(k=>{ const c=document.createElement('div');
        c.style.cssText='border:1px solid #232a31;border-radius:8px;padding:5px 2px;text-align:center;overflow:hidden';
        const ar=(()=>{try{return String(t(k))}catch(e){return ''}})();
        c.innerHTML='<div style="color:#2fe0b8;height:30px">'+svgI(k,26)+'</div>'
          +'<div style="margin-top:3px;font-weight:700;font-size:10px;line-height:1.15">'+ar+'</div>'
          +'<div style="opacity:.55;font-size:7.5px;direction:ltr;margin-top:1px">'+k+'</div>';
        grid.appendChild(c); });
      w.appendChild(grid);
    });
    const rest=[];if(false){ const hd=document.createElement('div'); hd.textContent='أخرى'; hd.style.cssText='margin:10px 2px 4px;font-weight:800;color:#2fe0b8;font-size:13px;border-bottom:1px solid #232a31;padding-bottom:3px'; w.appendChild(hd);
      const grid=document.createElement('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(5,1fr);gap:4px';
      rest.forEach(k=>{ const c=document.createElement('div'); c.style.cssText='border:1px solid #232a31;border-radius:8px;padding:5px 2px;text-align:center;overflow:hidden';
        const ar=(()=>{try{return String(t(k))}catch(e){return ''}})();
        c.innerHTML='<div style="color:#2fe0b8;height:30px">'+svgI(k,26)+'</div><div style="margin-top:3px;font-weight:700;font-size:10px;line-height:1.15">'+ar+'</div><div style="opacity:.55;font-size:7.5px;direction:ltr">'+k+'</div>';
        grid.appendChild(c); }); w.appendChild(grid); }
    document.body.appendChild(w); return w.scrollHeight+16;
  })()`);
  await sleep(400);
  await send("Emulation.setDeviceMetricsOverride",{width:430,height:H,deviceScaleFactor:2,mobile:true}); await sleep(300);
  const sh = await send("Page.captureScreenshot",{format:"png"});
  fs.writeFileSync(OUT, Buffer.from(sh.result.data,"base64"));
  console.log('sheet', OUT, 'height', H);
  await send("Browser.close").catch(()=>{}); ch.kill(); process.exit(0);
})();
