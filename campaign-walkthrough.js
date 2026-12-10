// AGNT Campaign walkthrough 2.30.39 — pop-ups on the actual workspace templates.
import {addDays,appendHistory,applyChecklist,normaliseListing,settlementPeriodFor,transition,validateListing} from './operating-system-data.js';

const DEMO_ADDRESS='18 Example Street';
const DEMO_SUBURB='Toongabbie';
const LEAD='demo-lead', ASSOCIATE='demo-associate';
const SAMPLE='tour-sample';
const tabs={overview:1,buyers:2,activity:3,finance:5};
const steps=[
  ['Try a sample campaign','Open 18 Example Street. It’s a practice campaign shown in the real Campaigns workspace. Nothing here is saved.',`[data-os="open"][data-id="${SAMPLE}"]`],
  ['Plan','Plan shows the next actions and key dates. A linked buyer on an action takes you straight to their record.','[data-os="detail-tab"][data-id="overview"]'],
  ['People','Find the vendor brief under Vendor. Tap a buyer’s name to see follow-ups, inspections and their activity.','[data-os="detail-tab"][data-id="buyers"]'],
  ['History','The team’s updates and logged conversations stay with the property.','[data-os="detail-tab"][data-id="activity"]'],
  ['Update stage & dates','Try a Sold stage and choose a settlement period. AGNT calculates the expected date from exchange. Save stage only changes the sample.','[name="settlementPeriod"]'],
  ['Figures','See the fee and agent splits. A recorded sale uses the sale price instead of the estimate.','[data-os="detail-tab"][data-id="finance"]'],
  ['Tasks','Actions are grouped by property in Campaigns → Tasks. Complete a sample task or try the My tasks filter.','.os-property-tasks summary'],
  ['GCI','Switch between Team and Individual to see how campaign figures roll up into reporting.','[data-os="gci-view"][data-id="team"]'],
  ['Imports to review','Imports can be checked in the Campaigns list. Confirm the property and owner links before completing the review.','[data-os="mark-review"]'],
  ['Archived campaigns','Archived campaigns stay out of the active list while keeping their history. Finish to return to your own campaigns.',`[data-os="open"][data-id="${SAMPLE}"]`]
];

function fixture(today){
  const listed=addDays(today,-19), launch=addDays(today,-15), inspection=addDays(today,-3);
  const listing=normaliseListing({
    id:'tour-sample',address:DEMO_ADDRESS,suburb:DEMO_SUBURB,vendorName:'Morgan Ellis',contactId:'demo-owner-1',contactOwnerUid:LEAD,
    owners:[{id:'primary',name:'Morgan Ellis',contactId:'demo-owner-1',contactOwnerUid:LEAD},{id:'co-owner',name:'Taylor Ellis',contactId:'demo-owner-2',contactOwnerUid:LEAD}],
    leadUid:LEAD,associateUid:ASSOCIATE,createdBy:LEAD,createdDate:listed,pitchDate:addDays(listed,-5),listedDate:listed,launchDate:launch,auctionDate:addDays(today,9),
    stage:'Live',estimate:1260000,feeRate:2.2,splits:[{uid:LEAD,percent:70},{uid:ASSOCIATE,percent:30}],
    buyers:[
      {id:'demo-buyer-1',name:'Isla Nguyen',status:'Offer received',interestLevel:'High',contractTaken:true,offer:1300000,openHomeVisits:[{date:inspection,time:'10:30'}]},
      {id:'demo-buyer-2',name:'Noah Patel',status:'Contract requested',interestLevel:'Medium',openHomeVisits:[{date:inspection,time:'10:30'}]},
      {id:'demo-buyer-3',name:'Mia Wilson',status:'Inspected',interestLevel:'Medium',openHomeVisits:[{date:addDays(today,-10),time:'11:00'}]}
    ]
  });
  let id=0;
  const makeId=()=>`sample-${++id}`;
  let current=applyChecklist(listing,addDays(today,-2),makeId);
  current=appendHistory(current,LEAD,'Campaign launched. Inspection times confirmed with both owners.',makeId);
  current=appendHistory(current,ASSOCIATE,'Three buyers attended across two open homes. One written offer received.',makeId);
  return {current,makeId};
}

export function showCampaignWalkthrough({root,today,makePreview,onClose}){
  const {current,makeId}=fixture(today);
  let listing=current,step=0,closed=false,raf=0,assignedOnly=false,gciMode='team',gciRange='fy',zoomBuyer=false,agentId=LEAD,reviewed=false,readingArchive=false;
  const preview=makePreview({
    today:()=>today,
    members:()=>[{uid:LEAD,name:'Avery Chen'},{uid:ASSOCIATE,name:'Jordan Singh'}],
    contacts:()=>[],
    name:()=> 'Avery Chen',
    phone:()=> '',
    goals:{agentIds:()=>[],target:uid=>uid==='team'?450000:225000,error:()=>''}
  },{uid:LEAD,scope:'practice',mode:'team'});
  const priorScroll=root.scrollTop,priorNodes=[...root.childNodes];
  const pop=document.createElement('aside');
  pop.id='campaignWalkthrough';
  pop.setAttribute('aria-labelledby','ct-title');
  pop.innerHTML='<div class="ct-top"><small>Sample campaign <span class="ct-count"></span></small><button type="button" data-tour="skip" aria-label="Skip Campaigns walkthrough">×</button></div><h2 id="ct-title" tabindex="-1"></h2><p class="ct-copy"></p><p class="ct-result" role="status"></p><div class="ct-actions"><button type="button" data-tour="back">Back</button><button type="button" data-tour="next" class="ct-primary">Next</button></div>';
  const title=pop.querySelector('h2'),copy=pop.querySelector('.ct-copy'),status=pop.querySelector('.ct-result'),next=pop.querySelector('[data-tour=next]'),back=pop.querySelector('[data-tour=back]');
  const area=()=>root.getBoundingClientRect();
  const splitStages=()=>({stage:'Sold',salePrice:listing.salePrice||listing.buyers[0].offer,exchangeDate:listing.exchangeDate||today,settlementPeriod:listing.settlementDate?String(settlementPeriodFor(listing.exchangeDate,listing.settlementDate)||'manual'):'42',settlementDate:listing.settlementDate});
  const reviewListing=()=>({...listing,contactId:'',owners:[],reviewCompleted:reviewed});
  const buttons=()=>[...root.querySelectorAll('button,a')];

  function pos(){
    raf=0;
    if(closed)return;
    const view=area(),visual=window.visualViewport,low=Math.max(view.top,visual?.offsetTop||0)+8;
    const high=Math.max(low,Math.min(view.bottom,(visual?.offsetTop||0)+(visual?.height||innerHeight))-8);
    const target=root.querySelector('[data-tour-focus]')?.getBoundingClientRect();
    pop.style.maxHeight=`${Math.max(100,high-low)}px`;
    const height=pop.offsetHeight,gap=8;
    const before=target?.top-height-gap,after=target?.bottom+gap;
    const top=target&&target.top<high&&target.bottom>low?(after+height<=high&&after>=low?after:before>=low&&before+height<=high?before:null):null;
    pop.style.setProperty('--ct-top',`${top??Math.max(low,high-height)}px`);
    // Never put the card below the app navigation or outside the visual viewport.
  }
  function reseat(){if(!raf)raf=requestAnimationFrame(pos);}
  function highlight(selector){
    root.querySelector('[data-tour-focus]')?.removeAttribute('data-tour-focus');
    const element=root.querySelector(selector);
    if(!element){reseat();return;}
    element.setAttribute('data-tour-focus','');
    const view=area(),rect=element.getBoundingClientRect(),above=view.top+9,below=view.bottom-10,extent=below-above;
    if(rect.top<above||rect.bottom>below){
      const top=rect.height>extent*.55?above+6:above+Math.max(6,(extent-rect.height)*.30);
      root.scrollTop+=rect.top-top;
    }
    pos();
  }
  function actionAllowed(b){
    const action=b.dataset.os,id=b.dataset.id;
    if(step===4&&b.matches('#osEditor button[type=submit]'))return true;
    if(action==='page')return ['listings','chase','gci'].includes(id);
    if(action==='open'||action==='open-task')return id===SAMPLE;
    if(action==='detail-tab')return Object.hasOwn(tabs,id);
    if(['back','advance','progress','cancel-editor','review-buyers','toggle-task','gci-view','gci-period','gci-agent'].includes(action))return true;
    if(step===8&&action==='mark-review')return id===SAMPLE;
    if(step===9&&action==='restore-campaign')return id===SAMPLE;
    return false;
  }
  function paint({keepScroll=false,focus=true,announcement=''}={}){
    const scroll=keepScroll?root.scrollTop:0;
    const detail=[1,2,3,4,5].includes(step)||step===9&&readingArchive,route=step===6?'chase':step===7?'gci':'listings';
    const tab=step===2?'buyers':step===3?'activity':step===5?'finance':'overview';
    const rows=step===8?[reviewListing()]:step===9?[{...listing,archived:true}]:[listing];
    preview.paint({rows,route,tab,listingId:detail?SAMPLE:'',stageFilter:step===9?'Archived':'All',imports:step===8,stageEditor:step===4?splitStages():null,assignedOnly,gciMode,gciRange,agentId});
    for(const button of buttons()){
      if(actionAllowed(button))continue;
      if(button instanceof HTMLButtonElement)button.disabled=true;
      else{button.removeAttribute('href');button.setAttribute('aria-disabled','true');button.tabIndex=-1;}
    }
    for(const input of root.querySelectorAll('input,select,textarea')){
      if(step===4||step===6&&input.matches('[data-os-filter="mine"]')||step===7&&input.matches('[data-gci-agent]'))continue;
      input.disabled=true;
    }
    title.textContent=steps[step][0];copy.textContent=steps[step][1];status.textContent=announcement;
    pop.querySelector('.ct-count').textContent=`· ${step+1}/${steps.length}`;
    back.hidden=step===0;
    next.textContent=step===0?'Open sample':step===steps.length-1?'Finish':'Next';
    root.scrollTop=scroll;
    if(zoomBuyer&&step===2)root.querySelector('.os-buyer details')?.setAttribute('open','');
    const target=step===9&&readingArchive?'[data-os="restore-campaign"]':step===8&&reviewed?'.os-root-tabs':steps[step][2];
    if(!keepScroll)highlight(target);else{
      root.querySelector(target)?.setAttribute('data-tour-focus','');pos();
    }
    if(focus)title.focus({preventScroll:true});
  }
  function go(index){
    step=Math.max(0,Math.min(index,steps.length-1));readingArchive=false;paint();
  }
  function handleClick(event){
    const hit=event.target.closest('button,a');
    if(!hit)return;
    if(step===4&&hit.matches('#osEditor button[type=submit]')){event.stopImmediatePropagation();return;}
    // Real UI widgets are shown; the underlying live action handlers never run.
    event.preventDefault();
    event.stopImmediatePropagation();
    if(!actionAllowed(hit))return;
    const action=hit.dataset.os,id=hit.dataset.id;
    if(action==='detail-tab'){go(tabs[id]);return;}
    if(action==='page'){go(id==='chase'?6:id==='gci'?7:0);return;}
    if(action==='open'||action==='open-task'){if(step===9){readingArchive=true;paint();}else go(1);return;}
    if(action==='back'){go(step===9?9:0);return;}
    if(action==='advance'||action==='progress'){go(4);return;}
    if(action==='cancel-editor'){go(1);return;}
    if(action==='review-buyers'){zoomBuyer=true;go(2);return;}
    if(action==='toggle-task'){
      listing={...listing,tasks:listing.tasks.map(t=>t.id===hit.dataset.task?{...t,status:t.status==='done'?'open':'done'}:t)};
      paint({keepScroll:true,announcement:'Sample task updated.'});return;
    }
    if(action==='gci-view'||action==='gci-period'||action==='gci-agent'){
      if(action==='gci-period')gciRange=id;
      else if(action==='gci-view')gciMode=id;
      else{agentId=id;gciMode='individual';}
      paint({keepScroll:true});return;
    }
    if(action==='mark-review'){reviewed=true;paint({announcement:'Sample review marked complete.'});return;}
    if(action==='restore-campaign')go(0);
  }
  function handleField(event){
    event.stopImmediatePropagation();
    if(step===4){preview.refreshStage(event.target.name);reseat();}
    else if(step===6&&event.target.matches('[data-os-filter="mine"]')){assignedOnly=event.target.value==='mine';paint({keepScroll:true});}
    else if(step===7&&event.target.matches('[data-gci-agent]')){agentId=event.target.value;paint({keepScroll:true});}
  }
  function handleSubmit(event){
    event.preventDefault();
    event.stopImmediatePropagation();
    if(step!==4||event.target.id!=='osEditor')return;
    const values=new FormData(event.target);
    if(values.get('stage')!=='Sold'){status.textContent='Choose Sold to practise recording exchange, or tap Next.';pos();return;}
    const draft={...listing,salePrice:Number(values.get('salePrice')),exchangeDate:String(values.get('exchangeDate')||''),settlementDate:event.target.elements.settlementDate.value};
    const error=validateListing({...draft,stage:'Sold'},today);
    if(error){root.querySelector('#osFormError').textContent=error;status.textContent=error;pos();return;}
    listing=transition(draft,'Sold',today,LEAD,makeId);
    step=5;paint({announcement:'Sample sale recorded.'});
  }
  function keyHandler(event){
    if(event.key!=='Escape'||closed)return;
    event.preventDefault();event.stopImmediatePropagation();close('dismiss');
  }
  function onCard(event){
    const action=event.target.closest('[data-tour]')?.dataset.tour;
    if(action==='skip')close('skip');
    if(action==='back')go(step-1);
    if(action==='next')step===steps.length-1?close('finished'):go(step+1);
  }
  function close(reason){
    if(closed)return;
    closed=true;if(raf)cancelAnimationFrame(raf);
    listeners.abort();pop.remove();
    // Put back the exact live nodes while isolated from event delegation.
    root.replaceChildren(...priorNodes);
    delete root.dataset.campaignPractice;root.scrollTop=priorScroll;
    onClose(reason);
  }
  const listeners=new AbortController(),opts={signal:listeners.signal};
  const capture={...opts,capture:true};
  root.dataset.campaignPractice='true';
  document.getElementById('app').append(pop);
  root.addEventListener('click',handleClick,capture);
  root.addEventListener('submit',handleSubmit,capture);
  root.addEventListener('input',event=>{event.stopImmediatePropagation();if(step===4&&event.target.name==='exchangeDate')preview.refreshStage('exchangeDate');},capture);
  root.addEventListener('change',handleField,capture);
  root.addEventListener('scroll',reseat,{...opts,passive:true});
  document.addEventListener('keydown',keyHandler,capture);
  window.addEventListener('resize',reseat,opts);
  window.visualViewport?.addEventListener('resize',reseat,opts);
  window.visualViewport?.addEventListener('scroll',reseat,opts);
  pop.addEventListener('click',onCard,opts);
  try{paint();}
  catch(error){close('dismiss');throw error;}
  return ()=>close('navigation');
}
