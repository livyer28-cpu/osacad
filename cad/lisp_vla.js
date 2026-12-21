/* OSACAD AutoLISP engine - layer 3: vla / vlax compatibility
 * There is no COM on Android. This file maps the common vla calls onto
 * OSACAD's own entity model. Every mapped call behaves like the AutoCAD one
 * for the properties it supports; every other vla/vlax name is reported as
 * "unsupported in OSACAD" and recorded in the run log.
 */
(function (root) {
  'use strict';
  var E = root.LispEngine || (root.LispEngine = {});
  var V;

  function VlaObject(kind, id, sub) { this.kind = kind; this.id = id || null; this.sub = sub || null; }
  VlaObject.prototype.toString = function () {
    return '<VLA-OBJECT ' + (this.kind === 'entity' ? 'entity ' + this.id : this.kind) + '>';
  };

  function install(engine) {
    V = E.values;
    var T = V.T, Real = V.Real, Ename = V.Ename, Dotted = V.Dotted;
    var isNil = V.isNil, isNum = V.isNum, num = V.num;
    var toPoint = V.toPoint, fromPoint = V.fromPoint, listToArray = V.listToArray, mkList = V.mkList;
    var print = E.print, fail = V.fail;

    function def(name, fn, opts) { engine.defineBuiltin(name, fn, opts); }

    function asVla(v, fn) {
      if (!(v instanceof VlaObject)) fail(fn + ': bad argument type: VLA-OBJECT ' + print(v, true), { code: 'type' });
      return v;
    }
    function asEntity(v, fn) {
      var o = asVla(v, fn);
      if (o.kind !== 'entity') fail(fn + ': expected an entity, got ' + o.kind, { code: 'type' });
      return o;
    }
    function asDoc(v, fn) {
      var o = asVla(v, fn);
      if (o.kind !== 'document') fail(fn + ': expected the ActiveDocument, got ' + o.kind, { code: 'type' });
      return o;
    }
    function asSpace(v, fn) {
      var o = asVla(v, fn);
      if (o.kind !== 'space') fail(fn + ': expected ModelSpace, got ' + o.kind, { code: 'type' });
      return o;
    }
    function entityData(id) { return engine.getEntity(id).data.slice(); }
    function getCode(data, code) {
      for (var i = 0; i < data.length; i++) if (data[i][0] === code) return data[i][1];
      return undefined;
    }
    function setCode(data, code, value) {
      for (var i = 0; i < data.length; i++) if (data[i][0] === code) { data[i] = [code, value]; return data; }
      data.push([code, value]);
      return data;
    }
    function typeOf(data) { return String(getCode(data, 0) || '').toUpperCase(); }

    /* --------------------------------------------------------- document */

    def('VLA-GET-ACTIVEDOCUMENT', function (eng) {
      return new VlaObject('document');
    }, { min: 0, max: 1 });
    def('VLA-GET-MODELSPACE', function (eng, a) {
      asDoc(a[0], 'vla-get-ModelSpace');
      return new VlaObject('space', null, 'Model');
    }, { min: 1, max: 1 });
    def('VLA-GET-NAME', function (eng, a) {
      var o = asDoc(a[0], 'vla-get-Name');
      return o.sub || 'Drawing1';
    }, { min: 1, max: 1 });

    /* ----------------------------------------------------------- creation */

    def('VLA-ADD-LINE', function (eng, a) {
      asSpace(a[0], 'vla-Add-Line');
      var p1 = toPoint(a[1]), p2 = toPoint(a[2]);
      var layer = eng.currentLayer();
      var data = [[0, 'LINE'], [8, layer], [10, p1], [11, p2]];
      var id = eng.addEntity(data);
      return new VlaObject('entity', id);
    }, { min: 3, max: 3 });
    def('VLA-ADD-CIRCLE', function (eng, a) {
      asSpace(a[0], 'vla-Add-Circle');
      var c = toPoint(a[1]), r = num(a[2], 'vla-Add-Circle');
      if (r <= 0) fail('vla-Add-Circle: radius must be positive', { code: 'args' });
      var data = [[0, 'CIRCLE'], [8, eng.currentLayer()], [10, c], [40, r]];
      var id = eng.addEntity(data);
      return new VlaObject('entity', id);
    }, { min: 3, max: 3 });

    /* --------------------------------------------------------- properties */

    def('VLA-GET-LAYER', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Layer');
      var d = entityData(o.id);
      var layer = getCode(d, 8);
      return layer === undefined ? null : String(layer);
    }, { min: 1, max: 1 });
    def('VLA-PUT-LAYER', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-Layer');
      var name = a[1];
      if (typeof name !== 'string') fail('vla-put-Layer: layer name must be a string', { code: 'type' });
      var d = setCode(entityData(o.id), 8, name);
      eng.setEntity(o.id, d);
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-COLOR', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Color');
      var c = getCode(entityData(o.id), 62);
      return c === undefined ? 256 : c; // 256 = BYLAYER
    }, { min: 1, max: 1 });
    def('VLA-PUT-COLOR', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-Color');
      var c = Math.trunc(num(a[1], 'vla-put-Color'));
      eng.setEntity(o.id, setCode(entityData(o.id), 62, c));
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-LINETYPE', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Linetype');
      var t = getCode(entityData(o.id), 6);
      return t === undefined ? 'ByLayer' : String(t);
    }, { min: 1, max: 1 });
    def('VLA-PUT-LINETYPE', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-Linetype');
      var t = a[1];
      if (typeof t !== 'string') fail('vla-put-Linetype: linetype name must be a string', { code: 'type' });
      eng.setEntity(o.id, setCode(entityData(o.id), 6, t));
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-OBJECTNAME', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-ObjectName');
      var t = typeOf(entityData(o.id));
      return t.charAt(0) + t.slice(1).toLowerCase();
    }, { min: 1, max: 1 });
    def('VLA-GET-HANDLE', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Handle');
      var h = getCode(entityData(o.id), 5);
      if (h === undefined) fail('vla-get-Handle: the entity has no handle in this drawing', { code: 'unsupported', unsupported: true });
      return String(h);
    }, { min: 1, max: 1 });

    function lineEnds(eng, o, which) {
      var d = entityData(o.id);
      if (typeOf(d) !== 'LINE') {
        fail('vla-' + which.toLowerCase() + ': only LINE entities have ' + which + ' in OSACAD (got ' + typeOf(d) + ')', { code: 'unsupported', unsupported: true });
      }
      return { data: d, p: getCode(d, which === 'StartPoint' ? 10 : 11) };
    }
    def('VLA-GET-STARTPOINT', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-StartPoint');
      var r = lineEnds(eng, o, 'StartPoint');
      return fromPoint(r.p);
    }, { min: 1, max: 1 });
    def('VLA-PUT-STARTPOINT', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-StartPoint');
      var r = lineEnds(eng, o, 'StartPoint');
      eng.setEntity(o.id, setCode(r.data, 10, toPoint(a[1])));
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-ENDPOINT', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-EndPoint');
      var r = lineEnds(eng, o, 'EndPoint');
      return fromPoint(r.p);
    }, { min: 1, max: 1 });
    def('VLA-PUT-ENDPOINT', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-EndPoint');
      var r = lineEnds(eng, o, 'EndPoint');
      eng.setEntity(o.id, setCode(r.data, 11, toPoint(a[1])));
      return null;
    }, { min: 2, max: 2 });

    function circleData(eng, o, fn) {
      var d = entityData(o.id);
      var t = typeOf(d);
      if (t !== 'CIRCLE' && t !== 'ARC') {
        fail(fn + ': only CIRCLE and ARC have a radius in OSACAD (got ' + t + ')', { code: 'unsupported', unsupported: true });
      }
      return d;
    }
    def('VLA-GET-RADIUS', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Radius');
      var d = circleData(eng, o, 'vla-get-Radius');
      return new Real(getCode(d, 40));
    }, { min: 1, max: 1 });
    def('VLA-PUT-RADIUS', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-Radius');
      var d = circleData(eng, o, 'vla-put-Radius');
      var r = num(a[1], 'vla-put-Radius');
      if (r <= 0) fail('vla-put-Radius: radius must be positive', { code: 'args' });
      eng.setEntity(o.id, setCode(d, 40, r));
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-CENTER', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Center');
      var d = circleData(eng, o, 'vla-get-Center');
      return fromPoint(getCode(d, 10));
    }, { min: 1, max: 1 });
    def('VLA-PUT-CENTER', function (eng, a) {
      var o = asEntity(a[0], 'vla-put-Center');
      var d = circleData(eng, o, 'vla-put-Center');
      eng.setEntity(o.id, setCode(d, 10, toPoint(a[1])));
      return null;
    }, { min: 2, max: 2 });
    def('VLA-GET-LENGTH', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Length');
      var d = entityData(o.id);
      var t = typeOf(d);
      if (t === 'LINE') {
        var p = getCode(d, 10), q = getCode(d, 11);
        var dx = q[0] - p[0], dy = q[1] - p[1], dz = (q[2] || 0) - (p[2] || 0);
        return new Real(Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      if (t === 'ARC') {
        var a0 = getCode(d, 50) * Math.PI / 180, a1 = getCode(d, 51) * Math.PI / 180;
        var sweep = a1 - a0;
        while (sweep <= 0) sweep += Math.PI * 2;
        return new Real(sweep * getCode(d, 40));
      }
      fail('vla-get-Length: only LINE and ARC have a length in OSACAD (got ' + t + ')', { code: 'unsupported', unsupported: true });
    }, { min: 1, max: 1 });

    def('VLA-GET-AREA', function (eng, a) {
      var o = asEntity(a[0], 'vla-get-Area');
      var d = entityData(o.id);
      var t = typeOf(d);
      if (t === 'CIRCLE') {
        var r = getCode(d, 40);
        return new Real(Math.PI * r * r);
      }
      if (t === 'LWPOLYLINE') {
        var pts = [];
        for (var i = 0; i < d.length; i++) if (d[i][0] === 10 && Array.isArray(d[i][1])) pts.push(d[i][1]);
        if (pts.length < 3) return new Real(0);
        var sum = 0;
        for (var j = 0; j < pts.length; j++) {
          var p1 = pts[j], p2 = pts[(j + 1) % pts.length];
          sum += p1[0] * p2[1] - p2[0] * p1[1];
        }
        return new Real(Math.abs(sum) / 2);
      }
      fail('vla-get-Area: only LWPOLYLINE and CIRCLE have an area in OSACAD (got ' + t + ')', { code: 'unsupported', unsupported: true });
    }, { min: 1, max: 1 });

    /* ------------------------------------------------------------ methods */

    def('VLA-DELETE', function (eng, a) {
      var o = asEntity(a[0], 'vla-Delete');
      eng.eraseEntity(o.id);
      return null;
    }, { min: 1, max: 1 });
    def('VLA-UPDATE', function (eng, a) {
      asEntity(a[0], 'vla-Update');
      eng.emit({ type: 'message', data: { kind: 'info', text: 'vla-Update: OSACAD redraws at the end of the run; nothing to update now' } });
      return null;
    }, { min: 1, max: 1 });

    /* ----------------------------------------------------- ename bridging */

    def('VLAX-ENAME->VLA-OBJECT', function (eng, a) {
      if (!(a[0] instanceof Ename)) fail('vlax-ename->vla-object: bad argument type: enamep ' + print(a[0], true), { code: 'type' });
      eng.getEntity(a[0].id); // must exist
      return new VlaObject('entity', a[0].id);
    }, { min: 1, max: 1 });
    def('VLA-OBJECT->ENAME', function (eng, a) {
      var o = asEntity(a[0], 'vla-object->ename');
      return new Ename(o.id);
    }, { min: 1, max: 1 });

    E.vlaFunctionList = [
      'vla-get-ActiveDocument', 'vla-get-ModelSpace', 'vla-get-Name',
      'vla-Add-Line', 'vla-Add-Circle',
      'vla-get-Layer', 'vla-put-Layer', 'vla-get-Color', 'vla-put-Color',
      'vla-get-Linetype', 'vla-put-Linetype', 'vla-get-ObjectName', 'vla-get-Handle',
      'vla-get-StartPoint', 'vla-put-StartPoint', 'vla-get-EndPoint', 'vla-put-EndPoint',
      'vla-get-Radius', 'vla-put-Radius', 'vla-get-Center', 'vla-put-Center',
      'vla-get-Length', 'vla-get-Area', 'vla-Delete', 'vla-Update',
      'vlax-ename->vla-object', 'vla-object->ename', 'vl-load-com'
    ];
    E.VlaObject = VlaObject;
  }

  E.installVLA = install;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
