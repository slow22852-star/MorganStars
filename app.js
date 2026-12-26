const DAY=86400000;
const API_BASE=(window.MORGENSTARS_API_BASE||"").replace(/\/+$/,"");
const tg=window.Telegram?.WebApp;
const $=id=>document.getElementById(id);
let balance=0,rouletteAt=0,treeAt=0,spinning=false,rotation=0,raf=0,spinStarted=0,taskBusy=false;
const left=t=>Math.max(0,DAY-(Date.now()-t));
const clock=n=>[Math.floor(n/36e5),Math.floor(n%36e5/6e4),Math.floor(n%6e4/1e3)].map(x=>String(x).padStart(2,"0")).join(":");
let toastTimer;
function toast(s){const e=$("toast");e.textContent=s;e.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove("show"),2800)}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function api(path,method="GET",body){
 if(!API_BASE||!tg?.initData)throw new Error("Открой Mini App через Telegram-бота.");
 const res=await fetch(API_BASE+path,{method,headers:{Authorization:"tma "+tg.initData,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
 let data={};try{data=await res.json()}catch{}
 if(!res.ok)throw new Error(typeof data.detail==="string"?data.detail:"Ошибка сервера ("+res.status+")");
 return data;
}
function render(){
 $("balance").innerHTML=balance.toFixed(2).replace(/\.00$/,'')+' <em>MS</em>';
 const r=left(rouletteAt),t=left(treeAt);
 $("rouletteButton").disabled=!!r||spinning;
 $("rouletteButton").textContent=spinning?"Начисляем…":r?"Бонус уже получен":"Получить +0,2 MS →";
 $("rouletteStatus").innerHTML=r?'<i></i> ЗАВЕРШЕНО':'<i></i> ДОСТУПНО';
 $("rouletteTimer").textContent=r?"Следующий бонус через "+clock(r):"Бонус доступен прямо сейчас.";
 $("treeButton").disabled=!!t;
 $("treeButton").textContent=t?"Подарок открыт ✓":"Открыть подарок →";
 $("treeStatus").innerHTML=t?'<i></i> ОТКРЫТО':'<i></i> ДОСТУПНО';
 $("treeTimer").textContent=t?"Следующий подарок через "+clock(t):"Один подарок каждые 24 часа.";
}
function apply(data){
 balance=Number(data.balance)||0;rouletteAt=(Number(data.roulette_at)||0)*1000;treeAt=(Number(data.tree_at)||0)*1000;
 const name=data.user?.name||tg?.initDataUnsafe?.user?.first_name||"Пользователь";
 const p=document.querySelector(".profile");
 if(p)p.innerHTML='<span class="avatar">'+esc(name.slice(0,1).toUpperCase())+'</span><span>'+esc(name)+'</span><i></i>';
 render();
}
async function refresh(){apply(await api("/api/me"))}
function taskStatus(text){const e=document.querySelector("#tasks .status");if(e)e.innerHTML='<i></i> '+text}
function showTask(task){
 const host=$("taskContent");
 if(!task){host.innerHTML='<div class="empty-tasks"><b>Сейчас заданий нет</b><p>Партнёрские сети проверены. Загляни позже — новые предложения появятся здесь.</p><button class="main-button" id="refreshTasks">Обновить задания ↻</button></div>';$("refreshTasks").onclick=loadTask;taskStatus("НЕТ ЗАДАНИЙ");return}
 taskStatus(String(task.provider||"СЕТЬ").toUpperCase());
 host.innerHTML='<article class="task-card app-task-card"><div class="task-icon purple"><img src="assets/task.svg" alt=""></div><div class="task-info"><small>'+esc(String(task.provider||"ПАРТНЁР").toUpperCase())+' · НАГРАДА '+Number(task.reward||0).toFixed(2)+' MS</small><b>'+esc(task.title||"Партнёрское задание")+'</b><p>Открой задание, выполни условия и вернись сюда для проверки.</p><div class="task-actions"><a class="task-open" id="taskOpen" href="'+esc(task.link||"#")+'" target="_blank" rel="noopener">Открыть задание ↗</a><button id="taskCheck">Проверить</button><button id="taskSkip" class="task-skip">Пропустить</button></div></div></article>';
 $("taskCheck").onclick=()=>taskAction("check",task);$("taskSkip").onclick=()=>taskAction("skip",task);
}
async function loadTask(){
 if(taskBusy)return;taskBusy=true;taskStatus("ПОИСК ЗАДАНИЯ");$("taskContent").innerHTML='<div class="empty-tasks">Ищем доступное задание в партнёрских сетях…</div>';
 try{const d=await api("/api/tasks/next");balance=Number(d.balance)||balance;showTask(d.task)}
 catch(e){taskStatus("ОШИБКА");$("taskContent").innerHTML='<div class="empty-tasks">'+esc(e.message)+'<button class="main-button" id="retryTasks">Повторить ↻</button></div>';$("retryTasks").onclick=loadTask}
 finally{taskBusy=false}
}
async function taskAction(action,task){
 if(taskBusy)return;taskBusy=true;$("taskCheck").disabled=true;$("taskSkip").disabled=true;
 try{
  const d=await api('/api/tasks/'+action,'POST',{provider:task.provider,id:task.id});
  if(d.pending){toast(d.message||"Выполнение принято, ожидает проверки.");await refresh();showTask(null)}
  else{balance=Number(d.balance)||balance;showTask(d.task);await refresh();toast(action==="check"?"Статус задания обновлён":"Задание пропущено")}
 }catch(e){toast(e.message);$("taskCheck").disabled=false;$("taskSkip").disabled=false}
 finally{taskBusy=false}
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab,.panel").forEach(x=>x.classList.remove("active"));b.classList.add("active");$(b.dataset.tab).classList.add("active")}));
function spinFrame(now){if(!spinning)return;const p=Math.min((now-spinStarted)/4600,1),e=1-Math.pow(1-p,3);rotation=e*1800;$("rouletteWheel").style.transform="rotate("+rotation+"deg)";if(p<1)raf=requestAnimationFrame(spinFrame);else claim("roulette")}
async function claim(type){
 spinning=false;cancelAnimationFrame(raf);const button=type==="roulette"?$("rouletteButton"):$("treeButton");button.disabled=true;
 try{
  const d=await api('/api/claim/'+type,'POST');balance=Number(d.balance)||balance;rouletteAt=(Number(d.roulette_at)||rouletteAt/1000)*1000;treeAt=(Number(d.tree_at)||treeAt/1000)*1000;
  if(type==="roulette"){$("rouletteTitle").textContent="Бонус начислен";$("rouletteDescription").textContent="На основной баланс зачислено 0,2 MS.";$("rouletteResult").textContent="+0,2 MS";$("rouletteResult").hidden=false}
  else{$("treeTitle").textContent="Подарок открыт!";$("treeDesc").textContent="На основной баланс зачислено 0,2 MS."}
  render();toast("Начислено +0,2 MS");
 }catch(e){toast(e.message);await refresh().catch(()=>{})}
}
$("rouletteButton").addEventListener("click",()=>{if(spinning||left(rouletteAt))return;spinning=true;spinStarted=performance.now();$("rouletteResult").hidden=true;$("rouletteTitle").textContent="Начисляем ежедневный бонус";$("rouletteDescription").textContent="Анимация скоро завершится.";render();raf=requestAnimationFrame(spinFrame)});
$("treeButton").addEventListener("click",()=>{if(left(treeAt))return;claim("tree")});
async function init(){
 try{tg?.ready();tg?.expand();await refresh();await loadTask();document.querySelector(".note").textContent="Задания, проверка и начисления работают внутри Mini App. Баланс общий с Telegram-ботом."}
 catch(e){taskStatus("НЕТ СВЯЗИ");$("balance").innerHTML='— <em>MS</em>';$("taskContent").innerHTML='<div class="empty-tasks">'+esc(e.message)+'</div>';toast(e.message)}
}
init();setInterval(()=>{if(!spinning)render()},1000);
