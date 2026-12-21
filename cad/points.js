/* OSACAD survey points module: import/export points, labels, coordinate table.
 * Standalone. No dependencies. Works as a plain <script> (global OSA_POINTS)
 * or as a CommonJS module for tests.
 * All user-facing strings are Arabic (Egyptian usage, MSA technical terms).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  if (root) { root.OSA_POINTS = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ---------------- Arabic strings ---------------- */
  var STR = {
    // reject reasons
    rEmptyLine: 'سطر فاضي',
    rTooFewCols: 'عدد الأعمدة أقل من المطلوب',
    rBadNumber: 'رقم غير صالح',
    rMissingE: 'الإحداثي الشرقي ناقص أو غير رقم',
    rMissingN: 'الإحداثي الشمالي ناقص أو غير رقم',
    rMissingId: 'رقم النقطة ناقص',
    rDupId: 'رقم النقطة مكرر',
    rDupCoord: 'نقطة بنفس الإحداثيات مكررة',
    rNoZ: 'المنسوب غير موجود',
    // warnings
    wZMissing: 'صفوف من غير منسوب: النقطة اتقرت بإحداثيات أفقية بس، والمنسوب فاضي',
    wUnitUnknown: 'وحدة الملف مش معروفة، الأرقام اتقرت زي ما هي بدون تحويل',
    wMappingGuessed: 'ترتيب الأعمدة متخمن من غير عنوان واضح: راجعه قبل الاعتماد',
    wAmbiguousXY: 'عمود X في المساحة معناه الشمالي (Northing) وY معناه الشرقي (Easting). راجع الترتيب',
    wDuplicateHeader: 'عنوان مكرر في الملف',
    wExtraCols: 'أعمدة زيادة في الملف اتقرت ككود نقطة',
    // errors
    eNoData: 'الملف مفيهوش صفوف بيانات',
    eBinaryXls: 'ملف XLS قديم (ثنائي) مش مدعوم. افتحه في إكسل واحفظه XLSX أو CSV',
    eBadXlsx: 'ملف XLSX مش مقروء (الملف تالف أو مش ZIP صحيح)',
    eNoSheet: 'ملف XLSX مفيهوش ورقة عمل',
    eInflate: 'فك الضغط مش متاح في المتصفح ده. حوّل الملف إلى CSV',
    eNoPoints: 'مفيش نقاط صالحة للتصدير',
    eBadInterval: 'فاصل الكنتور لازم يكون رقم أكبر من صفر',
    // ui labels
    uTitle: 'نقاط المساحة',
    uId: 'رقم النقطة',
    uE: 'الشرقي',
    uN: 'الشمالي',
    uZ: 'المنسوب',
    uCode: 'الكود',
    uUnit: 'الوحدة',
    uCount: 'عدد النقاط',
    uRejected: 'صفوف مرفوضة',
    uRow: 'سطر',
    uReason: 'السبب',
    uMeter: 'متر',
    uMillimeter: 'مم',
    uFoot: 'قدم',
    uUnknown: 'غير معروف',
    uImport: 'استيراد نقاط',
    uExport: 'تصدير نقاط',
    uLabel: 'كتابة الإحداثيات',
    uTable: 'جدول الإحداثيات'
  };

  /* ---------------- unit handling ---------------- */
  // factor to metres. Only these three are defined; anything else is 'unknown'
  // and nothing is converted.
  var UNIT_TO_M = { m: 1, mm: 0.001, ft: 0.3048 };

  function unitKnown(u) { return Object.prototype.hasOwnProperty.call(UNIT_TO_M, u); }

  function unitLabel(u) {
    if (u === 'm') return STR.uMeter;
    if (u === 'mm') return STR.uMillimeter;
    if (u === 'ft') return STR.uFoot;
    return STR.uUnknown;
  }

  // Convert a length between units. Returns null when either unit is unknown,
  // so the caller never gets a silently wrong number.
  function convertLength(value, from, to) {
    if (!unitKnown(from) || !unitKnown(to)) return null;
    return value * UNIT_TO_M[from] / UNIT_TO_M[to];
  }

  function normaliseUnitToken(t) {
    if (!t) return null;
    var s = String(t).toLowerCase().replace(/[().\[\]:]/g, ' ').trim();
    if (/^(m|meter|metre|meters|metres|متر|م)$/.test(s)) return 'm';
    if (/^(mm|millimeter|millimetre|millimeters|مم)$/.test(s)) return 'mm';
    if (/^(ft|foot|feet|قدم)$/.test(s)) return 'ft';
    return null;
  }

  /* ---------------- number parsing ---------------- */
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

  // Turns Arabic-Indic / Persian digits into ASCII and the Arabic decimal
  // separator into '.', then parses strictly. Returns null for anything that
  // is not a finite number (empty, 'NaN', '1,5,6', '12abc').
  function parseNumber(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim();
    if (!s) return null;
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var a = AR_DIGITS.indexOf(ch);
      var f = FA_DIGITS.indexOf(ch);
      if (a >= 0) out += String(a);
      else if (f >= 0) out += String(f);
      else if (ch === '٫' || ch === '٬') out += '.';
      else out += ch;
    }
    out = out.replace(/\s+/g, '');
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(out)) return null;
    var v = Number(out);
    if (!isFinite(v)) return null;
    return v;
  }

  function roundTo(v, decimals) {
    if (v === null || v === undefined || !isFinite(v)) return '';
    var f = Math.pow(10, decimals);
    var r = Math.round(v * f) / f;
    if (Object.is(r, -0)) r = 0;
    return r.toFixed(decimals);
  }

  /* ---------------- header keyword detection ---------------- */
  var KW = {
    id: ['id', 'p', 'pt', 'pnt', 'point', 'pointno', 'no', 'num', 'number', 'station', 'stn',
         'رقم', 'رقم النقطة', 'مسلسل', 'نقطة', 'النقطة', 'م'],
    e: ['e', 'east', 'easting', 'y', 'x', 'شرقي', 'شرق', 'الشرقي', 'ايقونة'],
    n: ['n', 'north', 'northing', 'x', 'y', 'شمالي', 'شمال', 'الشمالي'],
    z: ['z', 'elev', 'elevation', 'rl', 'height', 'level', 'h', 'منسوب', 'المنسوب', 'ارتفاع', 'منوب'],
    code: ['code', 'desc', 'description', 'note', 'remark', 'كود', 'وصف', 'ملاحظات', 'ملاحظة']
  };

  function normHeaderCell(c) {
    return String(c === null || c === undefined ? '' : c)
      .toLowerCase()
      .replace(/[\u0640]/g, '')      // tatweel
      .replace(/[().\[\]:،,\-_/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function headerKind(cell) {
    var c = normHeaderCell(cell);
    if (!c) return null;
    var base = c.split(' ')[0];
    function has(list) { return list.indexOf(c) >= 0 || list.indexOf(base) >= 0; }
    if (has(KW.z)) return 'z';
    if (has(KW.id)) return 'id';
    if (has(KW.code)) return 'code';
    var isX = (c === 'x' || base === 'x');
    var isY = (c === 'y' || base === 'y');
    if (isX || isY) return 'xy';
    if (has(KW.e)) return 'e';
    if (has(KW.n)) return 'n';
    return null;
  }

  /* ---------------- delimiter detection ---------------- */
  function countChar(s, ch) {
    var n = 0;
    for (var i = 0; i < s.length; i++) if (s.charAt(i) === ch) n++;
    return n;
  }

  function splitLine(line, delim) {
    if (delim === 'space') return line.trim().split(/\s+/);
    if (delim === 'tab') return line.split('\t');
    return line.split(delim);
  }

  // Picks the delimiter that splits the first few data lines most consistently.
  // Never guesses from a single line.
  function detectDelimiter(lines) {
    var sample = [];
    for (var i = 0; i < lines.length && sample.length < 5; i++) {
      if (String(lines[i]).trim()) sample.push(String(lines[i]));
    }
    if (!sample.length) return { delimiter: ',', confident: false };
    var candidates = [',', ';', 'tab', 'space'];
    var best = null;
    for (var c = 0; c < candidates.length; c++) {
      var d = candidates[c];
      var counts = sample.map(function (l) { return splitLine(l, d).length; });
      var mode = counts[0];
      var same = counts.every(function (n) { return n === mode; });
      var score = (same ? 100 : 0) + mode * 10;
      if (mode < 2) score = -1;
      if (!best || score > best.score) best = { delimiter: d, score: score, cols: mode, consistent: same };
    }
    if (!best || best.score < 0) return { delimiter: 'space', confident: false, cols: 0 };
    return { delimiter: best.delimiter, confident: best.consistent, cols: best.cols };
  }

  /* ---------------- header analysis ---------------- */
  // Reads the first row and reports which column plays which role.
  // Returns null when the row does not look like a header.
  function analyseHeader(cells) {
    var roles = { id: null, e: null, n: null, z: null, code: null };
    var found = 0, xs = [], ys = [];
    for (var i = 0; i < cells.length; i++) {
      var k = headerKind(cells[i]);
      if (k === 'xy') { if (/^\s*x\s*$/i.test(normHeaderCell(cells[i]))) xs.push(i); else ys.push(i); continue; }
      if (!k) continue;
      if (roles[k] === null) { roles[k] = i; found++; }
    }
    // X / Y naming: surveying convention X=Northing, Y=Easting.
    var ambiguousXY = false;
    if (xs.length && roles.e === null && roles.n === null) {
      roles.n = xs[0];
      if (ys.length) roles.e = ys[0]; else roles.e = null;
      ambiguousXY = true;
      found += 2;
    } else if (ys.length && roles.e === null) { roles.e = ys[0]; found++; }
    if (found < 2) return null;
    if (roles.e === null || roles.n === null) return null;
    return { roles: roles, ambiguousXY: ambiguousXY, found: found };
  }

  function detectUnitInHeader(cells) {
    for (var i = 0; i < cells.length; i++) {
      var raw = String(cells[i] === null || cells[i] === undefined ? '' : cells[i]);
      var m = raw.match(/[\(\[]\s*([A-Za-zم]{1,6})\s*[\)\]]/);
      if (m) {
        var u = normaliseUnitToken(m[1]);
        if (u) return u;
      }
      var m2 = raw.match(/(?:unit|units|وحدة|الوحدة)\s*[:=]\s*([A-Za-zم]{1,6})/i);
      if (m2) {
        var u2 = normaliseUnitToken(m2[1]);
        if (u2) return u2;
      }
    }
    return null;
  }

  /* ---------------- grid -> points ---------------- */
  // Shared by CSV/TXT/XYZ/XLSX/XLS so every format behaves the same.
  // grid: array of rows, each row an array of cell strings.
  function gridToPoints(grid, opts) {
    opts = opts || {};
    // Decimal comma is only applied when the caller says the file uses it;
    // guessing would turn "500,000" (five hundred thousand) into 500.000.
    var decimalComma = !!opts.decimalComma;
    if (decimalComma) {
      grid = grid.map(function (row) {
        return row.map(function (c) {
          var v = String(c === null || c === undefined ? '' : c).trim();
          if (/^[+-]?\d+,\d+$/.test(v)) return v.replace(',', '.');
          return c;
        });
      });
    }
    var warnings = [];
    var rejected = [];
    var rows = [];
    for (var r = 0; r < grid.length; r++) {
      var row = grid[r] || [];
      var blank = row.every(function (c) { return String(c === null || c === undefined ? '' : c).trim() === ''; });
      if (!blank) rows.push({ index: r + 1, cells: row });
    }
    if (!rows.length) return { ok: false, error: { code: 'NO_DATA', reason: STR.eNoData } };

    var firstCells = rows[0].cells.map(function (c) { return String(c === null || c === undefined ? '' : c); });
    var headerInfo = analyseHeader(firstCells);
    var hasHeader = opts.hasHeader === undefined ? !!headerInfo : !!opts.hasHeader;

    var mapping = null, mappingSource = null, ambiguousXY = false;
    var unit = null, unitSource = null;
    if (hasHeader) {
      if (headerInfo) {
        mapping = { id: headerInfo.roles.id, e: headerInfo.roles.e, n: headerInfo.roles.n, z: headerInfo.roles.z, code: headerInfo.roles.code };
        mappingSource = 'header';
        ambiguousXY = headerInfo.ambiguousXY;
      }
      unit = detectUnitInHeader(firstCells);
      if (unit) unitSource = 'header';
    }
    if (opts.mapping) {
      mapping = { id: opts.mapping.id, e: opts.mapping.e, n: opts.mapping.n, z: opts.mapping.z, code: opts.mapping.code };
      mappingSource = 'caller';
      ambiguousXY = false;
    }
    if (!mapping) {
      mapping = { id: 0, e: 1, n: 2, z: 3, code: null };
      mappingSource = 'default';
    }
    if (!unit) {
      unit = opts.unit && unitKnown(opts.unit) ? opts.unit : 'unknown';
      unitSource = opts.unit && unitKnown(opts.unit) ? 'caller' : 'unknown';
    }
    if (ambiguousXY) warnings.push({ code: 'AMBIGUOUS_XY', reason: STR.wAmbiguousXY });
    if (mappingSource === 'default') warnings.push({ code: 'MAPPING_GUESSED', reason: STR.wMappingGuessed });
    if (unit === 'unknown') warnings.push({ code: 'UNIT_UNKNOWN', reason: STR.wUnitUnknown });

    var start = hasHeader ? 1 : 0;
    var points = [];
    var seenId = Object.create(null);
    var seenCoord = Object.create(null);
    var zMissing = 0;

    for (var i = start; i < rows.length; i++) {
      var item = rows[i];
      var cells = item.cells;
      var lineNo = item.index;
      var rawText = cells.join(' ').trim();
      if (cells.length <= mapping.n || cells.length <= mapping.e) {
        rejected.push({ line: lineNo, raw: rawText, code: 'TOO_FEW_COLS', reason: STR.rTooFewCols });
        continue;
      }
      var eRaw = cells[mapping.e], nRaw = cells[mapping.n];
      var e = parseNumber(eRaw), n = parseNumber(nRaw);
      if (e === null) { rejected.push({ line: lineNo, raw: rawText, code: 'BAD_E', reason: STR.rMissingE }); continue; }
      if (n === null) { rejected.push({ line: lineNo, raw: rawText, code: 'BAD_N', reason: STR.rMissingN }); continue; }
      var z = null;
      if (mapping.z !== null && mapping.z !== undefined && mapping.z < cells.length) {
        var zRaw = cells[mapping.z];
        if (String(zRaw === null || zRaw === undefined ? '' : zRaw).trim() !== '') {
          z = parseNumber(zRaw);
          if (z === null) {
            rejected.push({ line: lineNo, raw: rawText, code: 'BAD_Z', reason: STR.rBadNumber });
            continue;
          }
        } else { zMissing++; }
      } else { zMissing++; }
      var id = null;
      if (mapping.id !== null && mapping.id !== undefined && mapping.id < cells.length) {
        var idRaw = String(cells[mapping.id] === null || cells[mapping.id] === undefined ? '' : cells[mapping.id]).trim();
        if (idRaw) id = idRaw;
      }
      if (!id) id = String(points.length + rejected.length + 1);
      var code = null;
      if (mapping.code !== null && mapping.code !== undefined && mapping.code < cells.length) {
        var cRaw = String(cells[mapping.code] === null || cells[mapping.code] === undefined ? '' : cells[mapping.code]).trim();
        if (cRaw) code = cRaw;
      }
      if (seenId[id]) { rejected.push({ line: lineNo, raw: rawText, code: 'DUP_ID', reason: STR.rDupId + ': ' + id }); continue; }
      var key = roundTo(e, 6) + '|' + roundTo(n, 6);
      var dupOf = seenCoord[key] || null;
      seenId[id] = true;
      if (!dupOf) seenCoord[key] = id;
      // A duplicate coordinate is kept (it may be a real, differently coded
      // point) but flagged; TIN drops repeats with its own stated reason.
      points.push({ id: id, e: e, n: n, z: z, code: code, line: lineNo, dupCoord: !!dupOf, dupOf: dupOf });
    }

    if (zMissing > 0) warnings.push({ code: 'Z_MISSING', reason: STR.wZMissing + ' (' + zMissing + ')' });
    var dupCount = points.filter(function (p) { return p.dupCoord; }).length;
    if (dupCount > 0) warnings.push({ code: 'DUP_COORD', reason: STR.rDupCoord + ' (' + dupCount + ')' });
    if (!points.length) {
      return { ok: false, error: { code: 'NO_VALID_POINTS', reason: STR.eNoData }, rejected: rejected, warnings: warnings };
    }
    return {
      ok: true,
      points: points,
      rejected: rejected,
      warnings: warnings,
      delimiter: opts.delimiter || null,
      hasHeader: hasHeader,
      mapping: mapping,
      mappingSource: mappingSource,
      unit: unit,
      unitLabel: unitLabel(unit),
      unitSource: unitSource,
      needsConfirmation: unitSource !== 'caller' || mappingSource === 'default' || ambiguousXY,
      stats: { rows: rows.length - start, accepted: points.length, rejected: rejected.length, zMissing: zMissing }
    };
  }

  /* ---------------- text formats: CSV / TXT / XYZ ---------------- */
  function textToGrid(text, opts) {
    opts = opts || {};
    var raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    var lines = raw.split('\n');
    // Drop comment lines (# or ; at start) and keep them out of the grid.
    lines = lines.filter(function (l) { return !/^\s*[#]/.test(l); });
    var det = detectDelimiter(lines);
    var delim = opts.delimiter || det.delimiter;
    if (delim === '\t') delim = 'tab';
    var grid = lines.map(function (l) {
      return splitLine(l, delim).map(function (c) { return String(c).trim().replace(/^"(.*)"$/, '$1'); });
    });
    return { grid: grid, delimiter: delim, delimiterConfident: det.confident };
  }

  // opts: { unit, mapping:{id,e,n,z,code}, delimiter, hasHeader }
  function parsePointsText(text, opts) {
    opts = opts || {};
    var t = textToGrid(text, opts);
    var res = gridToPoints(t.grid, {
      unit: opts.unit, mapping: opts.mapping, hasHeader: opts.hasHeader, delimiter: t.delimiter,
      decimalComma: opts.decimalComma
    });
    res.format = 'text';
    res.delimiter = t.delimiter;
    res.delimiterConfident = t.delimiterConfident;
    return res;
  }

  /* ---------------- XLSX (Office Open XML) ---------------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  async function inflateRawDefault(bytes) {
    if (typeof DecompressionStream === 'function') {
      var ds = new DecompressionStream('deflate-raw');
      var stream = new Blob([bytes]).stream().pipeThrough(ds);
      var buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error(STR.eInflate);
  }

  var inflateRaw = inflateRawDefault;

  function readZipEntries(bytes) {
    var eocd = -1;
    var start = Math.max(0, bytes.length - 66000);
    for (var i = bytes.length - 22; i >= start; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(STR.eBadXlsx);
    var count = u16(bytes, eocd + 10);
    var cdOffset = u32(bytes, eocd + 16);
    var entries = {};
    var p = cdOffset;
    for (var k = 0; k < count; k++) {
      if (u32(bytes, p) !== 0x02014b50) break;
      var method = u16(bytes, p + 10);
      var compSize = u32(bytes, p + 20);
      var nameLen = u16(bytes, p + 28);
      var extraLen = u16(bytes, p + 30);
      var commentLen = u16(bytes, p + 32);
      var localOff = u32(bytes, p + 42);
      var name = '';
      for (var j = 0; j < nameLen; j++) name += String.fromCharCode(bytes[p + 46 + j]);
      var lNameLen = u16(bytes, localOff + 26);
      var lExtraLen = u16(bytes, localOff + 28);
      var dataStart = localOff + 30 + lNameLen + lExtraLen;
      entries[name] = { method: method, compSize: compSize, dataStart: dataStart };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function readZipEntry(bytes, entry) {
    var data = bytes.subarray(entry.dataStart, entry.dataStart + entry.compSize);
    if (entry.method === 0) return data;
    if (entry.method === 8) return await inflateRaw(data);
    throw new Error(STR.eBadXlsx);
  }

  function xmlUnescape(s) {
    return String(s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (m, d) { return String.fromCodePoint(parseInt(d, 10)); })
      .replace(/&amp;/g, '&');
  }

  function colLetterToIndex(ref) {
    var m = String(ref).match(/^([A-Z]+)/i);
    if (!m) return -1;
    var s = m[1].toUpperCase(), n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }

  function parseSharedStrings(xml) {
    var out = [];
    var siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g, m;
    while ((m = siRe.exec(xml))) {
      var body = m[1], text = '', tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g, tm;
      while ((tm = tRe.exec(body))) text += xmlUnescape(tm[1]);
      out.push(text);
    }
    return out;
  }

  function parseSheetXml(xml, shared) {
    var grid = [];
    var rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g, rm;
    while ((rm = rowRe.exec(xml))) {
      var rowBody = rm[2];
      var cells = [];
      var cRe = /<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g, cm;
      while ((cm = cRe.exec(rowBody))) {
        var attrs = cm[1], inner = cm[3] || '';
        var refM = attrs.match(/\br="([A-Z]+\d+)"/i);
        var idx = refM ? colLetterToIndex(refM[1]) : cells.length;
        var typeM = attrs.match(/\bt="([^"]+)"/);
        var type = typeM ? typeM[1] : 'n';
        var value = '';
        if (type === 'inlineStr') {
          var tRe2 = /<t\b[^>]*>([\s\S]*?)<\/t>/g, t2;
          while ((t2 = tRe2.exec(inner))) value += xmlUnescape(t2[1]);
        } else {
          var vM = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          if (vM) {
            value = xmlUnescape(vM[1]);
            if (type === 's') { var si = parseInt(value, 10); value = shared[si] === undefined ? '' : shared[si]; }
          }
        }
        while (cells.length < idx) cells.push('');
        cells[idx] = value;
      }
      grid.push(cells);
    }
    return grid;
  }

  async function parseXlsx(bytes, opts) {
    try {
      return await parseXlsxInner(bytes, opts);
    } catch (err) {
      return { ok: false, error: { code: 'XLSX_READ_FAILED', reason: (err && err.message) ? err.message : STR.eBadXlsx } };
    }
  }

  async function parseXlsxInner(bytes, opts) {
    var entries;
    try { entries = readZipEntries(bytes); } catch (err) { return { ok: false, error: { code: 'BAD_XLSX', reason: STR.eBadXlsx } }; }
    var dec = new TextDecoder('utf-8');
    var shared = [];
    if (entries['xl/sharedStrings.xml']) {
      shared = parseSharedStrings(dec.decode(await readZipEntry(bytes, entries['xl/sharedStrings.xml'])));
    }
    var sheetNames = Object.keys(entries).filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort();
    if (!sheetNames.length) return { ok: false, error: { code: 'NO_SHEET', reason: STR.eNoSheet } };
    var sheetName = opts && opts.sheet ? 'xl/worksheets/' + opts.sheet : sheetNames[0];
    if (!entries[sheetName]) sheetName = sheetNames[0];
    var grid = parseSheetXml(dec.decode(await readZipEntry(bytes, entries[sheetName])), shared);
    var res = gridToPoints(grid, opts || {});
    res.format = 'xlsx';
    res.sheet = sheetName.replace('xl/worksheets/', '').replace('.xml', '');
    res.sheets = sheetNames.map(function (n) { return n.replace('xl/worksheets/', '').replace('.xml', ''); });
    return res;
  }

  /* ---------------- XLS: SpreadsheetML 2003 and HTML table exports ---------------- */
  function parseSpreadsheetMl(xml, opts) {
    var grid = [];
    var rowRe = /<Row\b[^>]*>([\s\S]*?)<\/Row>/g, rm;
    while ((rm = rowRe.exec(xml))) {
      var body = rm[1], cells = [];
      var cellRe = /<Cell\b([^>]*?)(\/>|>([\s\S]*?)<\/Cell>)/g, cm;
      while ((cm = cellRe.exec(body))) {
        var attrs = cm[1], inner = cm[3] || '';
        var idxM = attrs.match(/ss:Index="(\d+)"/);
        if (idxM) { var want = parseInt(idxM[1], 10) - 1; while (cells.length < want) cells.push(''); }
        var dM = inner.match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/);
        cells.push(dM ? xmlUnescape(dM[1]) : '');
      }
      grid.push(cells);
    }
    var res = gridToPoints(grid, opts || {});
    res.format = 'xls-spreadsheetml';
    return res;
  }

  function parseHtmlTable(html, opts) {
    var grid = [];
    var rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, rm;
    while ((rm = rowRe.exec(html))) {
      var body = rm[1], cells = [];
      var cellRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi, cm;
      while ((cm = cellRe.exec(body))) {
        var txt = cm[1].replace(/<[^>]*>/g, '');
        cells.push(xmlUnescape(txt).replace(/&nbsp;/g, ' ').trim());
      }
      grid.push(cells);
    }
    var res = gridToPoints(grid, opts || {});
    res.format = 'xls-html';
    return res;
  }

  /* ---------------- file dispatcher ---------------- */
  function extOf(name) {
    var m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function looksBinary(bytes) {
    if (!bytes || bytes.length < 8) return false;
    return bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0;
  }

  // file: { name: 'points.csv', text: '...' }  or  { name: 'points.xlsx', bytes: Uint8Array }
  // Returns a Promise always (XLSX needs async inflate).
  async function parsePointsFile(file, opts) {
    try {
      return await parsePointsFileInner(file, opts);
    } catch (err) {
      return { ok: false, error: { code: 'READ_FAILED', reason: (err && err.message) ? err.message : STR.eNoData } };
    }
  }

  async function parsePointsFileInner(file, opts) {
    opts = opts || {};
    var name = file && file.name ? file.name : '';
    var ext = extOf(name);
    var bytes = file && file.bytes ? file.bytes : null;
    var text = file && typeof file.text === 'string' ? file.text : null;

    if (bytes && (ext === 'xlsx' || ext === 'xlsm' || (ext === '' && bytes[0] === 0x50 && bytes[1] === 0x4b))) {
      return await parseXlsx(bytes, opts);
    }
    if (bytes && looksBinary(bytes)) {
      return { ok: false, error: { code: 'BINARY_XLS', reason: STR.eBinaryXls } };
    }
    if (bytes && !text) text = new TextDecoder('utf-8').decode(bytes);
    if (text === null) return { ok: false, error: { code: 'NO_CONTENT', reason: STR.eNoData } };
    var head = text.replace(/^\uFEFF/, '').trim().slice(0, 400).toLowerCase();
    if (ext === 'xls' || ext === 'xml') {
      if (head.indexOf('urn:schemas-microsoft-com:office:spreadsheet') >= 0) return parseSpreadsheetMl(text, opts);
      if (head.indexOf('<html') >= 0 || head.indexOf('<table') >= 0) return parseHtmlTable(text, opts);
      if (head.indexOf('<?xml') === 0 || head.indexOf('<workbook') >= 0) return parseSpreadsheetMl(text, opts);
      return { ok: false, error: { code: 'UNKNOWN_XLS', reason: STR.eBinaryXls } };
    }
    if (head.indexOf('<html') >= 0 && head.indexOf('<table') >= 0) return parseHtmlTable(text, opts);
    return parsePointsText(text, opts);
  }

  /* ---------------- export ---------------- */
  var EXPORT_COLUMNS = ['id', 'e', 'n', 'z', 'code'];

  function headerLabels(locale) {
    var ar = locale === 'ar';
    return { id: ar ? 'رقم النقطة' : 'ID', e: ar ? 'الشرقي' : 'E', n: ar ? 'الشمالي' : 'N',
             z: ar ? 'المنسوب' : 'Z', code: ar ? 'الكود' : 'CODE' };
  }

  function pointsToRows(points, opts) {
    opts = opts || {};
    var cols = opts.columns || EXPORT_COLUMNS;
    var dec = opts.decimals === undefined ? 3 : opts.decimals;
    return points.map(function (p) {
      return cols.map(function (c) {
        if (c === 'id') return String(p.id);
        if (c === 'code') return p.code === null || p.code === undefined ? '' : String(p.code);
        var v = p[c];
        if (v === null || v === undefined) return '';
        return roundTo(v, dec);
      });
    });
  }

  function csvEscape(v) {
    var s = String(v === null || v === undefined ? '' : v);
    if (/[",;\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportPointsText(points, format, opts) {
    opts = opts || {};
    if (!points || !points.length) return { ok: false, error: { code: 'NO_POINTS', reason: STR.eNoPoints } };
    var cols = opts.columns || (format === 'xyz' ? ['e', 'n', 'z'] : EXPORT_COLUMNS);
    var rows = pointsToRows(points, { columns: cols, decimals: opts.decimals });
    var head = opts.header === undefined ? format !== 'txt' : !!opts.header;
    var labels = headerLabels(opts.locale);
    var sep = format === 'csv' ? (opts.separator || ',') : (format === 'txt' ? '\t' : ' ');
    var lines = [];
    if (head) lines.push(cols.map(function (c) { return labels[c]; }).join(sep));
    rows.forEach(function (r) {
      lines.push(format === 'csv' ? r.map(csvEscape).join(sep) : r.join(sep));
    });
    var text = lines.join('\n') + '\n';
    var ext = format === 'csv' ? 'csv' : (format === 'txt' ? 'txt' : 'xyz');
    return {
      ok: true, text: text, filename: (opts.basename || 'points') + '.' + ext,
      mime: 'text/' + (format === 'csv' ? 'csv' : 'plain'),
      format: format, count: points.length
    };
  }

  /* ---- minimal ZIP writer, method 0 (store): a real .xlsx with no library ---- */
  var CRC_TABLE = (function () {
    var t = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = -1;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  function utf8Bytes(s) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(s);
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }

  function zipStore(files) {
    // files: [{name, data: Uint8Array}]
    var chunks = [], central = [], offset = 0;
    function push(u8) { chunks.push(u8); offset += u8.length; }
    function w16(v) { return new Uint8Array([v & 255, (v >> 8) & 255]); }
    function w32(v) { return new Uint8Array([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]); }
    function concat(list) {
      var len = 0; list.forEach(function (a) { len += a.length; });
      var out = new Uint8Array(len), p = 0;
      list.forEach(function (a) { out.set(a, p); p += a.length; });
      return out;
    }
    files.forEach(function (f) {
      var nameBytes = utf8Bytes(f.name);
      var crc = crc32(f.data);
      var local = [w32(0x04034b50), w16(20), w16(0x0800), w16(0), w16(0), w16(0), w32(crc), w32(f.data.length), w32(f.data.length), w16(nameBytes.length), w16(0), nameBytes];
      var localBytes = concat(local);
      central.push(concat([w32(0x02014b50), w16(20), w16(20), w16(0x0800), w16(0), w16(0), w16(0), w32(crc), w32(f.data.length), w32(f.data.length), w16(nameBytes.length), w16(0), w16(0), w16(0), w16(0), w32(0), w32(offset), nameBytes]));
      push(localBytes);
      push(f.data);
    });
    var cdStart = offset;
    central.forEach(push);
    var cdSize = offset - cdStart;
    push(concat([w32(0x06054b50), w16(0), w16(0), w16(files.length), w16(files.length), w32(cdSize), w32(cdStart), w16(0)]));
    return concat(chunks);
  }

  function xmlEscape(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colName(i) {
    var s = '';
    i = i + 1;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function sheetXmlFromGrid(grid) {
    var rows = grid.map(function (row, r) {
      var cells = row.map(function (val, c) {
        var ref = colName(c) + (r + 1);
        var num = val !== '' && val !== null && val !== undefined && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(String(val));
        if (num) return '<c r="' + ref + '"><v>' + String(val) + '</v></c>';
        return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(val) + '</t></is></c>';
      }).join('');
      return '<row r="' + (r + 1) + '">' + cells + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows + '</sheetData></worksheet>';
  }

  // Real .xlsx, stored (not compressed) so no zip library is needed.
  function exportPointsXlsx(points, opts) {
    opts = opts || {};
    if (!points || !points.length) return { ok: false, error: { code: 'NO_POINTS', reason: STR.eNoPoints } };
    var cols = opts.columns || EXPORT_COLUMNS;
    var labels = headerLabels(opts.locale);
    var grid = [cols.map(function (c) { return labels[c]; })].concat(pointsToRows(points, { columns: cols, decimals: opts.decimals }));
    var sheet = opts.sheetName || 'Points';
    var files = [
      { name: '[Content_Types].xml', data: utf8Bytes('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>') },
      { name: '_rels/.rels', data: utf8Bytes('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>') },
      { name: 'xl/workbook.xml', data: utf8Bytes('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="' + xmlEscape(sheet) + '" sheetId="1" r:id="rId1"/></sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>') },
      { name: 'xl/worksheets/sheet1.xml', data: utf8Bytes(sheetXmlFromGrid(grid)) }
    ];
    return {
      ok: true, bytes: zipStore(files),
      filename: (opts.basename || 'points') + '.xlsx',
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      format: 'xlsx', count: points.length
    };
  }

  // SpreadsheetML 2003 (.xls). Single XML file; Excel and most Android office
  // apps open it. Stated as "XLS (XML)" in the UI, not as a binary .xls.
  function exportPointsXlsXml(points, opts) {
    opts = opts || {};
    if (!points || !points.length) return { ok: false, error: { code: 'NO_POINTS', reason: STR.eNoPoints } };
    var cols = opts.columns || EXPORT_COLUMNS;
    var labels = headerLabels(opts.locale);
    var rows = [cols.map(function (c) { return labels[c]; })].concat(pointsToRows(points, { columns: cols, decimals: opts.decimals }));
    var body = rows.map(function (r) {
      return '<Row>' + r.map(function (v) {
        var isNum = v !== '' && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(String(v));
        return '<Cell><Data ss:Type="' + (isNum ? 'Number' : 'String') + '">' + xmlEscape(v) + '</Data></Cell>';
      }).join('') + '</Row>';
    }).join('');
    var xml = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Worksheet ss:Name="Points"><Table>' + body + '</Table></Worksheet></Workbook>';
    return { ok: true, text: xml, filename: (opts.basename || 'points') + '.xls',
             mime: 'application/vnd.ms-excel', format: 'xls-xml', count: points.length };
  }

  /* ---------------- drawing: labels ---------------- */
  function bbox(points) {
    var out = { minE: Infinity, minN: Infinity, maxE: -Infinity, maxN: -Infinity, minZ: null, maxZ: null, count: 0 };
    (points || []).forEach(function (p) {
      if (!isFinite(p.e) || !isFinite(p.n)) return;
      out.count++;
      if (p.e < out.minE) out.minE = p.e;
      if (p.e > out.maxE) out.maxE = p.e;
      if (p.n < out.minN) out.minN = p.n;
      if (p.n > out.maxN) out.maxN = p.n;
      if (p.z !== null && p.z !== undefined && isFinite(p.z)) {
        if (out.minZ === null || p.z < out.minZ) out.minZ = p.z;
        if (out.maxZ === null || p.z > out.maxZ) out.maxZ = p.z;
      }
    });
    if (!out.count) return null;
    out.width = out.maxE - out.minE;
    out.height = out.maxN - out.minN;
    return out;
  }

  // Label placements in drawing units. The caller draws the marker itself and
  // the text at {x,y} with the given height, so nothing here depends on the
  // app's text entity model.
  // opts: { height, offsetX, offsetY, decimals, showId, showZ, showCode, format }
  function buildPointLabels(points, opts) {
    opts = opts || {};
    var h = opts.height === undefined ? 2.5 : opts.height;
    var dx = opts.offsetX === undefined ? h * 0.6 : opts.offsetX;
    var dy = opts.offsetY === undefined ? h * 0.6 : opts.offsetY;
    var dec = opts.decimals === undefined ? 3 : opts.decimals;
    var showId = opts.showId !== false;
    var showZ = opts.showZ !== false;
    var showCode = !!opts.showCode;
    var out = [];
    (points || []).forEach(function (p) {
      var parts = [];
      if (showId) parts.push(String(p.id));
      if (showZ) parts.push(p.z === null || p.z === undefined ? '—' : roundTo(p.z, dec));
      if (showCode && p.code) parts.push(String(p.code));
      var text = parts.join(opts.separator === undefined ? ' | ' : opts.separator);
      out.push({
        id: p.id, text: text, x: p.e + dx, y: p.n + dy,
        height: h, rotation: 0, anchorX: 'left', anchorY: 'bottom',
        marker: { x: p.e, y: p.n, r: h * 0.35 },
        zMissing: p.z === null || p.z === undefined
      });
    });
    return out;
  }

  /* ---------------- drawing: coordinate table ---------------- */
  var TABLE_DEFAULT_WIDTHS = { id: 14, e: 20, n: 20, z: 14, code: 16 };

  // Lays out a table of coordinates as text cells in drawing units.
  // Origin is the bottom-left corner of the table at (opts.x, opts.y).
  // opts: { x, y, rowHeight, textHeight, decimals, columns, widths, title, unit,
  //         maxRows, locale }
  function buildPointsTable(points, opts) {
    opts = opts || {};
    var cols = opts.columns || EXPORT_COLUMNS;
    var dec = opts.decimals === undefined ? 3 : opts.decimals;
    var rowH = opts.rowHeight === undefined ? 6 : opts.rowHeight;
    var textH = opts.textHeight === undefined ? rowH * 0.5 : opts.textHeight;
    var widths = opts.widths || TABLE_DEFAULT_WIDTHS;
    var labels = headerLabels(opts.locale);
    var pad = textH * 0.4;
    var rows = pointsToRows(points, { columns: cols, decimals: dec });
    var totalW = cols.reduce(function (s, c) { return s + (widths[c] || 16); }, 0);
    var titleH = opts.title ? rowH * 1.4 : 0;
    var bodyH = rowH * rows.length;
    var tableH = titleH + rowH + bodyH;
    var x0 = opts.x === undefined ? 0 : opts.x;
    var y0 = opts.y === undefined ? 0 : opts.y;
    var top = y0 + tableH;
    var cells = [];
    if (opts.title) {
      cells.push({ x: x0, y: top - rowH * 1.1, w: totalW, h: rowH * 1.2, text: opts.title, align: 'center', bold: true, height: textH * 1.15 });
    }
    var headerY = top - titleH - rowH;
    var cx = x0;
    cols.forEach(function (c) {
      cells.push({ x: cx, y: headerY + pad, w: widths[c] || 16, h: rowH, text: labels[c], align: 'center', bold: true, height: textH });
      cx += widths[c] || 16;
    });
    for (var r = 0; r < rows.length; r++) {
      var y = headerY - rowH * (r + 1) + pad;
      var x = x0;
      for (var k = 0; k < cols.length; k++) {
        cells.push({
          x: x, y: y, w: widths[cols[k]] || 16, h: rowH, text: rows[r][k],
          align: cols[k] === 'id' || cols[k] === 'code' ? 'left' : 'right',
          bold: false, height: textH
        });
        x += widths[cols[k]] || 16;
      }
    }
    var notes = [];
    if (opts.unit && opts.unit !== 'unknown') notes.push(STR.uUnit + ': ' + unitLabel(opts.unit));
    if (opts.unit === 'unknown') notes.push(STR.wUnitUnknown);
    var zMissing = (points || []).filter(function (p) { return p.z === null || p.z === undefined; }).length;
    if (zMissing) notes.push(STR.wZMissing + ' (' + zMissing + ')');
    return {
      x: x0, y: y0, width: totalW, height: tableH,
      rowHeight: rowH, textHeight: textH, columns: cols, rows: rows.length,
      cells: cells, notes: notes,
      // grid lines for the caller to draw
      lines: buildTableLines(x0, y0, totalW, rowH, titleH, rows.length, cols, widths)
    };
  }

  function buildTableLines(x0, y0, totalW, rowH, titleH, rowCount, cols, widths) {
    var top = y0 + titleH + rowH * (rowCount + 1);
    var lines = [];
    lines.push({ x1: x0, y1: top, x2: x0 + totalW, y2: top });
    lines.push({ x1: x0, y1: y0, x2: x0 + totalW, y2: y0 });
    lines.push({ x1: x0, y1: top - titleH, x2: x0 + totalW, y2: top - titleH });
    lines.push({ x1: x0, y1: top - titleH - rowH, x2: x0 + totalW, y2: top - titleH - rowH });
    var x = x0;
    lines.push({ x1: x, y1: y0, x2: x, y2: top });
    cols.forEach(function (c) { x += widths[c] || 16; lines.push({ x1: x, y1: y0, x2: x, y2: top }); });
    return lines;
  }

  /* ---------------- summary for the UI ---------------- */
  function summaryText(res) {
    if (!res || !res.ok) return (res && res.error ? res.error.reason : STR.eNoData);
    var parts = [STR.uCount + ': ' + res.points.length];
    parts.push(STR.uUnit + ': ' + unitLabel(res.unit));
    if (res.rejected && res.rejected.length) parts.push(STR.uRejected + ': ' + res.rejected.length);
    return parts.join(' — ');
  }

  return {
    VERSION: VERSION,
    STR: STR,
    parsePointsText: parsePointsText,
    parsePointsFile: parsePointsFile,
    parseXlsx: parseXlsx,
    gridToPoints: gridToPoints,
    exportPointsText: exportPointsText,
    exportPointsXlsx: exportPointsXlsx,
    exportPointsXlsXml: exportPointsXlsXml,
    exportPoints: function (points, format, opts) {
      if (format === 'xlsx') return exportPointsXlsx(points, opts);
      if (format === 'xls') return exportPointsXlsXml(points, opts);
      return exportPointsText(points, format, opts);
    },
    buildPointLabels: buildPointLabels,
    buildPointsTable: buildPointsTable,
    bbox: bbox,
    summaryText: summaryText,
    convertLength: convertLength,
    unitLabel: unitLabel,
    parseNumber: parseNumber,
    roundTo: roundTo,
    setInflateRaw: function (fn) { inflateRaw = fn || inflateRawDefault; },
    _internal: { detectDelimiter: detectDelimiter, analyseHeader: analyseHeader, crc32: crc32, zipStore: zipStore }
  };
});
