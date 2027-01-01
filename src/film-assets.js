import * as T from 'three';
import {gunzipSync} from 'three/examples/jsm/libs/fflate.module.js';

// Radiance and texture data live in the document so that exported HTML also
// works without network access. Decompress off the main thread where possible.
async function unpack(){
 const text=document.getElementById('model').textContent.trim();
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(text):(()=>{
  const raw=atob(text),u=new Uint8Array(raw.length);
  for(let j=0;j<u.length;j++)u[j]=raw.charCodeAt(j);
  return u
 })();
 const buffer=typeof DecompressionStream==='function'?
  await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  :gunzipSync(bytes).slice().buffer;
 const len=new DataView(buffer).getUint32(0,true);
 const manifest=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,len)));
 const read=(name,Type=Uint8Array)=>{
  const [offset,size]=manifest.blocks[name];
  return new Type(buffer,4+len+offset,size/Type.BYTES_PER_ELEMENT)
 };
 return {manifest,read}
}
function table(bytes,width,channels=4){
 const height=Math.ceil(bytes.length/(width*channels));
 const data=new bytes.constructor(height*width*channels);
 data.set(bytes);
 const texture=new T.DataTexture(data,width,height,channels===3?T.RGBFormat:T.RGBAFormat,bytes instanceof Float32Array?T.FloatType:T.UnsignedByteType);
 if(channels===3)texture.internalFormat='RGB8';texture.needsUpdate=true;return texture
}
function photos(tex){
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;return tex
}
async function arrayMap(read,names){
 const surface=document.createElement('canvas');
 const w=surface.width=surface.height=1024;
 const ctx=surface.getContext('2d',{willReadFrequently:true});
 const pixels=new Uint8Array(names.length*w*w*4);
 ctx.translate(0,w);ctx.scale(1,-1);
 for(let i=0;i<names.length;i++){
  const source=await createImageBitmap(new Blob([read(names[i])]),{colorSpaceConversion:'none'});
  ctx.clearRect(0,0,w,w);
  ctx.drawImage(source,0,0,w,w);source.close();
  pixels.set(ctx.getImageData(0,0,w,w).data,i*w*w*4)
 }
 return photos(new T.DataArrayTexture(pixels,w,w,names.length))
}
export async function loadFilm(scene){
 const {manifest,read}=await unpack();
 const charts=table(read('charts',Float32Array),1024);
 const light=table(read('light'),2048,3);
 const materials=table(read('materials',Float32Array),3);
 const volume=table(read('volume'),70,3);
 volume.minFilter=volume.magFilter=T.LinearFilter;
 const agx=new T.Data3DTexture(read('agx'),41,41,41);
 agx.format=T.RGBFormat;agx.internalFormat='RGB8';agx.minFilter=agx.magFilter=T.LinearFilter;agx.needsUpdate=true;
 const environment=photos(table(read('environment'),1024,3));
 environment.wrapT=T.ClampToEdgeWrapping;
 const albedo=await arrayMap(read,manifest.tex.map(k=>'albedo'+k));
 const relief=await arrayMap(read,[37,70,81,66,79,75].map(k=>'pbr'+k));
 const bitmap=await createImageBitmap(new Blob([read('albedo37')]),{imageOrientation:'flipY',colorSpaceConversion:'none'});
 const concrete=photos(new T.Texture(bitmap));concrete.anisotropy=4;
 const parts=new Map(),objects=new Map(),meshes=[];
 for(const [name,count,anchor] of manifest.groups){
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(read(name+'p',Float32Array),3));
  geo.setAttribute('normal',new T.BufferAttribute(read(name+'n',Int8Array),3,true));
  geo.setAttribute('uv',new T.Float16BufferAttribute(read(name+'u',Uint16Array),2));
  const key=read(name+'m',Uint32Array),keys=new Float32Array(count*3);
  for(let i=0;i<count;i++)keys.fill(key[i],3*i,3*i+3);
  geo.setAttribute('surface',new T.BufferAttribute(keys,1));
  geo.computeBoundingBox();geo.computeBoundingSphere();
  const mesh=new T.Mesh(geo,null);mesh.name=name;meshes.push(mesh);
  if(!anchor){parts.set(name,mesh);scene.add(mesh);continue}
  // Geometry and light lookup stay in the original space. The parent carries
  // the editor transform, including each individual rack, EDM and stand.
  const [x,y,z,w,d,h,a]=anchor,node=new T.Group();
  mesh.rotation.y=-a*Math.PI/180;
  mesh.position.set(-x,-z,y).applyQuaternion(mesh.quaternion);
  node.add(mesh);node.name='E'+name;scene.add(node);
  objects.set(name,{node,mesh,anchor:new T.Vector3(x,z,-y),angle:a,dim:new T.Vector3(w,h,d)})
 }
 return {parts,objects,meshes,track:read('path',Float32Array),dust:read('dust',Float32Array),drift:read('drift',Float32Array),
  textures:{charts,light,materials,volume,agx,environment,albedo,relief,concrete}}
}
