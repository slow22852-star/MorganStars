const KEY="morgenstars-demo-v4",DAY=86400000;
const API_BASE=(window.MORGENSTARS_API_BASE||"").replace(/\/+$/,"");
const tg=window.Telegram?.WebApp;
const serverMode=!!(API_BASE&&tg?.initData);
const defaults={balance:0,rouletteAt:0,treeAt:0,done:[]};
let state;try{state={...defaults,...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{state={...defaults}}
const $=id=>document.getElementById(id);
let toastTimer=null,raf=0,spinning=false,rotation=0,spinStarted=0,spinDuration=5200,spinStartRotation=0,serverUser=null;
const DAILY_REWARD=1;
const left=t=>Math.max(0,DAY-(Date.now()-t));
const clock=n=>[Math.floor(n/36e5),Math.floor(n%36e5/6e4),Math.floor(n%6e4/1e3)].map(x=>String(x).padStart(2,"0")).join(":");
function toast(s){const e=$("toast");e.textContent=s;e.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove("show"),2600)}
function save(){localStorage.setItem(KEY,JSON.stringify(state));render()}
function setStatus(text){const e=document.querySelector("#tasks .status");if(e)e.innerHTML='<i></i> '+text}
function render(){
 $("balance").innerHTML=state.balance+' <em>MS</em>';
 if(serverMode){
  const r=left(state.rouletteAt),t=left(state.treeAt);
  $("rouletteButton").disabled=!!r||spinning;
  $("rouletteButton").textContent=spinning?"Проверяем бонус…":r?"Бонус уже получен":"Получить +1 MS →";
  $("rouletteStatus").innerHTML=r?'<i></i> ЗАВЕРШЕНО':'<i></i> ДОСТУПНО';
  $("rouletteTimer").textContent=r?"Следующая попытка через "+clock(r):"Попытка доступна прямо сейчас.";
  $("treeButton").disabled=!!t;
  $("treeButton").innerHTML=t?"Подарок открыт ✓":"Открыть подарок →";
  $("treeStatus").innerHTML=t?'<i></i> ОТКРЫТО':'<i></i> ДОСТУПНО';
  $("treeTimer").textContent=t?"Следующий подарок через "+clock(t):"Один подарок каждые 24 часа.";
 }else{
  const r=left(state.rouletteAt),t=left(state.treeAt);
  $("rouletteButton").disabled=!!r&&!spinning;
  $("rouletteButton").textContent=spinning?"Бонус начисляется…":r?"Бонус получен":"Получить +1 MS →";
  $("rouletteStatus").innerHTML=r?'<i></i> ЗАВЕРШЕНО':'<i></i> ДОСТУПНО';
  $("rouletteTimer").textContent=r?"Следующая попытка через "+clock(r):"Попытка доступна прямо сейчас.";
  $("treeButton").disabled=!!t;
  $("treeButton").innerHTML=t?"Подарок открыт ✓":"Открыть подарок →";
  $("treeStatus").innerHTML=t?'<i></i> ОТКРЫТО':'<i></i> ДОСТУПНО';
  $("treeTimer").textContent=t?"Следующий подарок через "+clock(t):"Один подарок каждые 24 часа.";
 }
}
async function api(path,method="GET"){
 const res=await fetch(API_BASE+path,{method,headers:{Authorization:"tma "+tg.initData,"Content-Type":"application/json"}});
 let data={};try{data=await res.json()}catch{}
 if(!res.ok){const detail=data.detail;throw new Error(typeof detail==="string"?detail:detail?.message||"Ошибка сервера ("+res.status+")")}
 return data;
}
function applyServer(data){
 state.balance=Number(data.balance)||0;
 state.rouletteAt=(Number(data.roulette_at)||0)*1000;
 state.treeAt=(Number(data.tree_at)||0)*1000;
 $("balance").innerHTML=state.balance+' <em>MS</em>';
 const name=data.user?.name||tg?.initDataUnsafe?.user?.first_name||"Пользователь";
 const profile=document.querySelector(".profile");
 if(profile)profile.innerHTML='<span class="avatar">'+name.slice(0,1).toUpperCase()+'</span><span>'+escapeHtml(name)+'</span><i></i>';
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function loadServer(){
 tg.ready();tg.expand();
 setStatus("СЕРВЕР");
 document.querySelector(".note").textContent="Баланс и ежедневные начисления синхронизируются с сервером MorgenStars. Задания появятся после подключения серверной проверки.";
 document.querySelectorAll("[data-task]").forEach(b=>{b.disabled=true;b.textContent="Скоро"});
 try{applyServer(await api("/api/me"));render()}
 catch(e){setStatus("НЕТ СВЯЗИ");$("balance").innerHTML='— <em>MS</em>';toast("Не удалось подключиться: "+e.message)}
}
const partnerTasksButton=$("openPartnerTasks");
if(partnerTasksButton) partnerTasksButton.addEventListener("click",()=>{
 const url="https://t.me/MorgenSternStarsBot?start=tasks";
 if(tg?.openTelegramLink) tg.openTelegramLink(url);
 else window.location.href=url;
});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab,.panel").forEach(x=>x.classList.remove("active"));b.classList.add("active");$(b.dataset.tab).classList.add("active")}));
function spinFrame(now){
 if(!spinning)return;
 const p=Math.min((now-spinStarted)/spinDuration,1),eased=1-Math.pow(1-p,3);
 rotation=spinStartRotation+eased*1800;
 $("rouletteWheel").style.transform="rotate("+rotation+"deg)";
 if(p<1)raf=requestAnimationFrame(spinFrame);else finishSpin();
}
async function finishSpin(){
 if(!spinning)return;
 spinning=false;cancelAnimationFrame(raf);
 if(serverMode){
  try{
   const data=await api("/api/claim/roulette","POST");
   state.balance=data.balance;state.rouletteAt=Date.now();
   $("rouletteTitle").textContent="Готово!";
   $("rouletteDescription").textContent="Фиксированный ежедневный бонус начислен на общий баланс MorgenStars.";
   $("rouletteResult").textContent="+1 MS";$("rouletteResult").hidden=false;
   render();toast("На основной счёт начислено +1 MS");
  }catch(e){$("rouletteTitle").textContent="Попытка не засчитана";$("rouletteDescription").textContent=e.message;toast(e.message);try{applyServer(await api("/api/me"));render()}catch{}}
 }else{
  state.rouletteAt=Date.now();state.balance+=DAILY_REWARD;
  $("rouletteTitle").textContent="Готово!";
  $("rouletteDescription").textContent="Демо-бонус начислен только в этом браузере.";
  $("rouletteResult").textContent="+1 Morgen Point";$("rouletteResult").hidden=false;
  save();toast("Демо: начислено +1 MS");
 }
}
function startSpin(){
 if(spinning)return;
 if(serverMode&&left(state.rouletteAt)){toast("Сегодняшний бонус уже получен");return}
 if(!serverMode&&left(state.rouletteAt))return;
 spinning=true;spinStarted=performance.now();spinStartRotation=rotation;
 $("rouletteResult").hidden=true;$("rouletteTitle").textContent="Бонус начисляется";
 $("rouletteDescription").textContent="Анимация завершится автоматически.";
 render();raf=requestAnimationFrame(spinFrame);
}
$("rouletteButton").addEventListener("click",startSpin);
$("treeButton").addEventListener("click",async()=>{
 if(serverMode){
  if(left(state.treeAt))return;
  $("treeButton").disabled=true;
  try{
   const data=await api("/api/claim/tree","POST");
   state.balance=data.balance;state.treeAt=Date.now();
   $("treeTitle").textContent="Подарок открыт!";
   $("treeDesc").textContent="Фиксированные +5 Morgen Points зачислены на общий баланс.";
   render();toast("На основной счёт начислено +5 MS");
  }catch(e){toast(e.message);try{applyServer(await api("/api/me"));render()}catch{}}
 }else{
  if(left(state.treeAt))return;
  state.treeAt=Date.now();state.balance+=5;
  $("treeTitle").textContent="Подарок открыт!";
  $("treeDesc").textContent="Демо-бонус +5 Morgen Points сохранён в этом браузере.";
  save();toast("Демо: подарок открыт +5 MS");
 }
});
const rewardsByTask={channel:20,visit:15,checkin:5};
document.querySelectorAll("[data-task]").forEach(b=>{
 const id=b.dataset.task;
 if(!serverMode&&state.done.includes(id)){b.textContent="Готово";b.disabled=true}
 b.addEventListener("click",()=>{
  if(serverMode){toast("Реальная проверка задания ещё не подключена");return}
  if(state.done.includes(id))return;
  state.done.push(id);state.balance+=rewardsByTask[id];b.textContent="Готово";b.disabled=true;save();toast("Демо: начислено "+rewardsByTask[id]+" MS");
 });
});
if(serverMode)loadServer();else render();
setInterval(()=>{if(!serverMode)render()},1000);
