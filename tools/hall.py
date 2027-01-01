"""Compile the Blender flight export and Cycles surface samples into the WebGL scene.
Run from the repository root with a path to the Mechanik production directory.
The web build already contains the compiled scene and needs no Python dependencies.
"""
import gzip, json, math, struct, sys
from pathlib import Path
from io import BytesIO
import numpy as np
from PIL import Image

base=Path(sys.argv[1])
work=base/'flight'/'work'
assets=base/'assets'
catalog={d['id']:d for d in json.loads(Path('src/initial.json').read_text())['items']}
model=np.fromfile(work/'scene.dat','<f4').reshape(-1,26)
ranges=[(int(z[1]),z[2]) for z in (l.split() for l in (work/'ranges.txt').read_text().splitlines())]
parts={}
def add(name,idx):parts.setdefault(name,[]).append(idx)
for (a,k),(b,_) in zip(ranges,ranges[1:]+[(len(model),None)]):
 idx=np.arange(a,b)
 if 8708<=a<148692:
  ids=[s for s in catalog if s.split('.')[0]==k[1:]]
  if len(ids)==1:add(ids[0],idx)
  else:
   # The EDM machines, training stands and warehouse racks have separate anchors.
   p=model[idx,2:11].reshape(-1,3,3).mean(1)[:,:2]
   xy=np.float32([[catalog[s]['x'],catalog[s]['y']] for s in ids])/1000
   labels=np.argmin(((p[:,None,:]-xy[None,:,:])**2).sum(2),1)
   for j,s in enumerate(ids):add(s,idx[labels==j])
 elif a==148692:add('28',idx)
 elif a==149440 or 249140<=a<263368:add('27',idx)
 elif 210836<=a<239712 or 241764<=a<249140 or a>=284640:add('01',idx)
 elif a==158288:add('Roof',idx)
 elif a==196484:add('Brick',idx)
 elif 196532<=a<200852 or a==201104 or a>=263368:add('Service',idx)
 elif a==200852:add('Markings',idx)
 elif a==239712:add('Pallet',idx)
 else:add(k,idx)
assert all(k in parts for k in catalog)
assert np.array_equal(np.sort(np.concatenate(sum(parts.values(),[]))),np.arange(len(model)))
blocks={}; body=bytearray()
def block(key,data):
 if not isinstance(data,bytes):data=np.ascontiguousarray(data).tobytes()
 blocks[key]=[len(body),len(data)]
 body.extend(data)
 body.extend(b'\0'*(-len(body)%4))
# Reconstruct the exact surface projection axes used by the lighting bake.
nfaces=int(model[:,1].max()+1)
p=model[:,2:11].reshape(-1,3,3)
n=np.abs(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]))
K=np.where(n[:,0]>n[:,1],0,1)
K=np.where(n[:,2]>np.maximum(n[:,0],n[:,1]),2,K)
face=model[:,1].astype(int)
axes=np.zeros(nfaces,'i')
valid=n.max(1)>1.e-12
axes[face[valid]]=K[valid]
with (work/'irradiance').open('rb') as f:
 fields=np.fromfile(f,'<f4',nfaces*16).reshape(-1,2,8)
 fields[:,:,4:]=fields[:,:,4:].copy().view('<i4')
 values=np.fromfile(f,'<f4',int(np.fromfile(f,'<i4',1)[0])*3).reshape(-1,3)
 fog=np.fromfile(f,'<f4').reshape(-1,30,70,3)[1:]
valid=fields[:,0,4]>0
# Zero is reserved for unseen faces, shaded by HDR and analytic lights.
remap=np.cumsum(valid)*valid
lit=np.zeros((int(valid.sum())+1,2,8),'<f4')
lit[1:]=fields[valid]
lit[1:,0,6]=axes[valid]
block('charts',lit)
# Compress linear, HDR radiance before quantisation. Keep glossy time slices.
def logRGB(x):return np.rint(np.clip(np.log2(1+np.maximum(x,0)*64)*25.5,0,255)).astype(np.uint8)
block('light',logRGB(values))
block('volume',logRGB(fog[::10]))
lut=np.fromfile(work/'agx.dat','<f4').reshape(81,81,81,3)[::2,::2,::2]
block('agx',np.rint(lut.clip(0,1)*255).astype(np.uint8))
block('path',(work/'cams.dat').read_bytes())
motes=np.fromfile(work/'motes.dat','<f4').reshape(300,-1,4)
block('dust',motes[0]);block('drift',motes[-1]-motes[0])
groups=[]
for name,chunks in parts.items():
 idx=np.concatenate(chunks)
 q=model[idx]
 points=q[:,2:11].reshape(-1,3)
 normals=q[:,11:20].reshape(-1,3)
 uv=q[:,20:].reshape(-1,2).copy()
 mid=q[:,0].astype('i')
 # Restore oxidised steel on clamp rings, using physical coordinates for the texture.
 if name=='Service':
  c=q[:,2:11].reshape(-1,3,3).mean(1)
  rings=(mid==72)&(c[:,0]>50)&(c[:,2]>2)
  mid[rings]=75
  uv[np.repeat(rings,3)]=points[np.repeat(rings,3)][:,1:]
 # Use the base machine for the measured footprint, even with accessories fitted.
 detail=model[chunks[0],2:11].reshape(-1,3)
 lo,hi=detail.min(0),detail.max(0)
 if name in catalog:
  d=catalog[name];size=hi-lo
  if d['a']%180:size=size[[1,0,2]]
  if name not in ('01','03'):assert np.max(np.abs(size*1000-[d['w'],d['d'],d['h']]))<2,(name,size)
  anchor=[*map(float,(hi+lo)/2),*map(float,size),d['a']]
  anchor[2]=float(lo[2])
 else:anchor=None
 # Float positions preserve the small gap under the machine feet. Normals use SNORM8.
 xyz=points[:,[0,2,1]].copy();xyz[:,2]*=-1
 norm=normals[:,[0,2,1]].copy();norm[:,2]*=-1
 block(name+'p',xyz)
 block(name+'n',np.rint(norm*127).astype('i1'))
 block(name+'u',uv.astype('<f2'))
 block(name+'m',(remap[face[idx]]*128+mid).astype('<u4'))
 groups.append([name,len(idx),anchor])
# Match the flight's linear albedos, scale, label UVs and monitor graphics.
tex=[]; mats=np.zeros((128,3,4),'<f4')
with (work/'mats.dat').open('rb') as f:
 while head:=f.read(48):
  m=np.frombuffer(head,'<f4')
  i,w,h=map(int,m[[0,10,11]])
  mats[i,0]=m[1:5];mats[i,1]=[m[6],m[7],m[8],m[5]]
  if not w:continue
  color=np.fromfile(f,'<f4',w*h*3).reshape(h,w,3)
  c=np.where(color<.0031308,12.92*color,1.055*np.maximum(0,color)**(1/2.4)-.055)
  img=Image.fromarray(np.rint(c.clip(0,1)*255).astype('u1'))
  out=BytesIO();img.save(out,format='JPEG',quality=94 if i in (37,83,86) else 90,subsampling=0)
  block('albedo'+str(i),out.getvalue())
  mats[i,2]=[m[9],len(tex),0,0];tex.append(i)
maps=['concrete_floor_worn_001','painted_brick','blue_metal_plate','plywood','rubber_tiles','rust_coarse_01']
for layer,(j,key) in enumerate(zip([37,70,81,66,79,75],maps)):
 root=assets/'ph'/key
 def channel(k,n=0):
  return Image.open(root/(k+'.jpg')).convert('RGB').getchannel(n).resize((1024,1024),Image.Resampling.LANCZOS)
 # Signed normal XY, roughness and height retained independently in one RGBA layer.
 rgba=Image.merge('RGBA',[channel('nor_gl'),channel('nor_gl',1),channel('Rough'),channel('Displacement')])
 out=BytesIO();rgba.save(out,format='WEBP',quality=93,method=4)
 block('pbr'+str(j),out.getvalue())
 mats[j,2,2]=layer+1
block('materials',mats)
# Decode the original Radiance RLE scanlines. Average in linear space before
# storing log RGB for the browser. The panorama still contains HDR values.
def read_hdr(path):
 with path.open('rb') as stream:
  while stream.readline().strip():pass
  _,h,_,w=stream.readline().split();h=int(h);w=int(w)
  r=np.empty((h,w,4),'u1')
  for y in range(h):
   assert stream.read(4)==struct.pack('>BBH',2,2,w)
   for j in range(4):
    row=bytearray()
    while len(row)<w:
     n=stream.read(1)[0]
     if n>128:row.extend(stream.read(1)*(n-128))
     else:row.extend(stream.read(n))
    r[y,:,j]=np.frombuffer(row,'u1')
  v=np.ldexp(np.float32(r[:,:,:3]),r[:,:,3:].astype('i')-136)
  return v.reshape(512,h//512,1024,w//1024,3).mean((1,3))
hdr=read_hdr(assets/'ph/aerodynamics_workshop/hdri.hdr')
block('environment',np.rint(np.log2(1+hdr*16).clip(0,16)*255/16).astype('u1'))
metadata=dict(groups=groups,blocks=blocks,tex=tex,maps=maps,triangles=len(model),faces=int(valid.sum()))
desc=json.dumps(metadata,separators=(',',':')).encode()
desc+=b' '*(-len(desc)%4)
out=Path('src/hall.bin')
out.write_bytes(gzip.compress(struct.pack('<I',len(desc))+desc+body,compresslevel=7,mtime=0))
print('Scene',len(model),'triangles',len(catalog),'items',valid.sum(),'charts',len(values),'light samples',out.stat().st_size,'bytes')
