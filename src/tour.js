import * as T from 'three';
import {icon} from './icons.js';
import {planFlight,parkingPose} from './route.js';

const $=id=>document.getElementById(id),clamp=T.MathUtils.clamp;
const stops=[0,61,109,158,191,227,268];
const zones=['Вход в цех','Механообработка','Электроэрозия','Компрессорная','Лазер и листогиб','Сборка','Склад'];
const V=T.Vector3,rad=Math.PI/180;

// Free camera and the Blender rail share one perspective camera. No video
// frames are displayed. Any edit is visible over the full 300-pose path.
export function tour({redraw,enabled,choices,blocked}){
 const camera=new T.PerspectiveCamera(55,2,.035,140),eye=camera.position;
 const dir=new V(),right=new V(),aim=new V();
 const play=$('play'),range=$('track'),label=$('view').firstElementChild;
 let source=null,signature=null,path=null,park=null,frame=0,playback=false,linked=true,dragging=false,focusZ=6;
 let az=0,pitch=0,lens=.47,last=0,zone=0,aspect=2;
 const keys=new Set();
 function project(){
  camera.aspect=aspect;
  camera.fov=Math.min(89,2*Math.atan(.5/(aspect*lens))/rad);
  camera.updateProjectionMatrix();
  dir.set(Math.cos(az)*Math.cos(pitch),Math.sin(pitch),-Math.sin(az)*Math.cos(pitch));
  camera.lookAt(aim.copy(eye).add(dir));camera.updateMatrixWorld();
  right.set(Math.sin(az),0,Math.cos(az));
  if(enabled()){
   $('zoom').textContent=eye.y.toFixed(1).replace('.',',')+' м';
   label.textContent=linked&&path?zones[zone]:'Свободный вид';
   redraw(true)
  }
 }
 function pose(f){
  if(!path)return;
  frame=clamp(f,0,299);
  const i=Math.floor(frame),t=frame-i;
  const at=k=>T.MathUtils.lerp(path[i*15+k],path[Math.min(299,i+1)*15+k],t);
  eye.set(at(0),at(2),-at(1));az=Math.atan2(at(10),at(9));pitch=Math.asin(at(11));
  focusZ=at(13);lens=at(12);linked=true;
  zone=stops.reduce((v,s,j)=>frame>=s?j:v,0);
  $('shotNum').textContent=String(Math.round(frame)+1).padStart(3,'0');
  range.value=Math.round(frame);range.style.setProperty('--progress',100*frame/299+'%');
  range.setAttribute('aria-valuetext',zones[zone]+', кадр '+(Math.round(frame)+1));
  project()
 }
 function updateRoute(items){
  if(!source)return;
  const key=items.map(d=>[d.id,d.x,d.y,d.w,d.d,d.h,d.a].join(',')).join('|');
  if(key===signature)return;
  const previous=path;
  signature=key;path=planFlight(source,items);
  if(previous===source&&path===source)return;
  pause();
  for(const element of [play,range,$('startTour'),$('zones')])element.disabled=!path;
  $('stage').dataset.flight=!path?'blocked':path===source?'original':'detour';
  $('blockedRoute').hidden=!!path;
  $('routeToggle').disabled=!path;
  park=path?null:parkingPose(source,items,Math.round(frame));
  if(!path){
   play.title='Нет безопасного пролёта';
   if(linked&&park){
    // Do not leave the camera inside the machine that closed the aisle.
    eye.set(park[0],park[2],-park[1]);
    az=Math.atan2(park[10],park[9]);pitch=Math.asin(park[11]);
    lens=park[12];focusZ=park[13];
    project()
   }
  }else{
   play.title=path===source?'Пролёт по расстановке':'Пролёт в обход оборудования';
   if(linked)pose(frame)
  }
  redraw(true)
 }
 function control(on){
  playback=on;
  if(on)last=performance.now();
  play.innerHTML=icon(on?'pause':'play')+'<span>'+(on?'Пауза':'Пролёт')+'</span>';
  play.title=on?'Пауза':path===source?'Пролёт по расстановке':'Пролёт в обход оборудования';
  play.setAttribute('aria-pressed',String(on));
  redraw(true)
 }
 function pause(){if(playback)control(false)}
 function jump(i=0){pause();pose(stops[i])}
 function free(){
  pause();linked=false;
  eye.x=clamp(eye.x,.32,50.55);eye.y=clamp(eye.y,.52,4.42);
  eye.z=clamp(eye.z,eye.x<3.36?-8.44:-12.49,-.42);
  project()
 }
 function focus(d,items){
  const at=new V(d.x*.001,Math.min(2.3,d.h*.00049),-d.y*.001);
  const dist=clamp(Math.max(d.w,d.d,d.h)*.001*(aspect>1.3?1.25:1.65),2.4,7.3);
  const boxes=items.filter(o=>o.id!==d.id).map(o=>{
   const f=new T.Vector3(o.x/1000,o.h/2000,-o.y/1000);
   const c=Math.abs(Math.cos(o.a*rad)),s=Math.abs(Math.sin(o.a*rad));
   return new T.Box3().setFromCenterAndSize(f,new V((o.w*c+o.d*s)/1000+.13,o.h/1000+.05,(o.d*c+o.w*s)/1000+.13))
  });
  let best=Infinity,dest=eye.clone();
  for(let j=0;j<24;j++){
   const a=(d.a+15*j)*rad;
   const p=at.clone().add(new V(Math.sin(a)*dist,Math.min(4.36-at.y,dist*.54),Math.cos(a)*dist));
   if(p.x<.4||p.x>50.5||p.z>-.42||p.z<(p.x<3.38?-8.42:-12.42))continue;
   const ray=new T.Ray(p,at.clone().sub(p).normalize());
   let score=Math.min(j,24-j)*.117+Math.abs(p.z+6.5)*.18;
   for(const box of boxes){
    const h=ray.intersectBox(box,new V());
    if(h&&h.distanceTo(p)<p.distanceTo(at))score+=5;
   }
   if(score<best){best=score;dest=p}
  }
  eye.copy(dest);dir.subVectors(at,eye);focusZ=dir.length();dir.normalize();
  az=Math.atan2(-dir.z,dir.x);pitch=Math.asin(dir.y);lens=.50;free()
 }
 function stride(forward,lateral,vertical=0){
  eye.addScaledVector(right,lateral);eye.x+=Math.cos(az)*forward;
  eye.z-=Math.sin(az)*forward;eye.y+=vertical;free()
 }
 function tick(now){
  if(!enabled())return;
  const elapsed=Math.max(0,(now-last)/1000),dt=Math.min(.1,elapsed);last=now;
  if(playback){
   pose(frame+30*elapsed);
   if(frame>=299)pause()
  }
  if(keys.size){
   const amount=(a,b)=>Number(keys.has('Key'+a))-Number(keys.has('Key'+b));
   stride(4*dt*amount('W','S'),3.3*dt*amount('D','A'),2*dt*amount('E','Q'));
  }
 }
 const released=()=>{keys.clear();redraw(true)};
 window.addEventListener('blur',()=>{released();pause()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){released();pause()}});
 document.addEventListener('keydown',e=>{
  if(!enabled()||e.ctrlKey||e.metaKey||e.altKey||blocked()||$('dialog').open||!$('menu').hidden||e.target!==range&&/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
  if(e.code==='Escape'){pause();released();return}
  if(!/^Key[WASDQE]$/.test(e.code))return;
  e.preventDefault();pause();if(!keys.size)last=performance.now();
  keys.add(e.code);redraw(true)
 });
 document.addEventListener('keyup',e=>{if(keys.delete(e.code))redraw(true)});
 play.onclick=()=>{
  if(!path||blocked())return;
  if(playback){pause();return}
  if(!linked||frame>=299)pose(0);
  control(true);
 };
 range.onpointerdown=e=>{range.setPointerCapture(e.pointerId);dragging=true;pause()};
 range.oninput=()=>{pause();pose(+range.value)};
 range.onlostpointercapture=range.onchange=()=>{dragging=false;redraw(true)};
 $('startTour').onclick=()=>jump(0);
 $('zones').onclick=()=>choices($('zones'),zones,linked?zone:-1,jump);
 return {camera,pose,focus,tick,pause,jump,updateRoute,
  get available(){return !!(path||park)},get route(){return path},get frame(){return frame},
  get playing(){return playback},get fast(){return playback||keys.size>0||dragging},
  get settings(){return {frame,lens,tracked:linked&&path===source,play:playback,focus:focusZ}},
  setup(data){source=data},
  resize(r){aspect=r;project()},
  menu(){if(path)choices($('view'),zones,linked?zone:-1,jump)},
  origin(){return {pos:eye.clone(),az,pitch}},
  pan(o,x,y){
   eye.copy(o.pos);eye.addScaledVector(right,-x*.008);eye.y+=y*.007;free()
  },
  look(o,x,y){
   az=o.az+x*.003;pitch=clamp(o.pitch+y*.003,-1.42,1.38);free()
  },
  travel(delta){stride(delta,0)},
  reset(){pause();pose(frame)},
  stop(){pause();released();dragging=false}
 }
}
