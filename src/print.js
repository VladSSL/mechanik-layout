/* Native, self-contained A3 SVG. Coordinates in the document are 4 units/mm.
   A position on the shop floor is the centre of the footprint in model mm. */
import {shell} from './constraints.js';

const navy='#182c40', teal='#087864', amber='#e6a039', red='#c34440';
const muted='#455b6c', grey='#80919d', rule='#c8d3d9';
const clean=value=>String(value??'').replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,' ').replace(/\s+/g,' ').trim();
const xml=value=>clean(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const num=v=>Number.isFinite(+v)?Math.round(+v):0;
const coord=v=>Number(v.toFixed(3));
const fmt=v=>String(num(v)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u2009');
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const font='Arial, Liberation Sans, sans-serif';
function measure(ctx,s,px,bold){
  if(ctx) {
    ctx.font=(bold?'bold ':'')+px+'px '+font;
    return ctx.measureText(s).width;
  }
  return Array.from(s).reduce((w,c)=>w+(c===' '?.32:/[A-ZА-ЯЁШЩmшщыюжф]/.test(c)?.85:.6)*px,0);
}
function fit(ctx,s,max,px,bold=false){
  s=clean(s);
  if(measure(ctx,s,px,bold)<max)return s;
  const chars=Array.from(s);
  let left=0,right=chars.length;
  while(left<right){
    const k=Math.ceil((left+right)/2);
    if(measure(ctx,chars.slice(0,k).join('')+'…',px,bold)<max)left=k;
    else right=k-1;
  }
  return chars.slice(0,left).join('').trimEnd()+'…';
}
function badgeAt(x,y,verified,problem=false){
  const c=problem?red:verified?teal:amber;
  const path=problem?'M-3 -3L3 3M-3 3L3 -3':verified?'M-4 0L-1 3L4 -3':'M-3 0H3';
  return `<g transform="translate(${x} ${y})"><circle r="6.8" fill="${c}"/><path d="${path}" stroke="${verified||problem?'white':navy}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none"/></g>`;
}
export function drawing(items,title,problems=new Map()){
  const ctx=typeof document==='undefined'?null:document.createElement('canvas').getContext('2d');
  const page=[],put=v=>page.push(v);
  const txt=(x,y,value,size=13,color=navy,weight=400,anchor='start',extra='')=>
    put(`<text x="${coord(x)}" y="${coord(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}" ${extra}>${xml(value)}</text>`);
  const path=(d,color=navy,sw=1,fill='none',extra='')=>
    put(`<path d="${d}" fill="${fill}" stroke="${color}" stroke-width="${sw}" ${extra}/>`);
  const rect=(x,y,w,h,fill,stroke='none',sw=0,r=0)=>put(`<rect x="${coord(x)}" y="${coord(y)}" width="${coord(w)}" height="${coord(h)}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
  const norm=items.map(t=>{
    const issue=problems?.get?.(t.id)||[];
    return {id:clean(t.id),label:clean(t.label),a:num(t.a),w:Math.max(1,num(t.w)),d:Math.max(1,num(t.d)),h:num(t.h),x:num(t.x),y:num(t.y),
      ok:!!t.verified,conflict:!!issue.length,issue:issue.join(' · ')};
  });
  const total=norm.length,verified=norm.filter(t=>t.ok).length,bad=norm.filter(t=>t.conflict).length;
  const name=clean(title)||'План расстановки оборудования';
  const shortTitle=fit(ctx,name,995,29,true);
  const S=Math.min(1512/shell.width,388/shell.depth);
  const L=(1680-shell.width*S)/2,R=1680-L,T=151,B=T+shell.depth*S;
  const X=x=>coord(L+x*S),Y=y=>coord(B-y*S);
  const SX=X(shell.stepX),SY=Y(shell.stepY);
  const outline=`M${L} ${B}V${SY}H${SX}V${T}H${R}V${B}Z`;
  const preview=`M${L-8} ${B+8}V${SY-8}H${SX-8}V${T-8}H${R+8}V${B+8}Z`;
  put(`<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 1680 1188" role="img" aria-label="${xml(name)}" font-family="${font}" style="background:white;font-variant-numeric:tabular-nums;print-color-adjust:exact;-webkit-print-color-adjust:exact"><title>${xml(name)}</title><desc>НПК «Механик». Первый этаж, вид сверху. Размеры и координаты центра в миллиметрах.</desc><defs><clipPath id="mechanikFloorPrint"><path d="${outline}"/></clipPath><clipPath id="mechanikFieldPrint"><path d="${preview}"/></clipPath></defs>`);
  rect(0,0,1680,1188,'white');
  rect(40,31,5,49,teal);
  txt(59,43,'НПК «МЕХАНИК»     /     1 ЭТАЖ     /     ПРОИЗВОДСТВО',13,teal,700,'start','letter-spacing="1.55"');
  txt(58,78,shortTitle,29,navy,700);
  const count=(x,n,label,c)=>{
    txt(x,51,n,26,c,700);
    txt(x,75,label,13,muted);
  };
  count(1114,total,'Всего позиций',navy);
  count(1290,verified,'Проверено',teal);
  count(1461,bad,'С замечаниями',bad?red:navy);
  path('M40 96H1640',navy,1.8);
  // Dimension lines and stepped return.
  function dimension(x,y,length,label,vertical=false){
    put(`<g transform="translate(${x} ${y}) rotate(${vertical?-90:0})">`);
    path(`M0 0H${length}M-4 4L4 -4M${length-4} 4l8 -8`,muted,1.2);
    const lw=measure(ctx,label,13,true)+14;
    rect(length/2-lw/2,-9,lw,18,'white');
    txt(length/2,4.5,label,13,muted,700,'middle');
    put('</g>');
  }
  path(`M${L} 113V${SY-7}M${R} 113V${T-7}M43 ${T}H${SX-6}M43 ${B}H${L-6}`,grey,.9);
  dimension(L,122,R-L,fmt(shell.width));
  dimension(50,B,B-T,fmt(shell.depth),true);
  dimension(128,SY,SY-T,fmt(shell.depth-shell.stepY),true);
  dimension(L,174,SX-L,fmt(shell.stepX));
  path(outline,'none',0,'#fbfcfd');
  put('<g clip-path="url(#mechanikFloorPrint)">');
  for(let x=1000;x<shell.width;x+=1000)path(`M${X(x)} ${T}V${B}`,x%5000?'#e3e9ed':'#cdd8de',x%5000?.72:1);
  for(let y=1000;y<shell.depth;y+=1000)path(`M${L} ${Y(y)}H${R}`,y%5000?'#e3e9ed':'#cdd8de',y%5000?.72:1);
  put('</g>');
  path(outline,navy,4.8);
  // The row of clerestory openings follows the same spacing as the 3D shell.
  for(let j=0;j<16;j++){
    const x=SX+(R-SX)*(j+.72)/16.44;
    rect(x-705*S,T-2.6,1410*S,5.2,'white',muted,1.1);
    path(`M${x-671*S} ${T}h${1342*S}`,'#7aabba',1.15);
  }
  for(const g of shell.gates){
    const gx=X(g.x),gw=g.w*S;
    rect(gx-gw/2,B-3.2,gw,6.4,'white');
    path(`M${gx-gw/2} ${B-5}v10M${gx+gw/2} ${B-5}v10`,navy,2.7);
    path(`M${gx-gw/2} ${B}h${gw}`,grey,1.2,'none','stroke-dasharray="4 3"');
    txt(gx,B+21,g.label,13,navy,700,'middle');
  }
  txt(R,B+21,'ФАСАД СО СТОРОНЫ СТОЯНКИ',11.8,muted,700,'end','letter-spacing="1.2"');
  const c=shell.column,cx=X(c.x),cy=Y(c.y);
  function pillar(x,y,w,h){
    rect(x-w/2,y-h/2,w,h,navy);
    path(`M${x-w*.32} ${y-h*.32}l${w*.64} ${h*.64} M${x+w*.32} ${y-h*.32}l${-w*.64} ${h*.64}`,'white',1.2);
  }
  pillar(cx,cy,c.w*S,c.d*S);
  // Equipment envelopes are rotated in the XY plane, label text stays upright.
  put('<g clip-path="url(#mechanikFieldPrint)">');
  const marks=[];
  for(const t of norm){
    const x=X(t.x),y=Y(t.y),w=coord(t.w*S),d=coord(t.d*S),status=t.conflict?red:t.ok?teal:amber;
    put(`<g transform="translate(${x} ${y}) rotate(${-t.a})"><title>${xml([t.id,t.label,t.issue].filter(Boolean).join(' · '))}</title>`);
    rect(-w/2,-d/2,w,d,t.conflict?'#fbe7e5':'#e5ebee',t.conflict?red:'#647a88',t.conflict?2.6:1.35,1.4);
    if(w>=28&&d>=23){
      const off=Math.min(5,Math.min(w,d)*.105);
      rect(-w/2+off,-d/2+off,w-2*off,d-2*off,'#f1f4f6','#afbec7',.85,1);
    }
    const fw=Math.min(w*.54,24);
    path(`M${-fw/2} ${d/2}h${fw}`,navy,2.9);
    path(`M-4 ${d/2+1}h8l-4 5.4z`,navy,.4,navy);
    put('</g>');
    const label=fit(ctx,t.id,65,12.8,true);
    const mw=Math.max(22,measure(ctx,label,12.8,true)+8);
    marks.push({x,y,mw,label,status,conflict:t.conflict,ok:t.ok});
  }
  // If two centres coincide, preserve both identifiers with a leader.
  const used=[{x:cx,y:cy,w:c.w*S+3,h:c.d*S+2}];
  for(const m of marks){
    const {x,y,mw}=m;
    const candidate=(px,py)=>{
      const lowX=py<SY+11?SX:L;
      return {x:clamp(px,lowX+mw/2+1,R-mw/2-1),y:clamp(py,T+10,B-10),w:mw,h:18};
    };
    const clear=q=>used.every(u=>Math.abs(q.x-u.x)>(q.w+u.w)/2+1||Math.abs(q.y-u.y)>(q.h+u.h)/2+1);
    let spot=candidate(x,y);
    if(!clear(spot)){
      search: for(let ring=1;ring<=14;ring++)for(let j=0;j<8*ring;j++){
        const a=2*Math.PI*j/(8*ring);
        const q=candidate(x+ring*24*Math.cos(a),y+ring*22*Math.sin(a));
        if(clear(q)){spot=q;break search;}
      }
    }
    used.push(spot);m.spot=spot;
    if(Math.hypot(spot.x-x,spot.y-y)>5){
      const px=clamp(x,y<SY?SX:L,R),py=clamp(y,T,B);
      path(`M${px} ${py}L${spot.x} ${spot.y}`,navy,1.2);
      put(`<circle cx="${px}" cy="${py}" r="2" fill="${navy}"/>`);
    }
  }
  for(const m of marks){
    const {x,y}=m.spot;
    rect(x-m.mw/2,y-8.75,m.mw,17.5,m.status,m.conflict?red:'white',1.1,3);
    txt(x,y+4.4,m.label,12.8,m.status===amber?navy:'white',700,'middle');
  }
  put('</g>');
  // Legend and scale bar.
  path('M40 575H1640',rule,1);
  put(badgeAt(49,596,true));txt(64,600,'Проверено',13);
  put(badgeAt(185,596,false));txt(200,600,'Оценка',13);
  put(badgeAt(297,596,false,true));txt(312,600,'Замечание',13);
  path('M445 593h19M450 594h9l-4.5 6z',navy,1.7,navy);txt(476,600,'Рабочая сторона',13);
  pillar(647,596,13,13);txt(664,600,'Колонна',13);
  txt(804,600,'Сетка 1 × 1 м',13,muted);
  txt(973,600,'Размеры и координаты в мм',13,muted);
  const bar=1000*S;
  for(let i=0;i<5;i++)rect(1465+i*bar,592,bar,7,i%2?'white':navy,navy,1);
  txt(1454,600,'0',12,navy,600,'end');txt(1622,600,'5 м',12,navy,600);
  // Two balanced lists. A third page is never silently cropped on A3.
  const maxRows=21,shown=norm.slice(0,2*maxRows),rows=Math.max(1,Math.ceil(shown.length/2));
  const rh=Math.min(30,458/rows),fs=rh>=24?13.5:12.5;
  const truncated=shown.length<total;
  let clipped=shortTitle!==name;
  for(let group=0;group<2;group++){
    const u=40+group*812;
    if(group===1&&shown.length<=rows)continue;
    const segment=shown.slice(group*rows,(group+1)*rows);
    rect(u,620,788,29,navy);
    const cols=[410,485,564,635,706,774],head=['X','Y','Ширина','Глубина','Высота','Угол'];
    txt(u+13,639,'№',13,'white',700);txt(u+84,639,'Оборудование и рабочие места',13,'white',700);
    cols.forEach((x,i)=>txt(u+x,639,head[i],13,'white',700,'end'));
    segment.forEach((t,i)=>{
      const ry=649+i*rh,mid=ry+rh/2,ty=mid+fs*.341;
      const bg=t.conflict?'#fceeed':i%2?'#f1f5f6':'white';
      rect(u,ry,788,rh,bg);
      const n=fit(ctx,t.label,242,fs);
      if(n!==t.label||fit(ctx,t.id,44,fs,true)!==t.id)clipped=true;
      txt(u+12,ty,fit(ctx,t.id,44,fs,true),fs,navy,700);
      put(badgeAt(u+65,mid,t.ok));
      if(t.conflict)put(badgeAt(u+334,mid,false,true));
      txt(u+84,ty,n,fs);
      [t.x,t.y,t.w,t.d,t.h,t.a].forEach((v,k)=>txt(u+cols[k],ty,k===5?v+'°':fmt(v),fs,navy,400,'end'));
    });
    path(`M${u} ${649+rh*segment.length}h788`,grey,1);
  }
  path('M40 1124H1640',navy,1.7);
  txt(40,1147,'Начало координат в левом углу фасада у стоянки. Ось X направлена вправо, ось Y направлена к тыльной стене. Координаты заданы по центру габарита.',13,navy);
  txt(40,1169,'Ширина и глубина даны до поворота. При 0° рабочая сторона обращена к стоянке. Положительный угол отсчитывается против часовой стрелки.',12.7,muted);
  txt(1640,1147,'ПРЕДВАРИТЕЛЬНАЯ СХЕМА',12,teal,700,'end','letter-spacing="1.1"');
  txt(1640,1169,truncated?`В таблице ${shown.length} из ${total} позиций. Полный список в CSV.`:clipped?'Часть названий сокращена. Полный список в CSV.':'Перед монтажом требуется обмер на месте.',12.7,muted,400,'end');
  put('</svg>');
  return page.join('');
}
