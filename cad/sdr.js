/* osa_sdr.js — Offline Sokkia/Topcon SDR text reader/writer. No dependencies. */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';
  var SDR33_VERSIONS = ['SDR33 V04-02.00', 'SDR33 V04-03.00', 'SDR33 V04-04.30'];
  var KNOWN_RECORD_TYPES = Object.create(null);
  '00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 21 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 50 57 60 61 62 63 64 65 66 96 97 98 99'.split(' ').forEach(function (n) { KNOWN_RECORD_TYPES[n] = true; });
  var UNVERIFIED = [
    'اشتقاق KD في سجل 08 غير موثق في دليل SDR33 المتاح. استُخدم تخطيط حقول POS المشترك الموثق، لكن دلالة KD غير موثقة.',
    'حقل الرأس 00 رقم 46 اسمه Angles left/right في جدول السجل؛ القيم المسموحة ومعنى الحقل غير موثقين. يحفظه القارئ كما هو، ويتطلب التصدير حرفًا يقدمه المستدعي صراحةً.',
    'يصف دليل SDR حقول Alpha على أنها ASCII (البايتات 0x20–0x7F). ترميز العربية/UTF-8 داخل حقول SDR ثابتة العرض غير موثق؛ لذلك يرفض التصدير غير ASCII لتجنب إزاحة مواضع الحقول.',
    'تحويل القراءات 09F1/11 إلى إحداثيات قطبية معطل: سجل 09F1 يحمل زوايا رصد لا اتجاهًا مطلقًا مؤكدًا بمفرده، ومعلومات التوجيه/إعداد الجهاز واتفاقية الزاوية الرأسية اللازمة للحساب الآمن غير متوفرة بما يكفي.',
    'لا يوجد تحويل CRS أو وحدات أو مرجع جيوديسي، ولم تتم معايرة ميدانية أو مطالبة بدقة مساحية. تبقى القيم بوحدات وخيارات الملف.'
  ];

  function s(v) { return String(v == null ? '' : v); }
  function trim(v) { return s(v).replace(/[\u0000\u0002\u0003]/g, '').trim(); }
  function latinDigits(v) {
    return s(v).replace(/[٠-٩۰-۹]/g, function (ch) {
      var c = ch.charCodeAt(0);
      return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
    });
  }
  function validAscii(v) { return /^[\x20-\x7e]*$/.test(s(v)); }
  function hasNonAscii(v) { return /[^\x00-\x7f]/.test(s(v)); }
  function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }
  function realField(raw) {
    var text = trim(raw);
    if (!text) return { valid: true, value: null };
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return { valid: false, value: null };
    var n = Number(text);
    return { valid: isFinite(n), value: isFinite(n) ? n : null };
  }
  function field(line, start, end) { return line.length > start ? line.slice(start, Math.min(end, line.length)) : ''; }
  function padAlpha(value, width) { return s(value).padEnd(width, ' '); }
  function padReal(value, width) {
    if (value == null) return ' '.repeat(width);
    var n = typeof value === 'number' ? value : (typeof value === 'string' && realField(value).valid ? realField(value).value : NaN);
    if (!isFiniteNumber(n)) return null;
    var out = numberString(n);
    return out.length <= width ? out.padEnd(width, ' ') : null;
  }
  function numberString(n) {
    if (Object.is(n, -0)) return '-0';
    var text = String(n);
    if (!/[eE]/.test(text)) return text;
    var pieces = text.toLowerCase().split('e'), exponent = Number(pieces[1]), mantissa = pieces[0], negative = mantissa.charAt(0) === '-';
    if (negative) mantissa = mantissa.slice(1);
    var dot = mantissa.indexOf('.'), decimalAt = dot < 0 ? mantissa.length : dot;
    var digits = mantissa.replace('.', ''), newAt = decimalAt + exponent;
    var expanded;
    if (newAt <= 0) expanded = '0.' + '0'.repeat(-newAt) + digits;
    else if (newAt >= digits.length) expanded = digits + '0'.repeat(newAt - digits.length);
    else expanded = digits.slice(0, newAt) + '.' + digits.slice(newAt);
    return (negative ? '-' : '') + expanded;
  }
  function warningPush(list, text) { list.push(text); }
  function recordType(line) { return field(line, 0, 2); }
  function derivation(line) { return field(line, 2, 4); }
  function getMode(version) {
    if (/^SDR20\b/.test(version)) return 'SDR20';
    if (/^SDR33\b/.test(version)) return 'SDR33';
    return null;
  }
  function checksumLines(lines) {
    var sum = 0, nonAscii = false;
    lines.forEach(function (line) {
      for (var i = 0; i < line.length; i++) {
        var c = line.charCodeAt(i);
        if (c > 127) nonAscii = true;
        sum = (sum + c) % 65536;
      }
    });
    return { value: sum, nonAscii: nonAscii };
  }
  function parseHeader(line, lineNo, warnings) {
    if (hasNonAscii(line)) {
      warningPush(warnings, 'السطر ' + lineNo + ': رأس 00 يحتوي محارف غير ASCII؛ مواضع البايتات غير موثقة، فلم يُعتمد لتحديد العرض.');
      return null;
    }
    if (line.length < 20) {
      warningPush(warnings, 'السطر ' + lineNo + ': رأس 00NM أقصر من أن يحتوي إصدار الملف؛ لم يُستخدم لتحديد عرض السجلات.');
      return null;
    }
    var version = trim(field(line, 4, 20)), header = {
      version: version,
      format: getMode(version),
      serialNumber: trim(field(line, 20, 24)),
      dateTime: trim(field(line, 24, 40)),
      angleUnit: trim(field(line, 40, 41)),
      distanceUnit: trim(field(line, 41, 42)),
      pressureUnit: trim(field(line, 42, 43)),
      temperatureUnit: trim(field(line, 43, 44)),
      coordinatePrompt: trim(field(line, 44, 45)),
      angleDirection: trim(field(line, 45, 46)),
      record: line,
      line: lineNo,
      truncated: line.length < 46
    };
    if (!header.format) warningPush(warnings, 'السطر ' + lineNo + ': إصدار الرأس «' + version + '» غير معروف؛ لن تُفسر السجلات ذات العرض المعتمد على الإصدار.');
    if (header.truncated) warningPush(warnings, 'السطر ' + lineNo + ': رأس 00NM أقصر من 46 خانة؛ بعض حقول الرأس غير متاحة.');
    if (header.angleDirection) warningPush(warnings, 'حقل 00NM رقم 46 محفوظ كما هو؛ دلالة/قيم Angles left/right غير موثقة في الدليل المتاح.');
    if (header.format === 'SDR33' && SDR33_VERSIONS.indexOf(version) < 0) warningPush(warnings, 'إصدار SDR33 غير موجود ضمن الإصدارات التي يذكرها الدليل صراحة؛ تنسيق حقول SDR33 معروف لكن توافق هذا الإصدار غير موثق.');
    return header;
  }
  function parseSDR(text) {
    var warnings = [], points = [], stations = [], jobs = [], metadata = [], unknown = Object.create(null), ignoredKnown = Object.create(null);
    var source = s(text).replace(/^\uFEFF/, ''), checksum = null, trailer = '', etx = source.indexOf('\x03');
    if (etx >= 0) {
      trailer = source.slice(etx + 1).split(/\r?\n/, 1)[0];
      var cm = /^\s*(\d{5})/.exec(trailer);
      checksum = cm ? cm[1] : null;
      source = source.slice(0, etx);
    }
    source = source.replace(/^\x02/, '');
    var lines = source.split(/\r\n|\n|\r/), dataLines = [], currentJob = null, header = null, mode = null;
    lines.forEach(function (raw, idx) {
      var lineNo = idx + 1, line = raw;
      if (!line || !trim(line) || line === '\x02') return;
      if (line.charAt(0) === '\x02') line = line.slice(1);
      if (!line) return;
      dataLines.push(line);
      if (line.length < 4 || !/^\d{2}/.test(field(line, 0, 2))) {
        warningPush(warnings, 'السطر ' + lineNo + ': سجل تالف أو لا يبدأ برقم نوع من خانتين؛ تم تجاوزه.'); return;
      }
      var type = recordType(line), code = derivation(line);
      if (hasNonAscii(line)) warningPush(warnings, 'السطر ' + lineNo + ': يحتوي محارف غير ASCII؛ ترميزها داخل حقول SDR ثابتة العرض غير موثق، وحُفظ السطر الخام.');
      if (!KNOWN_RECORD_TYPES[type]) { unknown[type] = (unknown[type] || 0) + 1; return; }
      if (type === '00') {
        if (header) warningPush(warnings, 'السطر ' + lineNo + ': رأس 00 إضافي؛ تم اعتماد آخر رأس صالح لتحديد الإصدار.');
        header = parseHeader(line, lineNo, warnings); mode = header ? header.format : null; return;
      }
      if (type === '10') {
        if (code !== 'NM') warningPush(warnings, 'السطر ' + lineNo + ': اشتقاق سجل 10 غير NM؛ اسم الجلسة محفوظ لكن خيارات JOB غير مفسرة.');
        var job = { name: trim(field(line, 4, 20)), record: line, line: lineNo, version: header ? header.version : null, options: null, targetHeights: [], notes: [], observations: [] };
        if (mode === 'SDR33') {
          if (line.length < 26) warningPush(warnings, 'السطر ' + lineNo + ': سجل JOB SDR33 أقصر من 26 خانة؛ بعض خياراته غير متاحة.');
          job.options = { pointIdType: trim(field(line, 20, 21)), includeElevation: trim(field(line, 21, 22)), atmosphereCorrection: trim(field(line, 22, 23)), curvatureRefractionCorrection: trim(field(line, 23, 24)), refractiveConstant: trim(field(line, 24, 25)), seaLevelCorrection: trim(field(line, 25, 26)) };
        } else if (mode === 'SDR20') {
          if (line.length > 20 && trim(field(line, 20, line.length))) warningPush(warnings, 'السطر ' + lineNo + ': بيانات بعد JOB SDR20 غير موثقة؛ تم الاحتفاظ بالسجل الخام فقط.');
        } else warningPush(warnings, 'السطر ' + lineNo + ': إصدار غير معلوم؛ خُزن اسم JOB فقط، وخياراته غير موثقة.');
        jobs.push(job); currentJob = job; return;
      }
      if (type === '02') {
        if (!mode) { warningPush(warnings, 'السطر ' + lineNo + ': لا يمكن تحديد عرض حقول 02 بدون رأس بإصدار معروف؛ تم تجاوز المحطة.'); return; }
        var station33 = mode === 'SDR33', idEnd = station33 ? 20 : 8, nStart = idEnd, nEnd = nStart + (station33 ? 16 : 10), eEnd = nEnd + (station33 ? 16 : 10), zEnd = eEnd + (station33 ? 16 : 10), hEnd = zEnd + (station33 ? 16 : 10), minStation = hEnd;
        if (line.length < minStation) { warningPush(warnings, 'السطر ' + lineNo + ': سجل محطة 02 أقصر من الحقول الرقمية المطلوبة؛ تم تجاوزه.'); return; }
        if (!validAscii(field(line, 0, minStation))) { warningPush(warnings, 'السطر ' + lineNo + ': محرف غير ASCII داخل معرف/حقول محطة 02؛ لم تُفسر الإحداثيات لتجنب إزاحة الأعمدة.'); return; }
        var nr = realField(field(line, nStart, nEnd)), er = realField(field(line, nEnd, eEnd)), zr = realField(field(line, eEnd, zEnd)), hr = realField(field(line, zEnd, hEnd));
        if (!nr.valid || !er.valid || !zr.valid || !hr.valid) { warningPush(warnings, 'السطر ' + lineNo + ': سجل محطة 02 يحتوي قيمة رقمية غير صالحة؛ تم تجاوزه.'); return; }
        stations.push({ no: trim(field(line, 4, idEnd)), n: nr.value, e: er.value, z: zr.value, instrumentHeight: hr.value, desc: trim(field(line, hEnd, hEnd + 16)), code: code, record: line, line: lineNo }); return;
      }
      if (type === '08') {
        if (!mode) { warningPush(warnings, 'السطر ' + lineNo + ': لا يمكن تحديد عرض حقول 08 بدون رأس بإصدار معروف؛ تم تجاوز النقطة.'); return; }
        var point33 = mode === 'SDR33', pointIdEnd = point33 ? 20 : 8, northEnd = pointIdEnd + (point33 ? 16 : 10), eastEnd = northEnd + (point33 ? 16 : 10), elevEnd = eastEnd + (point33 ? 16 : 10), minPoint = elevEnd;
        if (line.length < minPoint) { warningPush(warnings, 'السطر ' + lineNo + ': سجل 08 أقصر من الحقول الإحداثية المطلوبة؛ تم تجاوزه.'); return; }
        if (!validAscii(field(line, 0, elevEnd))) { warningPush(warnings, 'السطر ' + lineNo + ': محرف غير ASCII داخل معرف/حقول 08 الرقمية؛ لم تُفسر النقطة لتجنب إزاحة الأعمدة.'); return; }
        var nPoint = realField(field(line, pointIdEnd, northEnd)), ePoint = realField(field(line, northEnd, eastEnd)), zPoint = realField(field(line, eastEnd, elevEnd));
        if (!nPoint.valid || !ePoint.valid || !zPoint.valid || nPoint.value === null || ePoint.value === null) { warningPush(warnings, 'السطر ' + lineNo + ': سجل 08 يحتوي شرقيًا/شماليًا مفقودًا أو قيمة رقمية غير صالحة؛ تم تجاوزه.'); return; }
        if (code === 'KD') warningPush(warnings, 'السطر ' + lineNo + ': 08KD؛ دلالة اشتقاق KD غير موثقة، مع قراءة الحقول على تخطيط POS المعروف.');
        points.push({ no: trim(field(line, 4, pointIdEnd)), e: ePoint.value, n: nPoint.value, z: zPoint.value, desc: trim(field(line, elevEnd, elevEnd + (point33 ? 16 : 16))), code: trim(code), record: raw, line: lineNo }); return;
      }
      if (type === '03') {
        if (code !== 'NM') { ignoredKnown[type] = (ignoredKnown[type] || 0) + 1; warningPush(warnings, 'السطر ' + lineNo + ': 03 باشتقاق غير NM غير معالج.'); return; }
        if (!mode) { warningPush(warnings, 'السطر ' + lineNo + ': إصدار غير معلوم؛ لم يُخمّن عرض ارتفاع 03NM.'); return; }
        var heightEnd = 4 + (mode === 'SDR33' ? 16 : 10), rh = realField(field(line, 4, heightEnd));
        if (!rh.valid) { warningPush(warnings, 'السطر ' + lineNo + ': ارتفاع 03NM غير رقمي؛ تم تجاوزه.'); return; }
        var height = { height: rh.value, code: code, record: line, line: lineNo };
        if (currentJob) currentJob.targetHeights.push(height); else metadata.push({ type: 'targetHeight', value: height }); return;
      }
      if (type === '13') {
        var note = { code: code, text: trim(field(line, 4, 64)), record: line, line: lineNo };
        if (currentJob) currentJob.notes.push(note); else metadata.push({ type: 'note', value: note }); return;
      }
      if (type === '09' || type === '11') {
        var observation = { type: type, code: code, record: line, line: lineNo };
        if (currentJob) currentJob.observations.push(observation); else metadata.push({ type: 'observation', value: observation });
        if (type === '09' && code === 'F1' || type === '11') warningPush(warnings, 'السطر ' + lineNo + ': حُفظ سجل قياس ' + type + code + ' خامًا؛ polarToPoint معطلة عمدًا لغياب إعداد الاتجاه/المرجع الموثق.');
        return;
      }
      ignoredKnown[type] = (ignoredKnown[type] || 0) + 1;
    });
    var unknownTypes = Object.keys(unknown).sort();
    if (unknownTypes.length) warningPush(warnings, 'تم تجاوز ' + unknownTypes.reduce(function (sum, k) { return sum + unknown[k]; }, 0) + ' سجل/سجلات من أنواع غير معروفة: ' + unknownTypes.map(function (k) { return k + '×' + unknown[k]; }).join('، ') + '.');
    var ignoredTypes = Object.keys(ignoredKnown).sort();
    if (ignoredTypes.length) warningPush(warnings, 'تم تجاهل ' + ignoredTypes.reduce(function (sum, k) { return sum + ignoredKnown[k]; }, 0) + ' سجل معروف لكنه غير معالج: ' + ignoredTypes.map(function (k) { return k + '×' + ignoredKnown[k]; }).join('، ') + '.');
    if (!lines.some(function (line) { return trim(line) !== ''; })) warningPush(warnings, 'الملف فارغ؛ لم تُقرأ نقاط أو محطات أو جلسات.');
    if (checksum !== null) {
      var check = checksumLines(dataLines);
      if (check.nonAscii) warningPush(warnings, 'تعذر التحقق من checksum وفق بايتات ASCII لأن محتوى الملف يتضمن محارف غير ASCII.');
      else if (String(check.value).padStart(5, '0') !== checksum) warningPush(warnings, 'checksum غير مطابق: المتوقع ' + String(check.value).padStart(5, '0') + ' والموجود ' + checksum + '.');
    } else if (etx >= 0) warningPush(warnings, 'علامة ETX موجودة لكن checksum من خمس خانات غير متاح أو غير صالح.');
    if (header && header.angleDirection) {
      // Warning already added when parsing this field; preserve one copy only.
    }
    return { points: points, stations: stations, jobs: jobs, warnings: warnings, header: header, metadata: metadata, checksum: checksum };
  }

  function exportSDR(points, opts) {
    opts = opts || {};
    var errors = [], warnings = [], pList = Array.isArray(points) ? points : null, header = opts.header || {}, job = opts.job || {};
    if (!pList) errors.push('points يجب أن تكون مصفوفة.');
    if (SDR33_VERSIONS.indexOf(s(opts.version)) < 0) errors.push('opts.version مطلوب ويجب أن يكون أحد إصدارات SDR33 الموثقة: ' + SDR33_VERSIONS.join('، ') + '.');
    if (opts.sessionName == null) errors.push('opts.sessionName مطلوب؛ لا يُنشأ اسم جلسة افتراضي.');
    var serialText = header.serialNumber == null ? '' : latinDigits(header.serialNumber);
    if (!/^\d{1,4}$/.test(serialText)) errors.push('opts.header.serialNumber مطلوب كعدد صحيح من 1 إلى 4 أرقام.');
    var dateTime = header.dateTime == null ? '' : s(header.dateTime);
    if (!dateTime || dateTime.length > 16 || !validAscii(dateTime)) errors.push('opts.header.dateTime مطلوب كنص ASCII غير فارغ بطول لا يتجاوز 16 خانة.');
    var headerFields = [
      ['angleUnit', ['1', '2', '3']], ['distanceUnit', ['1', '2']], ['pressureUnit', ['1', '2', '3']],
      ['temperatureUnit', ['1', '2']], ['coordinatePrompt', ['1', '2']]
    ];
    headerFields.forEach(function (item) { var name = item[0], v = s(header[name]); if (item[1].indexOf(v) < 0) errors.push('opts.header.' + name + ' مطلوب بقيمة موثقة: ' + item[1].join('/')); });
    var angleDirection = s(header.angleDirection);
    if (!/^[\x20-\x7e]$/.test(angleDirection)) errors.push('opts.header.angleDirection مطلوب كحرف ASCII واحد؛ معناه غير موثق، لذلك لا تُخترع له قيمة.');
    else warnings.push('تم تمرير opts.header.angleDirection كما أعطاه المستدعي؛ القيم/الدلالة غير موثقة في الدليل المتاح.');
    var jobFields = [
      ['pointIdType', ['1']], ['includeElevation', ['1', '2']], ['atmosphereCorrection', ['1', '2']],
      ['curvatureRefractionCorrection', ['1', '2']], ['refractiveConstant', ['1', '2']], ['seaLevelCorrection', ['1', '2']]
    ];
    jobFields.forEach(function (item) { var v = s(job[item[0]]); if (item[1].indexOf(v) < 0) errors.push('opts.job.' + item[0] + ' مطلوب بقيمة موثقة: ' + item[1].join('/')); });
    var session = opts.sessionName == null ? '' : latinDigits(opts.sessionName);
    if (!session || session.length > 16 || !validAscii(session)) errors.push('opts.sessionName يجب أن يكون ASCII غير فارغ وبحد أقصى 16 خانة.');
    if (pList) pList.forEach(function (p, i) {
      if (!p || p.no == null || !s(p.no)) errors.push('النقطة ' + i + ': no مطلوب.');
      var id = p && p.no != null ? latinDigits(p.no) : '';
      if (id.length > 16 || !validAscii(id)) errors.push('النقطة ' + i + ': no يجب أن يكون ASCII وبحد أقصى 16 خانة.');
      if (p && p.code != null && s(p.code) !== 'TP') errors.push('النقطة ' + i + ': التصدير يكتب 08TP فقط؛ لا يمكن تغيير code=' + s(p.code) + ' بصمت.');
      if (!p || typeof p.desc !== 'string') errors.push('النقطة ' + i + ': desc مطلوب كنص (يمكن تمرير نص فارغ صراحة).');
      else if (p.desc.length > 16 || !validAscii(p.desc)) errors.push('النقطة ' + i + ': desc يجب أن يكون ASCII وبحد أقصى 16 خانة؛ ترميز العربية داخل حقول SDR ثابتة العرض غير موثق.');
      ['e', 'n'].forEach(function (key) { var val = p ? p[key] : null; if (!isFiniteNumber(val)) errors.push('النقطة ' + i + ': ' + key + ' مطلوب كرقم JavaScript منتهٍ؛ لم يُحوّل نص رقمي لتجنب فقد دقة صامت.'); });
      if (p && p.z != null && !isFiniteNumber(p.z)) errors.push('النقطة ' + i + ': z يجب أن يكون رقم JavaScript منتهيًا أو null صريحًا.');
    });
    if (errors.length) return { ok: false, text: null, errors: errors, warnings: warnings, encoding: 'ASCII', format: 'SDR33' };

    function realOrFail(value, label) {
      var f = padReal(value, 16);
      if (f === null) errors.push(label + ': القيمة لا تتسع في Real 16 من دون تقريب أو اقتطاع.');
      return f;
    }
    var versionField = padAlpha(opts.version, 16);
    var serial = serialText.padStart(4, '0');
    var headerLine = '00NM' + versionField + serial + padAlpha(dateTime, 16) + s(header.angleUnit) + s(header.distanceUnit) + s(header.pressureUnit) + s(header.temperatureUnit) + s(header.coordinatePrompt) + angleDirection;
    var jobLine = '10NM' + padAlpha(session, 16) + s(job.pointIdType) + s(job.includeElevation) + s(job.atmosphereCorrection) + s(job.curvatureRefractionCorrection) + s(job.refractiveConstant) + s(job.seaLevelCorrection);
    var outLines = [headerLine, jobLine];
    pList.forEach(function (p, i) {
      var no = padAlpha(latinDigits(p.no), 16), n = realOrFail(p.n, 'النقطة ' + i + ' northing'), e = realOrFail(p.e, 'النقطة ' + i + ' easting'), z = p.z == null ? ' '.repeat(16) : realOrFail(p.z, 'النقطة ' + i + ' elevation');
      if (n !== null && e !== null && z !== null) outLines.push('08TP' + no + n + e + z + padAlpha(p.desc, 16));
    });
    if (errors.length) return { ok: false, text: null, errors: errors, warnings: warnings, encoding: 'ASCII', format: 'SDR33' };
    if (headerLine.length !== 46 || jobLine.length !== 26 || outLines.slice(2).some(function (line) { return line.length !== 84; })) return { ok: false, text: null, errors: ['خطأ داخلي في طول سجل fixed-width؛ أُوقف التصدير بدل إنتاج ملف غير صحيح.'], warnings: warnings, encoding: 'ASCII', format: 'SDR33' };
    var sum = checksumLines(outLines).value, trailer = String(sum).padStart(5, '0');
    var text = '\x02\r\n' + outLines.join('\r\n') + '\r\n\x03' + trailer + '\r\n';
    return { ok: true, text: text, errors: [], warnings: warnings, encoding: 'ASCII', format: 'SDR33', recordCount: outLines.length, checksum: trailer };
  }

  function polarToPoint(station, obs) {
    station = station || {}; obs = obs || {};
    var required = [
      ['station.e', station.e], ['station.n', station.n], ['station.z', station.z],
      ['station.instrumentHeight', station.instrumentHeight], ['obs.targetHeight', obs.targetHeight],
      ['obs.slopeDistance', obs.slopeDistance], ['obs.verticalObservation', obs.verticalObservation],
      ['obs.horizontalObservation', obs.horizontalObservation], ['obs.angleUnit', obs.angleUnit],
      ['obs.verticalConvention', obs.verticalConvention], ['obs.orientationAzimuth', obs.orientationAzimuth]
    ];
    var missing = required.filter(function (pair) { return pair[1] == null || pair[1] === ''; }).map(function (pair) { return pair[0]; });
    if (missing.length) return { ok: false, disabled: true, error: 'مدخلات ناقصة؛ لم يتم حساب إحداثيات.', missing: missing };
    var numeric = [['station.e', station.e], ['station.n', station.n], ['station.z', station.z], ['station.instrumentHeight', station.instrumentHeight], ['obs.targetHeight', obs.targetHeight], ['obs.slopeDistance', obs.slopeDistance], ['obs.verticalObservation', obs.verticalObservation], ['obs.horizontalObservation', obs.horizontalObservation], ['obs.orientationAzimuth', obs.orientationAzimuth]];
    var invalid = numeric.filter(function (pair) { return !(isFiniteNumber(pair[1]) || typeof pair[1] === 'string' && realField(pair[1]).valid && realField(pair[1]).value !== null); }).map(function (pair) { return pair[0]; });
    if (['1', '2', '3'].indexOf(s(obs.angleUnit)) < 0) invalid.push('obs.angleUnit');
    if (invalid.length) return { ok: false, disabled: true, error: 'مدخلات غير صالحة؛ لم يتم حساب إحداثيات.', missing: [], invalid: invalid };
    return { ok: false, disabled: true, error: 'التحويل القطبي معطل عمدًا: حقول OBS موصوفة لكن قواعد الاتجاه المطلق وتصحيح/اتفاقية الزاوية الرأسية اللازمة غير موثقة بما يكفي؛ لا تُنشأ إحداثيات بالتخمين.', missing: [] };
  }

  function report() {
    return {
      name: 'OsaSDR', version: VERSION,
      text: 'OsaSDR ' + VERSION + ' — قارئ/كاتب SDR33 أوفلاين.\n' + UNVERIFIED.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n'),
      unverified: UNVERIFIED.slice(),
      documentedLayouts: {
        header: '00: 46 خانة، version Alpha16، serial Integer4، date/time Alpha16، ثم 6 options.',
        pointSDR33: '08 POS: 84 خانة؛ ID16, North16, East16, Elevation16, Description16 بعد type/derivation.',
        pointSDR20: '08 POS: 54 خانة؛ ID4, North10, East10, Elevation10, Description16 بعد type/derivation.',
        stationSDR33: '02: 100 خانة؛ ID16, N16, E16, Z16, instrument height16, description16 بعد type/derivation.',
        jobSDR33: '10: 26 خانة؛ name16 + six options after type/derivation.',
        transfer: 'STX + CRLF, data records with CRLF, ETX + 5-digit modulo-65536 sum of ASCII data bytes excluding CR/LF/STX/ETX.'
      },
      exportRequirements: ['version', 'sessionName', 'header.serialNumber', 'header.dateTime', 'header.angleUnit', 'header.distanceUnit', 'header.pressureUnit', 'header.temperatureUnit', 'header.coordinatePrompt', 'header.angleDirection (semantics undocumented)', 'job.pointIdType', 'job.includeElevation', 'job.atmosphereCorrection', 'job.curvatureRefractionCorrection', 'job.refractiveConstant', 'job.seaLevelCorrection'],
      defaults: [], supported: ['parseSDR: 00NM/10NM/02/03NM/08 positions/13 notes; raw preservation for 09/11 observations', 'exportSDR: SDR33 header, one 10NM job, 08TP positions', 'SDR20 read-only layout for 00/02/03/08/10/13']
    };
  }

  root.OsaSDR = { parseSDR: parseSDR, exportSDR: exportSDR, polarToPoint: polarToPoint, report: report };
})(typeof window !== 'undefined' ? window : globalThis);
