(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Geomod = factory();
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var EPS = 1e-8, PI = Math.PI;

  function fail(msg) {
    return { result: [], changed: false, reason: msg || "الحالة الهندسية غير مدعومة." };
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function finite(n) { return typeof n === "number" && isFinite(n); }
  function validPoint(p) {
    return p && p.length >= 2 && finite(+p[0]) && finite(+p[1]);
  }
  function add(a,b){return [a[0]+b[0],a[1]+b[1]];}
  function sub(a,b){return [a[0]-b[0],a[1]-b[1]];}
  function mul(a,s){return [a[0]*s,a[1]*s];}
  function dot(a,b){return a[0]*b[0]+a[1]*b[1];}
  function cross(a,b){return a[0]*b[1]-a[1]*b[0];}
  function len(a){return Math.sqrt(dot(a,a));}
  function unit(a){var l=len(a);return l<EPS?null:mul(a,1/l);}
  function dist(a,b){return len(sub(a,b));}
  function left(a){return [-a[1],a[0]];}
  function near(a,b){return dist(a,b)<EPS;}
  function deg(r){return r*180/PI;}
  function norm(a){a=a%360;return a<0?a+360:a;}
  function angle(p,c){return norm(deg(Math.atan2(p[1]-c[1],p[0]-c[0])));}
  function onArc(a,arc,strict){
    var s=norm(arc.a0),e=norm(arc.a1),x=norm(a);
    var span=norm(e-s),v=norm(x-s);
    return strict?(v>EPS&&v<span-EPS):(v<=span+EPS);
  }

  function angDiff(a,b){var d=(a-b)%360;return d<-180?d+360:(d>180?d-360:d);}
  function onArcTol(x,arc,tol){
    var s=norm(arc.a0),span=norm(norm(arc.a1)-s),v=norm(norm(x)-s);
    return v<=span+(tol||1e-6);
  }
  function projOnLine(p,a,b){
    var d=sub(b,a),dd=dot(d,d);
    if(dd<EPS)return a.slice();
    return add(a,mul(d,dot(sub(p,a),d)/dd));
  }
  function circleCircle(c1,r1,c2,r2){
    var out=[],d=dist(c1,c2),a,h2,h,u,m,n;
    if(!finite(r1)||!finite(r2)||r1<=EPS||r2<=EPS)return out;
    if(d<EPS)return out;
    if(d>r1+r2+EPS||d<Math.abs(r1-r2)-EPS)return out;
    a=(r1*r1-r2*r2+d*d)/(2*d);
    h2=r1*r1-a*a;
    if(h2<-EPS)return out;
    if(h2<0)h2=0;
    h=Math.sqrt(h2);
    u=mul(sub(c2,c1),1/d);
    m=add(c1,mul(u,a));
    n=left(u);
    if(h<EPS)return [m];
    return [add(m,mul(n,h)),sub(m,mul(n,h))];
  }
  function arcSpan(e){return norm(norm(e.a1)-norm(e.a0));}
  function arcPointAt(e,a){
    return add(e.c,[e.r*Math.cos(a*PI/180),e.r*Math.sin(a*PI/180)]);
  }
  function trimLineTo(l,q){
    return dist(q,l.a)<=dist(q,l.b)
      ?{t:"LINE",a:q.slice(),b:l.b.slice()}
      :{t:"LINE",a:l.a.slice(),b:q.slice()};
  }
  function trimArcTo(arc,ang){
    var t=norm(ang);
    var spanA=norm(norm(arc.a1)-t),spanB=norm(t-norm(arc.a0));
    if(spanA<1e-7&&spanB<1e-7)return null;
    if(spanA>=spanB)return {t:"ARC",c:arc.c.slice(),r:arc.r,a0:t,a1:norm(arc.a1)};
    return {t:"ARC",c:arc.c.slice(),r:arc.r,a0:norm(arc.a0),a1:t};
  }
  function arcTangentToward(arc,q){
    var rad=unit(sub(q,arc.c));
    if(!rad)return null;
    var t=left(rad),a=norm(angle(q,arc.c));
    var d0=Math.abs(angDiff(a,norm(arc.a0))),d1=Math.abs(angDiff(a,norm(arc.a1)));
    return d0<d1?mul(t,-1):t;
  }
  function filletArcAt(P,r,T1,T2,dir1){
    var a1=angle(T1,P),a2=angle(T2,P),rad=unit(sub(T1,P));
    if(!rad)return null;
    var ccw=dir1?dot(left(rad),dir1)>=0:true;
    return ccw
      ?{t:"ARC",c:P.slice(),r:r,a0:a1,a1:a2}
      :{t:"ARC",c:P.slice(),r:r,a0:a2,a1:a1};
  }
  function segPrim(p1,p2,b){
    var d=sub(p2,p1),L=len(d),u,th,R,h,c;
    if(L<EPS)return null;
    b=finite(+b)?+b:0;
    if(Math.abs(b)<EPS)return {kind:"line",a:p1.slice(),b:p2.slice(),p1:p1.slice(),p2:p2.slice()};
    u=mul(d,1/L);
    th=4*Math.atan(b);
    R=L/(2*Math.sin(th/2));
    h=L/(2*Math.tan(th/2));
    c=add(mul(add(p1,p2),0.5),mul(left(u),h));
    if(!finite(R)||!finite(h)||!finite(c[0])||!finite(c[1])||Math.abs(R)<EPS)return null;
    return {kind:"arc",c:c,r:R,p1:p1.slice(),p2:p2.slice()};
  }
  function offsetPrim(pr,d){
    var u,n,nr,rp,u1,u2;
    if(pr.kind==="line"){
      u=unit(sub(pr.b,pr.a));
      if(!u)return null;
      n=mul(left(u),d);
      return {kind:"line",a:add(pr.a,n),b:add(pr.b,n),p1:add(pr.p1,n),p2:add(pr.p2,n)};
    }
    nr=pr.r-d;
    if(pr.r>0?nr<1e-7:nr>-1e-7)return null;
    rp=Math.abs(nr);
    u1=unit(sub(pr.p1,pr.c));
    u2=unit(sub(pr.p2,pr.c));
    if(!u1||!u2)return null;
    return {kind:"arc",c:pr.c.slice(),r:nr,p1:add(pr.c,mul(u1,rp)),p2:add(pr.c,mul(u2,rp))};
  }
  function primIntersect(p,q,ref){
    var pts=[],i,h,cc,L,A,u,dir,best,bd,dd;
    if(p.kind==="line"&&q.kind==="line"){
      h=lineLine(p.a,p.b,q.a,q.b,false);
      if(h.length)pts.push(h[0].p);
      else{
        u=unit(sub(p.b,p.a));
        if(u&&Math.abs(cross(u,sub(q.a,p.a)))<1e-7)pts.push(projOnLine(ref,p.a,p.b));
      }
    }else if(p.kind==="line"||q.kind==="line"){
      L=p.kind==="line"?p:q;
      A=p.kind==="line"?q:p;
      h=lineCircle(L.a,L.b,A.c,Math.abs(A.r),false);
      for(i=0;i<h.length;i++)pts.push(h[i].p);
    }else{
      cc=circleCircle(p.c,Math.abs(p.r),q.c,Math.abs(q.r));
      for(i=0;i<cc.length;i++)pts.push(cc[i]);
      if(!pts.length&&dist(p.c,q.c)<1e-7&&Math.abs(Math.abs(p.r)-Math.abs(q.r))<1e-7){
        dir=unit(sub(ref,p.c));
        if(dir)pts.push(add(p.c,mul(dir,Math.abs(p.r))));
      }
    }
    if(!pts.length)return null;
    best=pts[0];
    bd=dist(pts[0],ref);
    for(i=1;i<pts.length;i++){
      dd=dist(pts[i],ref);
      if(dd<bd){bd=dd;best=pts[i];}
    }
    return best;
  }
  function primBulge(pr,s,e){
    var a0,a1,sw;
    if(pr.kind==="line")return 0;
    a0=angle(s,pr.c);
    a1=angle(e,pr.c);
    sw=pr.r>0?norm(a1-a0):-norm(a0-a1);
    if(Math.abs(sw)<1e-6||Math.abs(sw)>360-1e-6)return null;
    return Math.tan(sw*PI/720);
  }
  function plineArea(e){
    var n=e.pts.length,bul=e.bul||[],lim=e.closed?n:n-1,sum=0,i,p1,p2,b,pr,R,th;
    for(i=0;i<lim;i++){
      p1=e.pts[i];p2=e.pts[(i+1)%n];b=finite(+bul[i])?+bul[i]:0;
      if(Math.abs(b)<EPS){sum+=cross(p1,p2)/2;continue;}
      pr=segPrim(p1,p2,b);
      if(!pr||pr.kind!=="arc")return null;
      R=Math.abs(pr.r);
      th=4*Math.atan(b);
      sum+=(R*R*th+pr.c[0]*(p2[1]-p1[1])-pr.c[1]*(p2[0]-p1[0]))/2;
    }
    return sum;
  }

  function trimArc(e,cutters,pick){
    var span=arcSpan(e),cutAngs=[],vs=[],uniq=[],out=[],i,j,k,hs,b,segs,v,a0,pv,idx;
    if(span<1e-7)return fail("القوس بطول صفر ولا يمكن قصه.");
    a0=norm(e.a0);
    for(i=0;i<cutters.length;i++){
      b=cutters[i];
      if(!validEntity(b))continue;
      if(b.t==="LINE"){
        hs=lineCircle(b.a,b.b,e.c,e.r,true);
        for(j=0;j<hs.length;j++)cutAngs.push(angle(hs[j].p,e.c));
      }else if(b.t==="CIRCLE"){
        hs=circleCircle(e.c,e.r,b.c,b.r);
        for(j=0;j<hs.length;j++)cutAngs.push(angle(hs[j],e.c));
      }else if(b.t==="ARC"){
        hs=circleCircle(e.c,e.r,b.c,b.r);
        for(j=0;j<hs.length;j++)
          if(onArcTol(angle(hs[j],b.c),b,1e-6))cutAngs.push(angle(hs[j],e.c));
      }else if(b.t==="PLINE"){
        segs=entitySegments(b);
        for(j=0;j<segs.length;j++){
          if(Math.abs((b.bul||[])[j]||0)>EPS){
            hs=bulgeSegmentIntersections(b,j,{kind:"circle",c:e.c,r:e.r});
            for(k=0;k<hs.length;k++)if(onArcTol(angle(hs[k],e.c),e,1e-6))cutAngs.push(angle(hs[k],e.c));
          }else{
            hs=lineCircle(segs[j].a,segs[j].b,e.c,e.r,true);
            for(k=0;k<hs.length;k++)cutAngs.push(angle(hs[k].p,e.c));
          }
        }
      }
    }
    vs.push(0);
    for(i=0;i<cutAngs.length;i++){
      v=norm(cutAngs[i]-a0);
      if(v>1e-6&&v<span-1e-6)vs.push(v);
    }
    vs.sort(function(x,y){return x-y;});
    for(i=0;i<vs.length;i++)
      if(!uniq.length||vs[i]-uniq[uniq.length-1]>1e-6)uniq.push(vs[i]);
    uniq.push(span);
    if(uniq.length<3)
      return fail("لم يتم العثور على تقاطع يقسم القوس إلى جزء قابل للقص.");
    pv=norm(norm(angle(pick,e.c))-a0);
    if(pv>span)pv=span;
    for(i=1;i<uniq.length-1;i++){
      if(Math.abs(pv-uniq[i])<=1e-6&&dist(pick,arcPointAt(e,norm(a0+uniq[i])))<=EPS)
        return fail("نقطة الاختيار تقع على حد فاصل بين جزأين؛ اختر نقطة داخل الجزء المطلوب قصه.");
    }
    idx=-1;
    for(i=0;i<uniq.length-1;i++)
      if(pv>=uniq[i]-1e-6&&pv<=uniq[i+1]+1e-6){idx=i;break;}
    if(idx<0)return fail("نقطة الاختيار خارج مدى القوس.");
    if(uniq[idx]>1e-6)
      out.push({t:"ARC",c:e.c.slice(),r:e.r,a0:a0,a1:norm(a0+uniq[idx])});
    if(uniq[idx+1]<span-1e-6)
      out.push({t:"ARC",c:e.c.slice(),r:e.r,a0:norm(a0+uniq[idx+1]),a1:norm(e.a1)});
    if(!out.length)
      return fail("نقطة الاختيار تحدد القوس بأكمله ولا يتبقى جزء قابل للقص.");
    return {result:out,changed:true,reason:""};
  }

  function extend(e,bounds,pick){
    if(!validEntity(e)||!Array.isArray(bounds)||!validPoint(pick))
      return fail("مدخلات التمديد غير صحيحة.");
    if(e.t==="LINE")return extendLine(e,bounds,pick);
    if(e.t==="ARC")return extendArc(e,bounds,pick);
    if(e.t==="PLINE")return extendPline(e,bounds,pick);
    return fail("التمديد مدعوم للخط LINE وللقوس ARC وللبولي لاين المفتوحة فقط.");
  }

  function arcBoundPoints(c,r,bounds){
    var out=[],i,j,k,hs,segs,b;
    for(i=0;i<bounds.length;i++){
      b=bounds[i];
      if(!validEntity(b))continue;
      if(b.t==="LINE"){
        hs=lineCircle(b.a,b.b,c,r,true);
        for(j=0;j<hs.length;j++)out.push(hs[j].p);
      }else if(b.t==="CIRCLE"){
        hs=circleCircle(c,r,b.c,b.r);
        for(j=0;j<hs.length;j++)out.push(hs[j]);
      }else if(b.t==="ARC"){
        hs=circleCircle(c,r,b.c,b.r);
        for(j=0;j<hs.length;j++)
          if(onArcTol(angle(hs[j],b.c),b,1e-6))out.push(hs[j]);
      }else if(b.t==="PLINE"){
        segs=entitySegments(b);
        for(j=0;j<segs.length;j++){
          if(Math.abs((b.bul||[])[j]||0)>EPS){
            hs=bulgeSegmentIntersections(b,j,{kind:"circle",c:c,r:r});
            for(k=0;k<hs.length;k++)out.push(hs[k]);
          }else{
            hs=lineCircle(segs[j].a,segs[j].b,c,r,true);
            for(k=0;k<hs.length;k++)out.push(hs[k].p);
          }
        }
      }
    }
    return out;
  }

  function extendArc(e,bounds,pick){
    var p0=arcPointAt(e,norm(e.a0)),p1=arcPointAt(e,norm(e.a1));
    var atA0=dist(pick,p0)<=dist(pick,p1);
    var cands=arcBoundPoints(e.c,e.r,bounds),i,a,delta,best=null,bestDelta=Infinity,na0,na1,span;
    if(!cands.length)
      return fail("لا يوجد تقاطع بين دائرة القوس والحدود المعطاة.");
    for(i=0;i<cands.length;i++){
      a=angle(cands[i],e.c);
      delta=atA0?norm(norm(e.a0)-a):norm(a-norm(e.a1));
      if(delta<1e-6||delta>360-1e-6)continue;
      if(delta<bestDelta){bestDelta=delta;best=a;}
    }
    if(best===null)
      return fail("لا يوجد تقاطع أمام الطرف المختار لتمديد القوس.");
    na0=atA0?best:norm(e.a0);
    na1=atA0?norm(e.a1):best;
    span=norm(na1-na0);
    if(span<1e-6||span>360-1e-6)
      return fail("التمديد يجعل القوس دائرة كاملة أو صفريًا، وهو غير ممثل كقوس.");
    return {
      result:{t:"ARC",c:e.c.slice(),r:e.r,a0:na0,a1:na1},
      changed:true,
      reason:""
    };
  }

  function extendPline(e,bounds,pick){
    var n,bul,atStart,i0,p1,p2,b,pts,nbul,i,j,k,hs,origin,other,d,best,bestT,t,hit,pr,ang1,ang2,a0,a1,extendAtA0,cands,bd,bestA,bestDelta,np,na0,na1,sw,nb,segs;
    if(e.closed)return fail("لا يمكن تمديد بولي لاين مقفولة؛ افتحها أولًا.");
    n=e.pts.length;
    bul=e.bul||[];
    atStart=dist(pick,e.pts[0])<=dist(pick,e.pts[n-1]);
    i0=atStart?0:n-2;
    p1=e.pts[i0];
    p2=e.pts[i0+1];
    b=finite(+bul[i0])?+bul[i0]:0;
    pts=e.pts.map(function(q){return q.slice();});
    nbul=[];
    for(i=0;i<bul.length;i++)nbul.push(finite(+bul[i])?+bul[i]:0);
    while(nbul.length<n-1)nbul.push(0);

    if(Math.abs(b)<EPS){
      origin=atStart?p1:p2;
      other=atStart?p2:p1;
      d=unit(sub(origin,other));
      if(!d)return fail("الضلع الطرفي بطول صفر ولا يمكن تمديده.");
      best=null;
      bestT=Infinity;
      for(i=0;i<bounds.length;i++){
        if(!validEntity(bounds[i]))continue;
        hit=intersectionsLineEntity(origin,add(origin,mul(d,1e9)),bounds[i]);
        for(j=0;j<hit.length;j++){
          t=dot(sub(hit[j],origin),d);
          if(t>EPS&&t<bestT){bestT=t;best=hit[j];}
        }
      }
      if(!best)
        return fail("لا يوجد تقاطع أمام الطرف المختار لتمديد البولي لاين.");
      pts[atStart?0:n-1]=best.slice();
      return {
        result:{t:"PLINE",pts:pts,closed:false,bul:nbul},
        changed:true,
        reason:""
      };
    }

    pr=segPrim(p1,p2,b);
    if(!pr||pr.kind!=="arc")
      return fail("الضلع الطرفي القوسي غير صالح للتمديد.");
    ang1=angle(p1,pr.c);
    ang2=angle(p2,pr.c);
    a0=b>0?ang1:ang2;
    a1=b>0?ang2:ang1;
    extendAtA0=b>0?atStart:!atStart;
    cands=arcBoundPoints(pr.c,Math.abs(pr.r),bounds);
    if(!cands.length)
      return fail("لا يوجد تقاطع بين قوس الضلع الطرفي والحدود المعطاة.");
    bestA=null;
    bestDelta=Infinity;
    for(i=0;i<cands.length;i++){
      var aa=angle(cands[i],pr.c);
      var dl=extendAtA0?norm(norm(a0)-aa):norm(aa-norm(a1));
      if(dl<1e-6||dl>360-1e-6)continue;
      if(dl<bestDelta){bestDelta=dl;bestA=aa;}
    }
    if(bestA===null)
      return fail("لا يوجد تقاطع أمام الطرف المختار لتمديد الضلع القوسي.");
    np=add(pr.c,[Math.abs(pr.r)*Math.cos(bestA*PI/180),Math.abs(pr.r)*Math.sin(bestA*PI/180)]);
    na0=extendAtA0?bestA:norm(a0);
    na1=extendAtA0?norm(a1):bestA;
    sw=norm(na1-na0);
    if(sw<1e-6||sw>360-1e-6)
      return fail("التمديد يحوّل الضلع القوسي إلى دائرة كاملة، وهو غير ممثل.");
    nb=b>0?Math.tan(sw*PI/720):-Math.tan(sw*PI/720);
    pts[atStart?0:n-1]=np;
    nbul[i0]=nb;
    return {
      result:{t:"PLINE",pts:pts,closed:false,bul:nbul},
      changed:true,
      reason:""
    };
  }

  function swapFillet(res){
    if(res&&res.changed&&res.result&&res.result.length===2)res.result=[res.result[1],res.result[0]];
    return res;
  }

  function filletLineArc(L,A,r){
    var v=unit(sub(L.b,L.a)),n,refs=[],hits,onA,cands=[],i,j,side,rr,base,hs,P,t,T1,T2,dc,sc,best=null,bestScore=Infinity,bestInfo=null,Lt,At,fa,far,dir1;
    if(!v)return fail("الخط بطول صفر لا يصلح للفيلت.");
    n=left(v);
    hits=lineCircle(L.a,L.b,A.c,A.r,false);
    onA=[];
    for(i=0;i<hits.length;i++)
      if(onArcTol(angle(hits[i].p,A.c),A,1e-6))onA.push(hits[i].p);
    if(onA.length)refs=onA;
    else if(hits.length){for(i=0;i<hits.length;i++)refs.push(hits[i].p);}
    else refs=[projOnLine(A.c,L.a,L.b)];

    for(side=1;side>=-1;side-=2){
      base=add(L.a,mul(n,side*r));
      for(j=0;j<2;j++){
        rr=j===0?A.r+r:Math.abs(A.r-r);
        if(rr<EPS)continue;
        hs=lineCircle(base,add(base,v),A.c,rr,false);
        for(i=0;i<hs.length;i++)cands.push(hs[i].p);
      }
    }
    if(!cands.length)
      return fail("لا يوجد مركز فيلت يلامس الخط والقوس بهذا النصف قطر.");

    for(i=0;i<cands.length;i++){
      P=cands[i];
      t=lineParam(P,L.a,L.b);
      if(t<-1e-6||t>1+1e-6)continue;
      T1=add(L.a,mul(sub(L.b,L.a),t));
      dc=dist(P,A.c);
      if(dc<EPS)continue;
      T2=add(A.c,mul(unit(sub(P,A.c)),A.r));
      if(!onArcTol(angle(T2,A.c),A,1e-6))continue;
      if(near(T1,T2))continue;
      sc=Infinity;
      for(j=0;j<refs.length;j++)sc=Math.min(sc,dist(P,refs[j]));
      if(sc<bestScore){bestScore=sc;best=P;bestInfo={T1:T1,T2:T2};}
    }
    if(!best)
      return fail("لا يوجد فيلت صالح: نقاط التماس تقع خارج امتداد الخط أو خارج مدى القوس.");

    Lt=trimLineTo(L,bestInfo.T1);
    if(near(Lt.a,Lt.b))return fail("الفيلت يجعل الخط صفري الطول.");
    At=trimArcTo(A,angle(bestInfo.T2,A.c));
    if(!At||arcSpan(At)<1e-7)return fail("الفيلت يجعل القوس صفري الطول.");
    far=dist(bestInfo.T1,L.a)<=dist(bestInfo.T1,L.b)?L.b:L.a;
    dir1=unit(sub(bestInfo.T1,far));
    fa=filletArcAt(best,r,bestInfo.T1,bestInfo.T2,dir1);
    if(!fa)return fail("تعذر بناء قوس الفيلت.");
    return {result:[Lt,At],arc:fa,changed:true,reason:""};
  }

  function filletArcArc(A1,A2,r){
    var refs=[],u,q1,q2,cands=[],i,j,k,ps,r1s,r2s,P,T1,T2,d1,d2,sc,best=null,bestScore=Infinity,bestInfo=null,At1,At2,fa,dir1;
    refs=circleCircle(A1.c,A1.r,A2.c,A2.r);
    if(!refs.length){
      u=unit(sub(A2.c,A1.c));
      if(!u)return fail("القوسان متحدا المركز ولا يمكن فيلتهما.");
      q1=add(A1.c,mul(u,A1.r));
      q2=add(A2.c,mul(u,-A2.r));
      refs=[mul(add(q1,q2),0.5)];
    }
    r1s=[A1.r+r,Math.abs(A1.r-r)];
    r2s=[A2.r+r,Math.abs(A2.r-r)];
    for(i=0;i<2;i++)for(j=0;j<2;j++){
      if(r1s[i]<EPS||r2s[j]<EPS)continue;
      ps=circleCircle(A1.c,r1s[i],A2.c,r2s[j]);
      for(k=0;k<ps.length;k++)cands.push(ps[k]);
    }
    if(!cands.length)
      return fail("لا يوجد مركز فيلت يلامس القوسين بهذا النصف قطر.");

    for(i=0;i<cands.length;i++){
      P=cands[i];
      d1=dist(P,A1.c);
      d2=dist(P,A2.c);
      if(d1<EPS||d2<EPS)continue;
      T1=add(A1.c,mul(unit(sub(P,A1.c)),A1.r));
      T2=add(A2.c,mul(unit(sub(P,A2.c)),A2.r));
      if(!onArcTol(angle(T1,A1.c),A1,1e-6))continue;
      if(!onArcTol(angle(T2,A2.c),A2,1e-6))continue;
      if(near(T1,T2))continue;
      sc=Infinity;
      for(j=0;j<refs.length;j++)sc=Math.min(sc,dist(P,refs[j]));
      if(sc<bestScore){bestScore=sc;best=P;bestInfo={T1:T1,T2:T2};}
    }
    if(!best)
      return fail("لا يوجد فيلت صالح: نقاط التماس تقع خارج مدى أحد القوسين.");

    At1=trimArcTo(A1,angle(bestInfo.T1,A1.c));
    At2=trimArcTo(A2,angle(bestInfo.T2,A2.c));
    if(!At1||!At2||arcSpan(At1)<1e-7||arcSpan(At2)<1e-7)
      return fail("الفيلت يجعل أحد القوسين صفري الطول.");
    dir1=arcTangentToward(A1,bestInfo.T1);
    fa=filletArcAt(best,r,bestInfo.T1,bestInfo.T2,dir1);
    if(!fa)return fail("تعذر بناء قوس الفيلت.");
    return {result:[At1,At2],arc:fa,changed:true,reason:""};
  }

  function validEntity(e){
    if(!e||typeof e!=="object")return false;
    if(e.t==="LINE")return validPoint(e.a)&&validPoint(e.b)&&!near(e.a,e.b);
    if(e.t==="CIRCLE")return validPoint(e.c)&&finite(+e.r)&&e.r>0;
    if(e.t==="ARC")return validPoint(e.c)&&finite(+e.r)&&e.r>0&&finite(+e.a0)&&finite(+e.a1)&&norm(e.a0)!==norm(e.a1);
    if(e.t==="PLINE")return e.pts&&e.pts.length>=2&&e.pts.every(validPoint)&&typeof e.closed==="boolean"&&
      (!e.bul||e.bul.length===e.pts.length||(!e.closed&&e.bul.length===e.pts.length-1));
    return false;
  }

  function lineLine(a,b,c,d,segments){
    var r=sub(b,a),s=sub(d,c),den=cross(r,s),q=sub(c,a),t,u;
    if(Math.abs(den)<EPS)return [];
    t=cross(q,s)/den;
    u=cross(q,r)/den;
    if(segments&&(t<-EPS||t>1+EPS||u<-EPS||u>1+EPS))return [];
    return [{p:add(a,mul(r,t)),t:t,u:u}];
  }

  function lineCircle(a,b,c,r,segments){
    var d=sub(b,a),f=sub(a,c);
    var A=dot(d,d),B=2*dot(f,d),C=dot(f,f)-r*r;
    var disc=B*B-4*A*C,out=[];
    if(disc<-EPS)return out;
    if(disc<0)disc=0;
    var sq=Math.sqrt(disc);
    var ts=[(-B-sq)/(2*A),(-B+sq)/(2*A)];
    ts.forEach(function(t){
      if(!segments||(t>=-EPS&&t<=1+EPS)){
        var p=add(a,mul(d,t));
        if(!out.length||!near(out[out.length-1].p,p))out.push({p:p,t:t});
      }
    });
    return out;
  }

  function entitySegments(e){
    var out=[],i,n=e.pts.length,lim=e.closed?n:n-1;
    for(i=0;i<lim;i++)out.push({a:e.pts[i],b:e.pts[(i+1)%n]});
    return out;
  }

  function bulgeArcContains(seg,p){
    if(Math.abs(seg.bul)<EPS)return false;
    var pr=segPrim(seg.a,seg.b,seg.bul);
    if(!pr||pr.kind!=="arc"||Math.abs(dist(p,pr.c)-Math.abs(pr.r))>1e-6)return false;
    var a0=angle(seg.a,pr.c),a1=angle(seg.b,pr.c),a=angle(p,pr.c);
    return seg.bul>0?onArc(a,{a0:a0,a1:a1},false):onArc(a,{a0:a1,a1:a0},false);
  }

  // Read a PLINE bulge directly; entitySegments remains the legacy straight-edge path.
  function bulgeSegmentIntersections(e,index,target){
    var n=e.pts.length,seg={a:e.pts[index],b:e.pts[(index+1)%n],bul:(e.bul||[])[index]||0};
    var pr=segPrim(seg.a,seg.b,seg.bul),hits=[];
    if(!pr||pr.kind!=="arc")return hits;
    if(target.kind==="circle")hits=circleCircle(target.c,target.r,pr.c,Math.abs(pr.r));
    else if(target.kind==="line")hits=lineCircle(target.a,target.b,pr.c,Math.abs(pr.r),true).map(function(x){return x.p;});
    return hits.filter(function(p){return bulgeArcContains(seg,p);});
  }

  function intersectionsLineEntity(a,b,e){
    var h;
    if(e.t==="LINE")
      return lineLine(a,b,e.a,e.b,true).map(function(x){return x.p;});

    if(e.t==="CIRCLE"||e.t==="ARC"){
      h=lineCircle(a,b,e.c,e.r,true);
      var out=[];
      h.forEach(function(x){
        if(e.t==="CIRCLE"||onArc(angle(x.p,e.c),e,false))out.push(x.p);
      });
      return out;
    }

    if(e.t==="PLINE"){
      var points=[];
      entitySegments(e).forEach(function(s,i){
        if(Math.abs((e.bul||[])[i]||0)>EPS)bulgeSegmentIntersections(e,i,{kind:"line",a:a,b:b}).forEach(function(p){points.push(p);});
        else lineLine(a,b,s.a,s.b,true).forEach(function(x){points.push(x.p);});
      });
      return points;
    }
    return [];
  }

  function lineParam(p,a,b){
    return dot(sub(p,a),sub(b,a))/dot(sub(b,a),sub(b,a));
  }

  function sortUnique(xs){
    xs.sort(function(a,b){return a-b;});
    return xs.filter(function(x,i){return !i||Math.abs(x-xs[i-1])>EPS;});
  }

  /* ---------- TRIM on a PLINE target (0.31.250) ----------
     A polyline is cut by the same boundary kinds the LINE target accepts (LINE, ARC, CIRCLE, PLINE, straight or bulged),
     the piece under the pick point is removed, and the rest is kept as at most two polylines. The original points and
     bulges are carried over untouched; a cut inside a bulged side splits that arc in proportion - the same centre and
     radius, a shorter sweep - so a side never gains a bulge and a straight side never becomes an arc. The whole trim is
     one undo snapshot (Doc.trim takes it), so one undo puts the polyline back with the same points and the same bulges.
     Anything it cannot do exactly is refused with a sentence: a trim never eats geometry silently. */

  function plSegCount(e){var n=e.pts.length;return e.closed?n:n-1;}

  function plSegAt(e,i){
    var n=e.pts.length,a=e.pts[i],b=e.pts[(i+1)%n],bul=+((e.bul||[])[i]||0),pr;
    if(!validPoint(a)||!validPoint(b))return null;
    pr=segPrim(a,b,bul);
    return pr?{i:i,a:a,b:b,bul:bul,pr:pr}:null;
  }

  function plSweep(seg){return 4*Math.atan(seg.bul);}

  // the point at fraction t of a side; the two ends come back exactly as the stored points
  function plPointAt(seg,t){
    var pr=seg.pr,a0,R,a;
    if(t<=1e-12)return seg.a.slice();
    if(t>=1-1e-12)return seg.b.slice();
    if(pr.kind==="line")return add(pr.a,mul(sub(pr.b,pr.a),t));
    a0=Math.atan2(pr.p1[1]-pr.c[1],pr.p1[0]-pr.c[0]);R=Math.abs(pr.r);
    a=a0+plSweep(seg)*t;
    return [pr.c[0]+R*Math.cos(a),pr.c[1]+R*Math.sin(a)];
  }

  // t of a point along a side (0 at its start, 1 at its end); a point off the side falls outside 0..1
  function plParamOnSeg(seg,p){
    var pr=seg.pr,d,dd,t,th,a0,ap;
    if(pr.kind==="line"){
      d=sub(pr.b,pr.a);dd=dot(d,d);
      if(dd<EPS)return null;
      return dot(sub(p,pr.a),d)/dd;
    }
    th=plSweep(seg);
    if(Math.abs(th)<1e-12)return null;
    a0=Math.atan2(pr.p1[1]-pr.c[1],pr.p1[0]-pr.c[0]);
    ap=Math.atan2(p[1]-pr.c[1],p[0]-pr.c[0]);
    d=ap-a0;
    while(d>PI)d-=2*PI;
    while(d<=-PI)d+=2*PI;
    if(th>0&&d<0)d+=2*PI;
    if(th<0&&d>0)d-=2*PI;
    return d/th;
  }

  // the bulge of the part of a side between t1 and t2; a whole side keeps its own number untouched
  function plSubBulge(seg,t1,t2){
    if(t1<=1e-12&&t2>=1-1e-12)return seg.bul;
    if(Math.abs(seg.bul)<1e-12)return 0;
    return Math.tan(plSweep(seg)*(t2-t1)/4);
  }

  function plOnPrim(pr,bul,p){
    var t=plParamOnSeg({a:pr.p1,b:pr.p2,bul:bul,pr:pr},p);
    return t!==null&&t>=-1e-6&&t<=1+1e-6;
  }

  // where one side of the target meets one cutting edge, as {t,p} on that side
  function plSegHits(seg,cut){
    var pr=seg.pr,out=[],i,lim,n,cb,cp,arc;
    function push(p){
      var t=plParamOnSeg(seg,p),q,k;
      if(t===null||t<-1e-7||t>1+1e-7)return;
      t=t<0?0:(t>1?1:t);
      q=plPointAt(seg,t);
      if(dist(p,q)>1e-5)return;
      for(k=0;k<out.length;k++)if(dist(out[k].p,q)<1e-6)return;
      out.push({t:t,p:q});
    }
    if(cut.t==="LINE"){
      if(pr.kind==="line")lineLine(pr.a,pr.b,cut.a,cut.b,true).forEach(function(x){push(x.p);});
      else lineCircle(cut.a,cut.b,pr.c,Math.abs(pr.r),true).forEach(function(x){push(x.p);});
    }else if(cut.t==="ARC"||cut.t==="CIRCLE"){
      arc=cut.t==="ARC"?cut:null;
      if(pr.kind==="line")
        lineCircle(pr.a,pr.b,cut.c,cut.r,true).forEach(function(x){if(!arc||onArc(angle(x.p,arc.c),arc,false))push(x.p);});
      else
        circleCircle(pr.c,Math.abs(pr.r),cut.c,cut.r).forEach(function(x){if(!arc||onArc(angle(x,arc.c),arc,false))push(x);});
    }else if(cut.t==="PLINE"){
      n=cut.pts.length;lim=cut.closed?n:n-1;
      for(i=0;i<lim;i++){
        cb=+((cut.bul||[])[i]||0);cp=segPrim(cut.pts[i],cut.pts[(i+1)%n],cb);
        if(!cp)continue;
        if(cp.kind==="line"&&pr.kind==="line")lineLine(pr.a,pr.b,cp.a,cp.b,true).forEach(function(x){push(x.p);});
        else if(cp.kind==="line")lineCircle(cp.a,cp.b,pr.c,Math.abs(pr.r),true).forEach(function(x){push(x.p);});
        else if(pr.kind==="line")lineCircle(pr.a,pr.b,cp.c,Math.abs(cp.r),true).forEach(function(x){if(plOnPrim(cp,cb,x.p))push(x.p);});
        else circleCircle(pr.c,Math.abs(pr.r),cp.c,Math.abs(cp.r)).forEach(function(x){if(plOnPrim(cp,cb,x))push(x);});
      }
    }
    return out;
  }

  // the polyline from path parameter p1 to p2 (p1<p2, p2 at most the number of sides)
  // pt1/pt2 carry the exact intersection point when that end of the piece is a cut, so the two kept pieces meet on the
  // very same point instead of on a re-derived one (a cut at 0.55 of a 20 unit side lands on 9, not on 9.000000000000004)
  function plPiece(segs,p1,p2,pt1,pt2){
    var m=segs.length,i1,i2,t1,t2,out=[],ob=[],k,a,b,endP;
    if(!(p2-p1>1e-9))return null;
    if(p1<=1e-9){i1=0;t1=0;}else{i1=Math.floor(p1);t1=p1-i1;}
    if(p2>=m-1e-9){i2=m-1;t2=1;}else{i2=Math.floor(p2);t2=p2-i2;}
    if(i1>i2||(i1===i2&&t2-t1<=1e-9))return null;
    out.push(pt1?pt1.slice():(t1<=1e-12?segs[i1].a.slice():plPointAt(segs[i1],t1)));
    for(k=i1;k<=i2;k++){
      a=(k===i1)?t1:0;b=(k===i2)?t2:1;
      if(b-a<=1e-9)continue;
      endP=(pt2&&k===i2)?pt2.slice():((b>=1-1e-12)?segs[k].b.slice():plPointAt(segs[k],b));
      ob.push(plSubBulge(segs[k],a,b));
      out.push(endP);
    }
    if(out.length<2)return null;
    while(ob.length<out.length-1)ob.push(0);
    ob.length=out.length-1;
    return {t:"PLINE",pts:out,bul:ob,closed:false};
  }

  function trimPline(e,cutters,pick){
    var n=e.pts.length,m,i,j,k,q,s,c,hits,key,dup,keys=[],segs=[],pickSeg=-1,pickT=0,best=Infinity,t,d,pk,lo=null,hi=null,pieces=[],ext,out=[],pc;
    if(!Array.isArray(e.pts)||n<2)return fail("البولي لاين لا يحتوي أضلاعًا صالحة.");
    m=plSegCount(e);
    if(m<1)return fail("البولي لاين لا يحتوي أضلاعًا صالحة.");
    for(i=0;i<m;i++){
      s=plSegAt(e,i);
      if(!s)return fail("البولي لاين يحتوي ضلعًا بطول صفر ولا يمكن قصه.");
      segs.push(s);
    }

    for(j=0;j<cutters.length;j++){
      c=cutters[j];
      if(!c||!validEntity(c))continue;
      if(c.t!=="LINE"&&c.t!=="ARC"&&c.t!=="CIRCLE"&&c.t!=="PLINE")continue;
      for(i=0;i<m;i++){
        hits=plSegHits(segs[i],c);
        for(k=0;k<hits.length;k++){
          key=i+hits[k].t;dup=false;
          for(q=0;q<keys.length;q++)if(Math.abs(keys[q].key-key)<1e-6||dist(keys[q].p,hits[k].p)<1e-6){dup=true;break;}
          if(!dup)keys.push({key:key,i:i,t:hits[k].t,p:hits[k].p});
        }
      }
    }
    keys.sort(function(x,y){return x.key-y.key;});

    for(i=0;i<m;i++){
      t=plParamOnSeg(segs[i],pick);
      if(t===null)continue;
      t=t<0?0:(t>1?1:t);
      d=dist(pick,plPointAt(segs[i],t));
      if(d<best-1e-9){best=d;pickSeg=i;pickT=t;}
    }
    if(pickSeg<0)return fail("لم يتم تحديد ضلع البولي لاين تحت نقطة الاختيار.");
    if(!keys.length)return fail("لم يتم العثور على تقاطع يقص البولي لاين.");

    pk=pickSeg+pickT;
    for(i=0;i<keys.length;i++)
      if(Math.abs(keys[i].key-pk)<1e-6)
        return fail("نقطة الاختيار تقع على حد فاصل بين جزأين؛ اختر نقطة داخل الجزء المطلوب قصه.");

    for(i=0;i<keys.length;i++){
      if(keys[i].key<pk-1e-6)lo=keys[i];
      if(keys[i].key>pk+1e-6&&hi===null)hi=keys[i];
    }
    if(!e.closed){
      if(lo)pieces.push({p1:0,p2:lo.key,pt1:null,pt2:lo.p});
      if(hi)pieces.push({p1:hi.key,p2:m,pt1:hi.p,pt2:null});
    }else{
      if(!lo)lo={key:keys[keys.length-1].key-m,p:keys[keys.length-1].p};
      if(!hi)hi={key:keys[0].key+m,p:keys[0].p};
      pieces.push({p1:hi.key,p2:lo.key+m,pt1:hi.p,pt2:lo.p});
    }

    ext=e.closed?segs.concat(segs):segs;
    for(i=0;i<pieces.length;i++){
      pc=plPiece(ext,pieces[i].p1,pieces[i].p2,pieces[i].pt1,pieces[i].pt2);
      if(pc&&pc.pts.length>=2)out.push(pc);
    }
    if(!out.length)return fail("القص سيزيل البولي لاين بالكامل؛ أضف تقاطعًا آخر لتحديد الجزء المطلوب قصه.");
    return {result:out,changed:true,reason:""};
  }

  function trim(e,cutters,pick){
    if(!validEntity(e)||!Array.isArray(cutters)||!validPoint(pick))
      return fail("مدخلات القص غير صحيحة.");

    if(e.t==="ARC")return trimArc(e,cutters,pick);
    if(e.t==="PLINE")return trimPline(e,cutters,pick);

    if(e.t!=="LINE")
      return fail("القص مدعوم للخط LINE وللقوس ARC فقط.");

    var ts=[0,1],i,j,pts;

    for(i=0;i<cutters.length;i++){
      if(!validEntity(cutters[i]))continue;
      pts=intersectionsLineEntity(e.a,e.b,cutters[i]);
      for(j=0;j<pts.length;j++)
        ts.push(lineParam(pts[j],e.a,e.b));
    }

    ts=sortUnique(ts);

    if(ts.length<3)
      return fail("لم يتم العثور على تقاطع يقسم الخط إلى جزء قابل للقص.");

    var tp=lineParam(pick,e.a,e.b),idx=-1;
    for(i=1;i<ts.length-1;i++){
      var boundary=add(e.a,mul(sub(e.b,e.a),ts[i]));
      if(Math.abs(tp-ts[i])<=EPS&&dist(pick,boundary)<=EPS)
        return fail("نقطة الاختيار تقع على حد فاصل بين جزأين؛ اختر نقطة داخل الجزء المطلوب قصه.");
    }

    for(i=0;i<ts.length-1;i++){
      if(tp>=ts[i]-EPS&&tp<=ts[i+1]+EPS){idx=i;break;}
    }

    if(idx<0)return fail("نقطة الاختيار خارج الخط.");

    var keep=[];
    if(idx>0){
      keep.push({
        t:"LINE",
        a:e.a.slice(),
        b:add(e.a,mul(sub(e.b,e.a),ts[idx]))
      });
    }

    if(idx<ts.length-2){
      keep.push({
        t:"LINE",
        a:add(e.a,mul(sub(e.b,e.a),ts[idx+1])),
        b:e.b.slice()
      });
    }

    keep=keep.filter(function(x){return !near(x.a,x.b);});

    return {result:keep,changed:true,reason:""};
  }

  function extendLine(e,bounds,pick){
    if(!validEntity(e)||e.t!=="LINE"||!Array.isArray(bounds)||!validPoint(pick))
      return fail("التمديد مدعوم للخط LINE فقط وبمدخلات صحيحة.");

    var da=dist(pick,e.a),db=dist(pick,e.b);
    var atA=da<db;
    var origin=atA?e.a:e.b;
    var other=atA?e.b:e.a;
    var d=unit(sub(origin,other));

    if(!d)return fail("طول الخط يساوي صفرًا.");

    var best=null,bestT=Infinity,i,j,pts;

    for(i=0;i<bounds.length;i++){
      if(!validEntity(bounds[i]))continue;

      pts=intersectionsLineEntity(
        origin,
        add(origin,mul(d,1e9)),
        bounds[i]
      );

      for(j=0;j<pts.length;j++){
        var t=dot(sub(pts[j],origin),d);
        if(t>EPS&&t<bestT){
          bestT=t;
          best=pts[j];
        }
      }
    }

    if(!best)return fail("لا يوجد تقاطع أمام الطرف المطلوب تمديده.");

    return {
      result:{
        t:"LINE",
        a:atA?best:e.a.slice(),
        b:atA?e.b.slice():best
      },
      changed:true,
      reason:""
    };
  }

  function lineIntersectionInfinite(l1,l2){
    var h=lineLine(l1.a,l1.b,l2.a,l2.b,false);
    return h.length?h[0].p:null;
  }

  function arcEntity(c,r,p0,p1,ccw){
    var a0=angle(p0,c),a1=angle(p1,c);
    return {
      t:"ARC",
      c:c.slice(),
      r:r,
      a0:ccw?a0:a1,
      a1:ccw?a1:a0
    };
  }

  function trimLineAt(p,l){
    return {t:"LINE",a:l.a.slice(),b:p.slice()};
  }

  function fillet(e1,e2,r){
    if(!validEntity(e1)||!validEntity(e2)||!finite(+r)||r<=0)
      return fail("نصف قطر الفيلت يجب أن يكون موجبًا والكيانات صحيحة.");

    if(e1.t==="LINE"&&e2.t==="LINE"){
      var ip=lineIntersectionInfinite(e1,e2);
      if(!ip)return fail("الخطان متوازيان أو لا يصلحان للفيلت.");
      var f1=dist(ip,e1.a)>dist(ip,e1.b)?e1.a:e1.b;
      var f2=dist(ip,e2.a)>dist(ip,e2.b)?e2.a:e2.b;
      var u1=unit(sub(f1,ip));
      var u2=unit(sub(f2,ip));
      if(!u1||!u2)return fail("أحد الخطين يبدأ من نقطة التقاطع فلا يصلح للفيلت.");
      var ang=Math.acos(Math.max(-1,Math.min(1,dot(u1,u2))));
      if(ang<EPS||Math.abs(PI-ang)<EPS)return fail("زاوية التقاطع لا تسمح بإنشاء فيلت.");
      var tangent=r/Math.tan(ang/2);
      var p1=add(ip,mul(u1,tangent));
      var p2=add(ip,mul(u2,tangent));
      var bis=unit(add(u1,u2));
      if(!bis)return fail("تعذر تحديد منصف الزاوية للفيلت.");
      var center=add(ip,mul(bis,r/Math.sin(ang/2)));
      var fa=filletArcAt(center,r,p1,p2,mul(u1,-1));
      if(!fa)return fail("تعذر بناء قوس الفيلت.");
      return {
        result:[trimLineTo(e1,p1),trimLineTo(e2,p2)],
        arc:fa,
        changed:true,
        reason:""
      };
    }

    if(e1.t==="LINE"&&e2.t==="ARC")return filletLineArc(e1,e2,r);
    if(e1.t==="ARC"&&e2.t==="LINE")return swapFillet(filletLineArc(e2,e1,r));
    if(e1.t==="ARC"&&e2.t==="ARC")return filletArcArc(e1,e2,r);

    return fail("الفيلت مدعوم بين خطين أو بين خط وقوس أو بين قوسين فقط.");
  }

  function chamfer(e1,e2,d1,d2){
    if(!validEntity(e1)||!validEntity(e2)||e1.t!=="LINE"||e2.t!=="LINE"||!finite(+d1)||!finite(+d2)||d1<0||d2<0)
      return fail("الشامفر مدعوم بين خطين وبمسافتين غير سالبتين.");

    var ip=lineIntersectionInfinite(e1,e2);
    if(!ip)return fail("الخطان متوازيان أو غير صالحين للشامفر.");

    var f1=dist(ip,e1.a)>dist(ip,e1.b)?e1.a:e1.b;
    var f2=dist(ip,e2.a)>dist(ip,e2.b)?e2.a:e2.b;
    var u1=unit(sub(f1,ip));
    var u2=unit(sub(f2,ip));
    if(!u1||!u2)return fail("أحد الخطين يبدأ من نقطة التقاطع فلا يصلح للشامفر.");

    var p1=add(ip,mul(u1,d1));
    var p2=add(ip,mul(u2,d2));

    return {
      result:[
        trimLineTo(e1,p1),
        trimLineTo(e2,p2),
        {t:"LINE",a:p1,b:p2}
      ],
      changed:true,
      reason:""
    };
  }

  function offset(e,d,side){
    if(!validEntity(e)||!finite(+d)||Math.abs(d)<EPS)
      return fail("المسافة أو الكيان غير صحيح.");

    side=side===-1||side==="right"||side==="R"?-1:1;

    if(e.t==="LINE"){
      var n=mul(left(unit(sub(e.b,e.a))),d*side);
      return {
        result:{t:"LINE",a:add(e.a,n),b:add(e.b,n)},
        changed:true,
        reason:""
      };
    }

    if(e.t==="CIRCLE"||e.t==="ARC"){
      var nr=e.r-d*side;
      if(nr<=EPS)
        return fail("الأوفست مستحيل: المسافة تجعل نصف القطر صفرًا أو سالبًا.");

      return {
        result:{t:e.t,c:e.c.slice(),r:nr,a0:e.a0,a1:e.a1},
        changed:true,
        reason:""
      };
    }

    if(e.t==="PLINE")return offsetPline(e,d*side);

    return fail("نوع الكيان غير مدعوم في الأوفست.");
  }

  function offsetPline(e,d){
    var n=e.pts.length,bul=e.bul||[],segCount,i,pr,op,off=[],verts=[],bl=[],v,b2,p1,p2;
    segCount=e.closed?n:n-1;
    for(i=0;i<segCount;i++){
      p1=e.pts[i];
      p2=e.pts[(i+1)%n];
      pr=segPrim(p1,p2,bul[i]);
      if(!pr)return fail("البولي لاين يحتوي ضلعًا بطول صفر لا يمكن أوفسته.");
      op=offsetPrim(pr,d);
      if(!op)
        return fail("الأوفست مستحيل: نصف قطر أحد أقواس البولي لاين يصبح صفرًا أو يقلب اتجاهه.");
      off.push(op);
    }
    if(!off.length)return fail("البولي لاين لا يحتوي أضلاعًا صالحة.");
    if(e.closed){
      for(i=0;i<segCount;i++){
        v=primIntersect(off[(i+segCount-1)%segCount],off[i],e.pts[i]);
        if(!v)
          return fail("تعذر إيجاد تقاطع بين ضلعي الأوفست المتتاليين عند الرأس "+(i+1)+".");
        verts.push(v);
      }
      for(i=0;i<segCount;i++){
        b2=primBulge(off[i],verts[i],verts[(i+1)%segCount]);
        if(b2===null)
          return fail("تعذر حساب bulge الضلع "+(i+1)+" بعد الأوفست.");
        bl.push(b2);
      }
    }else{
      verts.push(off[0].kind==="line"?off[0].a.slice():off[0].p1.slice());
      for(i=1;i<segCount;i++){
        v=primIntersect(off[i-1],off[i],e.pts[i]);
        if(!v)
          return fail("تعذر إيجاد تقاطع بين ضلعي الأوفست المتتاليين عند الرأس "+(i+1)+".");
        verts.push(v);
      }
      verts.push(off[segCount-1].kind==="line"?off[segCount-1].b.slice():off[segCount-1].p2.slice());
      for(i=0;i<segCount;i++){
        b2=primBulge(off[i],verts[i],verts[i+1]);
        if(b2===null)
          return fail("تعذر حساب bulge الضلع "+(i+1)+" بعد الأوفست.");
        bl.push(b2);
      }
    }
    for(i=0;i<verts.length;i++)
      if(!validPoint(verts[i]))return fail("ناتج الأوفست يحتوي نقطة غير صالحة.");
    /* Every offset side must still run the way its source side runs (a straight side) or bend the way it bends (an arc side). A side that has turned
       round, or shrunk to nothing, means the distance was more than the shape can take; the old code returned that shape anyway. */
    for(i=0;i<segCount;i++){
      var v1=verts[i],v2=verts[e.closed?(i+1)%segCount:i+1],q1=e.pts[i],q2=e.pts[(i+1)%n],b0=finite(+bul[i])?+bul[i]:0;
      if(Math.abs(b0)<EPS){
        if(!(dot(sub(v2,v1),sub(q2,q1))>EPS))return fail("الأوفست مستحيل: أحد الأضلاع ينعدم أو ينقلب عند هذه المسافة.");
      }else if(!(b0*bl[i]>0))return fail("الأوفست مستحيل: أحد الأضلاع القوسية ينعدم أو ينقلب عند هذه المسافة.");
    }
    if(e.closed){
      /* A closed polyline offset by more than it can take used to come back as a flat or turned-inside-out copy (a 10x5 rectangle offset 3 inward
         gave a rectangle with negative height) with changed:true. The signed area tells: an inward offset must keep the orientation and shrink,
         an outward one must keep the orientation and grow. Anything else is refused. */
      var a0=plineArea(e),a1=plineArea({pts:verts,closed:true,bul:bl});
      if(a0!==null&&a1!==null&&Math.abs(a0)>EPS){
        var inward=d*(a0>0?1:-1)>0;
        if(!(a0*a1>0)||(inward?Math.abs(a1)>=Math.abs(a0):Math.abs(a1)<=Math.abs(a0))||Math.abs(a1)<EPS)
          return fail("الأوفست مستحيل: المسافة تنهي الشكل المقفول أو تقلبه.");
      }
    }
    return {
      result:{t:"PLINE",pts:verts,closed:e.closed,bul:bl},
      changed:true,
      reason:""
    };
  }

  function selftest(){
    var npass=0,nfail=0,fails=[],r,x,e0,e1,area0,area1,i,pl;
    function ap(a,b,t){return finite(a)&&finite(b)&&Math.abs(a-b)<=(t||1e-6);}
    function pp(a,b,t){return !!a&&!!b&&ap(a[0],b[0],t)&&ap(a[1],b[1],t);}
    function chk(name,cond){
      if(cond){npass++;console.log("PASS  "+name);}
      else{nfail++;fails.push(name);console.log("FAIL  "+name);}
    }
    function endSet(arc){
      var q0=arcPointAt(arc,arc.a0),q1=arcPointAt(arc,arc.a1);
      return {q0:q0,q1:q1};
    }

    /* ===== القص TRIM (سلوك قائم، للتأكد من عدم كسره) ===== */
    /* خط (0,0)-(10,0) قاطع رأسي x=4، اختيار (8,0) → يبقى (0,0)-(4,0) */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[{t:"LINE",a:[4,-2],b:[4,2]}],[8,0]);
    chk("trim LINE by LINE -> (0,0)-(4,0)",
      r.changed&&r.result.length===1&&pp(r.result[0].a,[0,0])&&pp(r.result[0].b,[4,0]));

    /* دائرة c(5,0) r=1 تقطع الخط عند (4,0) و(6,0)، اختيار (5,0) → قطعتان */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[{t:"CIRCLE",c:[5,0],r:1}],[5,0]);
    chk("trim LINE by CIRCLE -> 2 pieces at x=4 and x=6",
      r.changed&&r.result.length===2&&pp(r.result[0].b,[4,0])&&pp(r.result[1].a,[6,0]));

    /* قوس c(5,0) r=1 من 45° لـ135°: تقاطعه مع y=0 عند 180° و0° أي خارج مداه → لا قص */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[{t:"ARC",c:[5,0],r:1,a0:45,a1:135}],[8,0]);
    chk("trim LINE by ARC outside arc range -> unchanged",!r.changed);

    /* بولي لاين [[4,-1],[4,1]] كقاطع → يبقى (0,0)-(4,0) */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[{t:"PLINE",pts:[[4,-1],[4,1]],closed:false}],[8,0]);
    chk("trim LINE by PLINE -> (0,0)-(4,0)",r.changed&&pp(r.result[0].b,[4,0]));

    /* بدون قواطع → لا تغيير */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[],[8,0]);
    chk("trim LINE without cutters -> unchanged",!r.changed);

    /* اختيار (2,0) → يبقى (4,0)-(10,0) */
    r=trim({t:"LINE",a:[0,0],b:[10,0]},[{t:"LINE",a:[4,-2],b:[4,2]}],[2,0]);
    chk("trim LINE pick other side -> (4,0)-(10,0)",
      r.changed&&pp(r.result[0].a,[4,0])&&pp(r.result[0].b,[10,0]));

    /* ===== القص للقوس (جديد) ===== */
    /* قوس c(0,0) r=5 من 0° لـ180°، قاطع الخط (0,0)-(0,10) يقطعه عند (0,5) أي 90°.
       نقطة الاختيار (5,0) هي 0°، والقص يزيل الجزء المختار [0°,90°] فيبقى [90°,180°]. */
    r=trim({t:"ARC",c:[0,0],r:5,a0:0,a1:180},[{t:"LINE",a:[0,0],b:[0,10]}],[5,0]);
    chk("trim ARC at 90deg keeps 90..180",
      r.changed&&r.result.length===1&&r.result[0].t==="ARC"&&ap(r.result[0].a0,90)&&ap(r.result[0].a1,180)&&ap(r.result[0].r,5));

    /* نفس القوس مع اختيار (-3.5355,3.5355) أي 135° داخل [90°,180°] → يزيل ذلك الجزء ويبقى [0°,90°] */
    r=trim({t:"ARC",c:[0,0],r:5,a0:0,a1:180},[{t:"LINE",a:[0,0],b:[0,10]}],[-3.5355,3.5355]);
    chk("trim ARC pick inside 90..180 keeps 0..90",
      r.changed&&r.result.length===1&&ap(r.result[0].a0,0)&&ap(r.result[0].a1,90));

    /* قاطع لا يمس دائرة القوس (y=-6 مع r=5) → لا قص */
    r=trim({t:"ARC",c:[0,0],r:5,a0:0,a1:180},[{t:"LINE",a:[-10,-6],b:[10,-6]}],[5,0]);
    chk("trim ARC with non crossing cutter -> unchanged",!r.changed);

    /* قوس مقفول كامل (نصف قطر 5) بقاطع دائرة c(0,0) r=5 → نفس الدائرة، لا قطع */
    r=trim({t:"ARC",c:[0,0],r:5,a0:0,a1:180},[{t:"CIRCLE",c:[0,0],r:5}],[5,0]);
    chk("trim ARC by coincident CIRCLE -> unchanged",!r.changed);

    /* ===== التمديد EXTEND للخط (قائم) ===== */
    /* خط (0,0)-(2,0) حد رأسي x=-5 اختيار (0,0) → (-5,0)-(2,0) */
    r=extend({t:"LINE",a:[0,0],b:[2,0]},[{t:"LINE",a:[-5,-2],b:[-5,2]}],[0,0]);
    chk("extend LINE endpoint A -> (-5,0)-(2,0)",
      r.changed&&pp(r.result.a,[-5,0])&&pp(r.result.b,[2,0]));

    /* حد دائرة c(6,0) r=1 → نهاية الخط عند (5,0) */
    r=extend({t:"LINE",a:[0,0],b:[2,0]},[{t:"CIRCLE",c:[6,0],r:1}],[3,0]);
    chk("extend LINE to CIRCLE -> b=(5,0)",r.changed&&pp(r.result.b,[5,0]));

    /* حد قوس لا يمر أمام الطرف (180° ليست داخل 45..135) → لا تمديد */
    r=extend({t:"LINE",a:[0,0],b:[2,0]},[{t:"ARC",c:[5,0],r:1,a0:45,a1:135}],[3,0]);
    chk("extend LINE to ARC behind -> unchanged",!r.changed);

    /* حد بولي لاين [[4,-1],[4,1]] → b=(4,0) */
    r=extend({t:"LINE",a:[0,0],b:[2,0]},[{t:"PLINE",pts:[[4,-1],[4,1]],closed:false}],[3,0]);
    chk("extend LINE to PLINE -> b=(4,0)",r.changed&&pp(r.result.b,[4,0]));

    /* ===== التمديد للقوس (جديد) ===== */
    /* قوس c(0,0) r=5 من 0° لـ45°، حد أفقي y=5 يمس الدائرة عند (0,5) أي 90°.
       الطرف المختار (3.5355,3.5355) هو 45°، والزاوية التالية أمامه 90° → a1=90° */
    r=extend({t:"ARC",c:[0,0],r:5,a0:0,a1:45},[{t:"LINE",a:[-10,5],b:[10,5]}],[3.5355,3.5355]);
    chk("extend ARC 0..45 with y=5 -> a1=90",
      r.changed&&r.result.t==="ARC"&&ap(r.result.a0,0)&&ap(r.result.a1,90)&&ap(r.result.r,5));

    /* قوس c(0,0) r=5 من 0° لـ90°، حد هو محور y من (0,-10) لـ(0,10) يقطعه عند 90° و270°.
       الطرف المختار (5,0) هو 0°، نمتد عكس عقارب الساعة للخلف إلى 270° → a0=270 وa1=90 (زاوية معيارية) */
    r=extend({t:"ARC",c:[0,0],r:5,a0:0,a1:90},[{t:"LINE",a:[0,-10],b:[0,10]}],[5,0]);
    chk("extend ARC backwards -> a0=270 a1=90",
      r.changed&&ap(r.result.a0,270)&&ap(r.result.a1,90));

    /* حد بعيد عن دائرة القوس تمامًا (y=-6 مع نصف قطر 5) → لا تقاطع أصلًا */
    r=extend({t:"ARC",c:[0,0],r:5,a0:0,a1:45},[{t:"LINE",a:[-10,-6],b:[10,-6]}],[3.5355,3.5355]);
    chk("extend ARC with bound behind -> unchanged",!r.changed);

    /* حد مماس عند x=5 يمس الدائرة عند (5,0) أي 0°: المد من 45° للأمام يصل 0° فيصير القوس دائرة كاملة → يرفض */
    r=extend({t:"ARC",c:[0,0],r:5,a0:0,a1:45},[{t:"LINE",a:[5,-10],b:[5,10]}],[3.5355,3.5355]);
    chk("extend ARC into full circle -> rejected",!r.changed&&r.reason.length>0);

    /* ===== التمديد للبولي لاين (جديد) ===== */
    /* [[0,0],[10,0],[10,10]] الضلع الطرفي رأسي من (10,0) لـ(10,10)،
       حد أفقي y=20 من (-5,20) لـ(25,20) → آخر نقطة (10,20) */
    r=extend({t:"PLINE",pts:[[0,0],[10,0],[10,10]],closed:false,bul:[0,0,0]},
             [{t:"LINE",a:[-5,20],b:[25,20]}],[10,10]);
    chk("extend PLINE last vertex -> (10,20)",
      r.changed&&r.result.pts.length===3&&pp(r.result.pts[2],[10,20]));

    /* نفس البولي لاين لكن اختيار (0,0) مع حد رأسي x=-5 → أول نقطة (-5,0) */
    r=extend({t:"PLINE",pts:[[0,0],[10,0]],closed:false,bul:[0,0]},
             [{t:"LINE",a:[-5,-5],b:[-5,5]}],[0,0]);
    chk("extend PLINE first vertex -> (-5,0)",
      r.changed&&pp(r.result.pts[0],[-5,0])&&pp(r.result.pts[1],[10,0]));

    /* بولي لاين مقفولة → يرفض بالعربي */
    r=extend({t:"PLINE",pts:[[0,0],[10,0],[10,10]],closed:true,bul:[0,0,0]},
             [{t:"LINE",a:[20,-5],b:[20,5]}],[10,10]);
    chk("extend closed PLINE -> rejected",!r.changed&&r.reason.length>0);

    /* ضلع طرفي قوسي: [[0,0],[10,0]] bulge=0.4142136 (قوس 90° مركزه (5,5) r=7.0710678).
       حد أفقي y=6 يقطع الدائرة عند (12,6) [زاوية 8.13°] و(-2,6) [171.87°].
       المد من 315° للأمام يصل 8.13° → النقطة (12,6)، والزاوية الجديدة 225°→8.13° = 143.13°
       فالبولج = tan(143.13/4) = 0.7207592 */
    r=extend({t:"PLINE",pts:[[0,0],[10,0]],closed:false,bul:[0.4142135623730951,0]},
             [{t:"LINE",a:[-20,6],b:[20,6]}],[10,0]);
    chk("extend bulged PLINE segment to (12,6) bul=0.7207592",
      r.changed&&pp(r.result.pts[1],[12,6],1e-6)&&ap(r.result.bul[0],0.7207592200561262,1e-6));

    /* ===== الفيلت LINE-LINE (مصحّح) ===== */
    /* خط (0,0)-(10,0) وخط (10,0)-(10,10) بـr=1: نقطة الالتقاء (10,0)، والمركز على منصف
       الزاوية القائمة على مسافة 1 من كل خط → (9,1)، ونقطتا التماس (9,0) و(10,1). */
    r=fillet({t:"LINE",a:[0,0],b:[10,0]},{t:"LINE",a:[10,0],b:[10,10]},1);
    e0=r.arc?endSet(r.arc):null;
    chk("fillet LINE-LINE r=1 -> center (9,1) r=1",
      r.changed&&r.arc&&pp(r.arc.c,[9,1])&&ap(r.arc.r,1));
    chk("fillet LINE-LINE r=1 tangent points (9,0) and (10,1)",
      !!e0&&((pp(e0.q0,[9,0])&&pp(e0.q1,[10,1]))||(pp(e0.q0,[10,1])&&pp(e0.q1,[9,0]))));
    chk("fillet LINE-LINE r=1 trims to (0,0)-(9,0) and (10,1)-(10,10)",
      r.changed&&r.result.length===2&&pp(r.result[0].a,[0,0])&&pp(r.result[0].b,[9,0])&&
      pp(r.result[1].a,[10,1])&&pp(r.result[1].b,[10,10]));
    /* خط (0,0)-(10,0) وخط (10,0)-(0,10) بـr=1: الزاوية الداخلية 45° فمسافة التماس من الرأس
       1/tan(22.5°) = 2.4142136 → (7.5857864,0) و(8.2928932,1.7071068)، والمركز (7.5857864,1). */
    r=fillet({t:"LINE",a:[0,0],b:[10,0]},{t:"LINE",a:[10,0],b:[0,10]},1);
    chk("fillet LINE-LINE 45deg -> center (7.5857864,1)",
      r.changed&&r.arc&&pp(r.arc.c,[7.585786437626905,1])&&ap(r.arc.r,1)&&
      pp(r.result[0].b,[7.585786437626905,0])&&
      pp(r.result[1].a,[8.292893218813452,1.7071067811865475]));

    r=fillet({t:"LINE",a:[0,0],b:[10,0]},{t:"LINE",a:[0,5],b:[10,5]},1);
    chk("fillet parallel lines -> rejected",!r.changed);

    /* ===== الفيلت LINE-ARC (جديد) ===== */
    /* خط (0,0)-(10,0)، قوس مركزه (5,3) نصف قطره 2 من 250° لـ350°، r=0.5.
       المسافة من مركز القوس للخط = 3 > 2 فلا تقاطع. مرشح المركز: y=0.5 وعلى مسافة
       2+0.5=2.5 من (5,3) → x=5 وحده. المركز (5,0.5)، ونقطتا التماس (5,0) على الخط
       و(5,1) على القوس (زاوية 270°). القوس الناتج نصف دائرة قطره 0.5 بينهما. */
    r=fillet({t:"LINE",a:[0,0],b:[10,0]},{t:"ARC",c:[5,3],r:2,a0:250,a1:350},0.5);
    e0=r.arc?endSet(r.arc):null;
    chk("fillet LINE-ARC r=0.5 -> arc r=0.5 at (5,0.5)",
      r.changed&&r.arc&&ap(r.arc.r,0.5)&&pp(r.arc.c,[5,0.5])&&ap(dist(r.arc.c,[5,3]),2.5)&&ap(r.arc.c[1],0.5));
    chk("fillet LINE-ARC tangent points (5,0) and (5,1)",
      !!e0&&((pp(e0.q0,[5,0])&&pp(e0.q1,[5,1]))||(pp(e0.q0,[5,1])&&pp(e0.q1,[5,0]))));
    chk("fillet LINE-ARC trims line to (5,0) and arc to 270..350",
      r.changed&&r.result.length===2&&
      (pp(r.result[0].a,[5,0])||pp(r.result[0].b,[5,0]))&&
      ap(r.result[1].a0,270)&&ap(r.result[1].a1,350));

    /* تماس داخلي: خط (0,0)-(10,0)، قوس مركزه (5,-1) نصف قطره 3 من 40° لـ130°، r=1.
       المركز المطلوب: y=1 وعلى مسافة 3-1=2 من (5,-1) → (5,1) وحده، لأن مرشح y=-1
       يعطي نقاط تماس عند 0° أو 180° أي خارج مدى القوس.
       نقطتا التماس (5,0) على الخط و(5,2) على القوس (90°). القوس يقصّ إلى 40°..90° (50°). */
    r=fillet({t:"LINE",a:[0,0],b:[10,0]},{t:"ARC",c:[5,-1],r:3,a0:40,a1:130},1);
    chk("fillet LINE-ARC internal tangency -> arc at (5,1) r=1",
      r.changed&&r.arc&&pp(r.arc.c,[5,1])&&ap(r.arc.r,1)&&ap(dist(r.arc.c,[5,-1]),2));
    chk("fillet LINE-ARC internal trims arc to 40..90",
      r.changed&&r.result.length===2&&ap(r.result[1].a0,40)&&ap(r.result[1].a1,90));

    /* لا حل: الخط ينتهي عند x=4 ومركز الفيلت الوحيد عند x=5 → نقطة التماس خارج الخط */
    r=fillet({t:"LINE",a:[0,0],b:[4,0]},{t:"ARC",c:[5,3],r:2,a0:250,a1:350},0.5);
    chk("fillet LINE-ARC tangent outside line -> rejected",!r.changed&&r.reason.length>0);

    /* ===== الفيلت ARC-ARC (جديد) ===== */
    /* قوسان نصف قطرهما 2 مركزاهما (0,0) و(6,0)، r=1.5.
       المركز على مسافة 2+1.5=3.5 من المركزين → x=3 وy=±sqrt(12.25-9)=±1.8027756.
       المرشح الصالح هو y=+1.8027756 لأن نقطتي التماس
       (1.7142857,1.0301575) عند 31.586° و(4.2857143,1.0301575) عند 149° داخل مدى القوسين. */
    r=fillet({t:"ARC",c:[0,0],r:2,a0:0,a1:180},{t:"ARC",c:[6,0],r:2,a0:100,a1:170},1.5);
    chk("fillet ARC-ARC r=1.5 -> center (3,1.8027756)",
      r.changed&&r.arc&&ap(r.arc.r,1.5)&&pp(r.arc.c,[3,1.8027756377319946])&&
      ap(dist(r.arc.c,[0,0]),3.5)&&ap(dist(r.arc.c,[6,0]),3.5));
    e0=r.arc?endSet(r.arc):null;
    chk("fillet ARC-ARC tangent points on both arcs",
      !!e0&&((pp(e0.q0,[1.7142857142857142,1.0301575072754254])&&pp(e0.q1,[4.285714285714286,1.0301575072754254]))||
             (pp(e0.q0,[4.285714285714286,1.0301575072754254])&&pp(e0.q1,[1.7142857142857142,1.0301575072754254]))));

    /* تماس داخلي مع القوس الأول: قوس c(0,0) r=5 وقوس c(3,0) r=2، r=0.5.
       المركز على مسافة 5-0.5=4.5 من (0,0) و2+0.5=2.5 من (3,0):
       x=(9+20.25-6.25)/6=3.8333333، y=sqrt(20.25-14.694444)=2.3570226.
       نقطتا التماس (4.2592593,2.6189140) عند 31.586° و(3.6666667,1.8856181) عند 70.529°. */
    r=fillet({t:"ARC",c:[0,0],r:5,a0:0,a1:180},{t:"ARC",c:[3,0],r:2,a0:30,a1:110},0.5);
    chk("fillet ARC-ARC internal -> center (3.8333333,2.3570226)",
      r.changed&&r.arc&&pp(r.arc.c,[3.8333333333333335,2.357022603955158],1e-6)&&
      ap(dist(r.arc.c,[0,0]),4.5,1e-6)&&ap(dist(r.arc.c,[3,0]),2.5,1e-6));

    /* قوسان متحدا المركز → لا حل */
    r=fillet({t:"ARC",c:[0,0],r:5,a0:0,a1:180},{t:"ARC",c:[0,0],r:2,a0:0,a1:180},0.5);
    chk("fillet concentric arcs -> rejected",!r.changed&&r.reason.length>0);

    /* ===== الشامفر والأوفست القائم ===== */
    /* شامفر d1=2 وd2=3 بين (0,0)-(10,0) و(10,0)-(10,10): النقطتان (8,0) و(10,3)،
       والخطان يُقصّان إلى (0,0)-(8,0) و(10,3)-(10,10). */
    r=chamfer({t:"LINE",a:[0,0],b:[10,0]},{t:"LINE",a:[10,0],b:[10,10]},2,3);
    chk("chamfer 2/3 -> line (8,0)-(10,3)",
      r.changed&&r.result.length===3&&pp(r.result[2].a,[8,0])&&pp(r.result[2].b,[10,3]));
    chk("chamfer 2/3 trims to (0,0)-(8,0) and (10,3)-(10,10)",
      r.changed&&pp(r.result[0].a,[0,0])&&pp(r.result[0].b,[8,0])&&
      pp(r.result[1].a,[10,3])&&pp(r.result[1].b,[10,10]));

    r=chamfer({t:"LINE",a:[0,0],b:[10,0]},{t:"LINE",a:[0,5],b:[10,5]},2,2);
    chk("chamfer parallel -> rejected",!r.changed);

    r=offset({t:"LINE",a:[0,0],b:[10,0]},2);
    chk("offset LINE +2 -> y=2",r.changed&&pp(r.result.a,[0,2])&&pp(r.result.b,[10,2]));

    r=offset({t:"LINE",a:[0,0],b:[10,0]},2,"right");
    chk("offset LINE -2 -> y=-2",r.changed&&pp(r.result.a,[0,-2]));

    r=offset({t:"CIRCLE",c:[0,0],r:5},2);
    chk("offset CIRCLE inward -> r=3",r.changed&&ap(r.result.r,3));

    r=offset({t:"CIRCLE",c:[0,0],r:1},2);
    chk("offset CIRCLE collapse -> rejected",!r.changed&&r.reason.indexOf("نصف القطر")>=0);

    r=offset({t:"ARC",c:[0,0],r:5,a0:0,a1:90},-1);
    chk("offset ARC outward -> r=6",r.changed&&ap(r.result.r,6));

    r=offset({t:"ELLIPSE",c:[0,0],r:2},1);
    chk("offset unsupported type -> rejected",!r.changed);

    /* ===== أوفست PLINE مع bulge (جديد) ===== */
    /* المربع 10x10 بأربعة أضلاع bulge=0.4142136 = أربعة أقواس 90° نصف قطرها
       10*(1+b^2)/(4b) = 7.0710678 مركزها (5,5) → الشكل دائرة مساحتها pi*50 = 157.0796.
       أوفست 1 للداخل → نصف القطر 6.0710678، المساحة pi*36.8579 = 115.7924،
       وكل ضلع يبقى 90° أي bulge = tan(22.5°) = 0.4142136 بنفس الإشارة. */
    pl={t:"PLINE",pts:[[0,0],[10,0],[10,10],[0,10]],closed:true,bul:[0.4142135623730951,0.4142135623730951,0.4142135623730951,0.4142135623730951]};
    area0=plineArea(pl);
    r=offset(pl,1);
    area1=r.changed?plineArea(r.result):null;
    chk("offset closed bulged PLINE: no throw, 4 points",
      r.changed&&r.result.t==="PLINE"&&r.result.pts.length===4&&r.result.bul.length===4);
    chk("offset closed bulged PLINE: area 157.0796 -> 115.7924",
      ap(area0,157.07963267948966,1e-6)&&ap(area1,115.79239595149575,1e-6)&&area1<area0);
    chk("offset closed bulged PLINE: bulge sign kept (+0.4142136)",
      r.changed&&r.result.bul.every(function(b){return ap(b,0.4142135623730951,1e-6);}));
    chk("offset closed bulged PLINE: vertices at r=6.0710678 from (5,5)",
      r.changed&&r.result.pts.every(function(q){return ap(dist(q,[5,5]),6.071067811865475,1e-6);}));

    /* مربع 10x10 بدون bulge، أوفست 1 للداخل → (1,1),(9,1),(9,9),(1,9) ومساحة 64 */
    r=offset({t:"PLINE",pts:[[0,0],[10,0],[10,10],[0,10]],closed:true,bul:[0,0,0,0]},1);
    chk("offset closed square -> (1,1),(9,1),(9,9),(1,9) area 64",
      r.changed&&r.result.pts.length===4&&pp(r.result.pts[0],[1,1])&&pp(r.result.pts[1],[9,1])&&
      pp(r.result.pts[2],[9,9])&&pp(r.result.pts[3],[1,9])&&ap(plineArea(r.result),64,1e-6));

    /* بولي لاين مفتوحة [[0,0],[10,0],[10,10]] bulge=[0.4142136,0]:
       الضلع الأول قوس مركزه (5,5) نصف قطره 7.0710678، أوفست 1 للداخل → نصف قطر 6.0710678.
       البداية = (5,5)+6.0710678*(cos225,sin225) = (0.7071068,0.7071068).
       التقاطع مع الخط x=9: y=5-sqrt(36.8579-16)=0.4329589.
       الزاوية من 225° إلى 311.2132° = 86.2132° → bulge = tan(21.5533°) = 0.3949854 */
    r=offset({t:"PLINE",pts:[[0,0],[10,0],[10,10]],closed:false,bul:[0.4142135623730951,0,0]},1);
    chk("offset open bulged PLINE -> (0.7071068,0.7071068),(9,0.4329589),(9,10)",
      r.changed&&r.result.pts.length===3&&pp(r.result.pts[0],[0.7071067811865476,0.7071067811865476],1e-6)&&
      pp(r.result.pts[1],[9,0.43295890359315425],1e-6)&&pp(r.result.pts[2],[9,10]));
    chk("offset open bulged PLINE -> bul=[0.3949854,0]",
      r.changed&&ap(r.result.bul[0],0.39498543312052714,1e-6)&&ap(r.result.bul[1],0));

    /* أوفست يفوق نصف قطر القوس: ضلع واحد (0,0)-(2,0) bulge=0.4142136 نصف قطره 1.4142136
       وأوفست 1.4142136 يجعله صفرًا → مستحيل */
    r=offset({t:"PLINE",pts:[[0,0],[2,0]],closed:false,bul:[0.4142135623730951,0]},1.4142135623730951);
    chk("offset PLINE arc radius collapse -> rejected",!r.changed&&r.reason.length>0);

    /* مثلث مقفول (0,0),(10,0),(0,10) أوفست 1 للداخل:
       الأضلاع تصير x=1 وy=1 وx+y=10-sqrt(2)=8.5857864، والرؤوس (1,1),(7.5857864,1),(1,7.5857864)
       فطول الضلع 6.5857864 والمساحة 0.5*6.5857864^2 = 21.6862915 */
    r=offset({t:"PLINE",pts:[[0,0],[10,0],[0,10]],closed:true,bul:[0,0,0]},1);
    chk("offset closed triangle -> (1,1),(7.5857864,1),(1,7.5857864) area 21.6862915",
      r.changed&&r.result.pts.length===3&&pp(r.result.pts[1],[7.585786437626905,1])&&
      pp(r.result.pts[2],[1,7.585786437626905])&&ap(plineArea(r.result),21.68629150101524,1e-6));

    /* شكل بمزيج خط/قوس: (0,0),(10,0),(10,5),(0,5) bulge=[0,0.4142136,0,0.4142136].
       القوسان نصف قطرهما 2.5*sqrt(2)=3.5355339 ومركزاهما (7.5,2.5) و(2.5,2.5).
       أوفست 1 للداخل: نصف القطر 2.5355339 والخطان y=1 وy=4.
       الرأس الأول: (2.5-sqrt(6.428932-2.25),1) = (0.4557563,1)، والزاوية الجديدة
       2*atan(1.5/2.0442437)=72.54° → bulge = tan(18.135°) = 0.3275268 */
    r=offset({t:"PLINE",pts:[[0,0],[10,0],[10,5],[0,5]],closed:true,bul:[0,0.4142135623730951,0,0.4142135623730951]},1);
    chk("offset mixed line/arc PLINE -> 4 points, bul=0.3275268",
      r.changed&&r.result.pts.length===4&&
      pp(r.result.pts[0],[0.4557563285815154,1],1e-6)&&pp(r.result.pts[1],[9.544243671418485,1],1e-6)&&
      pp(r.result.pts[2],[9.544243671418485,4],1e-6)&&pp(r.result.pts[3],[0.4557563285815154,4],1e-6)&&
      ap(r.result.bul[1],0.3275268230095021,1e-6)&&ap(r.result.bul[3],0.3275268230095021,1e-6)&&
      ap(r.result.bul[0],0)&&ap(r.result.bul[2],0));

    console.log("");
    if(nfail){
      console.log("SELFTEST FAILED: "+nfail+" من "+(npass+nfail));
      for(i=0;i<fails.length;i++)console.log("  - "+fails[i]);
    }else{
      console.log("SELFTEST PASSED: "+npass+"/"+npass);
    }
    return nfail?1:0;
  }

  return {
    trim:trim,
    extend:extend,
    fillet:fillet,
    chamfer:chamfer,
    offset:offset,
    selftest:selftest
  };
}));

if (typeof module === "object" && module.exports && typeof require === "function" &&
    require.main === module && process.argv.indexOf("--selftest") !== -1) {
  process.exit(module.exports.selftest());
}
