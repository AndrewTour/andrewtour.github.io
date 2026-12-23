/* AGNT OS 2.0.0: independent startup protection; no authentication or data access. */
(()=>{
  'use strict';
  const version='3.0.0-rc.4',key='agnt:runtime-events-v1',boot=Date.now().toString(36);
  const codes=new Set(['Error','TypeError','ReferenceError','RangeError','SyntaxError','SecurityError','QuotaExceededError','AbortError','permission-denied','unavailable','failed-precondition','resource-exhausted','aborted','deadline-exceeded','unauthenticated','invalid-argument']);
  const events=new Set(['navigation-request','shell-ready','push-cleanup-error','storage-backup-error','backup-recovered','boot','ready','hidden','visible','pagehide','pageshow','pageshow-restored','online','offline','runtime-error','promise-error','module-error','startup-timeout','storage-error','render-error','worker-change','navigation-start','navigation-ready','prospecting-sync-error']);
  let rows=[],timer=null,ready=false,navigation='';
  try{const type=performance.getEntriesByType('navigation')[0]?.type;if(['navigate','reload','back_forward','prerender'].includes(type))navigation=type}catch{}
  try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))rows=saved.slice(-47)}catch{}
  function flush(){clearTimeout(timer);timer=null;try{localStorage.setItem(key,JSON.stringify(rows))}catch{}}
  function record(event,code){
    if(!events.has(event))return;
    const view=document.querySelector('.view.active')?.id;
    rows.push({at:Date.now(),elapsedMs:Math.round(performance.now()),boot,version,event,code:codes.has(code)?code:'',view:/^[A-Za-z]+View$/.test(view||'')?view:'',hidden:document.hidden,online:navigator.onLine,navigation:event==='boot'?navigation:''});
    rows=rows.slice(-48);if(timer===null)timer=setTimeout(flush,300);
  }
  const gate=document.getElementById('bootGate'),status=document.getElementById('bootStatus'),retry=document.getElementById('bootRetry');
  function startupVisible(){return !ready&&gate&&!gate.classList.contains('hidden')&&gate.getAttribute('aria-hidden')!=='true'}
  const loadingCue=setTimeout(()=>{if(startupVisible())gate.setAttribute('data-startup-loading','');},500);
  function stopLoadingCue(){clearTimeout(loadingCue);gate?.removeAttribute('data-startup-loading');}
  function startupMessage(message){
    stopLoadingCue();
    if(!startupVisible())return;
    if(status)status.textContent=message;
    if(retry)retry.hidden=false;
  }
  retry?.addEventListener('click',()=>{
    if(!startupVisible()||retry.hidden||retry.disabled)return;
    retry.disabled=true;
    window.location.reload();
  });
  const watchdog=setTimeout(()=>{if(!ready){record('startup-timeout');startupMessage('Loading is taking longer than expected. Check your connection.')}},12000);
  window.agntRuntime={record,ready(){if(ready)return;ready=true;stopLoadingCue();if(retry)retry.hidden=true;clearTimeout(watchdog);record('ready')},export(){return JSON.stringify(rows,null,2)}};
  record('boot');flush();
  window.addEventListener('error',event=>{
    if(event.target?.tagName==='SCRIPT'){clearTimeout(watchdog);record('module-error');startupMessage('AGNT could not load. Check your connection and try again.')}
    else{record('runtime-error',event.error?.name);console.error('Unhandled app error',event.error?.name);if(!ready){clearTimeout(watchdog);startupMessage('AGNT encountered a startup error. Try loading again.')}}flush();
  },true);
  window.addEventListener('unhandledrejection',event=>{record('promise-error',event.reason?.name);console.error('Unhandled promise rejection',event.reason?.name);flush()});
  document.addEventListener('visibilitychange',()=>{record(document.hidden?'hidden':'visible');if(document.hidden)flush()});
  window.addEventListener('pagehide',()=>{record('pagehide');flush()});window.addEventListener('pageshow',event=>record(event.persisted?'pageshow-restored':'pageshow'));
  window.addEventListener('online',()=>record('online'));window.addEventListener('offline',()=>record('offline'));
  navigator.serviceWorker?.addEventListener('controllerchange',()=>record('worker-change'));
})();
