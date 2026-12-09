/* 取り込み用JSONの厳しい検査（JSON Schema の一部: type, const, enum, required, properties, additionalProperties:false, items, min/maxItems, min/maxLength, pattern, minimum, maximum, uniqueItems） */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  function typeOk(t, v) {
    if (t === 'integer') return Number.isInteger(v);
    if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
    if (t === 'array') return Array.isArray(v);
    if (t === 'object') return v !== null && typeof v === 'object' && !Array.isArray(v);
    if (t === 'null') return v === null;
    return typeof v === t;
  }
  function validate(schema, v, path, errs) {
    path = path || '$'; errs = errs || [];
    if (errs.length > 50) return errs;
    if (schema.const !== undefined && v !== schema.const) errs.push(path + ' は ' + JSON.stringify(schema.const) + ' でなければなりません');
    if (schema.enum && !schema.enum.some((x) => x === v)) errs.push(path + ' は ' + schema.enum.join(' / ') + ' のどれかです（いまは ' + JSON.stringify(v) + '）');
    if (schema.type) { const ts = [].concat(schema.type); if (!ts.some((t) => typeOk(t, v))) { errs.push(path + ' の型が違います（' + ts.join('|') + ' が必要）'); return errs; } }
    if (typeof v === 'string') {
      if (schema.minLength != null && v.length < schema.minLength) errs.push(path + ' が短すぎます');
      if (schema.maxLength != null && v.length > schema.maxLength) errs.push(path + ' が長すぎます（' + schema.maxLength + '文字まで）');
      if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(path + ' の書き方が違います（' + schema.pattern + '）');
    }
    if (typeof v === 'number') {
      if (schema.minimum != null && v < schema.minimum) errs.push(path + ' は ' + schema.minimum + ' 以上です');
      if (schema.maximum != null && v > schema.maximum) errs.push(path + ' は ' + schema.maximum + ' 以下です');
    }
    if (Array.isArray(v)) {
      if (schema.minItems != null && v.length < schema.minItems) errs.push(path + ' は ' + schema.minItems + ' 件以上です');
      if (schema.maxItems != null && v.length > schema.maxItems) errs.push(path + ' は ' + schema.maxItems + ' 件までです');
      if (schema.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) errs.push(path + ' に同じものが2回あります');
      if (schema.items) v.forEach((x, i) => validate(schema.items, x, path + '[' + i + ']', errs));
    }
    if (typeOk('object', v)) {
      for (const k of schema.required || []) if (!(k in v)) errs.push(path + '.' + k + ' がありません');
      const props = schema.properties || {};
      for (const k of Object.keys(v)) {
        if (props[k]) validate(props[k], v[k], path + '.' + k, errs);
        else if (schema.additionalProperties === false) errs.push(path + '.' + k + ' という項目は使えません');
      }
    }
    return errs;
  }
  MN.schema = { validate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
