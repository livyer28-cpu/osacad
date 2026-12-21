/* lispcore.js - compact AutoLISP reader/evaluator, UMD, dependency-free. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LispCore = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var NIL = null, MAX_STEPS = 5000000, SYM = '__lisp_symbol__';
  function sym(n){var o={};o[SYM]=String(n).toUpperCase();return o}
  function isSym(x){return !!(x&&typeof x==='object'&&x[SYM])}
  function sname(x){return isSym(x)?x[SYM]:String(x).toUpperCase()}
  function num(x){return typeof x==='number'&&isFinite(x)}
  function str(x){return x==null?'':String(x)}
  function truth(x){return x!==nil()}
  function nil(){return NIL}
  function LispErr(msg,pos){this.message=msg;this.pos=pos||{line:1,col:1};this.name='LispError'}
  function fail(msg,pos){throw new LispErr(msg,pos)}
  function posOf(x,ctx){return x&&x._pos||ctx.pos||{line:1,col:1}}
  function isPair(x){return Array.isArray(x)&&x._tail!==undefined}
  function setTail(a,t){try{Object.defineProperty(a,'_tail',{value:t,writable:true,enumerable:false,configurable:true})}catch(e){a._tail=t}return a}
  function restOf(l){var s;if(!Array.isArray(l))return nil();if(l.length>1){s=l.slice(1);return l._tail!==undefined?setTail(s,l._tail):s}if(l._tail!==undefined)return l._tail;return nil()}
  function consPair(a,b){var r;if(b===null||b===undefined)return[a];if(Array.isArray(b)){r=[a].concat(b);if(b._tail!==undefined)setTail(r,b._tail);return r}return setTail([a],b)}
  function toJS(v){var i,o,p;if(v===null||v===undefined)return null;if(v===true||v===false)return v;if(typeof v==='number')return v;if(typeof v==='string')return v;if(isSym(v))return v[SYM];if(Array.isArray(v)){if(isPair(v)){p=[toJS(v[0]),toJS(restOf(v))];p.__dotted=true;return p}o=[];for(i=0;i<v.length;i++)o.push(toJS(v[i]));return o}if(v&&v.__fn)return{__fn:true,name:v.name};return v}
  function render(j,x,quoted){var a=[],i;if(x===null||x===undefined)return 'nil';if(x===true)return 'T';if(typeof x==='number')return String(x);if(typeof x==='string')return quoted?'"'+x.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"':x;if(isSym(x))return String(j);if(Array.isArray(x)){var cur=x,tl=undefined;while(Array.isArray(cur)){for(i=0;i<cur.length;i++)a.push(render(toJS(cur[i]),cur[i],true));if(cur._tail===undefined){tl=undefined;break}cur=cur._tail;tl=cur}if(tl===null||tl===undefined)return '('+a.join(' ')+')';return '('+a.join(' ')+' . '+render(toJS(tl),tl,true)+')'}if(x&&x.__fn)return '<FUNCTION>';return String(j)}
  function printable(x,quoted){return render(toJS(x),x,quoted)}
  function equal(a,b){var i,ta,tb;if(a===b)return true;if(num(a)&&num(b))return a===b;if(typeof a!==typeof b||a===null||b===null)return false;if(Array.isArray(a)&&Array.isArray(b)){if(a.length!==b.length)return false;for(i=0;i<a.length;i++)if(!equal(a[i],b[i]))return false;ta=a._tail===undefined?undefined:a._tail;tb=b._tail===undefined?undefined:b._tail;if(ta===undefined&&tb===undefined)return true;if(ta===undefined||tb===undefined)return false;return equal(ta,tb)}if(isSym(a)&&isSym(b))return a[SYM]===b[SYM];return false}
  function tokenize(src){var t=[],i=0,line=1,col=1,n=src.length;function add(type,value,l,c){t.push({type:type,value:value,line:l,col:c})}while(i<n){var ch=src[i],l=line,c=col;if(ch===' '||ch==='\t'||ch==='\r'||ch==='\n'){if(ch==='\n'){line++;col=1}else col++;i++;continue}if(ch===';'){while(i<n&&src[i]!=='\n'){i++;col++}continue}if(ch==='('||ch===')'||ch==="'"){add(ch,ch,l,c);i++;col++;continue}if(ch==='"'){var v='';i++;col++;var closed=false;while(i<n){ch=src[i];if(ch==='"'){i++;col++;closed=true;break}if(ch==='\\'&&i+1<n){var q=src[i+1];v+=q==='n'?'\n':q==='r'?'\r':q==='t'?'\t':q;i+=2;col+=2}else{v+=ch;if(ch==='\n'){line++;col=1}else col++;i++}}if(!closed)fail('خطأ: نص غير مغلق عند السطر '+l+' والعمود '+c,{line:l,col:c});add('str',v,l,c);continue}var start=i;while(i<n&&!/[\s()';"]/.test(src[i])){i++;col++}var w=src.slice(start,i),vnum=Number(w);if(w==='.'){add('dot','.',l,c)}else if(w!==''&&isFinite(vnum)&&/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(w))add('num',vnum,l,c);else add('sym',w,l,c)}return t}
  function parse(src){var ts=tokenize(src),at=0;function one(){var z=ts[at++],a,x;if(!z)fail('خطأ: قوس ناقص عند نهاية الإدخال',{line:1,col:1});if(z.type==='('){a=[];a._pos={line:z.line,col:z.col};while(ts[at]&&ts[at].type!==')'){
      if(ts[at].type==='dot'){var dp=ts[at];at++;if(!a.length)fail('خطأ قراءة: النقطة تحتاج عنصرًا قبلها عند السطر '+dp.line+' والعمود '+dp.col,{line:dp.line,col:dp.col});if(!ts[at]||ts[at].type===')')fail('خطأ قراءة: النقطة تحتاج عنصرًا بعدها عند السطر '+dp.line+' والعمود '+dp.col,{line:dp.line,col:dp.col});var tl=one();if(ts[at]&&ts[at].type!==')')fail('خطأ قراءة: عنصر زائد بعد النقطة عند السطر '+dp.line+' والعمود '+dp.col,{line:dp.line,col:dp.col});if(!ts[at])fail('خطأ: قوس ناقص عند السطر '+z.line+' والعمود '+z.col,{line:z.line,col:z.col});at++;if(tl===null||tl===undefined)return a;if(Array.isArray(tl)&&tl._tail===undefined){for(var k=0;k<tl.length;k++)a.push(tl[k]);return a}return setTail(a,tl)}
      a.push(one())}if(!ts[at])fail('خطأ: قوس ناقص عند السطر '+z.line+' والعمود '+z.col,{line:z.line,col:z.col});at++;return a}if(z.type===')')fail('خطأ: قوس زيادة عند السطر '+z.line+' والعمود '+z.col,{line:z.line,col:z.col});if(z.type==="'"){x=[sym('quote'),one()];x._pos={line:z.line,col:z.col};return x}if(z.type==='num'||z.type==='str')return z.value;x=sym(z.value);x._pos={line:z.line,col:z.col};return x}var out=[];while(at<ts.length)out.push(one());return out}
  function Env(parent,global){this.parent=parent;this.vars=Object.create(null);this.global=global||this}Env.prototype.has=function(k){k=k.toUpperCase();return Object.prototype.hasOwnProperty.call(this.vars,k)||!!(this.parent&&this.parent.has(k))};Env.prototype.get=function(k){k=k.toUpperCase();if(Object.prototype.hasOwnProperty.call(this.vars,k))return this.vars[k];return this.parent?this.parent.get(k):nil()};Env.prototype.def=function(k,v){this.vars[k.toUpperCase()]=v;return v};Env.prototype.set=function(k,v){k=k.toUpperCase();if(Object.prototype.hasOwnProperty.call(this.vars,k))this.vars[k]=v;else if(this.parent&&this.parent.has(k))this.parent.set(k,v);else this.global.vars[k]=v;return v}
  function fn(name,arity,body){return{__fn:true,name:name,arity:arity,call:body}}
  function describeVal(x){if(x===null||x===undefined)return 'nil';if(x===true)return 'T';if(num(x))return String(x);if(typeof x==='string')return '"'+x+'"';if(isSym(x))return x[SYM];if(Array.isArray(x))return isPair(x)?'زوج منقوط':'قائمة';if(x&&x.__fn)return 'دالة';return String(x)}
  function failTyped(msg,ctx,want,got){var e=new LispErr(msg,ctx&&ctx.pos);e.want=want;e.got=got;throw e}
  function needNum(x,ctx){if(!num(x))failTyped('خطأ نوع: مطلوب رقم.',ctx,'رقم',describeVal(x));return x}function needStr(x,ctx){if(typeof x!=='string')failTyped('خطأ نوع: مطلوب نص.',ctx,'نص',describeVal(x));return x}function needList(x,ctx){if(x===null||x===undefined)return [];if(!Array.isArray(x))failTyped('خطأ نوع: مطلوب قائمة.',ctx,'قائمة',describeVal(x));return x}
  function arity(name,args,min,max,ctx){if(args.length<min||max!=null&&args.length>max){var e=new LispErr('خطأ وسائط: '+name+' يحتاج '+(min===max?min:min+'-'+max)+' وسيط.',ctx.pos);e.need=[min,max];e.got=args.length;throw e}}
  function numeric(name,args,ctx,min){arity(name,args,min,null,ctx);for(var i=0;i<args.length;i++)needNum(args[i],ctx)}
  function builtinTable(core){var b={};function put(n,min,max,f){b[n]=fn(n,[min,max],function(a,c){arity(n,a,min,max,c);return f(a,c)})}
    put('+',0,null,function(a){var r=0;for(var i=0;i<a.length;i++)r+=needNum(a[i],arguments[1]);return r});
    put('-',1,null,function(a,c){var r=needNum(a[0],c),i;if(a.length===1)return-r;for(i=1;i<a.length;i++)r-=needNum(a[i],c);return r});
    put('*',0,null,function(a,c){var r=1;for(var i=0;i<a.length;i++)r*=needNum(a[i],c);return r});
    put('/',1,null,function(a,c){var r=needNum(a[0],c);for(var i=1;i<a.length;i++){var q=needNum(a[i],c);if(q===0)fail('خطأ حسابي: تقسيم على صفر.',c.pos);r/=q}return r});
    put('1+',1,1,function(a,c){return needNum(a[0],c)+1});put('1-',1,1,function(a,c){return needNum(a[0],c)-1});put('abs',1,1,function(a,c){return Math.abs(needNum(a[0],c))});
    put('min',1,null,function(a,c){numeric('min',a,c,1);return Math.min.apply(Math,a)});put('max',1,null,function(a,c){numeric('max',a,c,1);return Math.max.apply(Math,a)});
    put('rem',2,2,function(a,c){var x=needNum(a[0],c),y=needNum(a[1],c);if(y===0)fail('خطأ حسابي: تقسيم على صفر.',c.pos);return x%y});put('sqrt',1,1,function(a,c){var x=needNum(a[0],c);if(x<0)fail('خطأ حسابي: جذر رقم سالب.',c.pos);return Math.sqrt(x)});put('expt',2,2,function(a,c){return Math.pow(needNum(a[0],c),needNum(a[1],c))});put('fix',1,1,function(a,c){return Math.trunc(needNum(a[0],c))});put('float',1,1,function(a,c){return Number(needNum(a[0],c))});
    put('sin',1,1,function(a,c){return Math.sin(needNum(a[0],c))});put('cos',1,1,function(a,c){return Math.cos(needNum(a[0],c))});put('atan',1,2,function(a,c){var x=needNum(a[0],c);return a.length===2?Math.atan2(x,needNum(a[1],c)):Math.atan(x)});
    function cmp(n,op){put(n,2,null,function(a,c){for(var i=1;i<a.length;i++){var x=a[i-1],y=a[i];if(op==='eq'&&!equal(x,y)||op==='neq'&&equal(x,y)||op==='<'&&!(x<y)||op==='>'&&!(x>y)||op==='<='&&!(x<=y)||op==='>='&&!(x>=y))return nil()}return true})}cmp('=','eq');cmp('/=','neq');cmp('<','<');cmp('>','>');cmp('<=','<=');cmp('>=','>=');put('eq',2,2,function(a){return a[0]===a[1]?true:nil()});put('equal',2,2,function(a){return equal(a[0],a[1])?true:nil()});put('null',1,1,function(a){return truth(a[0])?nil():true});
    put('strcat',0,null,function(a,c){var r='';for(var i=0;i<a.length;i++)r+=needStr(a[i],c);return r});put('strlen',1,1,function(a,c){return needStr(a[0],c).length});put('substr',2,3,function(a,c){var s=needStr(a[0],c),start=needNum(a[1],c)-1;return a.length===3?s.substr(start,needNum(a[2],c)):s.substr(start)});put('strcase',1,2,function(a,c){var s=needStr(a[0],c);return a.length===1?s.toUpperCase():needNum(a[1],c)===0?s.toLowerCase():s.toUpperCase()});
    put('car',1,1,function(a,c){var l=needList(a[0],c);return l.length?l[0]:nil()});put('cdr',1,1,function(a,c){return restOf(needList(a[0],c))});put('cadr',1,1,function(a,c){var l=needList(a[0],c);return l.length>1?l[1]:nil()});put('caddr',1,1,function(a,c){var l=needList(a[0],c);return l.length>2?l[2]:nil()});
    put('cons',2,2,function(a,c){return consPair(a[0],a[1])});put('list',0,null,function(a){return a.slice()});put('nth',2,2,function(a,c){var i=needNum(a[0],c),l=needList(a[1],c);if(core.strict&&(i<0||i>=l.length))fail('خطأ فهرس: الفهرس '+i+' خارج حدود القائمة (طولها '+l.length+').',c.pos);return l[i]===undefined?nil():l[i]});put('length',1,1,function(a,c){return needList(a[0],c).length});put('append',0,null,function(a,c){var r=[],i,l;for(i=0;i<a.length;i++){l=needList(a[i],c);r=r.concat(l);if(l._tail!==undefined&&i===a.length-1)setTail(r,l._tail)}return r});put('reverse',1,1,function(a,c){return needList(a[0],c).slice().reverse()});put('last',1,1,function(a,c){var l=needList(a[0],c);return l.length?l[l.length-1]:nil()});put('member',2,2,function(a,c){var l=needList(a[1],c),s,i;for(i=0;i<l.length;i++)if(equal(a[0],l[i])){s=l.slice(i);if(l._tail!==undefined)setTail(s,l._tail);return s}return nil()});put('assoc',2,2,function(a,c){var l=needList(a[1],c);for(var i=0;i<l.length;i++)if(Array.isArray(l[i])&&l[i].length&&equal(a[0],l[i][0]))return l[i];return nil()});
    function printer(n,mode){put(n,1,2,function(a,c){var s=printable(a[0],mode==='prin1');if(core.host&&(core.host.print||core.host.error)){var h=core.host.print||core.host.error;h(s+(n==='print'?'\n':''))}else if(typeof console!=='undefined')console.log(n==='print'?s:s);return a[0]})}printer('princ','princ');printer('prin1','prin1');printer('print','prin1');
    put('itoa',1,1,function(a,c){return String(Math.trunc(needNum(a[0],c)))});put('atoi',1,1,function(a,c){var n=parseInt(needStr(a[0],c),10);return isNaN(n)?nil():n});put('atof',1,1,function(a,c){var n=parseFloat(needStr(a[0],c));return isNaN(n)?nil():n});put('rtos',1,3,function(a,c){var n=needNum(a[0],c),prec=a.length>2?needNum(a[2],c):2;return n.toFixed(prec)});put('angtos',1,3,function(a,c){var n=needNum(a[0],c),prec=a.length>2?needNum(a[2],c):4;return (n*180/Math.PI).toFixed(prec)});
    put('apply',2,2,function(a,c){var f=core.resolveFunction(a[0],core.globals,c),l=needList(a[1],c);return core.callFunction(f,l,c)});put('mapcar',2,2,function(a,c){var f=core.resolveFunction(a[0],core.globals,c),l=needList(a[1],c),r=[];for(var i=0;i<l.length;i++){core.step(c);r.push(core.callFunction(f,[l[i]],c))}return r});
    return b}
  function create(host){var core={host:host||{},globals:null,builtins:null,steps:0,ctx:null};core.strict=!!(host&&host.strict);core.globals=new Env(null,null);core.globals.global=core.globals;core.builtins=builtinTable(core);
    function install(){for(var k in core.builtins)core.globals.def(k,core.builtins[k]);core.globals.def('T',true);core.globals.def('PI',Math.PI)}install();
    core.step=function(ctx){core.steps++;if(core.steps>MAX_STEPS)fail('خطأ أمان: تم تجاوز الحد الأقصى للتقييمات، أوقف الحلقة.',ctx&&ctx.pos)};
    core.eval=function(x,env,ctx){core.step(ctx);if(x===null||typeof x==='number'||typeof x==='string'||x===true)return x;if(isSym(x)){if(x[SYM]==='NIL')return nil();if(core.strict&&!env.has(x[SYM]))fail('خطأ متغير: المتغير '+x[SYM]+' غير معرّف.',posOf(x,ctx));return env.get(x[SYM])}if(!Array.isArray(x))return x;if(!x.length)return nil();ctx.pos=posOf(x,ctx);var op=x[0],name=isSym(op)?op[SYM]:null;if(name==='QUOTE')return x[1]===undefined?nil():x[1];if(name==='FUNCTION')return core.functionValue(x[1],env,ctx);if(name==='IF'){var c=core.eval(x[1],env,ctx);return truth(c)?core.eval(x[2],env,ctx):x.length>3?core.eval(x[3],env,ctx):nil()}if(name==='COND'){for(var i=1;i<x.length;i++){var clause=x[i];if(!Array.isArray(clause)||!clause.length)continue;if(truth(core.eval(clause[0],env,ctx)))return core.progn(clause.slice(1),env,ctx)}return nil()}if(name==='PROGN')return core.progn(x.slice(1),env,ctx);if(name==='PROG1'){var first=core.eval(x[1],env,ctx);core.progn(x.slice(2),env,ctx);return first}if(name==='AND'){var av=true;for(var ai=1;ai<x.length;ai++){av=core.eval(x[ai],env,ctx);if(!truth(av))return av}return av}if(name==='OR'){var ov=nil();for(var oi=1;oi<x.length;oi++){ov=core.eval(x[oi],env,ctx);if(truth(ov))return ov}return ov}if(name==='NOT')return truth(core.eval(x[1],env,ctx))?nil():true;if(name==='SETQ'){if(x.length<3||x.length%2===0)fail('خطأ وسائط: setq يحتاج أزواجًا.',ctx.pos);var sv=nil();for(var si=1;si<x.length;si+=2){if(!isSym(x[si]))fail('خطأ نوع: اسم setq يجب أن يكون رمزًا.',ctx.pos);sv=core.eval(x[si+1],env,ctx);env.set(x[si][SYM],sv)}return sv}if(name==='LET')return core.specialLet(x,env,ctx);if(name==='LAMBDA')return core.makeLambda(x[1],x.slice(2),env,ctx);if(name==='DEFUN')return core.defun(x,env,ctx);if(name==='WHILE'){var wr=nil(),guard=0;while(truth(core.eval(x[1],env,ctx))){if(++guard>MAX_STEPS)fail('خطأ أمان: حلقة while بلا نهاية.',ctx.pos);wr=core.progn(x.slice(2),env,ctx)}return wr}if(name==='REPEAT'){var count=core.eval(x[1],env,ctx),rr=nil();needNum(count,ctx);for(var ri=0;ri<Math.max(0,Math.trunc(count));ri++){core.step(ctx);rr=core.progn(x.slice(2),env,ctx)}return rr}if(name==='FOREACH'){if(!isSym(x[1]))fail('خطأ نوع: متغير foreach يجب أن يكون رمزًا.',ctx.pos);var fl=needList(core.eval(x[2],env,ctx),ctx),fr=nil(),fe=new Env(env);for(var fi=0;fi<fl.length;fi++){core.step(ctx);fe.def(x[1][SYM],fl[fi]);fr=core.progn(x.slice(3),fe,ctx)}return fr}
      var f=core.resolveFunction(op,env,ctx),args=[];for(var ai2=1;ai2<x.length;ai2++)args.push(core.eval(x[ai2],env,ctx));return core.callFunction(f,args,ctx)};
    core.progn=function(a,e,c){var r=nil();for(var i=0;i<a.length;i++)r=core.eval(a[i],e,c);return r};
    core.resolveFunction=function(o,e,c){var f=isSym(o)?e.get(o[SYM]):Array.isArray(o)?core.functionValue(o,e,c):o;if(!f||!f.__fn)fail('خطأ دالة: الدالة غير موجودة '+sname(o)+'.',c.pos);return f};
    core.callFunction=function(f,args,c){if(!f||!f.__fn)fail('خطأ نوع: القيمة ليست دالة.',c.pos);if(f.arity&&args.length<f.arity[0]||(f.arity&&f.arity[1]!=null&&args.length>f.arity[1])){var ae=new LispErr('خطأ وسائط: عدد وسائط غير صحيح للدالة '+f.name+'.',c.pos);ae.need=f.arity;ae.got=args.length;throw ae}try{return f.call(args,c)}catch(e){if(e&&e.name==='LispError'&&!e.fn&&f.name)e.fn=f.name;throw e}};
    core.functionValue=function(x,e,c){if(Array.isArray(x)&&isSym(x[0])&&x[0][SYM]==='LAMBDA')return core.makeLambda(x[1],x.slice(2),e,c);if(isSym(x))return core.resolveFunction(x,e,c);return x};
    core.parseParams=function(p,c){var req=[],opt=[],locals=[],mode='req';if(!Array.isArray(p))fail('خطأ نوع: قائمة الوسائط غير صالحة.',c.pos);for(var i=0;i<p.length;i++){if(!isSym(p[i]))fail('خطأ نوع: اسم الوسيط يجب أن يكون رمزًا.',c.pos);var n=p[i][SYM];if(n==='&OPTIONAL'){mode='opt';continue}if(n==='/'){mode='local';continue}if(mode==='req')req.push(n);else if(mode==='opt')opt.push(n);else locals.push(n)}return{req:req,opt:opt,locals:locals}};
    core.makeLambda=function(params,body,closure,c){var ps=core.parseParams(params,c);return fn('lambda',[ps.req.length,ps.req.length+ps.opt.length],function(args,ctx){if(args.length<ps.req.length)fail('خطأ وسائط: عدد وسائط lambda غير صحيح.',ctx.pos);var e=new Env(closure);for(var i=0;i<ps.req.length;i++)e.def(ps.req[i],args[i]);for(i=0;i<ps.opt.length;i++)e.def(ps.opt[i],args[ps.req.length+i]===undefined?nil():args[ps.req.length+i]);for(i=0;i<ps.locals.length;i++)e.def(ps.locals[i],nil());return core.progn(body,e,ctx)})};
    core.defun=function(x,e,c){if(!isSym(x[1]))fail('خطأ نوع: اسم defun يجب أن يكون رمزًا.',c.pos);var f=core.makeLambda(x[2],x.slice(3),core.globals,c);f.name=x[1][SYM];core.globals.def(x[1][SYM],f);return sym(x[1][SYM])};
    core.specialLet=function(x,e,c){var binds=x[1],le=new Env(e),i,b;if(!Array.isArray(binds))fail('خطأ نوع: let يحتاج قائمة ربط.',c.pos);for(i=0;i<binds.length;i++){b=binds[i];if(!Array.isArray(b)||!isSym(b[0]))fail('خطأ نوع: ربط let غير صالح.',c.pos);le.def(b[0][SYM],b.length>1?core.eval(b[1],e,c):nil())}return core.progn(x.slice(2),le,c)};
    core.evalString=function(src){try{core.steps=0;var a=parse(String(src)),e=core.globals,r=nil(),ctx={pos:{line:1,col:1}};for(var i=0;i<a.length;i++)r=core.eval(a[i],e,ctx);return{ok:true,value:r,error:null}}catch(err){return{ok:false,value:nil(),error:formatError(err),err:err}}};
    core.evalOne=function(expr){try{core.steps=0;var x=typeof expr==='string'?parse(expr)[0]:expr;return{ok:true,value:core.eval(x,core.globals,{pos:posOf(x,{line:1,col:1})}),error:null}}catch(err){return{ok:false,value:nil(),error:formatError(err),err:err}}};
    core.defineBuiltin=function(name,func){if(typeof func!=='function')return false;core.globals.def(String(name).toUpperCase(),fn(String(name),null,function(a){return func.apply(null,a)}));return true};core.setGlobal=function(name,value){core.globals.def(String(name).toUpperCase(),value);return value};core.getGlobal=function(name){return core.globals.get(String(name).toUpperCase())};core.reset=function(){core.globals=new Env(null,null);core.globals.global=core.globals;install();core.steps=0};core.toJS=toJS;core.printable=printable;return core}
  function formatError(e){if(e&&e.name==='LispError'){var p=e.pos||{line:1,col:1};return e.message+(e.fn?' (الدالة '+e.fn+'، السطر '+p.line+'، العمود '+p.col+')':' (السطر '+p.line+'، العمود '+p.col+')')}return 'خطأ داخلي: '+(e&&e.message||String(e))}
  var HELP_TABLE=[
    ['+','(+ رقم ...)','يجمع كل الأرقام اللي بتوصل له ويرجّع المجموع.','(+ 1 2 3)','رقم','add sum plus numbers جمع مجموع'],
    ['-','(- رقم ...)','لو وصل رقم واحد يرجّع سالبه، ولو أكتر يطرح الباقي من الأول.','(- 10 3)','رقم','subtract minus difference طرح فرق'],
    ['*','(* رقم ...)','يضرب كل الأرقام.','(* 2 3 4)','رقم','multiply times product ضرب حاصل'],
    ['/','(/ رقم ...)','يقسم الأول على اللي بعده بالترتيب.','(/ 10 2)','رقم','divide division quotient قسمة قسم'],
    ['1+','(1+ رقم)','يزيد الرقم واحد.','(1+ 4)','رقم','increment add one زيادة'],
    ['1-','(1- رقم)','ينقص الرقم واحد.','(1- 4)','رقم','decrement subtract one نقصان'],
    ['abs','(abs رقم)','القيمة المطلقة من غير إشارة.','(abs -3)','رقم','absolute value مطلق'],
    ['min','(min رقم ...)','أصغر رقم فيهم.','(min 3 1 2)','رقم','minimum smallest أصغر'],
    ['max','(max رقم ...)','أكبر رقم فيهم.','(max 3 1 2)','رقم','maximum largest أكبر'],
    ['rem','(rem عدد مقسوم)','باقي القسمة الصحيحة.','(rem 10 3)','رقم','remainder modulo باقي'],
    ['sqrt','(sqrt رقم)','الجذر التربيعي، والرقم لازم يكون موجب أو صفر.','(sqrt 9)','رقم','square root جذر'],
    ['expt','(expt أساس أس)','يرفع الأساس لأس.','(expt 2 3)','رقم','power exponent أس'],
    ['fix','(fix رقم)','يحذف الكسر ويسيب العدد الصحيح.','(fix 3.7)','رقم','truncate integer صحيح'],
    ['float','(float رقم)','يحوّل الرقم لعدد عشري.','(float 3)','رقم','float decimal عشري'],
    ['sin','(sin زاوية)','جيب الزاوية بالراديان.','(sin 0)','رقم','sine جا'],
    ['cos','(cos زاوية)','جيب تمام الزاوية بالراديان.','(cos 0)','رقم','cosine جتا'],
    ['atan','(atan رقم [رقم])','قوس الظل، وبوسيطين بيحسب atan2.','(atan 1)','رقم','arctangent ظل'],
    ['=','(= قيمة قيمة ...)','بيرجّع T لو كل القيم متساوية.','(= 1 1)','T أو nil','equal compare يساوي'],
    ['/=','(/= قيمة قيمة ...)','بيرجّع T لو فيه قيمتين مختلفتين.','(/= 1 2)','T أو nil','not equal مختلف'],
    ['<','(< رقم رقم ...)','T لو كل رقم أصغر من اللي بعده.','(< 1 2)','T أو nil','less than أصغر'],
    ['>','(> رقم رقم ...)','T لو كل رقم أكبر من اللي بعده.','(> 2 1)','T أو nil','greater than أكبر'],
    ['<=','(<= رقم رقم ...)','T لو كل رقم أصغر أو يساوي اللي بعده.','(<= 1 1)','T أو nil','less or equal'],
    ['>=','(>= رقم رقم ...)','T لو كل رقم أكبر أو يساوي اللي بعده.','(>= 1 1)','T أو nil','greater or equal'],
    ['eq','(eq قيمة قيمة)','يقارن نفس الكائن بالعنوان، مش المحتوى.','(eq \'a \'a)','T أو nil','identity same object'],
    ['equal','(equal قيمة قيمة)','يقارن المحتوى: قوائم وأزواج وأرقام ونصوص.','(equal \'(1 2) \'(1 2))','T أو nil','equal compare content يساوي محتوى'],
    ['null','(null قيمة)','T لو القيمة nil.','(null nil)','T أو nil','null empty nil فراغ'],
    ['strcat','(strcat نص ...)','يلصق النصوص في نص واحد.','(strcat "a" "b")','نص','concat concatenate string لصق نص'],
    ['strlen','(strlen نص)','عدد حروف النص.','(strlen "abcd")','رقم','string length طول نص'],
    ['substr','(substr نص بداية [طول])','جزء من النص، والبداية من 1.','(substr "abcdef" 2 3)','نص','substring جزء نص'],
    ['strcase','(strcase نص [وضع])','يحوّل النص لحروف كبيرة، أو صغيرة لو الوضع 0.','(strcase "ab")','نص','upper lower case حروف'],
    ['car','(car قائمة)','أول عنصر في القائمة، أو الجزء الأول من الزوج المنقوط.','(car \'(a b))','قيمة','first head أول'],
    ['cdr','(cdr قائمة)','الباقي بعد أول عنصر، أو الجزء التاني من الزوج المنقوط.','(cdr \'(a b))','قائمة أو قيمة','rest tail باقي'],
    ['cadr','(cadr قائمة)','العنصر التاني.','(cadr \'(a b c))','قيمة','second تاني'],
    ['caddr','(caddr قائمة)','العنصر التالت.','(caddr \'(a b c))','قيمة','third تالت'],
    ['cons','(cons عنصر ذيل)','يبني زوج منقوط لو الذيل مش قائمة، أو يضيف عنصر في أول قائمة.','(cons 1 2)','زوج منقوط أو قائمة','construct pair cons بناء زوج'],
    ['list','(list قيمة ...)','يبني قائمة عادية من القيم.','(list 1 2)','قائمة','list build قائمة'],
    ['nth','(nth فهرس قائمة)','العنصر عند فهرس يبدأ من 0.','(nth 0 \'(a b c))','قيمة','index nth فهرس'],
    ['length','(length قائمة)','عدد عناصر القائمة.','(length \'(a b c))','رقم','length count طول عدد'],
    ['append','(append قائمة ...)','يلصق القوائم في قائمة واحدة.','(append \'(1 2) \'(3 4))','قائمة','append join ضم لصق'],
    ['reverse','(reverse قائمة)','يعكس ترتيب العناصر.','(reverse \'(1 2 3))','قائمة','reverse عكس'],
    ['last','(last قائمة)','آخر عنصر في القائمة.','(last \'(1 2 3))','قيمة','last أخير'],
    ['member','(member عنصر قائمة)','يرجّع الباقي من أول عنصر مطابق، أو nil.','(member 2 \'(1 2 3))','قائمة أو nil','member search بحث عضو'],
    ['assoc','(assoc مفتاح قائمة)','يرجّع أول زوج مفتاحه يساوي المفتاح، أو nil.','(assoc 2 \'((1 . 10) (2 . 20)))','زوج أو nil','assoc association alist مفتاح'],
    ['princ','(princ قيمة [منفذ])','يطبع القيمة للشاشة من غير علامات تنصيص حول النص، ويرجّعها.','(princ "hi")','القيمة نفسها','print princ طبع'],
    ['prin1','(prin1 قيمة [منفذ])','يطبع القيمة مع علامات تنصيص حول النص، ويرجّعها.','(prin1 "hi")','القيمة نفسها','print prin1 طبع'],
    ['print','(print قيمة [منفذ])','زي prin1 مع سطر جديد بعد الطباعة.','(print 5)','القيمة نفسها','print سطر جديد'],
    ['itoa','(itoa رقم)','يحوّل عدد صحيح لنص.','(itoa 12)','نص','integer to string رقم نص'],
    ['atoi','(atoi نص)','يحوّل نص لعدد صحيح.','(atoi "42")','رقم','string to integer نص رقم'],
    ['atof','(atof نص)','يحوّل نص لعدد عشري.','(atof "3.5")','رقم','string to float نص عشري'],
    ['rtos','(rtos رقم [نظام] [دقة])','يحوّل رقم لنص بعدد منازل عشرية.','(rtos 3.14159 2 2)','نص','real to string عشري نص'],
    ['angtos','(angtos زاوية [نظام] [دقة])','يحوّل زاوية من راديان لدرجات كنص.','(angtos 3.14159 0 2)','نص','angle to string زاوية درجات'],
    ['apply','(apply دالة قائمة)','ينفّذ دالة على وسائط جاهزة في قائمة.','(apply \'+ \'(1 2))','قيمة','apply invoke تنفيذ'],
    ['mapcar','(mapcar دالة قائمة)','يطبّق الدالة على كل عنصر ويرجّع قائمة النواتج.','(mapcar \'1+ \'(1 2 3))','قائمة','mapcar map لكل عنصر'],
    ['quote',"(quote تعبير) أو 'تعبير",'يرجّع التعبير من غير تقييم، وده اللي بيخلي الرموز والقوائم تتحفظ زي ما هي.',"'(1 2 3)",'التعبير زي ما هو','quote quote رموز'],
    ['function','(function دالة)','يجيب قيمة دالة من غير تقييمها، زي \' على اسم دالة.','(mapcar (function 1+) \'(1 2))','دالة','function reference مرجع دالة'],
    ['if','(if شرط حين-الصح [حين-الخطأ])','ينفّذ فرع حسب الشرط، وnil بتعني خطأ.','(if (> 2 1) "yes" "no")','قيمة الفرع','if conditional شرط'],
    ['cond','(cond (شرط نتيجة) ...)','أول شرط صح بياخد نتيجته.','(cond ((= 1 2) "a") (T "b"))','قيمة الفرع','cond conditional شروط'],
    ['progn','(progn تعبير ...)','ينفّذ التعبيرات بالترتيب ويرجّع الأخير.',"(progn (setq x 1) (1+ x))",'قيمة آخر تعبير','progn sequence تسلسل'],
    ['prog1','(prog1 تعبير تعبير ...)','ينفّذ الكل ويرجّع قيمة الأول.','(prog1 7 99)','قيمة أول تعبير','prog1 first value'],
    ['and','(and تعبير ...)','يرجّع nil عند أول تعبير خطأ، أو آخر قيمة لو كلهم صح.','(and T 4)','قيمة أو nil','and منطقي و'],
    ['or','(or تعبير ...)','يرجّع أول قيمة صح، أو nil لو كلهم خطأ.','(or nil 8)','قيمة أو nil','or منطقي أو'],
    ['not','(not قيمة)','T لو القيمة nil، وnil لو فيها أي قيمة.','(not nil)','T أو nil','not negate نفي'],
    ['setq','(setq متغير قيمة ...)','يعطي قيمة لمتغير، ولو مش موجود ينشئه.','(setq x 10)','القيمة الأخيرة','setq assign تعيين'],
    ['let','(let ((متغير قيمة) ...) تعبير ...)','متغيرات محلية مؤقتة للتعبيرات جواه.','(let ((x 3) (y 4)) (* x y))','قيمة آخر تعبير','let local محلي'],
    ['lambda','(lambda (وسائط) تعبير ...)','دالة من غير اسم تستخدم في مكانها.','((lambda (x) (+ x 2)) 3)','قيمة التعبير','lambda anonymous مجهول'],
    ['defun','(defun اسم (وسائط) تعبير ...)','يعرّف دالة باسم دائم.','(defun sq (x) (* x x))','اسم الدالة','defun define تعريف دالة'],
    ['while','(while شرط تعبير ...)','يكرر التعبيرات طول ما الشرط صح.','(setq n 0)(while (< n 3) (setq n (1+ n)))','قيمة آخر دورة','while loop تكرار حلقة'],
    ['repeat','(repeat عدد تعبير ...)','يكرر التعبيرات عدد ثابت من المرات.','(repeat 3 (princ "a"))','قيمة آخر دورة','repeat loop تكرار'],
    ['foreach','(foreach متغير قائمة تعبير ...)','يمشي على عناصر القائمة واحد واحد.','(foreach x \'(1 2 3) (princ x))','قيمة آخر دورة','foreach iterate كل عنصر']
  ];
  var HELP_MAP=null;
  function helpIndex(){
    var i,r;
    if(HELP_MAP)return HELP_MAP;
    HELP_MAP={};
    for(i=0;i<HELP_TABLE.length;i++){
      r=HELP_TABLE[i];
      HELP_MAP[r[0].toUpperCase()]={name:r[0],syntax:r[1],description:r[2],example:r[3],returns:r[4],en:String(r[5]||'')};
    }
    return HELP_MAP;
  }
  function help(name){
    var m=helpIndex(),k=String(name==null?'':name).replace(/^'/,'').trim().toUpperCase(),e;
    if(!k||!m[k])return null;
    e=m[k];
    return {name:e.name,syntax:e.syntax,description:e.description,example:e.example,returns:e.returns};
  }
  function search(q){
    var m=helpIndex(),words=String(q==null?'':q).toLowerCase().split(/\s+/),out=[],k,e,i,w,nm,sc,res;
    words=words.filter(function(x){return x.length>0});
    if(!words.length)return [];
    for(k in m){
      if(!Object.prototype.hasOwnProperty.call(m,k))continue;
      e=m[k];
      sc=0;
      nm=e.name.toLowerCase();
      for(i=0;i<words.length;i++){
        w=words[i];
        if(nm===w)sc+=100;
        else if(nm.indexOf(w)===0)sc+=60;
        else if(nm.indexOf(w)>=0)sc+=35;
        if(e.en.toLowerCase().indexOf(w)>=0)sc+=20;
        if(e.description.indexOf(w)>=0)sc+=15;
        if(e.syntax.toLowerCase().indexOf(w)>=0)sc+=8;
      }
      if(sc>0)out.push({name:e.name,syntax:e.syntax,description:e.description,example:e.example,returns:e.returns,score:sc});
    }
    out.sort(function(a,b){return b.score-a.score||(a.name<b.name?-1:a.name>b.name?1:0)});
    return out.slice(0,10);
  }
  function errInfo(input){
    var o={text:'',fn:'',line:1,col:1,want:'',got:'',need:null},m;
    if(input===null||input===undefined)return o;
    if(typeof input==='string'){o.text=input}
    else if(typeof input==='object'){
      o.text=String(input.error||input.message||'');
      if(input.fn)o.fn=String(input.fn);
      if(input.pos&&num(input.pos.line)){o.line=input.pos.line;o.col=input.pos.col}
      if(input.want)o.want=String(input.want);
      if(input.got!==undefined&&input.got!==null)o.got=String(input.got);
      if(input.need)o.need=input.need;
    }
    m=/\(الدالة ([^،]+)، السطر (\d+)، العمود (\d+)\)/.exec(o.text);
    if(m){
      if(!o.fn)o.fn=m[1];
      o.line=+m[2];o.col=+m[3];
      o.text=o.text.replace(m[0],'').replace(/\s+$/,'');
    }else{
      m=/\(السطر (\d+)، العمود (\d+)\)/.exec(o.text);
      if(m){o.line=+m[1];o.col=+m[2];o.text=o.text.replace(m[0],'').replace(/\s+$/,'')}
    }
    if(!o.fn){
      m=/للدالة ([^\s.،]+)/.exec(o.text)||/^خطأ وسائط: ([^\s]+) يحتاج/.exec(o.text);
      if(m)o.fn=m[1];
    }
    return o;
  }
  function explain(input){
    var i=errInfo(input),t=i.text||'',fn=i.fn||'',title,what,why,fix,ex,h,m,vn,nm,need,got;
    if(/تقسيم على صفر/.test(t)){
      title='قسمة على صفر';
      what='عملية قسمة اتطلب فيها القسمة على صفر.';
      why='المقام قيمته 0، والقسمة على صفر مش معرّفة'+(fn?' (الدالة '+fn+').':'.');
      fix='اتأكد إن المقام مش صفر قبل القسمة، مثلاً بـ (if (= den 0) 0 (/ num den)).';
      ex='(/ 10 2) → 5';
    }else if(/جذر رقم سالب/.test(t)){
      title='جذر رقم سالب';
      what='دالة الجذر التربيعي استلمت رقم أصغر من صفر.';
      why='مفيش رقم حقيقي مربعه يطلع سالب'+(fn?' (الدالة '+fn+').':'.');
      fix='خد القيمة المطلقة الأول: (sqrt (abs x)).';
      ex='(sqrt (abs -9)) → 3';
    }else if(/حلقة|الحد الأقصى للتقييمات/.test(t)){
      title='حلقة لا نهائية';
      what='التقييم وقف عند حد الأمان قبل ما التكرار يخلص.';
      why='شرط while فضل صح للأبد، أو الحلقة مش بتغيّر القيمة اللي الشرط بيعتمد عليها.';
      fix='عدّل قيمة الشرط جوه الحلقة وتأكد إن فيه حالة خروج.';
      ex='(setq n 0) (while (< n 3) (setq n (1+ n)))';
    }else if(/قوس ناقص/.test(t)){
      title='قوس ناقص';
      what='فيه قوس فتح ( من غير ما يتقفل.';
      why='عدد أقواس الفتح أكتر من أقفالها، والنقص اتلاحظ عند السطر '+i.line+'.';
      fix='عدّ الأقواس من أول التعبير، أو اقفل آخر التعبير بـ ).';
      ex='(+ 1 2)';
    }else if(/قوس زيادة/.test(t)){
      title='قوس زيادة';
      what='فيه قوس قفل ) ملهاش فتح.';
      why='عدد أقواس القفل أكتر من الفتح عند السطر '+i.line+'.';
      fix='شيل القوس الزيادة أو افتح تعبير قبله بـ (.';
      ex='(+ 1 2)';
    }else if(/نص غير مغلق/.test(t)){
      title='نص غير مغلق';
      what='نص بدأ بعلامة تنصيص ومقفولش.';
      why='علامة التنصيص التانية ناقصة عند السطر '+i.line+'.';
      fix='اقفل النص بعلامة تنصيص تانية ".';
      ex='(strcat "a" "b") → "ab"';
    }else if(/النقطة|بعد النقطة/.test(t)){
      title='زوج منقوط غلط';
      what='النقطة . مستخدمة في مكان مش مسموح.';
      why='الزوج المنقوط لازم يكون جوه قوس، قبله عنصر واحد وبعده عنصر واحد بالظبط: (كود . قيمة).';
      fix='اكتب الزوج بالشكل (1 . 2)، ولو عايز قائمة عادية استخدم مسافات من غير نقطة.';
      ex="'(1 . 2) → (1 . 2)";
    }else if(/غير موجودة/.test(t)){
      nm=(/غير موجودة\s*([^\s.]+)/.exec(t)||[])[1]||'';
      title='الدالة مش موجودة';
      what='التعبير بدأ باسم مش معروف كدالة.';
      why='الاسم '+(nm||'اللي في أول التعبير')+' مش من الدوال المدمجة ومش متعرّف بـ defun.';
      fix='اتأكد من الاسم أو دوّر عليه بـ LispCore.search، ولو دالة بتاعتك عرّفها بـ defun الأول.';
      ex='(defun sq (x) (* x x)) ثم (sq 5) → 25';
    }else if(/فهرس/.test(t)){
      title='فهرس خارج حدود القائمة';
      what='طلب عنصر برقم فهرس بره حدود القائمة.';
      why=t.replace(/^خطأ فهرس:\s*/,'');
      fix='خلّي الفهرس بين 0 و (length القائمة - 1).';
      ex="(nth 0 '(a b c)) → A";
    }else if(/المتغير|غير معرّف/.test(t)){
      vn=(/المتغير\s+([^\s]+)\s+غير/.exec(t)||[])[1]||'';
      title='متغير غير معرّف';
      what='فيه اسم اتقرأ كمتغير ومش متعرّف.';
      why='المتغير '+(vn||'اللي في التعبير')+' عمره ما اتعمل له setq ولا دخل كوسيط في دالة.';
      fix='عرّفه الأول بقيمة، أو مرّره كوسيط للدالة.';
      ex='(setq x 0) ثم (+ x 1) → 1';
    }else if(/خطأ وسائط/.test(t)){
      need=i.need;got=i.got;
      if(!need){m=/يحتاج (\d+)(?:-(\d+))?\s*وسيط/.exec(t);if(m)need=[+m[1],m[2]?+m[2]:+m[1]]}
      title='عدد الوسائط غلط';
      what='الدالة استلمت عدد وسائط مش مطابق لصيغتها.';
      why=need
        ?('الدالة '+(fn||'')+' محتاجة '+(need[0]===need[1]?need[0]:need[0]+' إلى '+need[1])+' وسيط، ووصلها '+(got!==undefined?got:'عدد مختلف')+'.')
        :('صيغة النداء مش مطابقة لصيغة الدالة'+(fn?' '+fn:'')+'.');
      fix='شوف الصيغة بـ LispCore.help('+(fn?'"'+fn+'"':'اسم الدالة')+') وعدّل عدد الوسائط.';
      h=help(fn);
      ex=h?h.example:'(+ 1 2) → 3';
    }else if(/خطأ نوع/.test(t)){
      if(/ليست دالة/.test(t))i.want='دالة';
      title='نوع القيمة غلط';
      what='الدالة استلمت قيمة من نوع غير اللي بتستناه.';
      why=(i.want&&i.got)
        ?('الدالة '+(fn||'')+' محتاجة '+i.want+'، واللي وصلها '+i.got+'.')
        :('الدالة '+(fn||'')+' محتاجة '+(i.want||'نوع معيّن')+' والقيمة اللي وصلت نوعها مختلف.');
      fix='اتأكد إن الوسيط من النوع الصح قبل النداء، وحوّل لو محتاج بـ itoa أو atoi أو rtos.';
      h=help(fn);
      ex=h?h.example:'(+ 1 2) → 3';
    }else{
      title='خطأ مش مصنّف';
      what=t||'رسالة خطأ من غير نص.';
      why='التصنيف مش معروف للرسالة دي، فالأفضل تقرا نصها الأصلي.';
      fix='قسّم التعبير لأجزاء صغيرة وجرب كل جزء لوحده.';
      ex='(+ 1 2) → 3';
    }
    return {title:title,what:what,why:why,fix:fix,example:ex};
  }

  function selftest(){var c=create(),failures=0,checks=0;function t(name,got,want){checks++;var pass=equal(got,want);console.log((pass?'PASS ':'FAIL ')+name+(pass?'':' expected '+printable(want,true)+' got '+printable(got,true)));if(!pass)failures++}
    t('(+ 1 2 3)',c.evalString('(+ 1 2 3)').value,6);
    t('defun sq then sq 5',c.evalString('(progn (defun sq (x) (* x x)) (sq 5))').value,25);
    t('setq and if',c.evalString('(progn (setq a 10) (if (> a 5) "big" "small"))').value,'big');
    t('cond',c.evalString('(cond ((= 1 2) "a") ((= 1 1) "b"))').value,'b');
    t('mapcar sq',c.evalString('(mapcar \'sq \'(1 2 3))').value,[1,4,9]);
    t('nth',c.evalString('(nth 2 \'(a b c))').value,sym('c'));
    t('strcat',c.evalString('(strcat "a" "b")').value,'ab');t('substr',c.evalString('(substr "abcdef" 2 3)').value,'bcd');
    t('while',c.evalString('(progn (setq n 0) (while (< n 3) (setq n (1+ n))) n)').value,3);
    t('repeat',c.evalString('(progn (setq n 0) (repeat 4 (setq n (1+ n))) n)').value,4);
    t('&optional',c.evalString('(progn (defun opt (a &optional b) (list a b)) (opt 2))').value,[2,nil()]);
    t('/ locals',c.evalString('(progn (defun local (a / b) (setq b (1+ a)) b) (local 4))').value,5);
    t('lambda',c.evalString('((lambda (x) (+ x 2)) 3)').value,5);
    t('let lexical',c.evalString('(let ((x 3) (y 4)) (* x y))').value,12);
    t('progn value',c.evalString('(progn 1 2 3)').value,3);t('prog1 value',c.evalString('(prog1 7 99)').value,7);
    t('and short',c.evalString('(and T 4)').value,4);t('or short',c.evalString('(or nil 8)').value,8);t('not',c.evalString('(not nil)').value,true);
    t('car/cdr',c.evalString('(car (cdr \'(a b c)))').value,sym('b'));t('cons',c.evalString('(cons \'a \'(b c))').value,[sym('a'),sym('b'),sym('c')]);
    t('append reverse',c.evalString('(reverse (append \'(1 2) \'(3 4)))').value,[4,3,2,1]);t('member',c.evalString('(member 2 \'(1 2 3))').value,[2,3]);
    t('assoc',c.evalString('(cdr (assoc \'b \'((a 1) (b 2))))').value,[2]);t('itoa',c.evalString('(itoa 12)').value,'12');t('atoi',c.evalString('(atoi "42")').value,42);
    t('abs/rem',c.evalString('(+ (abs -3) (rem 10 3))').value,4);t('sqrt/expt',c.evalString('(+ (sqrt 9) (expt 2 3))').value,11);
    t('strcase',c.evalString('(strcase "ab")').value,'AB');t('null',c.evalString('(null nil)').value,true);t('foreach',c.evalString('(progn (setq n 0) (foreach x \'(1 2 3) (setq n (+ n x))) n)').value,6);
    var out='';c.host.print=function(s){out=s};
    function tp(name,src,want){checks++;out='';var rr=c.evalString(src);var got=rr.ok?out:('ERR '+rr.error);var pass=equal(got,want);console.log((pass?'PASS ':'FAIL ')+name+(pass?'':' expected '+printable(want,true)+' got '+printable(got,true)));if(!pass)failures++}
    tp('princ symbol name',"(princ 'foo)",'FOO');
    tp('princ dotted cons',"(princ (cons 1 2))",'(1 . 2)');
    tp('prin1 pair with string',"(prin1 '(0 . \"LINE\"))",'(0 . "LINE")');
    tp('princ alist of pairs',"(princ '((1 . 10) (2 . 20)))",'((1 . 10) (2 . 20))');
    t('read pair car',c.evalString("(car '(1 . 2))").value,1);
    t('read pair cdr',c.evalString("(cdr '(1 . 2))").value,2);
    t('cdr of assoc dotted',c.evalString("(cdr (assoc 2 '((1 . 10) (2 . 20))))").value,20);
    t('assoc dotted pair prints',printable(c.evalString("(assoc 2 '((1 . 10) (2 . 20)))").value,true),'(2 . 20)');
    t('cons any cdr prints',printable(c.evalString('(cons 1 2)').value,true),'(1 . 2)');
    t('cons nil proper list',printable(c.evalString('(cons 1 nil)').value,true),'(1)');
    t('cons onto list',printable(c.evalString("(cons 'a '(b c))").value,true),'(A B C)');
    t('list stays proper',printable(c.evalString('(list 1 2)').value,true),'(1 2)');
    t('member on dotted list',printable(c.evalString("(member 2 '(1 2 . 3))").value,true),'(2 . 3)');
    t('nested dotted chain',printable(c.evalString("'(a . (b . c))").value,true),'(A B . C)');
    t('chained cons',printable(c.evalString('(cons 1 (cons 2 3))').value,true),'(1 2 . 3)');
    t('cons improper onto improper',printable(c.evalString("(cons 0 '(1 2 . 3))").value,true),'(0 1 2 . 3)');
    t('equal dotted pairs',c.evalString("(equal '(1 . 2) (cons 1 2))").value,true);
    t('unequal dotted tails',c.evalString("(equal '(1 . 2) '(1 . 3))").value,nil());
    t('cdr nil',c.evalString('(cdr nil)').value,nil());
    t('toJS symbol',toJS(c.evalString("'c").value),'C');
    t('toJS proper list',toJS(c.evalString("'(1 2)").value),[1,2]);
    t('toJS dotted pair flag',(function(){var p=toJS(c.evalString("'(1 . 2)").value);return !!(p.__dotted===true&&p[0]===1&&p[1]===2)})(),true);
    t('toJS entget shape',JSON.stringify(toJS(c.evalString("'((-1 . E) (0 . \"LINE\") (10 1.0 2.0 0.0))").value)),'[[-1,"E"],[0,"LINE"],[10,1,2,0]]');
    t('toJS via core instance',c.toJS(c.evalString("'(a . 1)").value)[0],'A');
    t('error names builtin',c.evalString('(/ 1 0)').error,'خطأ حسابي: تقسيم على صفر. (الدالة /، السطر 1، العمود 1)');
    t('error names innermost function',c.evalString('(progn (defun zz (x) (sqrt -1)) (zz 2))').error.indexOf('خطأ حسابي: جذر رقم سالب. (الدالة sqrt، السطر 1، العمود ')===0,true);
    t('error names user function op',c.evalString('(progn (defun yy (x) (+ x "a")) (yy 1))').error.indexOf('خطأ نوع: مطلوب رقم. (الدالة +، السطر 1، العمود ')===0,true);
    t('error without function keeps old shape',c.evalString('(1 2)').error.indexOf('(السطر 1، العمود 1)')>=0,true);
    var derr=['(1 . 2 3)','(. 1)','(1 .)'];for(var di=0;di<derr.length;di++){checks++;var de=c.evalString(derr[di]);var dok=!de.ok&&typeof de.error==='string'&&de.error.indexOf('السطر')>=0;console.log((dok?'PASS ':'FAIL ')+'dotted reader error '+(di+1));if(!dok)failures++}
    var errors=['(','(setq x)','(/ 1 0)','(nosuch 1)','(+ 1 "x")','(nth 1 2)','(car)','"abc','(1 2)'];for(var i=0;i<errors.length;i++){var er=c.evalString(errors[i]);var good=!er.ok&&typeof er.error==='string'&&er.error.indexOf('السطر')>=0;checks++;console.log((good?'PASS ':'FAIL ')+'error '+(i+1));if(!good)failures++}
    checks++;var boundary1=c.evalString('(setq z 1');console.log((!boundary1.ok?'PASS ':'FAIL ')+'boundary missing paren');if(boundary1.ok)failures++;checks++;var boundary2=c.evalString('(progn (setq q 0) (while T (setq q (1+ q))))');console.log((!boundary2.ok?'PASS ':'FAIL ')+'boundary infinite loop');if(boundary2.ok)failures++;checks++;var boundary3=c.evalString('(+ 1)');console.log((boundary3.ok?'PASS ':'FAIL ')+'boundary valid arity');if(!boundary3.ok)failures++;
    var sv=create({strict:true});
    var e0=explain(c.evalString('(/ 1 0)').error);
    t('explain div by zero',e0.title+'|'+(e0.why.indexOf('الدالة /')>=0?'fn':'nofn'),'قسمة على صفر|fn');
    var e1=explain(c.evalString('(+ 1 "x")').err);
    t('explain type error object',e1.title+'|'+(e1.why.indexOf('رقم')>=0&&e1.why.indexOf('"x"')>=0?'detail':'plain'),'نوع القيمة غلط|detail');
    var e2=explain(c.evalString('(nth 1)').err);
    t('explain arity',e2.title+'|'+(e2.why.indexOf('nth')>=0&&e2.why.indexOf('2 وسيط')>=0&&e2.why.indexOf('1')>=0?'detail':'plain'),'عدد الوسائط غلط|detail');
    t('explain undefined function',explain(c.evalString('(nosuch 1)').error).title,'الدالة مش موجودة');
    t('explain undefined function name',explain(c.evalString('(nosuch 1)').error).why.indexOf('NOSUCH')>=0,true);
    t('explain missing paren',explain(c.evalString('(+ 1 2').error).title,'قوس ناقص');
    t('explain extra paren',explain(c.evalString('(+ 1 2))').error).title,'قوس زيادة');
    t('explain dotted pair',explain(c.evalString('(1 . 2 3)').error).title,'زوج منقوط غلط');
    t('explain infinite loop',explain(c.evalString('(progn (setq q 0) (while T (setq q (1+ q))))').error).title,'حلقة لا نهائية');
    var e3=explain(sv.evalString('(+ y 1)').error);
    t('explain unbound variable',e3.title+'|'+(e3.why.indexOf('Y')>=0?'named':'noname'),'متغير غير معرّف|named');
    var e4=explain(sv.evalString("(nth 5 '(1 2 3))").error);
    t('explain index out of range',e4.title+'|'+(e4.why.indexOf('5')>=0&&e4.why.indexOf('3')>=0?'detail':'plain'),'فهرس خارج حدود القائمة|detail');
    var e5=explain('رسالة غريبة');
    t('explain unknown keeps text',e5.title+'|'+e5.what,'خطأ مش مصنّف|رسالة غريبة');
    t('explain shape',Object.keys(e0).join(',')+'|'+(e0.title&&e0.what&&e0.why&&e0.fix&&e0.example?'full':'empty'),'title,what,why,fix,example|full');
    var h1=help('cons');
    t('help cons',h1.name+'|'+(h1.syntax&&h1.description&&h1.example&&h1.returns?'full':'empty'),'cons|full');
    t('help plus example',help('+').example.length>0,true);
    t('help unknown null',help('nosuch'),nil());
    t('help covers every builtin',(function(){var miss=[],k;for(k in c.builtins){if(Object.prototype.hasOwnProperty.call(c.builtins,k)&&!help(k))miss.push(k)}return miss.length?miss.join(','):'all'})(),'all');
    t('help covers special forms',['quote','function','if','cond','progn','prog1','and','or','not','setq','let','lambda','defun','while','repeat','foreach'].filter(function(k){return !help(k)}).join(',')||'all','all');
    t('search arabic',search('جمع')[0].name,'+');
    t('search english',search('list').map(function(x){return x.name}).indexOf('list')>=0,true);
    t('search returns at most 10',search('a').length<=10,true);
    t('search empty',search('zzzz').length,0);
    console.log(failures?'SELFTEST FAILED: '+failures+' من '+checks:'SELFTEST PASSED: '+checks+'/'+checks);return failures?1:0}
  return{create:create,selftest:selftest,toJS:toJS,printable:printable,explain:explain,help:help,search:search};
}));
if(typeof module==='object'&&module.exports&&require.main===module&&process.argv.indexOf('--selftest')!==-1)process.exit(module.exports.selftest());
