import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import catalog from '../src/initial.json' with {type:'json'};

const data=gunzipSync(readFileSync(new URL('../src/hall.bin',import.meta.url)));
const start=4+data.readUInt32LE(0);
const {groups,blocks,triangles,faces,tex,maps}=JSON.parse(data.toString('utf8',4,start));
function get(key,Type=Uint8Array){
 const [o,size]=blocks[key];
 return new Type(data.buffer,data.byteOffset+start+o,size/Type.BYTES_PER_ELEMENT)
}

test('Все 35 предметов имеют независимую геометрию и точку привязки',()=>{
 assert.deepEqual(groups.filter(g=>g[2]).map(g=>g[0]).sort(),catalog.items.map(d=>d.id).sort());
 assert.equal(groups.reduce((n,g)=>n+g[1],0),triangles);
 for(const [name,n,anchor] of groups){
  assert.equal(get(name+'p',Float32Array).length,n*9);
  assert.equal(get(name+'n').length,n*9);
  assert.equal(get(name+'u',Uint16Array).length,n*6);
  assert.equal(get(name+'m',Uint32Array).length,n);
  if(anchor){
   assert.ok(anchor.every(Number.isFinite));
   assert.ok(anchor.slice(3,6).every(x=>x>0));
   const d=catalog.items.find(d=>d.id===name);
   assert.ok(Math.hypot(anchor[0]*1000-d.x,anchor[1]*1000-d.y)<1,name)
  }
 }
});
test('У каждой из шести поверхностей есть цвет, рельеф, шероховатость и высота',()=>{
 assert.equal(maps.length,6);
 const mats=new Set(groups.flatMap(([name])=>[...new Set(get(name+'m',Uint32Array))].map(k=>k%128)));
 for(const id of [37,70,81,66,79,75]){
  assert.ok(tex.includes(id)&&mats.has(id));
  assert.ok(get('albedo'+id).length>1000);
  const raw=get('pbr'+id);
  assert.ok(raw.length>1000);
  assert.equal(String.fromCharCode(...raw.slice(8,12)),'WEBP')
 }
});
test('Камера сохраняет маршрут из Blender, все поля освещения адресуемы',()=>{
 const camera=get('path',Float32Array),atlas=get('light'),fields=get('charts',Float32Array);
 assert.equal(camera.length,300*15);assert.ok(camera.every(Number.isFinite));
 let distance=0;
 for(let f=1;f<300;f++){
  const i=15*f;
  distance+=Math.hypot(...[0,1,2].map(k=>camera[i+k]-camera[i+k-15]));
  assert.ok(Math.abs(Math.hypot(...camera.slice(i+9,i+12))-1)<.0001)
 }
 assert.ok(distance>40&&distance<41);
 assert.equal(fields.length,16*(1+faces));
 for(let j=16;j<fields.length;j+=8){
  const [width,height,layers,base]=fields.slice(j+4,j+8);
  assert.ok(base+width*height*(j%16?layers:1)<=atlas.length/3)
 }
 assert.equal(get('environment').length,512*1024*3);
 assert.equal(get('agx').length,41**3*3);
 assert.equal(get('dust').length,get('drift').length)
});
