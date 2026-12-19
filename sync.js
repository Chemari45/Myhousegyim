'use strict';
/* Sincronización entre dispositivos vía repositorio PRIVADO de GitHub.
   Configuración en window.SYNC_CFG: {prefix, file, app, keys, syncedLabel, secretLabel, onApplied}
   El token y el repositorio viven solo en este dispositivo: nunca van en el archivo
   sincronizado ni en el código. Las claves secretas (Gemini) no se sincronizan.
   Conflicto: gana la marca de tiempo más reciente guardada en el JSON. */
(function(){
const C=window.SYNC_CFG;if(!C)return;
const cfgKey=C.prefix+'sync_cfg',metaKey=C.prefix+'sync_meta';
const getCfg=()=>{try{return JSON.parse(localStorage.getItem(cfgKey))}catch(e){return null}};
const getMeta=()=>{try{return JSON.parse(localStorage.getItem(metaKey))||{}}catch(e){return{}}};
const setMeta=m=>localStorage.setItem(metaKey,JSON.stringify(m));
let busy=false,deb=null,lastRun=0;
const $s=s=>document.querySelector(s);
function status(t){const el=$s('#sync-msg');if(el)el.textContent=t}
function localData(){const d={};for(const k of C.keys)d[k]=localStorage.getItem(C.prefix+k);return d}
function hasData(d){return Object.values(d).some(v=>v&&v!=='[]'&&v!=='{}'&&v.trim())}
function collect(ts){return{app:C.app,version:1,updatedAt:ts,data:localData()}}
function applyRemote(doc){
  for(const k of C.keys){const v=doc.data?doc.data[k]:null;
    if(v==null)localStorage.removeItem(C.prefix+k);else localStorage.setItem(C.prefix+k,v)}
  const m=getMeta();m.updatedAt=doc.updatedAt||Date.now();m.lastSync=Date.now();setMeta(m);
  if(C.onApplied)C.onApplied();
}
async function api(path,o={}){
  const c=getCfg();
  const headers={Authorization:'Bearer '+c.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  if(o.body)headers['Content-Type']='application/json';
  return fetch('https://api.github.com/repos/'+c.repo+path,{method:o.method||'GET',body:o.body,headers,cache:'no-store'});
}
function fail(r){
  const m=r.status===401?'El token no es válido o ha caducado. Crea uno nuevo y pégalo aquí.':
    r.status===403?'GitHub ha rechazado la petición: revisa que el token tenga permiso Contents de lectura y escritura en ese repositorio.':
    r.status===404?'No se encuentra el repositorio o el token no tiene acceso a él. Revisa el nombre (usuario/repositorio).':
    'GitHub respondió '+r.status+'. Inténtalo otra vez.';
  const e=new Error(m);e.status=r.status;return e;
}
const b64enc=s=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=0x8000)o+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(o)};
const b64dec=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function fetchRemote(){
  const r=await api('/contents/'+C.file+'?t='+Date.now());
  if(r.status===404)return null;
  if(!r.ok)throw fail(r);
  const j=await r.json();
  let doc=null;try{doc=JSON.parse(b64dec(j.content||''))}catch(e){}
  return{sha:j.sha,doc};
}
async function push(sha,ts){
  const doc=collect(ts);
  const r=await api('/contents/'+C.file,{method:'PUT',body:JSON.stringify({message:C.app+' · sincronización',content:b64enc(JSON.stringify(doc)),...(sha?{sha}:{})})});
  if(r.status===409||r.status===422){const e=new Error('conflicto');e.conflict=true;throw e}
  if(!r.ok)throw fail(r);
  const m=getMeta();m.updatedAt=ts;m.lastSync=Date.now();setMeta(m);
}
async function syncNow(manual){
  if(busy||!getCfg())return;busy=true;lastRun=Date.now();
  try{
    status('Sincronizando…');
    for(let k=0;k<3;k++){
      const rem=await fetchRemote();
      const m=getMeta(),localTs=m.updatedAt||0;
      if(!rem||!rem.doc){
        await push(rem?rem.sha:null,localTs||Date.now());
        status('Subido a tu repositorio privado. Todo al día.');return;
      }
      const remTs=rem.doc.updatedAt||0;
      if(!localTs&&hasData(localData())&&remTs){
        status('Hay datos en este dispositivo y también en el repositorio. Pulsa «Subir ahora» para quedarte con los de aquí o «Bajar ahora» para traer los del otro dispositivo.');
        return;
      }
      if(remTs>localTs){applyRemote(rem.doc);status('Datos traídos del otro dispositivo. Todo al día.');return}
      if(localTs>remTs){
        try{await push(rem.sha,localTs)}catch(e){if(e.conflict)continue;throw e}
        status('Subido a tu repositorio privado. Todo al día.');return;
      }
      const mm=getMeta();mm.lastSync=Date.now();setMeta(mm);
      status('Todo al día.');return;
    }
    status('Otro dispositivo estaba guardando a la vez; se reintentará en un momento.');
  }catch(e){
    status(e instanceof TypeError?'Sin conexión: se sincronizará cuando vuelva internet.':(e.message||'No se pudo sincronizar.'));
  }finally{busy=false}
}
async function force(dir){
  if(busy||!getCfg())return;busy=true;
  try{
    status(dir==='up'?'Subiendo…':'Bajando…');
    const rem=await fetchRemote();
    if(dir==='up'){await push(rem?rem.sha:null,Date.now());status('Subido. Este dispositivo manda ahora.')}
    else{
      if(!rem||!rem.doc){status('Todavía no hay datos en el repositorio: sube primero desde el otro dispositivo.');return}
      applyRemote(rem.doc);status('Datos traídos del otro dispositivo.');
    }
  }catch(e){
    status(e instanceof TypeError?'Sin conexión: inténtalo cuando vuelva internet.':(e.message||'No se pudo.'));
  }finally{busy=false}
}
async function connect(repo,token){
  repo=(repo||'').trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/+$/,'');
  token=(token||'').trim();
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw new Error('El repositorio debe tener la forma usuario/nombre.');
  if(!token)throw new Error('Falta el token.');
  const prev=getCfg();
  localStorage.setItem(cfgKey,JSON.stringify({repo,token}));
  try{
    const r=await api('');
    if(!r.ok)throw fail(r);
    const j=await r.json();
    if(j.private!==true)throw new Error('Ese repositorio es PÚBLICO y tus datos quedarían visibles para cualquiera. Crea uno privado y usa ese.');
    if(j.permissions&&j.permissions.push===false)throw new Error('El token solo puede leer; necesita permiso de escritura en «Contents».');
  }catch(e){
    if(prev)localStorage.setItem(cfgKey,JSON.stringify(prev));else localStorage.removeItem(cfgKey);
    throw e;
  }
}
function draw(){
  const box=$s('#sync-box');if(!box)return;
  const c=getCfg(),m=getMeta();
  const fmt=t=>t?new Date(t).toLocaleString('es-ES',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
  box.innerHTML=
   '<h3>Sincronizar entre dispositivos</h3>'+
   '<p>Lo que hagas en el móvil quedará en el Chromebook y al revés. Se sincroniza: '+C.syncedLabel+'. '+
   'No se sincroniza '+C.secretLabel+': eso se pega en cada dispositivo y se queda en él.</p>'+
   '<p class="hint">Los datos van <b>sin cifrar</b> a un repositorio <b>privado</b> de tu GitHub. Nunca uses uno público.</p>'+
   '<ol class="syncsteps">'+
   '<li>En github.com crea un repositorio nuevo, <b>privado</b> (puedes usar el mismo para todas tus aplicaciones; cada una guarda su archivo). Por ejemplo «mis-datos».</li>'+
   '<li>Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>'+
   '<li>«Repository access»: <b>Only select repositories</b>, solo ese. «Permissions → Repository permissions»: <b>Contents: Read and write</b>.</li>'+
   '<li>Pega aquí el repositorio y el token. Repite en el otro dispositivo: el mismo token vale para móvil y Chromebook.</li></ol>'+
   '<label>Repositorio privado<input id="sync-repo" placeholder="tu-usuario/mis-datos" autocapitalize="off" autocomplete="off" spellcheck="false" value="'+(c?c.repo.replace(/"/g,'&quot;'):'')+'"></label>'+
   '<label>Token<input id="sync-token" type="password" placeholder="'+(c?'Guardado en este dispositivo (pega otro para cambiarlo)':'github_pat_…')+'" autocomplete="off"></label>'+
   '<div class="sync-row">'+
   '<button id="sync-connect" class="primary btn">Conectar y sincronizar</button>'+
   (c?'<button id="sync-now" class="btn">Sincronizar ahora</button><button id="sync-up" class="btn">Subir ahora</button><button id="sync-down" class="btn">Bajar ahora</button><button id="sync-off" class="btn">Desconectar</button>':'')+
   '</div><p id="sync-msg" class="hint">'+(c?'Conectado a '+c.repo+' · última sincronización: '+fmt(m.lastSync):'Sin conectar en este dispositivo.')+'</p>';
  $s('#sync-connect').onclick=async()=>{
    const tok=$s('#sync-token').value.trim()||(c?c.token:'');
    status('Comprobando…');
    try{await connect($s('#sync-repo').value,tok);draw();syncNow(true)}
    catch(e){status(e.message||'No se pudo conectar.')}
  };
  if(c){
    $s('#sync-now').onclick=()=>syncNow(true);
    $s('#sync-up').onclick=()=>force('up');
    $s('#sync-down').onclick=()=>force('down');
    $s('#sync-off').onclick=()=>{localStorage.removeItem(cfgKey);draw();status('Desconectado en este dispositivo. Tus datos se quedan aquí.')};
  }
}
window.SyncApp={
  changed(){const m=getMeta();m.updatedAt=Date.now();setMeta(m);
    if(!getCfg())return;clearTimeout(deb);deb=setTimeout(()=>syncNow(false),8000)},
  syncNow,draw
};
draw();
if(getCfg())setTimeout(()=>syncNow(false),1200);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&getCfg()&&Date.now()-lastRun>60000)syncNow(false);
});
addEventListener('online',()=>{if(getCfg())syncNow(false)});
})();
