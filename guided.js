'use strict';
/* My House Gym — Modo guiado: secuencia completa de la rutina con voz,
   ritmo por repetición, descansos contados y música propia.
   Sin música comercial en código: solo archivos del usuario (IndexedDB)
   o enlace a su lista de Spotify/YouTube. */
(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const G=()=>window.__gym;
const NUM=['cero','una','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte'];
const numWord=n=>NUM[n]||String(n);
const mmss=s=>Math.floor(s/60)+':'+String(Math.ceil(s%60)).padStart(2,'0');

/* ---------- Preferencias ---------- */
const prefs={
 get(){try{return Object.assign({up:2,down:3,rest:90,voice:true,music:true},JSON.parse(localStorage.getItem('myhousegym_guided_prefs')||'{}'))}catch(e){return{up:2,down:3,rest:90,voice:true,music:true}}},
 set(p){try{localStorage.setItem('myhousegym_guided_prefs',JSON.stringify(p))}catch(e){}}
};

/* ---------- Voz y pitidos ---------- */
let audioCtx=null;
function beep(freq=880,dur=.18,vol=.18){
 try{
  audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended')audioCtx.resume();
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.connect(g);g.connect(audioCtx.destination);o.frequency.value=freq;g.gain.value=vol;
  o.start();o.stop(audioCtx.currentTime+dur);
 }catch(e){}
}
function speak(text,opts={}){
 const p=state.prefs;
 if(!p.voice||!('speechSynthesis' in window)){if(!opts.noBeep)beep(opts.freq||880);return}
 try{
  if(opts.interrupt)speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  u.lang='es-ES';u.rate=opts.rate||1;
  const v=speechSynthesis.getVoices().find(v=>/^es/i.test(v.lang));
  if(v)u.voice=v;
  u.onstart=()=>Music.duck(true);
  u.onend=u.onerror=()=>Music.duck(false);
  speechSynthesis.speak(u);
 }catch(e){beep()}
}
function vibrate(pat){if(navigator.vibrate)try{navigator.vibrate(pat)}catch(e){}}

/* ---------- Música propia en IndexedDB ---------- */
const Music={
 db:null,tracks:[],idx:0,audio:null,muted:false,ducked:false,playing:false,
 open(){return new Promise((res,rej)=>{
  if(this.db)return res(this.db);
  const r=indexedDB.open('myhousegym-music',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('tracks',{keyPath:'id',autoIncrement:true});
  r.onsuccess=()=>{this.db=r.result;res(this.db)};
  r.onerror=()=>rej(r.error);
 })},
 async load(){
  try{
   const db=await this.open();
   this.tracks=await new Promise((res,rej)=>{
    const q=db.transaction('tracks').objectStore('tracks').getAll();
    q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error);
   });
  }catch(e){this.tracks=[]}
  return this.tracks;
 },
 async add(files){
  const db=await this.open();
  for(const f of files){
   await new Promise((res,rej)=>{
    const q=db.transaction('tracks','readwrite').objectStore('tracks').add({name:f.name,blob:f,added:Date.now()});
    q.onsuccess=res;q.onerror=()=>rej(q.error);
   });
  }
  await this.load();this.renderList();
 },
 async remove(id){
  const db=await this.open();
  await new Promise((res,rej)=>{
   const q=db.transaction('tracks','readwrite').objectStore('tracks').delete(id);
   q.onsuccess=res;q.onerror=()=>rej(q.error);
  });
  await this.load();this.renderList();
 },
 ensureAudio(){
  if(!this.audio){
   this.audio=new Audio();this.audio.volume=.8;this.audio.preload='auto';
   this.audio.onended=()=>this.next();
  }
  return this.audio;
 },
 async play(){
  if(!state.prefs.music||this.muted)return;
  if(!this.tracks.length)await this.load();
  if(!this.tracks.length)return;
  const a=this.ensureAudio();
  if(!a.src)this.setTrack(this.idx);
  a.volume=this.ducked?.22:.8;
  try{await a.play();this.playing=true}catch(e){/* el navegador exige gesto: el botón Empezar lo es */}
 },
 setTrack(i){
  if(!this.tracks.length)return;
  this.idx=((i%this.tracks.length)+this.tracks.length)%this.tracks.length;
  const a=this.ensureAudio();
  if(a.dataset.url)URL.revokeObjectURL(a.dataset.url);
  const url=URL.createObjectURL(this.tracks[this.idx].blob);
  a.dataset.url=url;a.src=url;
 },
 next(){if(this.tracks.length){this.setTrack(this.idx+1);this.play()}},
 pause(){if(this.audio)this.audio.pause();this.playing=false},
 duck(on){
  this.ducked=on;
  if(this.audio&&this.playing)this.audio.volume=on?.22:.8;
 },
 toggleMute(){
  this.muted=!this.muted;
  if(this.muted)this.pause();else this.play();
  return this.muted;
 },
 renderList(){
  const box=$('#music-list');if(!box)return;
  box.innerHTML=this.tracks.length
   ?this.tracks.map(t=>`<p class="music-track">🎵 ${esc(t.name)} <button class="btn danger" data-music-del="${t.id}">Quitar</button></p>`).join('')
   :'<p class="hint">Todavía no hay música guardada en este dispositivo.</p>';
  box.querySelectorAll('[data-music-del]').forEach(b=>b.onclick=()=>this.remove(+b.dataset.musicDel));
 }
};

/* ---------- Estado del guiado ---------- */
let state=null, wakeLock=null;
async function keepAwake(on){
 try{
  if(on&&'wakeLock' in navigator&&!wakeLock){
   wakeLock=await navigator.wakeLock.request('screen');
   wakeLock.addEventListener('release',()=>{wakeLock=null});
  }else if(!on&&wakeLock){await wakeLock.release();wakeLock=null}
 }catch(e){}
}
document.addEventListener('visibilitychange',()=>{if(state&&!['setup','summary','loading','plan'].includes(state.phase)&&!document.hidden)keepAwake(true)});

function targetReps(ex){
 const last=G().lastFor(ex.id);
 if(last&&last.sets.length){
  const reps=last.sets.map(s=>+s.reps||0).filter(Boolean);
  if(reps.length)return Math.max(...reps);
 }
 const m=String(ex.reps).match(/(\d+)\s*-\s*(\d+)/);
 return m?Math.round((+m[1]+ +m[2])/2):(parseInt(ex.reps)||12);
}
function suggestedWeight(ex){
 const last=G().lastFor(ex.id);
 if(last&&last.sets.length){
  const w=Math.max(...last.sets.map(s=>+s.weight||0));
  if(w)return w;
 }
 return '';
}
function buildWorkout(routine,plan){
 return{routineId:routine.id,routineName:routine.nombre,date:new Date().toISOString(),
  items:routine.ejercicios.map((id,i)=>{
   const ex=G().byId(id),pl=plan&&plan[i];
   if(pl)return{exerciseId:id,sets:Array.from({length:pl.series},()=>({weight:pl.peso,reps:pl.repeticiones,done:false}))};
   return{exerciseId:id,sets:Array.from({length:ex?.series||3},()=>({weight:suggestedWeight(ex),reps:targetReps(ex),done:false}))};
  })};
}
function saveGuidedDraft(){
 if(!state)return;
 try{
  localStorage.setItem('myhousegym_guided_draft',JSON.stringify({routineId:state.routine.id,exIdx:state.exIdx,setIdx:state.setIdx,workout:state.workout,plan:state.plan,aiMessage:state.aiMessage,organizedBy:state.organizedBy}));
  G().setWorkout(state.workout); /* el borrador general también, para «seguir entreno» */
 }catch(e){}
}

function open(routineId){
 const routine=G().allRoutines().find(r=>r.id===routineId);
 if(!routine)return;
 if(!routine.ejercicios.length){alert('Esta rutina no tiene ejercicios todavía. Edítala y añade alguno.');return}
 let workout=buildWorkout(routine),exIdx=0,setIdx=0,draftPlan=null,draftMsg='',draftBy='';
 try{
  const d=JSON.parse(localStorage.getItem('myhousegym_guided_draft')||'null');
  if(d&&d.routineId===routineId&&d.workout&&confirm('Tienes este entreno guiado sin terminar. ¿Seguir donde lo dejaste?')){
   workout=d.workout;exIdx=Math.min(d.exIdx||0,workout.items.length-1);setIdx=d.setIdx||0;draftPlan=d.plan||null;draftMsg=d.aiMessage||'';draftBy=d.organizedBy||'';
  }
 }catch(e){}
 state={routine,workout,exIdx,setIdx,phase:'setup',plan:draftPlan,aiMessage:draftMsg,organizedBy:draftBy,token:null,prefs:prefs.get(),paused:false,
        rep:0,repPhase:'up',endsAt:0,remaining:0,raf:0,lastAnnounced:-1};
 render();
 $('#guided').classList.remove('hidden');
 document.body.classList.add('guided-open');
}
function close(){
 stopTimers();
 if('speechSynthesis' in window)speechSynthesis.cancel();
 Music.pause();keepAwake(false);
 $('#guided').classList.add('hidden');
 document.body.classList.remove('guided-open');
 state=null;
 if(G())G().renderResume();
}
function stopTimers(){if(state&&state.raf)cancelAnimationFrame(state.raf);if(state)state.raf=0}

function curItem(){return state.workout.items[state.exIdx]}
function curEx(){return G().byId(curItem().exerciseId)}
function curSet(){return curItem().sets[state.setIdx]}
function curPlan(){
 const pl=state.plan&&state.plan[state.exIdx];
 if(pl)return{up:pl.ritmoSubida,down:pl.ritmoBajada,rest:pl.descansoSegundos};
 return{up:state.prefs.up,down:state.prefs.down,rest:state.prefs.rest};
}
function restLabel(sec){return sec>=60?(sec/60).toString().replace('.',',')+' min':sec+' s'}
function nextInfo(){
 if(state.setIdx+1<curItem().sets.length)return{ex:curEx(),set:state.setIdx+2,same:true};
 if(state.exIdx+1<state.workout.items.length){
  const ex=G().byId(state.workout.items[state.exIdx+1].exerciseId);
  return{ex,set:1,same:false};
 }
 return null;
}
function animHtml(ex,big){
 if(!ex||!ex.img1)return '<div class="guided-noimg">🏋</div>';
 return `<figure class="anim guided-anim"><div class="anim-box"><img class="pose pose-a" src="${esc(ex.img1)}" alt="Posición inicial de ${esc(ex.nombre)}">${ex.img2?`<img class="pose pose-b" src="${esc(ex.img2)}" alt="Posición final de ${esc(ex.nombre)}">`:''}</div><figcaption><a href="https://repdb.co" target="_blank" rel="noopener nofollow">Exercise data by RepDB (repdb.co)</a></figcaption></figure>`;
}

/* ---------- Pantallas ---------- */
function render(){
 const box=$('#guided');if(!state)return;
 if(state.phase==='loading')return renderLoading(box);
 if(state.phase==='plan')return renderPlan(box);
 if(state.phase==='setup')return renderSetup(box);
 if(state.phase==='summary')return renderSummary(box);
 renderStage(box);
}
function renderSetup(box){
 const p=state.prefs,ex=curEx(),set=curSet();
 const link=localStorage.getItem('myhousegym_music_link')||'';
 box.innerHTML=`<div class="guided-inner">
  <p class="guided-kicker">Entreno guiado</p>
  <h2>${esc(state.routine.nombre)}</h2>
  <p class="hint">${state.workout.items.length} ejercicios. La aplicación cuenta repeticiones y descansos por ti.</p>
  ${animHtml(ex)}
  <p class="guided-first">Primero: <strong>${esc(ex.nombre)}</strong> · ${curItem().sets.length} series × ${set.reps} repeticiones${set.weight?` · ${set.weight} kg`:''}</p>
  <div class="guided-settings">
   <label>Ritmo subida <select id="g-up">${[1,2,3,4].map(n=>`<option value="${n}" ${p.up===n?'selected':''}>${n} s</option>`).join('')}</select></label>
   <label>Ritmo bajada <select id="g-down">${[1,2,3,4,5].map(n=>`<option value="${n}" ${p.down===n?'selected':''}>${n} s</option>`).join('')}</select></label>
   <label>Descanso entre series <select id="g-rest">${[60,90,120,180].map(n=>`<option value="${n}" ${p.rest===n?'selected':''}>${n/60} min</option>`).join('')}</select></label>
   <label class="guided-check"><input type="checkbox" id="g-voice" ${p.voice?'checked':''}> Voz que cuenta y avisa</label>
   <label class="guided-check"><input type="checkbox" id="g-music" ${p.music?'checked':''}> Música de mis archivos</label>
  </div>
  <p class="hint" id="g-music-note"></p>
  <button class="btn primary big" id="g-start">▶ Empezar</button>
  ${link?`<button class="btn big" id="g-open-link">🎵 Abrir mi lista de música</button>`:''}
  <button class="btn big" id="g-close">Salir</button>
 </div>`;
 Music.load().then(()=>{const n=$('#g-music-note');if(n)n.textContent=Music.tracks.length?`Música lista: ${Music.tracks.length} canción(es) en este dispositivo.`:'Sin música guardada: puedes añadirla en Datos → Música para entrenar, o poner tu Spotify de fondo.'});
 $('#g-start').onclick=()=>{
  state.prefs={up:+$('#g-up').value,down:+$('#g-down').value,rest:+$('#g-rest').value,voice:$('#g-voice').checked,music:$('#g-music').checked};
  prefs.set(state.prefs);
  keepAwake(true);Music.play();
  startReady(true);
 };
 const ol=$('#g-open-link');if(ol)ol.onclick=()=>window.open(link,'_blank','noopener');
 $('#g-close').onclick=close;
}
function renderStage(box){
 const ex=curEx(),set=curSet(),p=curPlan();
 const totalSets=curItem().sets.length;
 box.innerHTML=`<div class="guided-inner">
  <p class="guided-kicker">${esc(state.routine.nombre)} · Ejercicio ${state.exIdx+1} de ${state.workout.items.length}</p>
  <div id="g-stage"></div>
  <div class="guided-weight">
   <label>Peso kg <input id="g-weight" type="number" step="0.5" min="0" value="${esc(set.weight)}"></label>
   <label>Repeticiones <input id="g-reps" type="number" step="1" min="1" value="${esc(set.reps)}"></label>
  </div>
  <div class="guided-controls">
   <button class="btn big" id="g-pause">⏸ Pausa</button>
   <button class="btn big" id="g-skip">Saltar serie ⏭</button>
   <button class="btn big" id="g-mute">${Music.muted?'🔇 Música':'🎵 Música'}</button>
   <button class="btn danger big" id="g-finish">Terminar</button>
  </div>
  <p class="hint">Ritmo ${p.up} s subiendo · ${p.down} s bajando · Descanso ${restLabel(p.rest)} · Serie ${state.setIdx+1} de ${totalSets}</p>
 </div>`;
 $('#g-weight').oninput=e=>{curSet().weight=e.target.value;saveGuidedDraft()};
 $('#g-reps').oninput=e=>{curSet().reps=Math.max(1,+e.target.value||1);saveGuidedDraft();paintStage()};
 $('#g-pause').onclick=togglePause;
 $('#g-skip').onclick=()=>endSet(true);
 $('#g-mute').onclick=e=>{const m=Music.toggleMute();e.target.textContent=m?'🔇 Música':'🎵 Música'};
 $('#g-finish').onclick=()=>{if(confirm('¿Terminar el entreno guiado y ver el resumen?'))finishToSummary()};
 paintStage();
}
function paintStage(){
 const stage=$('#g-stage');if(!stage||!state)return;
 const ex=curEx(),set=curSet();
 if(state.phase==='rest'){
  const nx=nextInfo();
  stage.innerHTML=`<p class="guided-phase rest">Descanso</p>
   <div class="guided-count" id="g-count">${mmss(Math.max(0,(state.endsAt-Date.now())/1000))}</div>
   ${nx?animHtml(nx.ex):''}
   <p class="guided-next">${nx?`Siguiente: <strong>${esc(nx.ex.nombre)}</strong> · serie ${nx.set}`:'Última serie hecha'}</p>
   <button class="btn primary big" id="g-skip-rest">Empezar ya</button>
   <button class="btn big" id="g-plus30">+30 s</button>`;
  const sr=$('#g-skip-rest');if(sr)sr.onclick=()=>advanceAfterRest();
  const p30=$('#g-plus30');if(p30)p30.onclick=()=>{state.endsAt+=30000;state.lastAnnounced=-1};
  return;
 }
 const label=state.phase==='ready'?'Prepárate':(state.repPhase==='up'?'Sube':'Baja');
 stage.innerHTML=`<h2 class="guided-ex">${esc(ex.nombre)}</h2>
  <p class="guided-set">Serie ${state.setIdx+1} de ${curItem().sets.length} · ${set.weight?set.weight+' kg':'peso ligero'} · ${set.reps} repeticiones</p>
  ${animHtml(ex)}
  <p class="guided-phase">${state.paused?'Pausa':label}</p>
  <div class="guided-count" id="g-count">${state.phase==='ready'?Math.ceil(Math.max(0,(state.endsAt-Date.now())/1000)):state.rep}</div>
  <p class="guided-next">Repetición ${Math.min(state.rep,set.reps)} de ${set.reps}</p>`;
}

/* ---------- Motor de tiempos (por hora de fin) ---------- */
function loop(){
 if(!state)return;
 if(state.paused){state.raf=requestAnimationFrame(loop);return}
 const now=Date.now(),left=state.endsAt-now;
 const count=$('#g-count');
 if(state.phase==='ready'){
  if(count)count.textContent=Math.max(0,Math.ceil(left/1000));
  if(left<=0)return startSet();
 }else if(state.phase==='work'){
  if(left<=0)return nextRepPhase();
  /* aviso suave a mitad de fase para marcar el ritmo */
 }else if(state.phase==='rest'){
  if(count)count.textContent=mmss(Math.max(0,left/1000));
  const sec=Math.ceil(left/1000);
  if(sec<=3&&sec>0&&state.lastAnnounced!==sec){state.lastAnnounced=sec;speak(String(sec),{rate:1.1});beep(660,.12)}
  if(left<=0)return advanceAfterRest();
 }
 state.raf=requestAnimationFrame(loop);
}
function startReady(first){
 state.phase='ready';state.rep=0;state.repPhase='up';state.paused=false;
 state.endsAt=Date.now()+5000;state.lastAnnounced=-1;
 render();
 const ex=curEx(),set=curSet();
 speak(`${first?'Empezamos. ':''}${ex.nombre}. Serie ${numWord(state.setIdx+1)} de ${numWord(curItem().sets.length)}. ${set.weight?set.weight+' kilos. ':'Peso ligero. '}${set.reps} repeticiones. Prepárate.`,{interrupt:true});
 saveGuidedDraft();
 stopTimers();state.raf=requestAnimationFrame(loop);
}
function startSet(){
 state.phase='work';state.rep=1;state.repPhase='up';
 state.endsAt=Date.now()+curPlan().up*1000;
 render();
 speak(numWord(1),{interrupt:true,rate:1.05});beep(880,.15);
 state.raf=requestAnimationFrame(loop);
}
function nextRepPhase(){
 const set=curSet();
 if(state.repPhase==='up'){
  state.repPhase='down';
  state.endsAt=Date.now()+curPlan().down*1000;
  beep(520,.12,.12);paintStage();
 }else{
  if(state.rep>=+set.reps)return endSet(false);
  state.rep++;state.repPhase='up';
  state.endsAt=Date.now()+curPlan().up*1000;
  speak(numWord(state.rep),{rate:1.05});beep(880,.15);paintStage();
 }
 state.raf=requestAnimationFrame(loop);
}
function endSet(skipped){
 stopTimers();
 const set=curSet();
 const doneReps=skipped?Math.max(0,state.rep-(state.phase==='work'?1:0)):+set.reps;
 if(doneReps>0){set.reps=doneReps;set.done=true}
 saveGuidedDraft();
 const nx=nextInfo();
 if(!nx){speak('Última serie terminada. Entreno completado.',{interrupt:true});vibrate([200,100,200,100,400]);return finishToSummary()}
 const restSec=curPlan().rest;
 speak(skipped?'Serie saltada. Descanso.':'Serie terminada. Descanso de '+(restSec>=60?(restSec/60).toString().replace('.',',')+' minutos':restSec+' segundos')+'.',{interrupt:true});
 vibrate([200,100,200]);
 state.phase='rest';state.paused=false;state.lastAnnounced=-1;
 state.endsAt=Date.now()+restSec*1000;
 render();
 state.raf=requestAnimationFrame(loop);
}
function advanceAfterRest(){
 stopTimers();
 const nx=nextInfo();
 if(!nx)return finishToSummary();
 if(nx.same)state.setIdx++;else{state.exIdx++;state.setIdx=0}
 speak('Descanso terminado. A por la siguiente serie.',{interrupt:true});
 beep(990,.3);vibrate([250,100,250]);
 saveGuidedDraft();
 startReady(false);
}
function togglePause(){
 if(!state||['setup','summary','loading','plan'].includes(state.phase))return;
 if(state.paused){
  state.paused=false;state.endsAt=Date.now()+state.remaining;
  $('#g-pause').textContent='⏸ Pausa';Music.play();speak('Seguimos.',{interrupt:true});
 }else{
  state.paused=true;state.remaining=Math.max(0,state.endsAt-Date.now());
  $('#g-pause').textContent='▶ Seguir';Music.pause();
  if('speechSynthesis' in window)speechSynthesis.cancel();
 }
 paintStage();
}

/* ---------- Resumen y guardado ---------- */
function finishToSummary(){
 stopTimers();state.phase='summary';state.paused=false;
 Music.pause();keepAwake(false);
 if('speechSynthesis' in window)speechSynthesis.cancel();
 render();
}
function renderSummary(box){
 const w=state.workout;
 const rows=w.items.map((item,i)=>{
  const ex=G().byId(item.exerciseId);
  const sets=item.sets.map((s,j)=>`<div class="set-row"><strong>S${j+1}</strong>
   <label>Peso kg<input type="number" step="0.5" min="0" value="${esc(s.weight)}" data-gw="${i}:${j}"></label>
   <label>Repeticiones<input type="number" step="1" min="0" value="${esc(s.reps)}" data-gr="${i}:${j}"></label>
   <button class="done ${s.done?'on':''}" data-gd="${i}:${j}" title="Serie hecha">✓</button></div>`).join('');
  return `<article class="exercise"><h3>${esc(ex?.nombre||item.exerciseId)}</h3>${sets}</article>`;
 }).join('');
 box.innerHTML=`<div class="guided-inner">
  <p class="guided-kicker">Resumen</p>
  <h2>${esc(w.routineName)}</h2>
  <p class="hint">Revisa peso y repeticiones antes de guardar. Puedes corregir lo que haga falta.</p>
  ${rows}
  <button class="btn primary big" id="g-save">Guardar sesión</button>
  <button class="btn big" id="g-discard">Salir sin guardar</button>
 </div>`;
 box.querySelectorAll('[data-gw]').forEach(inp=>inp.oninput=()=>{const[a,b]=inp.dataset.gw.split(':').map(Number);w.items[a].sets[b].weight=inp.value;saveGuidedDraft()});
 box.querySelectorAll('[data-gr]').forEach(inp=>inp.oninput=()=>{const[a,b]=inp.dataset.gr.split(':').map(Number);w.items[a].sets[b].reps=inp.value;saveGuidedDraft()});
 box.querySelectorAll('[data-gd]').forEach(btn=>btn.onclick=()=>{const[a,b]=btn.dataset.gd.split(':').map(Number);const s=w.items[a].sets[b];s.done=!s.done;btn.classList.toggle('on',s.done);saveGuidedDraft()});
 $('#g-save').onclick=()=>{
  if(!w.items.some(i=>i.sets.some(s=>s.done))){alert('Marca al menos una serie como hecha antes de guardar.');return}
  G().saveGuidedSession(w);
  close();G().show('historial');
  alert('Sesión guardada.');
 };
 $('#g-discard').onclick=()=>{if(confirm('¿Salir sin guardar? El borrador se conserva para seguirlo luego.'))close()};
}


/* ---------- La IA organiza mi entreno (Gemini) ---------- */
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const roundHalf=v=>Math.round(v*2)/2;
function daysSince(iso){
 if(!iso)return null;
 const d=Math.floor((Date.now()-new Date(iso).getTime())/86400000);
 return isFinite(d)?Math.max(0,d):null;
}
function repsRange(ex){
 const m=String(ex?.reps||'').match(/(\d+)\s*-\s*(\d+)/);
 return m?[+m[1],+m[2]]:[10,15];
}
function fallbackItem(ex,pauseDays){
 const last=G().lastFor(ex.id),[lo,hi]=repsRange(ex);
 let peso=0,reps=Math.round((lo+hi)/2),series=ex.series||3,nota='Empieza ligero y con técnica limpia.';
 if(last&&last.sets.length){
  peso=Math.max(...last.sets.map(x=>+x.weight||0));
  const doneReps=last.sets.map(x=>+x.reps||0).filter(Boolean);
  const minReps=doneReps.length?Math.min(...doneReps):reps;
  series=clamp(last.sets.length,1,6);
  if(pauseDays!==null&&pauseDays>14){
   peso=roundHalf(peso*.8);reps=lo;
   nota='Vuelta tras pausa larga: peso reducido un 20 % y repeticiones bajas.';
  }else if(minReps>=hi){
   peso=clamp(roundHalf(peso+1),0,25);reps=lo;
   nota='La última vez completaste el rango: un poco más de peso y repeticiones bajas.';
  }else{
   reps=clamp(minReps+1,5,20);
   nota='Mismo peso que la última vez, buscando una repetición más.';
  }
 }
 const rest=(pauseDays!==null&&pauseDays>14)||['Pierna','Espalda','Glúteo'].includes(ex.grupo)?120:90;
 return{id:ex.id,peso:clamp(roundHalf(+peso||0),0,25),series:clamp(Math.round(series)||3,1,6),
  repeticiones:clamp(Math.round(reps)||12,5,20),ritmoSubida:2,ritmoBajada:3,descansoSegundos:rest,nota};
}
function fallbackPlan(routine,reason){
 const sessions=G().getSessions();
 const pauseDays=sessions.length?daysSince(sessions[sessions.length-1].date):null;
 return{mensaje:`Gemini no ha podido organizarlo${reason?' ('+reason+')':''}. He aplicado la organización automática prudente con tus últimos pesos.`,
  ejercicios:routine.ejercicios.map(id=>fallbackItem(G().byId(id),pauseDays))};
}
function sanitizePlan(data,routine){
 if(!data||!Array.isArray(data.ejercicios))throw new Error('respuesta sin ejercicios');
 const queues={};
 data.ejercicios.forEach(e=>{if(e&&e.id){(queues[e.id]=queues[e.id]||[]).push(e)}});
 const sessions=G().getSessions();
 const pauseDays=sessions.length?daysSince(sessions[sessions.length-1].date):null;
 let matched=0;
 const ejercicios=routine.ejercicios.map(id=>{
  const ex=G().byId(id),raw=queues[id]&&queues[id].shift();
  if(!raw)return fallbackItem(ex,pauseDays);
  matched++;
  return{id,
   peso:clamp(roundHalf(+raw.peso||0),0,25),
   series:clamp(Math.round(+raw.series)||ex.series||3,1,6),
   repeticiones:clamp(Math.round(+raw.repeticiones)||12,5,20),
   ritmoSubida:clamp(roundHalf(+raw.ritmoSubida)||2,1,5),
   ritmoBajada:clamp(roundHalf(+raw.ritmoBajada)||3,1,5),
   descansoSegundos:clamp(Math.round(+raw.descansoSegundos)||90,30,240),
   nota:String(raw.nota||'').slice(0,160)};
 });
 if(matched<Math.ceil(routine.ejercicios.length/2))throw new Error('respuesta incompleta');
 return{mensaje:String(data.mensaje||'Entreno organizado. Técnica limpia y sin llegar al fallo.').slice(0,280),ejercicios};
}
async function askGeminiPlan(routine){
 const sessions=G().getSessions();
 const lastRoutine=[...sessions].reverse().find(s=>s.routineId===routine.id)||null;
 const pauseDays=sessions.length?daysSince(sessions[sessions.length-1].date):null;
 const ejercicios=routine.ejercicios.map(id=>{
  const ex=G().byId(id),last=G().lastFor(id);
  return{id,nombre:ex.nombre,grupo:ex.grupo,material:ex.material,seriesBase:ex.series,repeticionesBase:ex.reps,
   ultimaVez:last?{fecha:last.date,series:last.sets.map(x=>({peso:+x.weight||0,repeticiones:+x.reps||0}))}:null};
 });
 const recientes=sessions.slice(-5).map(s=>({fecha:s.date,rutina:s.routineName,
  ejercicios:(s.items||[]).map(i=>({nombre:G().byId(i.exerciseId)?.nombre||i.exerciseId,
   series:i.sets.filter(x=>x.done).map(x=>({peso:+x.weight||0,repeticiones:+x.reps||0}))}))}));
 const prompt=`Eres un entrenador personal prudente. Organiza SOLO la rutina indicada para hoy y responde ÚNICAMENTE con JSON válido, sin markdown ni texto fuera del JSON.
Usuario: hombre de 56 años, unos 20 kg de más, objetivo perder grasa y tonificar (no hipertrofia), años de gimnasio en su juventud y unos 20 años sin entrenar. Hombro izquierdo un poco fastidiado aunque funcional. Material: mancuernas de 4 a 25 kg cada una y banco regulable, sin TRX. Reglas firmes: nada de peso por detrás de la cabeza ni remo al mentón; en elevaciones y remo el codo no pasa la altura del hombro; progresión tranquila, técnica primero, sin llegar al fallo; si hay pausa larga reduce carga. No cambies ni sustituyas ejercicios: organiza exactamente los id dados, en el mismo orden, una entrada por ejercicio aunque se repita un id.
Perfil: ${JSON.stringify(G().getProfile())}
Últimas medidas peso/cintura: ${JSON.stringify(G().getBody().slice(-8))}
Días desde el último entreno: ${pauseDays===null?'sin registro':pauseDays}
Última sesión de esta rutina: ${JSON.stringify(lastRoutine)}
Sesiones recientes: ${JSON.stringify(recientes)}
Rutina de hoy: ${routine.nombre}
Ejercicios: ${JSON.stringify(ejercicios)}
Esquema exacto de respuesta:
{"mensaje":"ánimo y avisos breves en español","ejercicios":[{"id":"id exacto","peso":0,"series":3,"repeticiones":12,"ritmoSubida":2,"ritmoBajada":3,"descansoSegundos":90,"nota":"motivo breve"}]}
Límites: peso entre 0 y 25 (0 si es peso corporal o primera vez muy ligera), series entre 1 y 6, repeticiones entre 5 y 20, ritmos entre 1 y 5 segundos, descansoSegundos entre 30 y 240.`;
 const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),30000);
 let r;
 try{
  r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{
   method:'POST',signal:ctrl.signal,
   headers:{'content-type':'application/json','x-goog-api-key':G().getGeminiKey()},
   body:JSON.stringify({contents:[{parts:[{text:prompt}]}],
    generationConfig:{temperature:.3,maxOutputTokens:2048,responseMimeType:'application/json'}})});
 }finally{clearTimeout(timer)}
 if(!r.ok)throw new Error(r.status===429?'límite gratuito de Gemini alcanzado':'error de Gemini '+r.status);
 const j=await r.json();
 const txt=(j.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('').trim()
  .replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 if(!txt)throw new Error('Gemini no devolvió texto');
 let data;try{data=JSON.parse(txt)}catch(e){throw new Error('Gemini devolvió un formato no válido')}
 return sanitizePlan(data,routine);
}
async function organize(routineId){
 const routine=G().allRoutines().find(r=>r.id===routineId);
 if(!routine)return;
 if(!routine.ejercicios.length){alert('Esta rutina no tiene ejercicios todavía. Edítala y añade alguno.');return}
 if(!G().getGeminiKey()){
  alert('Primero pega y guarda tu clave de Gemini en la pestaña IA. La clave se guarda solo en este dispositivo.');
  G().show('ia');return;
 }
 const token={};
 state={routine,workout:buildWorkout(routine),exIdx:0,setIdx:0,phase:'loading',plan:null,aiMessage:'',organizedBy:'',token,
        prefs:prefs.get(),paused:false,rep:0,repPhase:'up',endsAt:0,remaining:0,raf:0,lastAnnounced:-1};
 render();
 $('#guided').classList.remove('hidden');
 document.body.classList.add('guided-open');
 let plan,by='IA';
 try{plan=await askGeminiPlan(routine)}
 catch(e){by='automática';plan=fallbackPlan(routine,String(e&&e.message||e).slice(0,90))}
 if(!state||state.token!==token)return;
 state.plan=plan.ejercicios;state.aiMessage=plan.mensaje;state.organizedBy=by;
 state.workout=buildWorkout(routine,state.plan);state.exIdx=0;state.setIdx=0;state.phase='plan';
 render();
}
function renderLoading(box){
 box.innerHTML=`<div class="guided-inner ai-loading">
  <div class="ai-spinner" aria-hidden="true">🤖</div>
  <h2>La IA está organizando tu entreno</h2>
  <p class="hint">${esc(state.routine.nombre)} · Revisando tu historial, tu hombro y cuánto hace que no entrenas…</p>
  <button class="btn big" id="g-ai-cancel">Cancelar</button>
 </div>`;
 $('#g-ai-cancel').onclick=close;
}
function renderPlan(box){
 const link=localStorage.getItem('myhousegym_music_link')||'';
 const rows=state.plan.map((pl,i)=>{
  const ex=G().byId(state.routine.ejercicios[i]);
  return `<article class="ai-plan-item"><h3>${i+1}. ${esc(ex?.nombre||pl.id)}</h3>
   <p><strong>${pl.series} series × ${pl.repeticiones} repeticiones</strong> · ${pl.peso?pl.peso+' kg':'peso ligero / corporal'}</p>
   <p>Ritmo ${String(pl.ritmoSubida).replace('.',',')} s subiendo · ${String(pl.ritmoBajada).replace('.',',')} s bajando · Descanso ${restLabel(pl.descansoSegundos)}</p>
   ${pl.nota?`<p class="ai-plan-note">${esc(pl.nota)}</p>`:''}</article>`;
 }).join('');
 box.innerHTML=`<div class="guided-inner">
  <p class="guided-kicker">${state.organizedBy==='IA'?'🤖 Organizado por la IA':'Organización automática'}</p>
  <h2>${esc(state.routine.nombre)}</h2>
  <div class="card"><p>${esc(state.aiMessage)}</p></div>
  <div class="ai-plan-list">${rows}</div>
  <p class="hint" id="g-ai-music-note"></p>
  <button class="btn primary big" id="g-ai-start">▶ Empezar guiado con música</button>
  ${link?`<button class="btn big" id="g-ai-open-link">🎵 Abrir mi lista de música</button>`:''}
  <button class="btn big" id="g-ai-cancel">Cancelar</button>
 </div>`;
 Music.load().then(()=>{const n=$('#g-ai-music-note');if(n)n.textContent=Music.tracks.length?`Música lista: ${Music.tracks.length} canción(es) en este dispositivo.`:'Sin música guardada en la aplicación: sonarán la voz y los pitidos. Puedes añadir tus archivos en Datos → Música para entrenar.'});
 $('#g-ai-start').onclick=()=>{
  state.prefs=Object.assign({},state.prefs,{voice:true,music:true});prefs.set(state.prefs);
  Music.muted=false;keepAwake(true);Music.play();
  startReady(true);
 };
 const ol=$('#g-ai-open-link');if(ol)ol.onclick=()=>window.open(link,'_blank','noopener');
 $('#g-ai-cancel').onclick=close;
}

/* ---------- Música en Datos y botón en vista entreno ---------- */
function initMusicBox(){
 const files=$('#music-files');if(!files)return;
 Music.load().then(()=>Music.renderList());
 files.onchange=async e=>{
  if(e.target.files.length){await Music.add([...e.target.files]);alert('Música guardada en este dispositivo.')}
  e.target.value='';
 };
 const link=$('#music-link');
 link.value=localStorage.getItem('myhousegym_music_link')||'';
 $('#save-music-link').onclick=()=>{
  const v=link.value.trim();
  if(v&&!/^https?:\/\//i.test(v)){alert('Pega un enlace que empiece por https://');return}
  localStorage.setItem('myhousegym_music_link',v);alert(v?'Enlace guardado.':'Enlace borrado.');
 };
 $('#open-music-link').onclick=()=>{
  const v=localStorage.getItem('myhousegym_music_link');
  if(!v){alert('Primero pega y guarda el enlace a tu lista.');return}
  window.open(v,'_blank','noopener');
 };
}
function routineFromWorkout(){
 const draft=G()&&G().loadDraft();
 const title=$('#workout-title')?.textContent;
 return G().allRoutines().find(x=>x.nombre===title)||(draft&&G().allRoutines().find(x=>x.id===draft.routineId))||null;
}
const fromWorkout=$('#guided-from-workout');
if(fromWorkout)fromWorkout.onclick=()=>{
 const r=routineFromWorkout();
 if(r)open(r.id);else alert('Abre primero una rutina.');
};
const aiFromWorkout=$('#ai-from-workout');
if(aiFromWorkout)aiFromWorkout.onclick=()=>{
 const r=routineFromWorkout();
 if(r)organize(r.id);else alert('Abre primero una rutina.');
};
initMusicBox();
window.Guided={open,close,organize};
})();
