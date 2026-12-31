import {activePage,canonical,cache,cached,currentKey,decision,drafts,saveDraft,changes,exchange} from './shared.js';
import initial from './initial.json';
import thumbs from './thumbs.json';
import {viewport} from './scene.js';
import {check,distance} from './constraints.js';
import {icon} from './icons.js';
import {drawing} from './print.js';
import {toJSON,fromJSON,csv,encode,decode} from './io.js';

const $=id=>document.getElementById(id);
const source='<!doctype html>\n'+document.documentElement.outerHTML;
const mobile=matchMedia('(max-width:760px)');
const clone=obj=>JSON.parse(JSON.stringify(obj));
const byId=id=>project.items.find(d=>d.id===id);
const original=id=>initial.items.find(d=>d.id===id);
const panel=$('work'),menu=$('menu'),dialog=$('dialog'),content=$('content');
const make=(tag,cls='',label='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=label;return el};
const state={history:[],future:[]};
let toastTime,chosen=null,bin=false,filter=false,problems=new Map(),live=[],moving=null,snap=100,magnet=true;
let project=clone(initial),storeKey='mechanik-layout-1:'+location.pathname,lastStored=null,conflict=false,received=null;
let previousFocus=null;
const common=activePage(location,$('start').textContent.trim());
let base=common?cached():null,newest=null,online=false,checking=false,saving=false,localOK=true;
let draftId=common?currentKey():null,sessionCode='',firstRead=true,checkedAt=0;
let retryLater=0,requestId=0,hiddenNotice='',otherDraft=false;
for(const t of document.querySelectorAll('[data-i]')){
 t.innerHTML=icon(t.dataset.i);
 if(t.title&&!t.textContent)t.setAttribute('aria-label',t.title)
}
function toast(s,duration=3200){
 clearTimeout(toastTime);$('toast').textContent=s;$('toast').hidden=false;
 toastTime=setTimeout(()=>$('toast').hidden=true,duration)
}
function modal(title){
 menu.hidden=true;content.replaceChildren();$('modalTitle').textContent=title;
 if(!dialog.open)dialog.showModal();return content
}
function para(txt){content.append(make('p','',txt))}
function option(parent,title,action,which='',detail='',cls='option'){
 const b=make('button',cls);
 if(which)b.innerHTML=icon(which);
 const label=make('span','',title);if(detail)label.append(make('small','',detail));b.append(label);
 b.onclick=()=>{menu.hidden=true;action()};parent.append(b);return b
}
function confirmAction(title,txt,ok,action){
 modal(title);para(txt);option(content,ok,()=>{dialog.close();action()},'','','primary')
}
$('exit').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom)dialog.close()};
function popup(anchor,render){
 if(!menu.hidden&&previousFocus===anchor){menu.hidden=true;return}
 previousFocus=anchor;menu.style.left='8px';menu.replaceChildren();render();menu.hidden=false;
 const b=anchor.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
 menu.style.left=Math.max(8,Math.min(b.left>innerWidth/2?b.right-w:b.left,innerWidth-w-8))+'px';
 menu.style.top=Math.max(8,b.bottom+h+12<innerHeight?b.bottom+6:b.top-h-6)+'px'
}
function choices(anchor,values,index,action){
 popup(anchor,()=>values.forEach((s,i)=>option(menu,s,()=>action(i),i===index?'ok':'','',i===index?'sel':'')))
}
document.addEventListener('pointerdown',e=>{
 if(!menu.contains(e.target)&&!previousFocus?.contains(e.target))menu.hidden=true
},true);
window.addEventListener('resize',()=>menu.hidden=true);
function status(ok){
 $('autosave').classList.toggle('bad',!ok);
 $('saved').textContent=ok?'Сохранено в браузере':conflict?'Изменено в другой вкладке':'Сохраните в файл';
 $('autosave').title=ok?'Черновик на этом устройстве. Для передачи нажмите «Сохранить».':'Сохраните проект в файл JSON';
 $('autosave').firstElementChild.innerHTML=icon(ok?'cloud':'warning')
}
function read(){
 if(common){
  project=fromJSON(base.text);
  otherDraft=drafts(base.text).length>0;
  return
 }
 $('autosave').onclick=()=>toast('Эта копия хранится только в браузере. Для общей версии откройте основной сайт.');

 let code=location.hash.startsWith('#m=')?location.hash.slice(3):$('start').textContent.trim();
 if(code){
  try{
   project=decode(code,initial);received=clone(project);
   // Each shared layout has its own scratch copy, independent of the main draft.
   storeKey+=':v1:'+code;
  }catch(e){toast('Ссылка повреждена. Открыт местный проект.',6000)}
 }
 try{
  lastStored=localStorage.getItem(storeKey);
  if(lastStored)project=fromJSON(lastStored,initial);
  else {lastStored=toJSON(project);localStorage.setItem(storeKey,lastStored)}
  status(true)
 }catch{status(false)}
}
function persist(){
 if(common){
  localOK=saveDraft(draftId,toJSON(project),base);syncStatus();
  return
 }
 const old=conflict;
 try{
  conflict=localStorage.getItem(storeKey)!==lastStored;
  if(conflict)throw Error();
  const s=toJSON(project);localStorage.setItem(storeKey,s);lastStored=s;status(true)
 }catch{
  status(false);
  if(!old)toast(conflict?'В другой вкладке есть правки. Сохраните этот вариант в файл.':'Автосохранение недоступно. Сохраните проект в файл JSON.',5800)
 }
}
window.addEventListener('storage',e=>{if(!common&&e.key===storeKey&&e.newValue!==lastStored){
 conflict=true;status(false);toast('Открыта другая копия. Чтобы не потерять правки, сохраните файл.',6500)
}});
window.addEventListener('hashchange',e=>{if(location.hash.startsWith('#m=')||new URL(e.oldURL).hash.startsWith('#m='))location.reload()});
read();
function snapshot(){return {p:clone(project),id:chosen?.id||null,bin}}
function historyButtons(){$('undo').disabled=!state.history.length;$('redo').disabled=!state.future.length}
function record(before){
 if(JSON.stringify(before.p)===JSON.stringify(project))return;
 state.history.push(before);if(state.history.length>100)state.history.shift();
 state.future=[];persist();historyButtons()
}
function change(action){
 const before=snapshot();action();record(before);refresh()
}
function travel(undo){
 if(moving)return;
 const [a,b]=undo?[state.history,state.future]:[state.future,state.history];
 if(!a.length)return;
 b.push(snapshot());const prev=a.pop();project=prev.p;chosen=byId(prev.id)||null;bin=prev.bin;
 persist();refresh();if(chosen)view.reveal(chosen)
}
$('undo').onclick=()=>travel(true);$('redo').onclick=()=>travel(false);
function showSide(){
 if(mobile.matches)panel.classList.add('show');
 else panel.classList.remove('collapsed')
}
function hideSide(){
 if(mobile.matches)panel.classList.remove('show');
 else panel.classList.add('collapsed')
}
for(const el of document.querySelectorAll('.hideSide'))el.onclick=hideSide;
$('expand').onclick=showSide;
$('mobileEdit').onclick=showSide;
function select(id,open=false){
 chosen=byId(id)||null;bin=false;
 if(open||!mobile.matches&&id&&panel.classList.contains('collapsed')&&!moving)showSide();
 if(open&&!id)showSide();
 if(chosen) $('detail').querySelector('.scroll').scrollTop=0;
 refresh(false);
 if(open&&chosen)view.reveal(chosen);
 
}
$('back').onclick=()=>select(null,true);
$('locate').onclick=()=>{view.focus(chosen);if(mobile.matches)hideSide()};
function toggleBin(on){
 chosen=null;bin=on;filter=false;$('search').value='';$('list').scrollTop=0;refresh(false)
}
$('removed').onclick=()=>toggleBin(true);$('live').onclick=()=>toggleBin(false);
$('verifiedFilter').onclick=()=>{filter=!filter;renderList()};
$('search').oninput=renderList;
const rows=new Map();
function renderList(){
 const query=$('search').value.trim().toLocaleLowerCase('ru');
 $('live').classList.toggle('on',!bin);$('removed').classList.toggle('on',bin);
 $('liveCount').textContent=live.length;$('trashCount').textContent=project.items.length-live.length;
 $('verifiedFilter').hidden=bin;$('verifiedFilter').setAttribute('aria-pressed',String(filter));
 const n=live.filter(d=>d.verified).length;
 $('progress').textContent=filter?'Осталось проверить '+(live.length-n):'Проверено '+n+' из '+live.length;
 $('bar').style.width=(live.length?n/live.length*100:0)+'%';
 const scroll=$('list').scrollTop,frag=document.createDocumentFragment();
 rows.clear();
 for(const d of project.items){
  if(bin!==d.removed||!bin&&filter&&d.verified||!(d.id+' '+d.label).toLocaleLowerCase('ru').includes(query))continue;
  const b=make('button','row'+(bin?' recover':problems.has(d.id)?' problem':''));
  b.dataset.id=d.id;b.title=(bin?'Вернуть на место · ':'')+d.id+' · '+d.label;
  const pic=make('img');pic.src=thumbs[d.id];pic.alt='';
  const info=make('div','body'),name=make('strong','ell');
  name.append(make('span','id',d.id),d.label);
  info.append(name,make('small','ell',bin?'Вернуть на место':d.w+' × '+d.d+' × '+d.h+' мм'));
  b.append(pic,info);
  let glyph=bin?'restore':problems.has(d.id)?'warning':d.locked?'lock':d.verified?'check':d.note?'file':null;
  if(glyph)b.insertAdjacentHTML('beforeend',icon(glyph));
  b.onclick=()=>{
   if(bin){restore(d);return}
   view.over(null);select(d.id,true);view.use('pointer')
  };
  b.onmouseenter=()=>{if(!bin)view.over(d.id)};b.onmouseleave=()=>view.over(null);
  frag.append(b);rows.set(d.id,b)
 }
 if(!rows.size)frag.append(make('div','empty',query?'Совпадений нет':bin?'Удалённых предметов пока нет. Здесь можно будет вернуть их на прежнее место.':filter?'Все предметы проверены':'В цехе нет предметов. Верните их из вкладки «Удалённые».'));
 $('list').replaceChildren(frag);$('list').scrollTop=scroll
}
function remove(){
 if(!chosen||chosen.locked||moving)return;
 const id=chosen.id;
 change(()=>{chosen.removed=true;chosen=null;bin=false;$('search').value='';filter=false});
 toast('№ '+id+' в списке «Удалённые». Для отмены нажмите Ctrl+Z.')
}
function restore(d){
 change(()=>{d.removed=false;chosen=d;bin=false;filter=false;$('search').value=''});
 view.use('pointer');view.reveal(d);
 if(mobile.matches)hideSide();
 toast('№ '+d.id+' возвращён на прежнее место'+(problems.has(d.id)?'. Есть пересечение.':''))
}
$('remove').onclick=remove;
function updateWarning(){
 const n=problems.size,b=$('issues');b.classList.toggle('bad',!!n);
 b.firstElementChild.innerHTML=icon(n?'warning':'check');b.lastElementChild.textContent=n?'Проверить объекты · '+n:'Нет пересечений';
 if(!chosen)return;
 const warnings=problems.get(chosen.id)||[];
 $('danger').textContent=warnings.join(' · ');$('danger').hidden=!warnings.length;
 const others=live.filter(d=>d!==chosen).map(d=>[d,distance(chosen,d)]).sort((a,b)=>a[1]-b[1]);
 $('gap').textContent=others.length?'До № '+others[0][0].id+' по контуру · '+Math.round(others[0][1])+' мм':'';
}
const geom=['w','d','h','x','y','a'];
function renderDetail(){
 const d=chosen;
 $('thumb').src=thumbs[d.id];$('num').textContent='№ '+d.id;
 $('name').textContent=d.label;$('mobileEdit').firstElementChild.textContent=d.id+' · '+d.label;
 for(const k of [...geom,'label','note'])if($(k).value!==String(d[k]))$(k).value=d[k];
 $('geo').disabled=$('resetOne').disabled=$('remove').disabled=d.locked;
 $('verified').checked=d.verified;$('locked').checked=d.locked;
}
function refresh(geometry=true){
 live=project.items.filter(d=>!d.removed);problems=check(live);
 $('projectName').textContent=project.title;
 $('catalog').hidden=!!chosen;$('detail').hidden=!chosen;$('mobileEdit').hidden=!chosen;
 if(chosen)renderDetail();else renderList();
 updateWarning();historyButtons();view.render(live,chosen,problems,geometry)
}
function place(fields){
 if(!chosen||chosen.locked)return;
 if(Object.keys(fields).some(k=>chosen[k]!==fields[k])){Object.assign(chosen,fields);chosen.verified=false}
}
function rotate(sign){if(chosen&&!chosen.locked)change(()=>place({a:(chosen.a+sign*90+360)%360}))}
$('cw').onclick=()=>rotate(-1);$('ccw').onclick=()=>rotate(1);
$('resetOne').onclick=()=>change(()=>{const def=original(chosen.id);place(Object.fromEntries(geom.map(k=>[k,def[k]])))});
for(const k of geom){
 const field=$(k);
 field.onchange=()=>{
  if(!chosen||chosen.locked)return;
  const n=Math.round(field.valueAsNumber);
  if(!Number.isFinite(n)||!Number.isSafeInteger(n)||k!=='a'&&(n<+field.min||n>+field.max)){
   field.value=chosen[k];toast(k==='a'?'Введите угол в градусах':'Допустимо от '+field.min+' до '+field.max+' мм');return
  }
  change(()=>place({[k]:k==='a'?((n%360)+360)%360:n}));view.reveal(chosen)
 };
 field.onkeydown=e=>{if(e.key==='Enter')field.blur();if(e.key==='Escape'){field.value=chosen[k];field.blur()}}
}
for(const k of ['verified','locked'])$(k).onchange=()=>change(()=>chosen[k]=$(k).checked);
for(const k of ['note','label']){
 let before;
 $(k).onfocus=()=>{before=snapshot()};
 $(k).oninput=()=>{
  if(!chosen)return;
  const v=$(k).value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'');
  if(k==='label'&&!v.trim())return;
  chosen[k]=v;if(k==='label')$('name').textContent=v;persist()
 };
 $(k).onblur=()=>{if(before&&chosen?.id===before.id){record(before);renderDetail()}before=null};
 if(k==='label')$(k).onkeydown=e=>{if(e.key==='Enter')$(k).blur()}
}
$('issues').onclick=()=>{
 modal('Проверка расстановки');
 para(problems.size?'Выберите предмет, чтобы найти его на схеме.':'Габариты предметов на плане не пересекаются между собой, с колонной, стенами или проёмами.');
 for(const [id,messages] of problems)option(content,id+' · '+byId(id).label,()=>{dialog.close();select(id,true);view.focus(chosen)},'warning',messages.join(' · '));
 para('Проверка использует прямоугольные габариты и условную зону 950 мм у входа и ворот. Для монтажа нужны обмеры, проверка высот и нормативных проходов.')
};
const steps=[1,10,50,100,250,500,1000];
function step(){return magnet?snap:1}
function setStep(on){
 magnet=on;$('magnet').setAttribute('aria-pressed',String(on));$('step').firstElementChild.textContent=on?snap+' мм':'Без шага'
}
$('magnet').onclick=()=>setStep(!magnet);
$('step').onclick=()=>choices($('step'),steps.map(v=>v+' мм'),steps.indexOf(snap),i=>{snap=steps[i];setStep(true)});
const view=viewport({
 count:initial.items.length,toast,choices,step,select,
 views:['Весь цех','Механообработка','Заготовки','Сборка','Склад'],
 begin(id){moving=snapshot();select(id)},
 drag(fields){
  place(fields);problems=check(live);updateWarning();renderDetail();view.render(live,chosen,problems)
 },
 finish(save){
  if(!moving)return;
  if(save)record(moving);
  else {project=moving.p;chosen=byId(moving.id)||null;bin=moving.bin}
  moving=null;refresh()
 },
 hideDrawer(){if(mobile.matches&&panel.classList.contains('show')){hideSide();return true}return false},
 hint(tool,plan,n){
  $('hint').textContent=tool==='measure'?(n===1?'Укажите вторую точку на полу':n===2?'Новый замер по щелчку · Esc для выхода':'Укажите две точки на полу'):tool==='hand'?'Тяните для сдвига вида · V для выбора':mobile.matches?'Тяните станок для перемещения':plan?'Сдвиг за центр  ·  Размеры за углы рамки при приближении':'Тяните станок для перемещения  ·  Пустое место для вращения'
 },
 over(id){for(const [k,b] of rows)b.classList.toggle('over',k===id)}
});
refresh();
function replaceProject(p){
 view.abort();view.use('pointer');
 change(()=>{chosen=null;project=clone(p);bin=false;filter=false;$('search').value=''});
 view.frame(0);if(mobile.matches)hideSide();
 toast('Проект открыт. Вернуться к прошлой версии можно через «Отменить».')
}
function download(file,type,raw){
 const link=make('a');link.download=file;link.href=URL.createObjectURL(new Blob([raw],{type}));
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
function filename(ext){
 const date=new Date(),dateStr=new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16).replace('T','_').replace(':','-');
 return 'Mechanik_'+project.title.replace(/[^\p{L}\d-]+/gu,'_').slice(0,45)+'_'+dateStr+'.'+ext
}
function doDownload(ext){
 try{
  if(ext==='json')download(filename(ext),'application/json',toJSON(project));
  if(ext==='csv')download(filename(ext),'text/csv;charset=utf-8',csv(project,problems));
  if(ext==='svg')download(filename(ext),'image/svg+xml;charset=utf-8',drawing(live,project.title,problems));
  if(ext==='html'){
   const part='<script type="application/octet-stream" id="start">';
   const at=source.indexOf(part)+part.length,end=source.indexOf('</script>',at);
   if(at<part.length||end<at)throw Error('Сохраните проект в JSON');
   download(filename(ext),'text/html;charset=utf-8',source.slice(0,at)+encode(project)+source.slice(end))
  }
  toast(ext==='json'?'Проект выгружен в JSON. Для загрузки нажмите «Открыть».':'Файл '+ext.toUpperCase()+' подготовлен')
 }catch(e){toast(e.message,5500)}
}
function printPlan(){
 $('paper').innerHTML=drawing(live,project.title,problems);$('paper').hidden=false;
 window.print()
}
window.onafterprint=()=>{$('paper').hidden=true;$('paper').replaceChildren()};
function share(){
 if(common){
  modal('Постоянная ссылка на цех');
  para('По этому адресу всегда открывается последняя общая версия. Чтобы показать местные правки, сначала сохраните их для всех.');
  const field=make('input');field.value=canonical;field.readOnly=true;field.onclick=()=>field.select();content.append(field);
  option(content,'Скопировать ссылку',async()=>{
   try{await navigator.clipboard.writeText(canonical)}
   catch{field.select();if(!document.execCommand('copy'))return}
   dialog.close();toast('Ссылка скопирована')
  },'copy','','primary');return
 }

 try{
  const url=new URL(location.href);
  if(!['http:','https:'].includes(url.protocol)){
   toast('Для передачи автономного проекта используйте HTML или JSON.');return
  }
  url.search='';url.hash='m='+encode(project);
  if(url.href.length>8000)throw Error('Ссылка слишком длинная. Передайте проект файлом JSON.');
  modal('Передать расстановку');
  para('Ссылка откроет копию текущего варианта. В неё войдут размеры, заметки и удалённые предметы. Получатель сможет вносить свои правки.');
  const input=make('input');input.readOnly=true;input.value=url.href;input.setAttribute('aria-label','Ссылка на копию проекта');
  content.append(input);input.onclick=()=>input.select();
  option(content,'Скопировать ссылку',async()=>{
   try{await navigator.clipboard.writeText(url.href)}
   catch{input.select();if(!document.execCommand('copy'))return}
   dialog.close();toast('Ссылка на текущий вариант скопирована')
  },'copy','','primary');
  para('Передавайте ссылку тем, кому доверяете. Чтобы получить изменения инженера, попросите его прислать новую ссылку или файл JSON.')
 }catch(e){toast(e.message,5500)}
}
$('save').onclick=()=>popup($('save'),()=>{
 if(common){
  option(menu,'Сохранить для всех',publishBox,'cloud',newest?'Сначала проверьте свежую версию':'Обновить сайт по прежней ссылке','publishOption');
  option(menu,'Общая версия',summaryBox,'eye',versionLabel(newest||base));
  option(menu,'Мои черновики',draftBox,'edit');
  option(menu,'Постоянная ссылка',share,'link');
  menu.append(make('hr'))
 }else if(location.hash.startsWith('#m=')){
  option(menu,'Перейти к общей версии',()=>{location.href=canonical},'cloud','Эта копия останется в браузере')
 }
 option(menu,'Скачать проект · JSON',()=>doDownload('json'),'download','Все правки и список удалённых');
 if(!common&&/^https?:/.test(location.protocol))option(menu,'Поделиться ссылкой',share,'link','Копия расстановки для коллеги');
 option(menu,'Автономный редактор · HTML',()=>doDownload('html'),'html','Открывается без интернета');
 menu.append(make('hr'));
 option(menu,'Печать плана · PDF',printPlan,'print','План и перечень на одном листе А3');
 option(menu,'Чертёж · SVG',()=>doDownload('svg'),'image');
 option(menu,'Ведомость · CSV',()=>doDownload('csv'),'table');
 menu.append(make('hr'));
 if(received)option(menu,'Вернуть полученную версию',()=>confirmAction('Открыть полученную версию?','Правки в этой вкладке можно будет вернуть через «Отменить».','Открыть',()=>replaceProject(received)),'restore');
 option(menu,'Исходная расстановка',()=>confirmAction('Вернуть исходную расстановку?','Будут возвращены все 35 предметов с исходными размерами. Перед сбросом можно сохранить текущий вариант в JSON.','Вернуть исходный план',()=>replaceProject(initial)),'reset')
});
$('open').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 const f=$('file').files[0];$('file').value='';if(!f)return;
 try{
  if(f.size>131072)throw Error('Выберите файл проекта JSON до 128 КиБ.');
  const p=fromJSON(await f.text(),initial);
  confirmAction('Открыть проект?',p.title+' · В цехе '+p.items.filter(d=>!d.removed).length+' из '+p.items.length+'. Этот вариант заменит текущий черновик. Отменить действие можно до закрытия вкладки.','Открыть проект',()=>replaceProject(p))
 }catch(e){modal('Не удалось открыть проект');para(e.message);para('Текущая расстановка сохранена без изменений. Выберите JSON, созданный в этом редакторе.')}
};
$('rename').onclick=()=>{
 modal('Название проекта');
 const field=make('input');field.maxLength=64;field.value=project.title;content.append(field);
 const apply=()=>{if(!field.value.trim())return;change(()=>project.title=field.value.trim());dialog.close()};
 option(content,'Готово',apply,'ok','','primary');field.select();field.onkeydown=e=>{if(e.key==='Enter')apply()}
};
$('help').onclick=()=>{
 modal('Как расставить оборудование');
 for(const [head,s] of [
 ['Выбор и перемещение. ','Тяните предмет за корпус или номер. Выберите предмет из списка, чтобы точно задать размеры и координаты. Двойной щелчок приближает станок. На телефоне нажмите название над моделью.'],
 ['Обзор. ','Тяните пустое поле для поворота, правую кнопку или инструмент «Рука» для сдвига. Колесо или два пальца меняют масштаб. Home показывает весь цех.'],
 ['План. ','Приблизьте предмет до появления круглых ручек. Тяните угол выделенной рамки для изменения габаритов. Утолщённая кромка — передняя сторона габарита модели. Линейка измеряет расстояние между двумя точками на полу.'],
 ['Размеры. ','Все размеры в миллиметрах. X и Y задают центр габарита. Ноль в левом углу у входа. X идёт вдоль стены с воротами, Y к окнам. Угол отсчитывается против часовой стрелки.'],
 ['Клавиши. ','Стрелки сдвигают на шаг, Alt убирает привязку, R поворачивает, Delete убирает в «Удалённые». Там нажмите на нужный предмет для возврата. Ctrl+Z отменяет, Ctrl+Y повторяет.'],
 common?['Общая версия. ','Выберите «Сохранить» → «Сохранить для всех» или нажмите Ctrl+S. Код нужен только для записи. После подтверждения все поля проекта видны по основной ссылке. Пока вы работаете, редактор сохраняет местный черновик. Найдите его через «Сохранить» → «Мои черновики».']:['Копия проекта. ','Правки в этом файле или старой ссылке сохраняются локально. Для переноса скачайте JSON и откройте его на основном сайте.'],
 ['Точность. ','Ориентировочная схема по видео. Габариты, высоты и расположение необходимо сверить на месте. Проверка учитывает только контуры на полу.']]){
  const p=make('p');p.append(make('b','',head),s);content.append(p)
 }
};
document.addEventListener('keydown',e=>{
 if(dialog.open)return;
 const key=e.code,mod=e.ctrlKey||e.metaKey;
 if(mod&&key==='KeyS'){e.preventDefault();document.activeElement?.blur();if(!moving){if(common)publishBox();else doDownload('json')}return}
 if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
 if(key==='Escape'){
  if(!menu.hidden){menu.hidden=true;return}
  if(view.busy()){view.abort();return}
  view.use('pointer');select(null);if(mobile.matches)hideSide();return
 }
 if(view.busy()||!menu.hidden)return;
 if(mod&&(key==='KeyZ'||key==='KeyY')){e.preventDefault();travel(key==='KeyZ'&&!e.shiftKey);return}
 if(mod&&key==='KeyO'){e.preventDefault();$('open').click();return}
 if(mod&&key==='KeyP'){e.preventDefault();printPlan();return}
 if(mod)return;
 if(key==='Home')view.frame(0);
 if(key==='KeyR')rotate(-1);
 if(key==='KeyV')view.use('pointer');if(key==='KeyH')view.use('hand');if(key==='KeyM')view.use('measure');
 if(key==='Equal'||key==='NumpadAdd')$('plus').click();if(key==='Minus'||key==='NumpadSubtract')$('minus').click();
 if(key==='Delete'){e.preventDefault();remove()}
 if(chosen&&!chosen.locked&&key.startsWith('Arrow')){
  e.preventDefault();const s=e.altKey?1:step()*(e.shiftKey?10:1);
  const x=chosen.x+(key==='ArrowRight'?s:key==='ArrowLeft'?-s:0),y=chosen.y+(key==='ArrowUp'?s:key==='ArrowDown'?-s:0);
  change(()=>place({x:Math.min(51000,Math.max(0,x)),y:Math.min(13000,Math.max(0,y))}));
  view.reveal(chosen)
 }
});
if(received)toast('Открыта отдельная копия. Чтобы передать правки на сайт, сохраните JSON и откройте его в общей версии.',6000);

// Main GitHub Pages URL: one public revision plus device-local drafts.
function dateLabel(when){
 const date=new Date(when);
 return date.toLocaleDateString('ru',{day:'2-digit',month:'2-digit'})+' в '+date.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})
}
function versionLabel(data){return data.savedAt?'Версия №'+data.revision+' · '+dateLabel(data.savedAt):'Исходная схема'}
function isEdited(){return toJSON(project)!==base.text}
function notice(key,msg,action,label,warn=false){
 const n=$('notice');n.hidden=!msg||hiddenNotice===key;
 if(!n.hidden){
  n.dataset.type=warn?'warn':'hint';$('noticeText').textContent=msg;
  $('noticeAction').textContent=label;$('noticeAction').onclick=action;
  $('dismiss').onclick=()=>{hiddenNotice=key;n.hidden=true}
 }
}
function syncStatus(){
 const b=$('autosave'),edited=isEdited(),flag=newest?'update'+newest.revision:'';
 const offline=!online&&!firstRead;
 let label=versionLabel(base),mode='',symbol='cloud';
 if(saving){label='Сохраняю…';mode='syncing'}
 else if(newest){label='Есть версия №'+newest.revision;mode='bad';symbol='warning'}
 else if(!localOK&&edited){label='Скачайте копию';mode='bad';symbol='warning'}
 else if(edited){label='Мой черновик';mode='dirty';symbol='edit'}
 else if(firstRead){label='Загружаю…';mode='syncing'}
 else if(offline){label='Нет связи';mode='bad';symbol='warning'}
 b.className='saveState shared '+mode;b.firstElementChild.innerHTML=icon(symbol);
 $('saved').textContent=label;b.title=label+' · Открыть сведения об общей версии';b.setAttribute('aria-label',b.title);
 b.dataset.revision=String(base.revision);
 if(!localOK&&edited)notice('lost','Не удалось записать черновик на устройство.',()=>doDownload('json'),'Скачать JSON',true);
 else if(newest)notice(flag,'Сохранена версия №'+newest.revision+'. У вас есть свои правки.',summaryBox,'Сравнить',true);
 else if(offline)notice('offline','Нет связи с общей версией. Показана местная копия.',()=>pull(true),'Обновить',true);
 else if(otherDraft&&!edited&&!firstRead)notice('stored','Есть местный черновик. На экране общая версия.',draftBox,'Черновики');
 else notice('','')
}
function setShared(data,manual=false){
 const before=chosen?.id;
 if(manual&&isEdited()){
  if(!localOK){doDownload('json');return}
  // Keep this version in the draft list when switching to the shared plan.
  draftId=currentKey()
 }
 base=data;newest=null;project=fromJSON(data.text);
 chosen=byId(before);if(!chosen||chosen.removed)chosen=null;
 state.history=[];state.future=[];localOK=true;
 otherDraft=drafts(base.text).length>0;
 refresh();syncStatus()
}
function processRead(value){
 if(newest&&value.revision<newest.revision)return;
 if(value.revision<base.revision)return;
 if(moving||view.busy()||dialog.open||!menu.hidden||/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)){
  clearTimeout(retryLater);
  retryLater=setTimeout(()=>{if(!saving&&value.revision>=base.revision)processRead(value)},650);return
 }
 const type=decision(base,toJSON(project),value);
 if(type==='adopt'){
  const before=base.revision;setShared(value);
  if(before>0)toast('Общая расстановка обновлена до версии №'+value.revision)
 }else if(type==='equal'||type==='keep'){
  newest=null;base=value;otherDraft=drafts(base.text).length>0;
  if(type==='equal')localOK=saveDraft(draftId,value.text,base)
 }else if(type==='conflict'){newest=value}
 syncStatus()
}
async function pull(manual=false){
 if(saving||checking||!common)return;
 const id=++requestId;
 checking=true;
 try{
  const {value}=await exchange();
  if(id!==requestId)return;
  cache(value);online=true;checkedAt=Date.now();firstRead=false;hiddenNotice=hiddenNotice==='offline'?'':hiddenNotice;
  processRead(value);
  if(manual)toast('На сайте · '+versionLabel(value))
 }catch{
  if(id===requestId){
   firstRead=false;online=false;
   if(manual)toast('Не удалось получить общую версию. Проверьте подключение.')
  }
 }finally{if(id===requestId){checking=false;syncStatus()}}
}
function peekChanges(remote){
 const latest=fromJSON(remote.text);
 const rows=project.items.flatMap((mine,i)=>{
  const theirs=latest.items[i];
  if(JSON.stringify(mine)===JSON.stringify(theirs))return [];
  const fields=[['removed','наличие'],['label','название'],['x','X'],['y','Y'],['a','угол'],['w','ширина'],['d','глубина'],['h','высота'],['locked','блокировка'],['verified','проверка'],['note','заметка']];
  const diff=fields.filter(([k])=>mine[k]!==theirs[k]).map(([k,field])=>field).join(', ');
  return ['№ '+mine.id+' · '+mine.label+' — '+diff]
 });
 if(project.title!==latest.title)rows.unshift('Название проекта');
 if(!rows.length)return;
 const details=make('details');details.append(make('summary','','Различия с общей версией ('+rows.length+')'));
 for(const row of rows)details.append(make('p','detail',row));content.append(details)
}
function summaryBox(){
 modal('Общая версия');
 const current=newest||base;
 content.append(make('p','infoBox',versionLabel(current)+(online?'':' · связь не подтверждена')));
 if(newest)content.append(make('p','warnBox','Пока вы работали, кто-то сохранил другую расстановку. Ваши правки остаются в черновике. Запись поверх новой версии заблокирована.'));
 else if(isEdited())para('Вы видите местный черновик. На сайте он пока не опубликован.');
 else para('По постоянной ссылке открывается последняя общая расстановка. Эта вкладка проверяет обновления каждые 30 секунд.');
 peekChanges(current);
 if(isEdited()){
  if(!newest)option(content,'Сохранить для всех',publishBox,'cloud');
  option(content,'Открыть общую версию',()=>{
   dialog.close();setShared(current,true);hiddenNotice='';
   if(localOK)toast('Общая версия открыта. Ваш вариант доступен в «Моих черновиках».');
  },'eye',localOK?'Мой черновик останется на устройстве':'Сначала скачайте резервную копию').disabled=!localOK
 }
 option(content,'Проверить обновления',()=>{dialog.close();hiddenNotice='';pull(true)},'reset');
 option(content,'Мои черновики',draftBox,'edit');
 if(isEdited())option(content,'Скачать мой вариант · JSON',()=>doDownload('json'),'download');
 if(sessionCode)option(content,'Забыть код записи',()=>{sessionCode='';dialog.close();toast('Код удалён из памяти вкладки')},'lock','','forget')
}
function draftBox(){
 modal('Мои черновики');const all=drafts(base.text);
 if(!all.length){para('Местных черновиков нет. Изменения автоматически сохраняются на этом устройстве до публикации.');return}
 para('Эти варианты видны только в данном браузере. Выбор черновика не меняет общую версию.');
 const current=toJSON(project);
 for(const d of all){
  const row=make('div','draftRow');
  const info=(d.at?dateLabel(d.at):'До подключения общей версии')+(d.revision?' · на основе №'+d.revision:'');
  const here=d.text===current;
  const b=option(row,d.project.title,()=>{
   const openIt=()=>{
    dialog.close();
    if(isEdited()&&!localOK){doDownload('json');return}
    draftId=currentKey();chosen=null;bin=false;filter=false;$('search').value='';
    state.history=[];state.future=[];project=d.project;persist();refresh();view.frame(0);
    if(mobile.matches)hideSide();
    toast('Открыт черновик. На сайте пока остаётся прежняя версия.')
   };
   if(isEdited()||d.revision!==base.revision)
    confirmAction('Открыть черновик?',info+'. При сохранении для всех этот вариант целиком заменит общую расстановку. Проверьте различия перед записью.','Открыть черновик',openIt);
   else openIt()
  },here?'check':'file',here?'Открыт сейчас':info);
  b.disabled=here;
  const dl=make('button');dl.innerHTML=icon('download');dl.title='Скачать JSON';dl.setAttribute('aria-label',dl.title);
  dl.onclick=()=>download(filename('json'),'application/json',d.text);row.append(dl);content.append(row)
 }
 if(isEdited())option(content,'Вернуться к общей версии',summaryBox,'cloud')
}
function publishBox(){
 if(saving||moving)return;
 if(newest){summaryBox();return}
 if(firstRead){
  modal('Подключение к сайту');para('Загружаем общую версию. Через несколько секунд повторите сохранение.');return
 }
 if(!isEdited()&&online){
  modal('Все изменения уже на сайте');para(versionLabel(base)+'. Вы видите сохранённую расстановку.');
  option(content,'Проверить обновления',()=>{dialog.close();pull(true)},'reset');
  option(content,'Постоянная ссылка',share,'link');return
 }
 modal('Сохранить для всех');
 content.append(make('p','infoBox',versionLabel(base)+(isEdited()?' · '+changes(project,base):'')));
 peekChanges(base);
 content.append(make('p','warnBox','Всем по ссылке будут видны расстановка, размеры, заметки и список удалённых предметов.'));
 if(problems.size)para('Предметы с предупреждениями — '+problems.size+'. Проверьте их с помощью кнопки под списком оборудования.');
 const label=make('label','codeLabel','Код записи'),field=make('input');
 field.id='writeCode';field.type='password';field.autocomplete='off';field.spellcheck=false;field.maxLength=60;
 field.placeholder='Введите код';label.append(field);content.append(label);
 const remember=make('label','remember');const box=make('input');box.type='checkbox';box.checked=true;
 remember.append(box,'Запомнить до перезагрузки вкладки');content.append(remember);
 if(sessionCode){label.hidden=true;remember.hidden=true;para('Код записи действует в этой вкладке.')}
 const error=make('p','alert');error.hidden=true;error.setAttribute('role','alert');content.append(error);
 const fail=msg=>{error.textContent=msg;error.hidden=false};
 const sent=toJSON(project),revision=base.revision;
 const submit=option(content,'Сохранить для всех',async()=>{
  if(saving)return;
  const auth=sessionCode||field.value.trim();
  if(!auth){fail('Введите код записи.');field.focus();return}
  if(newest||revision!==base.revision||sent!==toJSON(project)){summaryBox();return}
  saving=true;checking=false;requestId++;clearTimeout(retryLater);syncStatus();
  const rememberCode=box.checked;field.disabled=true;$('exit').disabled=true;submit.disabled=true;submit.textContent='Сохраняю…';error.hidden=true;
  try{
   const ans=await exchange({revision,code:auth,project:JSON.parse(sent)});
   if(ans.error==='code'){
    sessionCode='';label.hidden=false;remember.hidden=false;field.value='';
    fail('Неверный код записи. Расстановка на сайте не изменилась.');return
   }
   if(ans.error){fail('Сервер не принял данные проекта. Сохраните резервную копию JSON.');return}
   const r=ans.value;
   cache(r);online=true;firstRead=false;checkedAt=Date.now();
   if(ans.conflict&&r.text!==sent){newest=r;hiddenNotice='';summaryBox();return}
   if(r.text!==sent||r.revision<base.revision)throw Error('save');
   sessionCode=rememberCode?auth:'';base=r;newest=null;
   localOK=saveDraft(draftId,toJSON(project),base);
   otherDraft=drafts(base.text).length>0;hiddenNotice='stored';
   field.value='';dialog.close();toast('Сохранено для всех · '+versionLabel(r),4800);
  }catch{
   online=false;fail('Сохранение не подтверждено. Проверьте связь и повторите попытку. Местные правки остались в редакторе.')
  }finally{
   saving=false;field.disabled=false;$('exit').disabled=false;submit.disabled=false;submit.textContent='Сохранить для всех';syncStatus();
   if(!sessionCode&&dialog.open&&field.isConnected)field.focus()
  }
 },'cloud','','primary');submit.id='publishNow';
 field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}};
 if(!sessionCode)field.focus();else submit.focus()
}
if(common){
 dialog.oncancel=e=>{if(saving)e.preventDefault()};
 const clickOutside=dialog.onclick;dialog.onclick=e=>{if(!saving)clickOutside(e)};
 dialog.addEventListener('close',()=>{const field=$('writeCode');if(field)field.value=''});
 const adapt=()=>document.documentElement.style.setProperty('--drawerTop',panel.getBoundingClientRect().top+'px');
 new ResizeObserver(adapt).observe(panel);adapt();
 $('autosave').onclick=summaryBox;
 syncStatus();pull();
 const readOnReturn=()=>{if(!document.hidden&&Date.now()-checkedAt>3500)pull()};
 window.addEventListener('online',readOnReturn);
 window.addEventListener('focus',readOnReturn);
 window.addEventListener('pageshow',readOnReturn);
 document.addEventListener('visibilitychange',readOnReturn);
 setInterval(()=>{if(!document.hidden)pull()},30000)
}
