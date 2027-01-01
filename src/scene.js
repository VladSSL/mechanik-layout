import * as T from 'three';
import {studio} from './film.js';
import {tour} from './tour.js';
import {shell,corners} from './constraints.js';

const rad=Math.PI/180, V=T.Vector3,clamp=T.MathUtils.clamp;
const $=id=>document.getElementById(id);
const presets=[
 [25.5,6.5,2.28,23,49,55,32],
 [9.85,6.5,1.6,18,52,23,19],
 [22,6.5,1.6,21,53,20,19],
 [33,6.5,1.5,16,52,20,19],
 [44.05,6.5,1.7,19,52,20,19]
];
const wallModes=['В разрезе','Без стен','Все стены'];
const ortho=new T.OrthographicCamera(-27,27,18,-18,.2,340);
const v=(x,y,z=0)=>new V(x/1000,z/1000,-y/1000);
export function viewport(ui){
 const area=$('stage'),canvas=$('overlay'),c=canvas.getContext('2d'),scene=new T.Scene();
 let parts=new Map(),objects=new Map();const pickables=[],ray=new T.Raycaster();
 let film,ready=false,plan=false,inside=true,grid=false,tags=false,insideTags=false,diagramTags=true,wall=0,tool='pointer',hover=null;
 let width=0,height=0,scale=1,span=56,sel=null,data=[],issues=new Map(),pending=0,dirty=true,base=56;
 let az=23,el=49,target=new V(),measure=[],temp=null,rects=[],handles=[],lastView=0;
 let showRoute=true,pointer=null,pinch=null;const points=new Map();
 const walk=tour({redraw:queue,choices:ui.choices,enabled:()=>inside,blocked:()=>!!pointer||!ready});
 let cam=walk.camera,refine=0,wheeling=false;
 const inFront=p=>!inside||p.clone().applyMatrix4(cam.matrixWorldInverse).z<-.055;
 const project=p=>{const u=p.project(cam);return [(1+u.x)*width/2,(1-u.y)*height/2]};
 const px=(x,y,z=0)=>project(v(x,y,z));
 function planeAt(x,y){
  if(inside){
   ray.setFromCamera({x:x*2/width-1,y:1-y*2/height},cam);
   const r=ray.ray;
   return r.at(Math.min(70,r.origin.y/Math.max(.0001,-r.direction.y)),new V())
  }
  const p=new V(x*2/width-1,1-y*2/height,0).unproject(cam);
  const dir=cam.getWorldDirection(new V());
  return p.addScaledVector(dir,-p.y/dir.y)
 }
 const mm=(x,y)=>{const p=planeAt(x,y);return [p.x*1000,-p.z*1000]};
 function updateCam(){
  if(inside){walk.resize(width/height);return}
  const a=az*rad,e=el*rad;
  cam.up.set(-Math.sin(a)*Math.sin(e),Math.cos(e),-Math.cos(a)*Math.sin(e));
  cam.position.copy(target).addScaledVector(new V(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)),85);
  cam.lookAt(target);
  cam.left=-span/2;cam.right=span/2;cam.top=span*height/width/2;cam.bottom=-cam.top;
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  $('zoom').textContent=Math.round(base/span*100)+'%';queue(true)
 }
 function frame(index=0){
  if(inside){walk.resize(width/height);walk.jump(index);return}
  const [x,y,z,a,e,w,h]=presets[index];
  const tall=width/height<.86&&index===0;
  const factor=width/Math.max(height*.47,height-(width<760?170:144));
  const large=plan?18:32;
  const calc=(w,h)=>Math.max(w,h*factor);
  base=tall?calc(plan?18:24,55):calc(plan?Math.max(54.5,51*width/Math.max(100,width-77)):54.5,large);
  target.set(x,plan?0:z,-y);az=plan?(tall?-90:0):(tall?-76:a);el=plan?90:(tall?55:e);
  span=index?calc(w,plan?17:h):base;
  lastView=index;$('view').firstElementChild.textContent=ui.views[index];updateCam();
 }
 function focus(d){
  if(!d)return;
  if(inside){walk.focus(d,data);return}
  target.copy(v(d.x,d.y,plan?0:d.h*.45));
  if(!plan){az=d.a+24;el=46}else az=0;
  span=clamp(Math.max(6,d.w/400,d.d/400,d.h/470)*Math.max(1,width/Math.max(height-125,height*.65)),3.5,base);
  lastView=-1;$('view').firstElementChild.textContent='№ '+d.id;updateCam()
 }
 function resize(){
  const W=area.clientWidth,H=area.clientHeight;if(!W||!H||W===width&&H===height)return;
  const oldWidth=width,oldHeight=height;
  width=W;height=H;scale=Math.min(devicePixelRatio,2);
  canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);if(inside){walk.resize(W/H);return}
  if(!oldWidth||(lastView>=0&&Math.abs(span-base)<.01)||(oldWidth/oldHeight<.86)!==(W/H<.86))frame(Math.max(0,lastView));
  else updateCam()
 }
 function shade(){
  for(const [key,o] of parts){
   o.visible=inside || (key==='Roof'?false:['Facade','Brick','Service'].includes(key)?wall===2:
    ['East','Rear','Utilities','Front'].includes(key)?wall!==1:true)
  }
  $('walls').title='Стены · '+wallModes[wall];film?.invalidate();queue(true)
 }
 async function init(){
  try{
   film=await studio(scene,$('gl'));
   parts=film.parts;objects=film.objects;
   if(objects.size!==ui.count)throw Error('Неполная модель');
   for(const {mesh} of objects.values())pickables.push(mesh);
   walk.setup(film.track);
   ready=true;shade();sync();
   $('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()})
  }catch(e){console.warn('Включён режим плана',e);fallback()}
  $('loading').hidden=true;document.body.dataset.ready=ready?'3d':'plan';queue(true)
 }
 function fallback(){
  ready=false;$('three').disabled=$('walk').disabled=true;setMode(true);ui.toast('3D требует WebGL 2. Редактирование доступно на плане.',5600)
 }
 function setMode(value,interior=false){
  if(!value&&(!ready||interior&&!walk.available))return;
  abort();walk.stop();hover=null;rects=[];handles=[];measure=[];temp=null;
  plan=value;inside=interior;cam=inside?walk.camera:ortho;
  area.classList.toggle('inside',inside);$('gl').hidden=plan;
  tags=inside?insideTags:diagramTags;$('ids').setAttribute('aria-pressed',String(tags));
  $('three').classList.toggle('active',!plan&&!inside);$('plan').classList.toggle('active',plan);
  $('walk').classList.toggle('active',inside);
  $('walls').disabled=plan||inside;
  $('walls').hidden=plan&&ready;
  $('routeToggle').hidden=!plan||!ready;
  $('view').disabled=inside&&ready&&!walk.route;
  $('fit').title=inside?'К началу цеха (Home)':'Показать цех целиком (Home)';
  $('zoom').title=inside?'Вернуть камеру на маршрут':'Вернуть масштаб 100%';
  if(inside)walk.resize(width/height);
  else if(lastView<0&&sel)focus(sel);else frame(Math.max(lastView,0));
  shade();ui.hint(tool,plan)
 }
 function sync(){
  if(!ready)return;
  for(const {node} of objects.values())node.visible=false;
  for(const d of data){
   const {node,dim,mesh,angle,anchor}=objects.get(d.id);
   node.visible=true;
   node.scale.set(d.w/(1000*dim.x),d.h/(1000*dim.y),d.d/(1000*dim.z));
   node.rotation.y=d.a*rad;
   node.position.copy(v(d.x,d.y));
   mesh.userData.moved=clamp(node.position.distanceTo(anchor)*.47+Math.abs(Math.sin((d.a-angle)*rad/2)),0,1);
   node.updateMatrixWorld(true)
  }
  // Keep the camera still while dragging in perspective. Recalculate on
  // release, or at most once per animation frame while editing the plan.
  if(!pointer?.edit){
   walk.updateRoute(data);
   $('view').disabled=inside&&!walk.route;
   $('walk').disabled=!walk.available;
   if(inside&&!walk.available)setMode(true)
  }
  film.invalidate()
 }
 function queue(redraw=false){dirty||=redraw;if(!pending)pending=requestAnimationFrame(paint)}
 function poly(p,stroke,fill,lw=1,close=true){
  c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(close)c.closePath();
  if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}
 }
 function line(a,b,col,w=1){poly([a,b],col,null,w,false)}
 function circle([x,y],r,color,stroke){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1.5;c.stroke()}}
 function text(s,[x,y],color='#56677d',size=11,bold=550){
  c.fillStyle=color;c.font=bold+' '+size+'px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(s,x,y+.5)
 }
 function badge(s,x,y,color,bg,w,h=20,edge='transparent'){
  c.beginPath();if(c.roundRect)c.roundRect(x-w/2,y-h/2,w,h,5);else c.rect(x-w/2,y-h/2,w,h);
  c.fillStyle=bg;c.fill();c.strokeStyle=edge;c.lineWidth=1;c.stroke();text(s,[x,y],color,h>19?11.5:h<18?8.7:10,650);
 }
 const floor=[[0,0],[51000,0],[51000,13000],[shell.stepX,13000],[shell.stepX,shell.stepY],[0,shell.stepY]];
 function drawFloor(){
  const path=floor.map(p=>px(...p));
  if(plan){
   c.shadowColor='#24354725';c.shadowBlur=18;c.shadowOffsetY=6;
   poly(path,null,'#fcfdff');c.shadowBlur=c.shadowOffsetY=0;
  }
  if(grid||plan){
   c.save();poly(path);c.clip();
   const step=grid?1000:5000;
   for(let i=0;i<=51000;i+=step){
    const color=plan?(i%5000?'#e9eef5':'#d7e0ec'):'#31457142';
    line(px(i,0),px(i,13000),color);
    if(i<=13000)line(px(0,i),px(51000,i),color)
   }
   c.restore()
  }
  if(!plan)return;
  poly(path,'#43536a',null,3);
  poly(corners(shell.column).map(p=>px(...p)),'#28384b','#445874',1.8);
  const vert=az!==0;
  for(const {x,w,label} of shell.gates){
   const L=x-w/2,R=x+w/2;
   line(px(L,0),px(R,0),'#fff',4);
   poly([px(L,0),px(L,950),px(R,950),px(R,0)],'#e4a837','#fdf4ce99');
   const [a,b]=px(x,0);c.save();c.translate(a,b);c.rotate(vert?-Math.PI/2:0);text(label,[0,15],'#7c5d25');c.restore()
  }
  const dim=(a,b,str)=>{
   const l=Math.hypot(b[0]-a[0],b[1]-a[1]);
   c.save();c.translate(...a);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
   line([0,-19],[l,-19],'#74879d');for(const i of [0,l])line([i,-10],[i,-26],'#74879d');
   badge(str,l/2,-19,'#334966','#f4f7fa',69,19);c.restore()
  };
  dim(px(0,13000),px(51000,13000),'51 000');if(!vert||!sel)dim(px(51000,13000),px(51000,0),'13 000');
 }
 function routeHeight(x,y){
  const path=walk.route;
  if(!plan||!showRoute||!path||tool!=='pointer')return '';
  const [X,Y]=mm(x,y);
  const tolerance=span/width*8;
  let best=tolerance*tolerance,z=null;
  for(let k=0;k<path.length;k+=15){
   const r=(path[k]-X*.001)**2+(path[k+1]-Y*.001)**2;
   if(r<best){best=r;z=path[k+2]}
  }
  return z===null?'':'Камера на высоте '+z.toFixed(2).replace('.',',')+' м'
 }
 function drawRoute(){
  const path=walk.route;
  if(!showRoute||!path)return;
  const track=[];
  for(let k=0;k<path.length;k+=15)track.push(px(path[k]*1000,path[k+1]*1000));
  const color='#007e82';
  c.save();c.lineCap='round';
  poly(track,'#ffffffed',null,4.6,false);
  poly(track,color,null,2.2,false);
  let gap=0;
  for(let j=1;j<track.length;j++){
   const [x,y]=track[j],a=track[j-1],dx=x-a[0],dy=y-a[1];
   gap+=Math.hypot(dx,dy);
   if(gap<86||j>track.length-10)continue;
   c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx));
   const chevron=[[-4,-4],[1,0],[-4,4]];
   poly(chevron,'white',null,5,false);poly(chevron,color,null,2.5,false);
   c.restore();gap=0
  }
  circle(track[0],4.5,'white',color);
  circle(track[track.length-1],4.5,color,'white');
  circle(track[Math.round(walk.frame)],5.5,'#0b8c91','white');
  c.restore()
 }
 function labelPoint(d){
  const [x,y]=px(d.x,d.y,plan?0:d.h);
  return [x,y-(plan?0:14)]
 }
 function paint(now){
  pending=0;
  if(inside&&ready&&walk.fast)walk.tick(now);
  if(!plan&&ready&&dirty){
   try{
    film.render(cam,width,height,{...walk.settings,inside,grid,fast:!!(pointer?.moved||pinch||wheeling||walk.fast)});
   }catch(e){console.error(e);fallback()}
  }
  dirty=false;
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,width,height);c.lineJoin='round';
  rects=[];handles=[];if(plan)drawFloor();
  if(inside&&walk.playing)return;
  for(const d of data){
   const chosen=sel?.id===d.id,hot=hover===d.id,warning=issues.has(d.id);
   const color=warning?'#d64331':chosen||hot?'#2458e8':d.verified?'#078268':'#52687f';
   if(inside&&(!chosen&&!hot||!corners(d).every(p=>inFront(v(...p)))))continue;
   const pts=corners(d).map(p=>px(...p));
   if(plan){
    poly(pts,color,warning?'#ffe0da':chosen||hot?'#d4e1ff':d.verified?'#d2ede8':'#e0e8f1',chosen?2.4:1.2);
    line(pts[0],pts[1],color,3.6);
    if(chosen&&!d.locked&&Math.min(d.w,d.d)*width/span>=15500&&Math.hypot(d.w,d.d)*width/span>=36000)pts.forEach((p,i)=>handles.push({p,i,color}))
   }else if(chosen||hot||warning){
    const upper=corners(d).map(p=>px(...p,d.h));
    poly(pts,color,color+'25',1.7);
    if(chosen||warning){
     c.setLineDash([4,3]);poly(upper,color,null,1.25);pts.forEach((p,i)=>line(p,upper[i],color));c.setLineDash([])
    }
   }
  }
  if(plan&&ready){
   if(pointer?.edit)walk.updateRoute(data);
   drawRoute()
  }
  const ordered=[...data].sort((a,b)=>score(b)-score(a));
  function score(d){return +(sel?.id===d.id)*8+ +(hover===d.id)*4+ +issues.has(d.id)*2+ +!d.id.includes('.')}
  for(const d of ordered){
   const chosen=d.id===sel?.id||d.id===hover, warning=issues.has(d.id);
   if(!tags&&!chosen&&(!warning||inside))continue;
   if(!inFront(v(d.x,d.y,d.h)))continue;
   const [x,y]=labelPoint(d),tight=plan&&span/width>.039;
   const w=d.id.length>2?(tight?23:33):(tight?17:24),h=tight?15:19;
   if(x<0||x>width||y<0||y>height||rects.some(t=>Math.abs(x-t.x)<(w+t.w)/2+1&&Math.abs(y-t.y)<h+2))continue;
   rects.push({x,y,w,h,id:d.id});
   const col=warning?'#c53725':chosen?'#2458e8':d.verified?'#00795e':'#23364d';
   if(!plan)line([x,y+8],[x,y+15],col,1.3);
   if(!plan){c.shadowColor='#1529474a';c.shadowBlur=4;c.shadowOffsetY=1.5}
   const dark=chosen||warning||d.verified;
   badge(d.id,x,y,dark?'white':col,dark?col:plan?'#ffffffda':'#fffffff5',w,h,chosen?'#fff':plan?'transparent':'#192e4e18');
   c.shadowBlur=c.shadowOffsetY=0;
  }
  for(const {p,color} of handles)circle(p,4.5,'white',color);
  if(measure.length){
   const A=measure[0],B=measure[1]||temp||A;
   const p=px(...A),q=px(...B);line(p,q,'white',4);line(p,q,'#2458e8',2);
   for(const a of [p,q])circle(a,4,'#2458e8','#fff');
   badge(Math.round(Math.hypot(A[0]-B[0],A[1]-B[1])).toLocaleString('ru')+' мм',(p[0]+q[0])/2,(p[1]+q[1])/2-18,'white','#224ac3',88,25)
  }
  if(!inside&&height>440){
   const x=51,y=height-(width<565?108:60),p=px(0,0);
   for(const [arr,title,col] of [[px(1,0),'X','#c64235'],[px(0,1),'Y','#078267'],[px(0,0,1),'Z','#2458e8']]){
    const dx=(arr[0]-p[0])*span*1000/width,dy=(arr[1]-p[1])*span*1000/width;
    if(Math.hypot(dx,dy)<.12)continue;
    line([x,y],[x+dx*27,y+dy*27],col,2);text(title,[x+dx*38,y+dy*38],col,11,700)
   }
   circle([x,y],3,'#647183','#fff')
  }
 }
 function hit(x,y){
  const t=rects.find(t=>Math.abs(x-t.x)<=t.w/2+2&&Math.abs(y-t.y)<=t.h/2+2);
  if(t)return t.id;
  if(!plan&&ready){
   ray.setFromCamera({x:x*2/width-1,y:1-y*2/height},cam);
   const obj=ray.intersectObjects(pickables.filter(o=>objects.get(o.name).node.visible),false)[0];
   if(obj)return obj.object.name;
   if(inside)return null
  }
  const [X,Y]=mm(x,y);
  for(const d of [sel,...data].filter(Boolean)){
   const a=d.a*rad,dx=X-d.x,dy=Y-d.y;
   if(Math.abs(dx*Math.cos(a)+dy*Math.sin(a))<=d.w/2&&Math.abs(-dx*Math.sin(a)+dy*Math.cos(a))<=d.d/2)return d.id
  }
  return null
 }
 function magnify(f,x=width/2,y=height/2){
  if(inside){
   wheeling=true;clearTimeout(refine);
   refine=setTimeout(()=>{wheeling=false;queue(true)},175);
   walk.travel(Math.log(f)*3.8);return
  }
  const anchor=planeAt(x,y);span=clamp(span/f,1.5,base*2.5);updateCam();
  target.add(anchor.sub(planeAt(x,y)));updateCam()
 }
 const coord=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 const find=id=>data.find(d=>d.id===id);
 const floats=(s,x,y)=>{
  const el=$('float');el.hidden=!s;
  if(!s)return;
  el.textContent=s;el.style.left=clamp(x+14,6,width-el.offsetWidth-6)+'px';
  el.style.top=clamp(y-44,6,height-el.offsetHeight-6)+'px'
 };
 let moveEvent=0;
 function hoverEvent(x,y){
  if(pointer||inside&&walk.playing)return;
  const h=tool==='pointer'?hit(x,y):null,d=h&&find(h),handle=tool==='pointer'&&corner(x,y);
  canvas.style.cursor=handle?'nwse-resize':tool==='measure'?'crosshair':d?d.locked?'pointer':'move':'grab';
  if(hover!==h){hover=h;ui.over(h);queue()}
  const title=d&&!handle?'№ '+h+' · '+d.label+(d.locked?' · Закреплено':''):'';
  floats([title,handle?'':routeHeight(x,y)].filter(Boolean).join(' · '),x,y);
  if(measure.length===1){temp=mm(x,y);queue()}
 }
 function corner(x,y){
  if(!sel||!handles.length)return;
  const [cx,cy]=labelPoint(sel);
  if(Math.hypot(x-cx,y-cy)<10)return;
  return handles.find(({p})=>Math.hypot(p[0]-x,p[1]-y)<=8)
 }
 function pinchData(){
  const [[x,y],[X,Y]]=Array.from(points.values());
  return {x:(x+X)/2,y:(y+Y)/2,l:Math.max(5,Math.hypot(X-x,Y-y))}
 }
 function abort(){
  const cancel=pointer?.edit;pointer=null;pinch=null;points.clear();
  if(cancel)ui.finish(false);
  floats('');queue(true)
 }
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(!ready&&!plan)return;
  if(ui.hideDrawer())return;
  if(inside){
   walk.pause();
   if(tool==='measure'){
    const [x,y]=mm(...coord(e));
    if(x<0||x>51000||y<0||y>13000||x<shell.stepX&&y>shell.stepY){ui.toast('Выберите точку на полу цеха');return}
   }
  }
  canvas.focus({preventScroll:true});e.preventDefault();canvas.setPointerCapture(e.pointerId);
  cancelAnimationFrame(moveEvent);const [x,y]=coord(e);points.set(e.pointerId,[x,y]);floats('');
  if(points.size>1){
   const cancel=pointer?.edit;pointer=null;
   if(cancel)ui.finish(false);
   pinch=pinchData();return
  }
  const index=tool==='pointer'?corner(x,y)?.i:undefined;
  const d=index!=null?sel:tool==='pointer'&&find(hit(x,y));
  const act=e.button===2||e.button===1||tool==='hand'||e.shiftKey?'pan':tool==='measure'?'measure':d?(index!=null?'resize':d.locked?'locked':'move'):plan?'pan':'orbit';
  // Project the item's base plus pointer displacement onto the floor. A drag
  // can begin on the roof of a cabinet, even when it is above eye level.
  const origin=inside&&d?px(d.x,d.y):[x,y];
  pointer={x,y,index,act,origin,view:walk.origin(),at:mm(...origin),az,el,id:d?.id,orig:d?{...d}:null,center:target.clone(),moved:false,edit:false,ptr:e.pointerId};
 };
 canvas.onpointermove=e=>{
  const [x,y]=coord(e);if(points.has(e.pointerId))points.set(e.pointerId,[x,y]);
  const at=mm(x,y);
  const onFloor=!inside||at[0]>=0&&at[0]<=51000&&at[1]>=0&&at[1]<=13000;
  $('xy').textContent=onFloor?'X '+Math.round(at[0])+'　Y '+Math.round(at[1])+' мм':'X  —　 Y  —';
  if(pinch&&points.size>=2){
   const next=pinchData(),ref=planeAt(pinch.x,pinch.y);
   magnify(next.l/pinch.l,pinch.x,pinch.y);
   if(!inside)target.add(ref.sub(planeAt(next.x,next.y)));pinch=next;updateCam();return
  }
  const p=pointer;
  if(!p){
   cancelAnimationFrame(moveEvent);moveEvent=requestAnimationFrame(()=>hoverEvent(x,y));return
  }
  if(p.ptr!==e.pointerId)return;
  const dx=x-p.x,dy=y-p.y;
  if(!p.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?7:3))return;
  p.moved=true;
  if(p.act==='move'||p.act==='resize'){
   if(!p.edit){p.edit=true;ui.begin(p.id)}
   const d=p.orig,step=e.altKey?1:ui.step(),snap=n=>Math.round(n/step)*step;
   const now=inside?mm(p.origin[0]+dx,p.origin[1]+dy):at;
   const ox=now[0]-p.at[0],oy=now[1]-p.at[1];
   if(p.act==='resize'){
    const a=d.a*rad,sx=[-1,1,1,-1][p.index],sy=[-1,-1,1,1][p.index];
    const w=clamp(snap(d.w+sx*(ox*Math.cos(a)+oy*Math.sin(a))),1,51000);
    const depth=clamp(snap(d.d+sy*(-ox*Math.sin(a)+oy*Math.cos(a))),1,51000);
    const xx=sx*(w-d.w)/2,yy=sy*(depth-d.d)/2;
    ui.drag({w,d:depth,x:clamp(Math.round(d.x+xx*Math.cos(a)-yy*Math.sin(a)),0,51000),y:clamp(Math.round(d.y+xx*Math.sin(a)+yy*Math.cos(a)),0,13000)});
    floats(w+' × '+depth+' мм',x,y)
   }else{
    const X=clamp(snap(d.x+ox),0,51000),Y=clamp(snap(d.y+oy),0,13000);
    ui.drag({x:X,y:Y});floats('X '+X+'　Y '+Y+' мм',x,y)
   }
  }else if(inside&&p.act==='pan')walk.pan(p.view,dx,dy);
  else if(inside&&p.act==='orbit')walk.look(p.view,dx,dy);
  else if(p.act==='pan'){
   target.copy(p.center).addScaledVector(new V().setFromMatrixColumn(cam.matrixWorld,0),-dx*span/width)
     .addScaledVector(new V().setFromMatrixColumn(cam.matrixWorld,1),dy*span/width);
   updateCam()
  }else if(p.act==='orbit'){
   az=p.az-dx*.3;el=clamp(p.el+dy*.27,14,89.9);updateCam()
  }else if(p.act==='measure'){if(!measure.length||measure.length===2)measure=[p.at];temp=at;queue()}
 };
 canvas.onpointerup=e=>{
  points.delete(e.pointerId);if(!points.size&&pinch){pinch=null;queue(true)}
  const p=pointer;if(!p||p.ptr!==e.pointerId)return;
  pointer=null;floats('');hover=null;ui.over(null);
  if(p.edit)ui.finish(true);
  else if(p.act==='measure'){
   const m=mm(...coord(e));measure=measure.length===1?[measure[0],m]:[m];temp=m;
   ui.hint(tool,plan,measure.length)
  }else if(!p.moved&&tool==='pointer'&&e.button===0&&!e.shiftKey)ui.select(p.id||null);
  else if(p.act==='locked')ui.toast('Предмет закреплён. Снимите блокировку в его свойствах.');
  queue(p.moved||!!pinch)
 };
 canvas.onpointercancel=abort;
 canvas.onlostpointercapture=e=>{if(points.has(e.pointerId))abort()};
 canvas.onpointerleave=()=>{if(!pointer){cancelAnimationFrame(moveEvent);hover=null;ui.over(null);floats('');queue()}};
 canvas.ondblclick=e=>{if(tool==='pointer'&&sel&&hit(...coord(e))===sel.id)focus(sel)};
 canvas.onwheel=e=>{
  e.preventDefault();if(!pointer){floats('');magnify(Math.exp(-clamp(e.deltaY*(e.deltaMode?20:1),-250,250)*.0018),...coord(e))}
 };
 function use(name){
  tool=name;measure=[];temp=null;
  for(const k of ['pointer','hand','measure'])$(k).classList.toggle('active',k===tool);
  canvas.style.cursor=tool==='measure'?'crosshair':'grab';ui.hint(tool,plan);queue()
 }
 for(const k of ['pointer','hand','measure'])$(k).onclick=()=>use(k);
 $('plus').onclick=()=>magnify(1.25);$('minus').onclick=()=>magnify(.8);
 $('fit').onclick=()=>frame(0);$('zoom').onclick=()=>inside?walk.reset():magnify(span/base);
 $('walk').onclick=()=>inside?walk.reset():setMode(false,true);$('three').onclick=()=>setMode(false);$('plan').onclick=()=>setMode(true);
 $('routeToggle').onclick=()=>{$('routeToggle').setAttribute('aria-pressed',String(showRoute=!showRoute));queue()};
 $('grid').onclick=()=>{$('grid').setAttribute('aria-pressed',String(grid=!grid));queue(true)};
 $('ids').onclick=()=>{$('ids').setAttribute('aria-pressed',String(tags=!tags));if(inside)insideTags=tags;else diagramTags=tags;queue()};
 $('walls').onclick=()=>ui.choices($('walls'),wallModes,wall,i=>{wall=i;shade()});
 $('view').onclick=()=>inside?walk.menu():ui.choices($('view'),ui.views,lastView,frame);
 $('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{ui.toast('Браузер не разрешил полноэкранный режим')}};
 $('walls').disabled=true;
 $('fit').title='К началу цеха (Home)';$('zoom').title='Вернуть камеру на маршрут';
 resize();new ResizeObserver(resize).observe(area);init();use('pointer');
 async function capture(){
  if(!inside||!ready)return;
  walk.pause();
  ui.toast('Готовлю снимок 2520 × 1080…',20000);
  try{
   const png=await film.capture(cam,walk.settings);
   const a=document.createElement('a');a.href=URL.createObjectURL(png);
   a.download='Mechanik_'+$('shotNum').textContent+'.png';a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   ui.toast('Снимок 2520 × 1080 готов')
  }catch(e){ui.toast('Не удалось сохранить кадр. Проверьте поддержку WebGL 2.')}
  finally{queue(true)}
 }
 $('still').onclick=capture;
 return {focus,use,frame,abort,capture,get inside(){return inside&&ready},over(id){hover=id;queue()},busy:()=>!!pointer||walk.playing,
  render(live,selected,problems,geometry=true){
   data=live;sel=selected;issues=problems;if(geometry)sync();queue(geometry)
  },
  reveal(d,fromList=false){
   if(inside&&(fromList||!inFront(v(d.x,d.y,d.h/2)))){focus(d);return}
   const [x,y]=px(d.x,d.y,plan?0:d.h/2);
   if(x<28||y<72||x>width-28||y>height-77)focus(d)
  }
 }
}
