// Run from any directory with Node 22.12+ or 24. No credentials or network.
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {campaignPropertyMatches,splitCampaignAddress} from '../campaign-contacts.js';
import {assertRevision,actionQueue,settlementDateFor} from '../operating-system-data.js';
import {gciPerformance} from '../gci-data.js';
import {encodeSnapshot,decodeSnapshot} from '../prospecting-storage.js';
import {compareSnapshotHeads} from '../snapshot-compare.js';
const file=name=>new URL('../'+name,import.meta.url),read=name=>readFileSync(file(name),'utf8');
const app=read('app.js'),html=read('index.html'),worker=read('service-worker.js');
const part=(a,b,src=app)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return src.slice(i,j)};
const noop=()=>{},day='2026-12-12';
for(const name of readdirSync(file('')).filter(x=>x.endsWith('.js'))){
  const code=read(name);
  execFileSync(process.execPath,['--input-type=module','--check'],{input:code});
  for(const [,path] of code.matchAll(/from\s*['"](\.\/[^'"]+)['"]/g))assert.ok(existsSync(file(path.split('?')[0])),path);
}
const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
for(const [,id] of html.matchAll(/data-view="(\w+)"/g))assert.ok(ids.includes(id),id);
for(const [,path] of html.matchAll(/(?:src|href)="([^"]+)"/g))if(!path.startsWith('http'))assert.ok(existsSync(file(path.split('?')[0])),path);
for(const icon of JSON.parse(read('manifest.json')).icons)assert.ok(existsSync(file(icon.src)));
console.log('PASS modules, IDs, view targets, local HTML references, icons');
let handlers={},cache=new Map(),data,opened,posted,windows=[],url='https://test.invalid/';
vm.runInNewContext(worker,{self:{location:{href:url+'service-worker.js'},addEventListener:(k,f)=>handlers[k]=f,registration:{scope:url,showNotification:(t,x)=>data=x.data}},clients:{matchAll:()=>windows,openWindow:x=>opened=x},URL,AbortController,setTimeout,clearTimeout,caches:{open:()=>({put:(k,r)=>cache.set(k,r),match:k=>cache.get(k)})},fetch:async u=>new Response(u.startsWith(url)?readFileSync(file(new URL(u).pathname.slice(1))):'sdk stub')});
async function run(k,event={}){let task;handlers[k]({...event,waitUntil:t=>task=t});await task}
await run('install');
for(const [,asset] of html.matchAll(/(?:src|href)="([^"]+\?v=[^"]+)"/g))assert.ok(cache.has('./'+asset),asset);
const payload={owner:'a',route:'booking-followup',sourceDate:day,id:'42'};
await run('push',{data:{json:()=>payload}});
const event={notification:{data,close(){}}};
await run('notificationclick',event);
assert.deepEqual(JSON.parse(decodeURIComponent(new URL(opened).hash.slice(12))),payload);
for(const path of ['index.html','']){
  windows=[{url:url+path,focus(){},postMessage:m=>posted=m}];opened=posted=null;
  await run('notificationclick',event);assert.equal(opened,null);assert.equal(posted.payload.sourceDate,day);
}
windows[0].url=url+'beta/';await run('notificationclick',event);assert.ok(opened);
console.log('PASS simulated worker install and notification routing');
for(const offline of [false,true]){
  const calls=[],owner={uid:'a'},btn={},registration={scope:url,getNotifications:async()=>[{data:{owner:'a'},close:()=>calls.push('closed')}],pushManager:{getSubscription:async()=>({unsubscribe:async()=>{calls.push('unsub');return true}})}};
  const ctx={URL,currentUser:owner,auth:{currentUser:owner},agntAlertRoute:{},agntReminderBridge:null,agntWebPush:true,agntPushRegisteredFor:'a',agntPushContext:{},navigator:{serviceWorker:{getRegistration:async()=>registration}},window:{agntRuntime:{record:y=>calls.push(y)}},agntPushRequest:async(u,s,on)=>{assert.equal(on,false);calls.push(u.uid);if(offline)throw Error()},clearActiveSession:()=>ctx.currentUser=null,firebaseSignOut:async()=>calls.push('signed out'),location:{href:url,reload:()=>calls.push('reload')},$:s=>s==='#signOut'?btn:{classList:{add:noop}},setTimeout,clearTimeout};
  vm.runInNewContext(part('async function stopPhoneNotifications', "$('#agntSavePush')")+part('let signingOut=',"function completeBackupPayload"),ctx);
  await Promise.all([btn.onclick(),btn.onclick()]);
  assert.equal(calls.filter(c=>c==='signed out').length,1);
  for(const c of ['closed','unsub','a','reload'])assert.ok(calls.includes(c));
  assert.equal(calls.includes('push-cleanup-error'),offline);
}
console.log('PASS simulated sign-out, double tap and failed server cleanup');
const queueCode=part('async function persistDayToCloud','async function saveTargets')+app.match(/^function addEvent\(.*$/m)[0]+'\n'+app.match(/^async function changeMetric.*$/m)[0];
function scenario(){
 const rows=[],writes=[],s={days:{[day]:{calls:0,events:[]}},selectedDate:day,dayData:d=>structuredClone(s.days[d]),uid:'a',currentUser:{},accountStateEpoch:1,db:{},cloud:true,window:{},daySaveChains:new Map(),activeViewId:()=>'todayView',todayKey:()=>day,canEditDate:()=>true,validDateKey:()=>true,console:{error:noop},uuid:()=>String(rows.length),setDoc:async(_,data)=>{writes.push(data);await new Promise(r=>setTimeout(r,200))},saveLocal:()=>rows.push(s.days[day].calls)};
 for(const f of 'beginSyncOperation endSyncOperation doc serverTimestamp clearDayDirty scheduleLeaderboardPublish markDayDirty renderTodayMetricChange haptic toast'.split(' '))s[f]=noop;
 vm.runInNewContext(queueCode,s);return {s,rows,writes};
}
{
 const {s,rows,writes}=scenario();
 await s.changeMetric('calls',-1);assert.equal(rows.length,0);
 for(let i=0;i<10;i++){await s.changeMetric('calls',1);await new Promise(r=>setTimeout(r,60))}
 await s.daySaveChains.get(day);assert.equal(rows.length,10);assert.equal(writes.at(-1).calls,10);assert.equal(writes.at(-1).events.length,10);assert.ok(writes.length<10);
 console.log('PASS 10 taps, local save calls',rows.length,'mock writes',writes.length);
}
{
 const {s,writes}=scenario();const pending=s.changeMetric('calls',1);s.accountStateEpoch++;await pending;await s.daySaveChains.get(day);assert.equal(writes.length,0);
 const y=scenario();y.s.setDoc=async()=>{throw Error('offline')};await assert.rejects(y.s.saveDay(day));assert.equal(y.rows.length,1);
}
{
 const store=new Map([['a-days','{bad'],['a-days-backup',JSON.stringify({[day]:{calls:9}})],['b-days',JSON.stringify({[day]:{calls:2}})]]);
 const s={localStorage:{getItem:k=>store.get(k)},window:{},recordDeviceStorageError:noop,normaliseDaysMap:x=>x};
 vm.runInNewContext(part('let rejectedDayKey=', 'function loadLocal('),s);
 assert.equal(s.readDeviceDays('a-')[day].calls,9);assert.equal(s.readDeviceDays('b-')[day].calls,2);assert.equal(Object.keys(s.readDeviceDays('c-')).length,0);
}
{
 const delays=[],s={generation:1,same:()=>true,flush:noop,setTimeout:(f,t)=>delays.push(t),clearTimeout:noop,retryTimer:0,retryDelay:15000};
 vm.runInNewContext(part('function resetRetry()', 'async function flush()',read('operating-system.js')),s);
 for(let i=0;i<5;i++)s.later();s.resetRetry();s.later();assert.deepEqual(delays,[15000,30000,60000,120000,120000,15000]);
}
console.log('PASS account switch, save rejection, day recovery and retry delays');
{
 const listeners=[],c={db:{app:{options:{projectId:'demo-agnt-shared'}}},uid:'a',teamId:'team'};
 const sdk={doc:noop,collection:noop,where:noop,query:noop,onSnapshot:(d,opt,fn)=>{listeners.push(fn);return noop},getDocFromServer:()=>new Promise(()=>{})};
 const s={location:{hostname:'localhost',search:'?shared-contact-pilot=1'},navigator:{onLine:true},document:{hidden:false},URLSearchParams,setTimeout,clearTimeout};
 vm.runInNewContext(read('shared-contacts.js').replace(/^export /gm,''),s);
 const access=s.createSharedContacts(sdk,()=>c);access.sync();
 const joinedAt={seconds:1,nanoseconds:0};
 listeners[0]({metadata:{},exists:()=>true,data:()=>({joinedAt})});
 listeners[1]({metadata:{},docs:[]});
 const grant={metadata:{},docs:[{id:'b~p',metadata:{},data:()=>({ownerUid:'b',originalId:'p',profile:{name:'Fixture'},readerMemberships:[{uid:'a',joinedAt}]})}]};
 listeners[2](grant);assert.equal(access.list().length,1);
 listeners[0]({metadata:{},exists:()=>false});listeners[2](grant);assert.equal(access.list().length,0);access.stop();
}
console.log('PASS simulated membership removal and late shared contact update');
const contacts=Array.from({length:10000},(_,i)=>({id:String(i),name:'Test '+i,address:i+' Test St, Toongabbie NSW 2146',buyer:i<5000}));
assert.equal(campaignPropertyMatches(contacts,'toongabbie').length,8);
contacts[0].address='99 Changed St';assert.equal(campaignPropertyMatches(contacts,'Changed St')[0].contact.id,'0');contacts[0].archived=true;assert.equal(campaignPropertyMatches(contacts,'Changed St').length,0);
assert.equal(splitCampaignAddress('306/10 Junia Avenue, Toongabbie NSW 2146').suburb,'Toongabbie');
const listings=Array.from({length:1000},(_,i)=>({stage:'Sold',salePrice:1100000,feeRate:2,splits:[{uid:'a',percent:50}],exchangeDate:'2026-12-01',listedDate:'2026-11-01'}));
for(const uid of ['','a'])assert.equal(gciPerformance(listings,{uid,today:day,period:'month'}).actual,uid?10000000:20000000);
assert.equal(settlementDateFor(day,42),'2027-01-23');
assert.equal(actionQueue([{stage:'Live',tasks:[{assignedToUid:'a',dueDate:day},{assignedToUid:'b',dueDate:day},{assignedToUid:'a',dueDate:'2026-12-13'}]}],{uid:'a',date:day}).length,1);
assert.throws(()=>assertRevision(3,2),{code:'os/conflict'});
assert.ok(compareSnapshotHeads({a:1,b:2},{b:2,a:1}).equal);
const snapshot={prospects:contacts,interactions:Array.from({length:50000},(_,i)=>({id:i,prospectId:String(i%10000),note:'Fixture'})),marketPulseEvents:[],marketPulseHistory:[]};
const {manifest,chunks}=await encodeSnapshot(snapshot),byId=new Map(chunks.map(x=>[x.id,x]));
const restored=await decodeSnapshot(manifest,id=>byId.get(id));assert.deepEqual(restored.interactions,snapshot.interactions);assert.deepEqual(restored.prospects,contacts);
await assert.rejects(decodeSnapshot(manifest,()=>({text:'broken'})),/integrity/);
await assert.rejects(decodeSnapshot(manifest,id=>byId.get(id),()=>false),/Account changed/);
console.log('PASS property search, GCI, task scope, settlement, conflict and archive integrity');
{
 const days={};for(let n=0;n<1096;n++){const k=new Date(Date.UTC(2024,0,1+n)).toISOString().slice(0,10);days[k]={calls:n,events:[],tasks:[],appointments:[]}}
 const one=name=>app.split('\n').find(x=>x.startsWith('function '+name+'('))+'\n';
 const s={days,normaliseAppointments:x=>x,normaliseTasks:x=>x};
 vm.runInNewContext(one('blankDay')+one('validDateKey')+one('parseKey')+part('function dayMetricFields','function dayMetrics')+part('function normaliseDayRecord','function normaliseDaysMap')+part('let dayCheckpointSource','function saveLocal('),s);
 const first=JSON.parse(s.serialiseDayCheckpoint());assert.equal(Object.keys(first).length,1096);
 days[day]={...days[day],calls:4000};const actual=s.serialiseDayCheckpoint(true);
 assert.equal(JSON.parse(actual)[day].calls,4000);
 assert.equal(actual,s.serialiseDayCheckpoint(false));
}
console.log('PASS three-year day checkpoint equivalence');
{
 const hits=[],s={signingOut:false,agntAlertRoute:null,startupReady:true,uid:'a',teamId:'team',currentUser:{uid:'a'},document:{hidden:false},
 $:q=>q==='#app'?{classList:{contains:()=>false}}:null,siriWorkspaceBusy:()=>false,validDateKey:k=>k===day,days:{[day]:{appointments:[{id:'42'}]}},
 appointmentRecordEntry:(id,k)=>k===day&&id==='42',openWorkspaceRoute:r=>hits.push(r),updateAppointmentOutcome:(id,k)=>hits.push(k)};
 vm.runInNewContext(part('function agntSetAlertRoute','window.agntOpenNotification'),s);
 s.agntSetAlertRoute({...payload,owner:'b'});s.agntSetAlertRoute({...payload,team:'other'});assert.equal(hits.length,0);
 s.agntSetAlertRoute(payload);s.agntSetAlertRoute({...payload,sourceDate:undefined});assert.deepEqual(hits,['bookings',day,'bookings',day]);
 s.days['2026-12-11']=s.days[day];s.agntSetAlertRoute({...payload,sourceDate:undefined});assert.equal(hits.length,4);
}
console.log('PASS owner and team guards, follow-up route and ambiguous date handling');
