// RC58: no raw JS errors from commands with missing or odd arguments (reviewer: BLOCK 0,0 10,10 and MATCHPROP -1 leaked "reading 'split'").
const C=require('./cadcore.js');const D=C.Doc||(C.CAD&&C.CAD.Doc);
const src=require('fs').readFileSync(__dirname+'/cadcore.js','utf8');
const names=[...new Set([...src.matchAll(/^\s+case "([A-Z0-9_]+)": /gm)].map(m=>m[1]))];
let fails=0,n=0;const bad=/Cannot read|undefined|is not a function|is not iterable|null/;
const argsets=["","1","-1","0,0","0,0 10,10","x","x 0,0","1 2","1,2 3","abc def ghi","NaN"];
for(const c of names){for(const a of argsets){const d=new D();d.cmd("LINE 0,0 5,5");d.cmd("CIRCLE 3,3 2");n++;try{d.cmd((c+" "+a).trim())}catch(e){if(bad.test(String(e.message))){fails++;console.log("FAIL "+c+" "+a+" -> "+e.message)}}}}
console.log("commands="+names.length+" calls="+n+" leaks="+fails);process.exit(fails?1:0);
