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
 previousFocus=anchor;menu.replaceChildren();render();menu.hidden=false;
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
window.addEventListener('storage',e=>{if(e.key===storeKey&&e.newValue!==lastStored){
 conflict=true;status(false);toast('Открыта другая копия. Чтобы не потерять правки, сохраните файл.',6500)
}});
window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#m='))location.reload()});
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
 option(menu,'Скачать проект · JSON',()=>doDownload('json'),'download','Все правки и список удалённых');
 if(/^https?:/.test(location.protocol))option(menu,'Поделиться ссылкой',share,'link','Копия расстановки для коллеги');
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
 ['Передача правок. ','Браузер хранит местный черновик. Сохраните JSON и отправьте его коллеге. Он сможет открыть файл в редакторе. Ссылка на вариант содержит снимок данных, включая заметки.'],
 ['Точность. ','Ориентировочная схема по видео. Габариты, высоты и расположение необходимо сверить на месте. Проверка учитывает только контуры на полу.']]){
  const p=make('p');p.append(make('b','',head),s);content.append(p)
 }
};
document.addEventListener('keydown',e=>{
 if(dialog.open)return;
 const key=e.code,mod=e.ctrlKey||e.metaKey;
 if(mod&&key==='KeyS'){e.preventDefault();document.activeElement?.blur();if(!moving)doDownload('json');return}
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
if(received)toast('Открыта отдельная копия проекта. Основной черновик сохранён отдельно.',5600);
