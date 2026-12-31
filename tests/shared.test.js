import test from 'node:test';
import assert from 'node:assert/strict';
import initial from '../src/initial.json' with {type:'json'};
import {toJSON} from '../src/io.js';
import {activePage,canonical,decision,unpack,changes,exchange} from '../src/shared.js';
const v=(revision,n)=>unpack({revision,savedAt:new Date().toISOString(),project:JSON.parse(toJSON({...initial,title:'Цех '+n}))});
test('Только основной сайт запрашивает общую версию',()=>{
 for(const url of [canonical,canonical+'index.html',canonical+'?t=2'])assert.equal(activePage(new URL(url),''),true);
 for(const url of ['file:///layout.html',canonical+'#m=123',canonical+'preview','https://example.com/'])assert.equal(activePage(new URL(url),''),false);
 assert.equal(activePage(new URL(canonical),'old'),false)
});
test('Запоздалое чтение, обновление и защита от потери черновика',()=>{
 const base=v(2,1),live=v(3,2),draft=v(2,3).text;
 assert.equal(decision(base,base.text,live),'adopt');
 assert.equal(decision(base,live.text,live),'equal');
 assert.equal(decision(base,draft,live),'conflict');
 assert.equal(decision(base,draft,v(4,1)),'keep');
 assert.equal(decision(base,draft,v(1,2)),'ignore')
});
test('Общая версия использует строгую схему JSON проекта',()=>{
 assert.throws(()=>unpack({revision:1,savedAt:new Date().toISOString(),project:{}}));
 assert.throws(()=>unpack({revision:'x'}));
 assert.equal(unpack({revision:0,project:null}).text,toJSON(initial));
 const p=structuredClone(initial);p.items[4].removed=true;
 assert.match(changes(p,v(1,1)),/убрано — 1/)
});
test('Запись передаёт только проект и номер версии без учётных данных',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original});
 const project=JSON.parse(toJSON(initial));
 global.fetch=async(url,init)=>{
  assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
  assert.equal(init.method,'POST');
  assert.deepEqual(JSON.parse(init.body),{project,revision:1});
  return Response.json({revision:2,project,savedAt:new Date().toISOString()})
 };
 assert.equal((await exchange({project,revision:1})).value.revision,2)
});
