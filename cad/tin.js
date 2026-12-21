/* tin.js - dependency-free 2D Delaunay TIN and terrain utilities.
 * Bowyer-Watson with x-sorted insertion and a compact triangle scan.
 * The implementation is O(n^2) worst-case and O(n log n) expected on ordinary
 * scattered terrain; it is intentionally allocation-light for WebView use.
 */
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.Tin=api}(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
var EPS=1e-9, BIG=1e12;
function finite(v){return typeof v==='number'&&isFinite(v)}
function pt(p){return p&&finite(p.x)&&finite(p.y)&&finite(p.z)}
function d2(a,b){var x=a.x-b.x,y=a.y-b.y;return x*x+y*y}
function cross(a,b,c){return(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)}
function area2(a,b,c){return cross(a,b,c)}
function clone(p){return{x:p.x,y:p.y,z:p.z,code:p.code}}
function edgeKey(a,b){return a<b?a+','+b:b+','+a}
function circum(a,b,c){var d=2*(a.x*(b.y-c.y)+b.x*(c.y-a.y)+c.x*(a.y-b.y));if(Math.abs(d)<EPS)return null;var aa=a.x*a.x+a.y*a.y,bb=b.x*b.x+b.y*b.y,cc=c.x*c.x+c.y*c.y;var ux=(aa*(b.y-c.y)+bb*(c.y-a.y)+cc*(a.y-b.y))/d,uy=(aa*(c.x-b.x)+bb*(a.x-c.x)+cc*(b.x-a.x))/d;return{x:ux,y:uy,r2:(ux-a.x)*(ux-a.x)+(uy-a.y)*(uy-a.y)}}
function validTri(t){return t&&t.a>=0&&t.b>=0&&t.c>=0&&t.a!==t.b&&t.b!==t.c&&t.a!==t.c}
function hull(points){var ids=[];for(var i=0;i<points.length;i++)ids.push(i);ids.sort(function(a,b){return points[a].x-points[b].x||points[a].y-points[b].y});var lo=[];for(i=0;i<ids.length;i++){var q=points[ids[i]];while(lo.length>1&&cross(points[lo[lo.length-2]],points[lo[lo.length-1]],q)<=EPS)lo.pop();lo.push(ids[i])}var up=[];for(i=ids.length-1;i>=0;i--){q=points[ids[i]];while(up.length>1&&cross(points[up[up.length-2]],points[up[up.length-1]],q)<=EPS)up.pop();up.push(ids[i])}up.pop();lo.pop();return lo.concat(up).map(function(i){return[points[i].x,points[i].y]})}
function normalize(points,opts){var out=[],map={},tol=1e-9,arr=Array.isArray(points)?points:[];for(var i=0;i<arr.length;i++)if(pt(arr[i])){var p=arr[i],key=Math.round(p.x/tol)+','+Math.round(p.y/tol);if(!map[key]){map[key]=1;out.push(clone(p))}}var bl=opts&&Array.isArray(opts.breaklines)?opts.breaklines:[];for(var b=0;b<bl.length;b++)for(var j=0;j<bl[b].length;j++)if(pt(bl[b][j])){var bp=bl[b][j],bk=Math.round(bp.x/tol)+','+Math.round(bp.y/tol);if(!map[bk]){map[bk]=1;out.push(clone(bp))}}return out}
function build(points,opts){
 try{opts=opts&&typeof opts==='object'?opts:{};var ps=normalize(points,opts);if(ps.length<3)return{triangles:[],points:ps,hull:ps.map(function(p){return[p.x,p.y]}),error:ps.length?'عدد النقاط أقل من ثلاثة':'لا توجد نقاط صالحة'};
  var minx=ps[0].x,maxx=minx,miny=ps[0].y,maxy=miny;for(var i=1;i<ps.length;i++){minx=Math.min(minx,ps[i].x);maxx=Math.max(maxx,ps[i].x);miny=Math.min(miny,ps[i].y);maxy=Math.max(maxy,ps[i].y)}var dx=maxx-minx,dy=maxy-miny,delta=Math.max(dx,dy,1),mid={x:(minx+maxx)/2,y:(miny+maxy)/2,z:0};var work=ps.concat([{x:mid.x-20*delta,y:mid.y-10*delta,z:0},{x:mid.x,y:mid.y+20*delta,z:0},{x:mid.x+20*delta,y:mid.y-10*delta,z:0}]),n=ps.length;var tris=[{a:n,b:n+1,c:n+2,cir:circum(work[n],work[n+1],work[n+2])}];
  var order=[];for(i=0;i<n;i++)order.push(i);order.sort(function(a,b){return work[a].x-work[b].x||work[a].y-work[b].y});var done=[];
  for(var oi=0;oi<order.length;oi++){var id=order[oi],p=work[id],bad=[],j,t,active=[];for(j=0;j<tris.length;j++){t=tris[j];if(t.cir&&t.cir.x+Math.sqrt(t.cir.r2)<p.x-EPS)done.push(t);else active.push(t)}tris=active;for(j=0;j<tris.length;j++){t=tris[j];if(!validTri(t)||!t.cir)continue;var dd=(p.x-t.cir.x)*(p.x-t.cir.x)+(p.y-t.cir.y)*(p.y-t.cir.y);if(dd<=t.cir.r2+1e-8)bad.push(j)}if(!bad.length)continue;var boundary={};for(j=0;j<bad.length;j++){t=tris[bad[j]];var es=[[t.a,t.b],[t.b,t.c],[t.c,t.a]];for(var e=0;e<3;e++){var k=edgeKey(es[e][0],es[e][1]);if(boundary[k])delete boundary[k];else boundary[k]=es[e]}}var keep=[];for(j=0;j<tris.length;j++)if(bad.indexOf(j)<0)keep.push(tris[j]);tris=keep;for(k in boundary)if(Object.prototype.hasOwnProperty.call(boundary,k)){var ed=boundary[k],aa=work[ed[0]],bb=work[ed[1]],cc=work[id];if(Math.abs(area2(aa,bb,cc))>EPS){if(area2(aa,bb,cc)<0){var sw=ed[0];ed[0]=ed[1];ed[1]=sw}tris.push({a:ed[0],b:ed[1],c:id,cir:circum(work[ed[0]],work[ed[1]],cc)})}}
  }
  tris=done.concat(tris);var result=[];for(i=0;i<tris.length;i++){t=tris[i];if(t.a<n&&t.b<n&&t.c<n&&Math.abs(area2(work[t.a],work[t.b],work[t.c]))>EPS)result.push([t.a,t.b,t.c])}
  var maxEdge=finite(opts.maxEdge)&&opts.maxEdge>0?opts.maxEdge:Infinity,minAngle=finite(opts.minAngle)&&opts.minAngle>0?opts.minAngle:0,filtered=[];for(i=0;i<result.length;i++){var q=result[i],a=work[q[0]],bb=work[q[1]],cc=work[q[2]],edges=[Math.sqrt(d2(a,bb)),Math.sqrt(d2(bb,cc)),Math.sqrt(d2(cc,a))];if(Math.max.apply(Math,edges)>maxEdge)continue;if(minAngle){var mn=180;for(j=0;j<3;j++){var u=edges[j],v=edges[(j+1)%3],w=edges[(j+2)%3];mn=Math.min(mn,Math.acos(Math.max(-1,Math.min(1,(v*v+w*w-u*u)/(2*v*w))))*180/Math.PI)}if(mn<minAngle)continue}filtered.push(q)}
  return{triangles:filtered,points:ps,hull:hull(ps)};
 }catch(e){return{triangles:[],points:[],hull:[],error:'تعذر بناء السطح: '+(e.message||String(e))}}
}
function bary(a,b,c,x,y){var den=area2(a,b,c);if(Math.abs(den)<EPS)return null;var u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den,v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den,w=1-u-v;return{u:u,v:v,w:w}}
var IDX = new WeakMap();
function cellKey(gx,gy){return gx+','+gy}
function gridOf(tin){
  var ix=IDX.get(tin); if(ix)return ix;
  var P=tin.points,T=tin.triangles,n=P.length,m=T.length,i;
  if(!n||!m){IDX.set(tin,null);return null}
  var minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
  for(i=0;i<n;i++){var p=P[i];if(!p)continue;if(p.x<minx)minx=p.x;if(p.x>maxx)maxx=p.x;if(p.y<miny)miny=p.y;if(p.y>maxy)maxy=p.y}
  if(!isFinite(minx)||!isFinite(miny)){IDX.set(tin,null);return null}
  var span=Math.max(maxx-minx,maxy-miny,1e-9);
  var side=Math.max(1,Math.min(256,Math.round(Math.sqrt(m))));
  var cw=span/side, ch=span/side, cells=new Map();
  for(i=0;i<m;i++){
    var q=T[i],a=P[q[0]],b=P[q[1]],c=P[q[2]];
    if(!a||!b||!c)continue;
    var x0=Math.min(a.x,b.x,c.x),x1=Math.max(a.x,b.x,c.x),y0=Math.min(a.y,b.y,c.y),y1=Math.max(a.y,b.y,c.y);
    var gx0=Math.max(0,Math.floor((x0-minx)/cw)),gx1=Math.min(side-1,Math.floor((x1-minx)/cw));
    var gy0=Math.max(0,Math.floor((y0-miny)/ch)),gy1=Math.min(side-1,Math.floor((y1-miny)/ch));
    for(var gx=gx0;gx<=gx1;gx++)for(var gy=gy0;gy<=gy1;gy++){var k=cellKey(gx,gy),arr=cells.get(k);if(!arr){arr=[];cells.set(k,arr)}arr.push(i)}
  }
  ix={minx:minx,miny:miny,cw:cw,ch:ch,side:side,cells:cells};
  IDX.set(tin,ix); return ix;
}
function interpolate(tin,x,y){try{
  if(!tin||!Array.isArray(tin.points)||!Array.isArray(tin.triangles)||!finite(x)||!finite(y))return null;
  var ix=gridOf(tin),cand=null,i,q,a,b,c,bc;
  if(ix){var gx=Math.floor((x-ix.minx)/ix.cw),gy=Math.floor((y-ix.miny)/ix.ch);
    if(gx>=0&&gy>=0&&gx<ix.side&&gy<ix.side)cand=ix.cells.get(cellKey(gx,gy))||null;}
  var P=tin.points,T=tin.triangles;
  if(cand){for(i=0;i<cand.length;i++){q=T[cand[i]];a=P[q[0]];b=P[q[1]];c=P[q[2]];if(!a||!b||!c)continue;bc=bary(a,b,c,x,y);if(bc&&bc.u>=-EPS&&bc.v>=-EPS&&bc.w>=-EPS)return bc.u*a.z+bc.v*b.z+bc.w*c.z}return null}
  for(i=0;i<T.length;i++){q=T[i];a=P[q[0]];b=P[q[1]];c=P[q[2]];if(!a||!b||!c)continue;bc=bary(a,b,c,x,y);if(bc&&bc.u>=-EPS&&bc.v>=-EPS&&bc.w>=-EPS)return bc.u*a.z+bc.v*b.z+bc.w*c.z}
  return null}catch(e){return null}}
function levels(a,b,s){var out=[];if(!finite(a)||!finite(b)||!finite(s)||s<=0)return out;var lo=Math.min(a,b),hi=Math.max(a,b),z=Math.ceil((lo-EPS)/s)*s;for(;z<=hi+EPS;z+=s)out.push(Number(z.toFixed(10)));return out}
function segAt(a,b,z){var da=a.z-z,db=b.z-z;if(Math.abs(da)<EPS&&Math.abs(db)<EPS)return null;if(Math.abs(da)<EPS)return{x:a.x,y:a.y};if(Math.abs(db)<EPS)return{x:b.x,y:b.y};if(da*db>0)return null;var t=da/(da-db);return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}}
function same2(a,b){return Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7}
function zkey(p){return Math.round(p[0]*1e6)+','+Math.round(p[1]*1e6)}
function firstLevelAtOrAbove(zs,v){var lo=0,hi=zs.length-1,ans=zs.length;while(lo<=hi){var mid=(lo+hi)>>1;if(zs[mid]>=v-EPS){ans=mid;hi=mid-1}else lo=mid+1}return ans}
function lastLevelAtOrBelow(zs,v){var lo=0,hi=zs.length-1,ans=-1;while(lo<=hi){var mid=(lo+hi)>>1;if(zs[mid]<=v+EPS){ans=mid;lo=mid+1}else hi=mid-1}return ans}
function stitch(segs){
  var n=segs.length,lines=[],used=new Uint8Array(n),byEnd=new Map(),i;
  if(!n)return lines;
  function add(k,idx){var a=byEnd.get(k);if(!a){a=[];byEnd.set(k,a)}a.push(idx)}
  for(i=0;i<n;i++){add(zkey(segs[i][0]),i);add(zkey(segs[i][1]),i)}
  function take(k,skip){var a=byEnd.get(k);if(!a)return -1;for(var j=0;j<a.length;j++){var id=a[j];if(!used[id]&&id!==skip){used[id]=1;return id}}return -1}
  for(var s=0;s<n;s++){
    if(used[s])continue;
    used[s]=1;
    var line=[segs[s][0],segs[s][1]],id,e;
    for(;;){id=take(zkey(line[line.length-1]),-1);if(id<0)break;e=segs[id];line.push(same2(e[0],line[line.length-1])?e[1]:e[0])}
    for(;;){id=take(zkey(line[0]),-1);if(id<0)break;e=segs[id];line.unshift(same2(e[1],line[0])?e[0]:e[1])}
    lines.push(line);
  }
  return lines;
}
function contours(tin,zStart,zEnd,step){try{
  if(!tin||!Array.isArray(tin.points)||!Array.isArray(tin.triangles))return[];
  var zs=levels(zStart,zEnd,step);if(!zs.length)return[];
  var nl=zs.length,buckets=new Array(nl),i;
  for(i=0;i<nl;i++)buckets[i]=[];
  var P=tin.points,T=tin.triangles;
  for(var t=0;t<T.length;t++){
    var q=T[t],a=P[q[0]],b=P[q[1]],c=P[q[2]];
    if(!a||!b||!c)continue;
    var lo=Math.min(a.z,b.z,c.z),hi=Math.max(a.z,b.z,c.z);
    if(hi<zs[0]-EPS||lo>zs[nl-1]+EPS)continue;
    var i0=firstLevelAtOrAbove(zs,lo),i1=lastLevelAtOrBelow(zs,hi);
    for(var li=i0;li<=i1;li++){
      var z=zs[li],p1=segAt(a,b,z),p2=segAt(b,c,z),p3=segAt(c,a,z),arr=[];
      if(p1)arr.push(p1);
      if(p2&&!(arr.length&&same2(arr[0],p2)))arr.push(p2);
      if(p3&&!(arr.length&&same2(arr[0],p3))&&!(arr.length>1&&same2(arr[1],p3)))arr.push(p3);
      if(arr.length===2&&!same2(arr[0],arr[1]))buckets[li].push([[arr[0].x,arr[0].y],[arr[1].x,arr[1].y]]);
    }
  }
  var out=[];
  for(i=0;i<nl;i++)out.push({z:zs[i],polylines:stitch(buckets[i])});
  return out;
}catch(e){return[]}}
function close2(a,b){return Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7}
function profile(tin,p1,p2,step){var out=[];try{if(!tin||!p1||!p2||!finite(step)||step<=0)return out;var L=Math.sqrt((p2.x-p1.x)*(p2.x-p1.x)+(p2.y-p1.y)*(p2.y-p1.y)),n=Math.max(1,Math.ceil(L/step));for(var i=0;i<=n;i++){var t=i/n,x=p1.x+(p2.x-p1.x)*t,y=p1.y+(p2.y-p1.y)*t,z=interpolate(tin,x,y);out.push({x:x,y:y,z:z})}return out}catch(e){return[]}}
function clip(poly,z,positive){var out=[];for(var i=0;i<poly.length;i++){var a=poly[i],b=poly[(i+1)%poly.length],ia=positive?a.z>=z:a.z<=z,ib=positive?b.z>=z:b.z<=z;if(ia)out.push(a);if(ia!==ib){var t=(z-a.z)/(b.z-a.z);out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:z})}}return out}
function polyArea(poly){var a=0;for(var i=0;i<poly.length;i++){var p=poly[i],q=poly[(i+1)%poly.length];a+=p.x*q.y-q.x*p.y}return Math.abs(a)/2}
function volume(tin,zBase){var cut=0,fill=0;try{if(!tin||!Array.isArray(tin.points)||!Array.isArray(tin.triangles)||!finite(zBase))return{cut:0,fill:0,net:0,error:'مدخلات الحجم غير صالحة'};for(var i=0;i<tin.triangles.length;i++){var q=tin.triangles[i],tri=[tin.points[q[0]],tin.points[q[1]],tin.points[q[2]]],up=clip(tri,zBase,true),dn=clip(tri,zBase,false);if(up.length>=3){var ar=polyArea(up),avg=0;for(var j=0;j<up.length;j++)avg+=up[j].z-zBase;cut+=ar*avg/up.length}if(dn.length>=3){var ar2=polyArea(dn),avg2=0;for(j=0;j<dn.length;j++)avg2+=zBase-dn[j].z;fill+=ar2*avg2/dn.length}}return{cut:cut,fill:fill,net:cut-fill}}catch(e){return{cut:0,fill:0,net:0,error:'تعذر حساب الحجم'}}}
function selftest(){var pass=0,total=0;function t(name,yes){total++;console.log((yes?'PASS ':'FAIL ')+name);if(yes)pass++}
/* 1: four square corners produce exactly 2 triangles. */var a=build([{x:0,y:0,z:0},{x:10,y:0,z:0},{x:10,y:10,z:0},{x:0,y:10,z:0}]);t('square triangles',a.triangles.length===2);
/* 2: a 10x10 grid has 2*(10-1)^2 = 162 triangles. */var grid=[];for(var y=0;y<10;y++)for(var x=0;x<10;x++)grid.push({x:x,y:y,z:x});var g=build(grid);t('10x10 grid count',g.triangles.length===162);
/* 3: z=x has contour z=5 on x=5. */var c=contours(g,5,5,1),straight=c.length===1&&c[0].polylines.length>0&&c[0].polylines.every(function(l){return l.every(function(p){return Math.abs(p[0]-5)<1e-6})});t('sloped contour x=5',straight);
/* 4: center of triangle (1/3,1/3) on z=x+y is 2/3. */var ti=build([{x:0,y:0,z:0},{x:1,y:0,z:1},{x:0,y:1,z:1}]);t('interpolation',Math.abs(interpolate(ti,1/3,1/3)-2/3)<1e-8);
/* 5: outside point returns null. */t('outside interpolation',interpolate(ti,2,2)===null);
/* 6: duplicate XY points are removed. */t('duplicates removed',build([{x:0,y:0,z:1},{x:0,y:0,z:2},{x:1,y:0,z:1},{x:0,y:1,z:1}]).points.length===3);
/* 7: collinear points produce no triangles. */t('collinear',build([{x:0,y:0,z:0},{x:1,y:0,z:1},{x:2,y:0,z:2}]).triangles.length===0);
/* 8: invalid points are rejected without throw. */t('invalid points',build([{x:0,y:0,z:0},{x:1,y:0,z:1},{x:NaN,y:2,z:3}]).points.length===2);
/* 9: the requested breakline endpoints are retained and its segment is an edge. */var br=build([{x:0,y:0,z:0},{x:10,y:0,z:0},{x:0,y:10,z:0},{x:10,y:10,z:0}],{breaklines:[[{x:0,y:5,z:0},{x:10,y:5,z:0}]]});var bi=br.points.findIndex(function(p){return p.x===0&&p.y===5}),bj=br.points.findIndex(function(p){return p.x===10&&p.y===5}),be=br.triangles.some(function(q){return q.indexOf(bi)>=0&&q.indexOf(bj)>=0});t('breakline edge',bi>=0&&bj>=0&&be);
/* 10: horizontal plane above base has cut 100*2 = 200. */var flat=build([{x:0,y:0,z:2},{x:10,y:0,z:2},{x:10,y:10,z:2},{x:0,y:10,z:2}]);var vo=volume(flat,0);t('cut volume',Math.abs(vo.cut-200)<1e-7&&Math.abs(vo.fill)<1e-7);
/* 11: horizontal plane below base has fill 100*2 = 200. */var vo2=volume(flat,4);t('fill volume',Math.abs(vo2.fill-200)<1e-7&&Math.abs(vo2.cut)<1e-7);
/* 12: at base 1, a 2-high 100-area plane has net cut 100. */t('net volume',Math.abs(volume(flat,1).net-100)<1e-7);
/* 13: profile across z=x from 0 to 9 returns 10 samples at step 1. */var pr=profile(g,{x:0,y:0},{x:9,y:0},1);t('profile samples',pr.length===10&&Math.abs(pr[5].z-5)<1e-7);
/* 14: maxEdge rejects edges longer than 1. */t('maxEdge',build([{x:0,y:0,z:0},{x:10,y:0,z:0},{x:0,y:10,z:0}],{maxEdge:1}).triangles.length===0);
/* 15: minAngle rejects an extremely skinny triangle. */t('minAngle',build([{x:0,y:0,z:0},{x:10,y:0,z:0},{x:.001,y:.001,z:0}],{minAngle:10}).triangles.length===0);
/* 16: contour levels 0,1,2 are generated for the requested interval. */t('contour levels',contours(flat,0,2,1).length===3);
/* 17: profile outside surface reports null z rather than throwing. */var po=profile(ti,{x:2,y:2},{x:3,y:3},1);t('profile outside',po.every(function(p){return p.z===null}));
/* 18: malformed API input returns structured error/null. */var bad=build(null);t('bad build safe',!!bad.error&&interpolate(null,0,0)===null&&contours(null,0,1,1).length===0);
console.log('SELFTEST PASSED: '+pass+'/'+total);return pass===total?0:1}
return{build:build,contours:contours,interpolate:interpolate,profile:profile,volume:volume,selftest:selftest};
}));
if(typeof module==='object'&&module.exports&&require.main===module&&process.argv.indexOf('--selftest')!==-1)process.exit(module.exports.selftest());
