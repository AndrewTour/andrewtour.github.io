import assert from 'node:assert/strict';
import {normaliseListing,validateListing,applyChecklist,transition,actionQueue,listingGci,listingCommission,listingReferralFee,updateListingReferralFee,gciSummary,prepareOperation,mergeVisible,assertRevision,validDate,SETTLEMENT_PERIODS,settlementDateFor,settlementPeriodFor,campaignNextMove,ownerUpdate,ownerWhatsAppDraft,ownerWhatsAppNumber,inspectionFollowupQueue} from './operating-system-data.js';
let sequence=0;const id=()=>String(++sequence),today='2026-12-02';
const base=normaliseListing({id:'house',createdBy:'a',createdDate:today,address:'49 The Crescent',vendorName:'Vendor',leadUid:'a',estimate:1100000,feeRate:2,splits:[{uid:'a',percent:60},{uid:'b',percent:40}]});
assert.equal(validateListing(base,today),'');assert(validateListing({...base,estimate:Infinity},today).includes('valid'));
assert.equal(listingGci(base),20000);
let listing=applyChecklist(base,today,id);assert.equal(listing.tasks.length,2);assert(listing.tasks.every(t=>t.assignedToUid==='a'));
listing=transition(listing,'Listed',today,'a',id);assert.equal(listing.listedDate,today);assert.equal(listing.tasks.length,5);assert.equal(applyChecklist(listing,today,id).tasks.length,5);
listing=transition(listing,'Live',today,'a',id);assert.equal(listing.launchDate,today);assert.equal(listing.tasks.length,8);
const withAssociate=applyChecklist({...base,stage:'Listed',associateUid:'b'},today,id);assert(withAssociate.tasks.some(t=>t.assignedToUid==='b'));
assert.equal(actionQueue([withAssociate],{uid:'b',date:today}).length,0);
assert.equal(actionQueue([withAssociate],{uid:'b',date:'2026-12-03'}).length,2);
const sold=normaliseListing({...base,id:'sold',stage:'Sold',salePrice:1650000,exchangeDate:today});
assert.deepEqual(listingCommission(sold),{includingGst:33000,excludingGst:30000});
assert.deepEqual(listingCommission({...sold,feeType:'fixed',fixedFee:27500.75}),{includingGst:27500.75,excludingGst:25000.68});
assert.equal(listingCommission({...sold,feeRate:0}),null);
const referral=updateListingReferralFee(sold,{payable:true,recipient:' Example Referrer ',kind:'percent',amount:'12.5'},'a',id);
assert.deepEqual(listingReferralFee(referral),{payable:true,recipient:'Example Referrer',kind:'percent',amount:12.5});
assert.equal(listingGci(referral),listingGci(sold));
const referralOp=prepareOperation(sold,referral,{uid:'a',scope:'team',today,makeId:id});
assert.deepEqual(listingReferralFee(JSON.parse(JSON.stringify(referralOp.record))),listingReferralFee(referral));
assert.equal(updateListingReferralFee(referral,listingReferralFee(referral),'a',id),referral);
assert.equal(listingReferralFee(updateListingReferralFee(referral,{payable:false},'a',id)).payable,false);
assert.equal(listingReferralFee(sold).payable,false);
assert.throws(()=>updateListingReferralFee(sold,{payable:true,kind:'fixed',amount:'25'},'a',id),/payable to/);
assert.throws(()=>updateListingReferralFee(sold,{payable:true,recipient:'Referrer',kind:'fixed',amount:'-1'},'a',id),/above/);
assert.throws(()=>updateListingReferralFee(sold,{payable:true,recipient:'Referrer',kind:'percent',amount:101},'a',id),/up to 100/);
console.log('PASS: commission including and excluding GST, validated referral audit entry, unchanged GCI and persistence.');
const settled=normaliseListing({...sold,id:'settled',stage:'Settled',settlementDate:today});
const conditional=normaliseListing({...base,id:'offer',stage:'Under Offer'});
const lost=normaliseListing({...base,id:'lost',stage:'Lost'});
let total=gciSummary([base,sold,settled,conditional,lost],{today,period:'fy'});
assert.deepEqual([total.forecast,total.conditional,total.exchanged,total.settled],[20000,20000,30000,30000]);
let agent=gciSummary([base,sold,settled,conditional],{today,period:'fy',mine:true,uid:'b'});
assert.deepEqual([agent.forecast,agent.conditional,agent.exchanged,agent.settled],[8000,8000,12000,12000]);
const old=normaliseListing({...sold,id:'old',exchangeDate:'2025-06-30'});assert.equal(gciSummary([old],{today,period:'fy'}).rows.length,0);
assert.equal(gciSummary([old],{today,period:'all'}).rows.length,1);
assert.equal(validateListing({...sold,exchangeDate:'2026-12-03'},today).includes('on or before'),true);
assert(validateListing({...settled,settlementDate:'2026-12-01'},today).includes('before exchange'));
assert(validateListing({...base,splits:[{uid:'a',percent:90}]},today).includes('100%'));
assert(validateListing({...base,splits:[{uid:'a',percent:50},{uid:'a',percent:50}]},today).includes('once'));
assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2024-02-29'),true);
const op=prepareOperation(null,base,{uid:'a',scope:'team',today,makeId:id});assert.equal(op.expectedRevision,0);assert.equal(op.record.revision,1);assert.equal(op.record.lastOperationId,op.id);
const edit=prepareOperation(op.record,{...op.record,notes:'offline edit'},{uid:'a',scope:'team',today,makeId:id});assert.equal(edit.expectedRevision,1);assert.equal(edit.record.revision,2);
assert.equal(mergeVisible([base],[op,edit])[0].notes,'offline edit');
assert.throws(()=>assertRevision(2,1),e=>e.code==='os/conflict');assert.doesNotThrow(()=>assertRevision(1,1));
assert.throws(()=>prepareOperation(base,{...base,tasks:Array(151).fill({})},{uid:'a',scope:'team',today,makeId:id}),/capacity/);
assert.equal(actionQueue([{...withAssociate,stage:'Lost'}],{mine:false}).length,0);
assert.equal(actionQueue([{...withAssociate,tasks:withAssociate.tasks.map(t=>({...t,status:'done'}))}],{mine:false}).length,0);
console.log('PASS: stage/checklist idempotency; associate fallback/delegation; due actions; date validation; GCI buckets/FY/allocations; offline revision ordering; conflict detection; capacity protection.');
// Exercise the actual service-worker installation with every packaged app-shell asset.
const fs=await import('node:fs/promises'),vm=await import('node:vm'),path=await import('node:path');
const directory=path.dirname(new URL(import.meta.url).pathname),workerSource=await fs.readFile(directory+'/service-worker.js','utf8');
async function installWorker({missing='',corrupt=''}={}){
 const handlers={},data=new Map();
 const caches={keys:async()=>[...data.keys()],delete:async key=>data.delete(key),open:async name=>{if(!data.has(name))data.set(name,new Map());const cache=data.get(name);return {put:async(key,response)=>cache.set(key,response),match:async key=>cache.get(key)?.clone()}}};
 const fetch=async address=>{const url=new URL(typeof address==='string'?address:address.url);if(url.origin==='https://www.gstatic.com')return new Response('mock firebase SDK');const relative=url.pathname.replace('/agnt/','');if(relative===missing)return new Response('missing',{status:404});const body=relative===corrupt?'wrong release':await fs.readFile(path.join(directory,relative));return new Response(body)};
 const environment={URL,Response,Promise,AbortController,setTimeout,clearTimeout,fetch,caches,console,self:{location:{href:'https://agnt.test/agnt/service-worker.js',origin:'https://agnt.test'},addEventListener:(name,callback)=>handlers[name]=callback}};
 vm.runInNewContext(workerSource,environment);let installation;handlers.install({waitUntil:promise=>installation=promise});await installation;return {data,handlers};
}
const worker=await installWorker();assert.equal(worker.data.get('agnt-main:/agnt/:v2.30.39-main-rc1').size,30);assert.equal(worker.data.get('agnt-sdk-11.10.0').size,3);
let navigation;worker.handlers.fetch({request:{method:'GET',url:'https://agnt.test/agnt/',mode:'navigate'},respondWith:promise=>navigation=promise});assert((await(await navigation).text()).includes('app.js?v=2.30.39-main-rc1'));
await assert.rejects(installWorker({missing:'icons/icon-192.png'}),/Asset request failed/);
assert.equal((await installWorker({missing:'android/setup.html'})).data.get('agnt-main:/agnt/:v2.30.39-main-rc1').size,30);
await assert.rejects(installWorker({missing:'campaign-walkthrough.js'}),/Asset request failed/);
assert.equal((await installWorker({missing:'android/AGNT-Bulk-SMS.prf.xml'})).data.get('agnt-main:/agnt/:v2.30.39-main-rc1').size,30);
worker.handlers.fetch({request:{method:'GET',url:'https://agnt.test/agnt/android/setup.html',mode:'navigate'},respondWith:promise=>navigation=promise,waitUntil:()=>{}});
assert.match(await(await navigation).text(),/AGNT-Bulk-SMS[.]prf[.]xml/);

await assert.rejects(installWorker({corrupt:'runtime.js'}),/Runtime script mismatch/);
await assert.rejects(installWorker({corrupt:'campaign-walkthrough.js'}),/Campaign walkthrough release mismatch/);
await assert.rejects(installWorker({corrupt:'prospecting-storage.js'}),/Archive engine release mismatch/);
console.log('PASS: actual service-worker complete app-shell installation, SDK cache, offline navigation and rejection of missing/mismatched release assets.');

worker.data.set('agnt-v1.46.65-siri',new Map());
worker.data.set('agnt-main:/agnt/:vprevious',new Map());
worker.data.set('agnt-beta:/agnt/:vprevious',new Map());
worker.data.set('agnt-beta:/another-staging/:vprevious',new Map());
let activation;worker.handlers.activate({waitUntil:p=>activation=p});await activation;
assert(worker.data.has('agnt-v1.46.65-siri'));
assert(worker.data.has('agnt-beta:/another-staging/:vprevious'));
assert(worker.data.has('agnt-beta:/agnt/:vprevious'));
assert(!worker.data.has('agnt-main:/agnt/:vprevious'));
assert(worker.data.has('agnt-sdk-11.10.0'));
for(const section of ['AGNT-beta/','AGNT-staging/','MNGR/','other-page.html']){
  worker.handlers.fetch({request:{method:'GET',url:'https://agnt.test/agnt/'+section,mode:'navigate'},respondWith:()=>assert.fail('Took over another path: '+section)});
}
for(const android of ['setup.html','android/setup.html']){
  let response;worker.handlers.fetch({request:{method:'GET',url:'https://agnt.test/agnt/'+android,mode:'navigate'},respondWith:p=>response=p,waitUntil:()=>{}});assert.match(await(await response).text(),/AGNT-Bulk-SMS[.]prf[.]xml/);
}
console.log('PASS: production shell leaves sibling paths alone and preserves Beta, legacy and SDK caches.');

const {suggestedCampaignBuyers,nextCampaignStage,campaignNextDate}=await import('./operating-system-data.js');
const buyer={id:'buyer',name:'Eligible buyer',buyerProfileActive:true,buyerStage:'Looking',buyerSuburbs:['Toongabbie'],buyerBudgetMin:1000000,buyerBudgetMax:1400000,temperature:'Hot'};
const marketListing={...base,suburb:'Toongabbie'};
assert.equal(suggestedCampaignBuyers(marketListing,[buyer],{uid:'a'}).length,1);
for(const changed of [{buyerBudgetMax:1000000},{buyerSuburbs:['Parramatta']},{archived:true},{buyerStage:'Purchased'},{buyerProfileArchived:true}])assert.equal(suggestedCampaignBuyers(marketListing,[{...buyer,...changed}],{uid:'a'}).length,0);
assert.equal(suggestedCampaignBuyers({...marketListing,estimate:0},[buyer],{uid:'a'}).length,0);
assert.equal(suggestedCampaignBuyers(marketListing,[buyer],{uid:'a',excludedIds:new Set(['buyer'])}).length,0);
assert.equal(suggestedCampaignBuyers({...marketListing,buyers:[{contactId:'buyer',contactOwnerUid:'a'}]},[buyer],{uid:'a'}).length,0);
assert.equal(nextCampaignStage('Pitched'),'Pending');assert.equal(nextCampaignStage('Settled'),'');
assert.deepEqual(campaignNextDate({...base,launchDate:'2026-12-05',auctionDate:'2026-12-20'},today),['Launch','2026-12-05']);
assert.equal(actionQueue([{...withAssociate,stage:'Settled'}],{mine:false}).length,withAssociate.tasks.length);
assert.equal(actionQueue([{...withAssociate,stage:'Withdrawn'}],{mine:false}).length,0);
console.log('PASS: explicit buyer matching/exclusions/deduplication, next-stage/dates and post-settlement action continuity.');

const {buyerCallBrief}=await import('./operating-system-data.js');
const briefListing={buyers:[
  {id:'withdrawn',name:'Former buyer',status:'Not proceeding',offer:1900000},
  {id:'contract',name:'Contract buyer',status:'Contract requested'},
  {id:'offer',name:'Offer buyer',status:'Negotiating',offer:1700000}],
  tasks:[{relatedBuyerId:'contract',dueDate:'2026-12-06',status:'open'},
    {relatedBuyerId:'contract',dueDate:'2026-12-03',status:'open'},
    {relatedBuyerId:'offer',dueDate:'2026-12-01',status:'done'}]};
const brief=buyerCallBrief(briefListing);
assert.equal(brief.activeCount,2);
assert.equal(brief.highestOffer,1700000);
assert.deepEqual(brief.rows.map(row=>row.buyer.id),['offer','contract','withdrawn']);
assert.deepEqual(brief.missingFollowups.map(row=>row.buyer.id),['offer']);
assert.equal(brief.rows[1].followup.dueDate,'2026-12-03');
assert.equal(buyerCallBrief({buyers:[],tasks:[]}).highestOffer,0);
console.log('PASS: vendor call brief, buyer priority and outstanding follow-ups.');

const archived=normaliseListing({...base,archived:true,archivedAt:123,archivedBy:'a'});
assert.equal(archived.archived,true);
assert.equal(normaliseListing(base).archived,false);
assert.equal(actionQueue([{...archived,tasks:[{id:'due',title:'Call',dueDate:today,status:'open',assignedToUid:'a'}]}],{uid:'a',date:today}).length,0);
assert.equal(gciSummary([archived],{period:'all',today}).forecast,listingGci(base));
assert.equal(prepareOperation(archived,{...archived,notes:'retained'},{scope:'test',uid:'a',today,makeId:id}).record.archived,true);
console.log('PASS: archive is preserved across normalisation/saves; actions hidden; historical GCI retained.');

// Unrelated successful writes must not compare the entire prospecting archive.
const {createSyncHealth}=await import('./sync-health.js');
const auditHealth=createSyncHealth();let auditComparisons=0,auditMatch=false;
const auditReconcile={serverVerified:true,pending:false,matches:()=>{auditComparisons++;return auditMatch}};
assert.equal(auditHealth.reconcileProspecting(auditReconcile),false);assert.equal(auditComparisons,0);
auditHealth.finish(auditHealth.start('prospecting'),new Error('Cloud data changed'));
const auditWrite=auditHealth.start('days');
assert.equal(auditHealth.reconcileProspecting(auditReconcile),false);
auditHealth.finish(auditWrite);
assert.equal(auditHealth.reconcileProspecting({...auditReconcile,pending:true}),false);
assert.equal(auditHealth.reconcileProspecting({...auditReconcile,serverVerified:false}),false);
assert.equal(auditComparisons,0);
assert.equal(auditHealth.reconcileProspecting(auditReconcile),false);assert.equal(auditComparisons,1);
auditMatch=true;assert.equal(auditHealth.reconcileProspecting(auditReconcile),true);
assert.equal(auditHealth.reconcileProspecting(auditReconcile),false);assert.equal(auditComparisons,2);
console.log('PASS: no archive comparison without a verifiable conflict; mismatches persist and exact matches reconcile.');

assert.deepEqual(SETTLEMENT_PERIODS,[28,35,42,72,90]);
assert.deepEqual(SETTLEMENT_PERIODS.map(n=>settlementDateFor('2026-12-19',n)),['2027-01-16','2027-01-23','2027-01-30','2027-03-01','2027-03-19']);
assert.equal(settlementDateFor('2028-02-01',28),'2028-02-29');
assert.equal(settlementDateFor('2026-10-03',28),'2026-10-31');
assert.equal(settlementDateFor('2026-02-30',42),'');
assert.equal(settlementDateFor('',42),'');
assert.equal(settlementDateFor('2026-12-19',30),'');
assert.equal(settlementPeriodFor('2026-12-19','2027-01-30'),42);
assert.equal(settlementPeriodFor('2026-12-19','2027-01-31'),0);
assert.equal(validateListing({...sold,settlementDate:'2027-01-30'},today),'');
assert.match(validateListing({...sold,stage:'Settled',settlementDate:'2027-01-30'},today),/on or before today/);
console.log('PASS settlement calendar-day offsets, invalid dates, custom date detection and expected versus actual stage validation');

const movesToday='2026-12-08', opts={uid:'a',today:movesToday};
const evidenceBuyer={id:'buyer1',phone:'0400 000 000',name:'Mia',status:'Inspected',contractTaken:true,inspectedDate:'2026-12-05'};
const moveListing={...base,stage:'Live',buyers:[evidenceBuyer],tasks:[]};
const move=(buyers=moveListing.buyers,tasks=[],patch={},options={})=>campaignNextMove({...moveListing,buyers,tasks,...patch},{...opts,...options});
const recorded={id:'promise',title:'Call buyer',relatedBuyerId:'buyer1',assignedToUid:'a',kind:'Buyer',dueDate:'2026-12-08',status:'open'};
assert.equal(move().evidence,'Contract taken');
assert.equal(move().date,'2026-12-05');
assert.equal(move([{...evidenceBuyer,inspectedDate:'',openHomeVisits:[{date:'2026-12-05'},{date:'2026-12-10'}]}]).date,'2026-12-05');
assert.equal(move([{...evidenceBuyer,inspectedDate:'2026-11-21'}]),null);
assert.equal(move([{...evidenceBuyer,inspectedDate:'2026-12-09'}]),null);
assert.equal(move([{...evidenceBuyer,phone:'x'}]),null);
assert.equal(move([{...evidenceBuyer,status:'Not proceeding'}],[recorded]),null);
assert.equal(move([{...evidenceBuyer,status:'Successful buyer'}],[recorded]),null);
assert.equal(move([{...evidenceBuyer,contactOwnerUid:'a',contactId:'dnc'}],[recorded],{},{excludedIds:new Set(['dnc'])}),null);
assert.equal(move(undefined,[],{stage:'Sold'}),null);
assert.equal(move(undefined,[],{archived:true}),null);
assert.equal(move(undefined,[],{importDraft:true}),null);
assert.equal(move(undefined,[],{leadUid:'z'}),null);
assert.equal(move(undefined,[recorded],{leadUid:'z'}).task.id,'promise');
assert.equal(move(undefined,[{...recorded,assignedToUid:'b'}]),null);
assert.equal(move(undefined,[{...recorded,dueDate:'2026-12-10'}]).task.dueDate,'2026-12-10');
assert.equal(move(undefined,[{...recorded,kind:'Contract'}]),null);
assert.equal(move(undefined,[{...recorded,status:'done',completedAt:Date.parse('2026-12-04T14:01:00Z')}]),null);
assert.equal(move([{...evidenceBuyer,callbackAt:Date.parse('2026-12-04T14:01:00Z')}]),null);
assert.equal(move([{...evidenceBuyer,callbackAt:Date.parse('2026-12-04T14:01:00Z'),inspectedDate:'2026-12-06'}]).date,'2026-12-06');
assert.equal(move([evidenceBuyer,{...evidenceBuyer,id:'buyer2',offer:1500000}]).buyer.id,'buyer2');
assert.equal(move([evidenceBuyer,{...evidenceBuyer,id:'buyer2',offer:1500000}],[recorded]).task.id,'promise');
console.log('PASS Next Move evidence, roles, no-contact/closed records, dates, completed calls and task precedence');

const ownerToday='2026-12-08',ownerNow=Date.parse('2026-12-08T04:00:00Z'),lastCallAt=Date.parse('2026-12-05T03:00:00Z');
const ownerBase={...moveListing,history:[
  {type:'vendor-call',at:lastCallAt,outcome:'Connected',vendorName:'Owner'},
  {type:'vendor-call',at:Date.parse('2026-12-07T03:00:00Z'),outcome:'No answer'},
  {type:'vendor-call',at:ownerNow+100,outcome:'Connected'},
  {type:'buyer-call',sourceCallId:'prior',at:lastCallAt-1,outcome:'Connected',buyerId:'one',message:'Buyer call · One · Connected\nPrior note'},
  {type:'buyer-call',sourceCallId:'blank',at:lastCallAt+1,outcome:'Connected',buyerId:'one',message:'Buyer call · One · Connected'},
  {sourceCallId:'legacy',at:lastCallAt+1,outcome:'',message:'Buyer call · Other buyer · Connected · Follow-up completed\nBring the vendor feedback'},
  {type:'buyer-call',sourceCallId:'one',at:ownerNow-100,outcome:'Connected',buyerId:'one',buyerName:'One',message:'Buyer call · One · Connected\nAsked about access.'},
  {type:'buyer-call',sourceCallId:'no',at:ownerNow-1,outcome:'No answer',buyerId:'two',message:'Buyer call · Two · No answer\nDo not treat this as buyer feedback'},
  {sourceCallId:'legacy',at:lastCallAt+1,message:'Buyer call · Other buyer · Connected\nDuplicate'},
  {at:ownerNow-1,message:'Buyer call · Text only · Connected\nUnverified'},
],buyers:[
  {id:'one',status:'Inspected',contractTaken:true,inspectedDate:'2026-12-06',openHomeVisits:[{date:'2026-12-05',time:'11:00'},{date:'2026-12-06',time:'10:00'},{date:'2026-12-06',time:'10:00'},{date:'2026-12-06',time:'14:00'},{date:'2026-12-06'},{date:'2026-12-10',time:'09:00'}]},
  {id:'two',status:'Offer received',inspectedDate:'2026-12-07'},
  {id:'three',status:'Not proceeding',contractTaken:true,madeOffer:true,inspectedDate:'2026-12-03'},
],tasks:[
  {...recorded,relatedBuyerId:'one'},
  {...recorded,id:'future',relatedBuyerId:'one',dueDate:'2026-12-09'},
  {...recorded,id:'done',relatedBuyerId:'two',status:'done'},
  {...recorded,id:'inactive',relatedBuyerId:'three'}
]};
const ownerOpts={today:ownerToday,now:ownerNow},owner=ownerUpdate(ownerBase,ownerOpts);
assert.equal(owner.lastCall.at,lastCallAt);
assert.equal(owner.sameDayVisits,1);
assert.equal(owner.inspections,3);assert.equal(owner.inspectedBuyers,2);
assert.equal(owner.feedbackGaps,1);
assert.equal(owner.contracts,1);assert.equal(owner.offers,1);assert.equal(owner.dueBuyerTasks,1);
assert.deepEqual(owner.feedback.map(x=>[x.buyerName,x.note]),[['One','Asked about access.'],['Other buyer','Bring the vendor feedback']]);
const week=ownerUpdate({...ownerBase,history:[]},ownerOpts);
assert.equal(week.sinceDay,'2026-12-02');assert.equal(week.lastCall,null);assert.equal(week.inspections,5);assert.equal(week.sameDayVisits,0);
const sydney=ownerUpdate({...ownerBase,history:[{type:'vendor-call',outcome:'Connected',at:Date.parse('2026-12-05T14:00:00Z')}]},ownerOpts);
assert.equal(sydney.sinceDay,'2026-12-06');assert.equal(sydney.sameDayVisits,2);
console.log('PASS Owner Update Sydney boundary, no-answer fallback, visit dedupe, current snapshots, verified feedback and due tasks');

assert.equal(ownerWhatsAppNumber('0401 234 567'),'61401234567');
assert.equal(ownerWhatsAppNumber('+61 (4) 0123 4567'),'61401234567');
assert.equal(ownerWhatsAppNumber('61401234567'),'61401234567');
assert.equal(ownerWhatsAppNumber('02 9260 0000'),'61292600000');
assert.equal(ownerWhatsAppNumber('+64 21 123 4567'),'64211234567');
for(const invalid of ['+61 (0) 401 234 567','bad number','16105551234','0400000000 ext 22','0400000000/0400111111',''])assert.equal(ownerWhatsAppNumber(invalid),'');
const whatsappSummary=ownerUpdate({...ownerBase,buyers:ownerBase.buyers.map(b=>b.id==='two'?{...b,callbackAt:ownerNow-1,callbackOutcome:'No answer',offer:1250000,interestLevel:'High'}:b)},ownerOpts);
assert.equal(whatsappSummary.spoken,1);assert.equal(whatsappSummary.awaiting,1);
const whatsapp=(summary,variation)=>ownerWhatsAppDraft({address:'7 Example Street',summary,variation});
const quick=whatsapp(whatsappSummary,'quick'), full=whatsapp(whatsappSummary,'full'), offersFirst=whatsapp(whatsappSummary,'offers');
assert.match(quick,/we spoke with 1 buyer/);assert.match(quick,/waiting to connect with 1 buyer/);
assert.match(quick,/1 buyer has a recorded offer \(\$1,250,000\)/);assert.match(quick,/1 buyer has taken a contract/);
assert.match(full,/3 inspection visits from 2 buyers/);assert.match(full,/strong interest/);
assert(offersFirst.indexOf('Current buyer position')<offersFirst.indexOf('we spoke'));
assert(!full.includes('Asked about access.')&&!full.includes('Other buyer'));
const priced={...whatsappSummary,offers:3,prices:[[1420000,1],[1370000,1]],unpriced:1};
assert.match(whatsapp(priced,'offers'),/\$1,420,000, \$1,370,000, 1 without a recorded price/);
const noActivity=ownerUpdate({...ownerBase,buyers:[],history:[],tasks:[]},ownerOpts);
assert.match(whatsapp(noActivity,'full'),/No new inspections or linked buyer calls/);
assert.match(whatsapp(noActivity,'quick'),/No offers are recorded yet/);
console.log('PASS WhatsApp summaries: number validation, three templates, connected vs attempted, amount coverage and no private notes');

const callbackListing={...moveListing,buyers:[
  {...evidenceBuyer,id:'new'}, {...evidenceBuyer,id:'mine'}, {...evidenceBuyer,id:'future'}, {...evidenceBuyer,id:'other'},
  {...evidenceBuyer,id:'old',inspectedDate:'2026-11-01'},
  {...evidenceBuyer,id:'handled',callbackAt:Date.parse('2026-12-06T00:00:00Z')},
  {...evidenceBuyer,id:'dnc',contactId:'local-dnc',contactOwnerUid:'a'},
  {...evidenceBuyer,id:'closed',status:'Not proceeding'}
],tasks:[
  {...recorded,id:'my-first',relatedBuyerId:'mine',dueDate:'2026-12-06'},
  {...recorded,id:'my-second',relatedBuyerId:'mine',dueDate:'2026-12-07'},
  {...recorded,id:'not-due',relatedBuyerId:'future',dueDate:'2026-12-09'},
  {...recorded,id:'not-mine',relatedBuyerId:'other',assignedToUid:'b'}
]};
assert.deepEqual(inspectionFollowupQueue(callbackListing,{...opts,excludedIds:new Set(['local-dnc'])}).map(r=>[r.buyerId,r.taskId]),[['mine','my-first'],['new',''],['old','']]);
assert.deepEqual(inspectionFollowupQueue(callbackListing,{...opts,uid:'b'}).map(r=>r.buyerId),['other']);
assert.deepEqual(inspectionFollowupQueue({...callbackListing,stage:'Sold'},opts),[]);
assert.deepEqual(inspectionFollowupQueue(callbackListing,{...opts,excludedBuyerIds:new Set(['new','mine','dnc'])}).map(r=>r.buyerId),['old']);
assert.deepEqual(inspectionFollowupQueue(callbackListing,{...opts,uid:'b',includeTeamUnassigned:true}).map(r=>r.buyerId),['other','dnc','new','old']);
assert.deepEqual(inspectionFollowupQueue({...callbackListing,leadUid:'z'},{...opts,includeTeamUnassigned:true,excludedIds:new Set(['local-dnc'])}).map(r=>r.buyerId),['mine','new','old']);
assert.deepEqual(inspectionFollowupQueue({...callbackListing,buyers:[{...evidenceBuyer,id:'undated',inspectedDate:'',openHomeVisits:[{time:'10:00'}]},{...evidenceBuyer,id:'future-visit',inspectedDate:'2026-12-09'}],tasks:[]},{...opts,includeTeamUnassigned:true}),[]);
console.log('PASS callback run ordering, one per buyer, date/assignment/evidence and no-contact exclusions');

const {suggestImportCampaign,importLinkBlock,prepareImportLink}=await import('./operating-system-data.js');
const received=normaliseListing({id:'incoming',importDraft:true,address:'2/12 Paperbark Lane',suburb:'Marsden Park',vendorName:'Vendor details required',stage:'Pitched',leadUid:'a',splits:[{uid:'a',percent:100}],importBuyers:[{id:'visitor',name:'Test Visitor',phone:'0400000000',email:'test@example.test',openHomeVisits:[{date:'2026-12-02',time:'09:00'}]}]});
const target=normaliseListing({id:'target',address:'2/12 Paperbark Way',suburb:'Marsden Park',vendorName:'Fixture Owner',stage:'Pitched',leadUid:'a',splits:[{uid:'a',percent:100}],revision:4});
assert.equal(suggestImportCampaign(received,[{...target,id:'different-unit',address:'3/12 Paperbark Way'},{...target,id:'different-suburb',suburb:'Another Suburb'},target]).id,'target');
assert.equal(suggestImportCampaign({...received,suburb:''},[target]),null);
assert.equal(suggestImportCampaign(received,[target,{...target,id:'ambiguous',address:'2/12 Paperbark Road'}]),null);
assert.equal(suggestImportCampaign(received,[{...target,stage:'Sold'}]),null);
assert.match(importLinkBlock(received,{...target,buyers:[{id:'other',phone:'+61 400 000 000'}]}),/overlap/);
assert.match(importLinkBlock(received,{...target,buyers:[{id:'other',email:'Test@Example.test'}]}),/overlap/);
assert.match(importLinkBlock({...received,notes:'Keep this active note'},target),/campaign details/);
assert.match(importLinkBlock({...received,buyers:[]},target),/No transferable buyers/);
assert.match(importLinkBlock(received,{...target,buyers:Array.from({length:100},(_,i)=>({id:'distinct'+i}))}),/capacity/);
const link=prepareImportLink(received,target,{scope:'solo',uid:'a',today,makeId:id});
assert.deepEqual(link.previous.buyers,received.buyers);
assert.deepEqual(link.next.buyers,received.buyers);
assert.equal(link.previous.archived,true);
assert.equal(link.next.reviewCompleted,false);
assert.equal(link.next.contactId,'');
assert.equal(link.next.revision,5);
assert.equal(link.previous.history.at(-1).otherId,target.id);
assert.equal(link.next.history.at(-1).otherId,received.id);
console.log('PASS import hints, unit/suburb disambiguation, duplicate guard, archive audit and owner review preservation.');
