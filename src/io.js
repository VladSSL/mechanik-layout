import { zlibSync, unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import catalog from './initial.json' with { type: 'json' };

const FORMAT = 'mechanik-layout';
const VERSION = 1;
const FILE_BYTES = 128 * 1024;
const LINK_BYTES = 64 * 1024;
const utf8 = new TextEncoder();
const fields = ['id', 'label', 'x', 'y', 'w', 'd', 'h', 'a', 'locked', 'verified', 'removed', 'note'];
const ranges = {x:[0,51000], y:[0,13000], w:[1,51000], d:[1,51000], h:[1,12000], a:[0,359]};

function requireValid(ok, message) {
  if (!ok) throw new Error(message);
}

function exactKeys(obj, keys) {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length &&
    keys.every(k => Object.prototype.hasOwnProperty.call(obj, k));
}

function text(value, max, optional = false) {
  return typeof value === 'string' && value.length <= max &&
    (optional || value.trim().length > 0) &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

function validate(project, initial) {
  requireValid(exactKeys(project, ['title','items']), 'Неверные поля проекта');
  const {title, items} = project;
  requireValid(text(title, 64), 'Название проекта должно содержать от 1 до 64 символов');
  requireValid(Array.isArray(items) && items.length === initial.items.length,
    'Неполный или лишний набор объектов');
  const allowed = new Set(initial.items.map(i => i.id));
  const byId = new Map();
  for (const item of items) {
    requireValid(exactKeys(item, fields), 'Неверные поля объекта');
    const {id} = item;
    requireValid(allowed.has(id), 'Неизвестный номер объекта');
    requireValid(!byId.has(id), 'Повторяется объект № ' + id);
    requireValid(text(item.label, 64), 'Проверьте название объекта № ' + id);
    requireValid(text(item.note, 500, true), 'Проверьте заметку объекта № ' + id);
    for (const [key, [min,max]] of Object.entries(ranges)) {
      const value = item[key];
      requireValid(Number.isInteger(value) && value >= min && value <= max,
        'Объект № ' + id + ', поле ' + key + ' должно быть целым от ' + min + ' до ' + max);
    }
    for (const key of ['locked','verified','removed']) {
      requireValid(typeof item[key] === 'boolean', 'Неверный статус объекта № ' + id);
    }
    byId.set(id, Object.fromEntries(fields.map(k => [k, item[k]])));
  }
  return {title, items: initial.items.map(i => byId.get(i.id))};
}

export function toJSON(project) {
  return JSON.stringify({format:FORMAT, version:VERSION, ...validate(project, catalog)}, null, 2);
}

function parse(source) {
  try { return JSON.parse(source); }
  catch { throw new Error('Ошибка чтения JSON'); }
}

export function fromJSON(source, initial = catalog) {
  requireValid(typeof source === 'string' && source.length <= FILE_BYTES &&
    utf8.encode(source).length <= FILE_BYTES, 'Ожидается файл JSON до 128 КиБ');
  const data = parse(source.replace(/^\uFEFF/, ''));
  requireValid(exactKeys(data, ['format','version','title','items']) && data.format === FORMAT,
    'Неверный формат проекта');
  requireValid(data.version === VERSION, 'Версия проекта не поддерживается');
  return validate({title:data.title, items:data.items}, initial);
}

function base64url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 4096) {
    binary += String.fromCharCode(...bytes.subarray(i, i+4096));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Keep every field, including unchanged positions. A link remains independent
// of the default plan as long as the object IDs and version are unchanged.
export function encode(project) {
  const {title, items} = validate(project, catalog);
  const rows = items.map(item => fields.map(k => item[k]));
  const raw = utf8.encode(JSON.stringify([VERSION, title, rows]));
  requireValid(raw.length <= LINK_BYTES, 'Для такого проекта используйте файл JSON');
  return base64url(zlibSync(raw, {level:9}));
}

// fflate's synchronous decoder skips the zlib trailer without checking it.
function checksumOK(bytes, packed) {
  let a = 1, b = 0;
  for (const c of bytes) {
    a = (a + c) % 65521;
    b = (b + a) % 65521;
  }
  const end = new DataView(packed.buffer, packed.byteOffset + packed.length - 4);
  return end.getUint32(0) === b * 65536 + a;
}

export function decode(str, initial = catalog) {
  requireValid(typeof str === 'string' && str.length <= Math.ceil(LINK_BYTES*4/3) &&
    /^[a-zA-Z0-9_-]+$/.test(str), 'Некорректная ссылка на проект');
  let source;
  try {
    const binary = atob(str.replace(/-/g,'+').replace(/_/g,'/'));
    const packed = Uint8Array.from(binary, c => c.charCodeAt(0));
    if (packed.length < 8 || base64url(packed) !== str) throw new Error();
    // Fixed-size output prevents a compressed payload from growing the buffer.
    // One sentinel byte catches a truncated output at or above the limit.
    const bytes = unzlibSync(packed, {out:new Uint8Array(LINK_BYTES + 1)});
    if (bytes.length > LINK_BYTES || !checksumOK(bytes, packed)) throw new Error();
    source = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  } catch {
    throw new Error('Ссылка повреждена или слишком велика');
  }
  const data = parse(source);
  requireValid(Array.isArray(data) && data.length === 3 && data[0] === VERSION,
    'Неизвестный формат ссылки');
  const [,title,rows] = data;
  requireValid(Array.isArray(rows) && rows.length === initial.items.length,
    'Неверное число объектов в ссылке');
  const items = rows.map(row => {
    requireValid(Array.isArray(row) && row.length === fields.length, 'Неверная запись в ссылке');
    return Object.fromEntries(fields.map((k,i) => [k,row[i]]));
  });
  return validate({title,items}, initial);
}

function cell(value) {
  let s = String(value);
  // Quoting alone does not keep Excel from evaluating an imported formula.
  if (/^[\s\u200b-\u200f\u2060]*[=+@\-＝＋＠－]/u.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function csv(project, problems = new Map()) {
  const {title,items} = validate(project, catalog);
  const rows = [['ID','Название','X центра, мм','Y центра, мм','Ширина, мм','Глубина, мм',
    'Высота, мм','Угол, °','Закреплено','Проверено инженером','Удалено','Заметка',
    'Предупреждения','Проект']];
  const yn = v => v ? 'Да' : 'Нет';
  for (const item of items) {
    const {id,label,x,y,w,d,h,a,locked,verified,removed,note} = item;
    rows.push([id,label,x,y,w,d,h,a,yn(locked),yn(verified),yn(removed),note,
      (problems.get(id) || []).join(' · '),title]);
  }
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
