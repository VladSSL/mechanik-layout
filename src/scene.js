import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {gunzipSync} from 'three/examples/jsm/libs/fflate.module.js';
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
const cam=new T.OrthographicCamera(-27,27,18,-18,.2,340);
const v=(x,y,z=0)=>new V(x/1000,z/1000,-y/1000);
function glass(scene){
 const renderer=new T.WebGLRenderer({canvas:$('gl'),powerPreference:'high-performance',antialias:true,alpha:true});
 const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
 const software=debug&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
 renderer.setPixelRatio(Math.min(software?1.25:2,devicePixelRatio));
 renderer.shadowMap.enabled=!software;
 renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.shadowMap.autoUpdate=false;
 const key=new T.DirectionalLight(0xfff5e5,1.95);
 key.position.set(13,35,11);key.target.position.set(25,0,-6);
 key.castShadow=true;key.shadow.mapSize.set(4096,2048);
 Object.assign(key.shadow.camera,{left:-29,right:29,top:22,bottom:-22,near:1,far:84});
 key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.022;key.shadow.bias=-.00012;
 const rim=new T.DirectionalLight(0xd8e9ff,1.18);rim.position.set(8,12,-10);
 scene.add(new T.HemisphereLight(0xf4f8ff,0xeadbca,1.91),key,key.target,rim);
 return {renderer,software};
}
function shadows(scene){
 const pad=document.createElement('canvas');pad.width=pad.height=256;
 const c=pad.getContext('2d');c.filter='blur(17px)';c.fillStyle='#101d31';c.fillRect(36,36,184,184);
 const map=new T.CanvasTexture(pad),plane=new T.PlaneGeometry(1,1);
 const sm=new T.MeshBasicMaterial({map,opacity:.3,transparent:true,depthWrite:false});
 const shadow=new T.Mesh(plane,sm.clone());shadow.material.opacity=.24;
 shadow.rotation.x=-Math.PI/2;shadow.position.set(25.8,-.56,-6.7);shadow.scale.set(71,20.5,1);scene.add(shadow);
 return ()=>{const o=new T.Mesh(plane,sm);o.rotation.x=-Math.PI/2;scene.add(o);return o};
}
export function viewport(ui){
 const area=$('stage'),canvas=$('overlay'),c=canvas.getContext('2d'),scene=new T.Scene();
 const parts=new Map(),objects=new Map(),pickables=[],idMap=new Map(),ray=new T.Raycaster();
 let renderer,software,ready=false,plan=false,grid=false,tags=true,wall=0,tool='pointer',hover=null;
 let width=0,height=0,scale=1,span=56,sel=null,data=[],issues=new Map(),pending=0,dirty=true,base=56;
 let az=23,el=49,target=new V(),measure=[],temp=null,rects=[],handles=[],lastView=0;
 let pointer=null,pinch=null;const points=new Map();
 const project=p=>{const u=p.project(cam);return [(1+u.x)*width/2,(1-u.y)*height/2]};
 const px=(x,y,z=0)=>project(v(x,y,z));
 function planeAt(x,y){
  const p=new V(x*2/width-1,1-y*2/height,0).unproject(cam);
  const dir=cam.getWorldDirection(new V());
  return p.addScaledVector(dir,-p.y/dir.y)
 }
 const mm=(x,y)=>{const p=planeAt(x,y);return [p.x*1000,-p.z*1000]};
 function updateCam(){
  const a=az*rad,e=el*rad;
  cam.up.set(-Math.sin(a)*Math.sin(e),Math.cos(e),-Math.cos(a)*Math.sin(e));
  cam.position.copy(target).addScaledVector(new V(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)),85);
  cam.lookAt(target);
  cam.left=-span/2;cam.right=span/2;cam.top=span*height/width/2;cam.bottom=-cam.top;
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  $('zoom').textContent=Math.round(base/span*100)+'%';queue(true)
 }
 function frame(index=0){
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
  target.copy(v(d.x,d.y,plan?0:d.h*.45));
  if(!plan){az=d.a+24;el=46}else az=0;
  span=clamp(Math.max(6,d.w/400,d.d/400,d.h/470)*Math.max(1,width/Math.max(height-125,height*.65)),3.5,base);
  lastView=-1;$('view').firstElementChild.textContent='№ '+d.id;updateCam()
 }
 function resize(){
  const W=area.clientWidth,H=area.clientHeight;if(!W||!H||W===width&&H===height)return;
  const oldWidth=width,oldHeight=height;
  width=W;height=H;scale=Math.min(devicePixelRatio,2);
  canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);renderer?.setSize(W,H,false);
  if(!oldWidth||(lastView>=0&&Math.abs(span-base)<.01)||(oldWidth/oldHeight<.86)!==(W/H<.86))frame(Math.max(0,lastView));
  else updateCam()
 }
 function shade(){
  for(const [key,o] of parts)o.visible=key==='Facade'?wall===2:['East','Rear','Utilities','Front'].includes(key)?wall!==1:true;
  $('walls').title='Стены · '+wallModes[wall];if(renderer)renderer.shadowMap.needsUpdate=true;queue(true)
 }
 async function init(){
  try{
   if(!$('gl').getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'}))throw Error('WebGL2');
   ({renderer,software}=glass(scene));
   const bytes=gunzipSync(Uint8Array.from(atob($('model').textContent.trim()),s=>s.charCodeAt(0)));
   const gltf=await new GLTFLoader().parseAsync(bytes.buffer,'');scene.add(gltf.scene);
   const shadow=shadows(scene);
   for(const node of gltf.scene.children){
    const id=node.userData.position_id;
    node.traverse(o=>{
     if(!o.isMesh)return;
     if(software){const m=o.material;o.material=new T.MeshLambertMaterial({color:m.color,emissive:m.emissive,side:T.FrontSide})}
     o.castShadow=!node.name.startsWith('Floor');o.receiveShadow=true;
     if(id){pickables.push(o);idMap.set(o,id)}
    });
    if(!id){parts.set(node.name.split(/[ _|]/)[0],node);continue}
    // GLB nodes may have an off-centre pivot. Keep the true base at Z=0
    // and resize around the centre of the local floor rectangle.
    node.position.set(0,0,0);node.rotation.set(0,0,0);node.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(node,true),dim=box.getSize(new V()),center=box.getCenter(new V());
    center.y=box.min.y;
    objects.set(id,{node,dim,center,shadow:shadow()});
   }
   if(objects.size!==ui.count)throw Error('Неполная модель');
   ready=true;renderer.setSize(width,height,false);shade();sync();
   $('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()})
  }catch(e){console.warn('Включён режим плана',e);fallback()}
  $('loading').hidden=true;document.body.dataset.ready=ready?'3d':'plan';queue(true)
 }
 function fallback(){
  ready=false;$('three').disabled=true;setMode(true);ui.toast('3D требует WebGL 2. Редактирование доступно на плане.',5600)
 }
 function setMode(value){
  if(!value&&!ready)return;
  plan=value;$('gl').hidden=plan;
  $('three').classList.toggle('active',!plan);$('plan').classList.toggle('active',plan);
  $('walls').disabled=plan;
  if(lastView<0&&sel)focus(sel);else frame(Math.max(lastView,0));
  ui.hint(tool,plan)
 }
 function sync(){
  if(!ready)return;
  for(const {node,shadow} of objects.values())node.visible=shadow.visible=false;
  for(const d of data){
   const {node,dim,center,shadow}=objects.get(d.id);
   node.visible=shadow.visible=true;
   node.scale.set(d.w/(1000*dim.x),d.h/(1000*dim.y),d.d/(1000*dim.z));node.rotation.y=d.a*rad;
   node.position.copy(v(d.x,d.y)).sub(center.clone().multiply(node.scale).applyQuaternion(node.quaternion));
   node.updateMatrixWorld(true);
   shadow.position.copy(v(d.x,d.y,6));shadow.rotation.set(-Math.PI/2,d.a*rad,0,'YXZ');
   shadow.scale.set((d.w/1000+.31)*1.36,(d.d/1000+.31)*1.36,1)
  }
  renderer.shadowMap.needsUpdate=true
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
 function labelPoint(d){
  const [x,y]=px(d.x,d.y,plan?0:d.h);
  return [x,y-(plan?0:14)]
 }
 function paint(){
  pending=0;
  if(!plan&&ready&&dirty)renderer.render(scene,cam);dirty=false;
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,width,height);c.lineJoin='round';
  rects=[];handles=[];if(plan||grid)drawFloor();
  for(const d of data){
   const chosen=sel?.id===d.id,hot=hover===d.id,warning=issues.has(d.id);
   const color=warning?'#d64331':chosen||hot?'#2458e8':d.verified?'#078268':'#52687f';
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
  const ordered=[...data].sort((a,b)=>score(b)-score(a));
  function score(d){return +(sel?.id===d.id)*8+ +(hover===d.id)*4+ +issues.has(d.id)*2+ +!d.id.includes('.')}
  for(const d of ordered){
   const chosen=d.id===sel?.id||d.id===hover, warning=issues.has(d.id);
   if(!tags&&!chosen&&!warning)continue;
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
  if(height>440){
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
   const obj=ray.intersectObjects(pickables.filter(o=>objects.get(idMap.get(o)).node.visible),false)[0];
   if(obj)return idMap.get(obj.object)
  }
  const [X,Y]=mm(x,y);
  for(const d of [sel,...data].filter(Boolean)){
   const a=d.a*rad,dx=X-d.x,dy=Y-d.y;
   if(Math.abs(dx*Math.cos(a)+dy*Math.sin(a))<=d.w/2&&Math.abs(-dx*Math.sin(a)+dy*Math.cos(a))<=d.d/2)return d.id
  }
  return null
 }
 function magnify(f,x=width/2,y=height/2){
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
  if(pointer)return;
  const h=tool==='pointer'?hit(x,y):null,d=h&&find(h),handle=tool==='pointer'&&corner(x,y);
  canvas.style.cursor=handle?'nwse-resize':tool==='measure'?'crosshair':d?d.locked?'pointer':'move':'grab';
  if(hover!==h){hover=h;ui.over(h);queue()}
  floats(d&&!handle?'№ '+h+' · '+d.label+(d.locked?' · Закреплено':''):'',x,y);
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
  if(pointer?.edit)ui.finish(false);pointer=null;pinch=null;points.clear();floats('');queue()
 }
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(!ready&&!plan)return;
  if(ui.hideDrawer())return;
  canvas.focus({preventScroll:true});e.preventDefault();canvas.setPointerCapture(e.pointerId);
  cancelAnimationFrame(moveEvent);const [x,y]=coord(e);points.set(e.pointerId,[x,y]);floats('');
  if(points.size>1){
   if(pointer?.edit)ui.finish(false);pointer=null;pinch=pinchData();return
  }
  const index=tool==='pointer'?corner(x,y)?.i:undefined;
  const d=index!=null?sel:tool==='pointer'&&find(hit(x,y));
  const act=e.button===2||e.button===1||tool==='hand'||e.shiftKey?'pan':tool==='measure'?'measure':d?(index!=null?'resize':d.locked?'locked':'move'):plan?'pan':'orbit';
  pointer={x,y,index,act,at:mm(x,y),az,el,id:d?.id,orig:d?{...d}:null,center:target.clone(),moved:false,edit:false,ptr:e.pointerId};
 };
 canvas.onpointermove=e=>{
  const [x,y]=coord(e);if(points.has(e.pointerId))points.set(e.pointerId,[x,y]);
  const at=mm(x,y);
  $('xy').textContent='X '+Math.round(at[0])+'　Y '+Math.round(at[1])+' мм';
  if(pinch&&points.size>=2){
   const next=pinchData(),ref=planeAt(pinch.x,pinch.y);
   magnify(next.l/pinch.l,pinch.x,pinch.y);
   target.add(ref.sub(planeAt(next.x,next.y)));pinch=next;updateCam();return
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
   const ox=at[0]-p.at[0],oy=at[1]-p.at[1];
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
  }else if(p.act==='pan'){
   target.copy(p.center).addScaledVector(new V().setFromMatrixColumn(cam.matrixWorld,0),-dx*span/width)
     .addScaledVector(new V().setFromMatrixColumn(cam.matrixWorld,1),dy*span/width);
   updateCam()
  }else if(p.act==='orbit'){
   az=p.az-dx*.3;el=clamp(p.el+dy*.27,14,89.9);updateCam()
  }else if(p.act==='measure'){if(!measure.length||measure.length===2)measure=[p.at];temp=at;queue()}
 };
 canvas.onpointerup=e=>{
  points.delete(e.pointerId);if(!points.size)pinch=null;
  const p=pointer;if(!p||p.ptr!==e.pointerId)return;
  pointer=null;floats('');hover=null;ui.over(null);
  if(p.edit)ui.finish(true);
  else if(p.act==='measure'){
   const m=mm(...coord(e));measure=measure.length===1?[measure[0],m]:[m];temp=m;
   ui.hint(tool,plan,measure.length)
  }else if(!p.moved&&tool==='pointer'&&e.button===0&&!e.shiftKey)ui.select(p.id||null);
  else if(p.act==='locked')ui.toast('Предмет закреплён. Снимите блокировку в его свойствах.');
  queue()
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
 $('fit').onclick=()=>frame(0);$('zoom').onclick=()=>magnify(span/base);
 $('three').onclick=()=>setMode(false);$('plan').onclick=()=>setMode(true);
 $('grid').onclick=()=>{$('grid').setAttribute('aria-pressed',String(grid=!grid));queue()};
 $('ids').onclick=()=>{$('ids').setAttribute('aria-pressed',String(tags=!tags));queue()};
 $('walls').onclick=()=>ui.choices($('walls'),wallModes,wall,i=>{wall=i;shade()});
 $('view').onclick=()=>ui.choices($('view'),ui.views,lastView,frame);
 $('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{ui.toast('Браузер не разрешил полноэкранный режим')}};
 resize();new ResizeObserver(resize).observe(area);init();use('pointer');
 return {focus,use,frame,abort,over(id){hover=id;queue()},busy:()=>!!pointer,
  render(live,selected,problems,geometry=true){
   data=live;sel=selected;issues=problems;if(geometry)sync();queue(geometry)
  },
  reveal(d){
   const [x,y]=px(d.x,d.y,plan?0:d.h/2);
   if(x<28||y<72||x>width-28||y>height-77)focus(d)
  }
 }
}
