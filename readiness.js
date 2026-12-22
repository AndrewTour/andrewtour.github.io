// AGNT campaign readiness 3.0.0-rc.4
import {validDate,addDays} from './operating-system-data.js';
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
