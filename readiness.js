// AGNT campaign readiness 3.0.0-rc.5
import {validDate,addDays,ownerUpdate,ownerWhatsAppDraft} from './operating-system-data.js';
// Offsets are calendar-day suggestions. Existing task dates always win.
const milestones=[
 ['contract','Confirm NSW contract for sale is ready','launch',-10,'Contract'],
 ['photo','Complete photography and floor plan','launch',-8],
 ['copy','Write and upload advertising copy','launch',-6],
 ['approval','Obtain final vendor advertising approval','launch',-4,'Vendor'],
 ['invoice','Issue marketing invoice','launch',-5,'Vendor'],
 ['paid','Confirm marketing payment','launch',-3],
 ['price','Confirm and update price guide','launch',-2],
 ['queue','Queue approved portal listings','launch',-1],
 ['live','Confirm launch on portals','launch',0],
 ['open','Hold first open home','launch',2],
 ['auction','Confirm auction arrangements','auction',-7],
 ['sale','Confirm sale and exchange','auction',0,'Contract'],
 ['inspect','Arrange pre-settlement inspection','settlement',-5,'Settlement'],
 ['handover','Confirm settlement and key handover','settlement',0,'Settlement']
];
export function campaignPlan(l,targets={},today){
  const launched=['Live','Under Offer','Sold','Settled'].includes(l.stage),sold=['Sold','Settled'].includes(l.stage);
  const dates={launch:l.launchDate,auction:l.auctionDate,settlement:l.settlementDate};
  for(const key of Object.keys(dates)){
    if(validDate(targets[key])&&!(key==='launch'&&launched||key==='auction'&&sold||key==='settlement'&&l.stage==='Settled'))dates[key]=targets[key];
  }
  const rows=milestones.flatMap(([key,title,anchor,offset,kind='Campaign'])=>{
    const tasks=l.tasks.filter(t=>t.title===title||t.templateKey==='Plan:'+key);
    const task=tasks.find(t=>t.status!=='done')||tasks[0];
    if(!task&&(key==='auction'&&!dates.auction||launched&&anchor==='launch'&&key!=='open'||sold&&key==='open'))return [];
    const done=task?.status==='done'||key==='sale'&&sold||key==='live'&&launched||key==='handover'&&l.stage==='Settled';
    const suggested=validDate(dates[anchor])?addDays(dates[anchor],offset):'';
    const due=task?.dueDate||suggested;
    const owner=task?.assignedToUid||(['approval','price','sale','live','auction'].includes(key)?l.leadUid:l.associateUid||l.leadUid);
    return [{key,title,task,done,owner,due,suggested,kind,overdue:Boolean(!done&&due&&due<today),blocker:!done&&!launched&&anchor==='launch'&&offset<0}];
  });
  const blockers=rows.filter(r=>r.blocker);
  return {dates,rows,blockers,contract:!!blockers.find(r=>r.key==='contract'),missed:!launched&&validDate(dates.launch)&&dates.launch<today};
}
export function vendorOutstanding(l){
  const open=l.tasks.filter(t=>t.status!=='done');
  return milestones.filter(([,title])=>open.some(t=>t.title===title)).map(([,title])=>title);
}

// Stage rules consume the existing checklist, campaign plan and inspection queue.
// Task due dates are prompts, never appointments. Only fixed labels leave this boundary.
export const playClosings=['','Happy to talk it through when it suits you.','Thanks, and please let me know if you have any questions.'];
export const agencyChecks=['Confirm approved provider check is complete','Confirm agency approval is recorded','Confirm required documents are on file'];
const stamp=d=>validDate(d)?new Date(d+'T12:00:00Z').toLocaleDateString('en-AU',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}):'';
const done=t=>t?.status==='done';
const labels={contract:'Contract readiness',photo:'Photography',copy:'Advertising copy',approval:'Advertising approval',invoice:'Marketing invoice issued',paid:'Marketing payment',price:'Price guide',queue:'Portal queue',live:'Portal launch',open:'First open home',auction:'Auction arrangements',sale:'Exchange',inspect:'Pre-settlement inspection arrangements',handover:'Settlement'};
export function clientReport(l,plan,s,today){
  const recorded=plan.rows.filter(r=>r.done&&r.task&&(!['sale','live','handover'].includes(r.key)));
  const facts=recorded.map(r=>labels[r.key]);
  if(['Live','Under Offer'].includes(l.stage))facts.push('Campaign live');
  if(['Sold','Settled'].includes(l.stage)&&validDate(l.exchangeDate)&&l.exchangeDate<=today)facts.push('Exchange on '+stamp(l.exchangeDate));
  if(l.stage==='Settled'&&(!l.settlementDate||l.settlementDate<=today))facts.push('Settlement recorded');
  const pending=plan.rows.filter(r=>!r.done&&(r.task||r.key==='contract'&&plan.contract)&&
    (l.stage==='Sold'?['inspect','handover'].includes(r.key):l.stage==='Settled'?false:l.stage==='Listed'||['auction','open','sale'].includes(r.key)));
  const next=[['Proposed launch',l.stage==='Listed'&&l.launchDate],['Auction date on file',['Listed','Live'].includes(l.stage)&&l.auctionDate],['Expected settlement',l.stage==='Sold'&&l.settlementDate]]
    .filter(([,d])=>validDate(d)&&d>=today).sort((a,b)=>a[1].localeCompare(b[1]))[0];
  // Use the vendor draft salutation, never the internal feedback, price or notes fields.
  const hello=ownerWhatsAppDraft({address:l.address,summary:s,variation:'salutation'});
  const visits=s.inspections?`We recorded ${s.inspections} inspection visit${s.inspections===1?'':'s'} from ${s.inspectedBuyers} buyer${s.inspectedBuyers===1?'':'s'} since ${stamp(s.sinceDay)}.`:'';
  return [hello,facts.length?'Recorded milestones\n• '+facts.join('\n• '):'',visits,
    s.feedbackGaps?'Buyers still without a recorded conversation after inspection – '+s.feedbackGaps+'.':'',
    pending.length?'Still to confirm\n• '+pending.slice(0,5).map(r=>labels[r.key]).join('\n• '):'',
    next?next[0]+' – '+stamp(next[1])+'.':'','What would you like me to cover in our next call?'].filter(Boolean).join('\n\n');
}
export function communicationPlan(l,{today,uid,plan,queue=[],now=Date.now(),summary}){
  if(!uid||!l.id||l.archived||l.importDraft||['Lost','Withdrawn'].includes(l.stage))return [];
  const lead=l.leadUid,assigned=l.tasks.some(t=>t.assignedToUid===uid);
  if(uid!==lead&&uid!==l.associateUid&&!assigned)return [];
  const rows=[],milestone=key=>plan.rows.find(r=>r.key===key),task=key=>milestone(key)?.task;
  const check=key=>l.tasks.find(t=>t.templateKey===key&&t.status!=='done')||l.tasks.find(t=>t.templateKey===key);
  const place=l.address.replace(/\s+/g,' '),listed=l.stage==='Listed',live=['Live','Under Offer'].includes(l.stage),sold=l.stage==='Sold';
  const s=summary||ownerUpdate(l,{today,now});
  const first=name=>typeof name==='string'&&/^[\p{L}’'-]{1,32}$/u.test(name?.trim().split(/\s+/)[0])?name.trim().split(/\s+/)[0]:'there';
  function add(code,title,reason,body,{role='Vendor',source,owner=source?.assignedToUid||lead,due=done(source)?'':source?.dueDate,anchor='',buyer,block='',route='',report=false,priority=false}={}){
    if(!owner||owner!==uid)return;
    const key=JSON.stringify([l.id,code,source?.id||'',anchor,buyer?.id||'']);
    const recipient=role==='Vendor'||role==='Buyer';
    const hello=recipient?'Hi '+first(buyer?.name||l.vendorName)+',':'Hi,';
    rows.push({code,key,title,reason,role,owner,due:validDate(due)?due:'',taskId:source?.id||'',buyerId:buyer?.id||'',ownerId:role==='Vendor'?'primary':'',
      body:report?body:hello+'\n\n'+body,block:!place?'Add the campaign address.':block,route:!place?'listing':route,report,priority});
  }
  const vendor=(code,title,why,body,opts)=>add(code,title,why,body,opts);
  if(['Pending','Listed'].includes(l.stage)){
    const photo=check('Listed:photography'),shoot=task('photo');
    if(!done(shoot)){
      const booked=done(photo),source=booked?shoot||photo:photo||shoot;
      if(source)add('photo',booked?'Check photography arrangements':'Arrange photography',booked?'Booking task complete · verify any change with the vendor':'Booking still open',
        booked?`Can we double-check photography access for ${place}? Please let me know if the agreed time needs to change.`:`What days and times would suit you for photography and a floor plan at ${place}?`,
        {source,anchor:[booked,source.dueDate],priority:!booked||!!shoot});
    }
    const contract=task('contract'),chase=check('Listed:contract');
    if(!done(contract)){
      add('contract','Check the contract','NSW contract readiness unconfirmed',`Could you confirm whether the contract for sale for ${place} is ready, and let us know what’s outstanding before launch?`,
        {role:'Conveyancer',source:contract||chase,owner:contract?.assignedToUid||chase?.assignedToUid||milestone('contract')?.owner||lead,due:contract?.dueDate||chase?.dueDate||milestone('contract')?.due,priority:true,route:'plan'});
    }else vendor('ready','Contract update','Readiness task complete',`We’ve recorded the contract as ready for ${place}. I’ll check the remaining launch steps with you.`,{source:contract});
    const invoice=task('invoice'),paid=task('paid');
    if(done(paid))vendor('paid','Acknowledge payment','Payment confirmation task complete',`Thanks for arranging the marketing payment for ${place}. We’ve marked that step complete.`,{source:paid});
    else if(done(invoice)){
      const link=l.links.some(x=>{
        if(!/^marketing (invoice|payment)$/i.test(String(x?.label||'').trim()))return false;
        try{const u=new URL(x.url);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}
      });
      vendor('invoice','Follow up marketing','Invoice task complete · payment unconfirmed',`Could you let me know if you received the marketing invoice for ${place}? If you need it again, I can arrange that through our usual channel.`,
        {source:paid||invoice,block:link?'':'Add an HTTPS reference labelled Marketing invoice. The link stays internal.',route:'link',priority:true});
    }else if(invoice)add('issue','Arrange marketing invoice','Invoice task open',`Can you confirm when the marketing invoice for ${place} is ready for the vendor?`,{role:'Team',source:invoice,priority:true});
    const approval=task('approval');
    if(!done(approval)&&(approval||done(task('copy'))))vendor('approval','Request ad approval','Approval outstanding',`Could you review the advertising for ${place} through our usual channel and reply with your approval or changes?`,
      {source:approval,block:done(task('copy'))?'':'Complete the advertising copy and upload step first.',route:'plan',priority:true});
    if(done(task('queue')))vendor('queued','Portal update','Queue task complete',`We’ve queued the advertising for ${place}. I’ll confirm when it’s live.`,
      {source:task('queue'),block:plan.contract||!done(approval)?'Confirm contract readiness and vendor approval first.':'',route:'plan'});
    if(plan.missed)add('delay','Reset launch timing','Target passed without a live campaign',`Let’s review the launch timing for ${place}. What still needs to be confirmed before we agree a new date?`,
      {role:'Team',due:plan.dates.launch,anchor:plan.dates.launch,route:'plan',priority:true});
  }
  if(live){
    if(validDate(l.launchDate)&&l.launchDate<=today)vendor('live','Launch update','Live stage and launch date on file',`The campaign for ${place} is live. I’ll keep you posted on buyer interest.`,{anchor:l.launchDate,due:l.launchDate,priority:true});
    if(task('open')&&!done(task('open')))vendor('open','First open home','Open home task pending · no appointment inferred',`Could we confirm a suitable time and access for the first open home at ${place}?`,{source:task('open'),priority:true});
    const feedback=check('Live:vendor-report');
    if(s.inspections&&!done(feedback))vendor('feedback','Inspection update',s.feedbackGaps?`${s.feedbackGaps} without a recorded callback`:'Inspection visits recorded',clientReport(l,plan,s,today),
      {source:feedback,report:true,anchor:[s.sinceDay&&s.lastCall?s.lastCall.at:0,s.inspections,s.inspectedBuyers,s.feedbackGaps,latestVisit(l.buyers,today)],priority:true});
    if(s.offers)vendor('offer','Discuss an offer','Active offer recorded · no names or prices shared',`There’s an offer to discuss for ${place}. When would suit you for a private call to go through it?`,
      {source:check('Under Offer:offer'),anchor:[s.offers,l.buyers.filter(b=>b.madeOffer||b.offer>0||b.status==='Offer received').map(b=>b.id).sort()],priority:true});
    if(l.stage==='Live'&&validDate(l.auctionDate)&&l.auctionDate>=today)vendor('auction','Auction arrangements','Upcoming date on the campaign',`We have ${stamp(l.auctionDate)} down for the auction at ${place}. Can we confirm the arrangements together?`,
      {source:task('auction'),anchor:l.auctionDate,due:task('auction')?.dueDate||addDays(l.auctionDate,-7),priority:true});
  }
  if(live||listed){
    const byBuyer=new Map(l.buyers.map(b=>[b.id,b])),tasks=new Map(l.tasks.map(t=>[t.id,t]));
    for(const q of queue){
      const buyer=byBuyer.get(q.buyerId),source=tasks.get(q.taskId);
      if(!buyer||buyer.doNotContact||!source&&uid!==lead)continue;
      const visit=latestVisit([buyer],today);
      add('buyer',visit?'Inspection follow-up':'Buyer follow-up',visit?'Visit recorded · '+stamp(visit):'Your buyer task is due',
        visit?`Thanks for coming through ${place}. What did you think? Happy to check anything you’d like to know.`:`Just checking in about ${place}. Is there anything you’d like me to follow up?`,
        {role:'Buyer',buyer,source,due:q.dueDate||visit,anchor:visit||q.dueDate,priority:true});
    }
  }
  if(sold){
    if(validDate(l.exchangeDate)&&l.exchangeDate<=today)vendor('exchange','Exchange update','Sold stage and exchange date recorded',`Congratulations on exchange for ${place} on ${stamp(l.exchangeDate)}. I’ll keep you updated as we work towards settlement.`,{anchor:l.exchangeDate,due:l.exchangeDate,priority:true});
    const inspect=task('inspect');
    if(!done(inspect))add('inspect','Arrange final inspection','Confirm timing with the conveyancer',`Could we arrange the pre-settlement inspection for ${place}? Please confirm a suitable time and access.`,
      {source:inspect,role:'Conveyancer',anchor:l.settlementDate,due:inspect?.dueDate||milestone('inspect')?.due,block:l.settlementDate&&l.settlementDate>=today?'':'Check the expected settlement date first.',route:'stage',priority:true});
    add('settlement','Verify settlement','Expected date alone does not establish settlement',`Could you let us know once settlement for ${place} is confirmed and advise when keys can be released?`,
      {role:'Conveyancer',source:task('handover'),anchor:l.settlementDate,due:l.settlementDate,block:l.settlementDate?'':'Add the expected settlement date first.',route:'stage',priority:true});
  }
  if(l.stage==='Settled'&&(!l.settlementDate||l.settlementDate<=today)){
    vendor('settled','Settlement update','Settled stage recorded',`Congratulations on settlement for ${place}. Please let me know if you have any questions about the handover.`,{anchor:l.settlementDate,due:l.settlementDate,priority:true});
    vendor('after','After-sale check-in','Client care after settlement',`How has everything gone since settlement for ${place}? Is there anything else I can help you with?`,{source:check('Settled:review'),due:validDate(l.settlementDate)?addDays(l.settlementDate,2):'',anchor:l.settlementDate,priority:true});
  }
  if(!rows.some(r=>r.report)&&['Listed','Live','Under Offer','Sold','Settled'].includes(l.stage)){
    const body=clientReport(l,plan,s,today);
    vendor('report','Vendor report','Review recorded milestones and next steps',body,{report:true,anchor:[l.stage,s.inspections,s.feedbackGaps,latestVisit(l.buyers,today),plan.rows.filter(r=>r.done).map(r=>r.key),l.launchDate,l.auctionDate,l.settlementDate]});
  }
  return rows;
}
function latestVisit(buyers,today){
  let latest='';
  for(const b of buyers)for(const d of [b.inspectedDate,...(b.openHomeVisits||[]).map(v=>v.date)])if(validDate(d)&&d<=today&&d>latest)latest=d;
  return latest;
}

