'use strict';

/**
 * Pure OSACAD point/measurement text parser.
 * No DOM, global state, or application integration.
 */

const DIGITS = new Map([
  ['٠', '0'], ['١', '1'], ['٢', '2'], ['٣', '3'], ['٤', '4'],
  ['٥', '5'], ['٦', '6'], ['٧', '7'], ['٨', '8'], ['٩', '9'],
  ['۰', '0'], ['۱', '1'], ['۲', '2'], ['۳', '3'], ['۴', '4'],
  ['۵', '5'], ['۶', '6'], ['۷', '7'], ['۸', '8'], ['۹', '9'],
]);
const UNITS = new Map([
  ['mm', { name: 'mm', mm: 1 }],
  ['cm', { name: 'cm', mm: 10 }],
  ['m', { name: 'm', mm: 1000 }],
  ['م', { name: 'm', mm: 1000 }],
]);
const INSUNITS = new Map([[0, null], [4, 'mm'], [5, 'cm'], [6, 'm']]);

class TextParseError extends Error {
  constructor(code, message, position, rawText) {
    super(message);
    this.name = 'TextParseError';
    this.code = code;
    this.position = position;
    this.rawText = rawText;
  }
}

function fail(code, message, position, rawText) {
  throw new TextParseError(code, message, position, rawText);
}

function normalize(rawText) {
  const chars = [];
  for (let i = 0; i < rawText.length; i += 1) {
    const ch = rawText[i];
    if (/\s/u.test(ch)) continue;
    if (DIGITS.has(ch)) chars.push({ ch: DIGITS.get(ch), source: i });
    else if (ch === '٫') chars.push({ ch: '.', source: i });
    else if (ch === '،') chars.push({ ch: ',', source: i });
    else chars.push({ ch, source: i });
  }
  return {
    text: chars.map((item) => item.ch).join(''),
    sourceAt: (index) => index < chars.length ? chars[index].source : rawText.length,
  };
}

function positionOf(normalized, index) {
  return normalized.sourceAt(Math.max(0, index));
}

function contextOf(context) {
  const ctx = context || {};
  const requestType = ctx.requestType || 'point';
  const basePoint = ctx.basePoint;
  if (basePoint !== undefined && (!basePoint || !Number.isFinite(basePoint.x) || !Number.isFinite(basePoint.y))) {
    throw new TypeError('basePoint must contain finite x and y');
  }
  let drawingUnit = ctx.drawingUnit;
  if (drawingUnit === undefined && Number.isInteger(ctx.insunits)) drawingUnit = INSUNITS.get(ctx.insunits);
  if (drawingUnit !== undefined && drawingUnit !== null && !UNITS.has(String(drawingUnit))) {
    throw new TypeError('drawingUnit must be mm, cm, m, or م');
  }
  return { requestType, basePoint, drawingUnit: drawingUnit == null ? drawingUnit : String(drawingUnit) };
}

function splitUnit(text, normalized, rawText) {
  const match = text.match(/(mm|cm|m|م)$/u);
  if (!match) return { numberText: text, unit: null, unitIndex: -1 };
  const unit = match[1];
  const unitIndex = text.length - unit.length;
  return { numberText: text.slice(0, unitIndex), unit, unitIndex };
}

function number(text, start, normalized, rawText, label) {
  if (!text) fail('EMPTY_NUMBER', `القيمة ${label} فارغة`, positionOf(normalized, start), rawText);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(text)) {
    fail('INVALID_NUMBER', `قيمة ${label} غير صالحة`, positionOf(normalized, start), rawText);
  }
  const value = Number(text);
  if (!Number.isFinite(value)) fail('NON_FINITE', `قيمة ${label} غير منتهية`, positionOf(normalized, start), rawText);
  return value;
}

function quantity(text, start, normalized, rawText, ctx, label) {
  const { numberText, unit, unitIndex } = splitUnit(text, normalized, rawText);
  if (unit && !ctx.drawingUnit) {
    fail('UNKNOWN_DRAWING_UNIT', 'وحدة الرسم غير محددة. اكتب الوحدة من إعدادات الرسم أولًا، أو أدخل رقمًا بلا لاحقة.', positionOf(normalized, start + unitIndex), rawText);
  }
  if (!unit && numberText === '') fail('EMPTY_NUMBER', `القيمة ${label} فارغة`, positionOf(normalized, start), rawText);
  const value = number(numberText, start, normalized, rawText, label);
  const inputUnit = unit || null;
  const drawingUnit = ctx.drawingUnit || null;
  const valueInDrawingUnits = inputUnit
    ? value * UNITS.get(inputUnit).mm / (drawingUnit ? UNITS.get(drawingUnit).mm : 1)
    : value;
  return { value, inputUnit, valueInDrawingUnits };
}

function componentParts(text, normalized, rawText, start) {
  if (!text.includes(',')) return null;
  const parts = [];
  let partStart = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === ',') {
      parts.push({ text: text.slice(partStart, i), start: start + partStart });
      partStart = i + 1;
    }
  }
  if (parts.length < 2 || parts.length > 3) {
    const bad = parts.length > 3 ? parts[3].start : start;
    fail('TOO_MANY_COMPONENTS', 'النقطة يجب أن تحتوي على X,Y أو X,Y,Z', positionOf(normalized, bad), rawText);
  }
  return parts;
}

function pointResult(x, y, z, mode, rawText, extra) {
  const point = { x, y };
  if (z !== undefined) point.z = z;
  return { kind: 'point', mode, point, rawText, ...extra };
}

function parsePoint(text, start, normalized, rawText, ctx) {
  const relative = text.startsWith('@');
  const bodyStart = relative ? start + 1 : start;
  const body = relative ? text.slice(1) : text;
  if (!body) fail('MISSING_POINT', 'النقطة بعد @ فارغة', positionOf(normalized, bodyStart), rawText);
  if (body.includes('<')) {
    if (!relative) fail('POLAR_REQUIRES_AT', 'الصيغة القطبية يجب أن تبدأ بـ @', positionOf(normalized, start + body.indexOf('<')), rawText);
    const less = body.indexOf('<');
    if (body.indexOf('<', less + 1) >= 0) fail('TOO_MANY_ANGLE_SEPARATORS', 'علامة الزاوية مكررة', positionOf(normalized, bodyStart + body.indexOf('<', less + 1)), rawText);
    const distance = quantity(body.slice(0, less), bodyStart, normalized, rawText, ctx, 'المسافة');
    const angleStart = bodyStart + less + 1;
    const angle = quantity(body.slice(less + 1), angleStart, normalized, rawText, ctx, 'الزاوية');
    if (angle.inputUnit) fail('ANGLE_UNIT_NOT_ALLOWED', 'لا تقبل الزاوية لاحقة وحدة', positionOf(normalized, angleStart), rawText);
    if (!ctx.basePoint) fail('BASE_POINT_REQUIRED', 'تحتاج النقطة القطبية إلى نقطة أساس', positionOf(normalized, start), rawText);
    const radians = angle.value * Math.PI / 180;
    const x = ctx.basePoint.x + distance.valueInDrawingUnits * Math.cos(radians);
    const y = ctx.basePoint.y + distance.valueInDrawingUnits * Math.sin(radians);
    const z = ctx.basePoint.z;
    return pointResult(x, y, z, 'relative-polar', rawText, { distance, angle: angle.value });
  }
  const parts = componentParts(body, normalized, rawText, bodyStart);
  if (!parts) {
    const distance = quantity(body, bodyStart, normalized, rawText, ctx, 'المسافة');
    return { kind: 'distance', mode: relative ? 'relative-distance' : 'distance', distance, rawText };
  }
  const values = parts.map((part, index) => quantity(part.text, part.start, normalized, rawText, ctx, ['X', 'Y', 'Z'][index]));
  if (values.some((value) => value.inputUnit !== values[0].inputUnit)) {
    fail('MIXED_COMPONENT_UNITS', 'لا تخلط وحدات مكونات النقطة', positionOf(normalized, parts[1].start), rawText);
  }
  if (relative && !ctx.basePoint) fail('BASE_POINT_REQUIRED', 'تحتاج النقطة النسبية إلى نقطة أساس', positionOf(normalized, start), rawText);
  const x = relative ? ctx.basePoint.x + values[0].valueInDrawingUnits : values[0].valueInDrawingUnits;
  const y = relative ? ctx.basePoint.y + values[1].valueInDrawingUnits : values[1].valueInDrawingUnits;
  const z = values[2]
    ? (relative ? (ctx.basePoint.z || 0) + values[2].valueInDrawingUnits : values[2].valueInDrawingUnits)
    : (ctx.basePoint && relative ? ctx.basePoint.z : undefined);
  return pointResult(x, y, z, relative ? 'relative-cartesian' : 'absolute-cartesian', rawText, { components: values });
}

function parseDistanceAngle(text, start, normalized, rawText, ctx) {
  const relative = text.startsWith('@');
  const body = relative ? text.slice(1) : text;
  const bodyStart = relative ? start + 1 : start;
  const comma = body.indexOf(',');
  const less = body.indexOf('<');
  if (less >= 0) {
    if (comma >= 0) fail('MULTIPLE_DISTANCE_ANGLE_SEPARATORS', 'استخدم فاصلة أو < وليس الاثنين معًا', positionOf(normalized, bodyStart + Math.min(comma, less)), rawText);
    if (!relative) fail('POLAR_REQUIRES_AT', 'الصيغة القطبية يجب أن تبدأ بـ @', positionOf(normalized, bodyStart + less), rawText);
    const distance = quantity(body.slice(0, less), bodyStart, normalized, rawText, ctx, 'المسافة');
    const angle = quantity(body.slice(less + 1), bodyStart + less + 1, normalized, rawText, ctx, 'الزاوية');
    if (angle.inputUnit) fail('ANGLE_UNIT_NOT_ALLOWED', 'لا تقبل الزاوية لاحقة وحدة', positionOf(normalized, bodyStart + less + 1), rawText);
    return { kind: 'distance-angle', mode: 'polar', distance, angle: angle.value, rawText };
  }
  if (comma < 0) fail('EXPECTED_DISTANCE_ANGLE', 'المطلوب مسافة وزاوية مفصولتان بفاصلة أو <', positionOf(normalized, bodyStart), rawText);
  const distance = quantity(body.slice(0, comma), bodyStart, normalized, rawText, ctx, 'المسافة');
  const angle = quantity(body.slice(comma + 1), bodyStart + comma + 1, normalized, rawText, ctx, 'الزاوية');
  if (angle.inputUnit) fail('ANGLE_UNIT_NOT_ALLOWED', 'لا تقبل الزاوية لاحقة وحدة', positionOf(normalized, bodyStart + comma + 1), rawText);
  return {
    kind: 'distance-angle', mode: 'legacy-comma', distance, angle: angle.value,
    rawText, compatibility: { legacy: true, log: `legacy_polar_input: "${rawText}" -> distance=${distance.value} — angle=${angle.value}` },
  };
}

function parseText(rawText, context) {
  if (typeof rawText !== 'string') throw new TypeError('text must be a string');
  const ctx = contextOf(context);
  const normalized = normalize(rawText);
  if (!normalized.text) fail('EMPTY_INPUT', 'الإدخال فارغ', 0, rawText);
  const requestType = ctx.requestType;
  if (!['point', 'distance', 'distance-angle'].includes(requestType)) throw new TypeError('unsupported requestType');
  if (requestType === 'distance-angle') return parseDistanceAngle(normalized.text, 0, normalized, rawText, ctx);
  if (requestType === 'distance') {
    if (/[,@<]/u.test(normalized.text)) fail('INVALID_DISTANCE_FORMAT', 'طلب المسافة يقبل رقمًا واحدًا فقط', 0, rawText);
    return { kind: 'distance', mode: 'distance', distance: quantity(normalized.text, 0, normalized, rawText, ctx, 'المسافة'), rawText };
  }
  return parsePoint(normalized.text, 0, normalized, rawText, ctx);
}

/* browser build: no CommonJS here */
var OsaPointParser = { parseText: parseText, TextParseError: TextParseError };
if (typeof window !== 'undefined') window.OsaPointParser = OsaPointParser;
