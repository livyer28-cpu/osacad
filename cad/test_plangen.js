const D=__dirname+"/";const L=require(D+"lisp.js"),Cd=require(D+"cadcore.js"),P=require("./plangen.js"),C=require("./planchat.js");
let f=0,p=0;const ok=(n,c)=>{if(c)p++;else{f++;console.log("FAIL "+n)}};
const talk=(msgs,st=C.newState())=>{const out=[];for(const m of msgs)out.push(C.step(st,m).join("\n"));return{st,out}};
const near=(a,b)=>Math.abs(a-b)<1e-6;
(async()=>{
// numbers
ok("nums arabic digits",C.nums(C.norm("٢٠ سم"))[0].v===20&&C.nums(C.norm("٢٠ سم"))[0].unit==="cm");
ok("nums word + half",C.nums(C.norm("اربعة ونص"))[0].v===4.5);
ok("nums 4.5 m",C.nums("4.5 m")[0].v===4.5);
// full Arabic conversation
let t=talk(["","متر","سمك الحيطة 20 سم","حجم الكتابة 25 سم","صالة 5 في 4","مطبخ 3 في 4 يمين الصالة","حمام ٢ في ٣ تحت المطبخ","باب في الصالة تحت بعد 0.6 عرض 1","شباك في المطبخ يمين في النص عرض 1.2","خلاص"]);
const sp=t.st.spec;
ok("units m",sp.units==="m");ok("wall 0.2",near(sp.wall,0.2));ok("text .25",near(sp.text,0.25));
ok("3 rooms",sp.rooms.length===3);
const [A,B,Cc]=sp.rooms;
ok("room A origin 5x4",A.x===0&&A.y===0&&A.w===5&&A.d===4);
ok("kitchen right of living = 5+0.2",near(B.x,5.2)&&B.y===0);
ok("bath below kitchen = y 0-0.2-3",near(Cc.x,5.2)&&near(Cc.y,-3.2)&&Cc.w===2&&Cc.d===3);
ok("window centred offset (4-1.2)/2=1.4",near(sp.openings[1].off,1.4)&&sp.openings[1].side==="E");
ok("ready after done",!!t.st.ready);
// English, units cm, questions asked until complete
t=talk(["","cm","wall 20 cm"]);ok("english asks text height",/Text height/.test(t.out[2]));
t=talk(["hello","metre","wall thickness 0.2","text 0.25","Living 6 x 4","Bedroom 4 x 4 right of living","door in bedroom"]);
ok("door asks side",/Which side/.test(t.out[6]));
t=talk(["x","m","wall 0.2","text 0.25","living 6 x 4","bedroom 4 x 4 right of living","door bedroom left","1","in the middle"]);
ok("door: width asked at 6, then offset asked at 7",/Width/i.test(t.out[6])&&/How far/.test(t.out[7]));
t=talk(["x","m","wall 0.2","text 0.25","living 6 x 4","bedroom 4 x 4 right of living","door bedroom left","1","in the middle"]);ok("door finished after width + middle",t.st.spec.openings.length===1&&near(t.st.spec.openings[0].off,1.5)&&t.st.spec.openings[0].side==="W");
// missing info keeps asking
t=talk(["","m","0.2"]);ok("bare number as wall after ask",near(t.st.spec.wall,0.2));
t=talk(["","m","wall 0.2","text 0.25","kitchen 3 x 4","bedroom 3 x 3"]);ok("asks placement",/Where does this room go/.test(t.out[5])&&!t.st.spec.rooms[1]);
// opening outside side refused
t=talk(["","m","wall 0.2","text 0.25","living 5 x 4","door living south offset 4.5 width 1"]);ok("opening past side refused",t.st.spec.openings.length===0&&/past the side/.test(t.out[5]));
// overlap error at finish
t=talk(["","m","wall 0.2","text 0.25","living 5 x 4","kitchen 3 x 4 at 1 1","done"]);ok("overlap reported, no file",!t.st.ready&&/overlap/.test(t.out[6]));
// finish too early
t=talk(["","m","done"]);ok("done too early lists missing",!t.st.ready&&/missing/i.test(t.out[2]));
// undo + delete
t=talk(["","m","wall 0.2","text 0.25","living 5 x 4","kitchen 3 x 4 right","undo"]);ok("undo removes last room",t.st.spec.rooms.length===1);
// ---- generated code on the app engine, independent counts ----
const mk=sp=>{const ps=P.parse(C.toDsl(sp));return{ps,o:P.toLisp(ps,"app")}};
const one={units:"m",wall:0.2,text:0.25,title:"",rooms:[{name:"R",w:4,d:3,x:0,y:0}],openings:[{kind:"door",room:"R",side:"S",off:1,wd:0.9,swing:"in",hinge:"start"},{kind:"window",room:"R",side:"N",off:1,wd:1.5}]};
{const {ps,o}=mk(one);ok("one-room valid",ps.errors.length===0);
 const doc=new Cd.Doc(),out=[];const I=L.create({...L.docHost(()=>doc,{ask:null}),print:s=>out.push(s)});let m=null;try{I.load(o.lsp)}catch(e){m=e.message}
 ok("one-room runs on the app engine without error ("+m+")",m===null);
 const by={};doc.ents.forEach(e=>{const k=e.layer+":"+e.t;by[k]=(by[k]||0)+1});
 // hand count: 8 edges; door cuts S inner+outer (+2); window cuts N inner+outer (+2); 2 jambs per opening = 4 => 8+4+4=16
 ok("hand-counted wall lines 16 (got "+by["A-WALL:LINE"]+")",by["A-WALL:LINE"]===16);
 ok("door: 1 leaf line + 1 arc",by["A-DOOR:LINE"]===1&&by["A-DOOR:ARC"]===1);
 ok("window: 3 sill lines",by["A-WIND:LINE"]===3);
 ok("text: 1 name, 2 area lines, 2 dim texts",by["A-TEXT:TEXT"]===1&&by["A-AREA:TEXT"]===2&&by["A-DIM:TEXT"]===2);
 ok("area text is 12.00 m2",doc.ents.some(e=>e.t==="TEXT"&&e.s==="12.00 m2"));
 const ar=doc.ents.find(e=>e.t==="ARC");ok("door arc radius 0.9, centre on the inner face y=0",near(ar.r,0.9)&&near(ar.c[1],0)&&(near(ar.c[0],1)));
 const span=((ar.a1-ar.a0)%360+360)%360;ok("door arc spans 90 degrees ("+span+")",Math.abs(span-90)<1e-6);
 ok("S door: no wall line crosses the opening on the inner face",!doc.ents.some(e=>e.t==="LINE"&&e.layer==="A-WALL"&&near(e.a[1],0)&&near(e.b[1],0)&&Math.min(e.a[0],e.b[0])<1.45&&Math.max(e.a[0],e.b[0])>1.45));
 ok("8 layers are not created beyond the 6 used + 0",Object.keys(doc.layers).length===7);
 ok("CLAYER restored to 0",doc.cur==="0");
 ok("steps small ("+I.steps()+")",I.steps()<5000);}
// shared wall: two rooms side by side share one wall (no doubled lines)
{const two={...one,rooms:[{name:"A",w:4,d:3,x:0,y:0},{name:"B",w:3,d:3,x:4.2,y:0}],openings:[]};const {ps,o}=mk(two);const B=P.build(ps);const w=B.ents.filter(e=>e.l==="A-WALL");
 // outer perimeter: bottom,top,left,right = 4 ; inner of A: top,bottom,left,right -> shared band: x 4..4.2 ; merged lines: horizontal y=-0.2 (1 piece), y=0 A and B inner (A:[0,4], B:[4.2,7] separate), ...
 const key=e=>[e.p,e.q].map(v=>v.join(",")).sort().join("|");ok("no duplicate wall lines",new Set(w.map(key)).size===w.length);
 const x4=w.filter(e=>near(e.p[0],4)&&near(e.q[0],4)),x42=w.filter(e=>near(e.p[0],4.2)&&near(e.q[0],4.2));ok("shared wall has exactly its two faces (x=4 and x=4.2)",x4.length===1&&x42.length===1);}
// door between rooms cuts both faces of the shared wall
{const two={...one,rooms:[{name:"A",w:4,d:3,x:0,y:0},{name:"B",w:3,d:3,x:4.2,y:0}],openings:[{kind:"door",room:"A",side:"E",off:1,wd:0.9,swing:"in",hinge:"start"}]};const {ps}=mk(two);const B=P.build(ps);
 const cutok=!B.ents.some(e=>e.l==="A-WALL"&&e.t==="LINE"&&(near(e.p[0],4)||near(e.p[0],4.2))&&near(e.p[0],e.q[0])&&Math.min(e.p[1],e.q[1])<1.4&&Math.max(e.p[1],e.q[1])>1.4);ok("door in a shared wall opens both faces",cutok);}
// DSL validation catches bad input
for(const [n,txt,re] of [["no units","wall 0.2\ntext 0.25\nroom A 0 0 1 1",/units/],["bad side","units m\nwall 0.2\ntext 0.25\nroom A 0 0 4 3\ndoor A Q 0 1",/side/],["unknown room","units m\nwall 0.2\ntext 0.25\nroom A 0 0 4 3\ndoor B S 0 1",/does not exist/],["two openings overlap","units m\nwall 0.2\ntext 0.25\nroom A 0 0 4 3\ndoor A S 0 1\nwindow A S 0.5 1",/overlap/]]){const r=P.parse(txt);ok("parse refuses: "+n,r.errors.some(e=>re.test(e)))}
// autocad target differs only where intended and has no app-only forms
{const {ps}=mk(one);const a=P.toLisp(ps,"autocad").lsp;ok("autocad target uses entmake justification and _.LAYER",/72 \. 1/.test(a)&&/_\.LAYER/.test(a)&&/\(c:OSAPLAN\)\s*$/.test(a));
 const bal=s=>{let d=0,q=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'&&s[i-1]!=="\\")q=!q;if(q)continue;if(c===";")while(i<s.length&&s[i]!=="\n")i++;else if(c==="(")d++;else if(c===")")d--;}return d};ok("autocad parens balanced",bal(a)===0);ok("app parens balanced",bal(P.toLisp(ps,"app").lsp)===0);}
// non-ASCII names escaped, still ASCII file
{const s2={...one,rooms:[{name:"\u0635\u0627\u0644\u0629",w:4,d:3,x:0,y:0}],openings:[]};const {o}=mk(s2);ok("file is pure ASCII",!/[^\x00-\x7f]/.test(o.lsp));}
console.log("failures="+f+" of "+(f+p));})();
