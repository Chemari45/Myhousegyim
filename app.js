'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const EX=window.EJERCICIOS||[], BASE=window.RUTINAS_BASE||[];
const byId=id=>EX.find(e=>e.id===id);
const store={
 get(k,d){try{const v=localStorage.getItem('myhousegym_'+k);return v?JSON.parse(v):d}catch(e){return d}},
 set(k,v){localStorage.setItem('myhousegym_'+k,JSON.stringify(v));if(window.SyncApp&&['sessions','routines','body','profile'].includes(k))SyncApp.changed()}
};
let sessions=store.get('sessions',[]), custom=store.get('routines',[]), body=store.get('body',[]), profile=store.get('profile',{});
let workout=null, timerInt=null;
function saveDraft(){try{if(workout)localStorage.setItem('myhousegym_draft',JSON.stringify(workout));else localStorage.removeItem('myhousegym_draft')}catch(e){}}
function loadDraft(){try{const d=JSON.parse(localStorage.getItem('myhousegym_draft')||'null');return d&&d.items&&d.items.length?d:null}catch(e){return null}}
function renderResume(){
 const box=document.getElementById('resume-box');if(!box)return;
 const d=loadDraft();
 if(!d){box.innerHTML='';return}
 const done=d.items.reduce((n,i)=>n+i.sets.filter(x=>x.done).length,0);
 box.innerHTML=`<div class="card resume-card"><h3>Entreno sin terminar</h3><p>${esc(d.routineName||'Rutina')} · ${done} serie(s) hechas · ${fmtDate(d.date)}</p><button class="btn primary" id="resume-workout">Seguir entreno</button><button class="btn danger" id="discard-draft">Descartar</button></div>`;
 document.getElementById('resume-workout').onclick=()=>{workout=d;document.getElementById('workout-title').textContent=d.routineName||'Entreno';renderWorkout();show('entreno')};
 document.getElementById('discard-draft').onclick=()=>{if(confirm('¿Descartar el entreno sin terminar?')){workout=null;saveDraft();localStorage.removeItem('myhousegym_guided_draft');renderResume()}};
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate=iso=>new Date(iso).toLocaleDateString('es-ES',{day:'numeric',month:'short',year:'numeric'});
function show(view){
 $$('main>section').forEach(s=>s.classList.add('hidden'));
 $('#view-'+view).classList.remove('hidden');
 $$('nav button').forEach(b=>b.classList.toggle('on',b.dataset.view===view));
 window.scrollTo({top:0,behavior:'smooth'});
 if(view==='historial')renderHistory();
 if(view==='peso')renderBody();
}
$$('nav button').forEach(b=>b.onclick=()=>show(b.dataset.view));
$('#back-home').onclick=()=>show('inicio');
const openAiBtn=$('#open-ai-home');if(openAiBtn)openAiBtn.onclick=()=>show('entrena-ia');
const backAiBtn=$('#back-home-ai');if(backAiBtn)backAiBtn.onclick=()=>show('inicio');

function lastFor(exId){
 for(const s of [...sessions].reverse()){
  const item=(s.items||[]).find(i=>i.exerciseId===exId && i.sets.some(x=>x.done));
  if(item)return{date:s.date,sets:item.sets.filter(x=>x.done)};
 }
 return null;
}
function proposal(ex){
 const last=lastFor(ex.id);
 if(!last)return 'Primera vez: empieza ligero, técnica limpia y sin llegar al fallo.';
 const best=last.sets.reduce((a,b)=>(+b.weight||0)>(+a.weight||0)?b:a,last.sets[0]);
 const reps=last.sets.map(s=>+s.reps||0), min=Math.min(...reps);
 const target=parseInt(String(ex.reps).split('-')[1])||15;
 if(min>=target)return `Propuesta de hoy: sube un poco el peso respecto a ${best.weight||0} kg y busca ${ex.reps} repeticiones.`;
 return `Propuesta de hoy: mismo peso que la última vez (${best.weight||0} kg) y suma 1-2 repeticiones por serie.`;
}
function youtubeUrl(ex){
 const propio=ex.video||ex.youtube||ex.enlace||ex.url;
 if(propio)return propio;
 return 'https://www.youtube.com/results?search_query='+encodeURIComponent(ex.nombre+' técnica correcta');
}
function youtubeBtn(ex){
 return `<p class="yt-row"><a class="yt-btn" href="${esc(youtubeUrl(ex))}" target="_blank" rel="noopener noreferrer" aria-label="Ver ${esc(ex.nombre)} en YouTube">▶ Ver en YouTube</a></p>`;
}
function exerciseCard(ex,extra=''){
 const anim=ex.img1?`<figure class="anim"><div class="anim-box"><img class="pose pose-a" src="${esc(ex.img1)}" alt="Posición inicial de ${esc(ex.nombre)}" loading="lazy">${ex.img2?`<img class="pose pose-b" src="${esc(ex.img2)}" alt="Posición final de ${esc(ex.nombre)}" loading="lazy">`:''}</div><figcaption><a href="https://repdb.co" target="_blank" rel="noopener nofollow">Exercise data by RepDB (repdb.co)</a></figcaption></figure>`:'';
 const visual=`<div class="visual">${anim}${youtubeBtn(ex)}<strong>Técnica</strong><ul>${ex.claves.map(c=>`<li>${esc(c)}</li>`).join('')}</ul><p class="error"><strong>Error a evitar:</strong> ${esc(ex.error)}</p><p class="alt"><strong>Si duele el hombro:</strong> ${esc(ex.alternativa)}</p></div>`;
 return `<article class="exercise"><h3>${esc(ex.nombre)}</h3><p class="meta">${esc(ex.grupo)} · ${esc(ex.material)} · ${ex.series} series × ${esc(ex.reps)}</p>${visual}${extra}</article>`;
}
function routineCard(r,customRoutine=false){
 const names=r.ejercicios.map(id=>byId(id)?.nombre).filter(Boolean);
 return `<article class="routine"><p class="meta">${esc(r.tipo||'Rutina propia')}</p><h3>${esc(r.nombre)}</h3><div class="chips">${names.map(n=>`<span class="chip">${esc(n)}</span>`).join('')}</div>
 <button class="btn primary" data-start="${esc(r.id)}">Entrenar</button><button class="btn guided-btn" data-guided="${esc(r.id)}">▶ Entrenar guiado</button>
 ${customRoutine?`<button class="btn" data-edit="${esc(r.id)}">Editar</button><button class="btn danger" data-delete="${esc(r.id)}">Borrar</button>`:''}
 <div id="edit-${esc(r.id)}"></div></article>`;
}

const TILE_LABEL={viejuno:'Viejuno',cc1:'Full Body 1',cc2:'Full Body 2',cc3:'Full Body 3',z1:'Zona 1 · Pecho y tríceps',z2:'Zona 2 · Espalda y bíceps',z3:'Zona 3 · Pierna y glúteo',z4:'Zona 4 · Hombro y abdomen'};
const TILE_IMG={viejuno:'sentadilla-goblet',cc1:'sentadilla-goblet',cc2:'peso-muerto-rumano',cc3:'press-arnold',z1:'press-banca',z2:'remo-una-mano',z3:'bulgara',z4:'elevaciones-laterales'};
function routineTile(r){
 const img=byId(TILE_IMG[r.id])?.img1||r.ejercicios.map(id=>byId(id)?.img1).find(Boolean)||'';
 const label=TILE_LABEL[r.id]||r.nombre;
 return `<article class="tile">
  ${img?`<img src="${esc(img)}" alt="" loading="lazy">`:''}
  <span class="tile-shade"></span>
  <button class="tile-main" data-start="${esc(r.id)}" aria-label="Entrenar ${esc(label)}"><span class="tile-text"><span class="tile-kind">${esc(r.tipo||'')}</span><strong>${esc(label)}</strong><span class="tile-count">${r.ejercicios.length} ejercicios</span></span></button>
  <button class="tile-guided" data-guided="${esc(r.id)}" aria-label="Entrenar guiado ${esc(label)}">▶ Guiado</button>
 </article>`;
}
function allRoutines(){return [...BASE,...custom]}

const PROGRAMAS=[
 {id:'viejuno',nombre:'Viejuno',desc:'Perder peso y tonificar · cuerpo entero · 3 días/semana · 2 meses',dias:[
  {nombre:'Día 1 · Cuerpo entero',ej:[['sentadilla-goblet',8,3,12],['press-banca',6,3,10],['remo-una-mano',6,3,10],['curl-biceps',4,2,12],['dead-bug',0,2,10]]},
  {nombre:'Día 2 · Cuerpo entero',ej:[['peso-muerto-rumano',8,3,12],['press-inclinado',5,3,10],['remo-boca-abajo',5,3,10],['elevaciones-laterales',3,2,12],['plancha',0,2,30]]},
  {nombre:'Día 3 · Cuerpo entero',ej:[['sentadilla-sumo',8,3,12],['press-suelo',6,3,10],['remo-inclinado',5,3,10],['press-frances',4,2,12],['gemelo',6,2,15]]}]},
 {id:'fb1',nombre:'Full Body 1',desc:'Cuerpo entero · 3 días/semana · 2 meses',dias:[
  {nombre:'Día 1 · Full Body 1',ej:[['sentadilla-goblet',10,3,10],['press-banca',8,3,10],['remo-una-mano',8,3,10],['elevaciones-laterales',4,3,12],['curl-biceps',5,3,12]]},
  {nombre:'Día 2 · Full Body 2',ej:[['bulgara',6,3,10],['press-inclinado',7,3,10],['remo-boca-abajo',7,3,10],['hip-thrust',10,3,12],['curl-martillo',5,3,12]]},
  {nombre:'Día 3 · Full Body 3',ej:[['sentadilla-sumo',10,3,10],['press-suelo',8,3,10],['remo-inclinado',7,3,10],['pajaros',3,3,12],['press-frances',5,3,12],['dead-bug',0,2,10]]}]},
 {id:'fb2',nombre:'Full Body 2',desc:'Cuerpo entero, ejercicios distintos · 4 días/semana · 2 meses',dias:[
  {nombre:'Día 1 · Cuerpo entero A',ej:[['zancada-estatica',6,3,10],['flexiones-inclinadas',0,3,12],['remo-erguido-seguro',5,3,10],['puente-gluteo',8,3,12],['curl-concentrado',4,3,12]]},
  {nombre:'Día 2 · Cuerpo entero B',ej:[['step-up',6,3,10],['aperturas',4,3,12],['superman',0,3,12],['elevacion-una-mano',3,3,12],['fondos-silla',0,3,10]]},
  {nombre:'Día 3 · Cuerpo entero C',ej:[['sentadilla-silla',0,3,12],['press-cerrado',6,3,10],['encogimientos',8,3,12],['gemelo-dos',8,3,15],['bird-dog',0,2,10]]},
  {nombre:'Día 4 · Cuerpo entero D',ej:[['sentadilla-goblet',10,3,10],['press-inclinado',7,3,10],['remo-una-mano',8,3,10],['elevaciones-laterales',4,3,12],['curl-martillo',5,3,12],['crunch',0,2,15]]}]},
 {id:'hip1',nombre:'Hipertrofia 1',desc:'Por zonas · 4 días/semana · 2 meses',dias:[
  {nombre:'Día 1 · Pecho y tríceps',ej:[['press-banca',10,4,10],['press-inclinado',8,3,10],['aperturas',5,3,12],['press-frances',6,3,12],['press-cerrado',7,3,10]]},
  {nombre:'Día 2 · Espalda y bíceps',ej:[['remo-una-mano',10,4,10],['remo-boca-abajo',8,3,10],['remo-inclinado',8,3,10],['curl-biceps',6,3,12],['curl-martillo',6,3,12]]},
  {nombre:'Día 3 · Pierna y glúteo',ej:[['sentadilla-goblet',12,4,10],['bulgara',8,3,10],['peso-muerto-rumano',12,3,10],['hip-thrust',12,3,12],['gemelo',8,3,15]]},
  {nombre:'Día 4 · Hombro y abdomen',ej:[['press-militar',6,3,10],['elevaciones-laterales',4,3,12],['pajaros',3,3,12],['encogimientos',10,3,12],['plancha',0,3,40]]}]},
 {id:'hip2',nombre:'Hipertrofia 2',desc:'Por zonas, ejercicios distintos · 4 días/semana · 2 meses',dias:[
  {nombre:'Día 1 · Pecho y tríceps',ej:[['press-suelo',10,4,10],['flexiones',0,3,12],['aperturas',5,3,12],['fondos-silla',0,3,10],['extension-banda',0,3,12]]},
  {nombre:'Día 2 · Espalda y bíceps',ej:[['remo-erguido-seguro',7,4,10],['superman',0,3,12],['encogimientos',10,3,12],['curl-inclinado',5,3,12],['curl-concentrado',5,3,12]]},
  {nombre:'Día 3 · Pierna y glúteo',ej:[['sentadilla-sumo',12,4,10],['zancadas',7,3,10],['step-up',7,3,10],['puente-gluteo',10,3,12],['gemelo-sentado',8,3,15]]},
  {nombre:'Día 4 · Hombro y abdomen',ej:[['press-arnold',6,3,10],['elevacion-una-mano',4,3,12],['elevaciones-frontales',4,3,12],['crunch',0,3,15],['dead-bug',0,3,10]]}]}
];
let semanaProg=store.get('semanaProg',1);
function pesoSemana(base,sem){if(!base)return 0;const f=sem<=2?0.8:sem<=4?0.9:sem<=6?1:1.1;return Math.round(base*f*2)/2}
function seriesSemana(base,sem){return sem<=2?Math.max(2,base-1):base}
function renderProgramas(){
 const box=document.getElementById('programas');if(!box)return;
 const sem=semanaProg;
 let html='<h2 class="home-title">Programas de entrenamiento</h2><p class="hint">Elige la semana. Mes 1: semanas 1-4, adaptación y subida suave. Mes 2: semanas 5-8, más peso. El peso recomendado va en rojo y puedes cambiarlo en cada ejercicio.</p><div style="display:flex;flex-wrap:wrap;gap:6px;margin:10px 0">'+Array.from({length:8},(_,i)=>`<button class="btn ${sem===i+1?'primary':''}" data-semana="${i+1}">Semana ${i+1}</button>`).join('')+'</div>';
 html+=PROGRAMAS.map(p=>`<div class="card"><h3>${esc(p.nombre)}</h3><p class="meta">${esc(p.desc)} · Semana ${sem} de 8 (mes ${sem<=4?1:2})</p>`+p.dias.map((d,di)=>`<p><strong>${esc(d.nombre)}${store.get('progHechos',{})[p.id+':'+sem+':'+di]?' ✅ hecho':''}</strong></p><ul>`+d.ej.map(e=>{const ex=byId(e[0]);return `<li>${esc(ex?ex.nombre:e[0])}: ${seriesSemana(e[2],sem)} series × ${e[3]} repeticiones · <span style="color:#c62828;font-weight:800">${pesoSemana(e[1],sem)} kg recomendado</span></li>`}).join('')+`</ul><button class="btn primary" data-prog="${p.id}:${di}">Entrenar este día</button>`).join('')+'</div>').join('');
 box.innerHTML=html;
 $$('[data-semana]').forEach(b=>b.onclick=()=>{semanaProg=+b.dataset.semana;store.set('semanaProg',semanaProg);renderProgramas()});
 $$('[data-prog]').forEach(b=>b.onclick=()=>{const[pid,di]=b.dataset.prog.split(':');startPrograma(pid,+di)});
}
function registrarDiaPrograma(w){if(!w||!w.progId)return;const hechos=store.get('progHechos',{});const clave=w.progId+':'+w.progSemana+':'+w.progDia;hechos[clave]=true;store.set('progHechos',hechos);const p=PROGRAMAS.find(x=>x.id===w.progId);if(p&&p.dias.every((_,i)=>hechos[w.progId+':'+w.progSemana+':'+i])&&w.progSemana<8){semanaProg=w.progSemana+1;store.set('semanaProg',semanaProg);alert('Semana '+w.progSemana+' completada. Pasas a la Semana '+semanaProg+'.')}renderProgramas()}
function startPrograma(pid,di){
 const p=PROGRAMAS.find(x=>x.id===pid);if(!p)return;const d=p.dias[di];const sem=semanaProg;
 workout={progId:pid,progDia:di,progSemana:sem,routineId:pid,routineName:p.nombre+' · Semana '+sem+' · '+d.nombre,date:new Date().toISOString(),items:d.ej.map(e=>({exerciseId:e[0],sets:Array.from({length:seriesSemana(e[2],sem)},()=>({weight:pesoSemana(e[1],sem),reps:e[3],done:false}))}))};
 document.getElementById('workout-title').textContent=workout.routineName;saveDraft();renderWorkout();show('entreno');
}

function renderRoutines(){renderProgramas();
 $('#routines').innerHTML=BASE.map(r=>routineTile(r)).join('');
 const aiList=$('#ai-routine-list');if(aiList)aiList.innerHTML=allRoutines().map(r=>`<div class="ai-routine-row"><span><strong>${esc(TILE_LABEL[r.id]||r.nombre)}</strong><small>${r.ejercicios.length} ejercicios</small></span><button class="btn ai-plan-btn" data-aiplan="${esc(r.id)}">🤖 La IA organiza mi entreno</button></div>`).join('');
 $('#custom-routines').innerHTML=custom.length?custom.map(r=>routineCard(r,true)).join(''):'<p class="hint">Todavía no tienes rutinas propias.</p>';
 $$('[data-start]').forEach(b=>b.onclick=()=>startWorkout(b.dataset.start));
 $$('[data-guided]').forEach(b=>b.onclick=()=>{if(window.Guided)Guided.open(b.dataset.guided)});
 $$('[data-aiplan]').forEach(b=>b.onclick=()=>{if(window.Guided)Guided.organize(b.dataset.aiplan)});
 renderResume();
 $$('[data-delete]').forEach(b=>b.onclick=()=>{if(confirm('¿Borrar esta rutina propia?')){custom=custom.filter(r=>r.id!==b.dataset.delete);store.set('routines',custom);renderRoutines()}});
 $$('[data-edit]').forEach(b=>b.onclick=()=>editRoutine(b.dataset.edit));
}
function editRoutine(id){
 const r=custom.find(x=>x.id===id); if(!r)return;
 const box=document.getElementById('edit-'+id);
 box.innerHTML=`<label>Nombre <input id="rn-${id}" value="${esc(r.nombre)}"></label>
 <div>${r.ejercicios.map((eid,i)=>`<p>${esc(byId(eid)?.nombre||eid)} <button class="btn danger" data-remove="${i}">Quitar</button></p>`).join('')||'<p class="hint">Sin ejercicios todavía.</p>'}</div>
 <label>Añadir ejercicio <select id="add-${id}">${EX.map(e=>`<option value="${e.id}">${esc(e.grupo)} · ${esc(e.nombre)}</option>`).join('')}</select></label>
 <button class="btn" id="addbtn-${id}">Añadir</button><button class="btn primary" id="savebtn-${id}">Guardar rutina</button>`;
 box.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{r.ejercicios.splice(+b.dataset.remove,1);store.set('routines',custom);renderRoutines();editRoutine(id)});
 document.getElementById('addbtn-'+id).onclick=()=>{r.ejercicios.push(document.getElementById('add-'+id).value);store.set('routines',custom);renderRoutines();editRoutine(id)};
 document.getElementById('savebtn-'+id).onclick=()=>{r.nombre=document.getElementById('rn-'+id).value.trim()||r.nombre;store.set('routines',custom);renderRoutines()};
}
$('#create-routine').onclick=()=>{
 const name=$('#new-routine-name').value.trim()||'Mi rutina';
 const r={id:'custom-'+Date.now(),nombre:name,tipo:'Rutina propia',ejercicios:[]};
 custom.push(r);store.set('routines',custom);$('#new-routine-name').value='';renderRoutines();editRoutine(r.id);
};

function renderLibrary(){
 const groups=['Todos',...new Set(EX.map(e=>e.grupo))];
 $('#group-filter').innerHTML=groups.map(g=>`<option>${esc(g)}</option>`).join('');
 const draw=()=>{
  const q=$('#q').value.toLowerCase(), g=$('#group-filter').value;
  const list=EX.filter(e=>(g==='Todos'||e.grupo===g)&&e.nombre.toLowerCase().includes(q));
  $('#exercise-count').textContent=list.length+' ejercicios';
  $('#exercise-list').innerHTML=list.map(e=>exerciseCard(e)).join('')||'<p class="hint">Sin resultados.</p>';
 };
 $('#q').oninput=draw;$('#group-filter').onchange=draw;draw();
}

const RECOMENDADO_VIEJUNO={'sentadilla-goblet':{peso:8,series:3,reps:12},'press-banca':{peso:6,series:3,reps:10},'remo-una-mano':{peso:6,series:3,reps:10},'peso-muerto-rumano':{peso:8,series:3,reps:12},'elevaciones-laterales':{peso:3,series:2,reps:12},'curl-biceps':{peso:4,series:2,reps:12},'press-frances':{peso:4,series:2,reps:12},'dead-bug':{peso:0,series:2,reps:10}};
function startWorkout(routineId){
 const r=allRoutines().find(x=>x.id===routineId); if(!r)return;
 if(!r.ejercicios.length){alert('Esta rutina no tiene ejercicios todavía. Edítala y añade alguno.');return}
 workout={routineId:r.id,routineName:r.nombre,date:new Date().toISOString(),items:r.ejercicios.map(id=>{const rec=r.id==='viejuno'?RECOMENDADO_VIEJUNO[id]:null;return{exerciseId:id,sets:Array.from({length:rec?rec.series:(byId(id)?.series||3)},()=>({weight:rec?rec.peso:'',reps:rec?rec.reps:'',done:false}))}})};
 $('#workout-title').textContent=r.nombre;
 saveDraft();renderWorkout();show('entreno');
}
let currentExerciseIdx=0;
function exerciseInView(){
 if(!workout)return 0;
 let best=currentExerciseIdx,bestDist=Infinity;
 workout.items.forEach((item,idx)=>{
  const el=document.getElementById('ex-card-'+idx);if(!el)return;
  const r=el.getBoundingClientRect();
  const dist=Math.abs(r.top-120);
  if(r.bottom>80&&dist<bestDist){bestDist=dist;best=idx}
 });
 currentExerciseIdx=best;return best;
}
window.addEventListener('scroll',()=>{if(workout&&!$('#view-entreno').classList.contains('hidden'))exerciseInView()},{passive:true});
function voiceToast(texto){
 const t=$('#voice-toast');if(!t)return;
 t.textContent=texto;t.classList.remove('hidden');
 clearTimeout(voiceToast._t);voiceToast._t=setTimeout(()=>t.classList.add('hidden'),6000);
}
function applyVoiceToExercise(idx,p,texto){
 const item=workout.items[idx];const cambios=[];
 if(p.series&&p.series>=1&&p.series<=10){
  while(item.sets.length<p.series){const last=item.sets[item.sets.length-1]||{weight:'',reps:''};item.sets.push({weight:last.weight,reps:last.reps,done:false})}
  while(item.sets.length>p.series)item.sets.pop();
  cambios.push(p.series+' series');
 }
 const destino=(p.serie&&item.sets[p.serie-1])?[item.sets[p.serie-1]]:item.sets;
 if(p.reps!=null){destino.forEach(s=>s.reps=p.reps);cambios.push(p.reps+' repeticiones'+(p.serie?' en la serie '+p.serie:''))}
 if(p.kilos!=null){destino.forEach(s=>s.weight=p.kilos);cambios.push(p.kilos+' kilos'+(p.serie?' en la serie '+p.serie:''))}
 if(p.descanso){setRest(p.descanso);cambios.push('recuperación de '+p.descanso+' segundos')}
 saveDraft();renderWorkout();
 const ex=byId(item.exerciseId);
 const msg='🎤 «'+texto+'» → '+(ex?ex.nombre+': ':'')+(cambios.length?cambios.join(', ')+'.':'no he entendido series, repeticiones, kilos ni recuperación.');
 const m2=document.getElementById('voice-msg-'+idx);if(m2)m2.textContent=msg;
 voiceToast(msg);
 if(p.saltar)goExercise(Math.min(idx+1,workout.items.length-1));
 else if(p.anterior)goExercise(Math.max(idx-1,0));
 else goExercise(idx);
}
function goExercise(idx){
 currentExerciseIdx=idx;
 const el=document.getElementById('ex-card-'+idx);
 if(el)el.scrollIntoView({behavior:'smooth',block:'start'});
}
function renderExerciseNav(){
 const nav=$('#exercise-nav');if(!nav||!workout)return;
 nav.innerHTML=workout.items.map((item,idx)=>{
  const ex=byId(item.exerciseId);
  const done=item.sets.length&&item.sets.every(s=>s.done);
  return `<button data-go="${idx}" class="${done?'done-ex':''} ${item.skipped?'skipped-ex':''}">${idx+1}. ${esc(ex?ex.nombre:item.exerciseId)}</button>`;
 }).join('');
 nav.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>goExercise(+b.dataset.go));
}
const NUM_WORDS={cero:0,un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciséis:16,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiuno:21,veintidós:22,veintidos:22,veintitrés:23,veintitres:23,veinticuatro:24,veinticinco:25,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100};
function voiceNumber(txt){
 const m=txt.match(/\d+(?:[.,]\d+)?/);
 if(m)return parseFloat(m[0].replace(',','.'));
 for(const w of txt.split(/\s+/))if(w in NUM_WORDS)return NUM_WORDS[w];
 return null;
}
function parseVoiceWorkout(texto){
 const t=' '+texto.toLowerCase().normalize('NFC')+' ';
 const out={};
 const grab=(re)=>{const m=t.match(re);return m?voiceNumber(m[1]):null};
 out.serie=grab(/serie\s+([a-záéíóúñ]+|\d+)/);
 out.series=grab(/([a-záéíóúñ]+|\d+(?:[.,]\d+)?)\s+series/);
 out.reps=grab(/([a-záéíóúñ]+|\d+(?:[.,]\d+)?)\s+(?:repeticiones|repes|repetición)/);
 out.kilos=grab(/([a-záéíóúñ]+|\d+(?:[.,]\d+)?)\s+(?:kilos|kilo|kg)/);
 out.descanso=grab(/([a-záéíóúñ]+|\d+(?:[.,]\d+)?)\s+segundos/);
 if(/minuto/.test(t)){const m=grab(/([a-záéíóúñ]+|\d+(?:[.,]\d+)?)\s+minutos?/);if(m)out.descanso=m*60;else if(/un minuto|1 minuto/.test(t))out.descanso=60}
 if(/saltar|siguiente ejercicio/.test(t))out.saltar=true;
 if(/anterior/.test(t))out.anterior=true;
 return out;
}
function dictateExercise(idx,btn,msg){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){msg.textContent='Este navegador no permite dictar por voz. Prueba con Chrome en el móvil.';return}
 const rec=new SR();rec.lang='es-ES';rec.interimResults=false;rec.maxAlternatives=1;
 btn.classList.add('listening');if(btn.id!=='voice-fab')btn.textContent='🎤 Escuchando…';
 msg.textContent='Di por ejemplo: «tres series, diez repeticiones, veinte kilos» o «serie dos, doce repeticiones, veintidós kilos».';
 rec.onresult=e=>{
  const texto=e.results[0][0].transcript;
  applyVoiceToExercise(idx,parseVoiceWorkout(texto),texto);
 };
 rec.onerror=e=>{msg.textContent=e.error==='not-allowed'?'Sin permiso de micrófono: actívalo para esta aplicación si quieres dictar.':'No se ha podido escuchar. Inténtalo otra vez.'};
 rec.onend=()=>{btn.classList.remove('listening');btn.textContent=btn.id==='voice-fab'?'🎤':'🎤 Dictar series, repeticiones y kilos'};
 try{rec.start()}catch(e){msg.textContent='No se ha podido abrir el micrófono.'}
}
document.addEventListener('DOMContentLoaded',()=>{
 const fab=$('#voice-fab');if(!fab)return;
 fab.onclick=()=>{
  if(!workout){voiceToast('Primero entra en una rutina.');return}
  const idx=exerciseInView();
  const ex=byId(workout.items[idx].exerciseId);
  voiceToast('🎤 Ejercicio en pantalla: '+(ex?ex.nombre:'')+'. Di series, repeticiones, kilos o recuperación.');
  dictateExercise(idx,fab,document.getElementById('voice-msg-'+idx)||{});
 };
});
function setRest(seg){
 const v=Math.max(5,Math.round(+seg)||60);
 const inp=$('#rest-seconds');if(inp)inp.value=v;
 try{localStorage.setItem('myhousegym_rest',String(v))}catch(e){}
 return v;
}
function initRest(){
 const inp=$('#rest-seconds');if(!inp)return;
 const saved=parseInt(localStorage.getItem('myhousegym_rest')||'',10);
 if(saved>=5)inp.value=saved;
 inp.onchange=()=>setRest(inp.value);
 $$('[data-rest]').forEach(b=>b.onclick=()=>setRest(b.dataset.rest));
}
function renderWorkout(){
 initRest();
 renderExerciseNav();
 $('#workout-list').innerHTML=workout.items.map((item,idx)=>{
  const ex=byId(item.exerciseId), last=lastFor(ex.id);
  const lastTxt=last?`Última vez (${fmtDate(last.date)}): ${last.sets.map(s=>`${s.weight||0} kg × ${s.reps||0}`).join(' · ')}`:'Sin registro anterior.';
  const sets=item.sets.map((s,i)=>`<div class="set-row"><strong>Serie ${i+1}</strong>
   <label>Peso kg<input type="number" step="0.5" min="0" value="${esc(s.weight)}" data-w="${idx}:${i}"></label>
   <label>Repeticiones<input type="number" step="1" min="0" value="${esc(s.reps)}" data-r="${idx}:${i}"></label>
   <button class="done ${s.done?'on':''}" data-done="${idx}:${i}" title="Marcar serie hecha">✓</button></div>`).join('');
  const controls=`<div class="ex-controls">
   <button class="btn" data-prev="${idx}" ${idx===0?'disabled':''}>⏮ Anterior</button>
   <button class="btn" data-next="${idx}" ${idx===workout.items.length-1?'disabled':''}>Siguiente ⏭</button>
   <button class="btn" data-skip="${idx}">${item.skipped?'↩ No saltar':'Saltar ejercicio'}</button>
   <span class="series-ctl">Series <button data-series="${idx}:-1" aria-label="Quitar una serie">−</button> ${item.sets.length} <button data-series="${idx}:1" aria-label="Añadir una serie">+</button></span>
   <button class="btn mic-btn" data-voice="${idx}">🎤 Dictar series, repeticiones y kilos</button>
  </div><p class="voice-msg" id="voice-msg-${idx}"></p>`;
  let rec=workout.routineId==='viejuno'?RECOMENDADO_VIEJUNO[ex.id]:null;if(!rec&&item.sets.length)rec={peso:item.sets[0].weight,series:item.sets.length,reps:item.sets[0].reps};const recTxt=rec?`<p style="color:#c62828;font-weight:800;font-size:1.1em">Peso recomendado: ${rec.peso} kg · ${rec.series} series × ${rec.reps} repeticiones. Puedes cambiar el peso en las casillas, más o menos.</p>`:'';
  return `<div id="ex-card-${idx}">`+exerciseCard(ex,recTxt+`<p class="hint">${esc(lastTxt)}</p><p><strong>${esc(proposal(ex))}</strong></p>${item.skipped?'<p><strong>⏭ Ejercicio saltado.</strong></p>':''}${controls}${sets}
   <button class="btn danger" data-pain="${idx}">Me duele</button>`)+`</div>`;
 }).join('');
 workout.items.forEach((item,idx)=>{const card=document.querySelector('#ex-card-'+idx+' article');if(card&&item.skipped)card.classList.add('skipped')});
 $$('[data-w]').forEach(inp=>inp.oninput=()=>{const[a,b]=inp.dataset.w.split(':').map(Number);workout.items[a].sets[b].weight=inp.value;saveDraft()});
 $$('[data-r]').forEach(inp=>inp.oninput=()=>{const[a,b]=inp.dataset.r.split(':').map(Number);workout.items[a].sets[b].reps=inp.value;saveDraft()});
 $$('[data-done]').forEach(btn=>btn.onclick=()=>{const[a,b]=btn.dataset.done.split(':').map(Number);const s=workout.items[a].sets[b];s.done=!s.done;btn.classList.toggle('on',s.done);saveDraft();renderExerciseNav();if(s.done)startTimer(setRest($('#rest-seconds').value))});
 $$('[data-prev]').forEach(btn=>btn.onclick=()=>goExercise(Math.max(0,+btn.dataset.prev-1)));
 $$('[data-next]').forEach(btn=>btn.onclick=()=>goExercise(Math.min(workout.items.length-1,+btn.dataset.next+1)));
 $$('[data-skip]').forEach(btn=>btn.onclick=()=>{const idx=+btn.dataset.skip;workout.items[idx].skipped=!workout.items[idx].skipped;saveDraft();renderWorkout();if(workout.items[idx].skipped)goExercise(Math.min(idx+1,workout.items.length-1))});
 $$('[data-series]').forEach(btn=>btn.onclick=()=>{const[a,d]=btn.dataset.series.split(':').map(Number);const item=workout.items[a];
  if(d>0&&item.sets.length<10){const last=item.sets[item.sets.length-1]||{weight:'',reps:''};item.sets.push({weight:last.weight,reps:last.reps,done:false})}
  if(d<0&&item.sets.length>1)item.sets.pop();
  saveDraft();renderWorkout();goExercise(a)});
 $$('[data-voice]').forEach(btn=>btn.onclick=()=>dictateExercise(+btn.dataset.voice,btn,document.getElementById('voice-msg-'+btn.dataset.voice)));
 $$('[data-pain]').forEach(btn=>btn.onclick=()=>{
  const idx=+btn.dataset.pain, ex=byId(workout.items[idx].exerciseId), alt=byId(ex.altId);
  if(alt&&confirm(`Para si hay dolor articular. ¿Sustituir por «${alt.nombre}»?`)){
   workout.items[idx]={exerciseId:alt.id,sets:Array.from({length:alt.series||3},()=>({weight:'',reps:'',done:false}))};saveDraft();renderWorkout();
  }else alert('Alternativa suave: '+ex.alternativa+'. Si duele la articulación, para ese ejercicio hoy.');
 });
}
function beep(){
 try{const ctx=new (window.AudioContext||window.webkitAudioContext)(),o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=880;g.gain.value=.15;o.start();o.stop(ctx.currentTime+.35)}catch(e){}
 if(navigator.vibrate)navigator.vibrate([200,100,200]);
}
function startTimer(seconds){
 clearInterval(timerInt);let left=seconds;const box=$('#timer');box.classList.remove('hidden');
 const tick=()=>{box.textContent=left>0?`Descanso: ${left} s`:'¡A por la siguiente serie!';if(left<=0){clearInterval(timerInt);beep();setTimeout(()=>box.classList.add('hidden'),4000)}left--};
 tick();timerInt=setInterval(tick,1000);
}
$('#save-session').onclick=()=>{
 if(!workout)return;
 const done=workout.items.some(i=>i.sets.some(s=>s.done));
 if(!done){alert('Marca al menos una serie como hecha antes de guardar.');return}
 const _w=JSON.parse(JSON.stringify(workout));sessions.push(_w);store.set('sessions',sessions);workout=null;registrarDiaPrograma(_w);saveDraft();localStorage.removeItem('myhousegym_guided_draft');renderResume();
 alert('Sesión guardada.');renderRoutines();show('historial');
};

function chartSvg(points,label){
 if(points.length<2)return '<p class="hint">Aún no hay datos suficientes para la gráfica.</p>';
 const w=640,h=220,p=34,vals=points.map(x=>x.value),min=Math.min(...vals),max=Math.max(...vals),range=(max-min)||1;
 const xy=points.map((x,i)=>[p+i*(w-2*p)/(points.length-1),h-p-((x.value-min)/range)*(h-2*p)]);
 const line=xy.map(x=>x.join(',')).join(' ');
 return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><polyline points="${line}" fill="none" stroke="#ff2a2a" stroke-width="4"/>${xy.map(x=>`<circle cx="${x[0]}" cy="${x[1]}" r="5" fill="#fff"/>`).join('')}<text x="${p}" y="22" fill="#eef2f7" font-size="16">${esc(label)} · máx ${max} · mín ${min}</text></svg>`;
}
function renderHistory(){
 $('#history-exercise').innerHTML=EX.map(e=>`<option value="${e.id}">${esc(e.nombre)}</option>`).join('');
 const draw=()=>{
  const id=$('#history-exercise').value, pts=[];
  sessions.forEach(s=>{const item=(s.items||[]).find(i=>i.exerciseId===id);if(item){const weights=item.sets.filter(x=>x.done).map(x=>+x.weight||0);if(weights.length)pts.push({date:s.date,value:Math.max(...weights)})}});
  $('#history-chart').innerHTML=chartSvg(pts,'Peso máximo por sesión (kg)');
  $('#history-pr').textContent=pts.length?`Récord: ${Math.max(...pts.map(p=>p.value))} kg en ${pts.length} sesión(es) registrada(s).`:'Sin registros de este ejercicio.';
 };
 $('#history-exercise').onchange=draw;draw();
 const prs={};
 sessions.forEach(s=>(s.items||[]).forEach(i=>i.sets.filter(x=>x.done).forEach(x=>{const w=+x.weight||0;if(w>(prs[i.exerciseId]||0))prs[i.exerciseId]=w})));
 $('#prs').innerHTML=Object.keys(prs).length?Object.entries(prs).map(([id,w])=>`<div class="card"><strong>${esc(byId(id)?.nombre||id)}</strong>: ${w} kg</div>`).join(''):'<p class="hint">Aún no hay récords.</p>';
 $('#sessions').innerHTML=sessions.length?[...sessions].reverse().map(s=>`<article class="session"><h3>${esc(s.routineName)}</h3><p class="meta">${fmtDate(s.date)}</p>${(s.items||[]).map(i=>`<p><strong>${esc(byId(i.exerciseId)?.nombre||i.exerciseId)}</strong>: ${i.sets.filter(x=>x.done).map(x=>`${x.weight||0} kg × ${x.reps||0}`).join(' · ')||'sin series hechas'}</p>`).join('')}</article>`).join(''):'<p class="hint">Todavía no hay sesiones guardadas.</p>';
}
function renderCalories(){
 const h=+profile.height||0,w=+profile.weight||(+[...body].reverse().find(b=>b.weight)?.weight||0),age=+profile.age||56,act=+profile.activity||1.55;
 $('#profile-height').value=h||'';$('#profile-weight').value=w||'';$('#profile-age').value=age;$('#profile-activity').value=String(act);
 if(!h||!w){$('#calories').innerHTML='<p class="hint">Pon tu altura y tu peso actual para calcular tus calorías aproximadas.</p>';return}
 const bmi=w/((h/100)**2),bmr=10*w+6.25*h-5*age+5,tdee=bmr*act,target=Math.max(1500,Math.round((tdee-450)/10)*10),protein=Math.round(w*1.6);
 $('#calories').innerHTML=`<div class="card"><p><strong>IMC aproximado:</strong> ${bmi.toFixed(1).replace('.',',')}</p><p><strong>Gasto en reposo:</strong> ${Math.round(bmr)} kcal/día</p><p><strong>Gasto total estimado:</strong> ${Math.round(tdee)} kcal/día</p><p><strong>Objetivo para perder grasa:</strong> unas <strong>${target} kcal/día</strong> (déficit suave de unas 450 kcal, ritmo orientativo de 0,4-0,5 kg por semana)</p><p><strong>Proteína orientativa:</strong> ${protein} g/día para cuidar el músculo mientras pierdes grasa.</p></div>`;
}
function renderBody(){
 $('#body-date').value=new Date().toISOString().slice(0,10);renderCalories();
 const pts=body.filter(b=>b.weight).map(b=>({date:b.date,value:+b.weight}));
 $('#body-chart').innerHTML='<h3>Tendencia de peso</h3>'+chartSvg(pts,'Peso corporal (kg)');
 $('#body-list').innerHTML=body.length?'<h3>Tabla de seguimiento</h3><div class="card"><table><thead><tr><th>Fecha</th><th>Peso</th><th>Cambio</th><th>Cintura</th></tr></thead><tbody>'+[...body].reverse().map((b,i,arr)=>{const prev=arr[i+1];const ch=b.weight&&prev?.weight?((+b.weight-+prev.weight)>0?'+':'')+(+b.weight-+prev.weight).toFixed(1).replace('.',',')+' kg':'—';return `<tr><td>${fmtDate(b.date)}</td><td>${b.weight?esc(b.weight)+' kg':'—'}</td><td>${ch}</td><td>${b.waist?esc(b.waist)+' cm':'—'}</td></tr>`}).join('')+'</tbody></table></div>':'<p class="hint">Sin medidas todavía.</p>';
}
$('#save-profile').onclick=()=>{
 profile={height:$('#profile-height').value,weight:$('#profile-weight').value,age:$('#profile-age').value,activity:$('#profile-activity').value};
 store.set('profile',profile);renderCalories();
};
$('#save-body').onclick=()=>{
 const date=$('#body-date').value||new Date().toISOString().slice(0,10),weight=$('#body-weight').value,waist=$('#body-waist').value;
 if(!weight&&!waist){alert('Pon peso o cintura.');return}
 body.push({date,weight,waist});body.sort((a,b)=>a.date.localeCompare(b.date));store.set('body',body);if(weight){profile.weight=weight;store.set('profile',profile)}renderBody();
};
$('#export-data').onclick=()=>{
 const data={app:'myhousegym',version:1,exported:new Date().toISOString(),sessions,routines:custom,body,profile};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='my-house-gym-copia.json';a.click();URL.revokeObjectURL(a.href);
};
$('#import-data').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{const data=JSON.parse(await f.text());if(data.app!=='myhousegym')throw new Error('formato');
  sessions=data.sessions||[];custom=data.routines||[];body=data.body||[];profile=data.profile||{};
  store.set('sessions',sessions);store.set('routines',custom);store.set('body',body);store.set('profile',profile);renderRoutines();alert('Copia importada.');
 }catch(err){alert('Ese archivo no es una copia válida de My House Gym.')}
};

/* Botón verde/rojo de actualización */
(async()=>{
 const btn=$('#update-btn');if(!btn)return;
 const setPending=()=>{btn.classList.remove('ok');btn.classList.add('pending');btn.textContent='● Hay cambios: pulsa para actualizar'};
 const setOk=()=>{btn.classList.remove('pending');btn.classList.add('ok');btn.textContent='● Actualizado'};
 if(!('serviceWorker' in navigator)){setOk();btn.onclick=()=>location.reload();return}
 let reg;try{reg=await navigator.serviceWorker.register('sw.js')}catch(e){setOk();btn.onclick=()=>location.reload();return}
 const check=()=>{(reg.waiting||reg.installing)?setPending():setOk()};
 reg.addEventListener('updatefound',()=>{const w=reg.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)setPending()})});
 check();try{await reg.update();check()}catch(e){}
 btn.onclick=async()=>{btn.textContent='● Buscando cambios…';try{await reg.update()}catch(e){}
  if(reg.waiting){reg.waiting.postMessage({type:'SKIP_WAITING'});setTimeout(()=>location.reload(),350)}
  else if(reg.installing){setPending();setTimeout(()=>location.reload(),900)}
  else{setOk();location.reload()}};
 let refreshing=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!refreshing){refreshing=true;location.reload()}});
})();

renderRoutines();renderLibrary();

/* Entrenador con IA (Gemini, clave solo en este dispositivo) */
const geminiKey={get:()=>localStorage.getItem('myhousegym_gkey')||'',set:v=>localStorage.setItem('myhousegym_gkey',v)};
if($('#gemini-key'))$('#gemini-key').value=geminiKey.get()?'••••••••••••':'';
$('#save-gemini-key').onclick=()=>{const v=$('#gemini-key').value.trim();if(!/^(AIza[\w-]{20,}|AQ\.[\w-]{20,})$/.test(v)){alert('Esa clave no parece correcta.');return}geminiKey.set(v);$('#gemini-key').value='••••••••••••';alert('Clave guardada solo en este móvil.')};
$$('.ai-preset').forEach(b=>b.onclick=()=>{$('#ai-question').value=b.dataset.q});
$$('.ai-home-preset').forEach(b=>b.onclick=()=>{$('#ai-home-question').value=b.dataset.q});
async function askGemini(q,box){
 if(!geminiKey.get()){alert('Primero pega y guarda tu clave de Gemini.');return}
 if(!q){alert('Escribe tu pregunta.');return}
 box.classList.remove('hidden');box.textContent='Pensando…';
 const lastSessions=sessions.slice(-5).map(s=>({fecha:s.date,rutina:s.routineName,ejercicios:(s.items||[]).map(i=>({nombre:byId(i.exerciseId)?.nombre||i.exerciseId,series:i.sets.filter(x=>x.done).map(x=>x.weight+'kg x '+x.reps)}))}));
 const prompt=`Eres un entrenador personal prudente para un hombre de 56 años, con unos 20 kg de más, objetivo perder grasa y tonificar (no hipertrofia), años de gimnasio en su juventud y unos 20 años sin entrenar. Hombro izquierdo un poco fastidiado aunque funcional. Material en casa: mancuernas de 4 a 25 kg cada una y banco regulable. Sin TRX. Regla firme: nada de peso por detrás de la cabeza, ni remo al mentón; en elevaciones y remo el codo no pasa la altura del hombro. Progresión tranquila, técnica primero, parar si hay dolor articular. No des diagnósticos médicos; si algo suena a lesión, recomienda ver a un profesional.
Perfil guardado: ${JSON.stringify(profile)}
Últimas medidas de peso/cintura: ${JSON.stringify(body.slice(-8))}
Últimas sesiones: ${JSON.stringify(lastSessions)}
Responde en español, concreto y aplicable hoy, con ejercicios solo de mancuernas/banco/peso corporal en casa cuando hables de entrenar.
Pregunta: ${q}`;
 try{
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':geminiKey.get()},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.4,maxOutputTokens:4096}})});
  if(!r.ok){let m='';try{const j=await r.json();m=j.error?.message||''}catch(e){}throw new Error(r.status===429?'Has llegado al límite gratuito de Gemini. Espera un poco.':'Error de Gemini ('+r.status+') '+(m||''))}
  const j=await r.json();const txt=(j.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
  box.textContent=txt||'Gemini no ha devuelto texto. Inténtalo otra vez.';
 }catch(e){box.textContent=e.message||'No se pudo contactar con Gemini. Comprueba la conexión.'}
}
$('#ask-ai').onclick=()=>askGemini($('#ai-question').value.trim(),$('#ai-answer'));
const askAiHome=$('#ask-ai-home');if(askAiHome)askAiHome.onclick=()=>askGemini($('#ai-home-question').value.trim(),$('#ai-home-answer'));

/* Sincronización: refrescar en memoria lo bajado de otro dispositivo sin recargar */
window.__gymApply=function(){sessions=store.get('sessions',[]);custom=store.get('routines',[]);body=store.get('body',[]);profile=store.get('profile',{});try{renderRoutines()}catch(e){}try{renderHistory()}catch(e){}try{renderBody()}catch(e){}};

/* Puente interno para el modo guiado (guided.js) */
window.__gym={byId,lastFor,proposal,allRoutines,show,renderRoutines,saveDraft,loadDraft,renderResume,
 getSessions:()=>sessions,getProfile:()=>profile,getBody:()=>body,getGeminiKey:()=>geminiKey.get(),
 saveGuidedSession(w){sessions.push(JSON.parse(JSON.stringify(w)));store.set('sessions',sessions);workout=null;saveDraft();localStorage.removeItem('myhousegym_guided_draft');renderResume();renderRoutines()},
 setWorkout(w){workout=w;saveDraft()}};

/* Frase motivadora en cada entrada */
const FRASES=["La disciplina es hacer lo que hay que hacer aunque no tengas ganas.", "Nadie se arrepintió nunca de haber entrenado.", "El dolor de hoy es la fuerza de mañana.", "No cuentes los días, haz que los días cuenten. — Muhammad Ali", "La motivación te pone en marcha; el hábito te mantiene en camino.", "Tu cuerpo puede casi todo; es tu mente a la que hay que convencer.", "El éxito no es más que unas pocas disciplinas sencillas practicadas cada día. — Jim Rohn", "Si no te desafía, no te cambia.", "La única sesión mala es la que no hiciste.", "Cada repetición cuenta, también las que nadie ve.", "No tienes que ser grande para empezar, pero tienes que empezar para ser grande. — Zig Ziglar", "La fuerza no viene de lo que puedes hacer, sino de superar lo que creías que no podías.", "El ejercicio es el homenaje que el corazón rinde al cuerpo.", "Cuida tu cuerpo: es el único lugar que tienes para vivir. — Jim Rohn", "Un año desde hoy desearás haber empezado hoy.", "La constancia vence al talento cuando el talento no es constante.", "No se trata de ser el mejor, se trata de ser mejor que ayer.", "El hierro nunca miente. — Henry Rollins", "Sé más fuerte que tus excusas.", "La edad no es barrera: es solo el número de años que el mundo ha disfrutado de ti.", "Entrena porque amas tu cuerpo, no porque lo odias.", "Los campeones siguen jugando hasta que lo hacen bien. — Billie Jean King", "El dolor es temporal; rendirse dura para siempre. — Lance Armstrong", "Haz hoy lo que otros no quieren, para tener mañana lo que otros no pueden.", "La mejor medicina es el movimiento.", "Pequeños progresos cada día suman grandes resultados.", "No esperes a estar motivado: empieza y la motivación llegará.", "Tu única competencia eres tú de ayer.", "El sudor es la grasa llorando.", "Si te cansas, aprende a descansar, no a renunciar.", "La fuerza crece en los momentos en que crees que no puedes seguir, pero sigues.", "Un entrenamiento de veinte minutos vale más que cero minutos perfectos.", "La salud no lo es todo, pero sin salud todo lo demás es nada.", "Cada día es una nueva oportunidad de ser más fuerte que ayer.", "No hay ascensor al éxito: hay que subir por las escaleras.", "El cuerpo logra lo que la mente cree.", "Empieza donde estás, usa lo que tienes, haz lo que puedas. — Arthur Ashe", "La perseverancia no es una carrera larga: son muchas carreras cortas, una tras otra.", "Lo que no te mata te hace más fuerte. — Nietzsche", "El movimiento es vida; la quietud, óxido.", "Entrenar es decirle a tu yo de dentro de diez años: te estoy cuidando.", "La disciplina pesa gramos; el arrepentimiento, toneladas. — Jim Rohn", "Nunca es tarde para ser lo que podrías haber sido. — George Eliot", "El límite está donde tú decides ponerlo.", "Primero formas tus hábitos y luego tus hábitos te forman a ti.", "La energía y la persistencia conquistan todas las cosas. — Benjamin Franklin", "Sé paciente: los resultados llegan a quien no abandona.", "Hoy es un buen día para ser fuerte."];
function fraseMotivadora(){
 const box=document.getElementById('motivacion');if(!box)return;
 let last=-1;try{last=+localStorage.getItem('gym-frase')||-1}catch(e){}
 let n;do{n=Math.floor(Math.random()*FRASES.length)}while(FRASES.length>1&&n===last);
 try{localStorage.setItem('gym-frase',n)}catch(e){}
 box.innerHTML='<p>«'+FRASES[n]+'»</p><small>Toca para otra frase</small>';
}
{const mb=document.getElementById('motivacion');if(mb){mb.onclick=fraseMotivadora;fraseMotivadora();}}
