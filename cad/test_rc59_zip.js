// RC59: .osacad package zip (stored entries) - round trip and refusal of bad input.
const C=require('./cadcore.js');
let fails=0; const ok=(n,c)=>{ if(!c){fails++;console.log("FAIL "+n);} };
const enc=s=>new TextEncoder().encode(s);
// round trip: text + binary + Arabic name
const bin=new Uint8Array(3000); for(let i=0;i<bin.length;i++) bin[i]=(i*7)&255;
const z=C.zipStore([{name:"manifest.json",data:enc('{"format":"osacad","version":1}')},{name:"drawing.json",data:enc('{"e":[],"l":{}}')},{name:"photos/abc-1.jpg",data:bin},{name:"ملاحظة.json",data:enc('{"x":1}')}]);
ok("zip starts with PK", z[0]===0x50&&z[1]===0x4b);
const r=C.zipRead(z);
ok("round trip entry count", Object.keys(r).length===4);
ok("round trip text", new TextDecoder().decode(r["manifest.json"]).includes('"osacad"'));
ok("round trip binary", r["photos/abc-1.jpg"].length===3000 && r["photos/abc-1.jpg"][7]===bin[7] && r["photos/abc-1.jpg"][2999]===bin[2999]);
ok("round trip utf8 name", !!r["ملاحظة.json"]);
// crc corruption is refused
const z2=z.slice(); z2[z2.length-60]^=0xff; let msg=""; try{ C.zipRead(z2); }catch(e){ msg=e.message; }
ok("corrupted data refused (crc)", /^zip:(crc|dir|data|local)/.test(msg));
// traversal entry is refused
msg=""; try{ C.zipStore([{name:"../evil",data:"x"}]); }catch(e){ msg=e.message; }
ok("zip-slip name refused at write", msg==="zip:badname");
// foreign method (deflate flag) is refused: build a minimal file claiming method 8
const good=C.zipStore([{name:"a.txt",data:"hello"}]); const bad=good.slice(); const dv=new DataView(bad.buffer);
dv.setUint16(8,8,true); // local header method
// central directory copy of the same field
let eocd=-1; for(let i=bad.length-22;i>=0;i--){ if(bad[i]===0x50&&bad[i+1]===0x4b&&bad[i+2]===0x05&&bad[i+3]===0x06){eocd=i;break;} }
const cdOff=dv.getUint32(eocd+16,true); dv.setUint16(cdOff+10,8,true);
msg=""; try{ C.zipRead(bad); }catch(e){ msg=e.message; }
ok("compressed entry refused", msg==="zip:method:a.txt");
// not a zip
msg=""; try{ C.zipRead(enc("not a zip at all, just text")); }catch(e){ msg=e.message; }
ok("non-zip refused", /^zip:/.test(msg));
// trailing junk after EOCD (some share tools append) still reads
const z3=new Uint8Array(z.length+5); z3.set(z); z3[z.length]=1;
const r3=C.zipRead(z3); ok("trailing junk tolerated", Object.keys(r3).length===4);
// leading junk shifts offsets: refused, not misread
const z4=new Uint8Array(z.length+3); z4.set(z,3); msg=""; try{ C.zipRead(z4); }catch(e){ msg=e.message; }
ok("shifted archive refused", /^zip:/.test(msg));
// RC60: a __proto__ entry name stays a plain own entry and cannot hijack the map
const zp=C.zipStore([{name:"__proto__",data:enc("x")},{name:"b.txt",data:enc("y")}]);
const rp=C.zipRead(zp);
ok("__proto__ entry is own data", rp["__proto__"] instanceof Uint8Array && new TextDecoder().decode(rp["__proto__"])==="x");
ok("map has no prototype pollution", Object.getPrototypeOf(rp)===null && new TextDecoder().decode(rp["b.txt"])==="y");
// RC60: duplicate entry names are refused
msg=""; try{ C.zipRead(C.zipStore([{name:"a.txt",data:enc("1")},{name:"a.txt",data:enc("2")}])); }catch(e){ msg=e.message; }
ok("duplicate entry names refused", msg==="zip:dup:a.txt");
console.log("failures="+fails); process.exit(fails?1:0);
