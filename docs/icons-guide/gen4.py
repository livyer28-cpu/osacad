# -*- coding: utf-8 -*-
import json, html, sys
sys.path.insert(0,'/tmp/pdf')
import content_a, content_b
CONTENT=dict(content_a.A); CONTENT.update(content_b.B)
ico=json.load(open('/tmp/ico.json')); ar=json.load(open('/tmp/ar_dump.json'))
names=ar['names']; D=ar['dict']; SEC=json.load(open('/tmp/sec.json'))
VER="0.31.265"
def esc(s): return html.escape(s,quote=False)
def icon(t,sz=64,stroke="#1b2430"):
    p=ico.get(t,'<circle cx="12" cy="12" r="6"/>')
    return f'<svg viewBox="0 0 24 24" width="{sz}" height="{sz}" fill="none" stroke="{stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{p}</svg>'
SNAP_MODES=[
 ("sn_snap","مفتاح الالتقاط","يشغّل أو يقفل الالتقاط كله. مقفول = المؤشر حر ومفيش نقط بتتلقط."),
 ("sn_end","نهاية","يلقط أطراف الخطوط والبولي لاين والأقواس. أكثر وضع بتستخدمه."),
 ("sn_mid","منتصف","يلقط منتصف كل قطعة. مفيد لما تحتاج نقطة في نص المسافة."),
 ("sn_cen","مركز","يلقط مركز الدواير والأقواس والقطع الناقص."),
 ("sn_int","تقاطع","يلقط النقطة اللي بيقطع فيها خطين بعض. بيرسم من غير ما تحسب التقاطع بنفسك."),
 ("sn_qua","ربع دائرة","يلقط نقط ٠/٩٠/١٨٠/٢٧٠ على الدايرة، يعني أطراف المحاور الأربعة."),
 ("sn_per","عمودي","يلقط النقطة اللي بيقع عندها عمود من آخر نقطة على الخط. بيرسم مسافة عمودية مضبوطة."),
 ("sn_tan","مماس","يلقط نقطة المماس على دايرة من آخر نقطة. بيرسم خط ماس لدايرة."),
 ("sn_ext","امتداد","يلقط على امتداد الخط بره طوله. بيرسم على نفس استقامة خط موجود."),
 ("sn_nea","أقرب نقطة","يلقط أقرب نقطة على أي عنصر تحت المؤشر، مش لازم طرف ولا منتصف."),
 ("sn_ortho","قفل الزاوية","يقفل الاتجاه على ٠/٩٠/١٨٠/٢٧٠ درجة."),
 ("sn_polar","زاوية قطبية","يقفل الاتجاه على مضاعفات الزاوية اللي تختارها (١٥/٣٠/٤٥/٩٠)."),
]
snapIds={m[0] for m in SNAP_MODES}
FORM_FIELDS={'rooms','room'}  # حقول في فورم المعالج، مش أدوات في الشريط
pages=[]
for s in SEC:
    for t in s['tools']:
        if t in snapIds or t in FORM_FIELDS: continue
        if t in CONTENT:
            fn,steps,notes=CONTENT[t]
            pages.append(dict(t=t,sec=s['title'],nm=names.get(t) or D.get(t) or t,fn=fn,steps=steps,notes=notes))
missing=[(t,s['title']) for s in SEC for t in s['tools'] if t not in CONTENT and t not in snapIds and t not in FORM_FIELDS]
TOTAL=len(pages)+2+2+(1 if missing else 0)
def page(p,idx):
    st="".join(f'<li>{esc(x)}</li>' for x in p['steps'])
    nt="".join(f'<li>{esc(x)}</li>' for x in p['notes'])
    notes=f'<h2>ملاحظات استخدام</h2><ul class="notes">{nt}</ul>' if nt else ''
    return f'''<section class="page"><div class="head"><div class="ic">{icon(p["t"],72)}</div>
 <div class="ttl"><div class="sec">قسم {esc(p["sec"])}</div><h1>{esc(p["nm"])}</h1><div class="id">{esc(p["t"])}</div></div></div>
 <h2>الوظيفة</h2><p class="fn">{esc(p["fn"])}</p>
 <h2>خطوات الاستخدام</h2><ol class="steps">{st}</ol>{notes}
 <div class="foot"><span>OSACAD {VER}</span><span dir="ltr">{idx} / {TOTAL}</span></div></section>'''
def snapPages(start):
    half=(len(SNAP_MODES)+1)//2
    out=[]
    for i,part in enumerate([SNAP_MODES[:half],SNAP_MODES[half:]]):
        rows="".join(f'<tr><td class="mi">{icon(k,34)}</td><td class="mn">{esc(n)}</td><td>{esc(w)}</td></tr>' for k,n,w in part)
        out.append(f'''<section class="page"><div class="head"><div class="ic">{icon("snap",72)}</div>
 <div class="ttl"><div class="sec">قسم الالتقاط</div><h1>أوضاع الالتقاط {i+1}/2</h1><div class="id">snap modes</div></div></div>
 <h2>الأوضاع</h2><table class="modes"><thead><tr><th></th><th>الوضع</th><th>بيمسك إيه وامتى تستخدمه</th></tr></thead><tbody>{rows}</tbody></table>
 <h2>ملاحظات استخدام</h2><ul class="notes"><li>أوضاع الالتقاط مش أدوات: بتشغّل من شريط الالتقاط وتفضل شغالة مع أي أداة رسم.</li><li>مفتاح «التقاط» بيقفل الأوضاع كلها مرة واحدة، وكل وضع بيتشغّل ويقفل لوحده.</li><li>المؤشر بيعرض علامة الوضع اللي التقطه قبل ما تلمس، فتقدر تشوف هو هيلقط إيه.</li></ul>
 <div class="foot"><span>OSACAD {VER}</span><span dir="ltr">{start+i} / {TOTAL}</span></div></section>''')
    return "".join(out)
n=3; toc=""
for s in SEC:
    items=[t for t in s['tools'] if t in CONTENT]
    if not items: continue
    toc+=f'<div class="tocsec">{esc(s["title"])}</div><ol class="toc">'
    for t in items:
        toc+=f'<li><span class="nm">{esc(names.get(t) or t)}</span><span class="dots"></span><span class="pg">{n}</span></li>'; n+=1
    toc+='</ol>'
toc+='<div class="tocsec">الالتقاط</div><ol class="toc"><li><span class="nm">أوضاع الالتقاط (جدول)</span><span class="dots"></span><span class="pg">'+str(n)+'</span></li></ol>'
body="".join(page(p,i+3) for i,p in enumerate(pages))
snaps=snapPages(n)
last=n+2
tail=""
if missing:
    items="".join(f'<li>{esc(names.get(t) or t)} <span class="id">({esc(t)})</span> — قسم {esc(sec)}</li>' for t,sec in missing)
    tail=f'''<section class="page"><h1>محتاجة توثيق</h1><p class="fn">الأدوات دي مش نازلة بصفحة في الملف ده لأن مفيش لها خطوات حقيقية من التطبيق لحد الآن. مش مكتوب فيها حاجة من الدماغ.</p><ul class="notes big">{items}</ul><div class="foot"><span>OSACAD {VER}</span><span dir="ltr">{last} / {TOTAL}</span></div></section>'''
cover=f'''<section class="page cover"><div class="cv">{icon("cDraw",120,"#ffffff")}</div>
 <h1 class="cvh">دليل أيقونات OSACAD</h1>
 <p class="cvs">صفحة لكل أيقونة: صورتها، اسمها، وظيفتها، وخطوات استخدامها كما يقولها التطبيق نفسه</p>
 <p class="cvv">الإصدار {VER}</p>
 <div class="foot"><span>OSACAD {VER}</span><span dir="ltr">1 / {TOTAL}</span></div></section>'''
CSS='''@page{size:A4;margin:0}*{box-sizing:border-box}
body{margin:0;font-family:"Noto Kufi Arabic","Noto Sans Arabic",sans-serif;direction:rtl;color:#16202b}
.page{width:210mm;height:297mm;padding:18mm 18mm 14mm;position:relative;page-break-after:always;background:#fff}
.cover{background:#0f1a24;color:#fff;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.cvh{font-size:34pt;margin:10mm 0 4mm}.cvs{font-size:13pt;opacity:.9;max-width:130mm;line-height:1.9}
.cvv{font-size:11pt;opacity:.65;margin-top:8mm}.cv{margin-bottom:6mm}
.head{display:flex;gap:6mm;align-items:center;border-bottom:2px solid #0f1a24;padding-bottom:4mm;margin-bottom:6mm}
.ic{width:22mm;height:22mm;border:2px solid #0f1a24;border-radius:6mm;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.ttl h1{font-size:24pt;margin:0;line-height:1.2}.sec{font-size:10pt;color:#5b6b7c}
.id{font-size:8.5pt;color:#8a99a8;letter-spacing:.5px;direction:ltr;text-align:right}
h2{font-size:12.5pt;margin:6mm 0 2.5mm;color:#0f1a24;border-right:4px solid #2b7a78;padding-right:3mm}
.fn{font-size:11pt;line-height:1.9;margin:0}
ol.steps,ul.notes{font-size:10.5pt;line-height:1.85;padding-right:7mm;margin:0}
ol.steps li,ul.notes li{margin-bottom:2mm}ul.notes{list-style:disc}ul.big{font-size:10pt;line-height:1.7}
table.modes{width:100%;border-collapse:collapse;font-size:10.5pt}
table.modes th{background:#0f1a24;color:#fff;padding:2.5mm;font-weight:600;text-align:right}
table.modes td{border-bottom:1px solid #dde3e9;padding:2.2mm;vertical-align:middle}
td.mi{width:12mm}td.mn{width:32mm;font-weight:600}
.foot{position:absolute;bottom:9mm;left:18mm;right:18mm;display:flex;justify-content:space-between;font-size:9pt;color:#7b8899;border-top:1px solid #dde3e9;padding-top:3mm}
.toc{font-size:8pt;line-height:1.32;padding-right:3mm;margin:0;column-count:3;column-gap:5mm}
.toc li{display:flex;align-items:baseline;gap:2mm}.toc .dots{flex:1;border-bottom:1px dotted #c3ccd6;margin:0 2mm}
.tocsec{font-weight:700;font-size:8.8pt;margin:2mm 0 .8mm;break-after:avoid;color:#0f1a24;border-right:4px solid #2b7a78;padding-right:3mm}
h1{font-size:22pt;margin:0 0 4mm}'''
open('doc4.html','w').write(f'<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>{CSS}</style></head><body>{cover}<section class="page"><h1>المحتويات</h1>{toc}<div class="foot"><span>OSACAD {VER}</span><span dir="ltr">2 / {TOTAL}</span></div></section>{body}{snaps}{tail}</body></html>')
print("pages",TOTAL,"documented",len(pages),"snap table pages 2","needs docs",len(missing))
