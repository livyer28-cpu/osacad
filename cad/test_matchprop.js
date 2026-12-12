const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c)f++;console.log(c?'PASS':'FAIL',m)};
const d=new C.Doc();d.cmd('LAYER A 1');d.cmd('LINE 0,0 1,0');d.cmd('LAYER B 3');d.cmd('LINE 0,1 1,1');d.setProps([1],{col:5,lt:'DASHED'});
const n=d.matchProps(1,[2]);const e=d.get(2);ok(n===1&&e.layer==='A'&&e.col===5&&e.lt==='DASHED','props copied');
d.undo();ok(d.get(2).layer==='B'&&d.get(2).col==null,'undo');
d.cmd('MATCHPROP 1 2');ok(d.get(2).layer==='A','command form');
let t='';try{d.matchProps(99,[2])}catch(x){t=x.message}ok(/no entity/.test(t),'missing source refused');
process.exit(f?1:0)
