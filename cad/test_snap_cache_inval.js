// The snap path caches the flattened pieces, the segments and the box of every entity, keyed on the document revision
// counter plus the identity of the blocks table. This test proves the cache FOLLOWS every edit the app can make, and it
// is written so that a cache that never invalidates fails loudly instead of quietly returning the old geometry.
// Every check below is a real edit path. One case cannot be made correct (a block definition written in place with no
// push) and is printed as a DOCUMENTED LIMITATION instead of a pass, so fixing it later does not look like a regression.
const C=require('./cadcore.js');let f=0,n=0,lim=0;
const ok=(c,m)=>{n++;if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const note=m=>{lim++;console.log('NOTE',m)};
const at=(d,p,tol)=>{const s=C.snapExt(d,p,tol===undefined?0.5:tol,{});return s?s.id:null};
const hit=(d,p,id,tol)=>at(d,p,tol)===id;

// a block with one 10-unit line, inserted at 100,100
const d=new C.Doc();
d.blocks.B={base:[0,0],ents:[{t:"LINE",a:[0,0],b:[10,0],layer:"0"}]};
const ins=d.add({t:"INSERT",name:"B",p:[100,100],s:1,rot:0,layer:"0"});
ok(hit(d,[105,100],ins.id),'before any edit: the snap lands on the inserted line (id '+ins.id+')');

// 1) MOVE (doc.move -> xf -> push): the old place must stop answering and the new place must answer
d.move([ins.id],50,0);
ok(hit(d,[155,100],ins.id),'after MOVE +50: the snap follows to the new place');
ok(!hit(d,[105,100],ins.id),'after MOVE: the old place no longer answers with that entity');

// 2) UNDO: back to the old place, and the moved place stops answering
d.undo();
ok(hit(d,[105,100],ins.id),'after UNDO: the snap is back at the original place');
ok(!hit(d,[155,100],ins.id),'after UNDO: the moved place no longer answers');

// 3) ROTATE 90 about the insertion point: the line now runs up the Y axis
d.rotate([ins.id],[100,100],90);
ok(hit(d,[100,105],ins.id),'after ROTATE 90: the snap follows the rotated geometry');
ok(!hit(d,[105,100],ins.id),'after ROTATE 90: the old horizontal geometry no longer answers');
d.undo();

// 4) the block DEFINITION changes (a longer line) and the edit pushes: the snap must use the new definition
d.blocks.B={base:[0,0],ents:[{t:"LINE",a:[0,0],b:[20,0],layer:"0"}]};
d.push();
ok(hit(d,[118,100],ins.id),'after the block definition grew to 20 and push(): the snap reaches the new end');
ok(hit(d,[105,100],ins.id),'after the definition change the old part of the line still answers (it is still on the line)');

// 5) DOCUMENTED LIMITATION, deliberately not a pass: replacing ONE definition in doc.blocks without push() keeps both
//    the revision counter and the blocks-table identity, so the cache cannot see it. No path in the app does this (the
//    only definition write is the DXF reader, which builds a fresh document), and every command pushes. This check is
//    printed as a NOTE: if someone later makes the cache follow in-place definition writes, this line tells them.
const staleBefore=hit(d,[128,100],ins.id);
d.blocks.B={base:[0,0],ents:[{t:"LINE",a:[0,0],b:[30,0],layer:"0"}]};
const staleAfter=hit(d,[128,100],ins.id);
note('a single block definition replaced in place with no push() stays stale ('+staleBefore+' -> '+staleAfter+'): every edit path must push, and this is not counted as a pass');
d.push();
ok(hit(d,[128,100],ins.id),'the same definition with push() is picked up');

// 6) COPY: the copy is a new entity at a new place, and the original must still answer where it was
const cp=d.move([ins.id],200,0,true);
const newId=cp[0];
ok(newId!==ins.id,'COPY made a new entity id ('+newId+')');
ok(hit(d,[328,100],newId),'after COPY: the snap finds the copy at its new place');
ok(hit(d,[105,100],ins.id),'after COPY: the original still answers at its own place');
d.undo();

// 7) NESTED INSERT: block B holds an INSERT of block C. A change to C must reach the geometry drawn through B.
d.blocks.C={base:[0,0],ents:[{t:"LINE",a:[0,0],b:[5,0],layer:"0"}]};
d.blocks.B={base:[0,0],ents:[{t:"INSERT",name:"C",p:[0,0],s:1,rot:0,layer:"0"}]};
d.push();
ok(hit(d,[102,100],ins.id),'nested INSERT: the line inside C answers through B');
d.blocks.C={base:[0,0],ents:[{t:"LINE",a:[0,0],b:[12,0],layer:"0"}]};
d.push();
ok(hit(d,[110,100],ins.id),'nested INSERT: after C grew to 12 and push(), the snap reaches the new end');

// 8) the whole blocks table replaced by a NEW object with no push: the key carries its identity, so this must invalidate
d.blocks=Object.assign({},d.blocks,{C:{base:[0,0],ents:[{t:"LINE",a:[0,0],b:[18,0],layer:"0"}]}});
ok(hit(d,[115,100],ins.id),'a NEW blocks object with no push() is picked up (the key holds the table identity)');

// 9) DELETE the insert: nothing answers there any more
d.erase([ins.id]);
ok(!hit(d,[105,100],ins.id)&&!hit(d,[115,100],ins.id),'after DELETE: the entity answers nowhere');
d.undo();
ok(hit(d,[115,100],ins.id),'after UNDO of the delete: it answers again');

// 10) the same for a plain PLINE (no block involved): the segment cache must follow an edit as well
const p=d.cmd('PLINE 0,0 10,0 10,10');
ok(hit(d,[5,0],p),'PLINE: the first segment answers');
d.move([p],0,100);
ok(hit(d,[5,100],p)&&!hit(d,[5,0],p),'PLINE after MOVE: only the new place answers');
d.undo();
ok(hit(d,[5,0],p),'PLINE after UNDO: back');
d.get(p).pts[0]=[-5,0];d.push();
ok(hit(d,[-2,0],p),'PLINE: a vertex moved and pushed is picked up');
console.log((n-f)+' of '+n+' checks pass, '+f+' fail, '+lim+' documented limitation');
process.exit(f?1:0);
