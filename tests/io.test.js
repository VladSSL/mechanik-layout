import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import initial from '../src/initial.json' with { type: 'json' };
import { toJSON, fromJSON, encode, decode, csv } from '../src/io.js';

const copy = () => structuredClone(initial);
const file = () => JSON.parse(toJSON(initial));
const packed = str => deflateSync(str).toString('base64url');
const assertRussian = err => err instanceof Error && /[а-яё]/i.test(err.message);

test('Ссылка и файл сохраняют полный проект и возвращают отдельные объекты', () => {
  const plan = copy();
  plan.title = 'Редакция № 2 · смена 🏭';
  Object.assign(plan.items[0], {
    label:'Название; "цех"', note:'первая строка\nвторая', locked:true,
    verified:true, removed:true, x:0, y:13000, w:51000, d:1, h:12000, a:359
  });
  Object.assign(plan.items.at(-1), {x:51000, y:0, w:1, d:51000, h:1, a:0});
  const link = encode(plan);
  assert.match(link,/^[A-Za-z0-9_-]+$/);
  assert.ok(link.length < 2000);
  const source = toJSON(plan);
  assert.ok(source.includes('\n  "version": 1'));
  assert.equal(JSON.parse(source).format, 'mechanik-layout');
  for (const data of [decode(link, initial), fromJSON('\ufeff' + source, initial)]) {
    assert.deepEqual(data,plan);
    assert.notStrictEqual(data.items[0],plan.items[0]);
    assert.equal(data.items.length,35);
  }
});

test('Порядок при загрузке определяет справочник, идентификаторы сохраняются строками', () => {
  const unordered = file();
  unordered.items.reverse();
  assert.deepEqual(fromJSON(JSON.stringify(unordered),initial), initial);
  assert.deepEqual(decode(encode(initial),initial), initial);
  const custom = copy();
  custom.items.reverse();
  assert.deepEqual(decode(encode(initial),custom), custom);
  assert.deepEqual(fromJSON(toJSON(initial),custom), custom);
});

test('Максимальный допустимый текст и многобайтовые строки', () => {
  const plan = copy();
  plan.title = 'Я'.repeat(64);
  for (const item of plan.items) {
    item.label = '刀'.repeat(64);
    item.note = '測'.repeat(500);
  }
  assert.deepEqual(fromJSON(toJSON(plan),initial),plan);
  assert.deepEqual(decode(encode(plan),initial),plan);
});

test('Неверный формат, поля, дубли и неизвестные номера отклоняются', () => {
  for (const modify of [
    p=>p.version++, p=>p.format = 'x', p=>p.items.pop(), p=>p.items.push(p.items[0]),
    p=>p.items[1].id = p.items[0].id, p=>p.items[1].id = '99', p=>p.items[0].id = 1,
    p=>p.items[1] = null, p=>p.items = {}, p=>p.title = '   ', p=>p.title = 'Т'.repeat(65),
    p=>p.title = 123, p=>delete p.title, p=>p.extra = [], p=>p.items[0].html = '<b>чужой</b>',
    p=>delete p.items[0].removed, p=>p.items[0].note = ['a'], p=>p.items[0].label = {},
    p=>p.items[0].note = 'N'.repeat(501), p=>p.items[0].label = 'x'.repeat(65),
    p=>p.items[0].label = ' ', p=>p.items[0].note = '\0', p=>p.items[0].constructor = 1
  ]) {
    const data = file();
    modify(data);
    assert.throws(()=>fromJSON(JSON.stringify(data),initial),assertRussian);
  }
  const polluted = toJSON(initial).replace('"title":','"__proto__":{"bad":true},"title":');
  assert.throws(()=>fromJSON(polluted,initial),assertRussian);
  for (const source of [null, 0, '', '}{', '[]', 'null', '{}', ' '.repeat(131073), 'ц'.repeat(70000)]) {
    assert.throws(()=>fromJSON(source,initial),assertRussian);
  }
});

test('Целые числа, границы и статусы проверяются без приведения типов', () => {
  for (const [field, min, max] of [
    ['x',0,51000], ['y',0,13000], ['w',1,51000], ['d',1,51000], ['h',1,12000], ['a',0,359]
  ]) {
    for (const bad of [min-1,max+1,1.25,NaN,Infinity,'2',null,true]) {
      const doc = file();
      doc.items[4][field] = bad;
      assert.throws(()=>fromJSON(JSON.stringify(doc),initial),assertRussian);
    }
  }
  assert.throws(()=>fromJSON(toJSON(initial).replace('"x": 13482','"x": 1e500'),initial),assertRussian);
  for (const key of ['locked','verified','removed']) {
    for (const bad of [1,0,'true',null]) {
      const doc = file();
      doc.items[1][key] = bad;
      assert.throws(()=>fromJSON(JSON.stringify(doc),initial),assertRussian);
    }
  }
});

test('Структура и диапазоны проверяются и в компактной ссылке', () => {
  const text = inflateSync(Buffer.from(encode(initial),'base64url')).toString();
  for (const modify of [
    p=>p[0]++, p=>p[1]='', p=>p[2].push(p[2][0]), p=>p[2][0].push(null),
    p=>p[2][0][0] = '99', p=>p[2][1][0] = p[2][0][0],
    p=>p[2][1][2] = -1, p=>p[2][1][8] = 0, p=>p[2][0][11] = 'n'.repeat(501)
  ]) {
    const data = JSON.parse(text);
    modify(data);
    assert.throws(()=>decode(packed(JSON.stringify(data)),initial),assertRussian);
  }
});

test('Слишком большие, обрезанные и повреждённые ссылки отклоняются', () => {
  const good = encode(initial);
  const bad = Buffer.from(good,'base64url');
  bad[bad.length-1] ^= 255;
  const expanded = packed(' '.repeat(2*1024*1024));
  assert.ok(expanded.length < 4096);
  for (const token of [null, '', 'A', '+==', 'A'.repeat(90000), good+'=', good.slice(0,-2),
    bad.toString('base64url'), packed(Buffer.from([0xff])), expanded]) {
    assert.throws(()=>decode(token,initial),assertRussian);
  }
});

test('CSV для Excel включает удалённые записи, заметки и предупреждения', () => {
  const plan = copy();
  plan.items[0].removed = true;
  plan.items[0].note = 'Проверить; "точно"';
  const result = csv(plan, new Map([['01',['Стена цеха','Колонна']]]));
  assert.ok(result.startsWith('\ufeff"ID";'));
  assert.equal(result.trimEnd().split('\r\n').length, 36);
  assert.ok(result.includes('"Нет";"Нет";"Да";"Проверить; ""точно""";"Стена цеха · Колонна"'));
  for (const {id} of initial.items) assert.ok(result.includes('\r\n"'+id+'";'));
  assert.ok(csv(initial).includes('"09.2"'));
});

test('Excel получает текст вместо формул даже после пробелов', () => {
  for (const formula of ['=1+1','  +2','-2','@AB','\t=1','\n=2','\r=3','\u200b@X','＝1']) {
    const plan = copy();
    plan.title = plan.items[0].label = plan.items[0].note = formula;
    const result = csv(plan,new Map([['01',[formula]]]));
    assert.equal(result.split('"\''+formula+'"').length-1,38);
  }
});
