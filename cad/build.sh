#!/bin/sh
python3 -c "s=open('index.src.html',encoding='utf8').read();af=open('arfont.js',encoding='utf8').read()+'\n'+open('pdfar.js',encoding='utf8').read();c=open('cadcore.js',encoding='utf8').read();gm=open('geomod.js',encoding='utf8').read();gs=open('geomsg.js',encoding='utf8').read();le=open('lisp_engine.js',encoding='utf8').read();lb=open('lisp_builtins.js',encoding='utf8').read();lv=open('lisp_vl.js',encoding='utf8').read();lva=open('lisp_vla.js',encoding='utf8').read();lha=open('lisp_host_app.js',encoding='utf8').read();e=open('../app/engine.js',encoding='utf8').read()+'\n'+open('villa_plan.js',encoding='utf8').read()+'\n'+open('planrooms.js',encoding='utf8').read();rb=open('rebar.js',encoding='utf8').read();fw=open('formwork.js',encoding='utf8').read();tr=open('trades.js',encoding='utf8').read()+'\n'+open('projinputs.js',encoding='utf8').read()+'\n'+open('struct.js',encoding='utf8').read();tu=open('trades_ui.js',encoding='utf8').read();sp=open('spline.js',encoding='utf8').read();sg=open('splineguard.js',encoding='utf8').read();ht=open('hatch.js',encoding='utf8').read();ms=open('mason.js',encoding='utf8').read()+'\n'+open('electric.js',encoding='utf8').read()+'\\n'+open('gridvol.js',encoding='utf8').read();dw=open('dwgimport.js',encoding='utf8').read()+'\n'+open('acadts.js',encoding='utf8').read();lp=open('lisp.js',encoding='utf8').read();s=s.replace('/*VALUES_SRC*/null',__import__('json').dumps(__import__('json').load(open('values_table.json',encoding='utf8')),ensure_ascii=False)).replace('/*VALUES_MODULE*/',open('values.js',encoding='utf8').read().replace('</script','<\\/script'))
open('cad.html','w',encoding='utf8').write(s.replace('/*PLANGEN_SRC*/',open('plangen.js',encoding='utf8').read()).replace('/*PLANCHAT_SRC*/',open('planchat.js',encoding='utf8').read()).replace('/*TAKEOFF*/',open('takeoff.js',encoding='utf8').read().replace('</script','<\\/script')).replace('/*DALLSAMPLE_SRC*/',__import__('json').dumps(open('dall_sample.lsp',encoding='utf8').read())).replace('/*SCAF_SRC*/null',__import__('json').dumps(open('builtin_scaf.lsp',encoding='utf8').read())).replace('/*SHUT_SRC*/null',__import__('json').dumps(open('builtin_shut.lsp',encoding='utf8').read())).replace('/*FWT_SRC*/null',__import__('json').dumps(open('builtin_fwt.lsp',encoding='utf8').read())).replace('/*VOLCALC*/',open('volcalc.js',encoding='utf8').read().replace('</script','<\\/script')).replace('/*DEFPROJ*/',open('defproj.state.json',encoding='utf8').read()).replace('/*CORE*/',af+gm+gs+c).replace('/*DXFVER*/',open('dxfver.js',encoding='utf8').read().replace('</script','<\\/script')).replace('/*ENGINE*/',e).replace('/*REBAR*/',rb).replace('/*FORMWORK*/',fw).replace('/*TRADES*/',tr).replace('/*TRADESUI*/',tu).replace('/*ASSIST*/',open('assistant.js',encoding='utf8').read()).replace('/*AIKEY*/',open('aikey.js',encoding='utf8').read()).replace('/*AIBRIEF*/',open('aibrief.js',encoding='utf8').read()).replace('/*AIFILE*/',open('aifile.js',encoding='utf8').read()).replace('/*AICHAT*/',open('aichat.js',encoding='utf8').read()).replace('/*LISP*/',lp).replace('/*DWGEXP*/',open('dwgexport.js',encoding='utf8').read()).replace('/*PDFIMPORT*/',open('pdfimport.js',encoding='utf8').read()).replace('/*POINTTEXT*/',open('pointparse.js',encoding='utf8').read()).replace('/*TINSRC*/',open('tin.js',encoding='utf8').read().replace('</script','<\\/script')).replace('/*SURVEY*/',open('points.js',encoding='utf8').read()+'\n'+open('tin.js',encoding='utf8').read()+'\n'+open('surveyui.js',encoding='utf8').read()+'\n'+open('sdr.js',encoding='utf8').read()+'\n'+open('tablet.js',encoding='utf8').read()+'\n'+open('coach.js',encoding='utf8').read()).replace('/*DXFCHECK*/',open('dxfcheck.js',encoding='utf8').read()+'\n;(function(){try{window.DxfCheckText=window.DxfCheck}catch(e){}})();\n'+open('dxfchk2.js',encoding='utf8').read()+'\n'+open('osacheck.js',encoding='utf8').read()).replace('/*SKETCH*/',open('poly.js',encoding='utf8').read()+'\n'+open('sketch.js',encoding='utf8').read()).replace('/*SPLINE*/',sp+'\n'+sg+'\n'+ht+'\n'+ms+'\n'+dw).replace('/*VIEW3D*/',open('view3d.js',encoding='utf8').read()).replace('/*REVIEWER*/',open('reviewer.js',encoding='utf8').read().replace('</script','<\\/script')).replace('/*FEEDBACK*/',open('feedback.js',encoding='utf8').read()).replace('/*LISPENGINE*/',le+'\n'+lb+'\n'+lv+'\n'+lva+'\n'+lha+'\n'+open('lispcore.js',encoding='utf8').read()))"
python3 - <<'PY'
p='cad.html'
s=open(p,encoding='utf8').read()
for ph,f in [('/*PDFJS_SRC*/','pdfjs.min.mjs'),('/*PDFJS_WORKER_SRC*/','pdfjs.worker.min.mjs'),('/*PDFCONV_CORE*/','pdfconv_core.mjs')]:
    s=s.replace(ph, open(f,encoding='utf8').read().replace('</script','<\\/script'))
open(p,'w',encoding='utf8').write(s)
PY
python3 - <<'PY'
p='cad.html'
s=open(p,encoding='utf8').read()
s=s.replace('/*OSA_CORE*/', open('cadcore.js',encoding='utf8').read().replace('</script','<\\/script'))
open(p,'w',encoding='utf8').write(s)
PY

# 0.31.421: the page used to carry a hand-written OSACAD_VER ("0.31.408" long after the build had moved on), and the
# state call sends that name next to the bridge's real versionCode - which is how a device reported 0.31.408 with 450.
# The build writes the real pair into the page from the Android build file, so both fields come from one place.
python3 - <<'PYVER'
import re, io
try:
    g = open('../android/app/build.gradle', encoding='utf8').read()
    vn = re.search(r"versionName\s+'([^']+)'", g).group(1)
    vc = re.search(r"versionCode\s+(\d+)", g).group(1)
    s = open('cad.html', encoding='utf8').read()
    s2 = re.sub(r'window\.OSACAD_VER\s*=\s*"[^"]*"', 'window.OSACAD_VER = "%s"' % vn, s, count=1)
    s2 = re.sub(r'window\.OSACAD_VC\s*=\s*[0-9]+', 'window.OSACAD_VC = %s' % vc, s2, count=1)
    open('cad.html', 'w', encoding='utf8').write(s2)
    print('version stamped into the page: %s / %s' % (vn, vc))
except Exception as e:
    print('version stamp skipped:', e)
PYVER

# 0.31.415: the Android package reads its page from android/app/src/main/assets/cad.html, a copy. That copy was refreshed
# by hand and was missed once, so a signed package shipped an old page. Every page build now refreshes it here.
if [ -d ../android/app/src/main/assets ]; then cp cad.html ../android/app/src/main/assets/cad.html; echo "asset: android/app/src/main/assets/cad.html refreshed"; fi

# 0.31.487: the command-tree check runs on every build. A node with no target, or an offered button that resolves to
# nothing or to another entry's handler, fails the build here instead of reaching his phone. NOCHECK=1 skips it.
if [ "$NOCHECK" != "1" ] && command -v google-chrome >/dev/null 2>&1; then
  node check-tree.js cad.html || { echo "TREE CHECK FAILED - page built but not accepted"; exit 1; }
fi

# 0.31.494: the two LISP suites run on every build. lisp_tree_test.js drives lisp.js (the interpreter the app is wired
# to); lisp_engine_test.js drives the standalone engine. Either one printing a failure stops the build.
python3 - <<'PYLISP'
import subprocess, sys
for f in ("lisp_tree_test.js", "lisp_engine_test.js"):
    r = subprocess.run(["node", f], capture_output=True, text=True)
    last = [l for l in (r.stdout or "").strip().splitlines() if l.startswith("RESULT")]
    line = last[-1] if last else "no RESULT line"
    print("  %-22s %s" % (f, line))
    if r.returncode != 0 or "fail=0" not in line:
        print("LISP SUITE FAILED - not shipping"); sys.exit(1)
PYLISP
if [ $? -ne 0 ]; then exit 1; fi

# 0.31.494: the OFFSET geometry suite runs against THIS tree's own geomod.js and cadcore.js. The extract is regenerated
# from the tree on every build (cad/mk-offset-extract.py), so the suite can never test a copy that has drifted.
python3 mk-offset-extract.py /tmp/osacad-offset-extract.js >/dev/null || { echo "OFFSET EXTRACT FAILED"; exit 1; }
OFF=$(node offsetat_test.js /tmp/osacad-offset-extract.js 2>&1 | tail -1)
echo "  offsetat_test.js       $OFF"
case "$OFF" in *"fail=0"*) ;; *) echo "OFFSET GEOMETRY SUITE FAILED - not shipping"; exit 1;; esac

# 0.31.501: the design-flow source suite runs on every build. Its needles point at this build's own symbols (BLDGEN.pinFloors,
# autosaveReadbacks + the accept expression) and its assertions are the outside reviewer's, plus the mutation cases.
node --test test/design-flow.source.test.js > /tmp/osacad-flow-test.log 2>&1 || { grep -E "^(not ok) |# (tests|pass|fail)" /tmp/osacad-flow-test.log; echo "DESIGN-FLOW SUITE FAILED - not shipping"; exit 1; }
echo "  design-flow suite      $(grep -E '# pass' /tmp/osacad-flow-test.log | head -1) $(grep -E '# fail' /tmp/osacad-flow-test.log | head -1)"
