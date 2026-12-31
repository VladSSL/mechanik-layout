import initial from './initial.json' with {type:'json'};
import {toJSON,fromJSON} from './io.js';

// Public reads. The write code is supplied by the editor only at save time.
export const canonical='https://vladssl.github.io/mechanik-layout/';
const service='https://mechanik-layout-sync.mechanic-tea-7150.chatgpt.site/api/layout';
const ns='mechanik-layout:shared:1:';
const previous='mechanik-layout-1:/mechanik-layout/';
const template=toJSON(initial);
const nonempty=(s)=>typeof s==='string'&&s.length>0;
export function activePage(location,start) {
 const u=new URL(location.href);
 return (u.origin+u.pathname===canonical||u.origin+u.pathname===canonical+'index.html')&&!u.hash.startsWith('#m=')&&!start;
}
export function unpack(r){
 if(!Number.isSafeInteger(r?.revision)||r.revision<0)throw Error('Некорректный номер версии');
 if(r.revision===0&&r.project===null)return {revision:0,savedAt:null,text:template};
 if(r.revision===0||!nonempty(r.savedAt)||!Number.isFinite(Date.parse(r.savedAt)))throw Error('Некорректное время сохранения');
 return {revision:r.revision,savedAt:r.savedAt,text:toJSON(fromJSON(JSON.stringify(r.project)))}
}
export async function exchange(post) {
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{
  const response=await fetch(service,{
   method:post?'POST':'GET',mode:'cors',credentials:'omit',cache:'no-store',
   redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,
   ...(post?{headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(post)}:{})
  });
  if(response.status===403&&post)return {error:'code'};
  if(response.status===422&&post)return {error:'invalid'};
  if(response.status!==200&&response.status!==409)throw Error('Ошибка связи с сервером');
  const value=unpack(await response.json());
  return {value,conflict:response.status===409}
 }finally{clearTimeout(timeout)}
}
// Cache the last server result separately from drafts. A fresh visit always
// starts on the common plan. Reopening a draft is an explicit action.
export function cache(value){
 try{
  const s=localStorage.getItem(ns+'latest');
  if(!s||JSON.parse(s).revision<=value.revision)localStorage.setItem(ns+'latest',JSON.stringify(value))
 }catch{}
}
export function cached(){
 try{
  const obj=JSON.parse(localStorage.getItem(ns+'latest'));
  return unpack({...obj,project:obj.revision?JSON.parse(obj.text):null})
 }catch{return {text:template,revision:0,savedAt:null}}
}
export function currentKey(){return ns+'draft:'+crypto.randomUUID()}
export function drafts(base){
 const found=[],seen=new Set([base]);
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   try{
    let data;
    if(key?.startsWith(ns+'draft:'))data=JSON.parse(localStorage.getItem(key));
    else if(key===previous||key===previous+'index.html'){
     const text=toJSON(fromJSON(localStorage.getItem(key)));
     if(text===template)continue;
     data={text,at:0,revision:0}
    }else continue;
    const project=fromJSON(data.text);
    if(!Number.isSafeInteger(data.at)||!Number.isSafeInteger(data.revision)||seen.has(data.text))continue;
    seen.add(data.text);
    found.push({...data,key,project})
   }catch{}
  }
 }catch{}
 return found.sort((a,b)=>b.at-a.at)
}
export function saveDraft(key,text,base){
 try{
  if(text===base.text)localStorage.removeItem(key);
  else localStorage.setItem(key,JSON.stringify({text,at:Date.now(),revision:base.revision}));
  return true
 }catch{return false}
}
export function decision(base,current,remote){
 if(remote.revision<base.revision)return 'ignore';
 if(current===remote.text)return 'equal';
 if(current===base.text)return 'adopt';
 if(remote.text===base.text)return 'keep';
 return 'conflict'
}
export function changes(p,base){
 const old=fromJSON(base.text);
 const diff=p.items.filter((d,i)=>JSON.stringify(d)!==JSON.stringify(old.items[i]));
 const removed=diff.filter(d=>d.removed).length;
 return [diff.length?'Затронуто предметов — '+diff.length:'',removed?'из них убрано — '+removed:'',p.title!==old.title?'изменено название':''].filter(Boolean).join(', ')
}
