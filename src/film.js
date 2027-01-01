import * as T from 'three';
import {loadFilm} from './film-assets.js';
import {daylight,depthVertex,hallVertex,hallFragment} from './shading.js';

const screenVertex=`varying vec2 coord;
void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const space=`
uniform mat4 unproject,world;
uniform sampler2D depth;
varying vec2 coord;
vec3 viewAt(vec2 uv){
 vec4 pos=unproject*vec4(2.*uv-1.,texture(depth,uv).r*2.-1.,1.);
 return pos.xyz/pos.w;
}
`;
const air=space+daylight+`
uniform int steps;
uniform sampler2D colorBuffer;
void main(){
 vec3 end=viewAt(coord);
 vec3 delta=mat3(world)*end;
 vec3 stepV=delta*(min(1.,18./max(.01,-end.z))/float(steps));
 float sum=0.;
 vec3 q=sunProject(world[3].xyz+stepV*.5);
 vec3 dq=sunProject(world[3].xyz+stepV)-sunProject(world[3].xyz);
 for(int i=0;i<steps;i++,q+=dq){
  if(q.y>0.&&q.y<1.&&q.z>0.&&q.z<.513)sum+=clearRay(q);
 }
 float a=1.168-.82*dot(normalize(delta),vec3(.376,.357,-.855));
 vec3 high=textureLod(colorBuffer,coord,2.).rgb;
 float luma=dot(high,vec3(.2126,.7152,.0722));
 gl_FragColor=vec4(high*max(0.,1.-3.4/max(luma,.001)),sum*length(stepV)*.061/(a*sqrt(a)));
}`;
const finish=space+`
precision highp sampler3D;
uniform sampler2D glow,colorBuffer,volume;
uniform sampler3D agx;
uniform vec2 pixels;
uniform float progress,exposure,tracked,focal,focusZ;
uniform bool inside;
uniform mat4 previous;
vec3 grade(vec3 x){
 vec3 p=clamp(log2(max(x,vec3(.00012208)))*.05+.65,0.,1.);
 return texture(agx,(p.bgr*40.+.5)/41.).rgb;
}
vec3 veil(vec2 p,float z){
 float frame=progress*29.;
 vec2 index=vec2(p.x,clamp(1.-p.y,.016667,.983333)/30.);
 vec3 a=texture(volume,index+vec2(0.,floor(frame)/30.)).rgb;
 vec3 b=texture(volume,index+vec2(0.,min(29.,floor(frame)+1.)/30.)).rgb;
 return mix(vec3(.0037,.0041,.0044)*min(23.,z),(exp2(mix(a,b,fract(frame))*10.)-1.)/64.,tracked);
}
vec4 glare(vec2 p,float lod){
 vec2 dir=exp2(lod)*4./pixels;
 return .25*(textureLod(glow,p+dir*vec2(.52,.24),lod)+textureLod(glow,p+dir*vec2(-.24,.52),lod)
           +textureLod(glow,p-dir*vec2(.52,.24),lod)+textureLod(glow,p-dir*vec2(-.24,.52),lod));
}
float rand(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
void main(){
 vec3 pt=viewAt(coord);
 vec4 raw=textureLod(colorBuffer,coord,0.);
 vec3 color=raw.rgb;
 // Reconstruction filter for subpixel gaps, vents, cable trays and floor seams.
 if(inside){
  vec2 h=.42/pixels;
  vec3 surround=textureLod(colorBuffer,coord+h,0.).rgb+textureLod(colorBuffer,coord-h,0.).rgb
               +textureLod(colorBuffer,coord+vec2(-h.x,h.y),0.).rgb+textureLod(colorBuffer,coord+vec2(h.x,-h.y),0.).rgb;
  color=mix(color,surround*.25,.74);
 }
 if(inside){
  float z=max(.04,-pt.z);
  vec4 clip=previous*world*vec4(pt,1.);
  vec2 velocity=clamp((clip.xy/max(.01,clip.w)*.5+.5-coord)*.30,-.006,.006);
  float blur=min(2.,focal*focal*.008*abs(z-focusZ)/max(.01,z*(focusZ-focal*.036))*pixels.x);
  if(length(velocity*pixels)+blur>.62){
   for(int i=0;i<5;i++){
    float f=float(i)-2.;
    vec2 at=coord+velocity*(.20*f)+vec2(cos(f*2.4),sin(f*2.4))*(.44*blur)/pixels;
    color+=textureLod(colorBuffer,at,0.).rgb;
   }
   color/=6.;
  }
  vec4 nearLight=glare(coord,.75);
  float radius=clamp(log2(pixels.x/840.),-.6,1.8);
  vec3 bloom=glare(coord,1.8+radius).rgb*.086+glare(coord,3.85+radius).rgb*.127;
  color*=1.-min(.075,.0051*z);
  color+=.49*veil(coord,z)+vec3(1.,.695,.37)*nearLight.a+bloom;
  vec2 r=(2.*coord-1.)*vec2(1.,.8);
  color*=vec3(1.012,1.013,1.003)*exposure*(1.-.20*dot(r,r));
  gl_FragColor=vec4(grade(color)+(rand(gl_FragCoord.xy)-.5)*.004,1.);
 }else{
  gl_FragColor=vec4(grade(color/max(.01,raw.a)*.69),raw.a);
 }
}`;

function makeTarget(w,h,type,depth=false,mips=true){
 const t=new T.WebGLRenderTarget(w,h,{type,generateMipmaps:mips,minFilter:mips?T.LinearMipmapLinearFilter:T.NearestFilter,
  magFilter:mips?T.LinearFilter:T.NearestFilter,depthBuffer:depth});
 if(depth)t.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
 return t
}
function dustCloud(uniforms,film){
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(film.dust,4));
 geometry.setAttribute('drift',new T.BufferAttribute(film.drift,4));
 const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:daylight+`
   uniform float progress,focal;
   uniform vec2 pixels;
   attribute vec4 drift;
   attribute float radius;
   varying float alpha;
   void main(){
    vec3 p=position+drift.xyz*progress;
    vec4 view=viewMatrix*vec4(p,1.);
    float r=focal*pixels.x*radius/max(.24,-view.z);
    gl_Position=projectionMatrix*view;
    gl_PointSize=clamp(r*2.9,2.8,15.);
    alpha=min(.7,r*r)*(.13+1.85*clearRay(sunProject(p)))*step(.24,-view.z);
   }`,
  fragmentShader:`varying float alpha;void main(){vec2 d=gl_PointCoord-.5;gl_FragColor=vec4(1.,.814,.59,alpha*exp(-14.*dot(d,d)));}`
 });
 const rs=new Float32Array(film.dust.length/4);
 for(let i=0;i<rs.length;i++)rs[i]=film.dust[4*i+3];
 geometry.setAttribute('radius',new T.BufferAttribute(rs,1));
 const obj=new T.Points(geometry,material);obj.frustumCulled=false;return obj
}
export async function studio(scene,canvas){
 const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:true,antialias:false,premultipliedAlpha:false});
 const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
 const software=debug&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
 const hdr=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');
 const type=hdr?T.HalfFloatType:T.UnsignedByteType;
 const film=await loadFilm(scene),{objects,parts,meshes}=film;
 const sunlight=makeTarget(Math.min(6144,renderer.capabilities.maxTextureSize),216,T.UnsignedByteType,true,false);
 const contact=makeTarget(3072,800,T.UnsignedByteType,true,true);
 const main=makeTarget(2,2,type,true),bloom=makeTarget(2,2,type),mirror=makeTarget(2,2,type,true);
 const values={...film.textures,contact:contact.texture,solarDepth:sunlight.depthTexture,
  reflection:null,colorBuffer:main.texture,depth:main.depthTexture,glow:bloom.texture,ground:false,
  progress:0,grid:false,inside:true,mirror:false,exposure:.459,tracked:1,directPower:4.75,
  steps:110,focusZ:6,focal:.47,reposition:0,unproject:new T.Matrix4(),world:new T.Matrix4(),
  previous:new T.Matrix4(),pixels:new T.Vector2()};
 const u=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
 const base=new T.ShaderMaterial({vertexShader:hallVertex,fragmentShader:hallFragment,uniforms:u,side:T.DoubleSide});
 const depthMat=new T.ShaderMaterial({vertexShader:depthVertex,fragmentShader:'void main(){gl_FragColor=vec4(max(0.,1.-gl_FragCoord.z)/(1.+4.3*gl_FragCoord.z),0.,0.,1.);}',uniforms:u,side:T.DoubleSide});
 for(const m of meshes){
  m.material=base;
  m.onBeforeRender=(_r,_s,_c,_g,material)=>{
   if(material===base){u.reposition.value=m.userData.moved??0;base.uniformsNeedUpdate=true}
  }
 }
 const dust=dustCloud(u,film);scene.add(dust);
 const post=new T.Scene(),screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const pass=fragmentShader=>new T.ShaderMaterial({uniforms:u,vertexShader:screenVertex,fragmentShader,depthTest:false,depthWrite:false});
 const shafts=pass(air),composite=pass(finish);
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),composite);quad.frustumCulled=false;post.add(quad);
 const depthCam=new T.OrthographicCamera(-70,70,70,-70,.01,250);
 depthCam.position.set(25,30,38);depthCam.lookAt(25,0,-6);
 const mirrorCam=new T.PerspectiveCamera();
 let dirty=true,prevFrame=-1;
 function draw(rt,world,cam){
  renderer.setRenderTarget(rt);renderer.render(world,cam);
 }
 function shadows(){
  scene.overrideMaterial=depthMat;dust.visible=false;
  const floor=parts.get('Floor');floor.visible=false;
  u.ground.value=false;draw(sunlight,scene,depthCam);
  u.ground.value=true;draw(contact,scene,depthCam);
  scene.overrideMaterial=null;floor.visible=true;dirty=false;
 }
 function resize(w,h,fast,capture){
  const scale=capture?1:fast?(software?.45:1):Math.min(2,Math.max(devicePixelRatio,software?1:1.35));
  const ratio=Math.min(scale,Math.sqrt((fast?(software?200000:2800000):3200000)/(w*h)));
  w=Math.max(4,Math.round(w*ratio));h=Math.max(4,Math.round(h*ratio));
  const samples=fast||software&&!capture?0:Math.min(4,renderer.capabilities.maxSamples);
  if(main.width===w&&main.height===h){
   if(main.samples===samples)return;
   main.dispose()
  }
  renderer.setSize(w,h,false);u.pixels.value.set(w,h);
  main.samples=samples;main.setSize(w,h);
  bloom.setSize(Math.ceil(w/4),Math.ceil(h/4));
  mirror.setSize(Math.ceil(w*.42),Math.ceil(h*.42))
 }
 function render(cam,w,h,settings){
  const {inside,grid,frame,play,fast,tracked,focus}=settings;
  resize(w,h,fast,settings.capture);
  u.progress.value=frame/299;u.inside.value=inside;u.grid.value=grid;
  u.tracked.value=tracked?1:0;u.focal.value=cam.projectionMatrix.elements[0]*.5;
  u.focusZ.value=focus;u.steps.value=fast?(software?36:76):110;
  if(dirty)shadows();
  if(inside){
   // Mirror the actual room through the slab and filter by the concrete BRDF.
   // Exclude the slab itself from the mirrored scene to avoid feedback.
   dust.visible=false;parts.get('Floor').visible=false;
   mirrorCam.copy(cam);mirrorCam.position.y*=-1;mirrorCam.up.set(0,-1,0);
   const dir=cam.getWorldDirection(new T.Vector3());dir.y*=-1;
   mirrorCam.lookAt(dir.add(mirrorCam.position));mirrorCam.updateMatrixWorld();
   u.mirror.value=true;u.reflection.value=null;
   draw(mirror,scene,mirrorCam);
   parts.get('Floor').visible=true;
   u.mirror.value=false;u.reflection.value=mirror.texture
  }
  dust.visible=inside;draw(main,scene,cam);
  u.unproject.value.copy(cam.projectionMatrixInverse);u.world.value.copy(cam.matrixWorld);
  if(!play||prevFrame<0||Math.abs(prevFrame-frame)>4)u.previous.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  if(inside){quad.material=shafts;draw(bloom,post,screen)}
  quad.material=composite;draw(null,post,screen);
  prevFrame=frame;u.previous.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
 }
 function capture(camera,settings){
  const cam=camera.clone();
  cam.aspect=7/3;cam.fov=2*Math.atan(.5/(cam.aspect*settings.lens))*180/Math.PI;
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  render(cam,2520,1080,{...settings,inside:true,play:false,fast:false,grid:false,capture:true});
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Снимок недоступен')),'image/png'))
 }
 return {...film,render,capture,invalidate(){dirty=true}}
}
