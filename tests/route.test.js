import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import catalog from '../src/initial.json' with {type:'json'};
import {planFlight,safeFlight,parkingPose} from '../src/route.js';

const file=gunzipSync(readFileSync(new URL('../src/hall.bin',import.meta.url)));
const start=4+file.readUInt32LE(0);
const [offset,bytes]=JSON.parse(file.toString('utf8',4,start)).blocks.path;
const source=new Float32Array(file.buffer,file.byteOffset+start+offset,bytes/4);
const original=source.slice();
const rack={...catalog.items.find(d=>d.id==='26'),x:16800,y:7300};
const withRack=changes=>catalog.items.map(it=>it.id==='26'?{...rack,...changes}:it);

// Independent dense sampling of the exact interpolation used by tour.pose.
// Check the real oriented extents even between integer frame numbers.
function verify(track,items){
 assert.ok(track&&track!==source);
 assert.equal(track.length,4500);assert.ok(track.every(Number.isFinite));
 assert.ok(safeFlight(track,items));
 const boxes=items.filter(d=>!d.removed).map(d=>({
  ...d,c:Math.cos(d.a*Math.PI/180),s:Math.sin(d.a*Math.PI/180)
 }));
 for(let i=0;i<track.length;i+=15){
  const j=Math.max(0,i-15);
  assert.ok(Math.abs(Math.hypot(track[i+9],track[i+10],track[i+11])-1)<1e-5);
  assert.equal(track[i+12],source[i+12]);
  assert.ok(Math.hypot(...[0,1,2].map(k=>track[i+k]-track[j+k]))<.22);
  const yaw=t=>Math.atan2(track[t+10],track[t+9]);
  assert.ok(Math.abs(yaw(i)-yaw(j))<.075);
  if(i>=30)assert.ok(Math.hypot(...[0,1,2].map(k=>track[i+k]-2*track[j+k]+track[j-15+k]))<.055);
  for(let u=0;u<=10;u++){
   const [x,y,z]=[0,1,2].map(k=>100*(track[j+k]*(10-u)+track[i+k]*u));
   assert.ok(x>=610&&x<50000&&y>=840&&y<11560&&z<=4081);
   assert.ok(x>4040||y<7070);
   assert.ok(Math.abs(x-27019)>770||Math.abs(y-6815)>830);
   for(const d of boxes){
    if(z>d.h+399)continue;
    const a=x-d.x,b=y-d.y;
    assert.ok(Math.abs(a*d.c+b*d.s)>d.w/2+359||
      Math.abs(b*d.c-a*d.s)>d.d/2+359,'№ '+d.id+' кадр '+i/15)
   }
  }
 }
}
test('Оригинальный путь остаётся неизменным при свободном проходе и после отмены',()=>{
 assert.equal(planFlight(source,catalog.items),source);
 assert.equal(planFlight(source,withRack({removed:true})),source);
 assert.equal(planFlight(source,withRack({h:1000})),source);
 const a=planFlight(source,withRack({}));
 assert.deepEqual(planFlight(source,withRack({})),a);
 assert.deepEqual(source,original)
});
test('Плавный обход высокого стеллажа во всех ориентациях и около колонны',()=>{
 for(const changes of [{},{a:90},{a:32},{a:144},{x:27400,y:7930,a:318}]){
  const items=withRack(changes);
  assert.ok(!safeFlight(source,items));
  verify(planFlight(source,items),items)
 }
});
test('Занятые начало и конец смещаются в свободный проход',()=>{
 for(const changes of [{x:780,y:5520},{x:40240,y:4840}]){
  const items=withRack(changes),path=planFlight(source,items);
  verify(path,items);
  assert.equal(path[0],source[0]);assert.equal(path[4485],source[4485])
 }
});
test('Узкий проход, подъём над станком, полная блокировка и восстановление',()=>{
 const narrow=withRack({w:2500,d:8600,y:6000});
 verify(planFlight(source,narrow),narrow);
 const low=withRack({d:13000,h:3100,y:6500});
 const path=planFlight(source,low);verify(path,low);
 for(let i=0;i<4500;i+=15)if(Math.abs(path[i]-16.8)<.52)assert.ok(path[i+2]>3.49);
 const wall=withRack({d:13000,h:4800,y:6500});
 assert.equal(planFlight(source,wall),null);
 assert.ok(parkingPose(source,wall,124));
 const room=withRack({x:25500,y:6500,w:51000,d:13000,h:6000});
 assert.equal(parkingPose(source,room,0),null);
 assert.equal(planFlight(source,room),null);
 assert.deepEqual(planFlight(source,low),path)
});
test('Проверка обнаруживает пересечение, даже если обе крайние точки свободны',()=>{
 const track=source.slice();
 for(let i=0;i<4500;i+=15)track.set([i<1500?13:19,7.3,3],i);
 assert.ok(safeFlight(track,[]));
 assert.ok(!safeFlight(track,[rack]))
});
