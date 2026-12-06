import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Use the shipped functions without loading app startup, browser bridges or Firebase.
const source = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
function segment(from,to){
  const start=source.indexOf(from),end=source.indexOf(to,start+from.length);
  assert(start>=0&&end>start,`Missing source segment ${from}`);
  return source.slice(start,end);
}
const today='2026-12-05',later='2026-12-07';
let counter=0,opens=[],pop=null,exports=0,toasts=[],destinations=[],writeDayCount=0;
let resolveLink=()=>{};
const days={[today]:{calls:1,appointments:[],tasks:[],events:[]}};
const env={
  uid:'user-fixture',currentUser:{uid:'user-fixture'},accountStateEpoch:0,
  days,appointmentSubmitLocks:new Set(),appointmentAssignees:[],editingAppointment:null,
  window:{open:(...args)=>{opens.push(args);return pop}},URLSearchParams,
  todayKey:()=>today,isPastDate:()=>false,validDateKey:d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d),
  normaliseAppointmentType:x=>x,appointmentType:a=>a.type,appointmentCreatedDate:a=>a.createdDate,
  appointmentScheduledDate:(a,d)=>a.scheduledDate||a.date||d,
  isOfiAppointment:a=>a.type==='OFI',appointmentHasAuction:a=>a.type==='OFI'&&a.auction,
  appointmentDurationMinutes:a=>a.type==='OFI'?(a.auction?15:30):60,
  appointmentAuctionMinutes:()=>600,timelineTimeLabel:()=>'10:00am',
  dayData:d=>structuredClone(days[d]),uuid:()=>String(++counter),
  connectListingAppointmentToPipeline:()=>new Promise(resolve=>{resolveLink=resolve}),
  appointmentRecordEntry:(id,sourceDate)=>{const day=structuredClone(days[sourceDate]),index=day.appointments.findIndex(a=>a.id===id);return index<0?null:{day,index,appointment:day.appointments[index]}},
  normaliseAppointmentRecord:x=>x,displayAgentName:()=>'Fixture Agent',
  addEvent:(day,type,label)=>day.events.push({type,label}),saveDay:async()=>{writeDayCount++},
  markAppointmentAddedToCalendar:()=>exports++,toast:s=>{toasts.push(s)},
  renderAppointments(){},renderAll(){},syncTeamAppointmentAssignment:async()=>{},
  teamAppointmentMemberName:a=>a.name||'Teammate',teamAppointmentSetterFirstName:label=>label,
  closeActionModal(){},pendingFollowUpAppointment:null,
  $:()=>({value:env.followUpDate})
};
vm.runInNewContext(segment('function outlookAppointmentUrl(', 'function exportAppointmentToCalendar(')
  +segment('async function addAppointment(', 'function beginEditAppointment(')
  +segment('async function editAppointment(', 'async function deleteAppointment(')
  +segment('async function updateAppointmentRecord(', 'let pendingFollowUpAppointment=')
  +segment('async function saveAppointmentFollowUp(', 'async function markAppointmentFollowedUp('),env);
const base={scheduledDate:later,time:'10:00',type:'OFI',address:'1 Test Street'};
const duration=a=>{const url=new URL(env.outlookAppointmentUrl(a));return (Date.parse(url.searchParams.get('enddt'))-Date.parse(url.searchParams.get('startdt')))/60000};
assert.equal(duration(base),30);
assert.equal(duration({...base,auction:true}),15);
assert.equal(duration({...base,type:'MAP'}),60);
pop={opener:{},location:{replace(url){assert.equal(pop.opener,null);destinations.push(url)}},close(){throw Error('Should not close')}}; 
assert.equal(env.exportAppointmentToOutlook(base),true);
assert.deepEqual(opens,[['about:blank','_blank']]);
assert.equal(destinations.length,1);
assert.equal(exports,1);
pop=null;
assert.equal(env.exportAppointmentToOutlook(base),false);
assert.equal(exports,1);
assert.match(toasts.at(-1),/Allow pop-ups/);

const lap={type:'LAP',address:'1 Test Street',contactName:'Owner',contactNumber:'0400000000',date:later,time:'11:00'};
let saving=env.addAppointment(lap),concurrent=env.addAppointment(lap);
assert.equal(await concurrent,null);
days[today].calls=13;days[today].tasks.push({id:'new-task'});
resolveLink({id:'seller-id'});
const booked=await saving;
assert.equal(booked.prospectId,'seller-id');
assert.equal(days[today].calls,13);
assert.equal(days[today].tasks[0].id,'new-task');
assert.equal(days[today].appointments.length,1);
assert.equal((await env.addAppointment(lap)).id,booked.id);
assert.equal(writeDayCount,1);

env.editingAppointment={id:booked.id,sourceDate:today};
saving=env.editAppointment({...lap,time:'11:15'});
days[today].calls=17; days[today].appointments[0].outcome='Listed';
const newerEditor={id:'other-appointment',sourceDate:later};
env.editingAppointment=newerEditor;
resolveLink({id:'seller-id'});
const updated=await saving;
assert.equal(updated.time,'11:15');
assert.equal(updated.outcome,'Listed');
assert.equal(days[today].calls,17);
assert.equal(env.editingAppointment,newerEditor);

env.pendingFollowUpAppointment={id:booked.id,sourceDate:today};
env.followUpDate='2026-12-01';
await env.saveAppointmentFollowUp();
assert(env.pendingFollowUpAppointment);
assert.equal(days[today].appointments[0].followUpDate,undefined);
assert.match(toasts.at(-1),/current or future/);
env.followUpDate=later;
await env.saveAppointmentFollowUp();
assert.equal(days[today].appointments[0].followUpDate,later);
assert.equal(env.pendingFollowUpAppointment,null);
env.pendingFollowUpAppointment={id:'missing',sourceDate:today};
await env.saveAppointmentFollowUp();
assert.equal(toasts.at(-1),'Appointment could not be found');
console.log('PASS: Outlook isolation, launch status and OFI durations; concurrent appointment day merges, duplicate prevention, edit ownership and follow-up validation.');
