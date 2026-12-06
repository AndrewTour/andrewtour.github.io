import {validDate,listingGci,periodBounds,money} from './operating-system-data.js';
export const fiscalYear=today=>String(Number(today.slice(0,4))-(Number(today.slice(5,7))<7?1:0));
export function gciPeriod(period,today){
  const year=today.slice(0,4),month=today.slice(0,7);
  if(period==='month'){
    const end=new Date(Date.UTC(Number(year),Number(today.slice(5,7)),0)).toISOString().slice(0,10);
    return {start:month+'-01',end,label:new Date(today+'T12:00:00Z').toLocaleDateString('en-AU',{month:'long',year:'numeric'})};
  }
  const bounds=periodBounds(period,today);
  return {...bounds,label:period==='fy'?'FY '+fiscalYear(today)+'–'+String(Number(fiscalYear(today))+1).slice(-2):year};
}
export function gciPerformance(listings,{uid='',annualTarget=0,period='fy',today}){
  const bounds=gciPeriod(period,today),within=date=>validDate(date)&&date>=bounds.start&&date<=bounds.end;
  let actual=0,listedGci=0,listed=0,sold=0;
  const rows=[];
  for(const l of listings){
    if(l.importDraft)continue;
    const share=uid?(l.splits.find(s=>s.uid===uid)?.percent||0)/100:1;
    if(!share)continue;
    const isSale=['Sold','Settled'].includes(l.stage);
    const sale=isSale&&within(l.exchangeDate),listing=within(l.listedDate);
    const active=!l.archived&&['Listed','Live','Under Offer'].includes(l.stage);
    const pipeline=active;
    const amount=listingGci(l)*share;
    if(listing)listed++;
    if(sale){sold++;actual+=amount;}
    if(pipeline)listedGci+=amount;
    if(listing||sale||pipeline)rows.push({listing:l,sale,listed:listing,pipeline,amount:money(amount)});
  }
  const target=money(Math.max(0,annualTarget)*(period==='month'?1/12:1));
  const days=(Date.parse(bounds.end)-Date.parse(bounds.start))/86400000+1;
  const elapsed=Math.max(0,Math.min(days,(Date.parse(today)-Date.parse(bounds.start))/86400000+1));
  actual=money(actual);listedGci=money(listedGci);
  return {actual,listedGci,listed,sold,target,remaining:money(Math.max(0,target-actual)),
    projected:money(actual+listedGci),paceTarget:money(target*elapsed/days),
    percent:target?actual/target*100:0,projectionPercent:target?(actual+listedGci)/target*100:0,
    pacePercent:elapsed/days*100,rows,bounds};
}
