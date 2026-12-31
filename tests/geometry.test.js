import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/initial.json' with {type:'json'};
import {check,distance,shell} from '../src/constraints.js';
import {drawing} from '../src/print.js';
test('В исходной версии 35 предметов без пересечений',()=>{
 assert.equal(data.items.length,35);
 assert.equal(check(data.items).size,0)
});
test('Контур, колонна и ворота',()=>{
 const obj={id:'01',x:900,y:10000,w:100,d:200,a:30};
 assert.deepEqual(check([obj]).get('01'),['За контуром цеха']);
 assert.deepEqual(check([{...obj,...shell.column}]).get('01'),['Колонна']);
 for(const g of shell.gates)assert.deepEqual(check([{...obj,x:g.x,y:500}]).get('01'),[g.label])
});
test('Поворот на 90 градусов, касание и зазор',()=>{
 const a={id:'01',x:5000,y:5000,w:2000,d:1000,a:0};
 const b={...a,id:'09.2',x:6700};
 assert.deepEqual(check([a,b]).get('01'),['Пересечение с № 09.2']);
 assert.equal(check([a,{...b,a:90}]).size,0);
 assert.equal(distance(a,{...b,a:90}),200);
 assert.equal(check([a,{...b,x:7000}]).size,0)
});
test('Подписи чертежа остаются простым текстом',()=>{
 const s=drawing([{...data.items[0],label:'<image href="!" />'}],'<script>1</script>');
 assert.ok(!s.includes('<script>')&&!s.includes('<image')&&s.includes('&lt;script&gt;'))
})
