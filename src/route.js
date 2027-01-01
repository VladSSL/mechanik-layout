// All planning coordinates use Blender XYZ in metres. The editor stores the
// centre, local footprint and height of each installed item in millimetres.
import {shell} from './constraints.js';

const stride=15,ceiling=4.08; // lowest light fitting is at 4.471 m
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const sq=n=>n*n;

function obstacle(x,y,w,d,top,angle=0){
 return {x,y,u:w/2,v:d/2,c:Math.cos(angle),s:Math.sin(angle),top}
}
function obstacles(items,pad,rise){
 const col=shell.column;
 const result=[
  obstacle(col.x/1000,col.y/1000,col.w/1000+1.02,col.d/1000+1.02,Infinity),
  // The re-entrant wall, electrical cabinets and overhead cable runs.
  obstacle(2.02,10.05,4.04,5.96,Infinity)
 ];
 for(const it of items){
  if(it.removed)continue;
  // The toolbox sits above the measured top of workbench 27.
  const h=it.h*.001*(it.id==='27'?1.108:1);
  result.push(obstacle(it.x*.001,it.y*.001,it.w*.001+2*pad,it.d*.001+2*pad,
    h+rise,it.a*Math.PI/180));
 }
 return result
}

// Clip a whole line segment against an oriented footprint. Checking only
// the sampled camera poses can miss an edge between two consecutive poses.
function intersects(b,x,y,X,Y,z,Z){
 if(Math.min(z,Z)>b.top)return false;
 const u=(x-b.x)*b.c+(y-b.y)*b.s,v=(y-b.y)*b.c-(x-b.x)*b.s;
 const du=(X-x)*b.c+(Y-y)*b.s,dv=(Y-y)*b.c-(X-x)*b.s;
 let a=0,e=1;
 if(Math.abs(du)<1e-10){if(Math.abs(u)>b.u)return false}
 else{
  const t=(-b.u-u)/du,r=(b.u-u)/du;
  a=Math.max(a,Math.min(t,r));e=Math.min(e,Math.max(t,r));
  if(a>e)return false
 }
 if(Math.abs(dv)<1e-10){if(Math.abs(v)>b.v)return false}
 else{
  const t=(-b.v-v)/dv,r=(b.v-v)/dv;
  a=Math.max(a,Math.min(t,r));e=Math.min(e,Math.max(t,r));
  if(a>e)return false
 }
 return lerp(z,Z,Z>z?a:e)<=b.top
}

function clear(track,boxes){
 for(let i=0;i<track.length;i+=stride){
  const j=Math.max(0,i-stride),x=track[i],y=track[i+1],z=track[i+2];
  if(!(x>=.62&&x<=49.9&&y>=.85&&y<=11.55&&z>=1.5&&z<=ceiling+.00001))return false;
  for(const box of boxes)
   if(intersects(box,x,y,track[j],track[j+1],z,track[j+2]))return false
 }
 return true
}
export function safeFlight(track,items){
 return !!track&&track.length===300*stride&&clear(track,obstacles(items,.36,.4))
}

// A height map is sufficient here: all moving obstacles stand on the slab.
// Edges are inflated by a half-cell diagonal, including for rotated objects.
// Search both sides of the original rail, allowing short backtracks at bends.
function search(source,boxes,cell,padding){
 const last=source.length-stride,x0=source[0],x1=source[last];
 const nx=1+Math.ceil((x1-x0)/cell),ny=1+Math.ceil(10.5/cell);
 const dx=(x1-x0)/(nx-1),dy=10.5/(ny-1),guard=Math.hypot(dx,dy)*.5+padding;
 const size=nx*ny,levels=new Float64Array(size),cost=new Float64Array(size);
 const axis=[],ideal=[],height=[];
 for(let i=0,k=0;i<nx;i++){
  const x=axis[i]=x0+dx*i;
  while(k+stride<last&&source[k+stride]<x)k+=stride;
  const t=(x-source[k])/(source[k+stride]-source[k]);
  ideal[i]=lerp(source[k+1],source[k+stride+1],t);
  height[i]=lerp(source[k+2],source[k+stride+2],t)
 }
 const row=j=>1+j*dy;
 for(const b of boxes){
  const u=b.u+guard,v=b.v+guard;
  const rx=u*Math.abs(b.c)+v*Math.abs(b.s),ry=u*Math.abs(b.s)+v*Math.abs(b.c);
  const from=Math.max(0,Math.ceil((b.x-rx-x0)/dx)),to=Math.min(nx-1,Math.floor((b.x+rx-x0)/dx));
  for(let j=Math.max(0,Math.ceil((b.y-ry-1)/dy));j<ny&&row(j)<=b.y+ry;j++){
   const y=row(j)-b.y;
   for(let i=from;i<=to;i++){
    const x=axis[i]-b.x;
    if(Math.abs(x*b.c+y*b.s)<=u&&Math.abs(y*b.c-x*b.s)<=v){
     const id=j*nx+i;
     levels[id]=Math.max(levels[id],b.top)
    }
   }
  }
 }
 for(let j=0,k=0;j<ny;j++)for(let i=0;i<nx;i++,k++){
  // Compare leaving the aisle with rising above a low machine.
  cost[k]=levels[k]>=ceiling-.015?Infinity:
   1+.085*sq(row(j)-ideal[i])+2.1*sq(Math.max(0,levels[k]-height[i]))
 }
 // A* with a virtual start and finish on their respective cross-sections.
 // If a rack covers either camera mark the nearest free lane can be used.
 const dist=new Float64Array(size).fill(Infinity),prev=new Int32Array(size).fill(-1);
 const heap=[];
 function push(k,d,parent){
  if(d>=dist[k])return;
  dist[k]=d;prev[k]=parent;
  const f=d+x1-axis[k%nx];
  let j=heap.length;
  while(j>0){
   const p=(j-1)>>1;
   if(heap[p].f<=f)break;
   heap[j]=heap[p];j=p
  }
  heap[j]={k,d,f}
 }
 function pop(){
  const first=heap[0],tail=heap.pop();
  if(heap.length){
   let j=0;
   while(j*2+1<heap.length){
    let p=j*2+1;
    if(p+1<heap.length&&heap[p+1].f<heap[p].f)p++;
    if(heap[p].f>=tail.f)break;
    heap[j]=heap[p];j=p
   }
   heap[j]=tail
  }
  return first
 }
 for(let j=0;j<ny;j++){
  const k=j*nx;
  if(isFinite(cost[k]))push(k,4*Math.abs(row(j)-ideal[0])+cost[k],-1)
 }
 const diagonal=Math.hypot(dx,dy);
 let goal=-1,best=Infinity;
 while(heap.length){
  const {k,d,f}=pop();
  if(f>=best)break;
  if(d>dist[k])continue;
  const i=k%nx,j=Math.floor(k/nx);
  if(i===nx-1){
   const score=d+4*Math.abs(row(j)-ideal[i])+cost[k];
   if(score<best){best=score;goal=k}
  }
  for(let l=-1;l<=1;l++)for(let m=-1;m<=1;m++){
   if((!l&&!m)||i+l<0||i+l>=nx||j+m<0||j+m>=ny)continue;
   const id=k+l+nx*m;
   const len=l&&m?diagonal:l?dx:dy;
   push(id,d+len*(cost[id]+cost[k])*.5,k)
  }
 }
 if(goal<0)return null;
 const points=[];
 for(let k=goal;k>=0;k=prev[k]){
  const i=k%nx;
  points.push({x:axis[i],y:row(Math.floor(k/nx)),base:height[i],ideal:ideal[i],top:levels[k]})
 }
 return points.reverse()
}

// A supporting plane of each high obstacle bounds the smoothing step.
// A free spline alone could cut through the inside of a corner.
function roundBends(points,boxes,margin){
 const n=points.length;
 for(const p of points){
  p.planes=[];
  for(const b of boxes){
   if(b.top<=p.top||b.top+.02<=p.base)continue;
   const u=(p.x-b.x)*b.c+(p.y-b.y)*b.s,v=(p.y-b.y)*b.c-(p.x-b.x)*b.s;
   const side=Math.abs(u)-b.u>Math.abs(v)-b.v;
   const sign=Math.sign(side?u:v);
   const x=sign*(side?b.c:-b.s),y=sign*(side?b.s:b.c);
   const bound=x*b.x+y*b.y+(side?b.u:b.v)+margin;
   if(x*p.x+y*p.y-bound<5)p.planes.push({x,y,bound})
  }
 }
 const xs=new Float64Array(n),ys=new Float64Array(n);
 for(const span of [16,12,8,5,3,2,1]){
  for(let pass=0;pass<5;pass++){
   xs[0]=points[0].x;xs[n-1]=points[n-1].x;
   ys[0]=points[0].y;ys[n-1]=points[n-1].y;
   for(let i=1;i<n-1;i++){
    const h=Math.min(span,i,n-i-1),a=points[i-h],b=points[i+h],p=points[i];
    let x=.5*p.x+.25*(a.x+b.x);
    let y=.5*p.y+.25*(a.y+b.y);
    // Stop on the first boundary along the proposed update. The allowed
    // half-spaces are convex, so the correction cannot break a prior one.
    let scale=1;
    for(const c of p.planes){
     const end=c.x*x+c.y*y;
     if(end<c.bound){
      const start=c.x*p.x+c.y*p.y;
      scale=Math.min(scale,Math.max(0,(start-c.bound)/(start-end)))
     }
    }
    xs[i]=lerp(p.x,x,scale);ys[i]=lerp(p.y,y,scale)
   }
   for(let i=1;i<n-1;i++){points[i].x=xs[i];points[i].y=ys[i]}
  }
 }
}
function lengths(points,spatial){
 const distances=[0];
 for(let i=1;i<points.length;i++){
  const p=points[i],q=points[i-1];
  distances.push(distances[i-1]+Math.hypot(p.x-q.x,p.y-q.y,spatial?p.z-q.z:0))
 }
 return distances
}
function heightProfile(points,source,boxes){
 const distances=lengths(points,false);
 for(const p of points){
  let k=0;
  while(k+2*stride<source.length&&source[k+stride]<p.x)k+=stride;
  const t=(p.x-source[k])/(source[k+stride]-source[k]);
  p.base=lerp(source[k+2],source[k+stride+2],t);
  p.z=p.base
 }
 // Each crossed footprint sets a minimum altitude at BOTH ends of the
 // segment. Spread its climb and descent in metres, including at the ends.
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  let top=0;
  for(const box of boxes){
   if(box.top>top&&intersects(box,a.x,a.y,b.x,b.y,0,0))top=box.top
  }
  if(top+.01>ceiling)return false;
  if(top+.01<=Math.min(a.base,b.base))continue;
  const reach=3.8+Math.max(0,top-Math.min(a.base,b.base))*.95;
  for(let j=0;j<points.length;j++){
   const d=Math.max(0,distances[i-1]-distances[j],distances[j]-distances[i]);
   if(d>=reach)continue;
   const weight=.5+.5*Math.cos(Math.PI*d/reach),p=points[j];
   p.z=Math.max(p.z,lerp(p.base,Math.min(ceiling,top+.09),weight))
  }
 }
 return true
}
// Ease the transitions where a supporting plane becomes active. Use
// arclength, not frame indices, so the start and finish keep their easing.
function soften(points,sigma){
 const distance=lengths(points,true);
 return points.map((p,i)=>{
  const j=Math.min(i,points.length-1-i);
  if(!j)return p;
  let x=0,y=0,z=0,total=0;
  for(let k=i-j;k<=i+j;k++){
   const d=(distance[k]-distance[i])/sigma;
   if(Math.abs(d)>3)continue;
   const w=Math.exp(-.5*d*d);
   x+=w*points[k].x;y+=w*points[k].y;z+=w*points[k].z;total+=w
  }
  return {x:x/total,y:y/total,z:z/total}
 })
}
function resample(points,source){
 const result=source.slice(),s=lengths(points,true);
 const end=source.length-stride,span=source[end]-source[0];
 // Parameterise the rounded 3D curve by distance using the original ease-in
 // and ease-out. No speed spikes at the inside corners of the search grid.
 for(let k=0,j=0;k<=end;k+=stride){
  const dist=(source[k]-source[0])/span*s[s.length-1];
  while(j<s.length-2&&s[j+1]<dist)j++;
  const a=points[j],b=points[j+1],t=(dist-s[j])/Math.max(1e-9,s[j+1]-s[j]);
  result[k]=lerp(a.x,b.x,t);result[k+1]=lerp(a.y,b.y,t);result[k+2]=lerp(a.z,b.z,t)
 }
 // Lead the turn, then gently recover the director's framing. Rebuild the
 // complete orthonormal basis, including the downward image axis.
 const yaw=[],pitch=[];
 for(let k=0;k<=end;k+=stride){
  const a=Math.max(0,k-7*stride),b=Math.min(end,k+18*stride);
  const bearing=t=>Math.atan2(t[b+1]-t[a+1],t[b]-t[a]);
  yaw.push(Math.atan2(source[k+10],source[k+9])+.8*clamp(bearing(result)-bearing(source),-1.45,1.45));
  pitch.push(Math.asin(source[k+11])-(result[k+2]-source[k+2])*.105);
 }
 function soft(v,i){
  let sum=0;
  for(let j=-8;j<=8;j++)sum+=(9-Math.abs(j))*v[clamp(i+j,0,v.length-1)];
  return sum/81
 }
 for(let k=0;k<=end;k+=stride){
  const a=soft(yaw,k/stride),b=soft(pitch,k/stride);
  const c=Math.cos(a),s=Math.sin(a),h=Math.sin(b),v=Math.cos(b);
  result.set([s,-c,0,c*h,s*h,-v,c*v,s*v,h],k+3)
 }
 return result
}
export function planFlight(source,items){
 // Keep the original Blender rail byte for byte when nothing comes close.
 if(clear(source,obstacles(items,.62,.72)))return source;
 // Prefer wide shoulders. Retry on a finer grid if only a narrow lane fits.
 for(const [pad,rise,cell,extra] of [[.55,.69,.20,.30],[.405,.46,.12,.04]]){
  const boxes=obstacles(items,pad,rise);
  const points=search(source,boxes,cell,extra);
  if(!points)continue;
  roundBends(points,boxes,cell*.65);
  if(!heightProfile(points,source,boxes))continue;
  // Check the actual Float32 slider segments after all filtering, reducing
  // the turn radius only when the wider arc would clip an obstacle.
  for(const sigma of [1.32,.95,.68,.44,.26]){
   const candidate=resample(soften(points,sigma),source);
   if(safeFlight(candidate,items))return candidate
  }
 }
 return null
}

// If the full tour is blocked, park at a collision-free viewpoint while
// editing. In a completely filled room only the external views are usable.
export function parkingPose(source,items,frame){
 const boxes=obstacles(items,.36,.4);
 for(let step=0;step<300;step++){
  for(const i of [frame-step,frame+step]){
   if(i<0||i>=300)continue;
   const p=source.subarray(stride*i,stride*(i+1));
   if(clear(p,boxes))return p
  }
 }
 const p=source.slice(0,stride);
 for(let x=.8;x<47;x+=.5)for(let y=1;y<=11.5;y+=.5){
  p.set([x,y,4]);
  if(clear(p,boxes))return p
 }
 return null
}
