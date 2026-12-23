const RELEASE='3.0.0-rc.5';
const APP_ROOT=new URL('./',self.location.href).pathname;
const CACHE_PREFIX='agnt-main:'+APP_ROOT+':v';
const CACHE=`${CACHE_PREFIX}${RELEASE}`;
const SDK_CACHE='agnt-sdk-11.10.0';
const SDK_BASE='https://www.gstatic.com/firebasejs/11.10.0/';
const SDK=['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(name=>SDK_BASE+name);
const ASSETS=['./setup.html','./AGNT-Bulk-SMS.prf.xml','./readiness.js','./outreach.js','./outreach-ui.js','./field-dialog.js','./shared-contact-alerts.js','./private-contact-activity.js','./shared-contacts.js',`./design-cohesion.css?v=${RELEASE}`,'./campaign-contacts.js','./campaign-walkthrough.js','./gci-data.js','./gci-view.js','./gci-goals.js','./email-imports.js','./operating-system.js','./campaign-storage.js','./operating-system-data.js',`./operating-system.css?v=${RELEASE}`,'./siri-booking.js?v=1.46.65','./associate-profiles.js','./associate-firestore.js','./associate-task-data.js','./snapshot-compare.js','./sync-health.js','./archive-cleanup.js','./market-retention.js','./prospecting-storage.js','./index.html',`./styles.css?v=${RELEASE}`,`./cleanup.css?v=${RELEASE}`,`./visual-system.css?v=${RELEASE}`,`./app.js?v=${RELEASE}`,`./runtime.js?v=${RELEASE}`,'./firebase-config.js','./manifest.json','./icon-192.png','./icon-512.png'];
async function boundedFetch(request,options={}){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(request,{...options,signal:controller.signal});if(!response.ok)throw new Error('Asset request failed');return response}finally{clearTimeout(timeout)}
}
// Complete the release before activation. A running document keeps its old worker.
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(ASSETS.map(async path=>{
    const response=await boundedFetch(new URL(path,self.location.href).href,{cache:'reload'});
    if(path==='./index.html'&&!(await response.clone().text()).includes(`app.js?v=${RELEASE}`))throw new Error('Release HTML mismatch');
    if(path.startsWith('./design-cohesion.css?')&&!(await response.clone().text()).includes('Performance Overview '+RELEASE))throw new Error('Overview stylesheet mismatch');
    if(path.startsWith('./design-cohesion.css?')&&!(await response.clone().text()).includes('Campaign playbook '+RELEASE))throw new Error('Playbook stylesheet mismatch');
    if(path.startsWith('./app.js?')&&!(await response.clone().text()).includes("appVersion:'3.0.0-rc.5'"))throw new Error('Release script mismatch');
    if(path.startsWith('./runtime.js?')&&!(await response.clone().text()).includes("version='3.0.0-rc.5'"))throw new Error('Runtime script mismatch');
    if(path==='./prospecting-storage.js'&&!(await response.clone().text()).includes('AGNT archive engine 2.31.8'))throw new Error('Archive engine release mismatch');
    if(['./market-retention.js','./archive-cleanup.js'].includes(path)&&!(await response.clone().text()).includes('AGNT v1.46.48'))throw new Error('Storage release mismatch');
    if(path==='./campaign-walkthrough.js'&&!(await response.clone().text()).includes('AGNT Campaign walkthrough 2.31.8'))throw new Error('Campaign walkthrough release mismatch');
    if(path==='./operating-system.js'&&!(await response.clone().text()).includes('AGNT Campaign workspace 3.0.0-rc.5'))throw new Error('Campaign workspace release mismatch');
    if(path==='./operating-system-data.js'&&!(await response.clone().text()).includes('AGNT Campaign data 3.0.0-rc.5'))throw new Error('Campaign data release mismatch');
    if(path==='./shared-contact-alerts.js'&&!(await response.clone().text()).includes('AGNT shared contact alerts 2.31.8'))throw new Error('Shared contact alerts release mismatch');
    if(path==='./shared-contacts.js'&&!(await response.clone().text()).includes('AGNT shared contacts 3.0.0-rc.5'))throw new Error('Shared contacts release mismatch');
    if(path==='./private-contact-activity.js'&&!(await response.clone().text()).includes('AGNT private contact activity 2.31.8'))throw new Error('Private activity release mismatch');
    if(path==='./sync-health.js'&&!(await response.clone().text()).includes('AGNT sync health 2.31.8'))throw new Error('Sync health release mismatch');
    if(path==='./campaign-storage.js'&&!(await response.clone().text()).includes('AGNT Campaign storage 2.31.8'))throw new Error('Campaign storage release mismatch');
    if(path==='./gci-view.js'&&!(await response.clone().text()).includes('AGNT GCI view 2.31.8'))throw new Error('GCI view release mismatch');
    if(path==='./campaign-contacts.js'&&!(await response.clone().text()).includes('AGNT property search 2.32.6'))throw new Error('Property search release mismatch');
    if(['./readiness.js','./outreach.js','./outreach-ui.js','./field-dialog.js'].includes(path)&&!(await response.clone().text()).includes(RELEASE))throw Error('Field module release mismatch');
    await cache.put(path,response);
  }));
  const sdkCache=await caches.open(SDK_CACHE);
  await Promise.all(SDK.map(async url=>{if(!await sdkCache.match(url))await sdkCache.put(url,await boundedFetch(url,{mode:'cors'}))}));
})()));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key=>caches.delete(key))))));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(SDK.includes(url.href)){
    event.respondWith((async()=>{const cache=await caches.open(SDK_CACHE),cached=await cache.match(url.href);if(cached)return cached;const response=await boundedFetch(event.request);event.waitUntil(cache.put(url.href,response.clone()).catch(error=>console.warn('SDK cache write failed',error)));return response})());return;
  }
  if(url.origin!==self.location.origin)return;
  const relative=url.pathname.startsWith(APP_ROOT)?url.pathname.slice(APP_ROOT.length):null;
  if(relative===null)return;
  // The production root scope also sees nested projects. Never serve the
  // production page in place of Beta, Staging or other pages on this origin.
  if(['android/setup.html','android/AGNT-Bulk-SMS.prf.xml','setup.html','AGNT-Bulk-SMS.prf.xml'].includes(relative)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE),hit=await cache.match('./'+relative);
      if(hit)return hit;
      const response=await boundedFetch(event.request);
      event.waitUntil(cache.put('./'+relative,response.clone()).catch(()=>{}));
      return response;
    })());return;
  }
  if(event.request.mode==='navigate'){
    if(relative!==''&&relative!=='index.html')return;
    // Serve one complete installed release, even with a slow or failing connection.
    event.respondWith((async()=>{const cache=await caches.open(CACHE),cached=await cache.match('./index.html');if(cached)return cached;
      try{return await boundedFetch(event.request)}catch{return new Response('AGNT is unavailable offline. Reconnect and reopen the app.',{status:503,headers:{'Content-Type':'text/plain'}})}
    })());return;
  }
  event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});

self.addEventListener('push',event=>{
  let push={};
  try{push=event.data?.json()||{};}catch{}
  const {owner,route,id,team,sourceDate,tag}=push;
  event.waitUntil(self.registration.showNotification(typeof push.title==='string'?push.title:'AGNT update',{
    body:typeof push.body==='string'?push.body:'Open AGNT to review.',
    icon:'./icon-192.png',tag,data:{owner,route,id,team,sourceDate}
  }));
});
self.addEventListener('notificationclick',event=>{
  const payload=event.notification.data;
  event.notification.close();
  event.waitUntil((async()=>{
    const start=new URL('./',self.registration.scope);
    const all=await clients.matchAll({type:'window',includeUncontrolled:true});
    const active=all.find(client=>new URL(client.url).origin===start.origin && [start.pathname,start.pathname+'index.html'].includes(new URL(client.url).pathname));
    if(active){
      await active.focus();
      active.postMessage({kind:'agnt-notification',payload});
    }else{
      start.hash='agnt-alert='+encodeURIComponent(JSON.stringify(payload||{}));
      await clients.openWindow(start.href);
    }
  })());
});
