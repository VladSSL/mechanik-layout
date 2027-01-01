// Coordinates in the film are X along the hall, Y towards the windows, Z up.
// In the editor they are (X,Z,-Y). The slanted depth pass looks in through
// the rear glazing so the solar disc and air see the same occlusion.
export const daylight=`
uniform sampler2D solarDepth;
vec3 sunProject(vec3 p){
 float d=12.88+p.z;
 return vec3((p.x+.44*d-3.)/48.,(p.y+.418*d-3.17)/1.44,d/14.);
}
float aperture(vec2 coord){
 vec2 q=coord*vec2(48.,1.44)+vec2(3.,3.17);
 float dx=abs(fract((q.x-5.088)/2.9207+.5)-.5)*2.9207;
 return (dx<.633 && q.x<49.6 && q.x>4.45 && q.y>3.25 && q.y<4.52 && abs(q.y-4.09)>.031)?1.:0.;
}
float clearRay(vec3 q){
 return aperture(q.xy)*step(q.z-.00032,texture(solarDepth,q.xy).r);
}
`;
export const depthVertex=`
attribute float surface;
uniform bool ground;
`+daylight+`
void main(){
 vec3 p=(modelMatrix*vec4(position,1.)).xyz;
 vec3 q=ground?vec3(p.x/51.,-p.z/13.,(p.y-.006)/1.8):sunProject(p);
 if(!ground && int(surface)%128==62)q.z=-1.;
 gl_Position=vec4(q*2.-1.,1.);
}`;
export const hallVertex=`
attribute float surface;
varying vec3 pt,source,wn;
varying vec2 st;
flat out int key;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 pt=p.xyz;source=vec3(position.x,-position.z,position.y);
 wn=normalize((normalMatrix*normal)*mat3(viewMatrix));
 st=uv;key=int(surface);
 gl_Position=projectionMatrix*viewMatrix*p;
}`;
export const hallFragment=daylight+`
precision highp sampler2DArray;
uniform sampler2D charts,light,materials,environment,concrete,contact,reflection;
uniform sampler2DArray albedo,relief;
uniform float progress,reposition,directPower;
uniform bool inside,mirror,grid;
uniform vec2 pixels;
varying vec3 pt,source,wn;
varying vec2 st;
flat in int key;
const vec3 sunDir=vec3(.376,.357,-.855);
vec3 decodeLight(ivec2 at){return (exp2(texelFetch(light,at,0).rgb*10.)-1.)/64.;}
vec3 sampleLight(int index){return decodeLight(ivec2(index%2048,index/2048));}
vec4 record(int index){return texelFetch(charts,ivec2(index%1024,index/1024),0);}
vec3 patchColor(vec2 xy,vec4 offset,ivec4 dims,int t){
 vec2 loc=clamp((xy-offset.xy)*offset.zw,vec2(0.),vec2(dims.xy-1));
 ivec2 ij=ivec2(loc);
 int a=dims.w+ij.x+dims.x*(ij.y+t*dims.y);
 if(dims.x==1&&dims.y==1)return sampleLight(a);
 int u=int(ij.x+1<dims.x),v=int(ij.y+1<dims.y)*dims.x;
 vec2 f=fract(loc);
 return mix(mix(sampleLight(a),sampleLight(a+u),f.x),mix(sampleLight(a+v),sampleLight(a+v+u),f.x),f.y);
}
vec3 fromSRGB(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 sky(vec3 r,float rough){
 vec2 uv=vec2(.5-(atan(-r.z,r.x)+.925)/6.2831853,acos(clamp(r.y,-1.,1.))/3.1415926);
 return (exp2(textureLod(environment,uv,rough*7.7).rgb*16.)-1.)*.046875;
}
const vec2 ring[12]=vec2[12](vec2(-.066,.056),vec2(.22,-.40),vec2(-.59,.171),vec2(.027,.62),vec2(.747,.256),vec2(-.366,-.31),vec2(.11,-.53),vec2(-.49,.61),vec2(.3,-.43),vec2(.55,.66),vec2(-.83,-.22),vec2(-.28,.02));
float sunlight(vec3 n){
 float lambert=dot(n,sunDir);
 if(lambert<.035)return 0.;
 vec3 q=sunProject(pt+n*.009);
 if(q.y<-.11||q.y>1.11||q.z<.001||q.z>.925)return 0.;
 float lit=0.;
 for(int j=0;j<12;j++){
  vec2 e=ring[j]*(.008+.177*q.z);
  float dz=dot(e,vec2(n.x,n.y))*.855/lambert;
  vec3 pos=q+vec3(e/vec2(48.,1.44),dz/14.);
  lit+=clearRay(pos);
 }
 return lit*lambert*(.855/12.);
}
float contactAt(vec2 loc){
 vec2 coord=loc/vec2(51.,13.);
 float occ=.23*textureLod(contact,coord,1.2).r+.33*textureLod(contact,coord,2.5).r
          +.27*textureLod(contact,coord,3.65).r+.17*textureLod(contact,coord,4.8).r;
 return max(.115,pow(max(0.,1.-occ),2.1));
}
// Cook-Torrance BRDF. The HDR panorama supplies the reflected environment.
// The original Cycles passes supply the room bounce and near-field highlights.
vec3 specularGGX(vec3 n,vec3 v,vec3 l,float rough,vec3 f0){
 vec3 h=normalize(v+l);
 float nv=max(.0001,dot(n,v)),nl=max(0.,dot(n,l)),nh=max(0.,dot(n,h));
 float a=rough*rough,aa=a*a,den=nh*nh*(aa-1.)+1.;
 float D=aa/(3.141593*den*den);
 float k=(rough+1.)*(rough+1.)*.125;
 float G=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
 vec3 F=f0+(1.-f0)*pow(max(0.,1.-dot(v,h)),5.);
 return D*G*F/(4.*nv);
}
void main(){
 int mat=key%128,face=key/128;
 vec4 props=texelFetch(materials,ivec2(0,mat),0),emit=texelFetch(materials,ivec2(1,mat),0),mapping=texelFetch(materials,ivec2(2,mat),0);
 vec3 base=props.rgb;
 float metal=(mat==34||mat==28)?.94:props.a,rough=emit.a;
 vec3 v=normalize(cameraPosition-pt);
 vec3 n=normalize(wn);if(dot(n,v)<0.)n=-n;
 vec3 flatN=normalize(cross(dFdx(pt),dFdy(pt)));
 vec2 uv0=st*mapping.x;
 vec3 dpdx=dFdx(pt),dpdy=dFdy(pt);
 vec2 du=dFdx(uv0),dv=dFdy(uv0);
 vec2 ripple=vec2(0.);
 if(mapping.x>0.){
  vec3 tex=mat==37?textureGrad(concrete,uv0,du,dv).rgb:textureGrad(albedo,vec3(uv0,mapping.y),du,dv).rgb;
  base=fromSRGB(tex);
  if(mapping.z>.5){
   vec3 uv3=vec3(uv0,mapping.z-1.);
   vec4 raw=textureGrad(relief,uv3,du,dv);
   vec2 dh=vec2(textureGrad(relief,uv3+vec3(.001,0.,0.),du,dv).a,textureGrad(relief,uv3+vec3(0.,.001,0.),du,dv).a)-raw.a;
   ripple=(raw.rg*2.-1.)*(mat==37?.21:.47)-dh*(mat==70?1.35:.19);
   rough=mat==37?.13+.38*raw.b:mix(rough,raw.b,.49);
   vec3 a=cross(dpdy,n),b=cross(n,dpdx);
   vec3 t=a*du.x+b*dv.x,bt=a*du.y+b*dv.y;
   float scale=inversesqrt(max(1.e-14,max(dot(t,t),dot(bt,bt))));
   n=normalize(n+(t*ripple.x+bt*ripple.y)*scale);
  }
 }else if(mat==60||mat==31||mat==44||mat==63){
  vec2 p=abs(flatN.y)>.65?source.xy:abs(flatN.x)>.65?source.yz:source.xz;
  if(mat==60)base*=clamp(.84+1.49*dot(fromSRGB(texture(concrete,p/3.8).rgb),vec3(.333)),.88,1.11);
  else{
   float layer=texelFetch(materials,ivec2(2,66),0).g;
   base*=clamp(.82+.46*dot(fromSRGB(texture(albedo,vec3(p/.72,layer)).rgb),vec3(.333)),.86,1.18);
  }
 }
 rough=clamp(rough,.14,.98);
 vec3 r=reflect(-v,n),env=sky(r,rough);
 vec3 fill=vec3(.79,1.01,1.19)*(.27+clamp(.6+n.y*.48+n.z*.165+n.x*.15,0.,1.)*.95);
 vec3 bounce=fill,gloss=vec3(.018,.024,.029);
 float share=1.;
 if(face>0){
  int idx=face*4;ivec4 size=ivec4(record(idx+1));
  vec2 pos=size.z==0?source.yz:(size.z==1?source.zx:source.xy);
  bounce=patchColor(pos,record(idx),size,0);
  vec4 spec=record(idx+2);
  ivec4 shape=ivec4(record(idx+3));
  float t=progress*float(shape.z-1);
  gloss=patchColor(pos,spec,shape,int(t));
  if(shape.z>1)gloss=mix(gloss,patchColor(pos,spec,shape,min(shape.z-1,int(t)+1)),fract(t));
  share=shape.z>1?.30:.63;
 }
 if(reposition>0.){
  vec3 lamp=vec3(floor(pt.x/5.+.5)*5.,4.49,pt.z< -6.5?-9.4:-3.1)-pt;
  vec3 windowL=vec3(.0,3.9-pt.y,-12.81-pt.z);
  vec3 local=fill*.75+vec3(.80,.92,1.)*max(dot(n,normalize(lamp)),0.)*3./(1.+dot(lamp,lamp))
     +vec3(1.,.94,.86)*max(dot(n,normalize(windowL)),0.)*3.6/(2.+dot(windowL,windowL));
  bounce=mix(bounce,local,.65*reposition);gloss=mix(gloss,vec3(.024)+env*.04,reposition*.74);
 }
 if(mat==37){gloss*=clamp(1.14-.38*dot(base,vec3(.21,.72,.07))/.092,.35,1.4);base*=1.06;}
 if(metal>.38){
  float c=.095+.39*clamp(r.y+.43,0.,1.)+.24*clamp((r.y-.65)*5.,0.,1.);
  c+=3.*exp(-pow(abs((r.y-.53)*19.),2.))*clamp(-r.z*4.,0.,1.);
  c+=2.7*exp(-dot((r.xy-vec2(.54,.24))*vec2(3.8,8.),(r.xy-vec2(.54,.24))*vec2(3.8,8.)))*clamp(r.z*2.,0.,1.);
  gloss=mix(gloss,metal*base*mix(vec3(.96,1.035,1.13)*c,min(env,vec3(5.)),.33),share);
 }
 if(mat==73||mat==2||mat==39)gloss=gloss*.54+min(env,vec3(3.))*(.022+.39*pow(1.-abs(dot(v,n)),5.));
 if(mat==4)gloss*=.67;
 vec3 ambient=base*bounce*((1.-metal)*.939)+gloss;
 bool slab=pt.y<.0045&&(mat==37||mat==43||mat==78);
 float ground=slab?contactAt(vec2(pt.x,-pt.z)):1.;
 float sun=sunlight(flatN);
 vec3 direct=vec3(1.,.695,.435)*sun*directPower;
 vec3 color=ambient*ground+emit.rgb+direct*(base*(1.-.92*metal)+.23*specularGGX(n,v,sunDir,rough,mix(vec3(.04),base,metal)));
 if(mat==86)color=base*1.85+gloss*.245;
 if(mat==37&&inside&&!mirror){
  vec2 uv=gl_FragCoord.xy/pixels;
  float fresnel=.037+.963*pow(1.-clamp(dot(n,v),0.,1.),5.);
  vec3 reflec=textureLod(reflection,vec2(1.-uv.x,uv.y)+clamp(ripple,-.15,.15)*.27,clamp(2.4+10.*(rough-.33),.7,5.)).rgb;
  color+=min(vec3(4.7),reflec)*fresnel*clamp(.38+2.05*(.33-rough),.1,.65)*ground;
 }
 if(!inside)color=mix(color,base*(.84+.41*max(n.y,0.))+gloss+emit.rgb,.37);
 if(grid&&slab){
  vec2 lines=abs(fract(pt.xz-.5)-.5)/max(vec2(.0001),fwidth(pt.xz));
  color=mix(color,vec3(.34,1.28,2.4),.58*(1.-smoothstep(.3,1.3,min(lines.x,lines.y))));
 }
 if(mirror)color*=min(1.,4.7/max(.01,dot(color,vec3(.21,.72,.07))));
 gl_FragColor=vec4(max(color,vec3(0.)),1.);
}`;
