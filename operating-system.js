import {phoneKey,mobileKey} from './outreach.js';
import {campaignPlan,vendorOutstanding,communicationPlan,agencyChecks,playClosings} from './readiness.js';
import {fieldDialog} from './field-dialog.js';
// AGNT Campaign workspace 3.0.0-rc.5
import {openCampaignStorage} from './campaign-storage.js';
import {splitCampaignAddress,campaignPropertyMatches} from './campaign-contacts.js';
import {gciPerformance} from './gci-data.js';
import {gciDashboard} from './gci-view.js';
import {collection,doc,onSnapshot,runTransaction} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import {STAGES,CLOSED,text,validDate,addDays,SETTLEMENT_PERIODS,settlementDateFor,settlementPeriodFor,newId,normaliseListing,validateListing,applyChecklist,transition,appendHistory,actionQueue,listingGci,listingCommission,listingReferralFee,updateListingReferralFee,gciSummary,prepareOperation,mergeVisible,assertRevision,suggestedCampaignBuyers,nextCampaignStage,campaignNextDate,buyerCallBrief,campaignNextMove,ownerUpdate,ownerWhatsAppDraft,ownerWhatsAppNumber,inspectionFollowupQueue,suggestImportCampaign,importDestination,importLinkBlock,prepareImportLink} from './operating-system-data.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Keep the underlying form value intact for existing drafts, analytics and validation.
const primaryCallChoices=new Map([['Connected','Connected'],['Left voicemail','Voicemail'],['No answer','No answer'],['Wrong / disconnected','Disconnected']]);
export function mountCallOutcome(select){
  if(!select)return;
  if(select.parentElement.classList.contains('call-outcome-field'))return select.parentElement.syncOutcome();
  const label=select.closest('label'),wrap=document.createElement('div'),caption=document.createElement('div'),row=document.createElement('div'),error=document.createElement('p');
  const more=document.createElement('details'),summary=document.createElement('summary'),extras=document.createElement('div');
  wrap.className='call-outcome-field';caption.className='call-outcome-caption';row.className='call-outcome-row';more.className='call-outcome-more';extras.className='call-outcome-extras';error.className='call-outcome-error';error.setAttribute('role','alert');error.hidden=true;
  caption.textContent='Call outcome';row.setAttribute('role','group');row.setAttribute('aria-label','Call outcome');
  const options=[...select.options].filter(option=>option.value),buttons=new Map();
  function add(option,host,label){
    const button=document.createElement('button');button.type='button';button.dataset.callChoice=option.value;if(label==='Disconnected')button.innerHTML='<span class="call-long-label">Disconnected</span><span class="call-short-label" aria-hidden="true">Bad number</span>';
    else button.textContent=label;
    if(label!==option.textContent)button.setAttribute('aria-label',label==='Disconnected'?'Disconnected or bad number':option.textContent);
    host.append(button);buttons.set(option.value,button);
  }
  for(const [value,short] of primaryCallChoices){const option=options.find(item=>item.value===value);if(option)add(option,row,short);}
  for(const option of options.filter(item=>!primaryCallChoices.has(item.value)))add(option,extras,option.textContent);
  const sync=()=>{
    for(const [value,button] of buttons)button.setAttribute('aria-pressed',String(value===select.value));
    const extra=options.find(option=>option.value===select.value&&!primaryCallChoices.has(option.value));
    summary.textContent=extra?'Outcome: '+extra.textContent:'Other outcomes';
    if(select.value)error.hidden=true;
  };
  wrap.addEventListener('click',event=>{
    const button=event.target.closest('[data-call-choice]');if(!button)return;
    select.value=button.dataset.callChoice;sync();
    if(extras.contains(button)){more.open=false;summary.focus({preventScroll:true});}
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  select.addEventListener('invalid',event=>{
    event.preventDefault();error.textContent='Choose a call outcome.';error.hidden=false;buttons.values().next().value?.focus();
  });
  wrap.syncOutcome=sync;
  select.hidden=true;wrap.append(caption,row);if(extras.childElementCount){more.append(summary,extras);wrap.append(more);}wrap.append(select,error);
  label.replaceWith(wrap);sync();
}

const dollars=v=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0}).format(v||0);
const dateLabel=d=>validDate(d)?new Date(d+'T12:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'}):'Not set';
export function createOperatingSystem(env,practice=null){
  let context=null,key='',generation=0,unsubscribe=null,records=[],outbox=[],ready=false,denied=false,message='',busy=false,retryTimer=0,retryDelay=15000;
  let verifiedCampaigns=false;
  const reviewCloudWrites=new Set(),editLocks=new Set();
  let storage=null,storageOpening=null,storageIssue='',savedView='',savedDraft,placeWrite=0,loadingRoute=null,loadingVisit=false;
  let expanded=new Set(),listScroll=0,resumeScroll=0,searchOpen=false,gciView='team',gciAgent='';
  let searchIndex=null,shownSearch=null,searchRefreshPending=false;
  let importChoice='',importConfirmation=null;
  let nextMoveTarget=null,ownerShare=null,followupRuns=new Map(),runHandoff=null;
  let contactEntryId='',todayTeam=false,returnToday=false,todayScroll=0,todayDate='',planPreferences={};
  let page='listings',selected='',detailTab='overview',editor=null,viewDraft=null,search='',stage='All',chaseDue=false,mine=false,period='fy',resume=false,restorePending=false;
  const root=()=>document.getElementById('listingsView');
  const demoEvent=event=>Boolean(event.target.closest?.('#listingsView[data-campaign-practice]'));
  const walkthroughOffered=new Set(),walkthroughComplete=new Set();
  let walkthroughClose=null,walkthroughOpening=false,walkthroughRequest=0;
  function closeWalkthrough(){
    walkthroughRequest++;walkthroughOpening=false;
    walkthroughClose?.();
  }
  async function startWalkthrough(manual=false){
    const uid=context?.uid,active=()=>root()?.classList.contains('active')&&
      !document.getElementById('app')?.classList.contains('hidden')&&!document.hidden&&
      page==='listings'&&!selected&&!editor&&!contactEntryId&&!denied;
    if(!uid||!active()||walkthroughClose||walkthroughOpening)return;
    // A refreshed walkthrough is a new one-time offer, independent of the app cache version.
    const preference='agnt:campaign-walkthrough:v3:'+uid;
    const completed=()=>{
      if(walkthroughComplete.has(uid))return true;
      try{return localStorage.getItem(preference)==='done';}catch{return false;}
    };
    if(!manual&&(walkthroughOffered.has(uid)||completed()||viewDraft))return;
    const token=generation,request=++walkthroughRequest,previousFocus=document.activeElement;
    walkthroughOpening=true;
    const canShow=()=>request===walkthroughRequest&&same(token)&&active()&&(manual||!completed()&&!viewDraft);
    try{
      // Read the device draft before deciding whether to auto-offer the guide.
      if(!manual&&storageOpening)await storageOpening;
      if(!canShow())return;
      const {showCampaignWalkthrough}=await import('./campaign-walkthrough.js');
      if(!canShow())return;
      walkthroughClose=showCampaignWalkthrough({root:root(),today:env.today(),
        makePreview:(demoEnv,demoContext)=>createOperatingSystem(demoEnv,demoContext),onClose:reason=>{
        walkthroughClose=null;
        if(reason==='finished'||reason==='skip'){
          walkthroughComplete.add(uid);
          try{localStorage.setItem(preference,'done');}catch{}
        }
        if(reason!=='navigation'&&same(token)&&active()){
          render();
          (previousFocus?.isConnected&&previousFocus.matches('button')?previousFocus:
            root()?.querySelector('[data-os="walkthrough"]')||document.querySelector('[data-workspace-area="listings"]'))?.focus({preventScroll:true});
        }
      }});
      walkthroughOffered.add(uid);
    }catch(error){if(manual&&request===walkthroughRequest&&same(token))env.toast('Walkthrough could not open. Please try again.');}
    finally{if(request===walkthroughRequest)walkthroughOpening=false;}
  }

  const same=token=>token===generation&&context&&env.context().uid===context.uid&&env.context().mode===context.mode&&(env.context().mode==='team'?env.context().teamId:'solo')===context.scope;
  let visibleCache=null;
  function visibleProjection(){
    if(!visibleCache||visibleCache.records!==records||visibleCache.outbox!==outbox){
      const list=mergeVisible(records,outbox);
      visibleCache={records,outbox,list,byId:new Map(list.map(listing=>[listing.id,listing]))};
    }
    return visibleCache;
  }
  let stream=0;
  const teamLocked=()=>context?.mode==='team'&&!practice&&(!verifiedCampaigns||!env.teamAvailable()||denied);
  function closeCampaignFields(){
    document.querySelectorAll('dialog[data-priority-review],dialog[data-campaign-plan],dialog[data-restricted]').forEach(d=>d.close());
    document.querySelectorAll('[data-property-history]').forEach(el=>el.replaceChildren());
  }
  function accessChanged(){
    if(context?.mode!=='team'||practice)return;
    render();renderSchedule();env.scheduleChanged?.();flush();
  }
  const visible=()=>denied||teamLocked()?[]:visibleProjection().list;
  const byId=id=>denied||teamLocked()?undefined:visibleProjection().byId.get(id);
  const members=()=>{const list=env.members().map(m=>({uid:m.uid,name:m.name||m.email?.split('@')[0]||'Agent'}));if(context&&!list.some(m=>m.uid===context.uid))list.push({uid:context.uid,name:env.name()});return list};
  const name=uid=>members().find(m=>m.uid===uid)?.name||(uid?'Former team member':'Unassigned');
  const ref=id=>context.mode==='team'?doc(env.db(),'teams',context.scope,'listings',id):doc(env.db(),'users',context.uid,'listings',id);
  // The callback recovery journal is synchronous; batch only the heavier IndexedDB
  // snapshot while typing. Writes without a recovery journal remain immediate.
  let pendingPlace=null,pendingPlaceTimer=0;
  function flushPlace(){
    if(!pendingPlace)return;
    clearTimeout(pendingPlaceTimer);pendingPlaceTimer=0;
    const {store,patch,token,write,shadowKey,shadow}=pendingPlace;pendingPlace=null;
    store.modify(patch).then(()=>{
      if(shadow!==null)try{if(localStorage.getItem(shadowKey)===shadow)localStorage.removeItem(shadowKey);}catch{}
    }).catch(()=>{
      if(!same(token)||write!==placeWrite)return;
      savedView='';savedDraft=undefined;
      if(!storageIssue)env.toast('Campaign draft or position could not be saved on this device.');
      storageIssue='Campaign device storage needs attention. Keep AGNT open and retry the save.';
      render();
    });
  }
  function savePlace(batchCallbackDraft=false){
    if(!storage)return;
    const value={followupRuns:[...followupRuns.values()],planPreferences,todayTeam,returnToday,todayScroll,todayDate,search,chaseDue,taskGroups:[...expanded].filter(k=>k.startsWith('property:')||k.startsWith('today:')),gciView,gciAgent,searchOpen,page,selected,detailTab,resume,stage,mine,period,listScroll,scrollTop:root()?.scrollTop||0};
    const encoded=JSON.stringify(value),patch={};
    if(encoded!==savedView)patch.view=value;
    if(viewDraft!==savedDraft)patch.draft=viewDraft;
    if(!Object.keys(patch).length){if(!batchCallbackDraft)flushPlace();return;}
    savedView=encoded;savedDraft=viewDraft;
    const token=generation,write=++placeWrite,shadowKey=key+':draft-handoff';
    let shadow=null;
    if(patch.draft!==undefined){
      // A tiny, temporary form-only journal covers a reload between keystroke
      // and the IndexedDB transaction. It never stores the campaign history.
      const {base,propertyMatches,...form}=patch.draft||{};
      const entry=patch.draft?{id:newId(),form,baseRevision:base?.revision??null}:{id:newId(),form:null};
      try{const raw=JSON.stringify(entry);if(raw.length<=48000){localStorage.setItem(shadowKey,raw);shadow=raw;}}catch{}
    }
    if(pendingPlace){
      if(patch.draft===undefined)shadow=pendingPlace.shadow;
      Object.assign(patch,{...pendingPlace.patch,...patch});
    }
    pendingPlace={store:storage,patch,token,write,shadowKey,shadow};
    if(!batchCallbackDraft||shadow===null)flushPlace();
    else if(!pendingPlaceTimer)pendingPlaceTimer=setTimeout(flushPlace,180);
  }
  let campaignLoadingTimer=null;
  function stopCampaignLoading(){
    clearTimeout(campaignLoadingTimer);campaignLoadingTimer=null;
    root()?.removeAttribute('data-preparing-campaigns');
  }
  function startCampaignLoading(token){
    stopCampaignLoading();
    campaignLoadingTimer=setTimeout(()=>{
      campaignLoadingTimer=null;
      if(!same(token)||!storageOpening)return;
      root()?.setAttribute('data-preparing-campaigns','');
      render();
    },500);
  }
  function stop(){stream++;if(context?.mode==='team')closeCampaignFields();verifiedCampaigns=false;
    flushPlace();searchIndex=shownSearch=visibleCache=null;searchRefreshPending=false;
    releaseCallbackViewport();callbackViewportWidth=callbackViewportHeight=0;
    importChoice='';importConfirmation=null;
    nextMoveTarget=null;ownerShare=null;followupRuns.clear();runHandoff=null;
    closeWalkthrough();
    stopCampaignLoading();
    storage=null;storageOpening=null;loadingRoute=null;loadingVisit=false;storageIssue='';savedView='';savedDraft=undefined;placeWrite++;
    editLocks.clear();reviewCloudWrites.clear();planPreferences={};todayTeam=false;returnToday=false;todayScroll=0;todayDate='';contactEntryId='';generation++;unsubscribe?.();unsubscribe=null;clearTimeout(retryTimer);retryTimer=0;retryDelay=15000;context=null;key='';expanded.clear();listScroll=resumeScroll=0;chaseDue=false;searchOpen=false;gciView='team';gciAgent='';env.goals?.stop();records=[];outbox=[];ready=false;denied=false;busy=false;message='';editor=null;viewDraft=null;selected='';page='listings';resume=false;restorePending=false;
    if(root())root().replaceChildren();const schedule=document.getElementById('osSchedule');if(schedule){schedule.replaceChildren();schedule.hidden=true;}
  }
  function applyCachedWorkspace(c,scope,{view:cached,draft,records:stored,outbox:queued}){
    records=stored.map(normaliseListing);outbox=queued.filter(op=>op.ownerUid===c.uid&&op.scope===scope);
    if(!cached)return;
    followupRuns=new Map((Array.isArray(cached.followupRuns)?cached.followupRuns:[]).slice(-12).flatMap(r=>{
      if(!r||typeof r.listingId!=='string'||typeof r.id!=='string'||!Array.isArray(r.buyers)||!Number.isInteger(r.index))return [];
      const buyers=r.buyers.filter(id=>typeof id==='string'&&id).slice(0,100);
      return r.index>=0&&r.index<buyers.length?[[r.listingId,{id:r.id,listingId:r.listingId,buyers,index:r.index}]]:[];
    }));
    let recoveredDraft=draft;
    try{
      const text=localStorage.getItem(key+':draft-handoff'),journal=text?JSON.parse(text):undefined;
      if(journal?.form===null)recoveredDraft=null;
      else if(journal?.form&&typeof journal.form.kind==='string'){
        const find=journal.form.listingId;
        const base=[draft?.base,...outbox.map(op=>op.record),...records].find(l=>l?.id===find&&l.revision===journal.baseRevision);
        if(journal.baseRevision===null||base)recoveredDraft={...journal.form,base:base||null};
      }
    }catch{}
    planPreferences=cached.planPreferences&&typeof cached.planPreferences==='object'?cached.planPreferences:{};todayTeam=!!cached.todayTeam;returnToday=!!cached.returnToday;todayScroll=Number(cached.todayScroll)||0;todayDate=validDate(cached.todayDate)?cached.todayDate:'';search=typeof cached.search==='string'?cached.search:'';chaseDue=!!cached.chaseDue;expanded=new Set((cached.taskGroups||[]).filter(k=>typeof k==='string'&&(k.startsWith('property:')||k.startsWith('today:'))));gciView=cached.gciView==='individual'?'individual':'team';gciAgent=cached.gciAgent||c.uid;searchOpen=!!cached.searchOpen;page=['listings','chase','gci'].includes(cached.page)?cached.page:'listings';selected=cached.selected||'';detailTab=cached.detailTab||'overview';viewDraft=recoveredDraft||null;savedDraft=draft||null;stage=cached.stage==='Active'?'All':cached.stage||'All';mine=Boolean(cached.mine);period=cached.period||'fy';resume=Boolean(cached.resume);restorePending=resume;listScroll=Math.max(0,Number(cached.listScroll)||0);resumeScroll=Math.max(0,Number(cached.scrollTop)||0);
    if(viewDraft!==savedDraft)savePlace();
  }
  function subscribeCampaigns(c,scope,token){
    const collectionRef=c.mode==='team'?collection(env.db(),'teams',scope,'listings'):collection(env.db(),'users',c.uid,'listings');
    const ticket=++stream;
    let confirmedSnapshot=false;
    unsubscribe=onSnapshot(collectionRef,{includeMetadataChanges:true},snap=>{
      if(!same(token)||ticket!==stream)return;
      const changes=typeof snap.docChanges==='function'?snap.docChanges():null;
      const fromCache=snap.metadata?.fromCache===true||snap.metadata?.hasPendingWrites===true;
      const verificationChanged=verifiedCampaigns===fromCache;
      verifiedCampaigns=!fromCache;
      if(context.mode==='team'&&(fromCache||changes?.some(x=>x.type==='removed'))){
        closeCampaignFields();
      }
      const fullCache=fromCache&&context.mode==='team';
      if(fullCache){confirmedSnapshot=false;accessChanged();return;}
      const full=!ready||denied||!changes||(!fromCache&&!confirmedSnapshot);
      if(!full&&changes.length===0){if(verificationChanged&&context.mode==='team'){render();renderSchedule();env.scheduleChanged?.()}flush();return;}
      if(!fromCache)confirmedSnapshot=true;
      const before=new Map(records.map(r=>[r.id,r])),next=new Map(before),changed=[],removed=[];
      if(full){
        const seen=new Set(snap.docs.map(doc=>doc.id));
        if(!fromCache)for(const id of next.keys())if(!seen.has(id)){next.delete(id);removed.push(id);}
      }
      for(const change of full?snap.docs.map(doc=>({type:'added',doc})):changes){
        const id=change.doc.id,prior=before.get(id);
        if(change.type==='removed'){if(!fromCache&&next.delete(id))removed.push(id);continue;}
        const listing=normaliseListing({...change.doc.data(),id});
        if(prior&&((context.mode!=='team'&&prior.revision>listing.revision)||JSON.stringify(prior)===JSON.stringify(listing)))continue;
        next.set(id,listing);changed.push(listing);
      }
      const preview=document.querySelector('dialog[data-playbook][open]');
      if(preview&&(changed.some(x=>x.id===preview.dataset.playbook)||removed.includes(preview.dataset.playbook)))preview.close();
      records=[...next.values()];ready=true;denied=false;message='';
      storage?.modify({records:changed,removeRecords:removed}).catch(()=>{
        if(!same(token)||ticket!==stream)return;storageIssue='Cloud campaigns loaded. The device cache could not update.';render();
      });
      render();renderSchedule();env.scheduleChanged?.();flush();
    },error=>{if(!same(token)||ticket!==stream)return;
      verifiedCampaigns=false;
      if(context.mode==='team'){
        closeCampaignFields();
        env.scheduleChanged?.();
      }
      ready=true;denied=error.code==='permission-denied';message=denied?'Listing access is unavailable. Check team membership and campaign permissions.':'Listing sync is unavailable. Saved work remains on this device.';render();renderSchedule()});
  }
  function syncContext(){
    const c=env.context(),scope=c.mode==='team'?c.teamId:c.mode==='solo'?'solo':'';
    if(!c.uid||c.uid==='local'||!scope||!env.db()){if(context)stop();return}
    const nextKey='agnt:os:v1:'+c.uid+':'+scope;if(nextKey===key){env.goals?.syncContext();return storageOpening;}
    stop();env.goals?.syncContext();context={uid:c.uid,scope,mode:c.mode};key=nextKey;const token=generation;
    storageOpening=openCampaignStorage(nextKey,{onMigration:()=>{if(same(token))startCampaignLoading(token);}}).then(store=>{
      if(!same(token))return;
      storage=store;applyCachedWorkspace(c,scope,store.snapshot);
      if(loadingRoute){
        ({page,selected,detailTab,resume,returnToday,todayScroll,todayDate,mine,chaseDue}=loadingRoute);
        restorePending=false;loadingRoute=null;savePlace();
      }else if(loadingVisit){resume=true;restorePending=false;savePlace();}
      loadingVisit=false;
    }).catch(error=>{
      if(!same(token))return;
      console.error('Campaign device storage could not open',error);
      storageIssue='Campaign device storage is unavailable. Cloud records can load, but editing is paused to protect unsynced drafts.';
    }).finally(()=>{
      if(!same(token))return;
      stopCampaignLoading();storageOpening=null;subscribeCampaigns(c,scope,token);render();renderSchedule();env.scheduleChanged?.();flush();
    });
    renderSchedule();
    return storageOpening;
  }
  function status(){return denied?message:storageIssue||(root()?.hasAttribute('data-preparing-campaigns')?'Preparing Campaigns…':!navigator.onLine?'Offline · changes saved on this device':outbox.some(o=>o.state==='blocked')?'Some changes need review':outbox.length?`${outbox.length} change${outbox.length===1?'':'s'} waiting to sync`:!ready?'Connecting to campaigns…':message||'Campaigns up to date')}
  function resetRetry(){clearTimeout(retryTimer);retryTimer=0;retryDelay=15000}
  function later(){
    clearTimeout(retryTimer);
    const token=generation;
    retryTimer=setTimeout(()=>{retryTimer=0;if(same(token))flush()},retryDelay);
    retryDelay=Math.min(120000,retryDelay*2);
  }
  async function flush(){
    if(busy||!context||!storage||denied||teamLocked()||!navigator.onLine||!outbox.some(op=>op.state==='pending'))return;busy=true;const token=generation;
    try{for(;;){
      if(!same(token)||teamLocked())return;const op=outbox.find(o=>o.state==='pending');if(!op)break;
      try{
        const target=ref(op.listingId),actor=context.uid;
        await runTransaction(env.db(),async tx=>{const snapshot=await tx.get(target);if(!same(token)||teamLocked())throw Error('Campaign workspace changed.');if(snapshot.exists()&&snapshot.data().lastOperationId===op.id)return;assertRevision(snapshot.exists()?Number(snapshot.data().revision)||0:0,op.expectedRevision);tx.set(target,{...op.record,updatedBy:actor});});
        if(!same(token))return;
        // Retire the outbox row and cache its receipt in the same device transaction.
        const existing=records.find(r=>r.id===op.listingId),receipt=(!existing||existing.revision<op.record.revision)?op.record:null;
        try{await storage.modify({records:receipt?[receipt]:[],removeOperations:[op.id]});}
        catch{if(same(token)){storageIssue='A campaign synced, but the device receipt could not be saved. AGNT will retry.';later();}break;}
        if(!same(token))return;
        const latest=records.find(r=>r.id===op.listingId);
        if(!latest||latest.revision<op.record.revision)records=[...records.filter(r=>r.id!==op.listingId),op.record];
        outbox=outbox.filter(o=>o.id!==op.id);resetRetry();message='';storageIssue='';
      }catch(error){
        if(!same(token))return;
        if(['os/conflict','permission-denied','invalid-argument'].includes(error.code)){
          const detail=error.code==='os/conflict'?'Another device changed this workspace. Your unsynced draft has been kept.':error.code==='permission-denied'?'Permission denied. Check team membership, lead-agent permissions and the supplied rules.':'The server rejected this record. Your draft has been kept.';
          const knownIds=new Set(outbox.filter(o=>o.listingId===op.listingId).map(o=>o.id));
          let durable;
          try{durable=await storage.resolveFailure(op.listingId,op.id,detail);}
          catch{if(same(token)){storageIssue='A sync conflict needs review. The device could not update its recovery status.';later();}break;}
          if(!same(token))return;
          const latest=records.find(r=>r.id===op.listingId);
          if(durable.record&&(!latest||latest.revision<durable.record.revision))records=[...records.filter(r=>r.id!==op.listingId),durable.record];
          const other=outbox.filter(o=>o.listingId!==op.listingId);
          const fresh=outbox.filter(o=>o.listingId===op.listingId&&!knownIds.has(o.id)&&!durable.operations.some(row=>row.id===o.id));
          outbox=[...durable.operations,...fresh,...other];
        }else{message='Cloud sync interrupted. Changes remain saved on this device.';later();break}
      }
      render();renderSchedule();
    }}finally{if(same(token)){busy=false;render();renderSchedule()}}
  }
  async function enqueue(base,next){
    if(!context||denied||teamLocked())throw Error('Listing access must be available before editing.');
    if(!storage)throw Error('Campaign device storage is not ready. Retry before saving.');
    if(reviewCloudWrites.has(next.id)||editLocks.has(next.id))throw Error('This campaign is saving. Try again in a moment.');
    if(outbox.some(o=>o.listingId===next.id&&o.state==='blocked'))throw Error('Review this workspace’s unsynced changes first.');
    const token=generation,localStore=storage;
    assertRevision(byId(next.id)?.revision||0,base?.revision||0);
    const op=prepareOperation(base,next,{scope:context.scope,uid:context.uid,today:env.today()});
    if(new TextEncoder().encode(JSON.stringify(op.record)).length>650000)throw Error('This workspace is too large to save. Export its history before adding more data.');
    editLocks.add(next.id);
    try{
      await localStore.append(op);
      if(!same(token))return null;
      if(!outbox.some(row=>row.id===op.id))outbox=[...outbox,op];message='';storageIssue='';renderSchedule();env.scheduleChanged?.();flush();return op.record;
    }finally{if(same(token))editLocks.delete(next.id);}
  }
  async function updateListing(l,change,label){const next=appendHistory({...l,...change},context.uid,label);const saved=await enqueue(l,next);if(saved)render();return saved;}
  const quotaError=error=>['QuotaExceededError','NS_ERROR_DOM_QUOTA_REACHED'].includes(error?.name);
  function lastImportBadgeFade(){
    const host=root(),token=generation;
    const review=host?.querySelector('.os-campaign-tools .os-import-review');
    if(!review||review.querySelectorAll('[data-import-row]').length!==1)return ()=>{};
    const focusWasInReview=review.contains(document.activeElement);
    const fade=env.prepareReviewFade?.(review.querySelector('.os-import-alert>strong'));
    return ()=>{
      if(!same(token)||host!==root()||!host.classList.contains('active')||selected||editor||page!=='listings'||
        !host.querySelector('.os-campaign-tools')||host.querySelector('.os-import-review'))return;
      if(focusWasInReview&&document.activeElement===document.body)host.querySelector('.os-stage-buttons [aria-pressed="true"]')?.focus({preventScroll:true});
      fade?.(host);
    };
  }
  async function changeReviewState(listing,complete,button){
    const id=listing.id;
    if(reviewCloudWrites.has(id)||listing.reviewCompleted===complete)return;
    if(listing.archived||['Lost','Withdrawn'].includes(listing.stage))throw Error('This campaign is no longer open for review.');
    if(complete&&listing.importDraft)throw Error('Complete the imported campaign details before closing its review.');
    const sourceEditor=editor,sourceDraft=viewDraft,fade=complete?lastImportBadgeFade():null;
    const closeOriginalEditor=()=>{
      if(sourceEditor?.listingId===id&&editor===sourceEditor&&viewDraft===sourceDraft){editor=null;viewDraft=null;return true;}
      return false;
    };
    const actor=context.uid,at=Date.now(),label=complete?'Campaign review manually completed':'Campaign review reopened';
    const change={reviewCompleted:complete,reviewCompletedAt:complete?at:0,reviewCompletedBy:complete?actor:''};
    const next=appendHistory({...listing,...change},actor,label);
    try{
      if(!await enqueue(listing,next))return;
      if(closeOriginalEditor())savePlace();
      render();fade?.();return;
    }catch(error){if(!quotaError(error))throw error;}

    // The local queue stores the cached workspace plus a second, pending copy
    // of this campaign. If iOS won't allocate that space, only this explicit
    // review action may use an acknowledged, revision-checked cloud write.
    // Never evict a cached record or bypass edits already queued for this ID.
    if(!navigator.onLine||!ready||denied)throw Error('Device storage is full. The review was not changed. Reconnect to save it to the cloud.');
    if(outbox.some(item=>item.listingId===id))throw Error('Device storage is full. Sync or resolve this campaign’s pending edits before changing its review.');
    const token=generation,target=ref(id),database=env.db(),today=env.today();
    const auditEntry=next.history.at(-1);
    const operationId=newId();
    const originalLabel=button.textContent;
    reviewCloudWrites.add(id);button.disabled=true;button.textContent='Saving review…';
    try{
      const saved=await runTransaction(database,async tx=>{
        const snapshot=await tx.get(target);
        if(!same(token)||teamLocked())throw Error('Campaign workspace changed.');
        if(!snapshot.exists())throw Error('The campaign no longer exists. Refresh and check its review.');
        const raw=snapshot.data(),current=normaliseListing({...raw,id});
        if(current.lastOperationId===operationId)return current;
        assertRevision(current.revision,listing.revision);
        if(current.archived||['Lost','Withdrawn'].includes(current.stage)||(complete&&current.importDraft))throw Error('This campaign is no longer eligible for review. Refresh and check its details.');
        if(current.reviewCompleted===complete)return current;
        const amended=appendHistory({...current,...change},actor,label,()=>auditEntry.id);
        amended.history[amended.history.length-1]=auditEntry;
        const {record}=prepareOperation(current,amended,{scope:context.scope,uid:actor,today,makeId:()=>operationId});
        if(new TextEncoder().encode(JSON.stringify(record)).length>650000)throw Error('This workspace is too large to save. Export its history before adding more data.');
        const {history,updatedAt,updatedBy,lastOperationId,revision}=record;
        tx.set(target,{...change,history,updatedAt,updatedBy,lastOperationId,revision},{merge:true});
        return record;
      });
      if(!same(token))return;
      const existing=records.find(item=>item.id===id);
      if(!existing||existing.revision<=saved.revision)records=[...records.filter(item=>item.id!==id),saved];
      closeOriginalEditor();
      try{await storage.modify({records:[saved]});if(!same(token))return;message='';storageIssue='';}catch{if(!same(token))return;storageIssue='Review synced. Device storage could not update.';}
      render();fade?.();renderSchedule();env.scheduleChanged?.();
      env.toast(complete?'Review completed in the cloud.':'Review reopened in the cloud.');
    }catch(error){
      if(!same(token))return;
      if(error.code==='os/conflict')env.toast('Another device changed this campaign. Refresh and review it again.');
      else if(error.code==='permission-denied')env.toast('You don’t have permission to change this campaign’s review.');
      else if(error.code)env.toast('Cloud save could not be confirmed. Check your connection and the campaign before retrying.');
      else env.toast(error.message||'Cloud save could not be confirmed. Refresh and check the campaign.');
    }finally{if(same(token)){reviewCloudWrites.delete(id);if(button.isConnected){button.disabled=false;button.textContent=originalLabel;}}}
  }
  function open(nextPage=page,id='',beforeRender){
    closeWalkthrough();
    nextMoveTarget=null;contactEntryId='';syncContext();if(id&&!selected)listScroll=root()?.scrollTop||0;page=nextPage;selected=id;editor=null;detailTab='overview';resume=true;
    beforeRender?.();if(storageOpening)loadingRoute={page,selected,detailTab,resume,returnToday,todayScroll,todayDate,mine,chaseDue};env.navigate({prepared:true});render();if(root())root().scrollTop=0;savePlace();
  }
  function visit(){syncContext();if(storageOpening)loadingVisit=true;resume=true;savePlace();render();}
  function leaving(){closeWalkthrough();releaseCallbackViewport();if(!context)return;loadingVisit=false;resume=false;returnToday=false;todayDate='';savePlace()}
  async function restore(canResume=()=>true){const loading=syncContext(),token=generation;if(loading)await loading;if(!same(token)||!canResume()||!restorePending)return false;restorePending=false;if(resume){env.navigate({prepared:true});render();if(root())root().scrollTop=resumeScroll;return true}return false}
  function memberOptions(value='',blank=false){return`${blank?'<option value="">No associate</option>':''}${!blank&&!value?'<option value="">Choose an agent</option>':''}${value&&!members().some(m=>m.uid===value)?`<option value="${esc(value)}">${esc(name(value))}</option>`:''}${members().map(m=>`<option value="${esc(m.uid)}"${m.uid===value?' selected':''}>${esc(m.name)}</option>`).join('')}`}
  function field(label,key,value='',type='text',extra=''){return`<label>${esc(label)}<input name="${key}" type="${type}" value="${esc(value)}" ${extra}></label>`}
  function button(label,action,value='',className=''){return`<button type="button" class="${className}" data-os="${action}" data-id="${esc(value)}">${esc(label)}</button>`}
  function header(){
    const issue=denied||!navigator.onLine||outbox.length||!ready||message||storageIssue;
    const sync=`<div class="os-sync${issue?' needs-attention':''}" role="status"><span aria-hidden="true"></span>${esc(status())}</div>`;
    return selected||issue?sync:'';
  }
  function workspaceTabs(){return `<div class="os-tabs os-root-tabs" aria-label="Campaign views">${['listings','chase','gci'].map(p=>`<button type="button" data-os="page" data-id="${p}" class="${page===p?'active':''}"${page===p?' aria-current="page"':''}>${p==='listings'?'Campaigns':p==='chase'?'Tasks':'GCI'}</button>`).join('')}</div>`}
  function render(){
    if(teamLocked()){
      if(editor&&root()?.querySelector('#osEditor'))saveEditorDraft();
      editor=null;ownerShare=null;nextMoveTarget=null;importConfirmation=null;runHandoff=null;
      closeCampaignFields();releaseCallbackViewport();
      if(root())root().innerHTML='<div role="status" class="os-empty"><h2>Team campaigns paused</h2><p>'+esc(message||'Connect to verify membership and refresh campaigns. Saved work remains on this device. You can still use personal contacts and log activity offline.')+'</p></div>';
      return;
    }
    refreshPropertyHistory();
    if(!root()||!root().classList.contains('active')||root().hasAttribute('data-campaign-practice'))return;
    if(document.activeElement?.id==='osSearch'){searchRefreshPending=true;return;} // Apply deferred list chrome on blur without stealing focus.
    if(editor||document.activeElement?.matches('[data-import-destination]')&&document.activeElement?.closest('#listingsView')||ownerShare?.listingId===selected&&detailTab==='buyers'&&document.activeElement?.closest('#osOwnerShare')||document.activeElement?.matches('[data-link-campaign-contact]'))return; // Live snapshots must never replace a form or steal focus.
    searchRefreshPending=false;
    releaseCallbackViewport();
    if(contactEntryId&&context){root().innerHTML=contactEntryMarkup(contactEntryId);return;}
    if(!context){root().innerHTML='<div class="os-empty"><h2>Your campaigns, connected</h2><p>Choose Solo or a team in Profile to start your listing workspace.</p></div>';return}
    // A cloud refresh can repaint People just after a callback ends. Keep the
    // existing callback anchor if it still belongs to this campaign.
    const focus=document.activeElement,importFocus=focus?.matches('summary[data-import-summary]')?focus.dataset.importSummary:'',callbackFocus=detailTab==='buyers'&&focus?.closest('.os-people-compact')?.dataset.callbackCampaign===selected
      ?focus.matches('[data-run-return]')?'finish':focus.matches('[data-os="run-start"]')?'pause':'':'';
    root().innerHTML=(selected?'':workspaceTabs())+header()+(!storage&&storageIssue?button('Retry device storage','retry'):'')+(denied?button('Retry access','retry')+(outbox.length?button('Download unsynced drafts','export-outbox'):''):selected?detailMarkup(byId(selected)):page==='chase'?chaseMarkup():page==='gci'?gciMarkup():listMarkup());
    if(viewDraft&&!(viewDraft.listingId===selected&&detailTab==='buyers'&&activeRunDraft(viewDraft)))root().insertAdjacentHTML('afterbegin',`<div class="os-notice">You have an unfinished ${esc(viewDraft.kind)} draft. ${button('Resume draft','resume-draft')}${button('Discard draft','discard-draft')}</div>`);
    if(importFocus)root().querySelectorAll('[data-import-summary]').forEach(el=>{if(el.dataset.importSummary===importFocus)el.focus({preventScroll:true});});
    if(callbackFocus)focusCallbackReturn(callbackFocus==='pause',false);
  }
  function needsVendor(l){return !l.contactId&&l.buyers.some(b=>b.openHomeVisits?.length)}
  function campaignGaps(l){
    if(l.reviewCompleted||l.archived||['Lost','Withdrawn'].includes(l.stage))return [];
    const gaps=[];if(l.importDraft)gaps.push('Complete campaign details');
    if(!l.contactId)gaps.push('Link owner');if(!l.suburb)gaps.push('Suburb');
    if(!(l.feeType==='fixed'?l.fixedFee>0:l.feeRate>0))gaps.push('Commission');
    if(!['Sold','Settled'].includes(l.stage)&&!l.estimate&&l.feeType!=='fixed')gaps.push('Expected price');
    if(['Listed','Live','Under Offer','Sold','Settled'].includes(l.stage)&&!l.listedDate)gaps.push('Listed date');
    if(['Live','Under Offer'].includes(l.stage)&&!l.launchDate)gaps.push('Launch date');
    return gaps;
  }
  function callTaskFields(inRun=false){return `<details class="os-disclosure${inRun?' os-run-followup':''}"><summary>${inRun?'Add follow-up':'Add a follow-up task (optional)'}</summary>${field('Next task','callTaskTitle','','text','maxlength="180"')}<div class="os-form-grid"><label>Responsible agent<select name="callTaskUid">${memberOptions(context.uid)}</select></label>${field('Due date','callTaskDate',env.today(),'date')}</div><p class="os-muted">Leave the task blank to save only the conversation.</p></details>`;}
  function importQueue(list,compact=false){
    const rows=list.filter(l=>!l.archived&&campaignGaps(l).length);
    if(!rows.length)return compact?'<div></div>':'';
    const all=visible();
    const content=rows.map(l=>{
      const gaps=campaignGaps(l),hint=suggestImportCampaign(l,all),isImport=l.importDraft;
      const title=hint?'Check campaign match':!l.contactId?'Owner not linked':gaps[0];
      const cue=hint?'<i class="os-import-dot" aria-hidden="true"></i>':'';
      const alternatives=isImport&&importChoice===l.id?all.filter(t=>importDestination(l,t)).sort((a,b)=>a.address.localeCompare(b.address)):null;
      const review=importConfirmation?.sourceId===l.id?importConfirmation:null;
      const chooser=alternatives?`<div class="os-import-picker"><label>Existing campaign<select data-import-destination><option value="">Select a campaign</option>${alternatives.map(t=>`<option value="${esc(t.id)}">${esc(t.address)} · ${esc(t.suburb)}</option>`).join('')}</select></label>${button('Review selected campaign','review-picked-import',l.id)}</div>`:'';
      const actions=isImport?(hint?`<button type="button" class="primary" data-os="review-import-match" data-id="${esc(l.id)}" data-target="${esc(hint.id)}">Link to this campaign</button>`:'')+button(hint?'Choose another campaign':'Choose existing campaign','choose-import-match',l.id):'';
      const count=l.buyers.length;
      const saving=review&&reviewCloudWrites.has(l.id);
      const confirmMarkup=review?`<div class="os-import-confirm"><strong>Confirm the campaign link</strong><p>Copy ${count} ${count===1?'buyer':'buyers'} and their inspection history to ${esc(review.label)}. The original draft will be archived, not deleted.</p>${!review.hasOwner?'<p>The destination still needs an owner link.</p>':''}<div>${saving?'<span role="status">Linking…</span>':button('Confirm link','confirm-import-match',l.id,'primary')+button('Cancel','cancel-import-match',l.id)}</div></div>`:'';
      const open=expanded.has('import-row:'+l.id);
      return `<details class="os-import-record" data-import-row="${esc(l.id)}"${open?' open':''}><summary data-import-summary="${esc(l.id)}"><span><strong>${esc(l.address)}</strong><small${hint?' class="os-import-flag"':''}>${cue}${esc(title)}</small></span><span class="os-import-caret" aria-hidden="true"></span></summary><div class="os-import-record-body">
      <div class="os-import-evidence"><strong>${hint?'Why this needs a check':'What needs attention'}</strong>${hint?'<p>The imported address resembles an existing campaign. Check the address before linking.</p>':''}
      <dl>${isImport?`<dt>Imported address</dt><dd>${esc(l.address)}${l.suburb?' · '+esc(l.suburb):''}</dd>`:''}${hint?`<dt>Possible AGNT match</dt><dd>${esc(hint.address)} · ${esc(hint.suburb)}</dd>`:''}<dt>Missing details</dt><dd>${esc(gaps.join(' · '))}</dd></dl></div>
      <div class="os-import-actions">${actions}${chooser}${confirmMarkup}${button(isImport?'Complete as a separate campaign':'Open campaign review','review-import',l.id)}${isImport?'':button('Mark review complete','mark-review',l.id,'os-review-complete')}</div></div></details>`;
    }).join('');
    if(!compact)return `<section class="os-section"><h3>Imports to review</h3>${content}</section>`;
    return `<details class="os-import-review" data-os-expand="imports"${expanded.has('imports')?' open':''}><summary><span class="os-import-alert"><b>Imports to review</b><strong>${rows.length} ${rows.length===1?'campaign needs':'campaigns need'} a check</strong></span><span class="os-import-caret" aria-hidden="true"></span></summary>${content}</details>`;
  }
  function showImportReview(source,target){
    if(!source?.importDraft||!target)throw Error('Choose an existing campaign first.');
    const issue=importLinkBlock(source,target);if(issue)throw Error(issue);
    importConfirmation={sourceId:source.id,targetId:target.id,label:[target.address,target.suburb].filter(Boolean).join(', '),hasOwner:!!target.contactId,
      sourceStamp:importRecordStamp(source),targetStamp:importRecordStamp(target)};
    render();root()?.querySelector('[data-os="confirm-import-match"]')?.focus({preventScroll:true});
  }
  const importRecordStamp=l=>JSON.stringify([l.revision,l.address,l.suburb,l.contactId,l.buyers]);
  function renderImportReceipt(focusSummary){
    const focus=document.activeElement;
    const focusedReview=focus?.matches('[data-os="confirm-import-match"]')&&focus.dataset.id===importConfirmation?.sourceId;
    render();
    if(focusedReview&&focus!==document.activeElement)root()?.querySelector('[data-os="confirm-import-match"]')?.focus({preventScroll:true});
    else if(focusSummary&&!importConfirmation&&!importChoice&&document.activeElement===document.body)root()?.querySelector('.os-import-review>summary')?.focus({preventScroll:true});
  }
  async function confirmImportMatch(source,button){
    const choice=importConfirmation;
    if(!source||choice?.sourceId!==source.id)return;
    const target=byId(choice.targetId),ids=[source.id,choice.targetId];
    if(ids.some(id=>reviewCloudWrites.has(id)||editLocks.has(id)))return;
    if(!storage||!navigator.onLine||!ready||denied)throw Error('Connect to the internet before linking an import.');
    if(outbox.some(op=>ids.includes(op.listingId))||viewDraft&&ids.includes(viewDraft.listingId))throw Error('Sync pending edits or finish the existing draft before linking.');
    if(!target||importRecordStamp(source)!==choice.sourceStamp||importRecordStamp(target)!==choice.targetStamp){
      importConfirmation=null;render();throw Error('A campaign changed. Open the match again before linking.');
    }
    const token=generation,{uid,scope}=context,database=env.db(),from=ref(source.id),to=ref(target.id),today=env.today();
    const operationIds=Array.from({length:4},()=>newId()),fade=lastImportBadgeFade();
    ids.forEach(id=>reviewCloudWrites.add(id));button.blur();render();
    try{
      const saved=await runTransaction(database,async tx=>{
        const [a,b]=await Promise.all([tx.get(from),tx.get(to)]);
        if(!same(token)||teamLocked())throw Error('Campaign workspace changed.');
        if(!a.exists()||!b.exists())throw Error('A campaign is no longer available. Nothing was linked.');
        const rawA=a.data(),rawB=b.data(),currentA=normaliseListing({...rawA,id:source.id}),currentB=normaliseListing({...rawB,id:target.id});
        if(currentA.lastOperationId===operationIds[1]&&currentB.lastOperationId===operationIds[3])return {previous:currentA,next:currentB};
        if(importRecordStamp(currentA)!==choice.sourceStamp||importRecordStamp(currentB)!==choice.targetStamp)throw Error('A campaign changed. Open the match again before linking.');
        let index=0;
        const result=prepareImportLink(currentA,currentB,{uid,scope,today,makeId:()=>operationIds[index++]});
        const bytes=o=>new TextEncoder().encode(JSON.stringify(o)).length;
        const fields=({revision,lastOperationId,updatedAt,updatedBy,history})=>({revision,lastOperationId,updatedAt,updatedBy,history});
        const fromPatch={...fields(result.previous),archived:true,archivedAt:result.previous.archivedAt,archivedBy:uid};
        const toPatch={...fields(result.next),buyers:result.next.buyers};
        if(bytes({...rawA,...fromPatch})>650000||bytes({...rawB,...toPatch})>650000)throw Error('This workspace is too large to link safely. Nothing was moved.');
        tx.set(to,toPatch,{merge:true});tx.set(from,fromPatch,{merge:true});
        return result;
      });
      if(!same(token))return;
      const receipts=[saved.previous,saved.next].filter(record=>!records.some(l=>l.id===record.id&&l.revision>record.revision));
      records=[...records.filter(l=>!receipts.some(r=>l.id===r.id)),...receipts];
      const wasReviewingThisImport=importConfirmation===choice;
      if(wasReviewingThisImport)importConfirmation=null;
      if(importChoice===source.id)importChoice='';
      expanded.delete('import-row:'+source.id);
      try{await storage.modify({records:receipts});}catch{if(same(token))storageIssue='Import linked in the cloud. The device cache could not update.';}
      if(!same(token))return;
      renderImportReceipt(wasReviewingThisImport);fade();
      env.scheduleChanged?.();
      env.toast('Import linked to '+saved.next.address+'.');
    }catch(error){
      if(!same(token))return;
      if(importConfirmation===choice)importConfirmation=null;
      renderImportReceipt(false);
      if(error.code==='permission-denied')throw Error('You don’t have permission to link these campaigns.');
      if(error.code)throw Error('Link could not be confirmed. Refresh the campaigns before trying again.');
      throw error;
    }finally{
      if(same(token)){
        ids.forEach(id=>reviewCloudWrites.delete(id));
      }
    }
  }
  function archiveControl(l){
    if(l.archived&&l.history.some(h=>h?.kind==='import-linked'))return '<p class="os-muted">This import was linked to another campaign. Its original record is retained in Archived.</p>';
    return `<div class="os-review-controls">${l.reviewCompleted?'<small>Review completed · '+esc(name(l.reviewCompletedBy))+'</small>'+button('Reopen review','reopen-review',l.id):!l.importDraft&&campaignGaps(l).length?button('Mark review complete','mark-review',l.id):''}</div><div class="os-archive-controls">${button(l.archived?'Restore campaign':'Archive campaign',l.archived?'restore-campaign':'archive-campaign',l.id)}</div>`;
  }
  function propertyFacts(b){
    const visits=b.openHomeVisits||[];
    const latest=visits.map(v=>v.date).sort().at(-1)||b.inspectedDate;
    const attendance=visits.length?`${visits.length} ${visits.length===1?'visit':'visits'} · ${dateLabel(latest)}`:latest?'Inspected · '+dateLabel(latest):b.status==='Inspected'?'Inspected':'Inspection unrecorded';
    const contract=b.contractTaken?'Contract taken':b.status==='Contract requested'?'Contract requested':'Contract unrecorded';
    const offer=b.offer?('Offer '+dollars(b.offer)):b.madeOffer||b.status==='Offer received'?'Offer made':'Offer unrecorded';
    return [attendance,contract,offer,b.interestLevel?'Interest · '+b.interestLevel:'Interest unrecorded'];
  }
  function propertyHistory(personId){
    if(!context||denied||!same(generation)||context.mode==='team'&&(!verifiedCampaigns||!env.teamAvailable()))return '';
    const rows=[];
    for(const l of visible()){
      for(const b of l.buyers){
        const exact=b.contactOwnerUid===context.uid&&b.contactId;
        if(b.contactId&&!exact)continue;
        const matches=exact?[]:matchingContacts(b);
        if(exact?b.contactId!==personId:matches.length!==1||matches[0].id!==personId)continue;
        rows.push(`<div><strong>${esc([l.address,l.suburb].filter(Boolean).join(', '))}</strong><p>${esc(propertyFacts(b).join(' · '))}</p></div>`);
      }
    }
    return rows.length?`<details class="os-disclosure"><summary>Property activity (${rows.length})</summary>${rows.join('')}</details>`:'';
  }
  function refreshPropertyHistory(){for(const host of document.querySelectorAll('[data-property-history]')){
    const expanded=host.querySelector('details')?.open;
    const content=propertyHistory(host.dataset.propertyHistory);
    if(host.innerHTML!==content){host.innerHTML=content;if(expanded&&host.firstElementChild)host.firstElementChild.open=true;}
  }}
  function matchingContacts(b){
    const key=phoneKey(b.phone);
    return key?env.contacts().filter(p=>!p.archived&&phoneKey(env.phone(p))===key):[];
  }
  function segmentGci(rows){return rows.reduce((total,l)=>total+listingGci(l)*(mine?l.splits.filter(s=>s.uid===context.uid).reduce((n,s)=>n+s.percent/100,0):1),0);}
  function segmentGciMarkup(rows){return ['Pitched','Pending','Listed','Live','Under Offer','Sold','Settled'].includes(stage)?`<span id="osSegmentGci" class="os-segment-gci" title="${mine?'Your allocated':'Team'} GCI excluding GST for the filtered campaigns"><small>GCI</small><strong>${dollars(segmentGci(rows))}</strong></span>`:'';}
  function listMarkup(){
    const all=visible(),index=campaignSearchIndex(all),filtered=searchListings(index,search);
    shownSearch={index,rows:filtered};
    const due=actionQueue(all,{uid:context.uid,mine,date:env.today()}),active=all.filter(l=>!l.archived&&!l.importDraft&&!CLOSED.has(l.stage));
    const searchButton=`<button type="button" data-os="toggle-search" class="os-search-toggle" aria-label="${searchOpen?'Close campaign search':'Search campaigns'}" aria-expanded="${searchOpen}"${search?' data-has-query="true"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>`;
    return `<div class="os-command-summary"><div><strong>${active.length}</strong><span>active campaigns</span></div><button type="button" data-os="chase"><strong>${due.length}</strong><span>actions due <i aria-hidden="true">↗</i></span></button>${button('New campaign','new','','primary os-new-campaign')}</div>
    <div class="os-campaign-tools">${importQueue(all,true)}</div>
    <nav class="os-stage-buttons" aria-label="Campaign stage">${['All','Pitched','Pending','Listed','Live','Sold'].map(v=>`<button type="button" data-os="stage-filter" data-id="${v}" aria-pressed="${stage===v||v==='Sold'&&stage==='Settled'||v==='Live'&&stage==='Under Offer'}">${v}</button>`).join('')}</nav>
    <div class="os-filters os-browse-filters">${['Sold','Settled'].includes(stage)?`<div class="os-sale-toggle" aria-label="Sale status">${['Sold','Settled'].map(v=>`<button type="button" data-os="stage-filter" data-id="${v}" aria-pressed="${stage===v}">${v}</button>`).join('')}</div>`:''}<label><span class="os-visually-hidden">Ownership</span><select data-os-filter="mine" aria-label="Campaign responsibility"><option value="team"${!mine?' selected':''}>${context.mode==='team'?'Team':'All campaigns'}</option><option value="mine"${mine?' selected':''}>Mine</option></select></label>${searchButton}${segmentGciMarkup(filtered)}
    ${searchOpen?`<label class="os-search-label"><span class="os-visually-hidden">Find a campaign</span><input id="osSearch" type="search" value="${esc(search)}" placeholder="Search address or vendor"></label>`:''}</div>
    <p class="os-list-caption"><span id="osResultCount">${filtered.length}</span> campaigns<span id="osResultQualifier">${search?' found':''}</span> · Priority first</p><div id="osListingRows">${listingRows(filtered,index.allCount)}</div><div class="os-archive-browse">${button(stage==='Archived'?'Back to all campaigns':'Archived campaigns','stage-filter',stage==='Archived'?'All':'Archived')}${button('Campaign walkthrough','walkthrough')}</div>`;
  }
  function campaignSearchIndex(all){
    const uid=context.uid,today=env.today();
    if(searchIndex&&searchIndex.records===records&&searchIndex.outbox===outbox&&searchIndex.stage===stage&&searchIndex.mine===mine&&searchIndex.uid===uid&&searchIndex.today===today)return searchIndex;
    all??=visible();
    // Scope and priority depend on campaign data and the filters, not on each keystroke.
    const entries=all.filter(l=>(stage==='Archived'?l.archived:!l.archived&&!l.importDraft&&(stage==='All'||stage==='Active'&&!CLOSED.has(l.stage)||stage==='Live'&&l.stage==='Under Offer'||l.stage===stage))&&(!mine||l.leadUid===uid||l.associateUid===uid)).map(listing=>({
      listing,terms:[listing.address,listing.suburb,listing.vendorName].join(' ').toLowerCase(),
      due:actionQueue([listing],{mine:false})[0]?.task.dueDate||'9999-12-31',
    })).sort((a,b)=>a.due.localeCompare(b.due)||(b.listing.updatedAt||0)-(a.listing.updatedAt||0));
    return searchIndex={records,outbox,stage,mine,uid,today,entries,allCount:all.length};
  }
  function searchListings(index,value){
    const q=value.toLowerCase(),rows=[];
    for(const entry of index.entries)if(!q||entry.terms.includes(q))rows.push(entry.listing);
    return rows;
  }
  function updateCampaignSearch(input){
    const view=root(),host=view?.querySelector('#osListingRows');
    if(!host||!view.classList.contains('active')||!view.contains(input)||!context||denied)return;
    search=input.value;
    const index=campaignSearchIndex(),rows=searchListings(index,search);
    if(shownSearch?.index!==index||shownSearch.rows.length!==rows.length||rows.some((row,i)=>row!==shownSearch.rows[i])){
      host.innerHTML=listingRows(rows,index.allCount);
      const count=view.querySelector('#osResultCount');if(count&&count.textContent!==String(rows.length))count.textContent=String(rows.length);
      const gci=view.querySelector('#osSegmentGci strong');if(gci){const total=dollars(segmentGci(rows));if(gci.textContent!==total)gci.textContent=total;}
      shownSearch={index,rows};
    }
    const qualifier=view.querySelector('#osResultQualifier'),label=search?' found':'';
    if(qualifier&&qualifier.textContent!==label)qualifier.textContent=label;
    const toggle=view.querySelector('[data-os="toggle-search"]');
    if(toggle?.hasAttribute('data-has-query')!==Boolean(search)){
      if(search)toggle?.setAttribute('data-has-query','true');else toggle?.removeAttribute('data-has-query');
    }
    savePlace();
  }
  const isSoldCampaign=l=>['Sold','Settled'].includes(l.stage);
  const commissionMoney=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',minimumFractionDigits:0,maximumFractionDigits:2});
  function saleFigure(label,value,qualifier=''){
    const shownRate=typeof qualifier==='string'&&qualifier.endsWith('%');
    return `<span class="os-sale-figure"><small>${label}</small><b>${esc(value)}${shownRate?` <span class="os-sale-percent"><span aria-hidden="true">|</span> ${esc(qualifier)}</span>`:qualifier?` <span class="os-sale-rate">${esc(qualifier)}</span>`:''}</b></span>`;
  }
  function commissionPair(l,{showRate=false}={}){
    const amounts=listingCommission(l),rate=showRate&&(l.feeType!=='fixed'&&l.feeRate>0?l.feeRate+'%':amounts&&l.feeType==='fixed'?'Fixed fee':'');
    return `<span class="os-commission-pair">${saleFigure('Commission incl. GST',amounts?commissionMoney.format(amounts.includingGst):'Not set',rate)}${saleFigure('Commission excl. GST',amounts?commissionMoney.format(amounts.excludingGst):'Not set')}</span>`;
  }
  function saleSnapshot(l,{compact=false}={}){
    const fee=listingReferralFee(l),settled=l.stage==='Settled';
    const terms=fee.payable?(fee.kind==='fixed'?commissionMoney.format(fee.amount):fee.amount+'%'):'';
    return `${commissionPair(l,{showRate:true})}<span class="os-sale-facts">${saleFigure(settled?'Settlement date':'Expected settlement',dateLabel(l.settlementDate))}${saleFigure('Referral fee payable',fee.payable?'Yes':'No')}${!compact&&fee.payable?saleFigure('Referral fee',terms+' · '+fee.recipient):''}</span>`;
  }
  const inspectionAddress=value=>String(value||'').trim().toLowerCase().replace(/[,\s]+/g,' ');
  function inspectionBookings(){
    if(practice||!context)return new Map();
    const addresses=new Map(),current=new Map();
    for(const l of visible())if(isSoldCampaign(l)&&!l.archived){
      const address=inspectionAddress([l.address,l.suburb].filter(Boolean).join(', '));
      if(address)addresses.set(address,addresses.has(address)?'':l.id);
    }
    for(const booking of env.inspectionEntries?.()||[]){
      const link=booking.campaign;
      if(link&&(link.scope!==context.scope||link.mode!==context.mode))continue;
      const id=link?link.id:addresses.get(inspectionAddress(booking.address));
      if(!id)continue;
      const prior=current.get(id);
      if(!prior||Boolean(link)>Boolean(prior.campaign)||Boolean(link)===Boolean(prior.campaign)&&booking.at>prior.at)current.set(id,booking);
    }
    return current;
  }
  function inspectionAction(l,booking){
    if(l.archived||!isSoldCampaign(l)||l.stage==='Settled'&&!booking)return '';
    if(!booking)return '<button type="button" class="os-inspection-book" data-os="book-inspection" data-id="'+esc(l.id)+'" aria-label="Book pre-settlement inspection for '+esc(l.address)+'"><span>Pre-Settlement Inspection</span><span class="os-inspection-book-link">Book <i aria-hidden="true">›</i></span></button>';
    const note=`<span>Pre-Settlement Inspection</span><small>${esc(dateLabel(booking.date))} · ${esc(booking.time)}</small>`;
    const calendarLabel=booking.exported?'Calendar export opened; export again':'Add inspection to calendar';
    const icon=booking.exported?'<path d="m5 12 4 4L19 6"/>':'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-9 3v5m-2.5-2.5h5"/>';
    return `<div class="os-inspection-booked"><div class="os-inspection-booked-copy">${note}</div><button type="button" class="os-inspection-calendar${booking.exported?' is-exported':''}" data-os="calendar-inspection" data-id="${esc(l.id)}" aria-label="${calendarLabel}" title="${calendarLabel}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></button></div>`;
  }
  function refreshInspectionRows(){
    const host=root();if(!host?.classList.contains('active')||!context||editor||denied||!['Sold','Settled'].includes(stage))return;
    const rows=[...host.querySelectorAll('[data-os-inspection]')];if(!rows.length)return;
    const current=inspectionBookings();
    for(const row of rows){
      const l=byId(row.dataset.osInspection);if(!l)continue;
      const markup=inspectionAction(l,current.get(l.id));if(row._inspectionMarkup===markup)continue;
      const action=row.contains(document.activeElement)?document.activeElement.dataset.os:'';
      row.innerHTML=markup;row._inspectionMarkup=markup;
      if(action)row.querySelector('button')?.focus({preventScroll:true});
    }
  }
  function highlightInspectionBooking(campaignId,bookingId){
    const host=root();
    if(!host?.classList.contains('active')||!['Sold','Settled'].includes(stage)||!env.highlightInspection)return;
    const row=[...host.querySelectorAll('[data-os-inspection]')].find(item=>item.dataset.osInspection===campaignId);
    const copy=row?.querySelector('.os-inspection-booked-copy');
    if(!copy)return;
    const booking=inspectionBookings().get(campaignId),listing=byId(campaignId);
    if(!listing||booking?.id!==bookingId)return;
    row._inspectionMarkup=inspectionAction(listing,booking);
    env.highlightInspection(copy);
  }
  function listingRows(list,allCount){const today=env.today(),inspections=['Sold','Settled'].includes(stage)&&list.length?inspectionBookings():null;return list.length?list.map(l=>{
    const queue=actionQueue([l],{mine:false}),overdue=queue.filter(r=>r.task.dueDate<today).length,next=queue[0]?.task,date=campaignNextDate(l,today),blocked=outbox.some(op=>op.listingId===l.id&&op.state==='blocked');
    const sold=isSoldCampaign(l)&&['Sold','Settled'].includes(stage);
    const nextLine=next?`<span class="os-next-line"><i aria-hidden="true">↳</i> ${esc(next.title)}<small>${dueLabel(next.dueDate)} · ${esc(name(next.assignedToUid))}</small></span>`:sold?'':date?`<span class="os-next-line">${esc(date[0])} · ${dateLabel(date[1])}</span>`:'<span class="os-next-line">No open actions</span>';
    const row=`<button class="os-listing-row" type="button" data-os="open" data-id="${esc(l.id)}"><span><span class="os-record-stage${overdue?' is-urgent':''}">${esc(l.archived?'Archived':l.stage)}${blocked?'<em>Review unsynced changes</em>':overdue?`<em>${overdue} overdue</em>`:''}</span><strong>${esc(l.address)}</strong>${sold?'':`<small>${esc([l.suburb,l.vendorName].filter(Boolean).join(' · '))}</small>`}${nextLine}</span><span class="os-row-end"><span class="os-agent-mark" aria-label="Lead ${esc(name(l.leadUid))}">${esc(initials(name(l.leadUid)))}</span><i aria-hidden="true">›</i></span></button>`;
    return sold?`<article class="os-sold-list-card">${row}<div class="os-sold-list-figures">${saleSnapshot(l,{compact:true})}</div><div data-os-inspection="${esc(l.id)}">${inspectionAction(l,inspections?.get(l.id))}</div></article>`:row;
  }).join(''):`<div class="os-empty"><span class="os-empty-mark" aria-hidden="true">↗</span><h3>${allCount?'No matching campaigns':'Your next listing starts here'}</h3><p>${allCount?'Try another address, stage or responsibility.':'Bring the vendor, team and next steps into one place. Start from a contact or add a campaign.'}</p>${allCount?'':button('Create your first campaign','new','','primary')}</div>`}
  const initials=value=>String(value).split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase();
  const dueLabel=date=>date===env.today()?'Today':date<env.today()?'Overdue · '+dateLabel(date):dateLabel(date);

  function taskTitleNamesBuyer(title,buyerName){
    const words=value=>String(value).toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();
    const buyer=words(buyerName);
    return Boolean(buyer&&` ${words(title)} `.includes(` ${buyer} `));
  }
  function taskRows(rows,{readonly=false,grouped=false,buyerLinks=false}={}){return rows.map(({listing:l,task:t})=>{
    const buyer=(buyerLinks||grouped)&&t.relatedBuyerId?l.buyers.find(b=>b.id===t.relatedBuyerId):null;
    const link=buyerLinks&&buyer?`<button type="button" class="os-task-buyer" data-os="task-buyer" data-id="${esc(l.id)}" data-task="${esc(t.id)}" aria-label="Open buyer: ${esc(buyer.name)}">Buyer: ${esc(buyer.name)} <span aria-hidden="true">›</span></button>`
      :grouped&&buyer&&!taskTitleNamesBuyer(t.title,buyer.name)?`<small class="os-task-buyer-context">Buyer: ${esc(buyer.name)}</small>`
      :(grouped||buyerLinks)&&t.relatedBuyerId&&!buyer?'<small>Linked buyer unavailable</small>':'';
    return `<article class="os-task-row${t.status==='done'?' is-done':''}"><button type="button" class="os-check" data-os="toggle-task" data-id="${esc(l.id)}" data-task="${esc(t.id)}" aria-label="${t.status==='done'?'Reopen':'Complete'} ${esc(t.title)}" aria-pressed="${t.status==='done'}"${readonly?' disabled':''}>${t.status==='done'?'✓':''}</button><div><button type="button" class="os-task-title" data-os="open-task" data-id="${esc(l.id)}">${esc(t.title)}</button>${grouped||selected===l.id&&root()?.classList.contains('active')?'':`<small>${esc(l.address)}</small>`}<div class="os-task-meta"><small class="${t.status!=='done'&&t.dueDate<env.today()?'os-overdue':''}">${esc(name(t.assignedToUid))} · ${t.status==='done'?'Completed':dueLabel(t.dueDate)}</small>${link}</div>${t.note?`<p>${esc(t.note)}</p>`:''}</div>${!readonly?`<button type="button" class="os-edit-action" data-os="edit-task" data-id="${esc(l.id)}" data-task="${esc(t.id)}" aria-label="Edit action: ${esc(t.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a3 3 0 0 0-4-4L4 15z"/></svg></button>`:''}</article>`;}).join('')}
  function chaseMarkup(){
    const dueDate=returnToday&&validDate(todayDate)?todayDate:env.today();
    const rows=actionQueue(visible(),{uid:context.uid,mine,date:chaseDue?dueDate:''}),properties=new Map();
    for(const row of rows){if(!properties.has(row.listing.id))properties.set(row.listing.id,[]);properties.get(row.listing.id).push(row);}
    return `${returnToday?`<div class="os-detail-nav">${button('‹ Back to Schedule','back-to-schedule')}</div>`:''}<div class="os-filters"><label>Responsibility<select data-os-filter="mine"><option value="team"${!mine?' selected':''}>${context.mode==='team'?'Team tasks':'All tasks'}</option><option value="mine"${mine?' selected':''}>My tasks</option></select></label><label>When<select data-os-filter="chase"><option value="all"${!chaseDue?' selected':''}>All outstanding</option><option value="due"${chaseDue?' selected':''}>${dueDate===env.today()?'Due and overdue':'Due by '+esc(dateLabel(dueDate))}</option></select></label></div>${rows.length?`<p class="os-list-caption">${rows.length} outstanding ${rows.length===1?'task':'tasks'} · ${properties.size} ${properties.size===1?'property':'properties'}</p>`+[...properties.values()].map(items=>{
      const l=items[0].listing,key='property:'+l.id,agents=[...new Set(items.map(r=>name(r.task.assignedToUid)))],overdue=items.filter(r=>r.task.dueDate<env.today()).length,today=items.filter(r=>r.task.dueDate===env.today()).length;
      const timing=[overdue?overdue+' overdue':'',today?today+' due today':''].filter(Boolean).join(' · ')||'Next task '+dueLabel(items[0].task.dueDate);
      return `<details class="os-property-tasks" data-os-task-group="${esc(l.id)}"${expanded.has(key)?' open':''}><summary><span class="os-property-task-heading"><strong>${esc(l.address)}</strong><small>${items.length} ${items.length===1?'task':'tasks'} outstanding · ${esc(agents.join(', '))}</small><small${overdue?' class="os-overdue"':''}>${esc(timing)}</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg></summary><div class="os-property-task-items">${taskRows(items,{grouped:true})}</div></details>`;
    }).join(''):'<div class="os-empty"><h3>No outstanding campaign tasks</h3><p>Assigned tasks appear here as campaigns progress.</p></div>'}${personalFollowUpsMarkup()}`;
  }
  function personalFollowUpsMarkup(){const rows=env.followUps?.()||[];return `<section class="os-section"><h3>Your contact and appointment follow-ups</h3><p class="os-muted">Your existing AGNT follow-ups, read directly from their original records. These private details are not published to the team workspace.</p>${rows.map(row=>`<article class="os-task-row"><div><strong>${esc(row.name)}</strong><small>${esc(row.role)} · ${esc(dateLabel(row.dueDate))}</small><p>${esc(row.why)}</p></div>${button('Open follow-up','personal-followup',row.id)}</article>`).join('')||'<p class="os-muted">No existing follow-ups due.</p>'}</section>`;}
  function gciMarkup(){
    const rows=visible(),people=new Map(members().map(m=>[m.uid,m]));
    for(const l of rows)for(const split of l.splits)if(!people.has(split.uid))people.set(split.uid,{uid:split.uid,name:name(split.uid)});
    for(const uid of env.goals?.agentIds()||[])if(!people.has(uid))people.set(uid,{uid,name:name(uid)});
    const list=[...people.values()];
    if(!list.some(m=>m.uid===gciAgent))gciAgent=context.uid;
    const selectedPeriod=['month','year','fy'].includes(period)?period:'fy';
    const options={period:selectedPeriod,today:env.today()};
    const team=context.mode==='team'&&gciView==='team';
    const leaderboard=team?list.map(m=>({...m,...gciPerformance(rows,{...options,uid:m.uid,annualTarget:env.goals?.target(m.uid)||0})}))
      .sort((a,b)=>b.actual-a.actual||b.listedGci-a.listedGci||a.name.localeCompare(b.name)):[];
    const summary=gciPerformance(rows,{...options,uid:team?'':gciAgent,
      annualTarget:team?(env.goals?.target('team')||0):(env.goals?.target(gciAgent)||0)});
    return gciDashboard({team,teamAvailable:context.mode==='team',agent:gciAgent,period:selectedPeriod,members:list,summary,leaderboard,error:env.goals?.error()||''});
  }
  const ownerCallTime=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
  const logCallIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H6a2 2 0 0 0-2 2v13a1 1 0 0 0 1 1h13a2 2 0 0 0 2-2v-4M8 8h4M8 12h2m2 4 1-4 6-6 3 3-6 6-4 1Z"/></svg>';
  const editIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a3 3 0 0 0-4-4L4 15z"/></svg>';
  const dialNumber=phone=>{const v=String(phone||'').replace(/[^+\d]/g,'');return v.replace(/\D/g,'').length>=6?v:'';};
  const iconsCanLog=()=>!practice&&storage&&!viewDraft;
  function contactIcons(dial,callAttrs,logAttrs,label){
    if(practice)return '';
    return `${dial?`<a href="tel:${esc(dial)}" ${callAttrs} aria-label="Call ${esc(label)}" title="Call ${esc(label)}">${env.contactActionIcon('call')}</a><a href="sms:${esc(dial)}" data-os-sms="1" ${callAttrs.replace(/data-os="[^"]*"/,'')} aria-label="SMS ${esc(label)}" title="SMS ${esc(label)}">${env.contactActionIcon('sms')}</a>`:''}${logAttrs?`<button type="button" ${logAttrs} aria-label="Log ${esc(label)} call" title="Log ${esc(label)} call">${logCallIcon}</button>`:''}`;
  }
  function callbackContactIcons(listingId,buyer){
    if(!dialNumber(buyer.phone))return '<small>No mobile recorded</small>';
    return [['call','Call buyer'],...(buyer.doNotSms===true?[]:[['sms','SMS buyer']])].map(([action,label])=>`<button type="button" data-os="run-${action}" data-id="${esc(listingId)}" aria-label="${label}" title="${label}">${env.contactActionIcon(action)}</button>`).join('');
  }
  function vendorSection(l){
    const owners=ownersFor(l),primary=owners[0],dial=dialNumber(primary?.phone),hasPhone=!practice&&dial,canLog=iconsCanLog()&&primary;
    const icons=primary?contactIcons(dial,vendorCallAttributes(l,primary),canLog?vendorCallAttributes(l,primary,'vendor-log'):'','vendor'):'';
    const open=expanded.has(l.id+':vendor-brief');
    return `<section class="os-call-brief${hasPhone?' has-vendor-phone':''}${canLog?' has-vendor-log':''}">
      <details class="os-vendor-dropdown" data-os-expand="vendor-brief"${open?' open':''}>
        <summary>${owners.length>1?'Vendors · '+owners.length:'Vendor'}</summary><div class="os-vendor-detail">${open||practice?vendorSectionDetails(l):''}</div>
      </details>
      ${icons?`<div class="os-vendor-quick os-icon-actions" role="group" aria-label="Primary vendor actions">${icons}</div>`:''}
      </section>`;
  }
  function vendorSectionDetails(l){
    const active=['Listed','Live','Under Offer'].includes(l.stage);
    return ownersMarkup(l)+(active?`<h3 class="os-vendor-heading">Vendor call brief</h3>${vendorBriefDetails(l)}`:'');
  }
  function vendorBriefDetails(l){
    const today=env.today(),brief=buyerCallBrief(l),milestone=campaignNextDate(l,today),update=ownerUpdate(l,{today,now:Date.now()});
    const count=brief.missingFollowups.length,last=update.lastCall;
    const since=last?'Since last connected vendor call · '+ownerCallTime.format(last.at)+(last.vendorName?' · '+last.vendorName:''):'Last 7 days · No connected vendor call logged';
    const feedback=update.feedback.slice(0,5).map(f=>`<article class="os-owner-feedback"><strong>${esc(f.buyerName)}</strong><small>${esc(ownerCallTime.format(f.at))}</small><p>${esc(f.note)}</p></article>`).join('');
    const expand=key=>expanded.has(l.id+':'+key)?' open':'';
    return `
      <p class="os-owner-window">${esc(since)}</p>
      <dl class="os-facts os-owner-period">
        <div><dt>Recorded inspection visits</dt><dd>${update.inspections} · ${update.inspectedBuyers} ${update.inspectedBuyers===1?'buyer':'buyers'}</dd></div>
        <div><dt>Active visitors without a connected callback</dt><dd>${update.feedbackGaps}</dd></div>
        <div><dt>Buyer tasks due now</dt><dd>${update.dueBuyerTasks}</dd></div>
        ${milestone?`<div><dt>Next date · ${esc(milestone[0])}</dt><dd>${esc(dateLabel(milestone[1]))}</dd></div>`:''}</dl>
      ${update.sameDayVisits?`<p class="os-muted os-owner-evidence">${update.sameDayVisits} same-day ${update.sameDayVisits===1?'visit is':'visits are'} excluded because the timing relative to the vendor call isn’t confirmed.</p>`:''}
      ${playAllowed(l)?button('Campaign playbook','playbook',l.id):''}
      ${practice?'':`<details class="os-disclosure os-owner-update-details" data-os-expand="owner-share"${expand('owner-share')}><summary>WhatsApp vendor summary</summary><div id="osOwnerShare">${ownerShare?.listingId===l.id?ownerShareMarkup(l):''}</div></details>`}
      <details class="os-disclosure os-owner-update-details" data-os-expand="owner-feedback"${expand('owner-feedback')}><summary>Buyer feedback <span>${update.feedback.length||'None logged'}</span></summary>
        ${feedback?`<p class="os-muted">Logged buyer call notes. Check what’s appropriate to share.</p>${feedback}${update.feedback.length>5?button('See all in History','detail-tab','activity'):''}`:'<p class="os-muted">No connected buyer call notes recorded in this period.</p>'}</details>
      <details class="os-disclosure os-owner-update-details" data-os-expand="owner-pipeline"${expand('owner-pipeline')}><summary>Current buyer position <span>${brief.activeCount} active</span></summary>
        <p class="os-muted">Current records, not changes since the call.</p>
        <dl class="os-facts"><div><dt>Active buyers who took a contract</dt><dd>${update.contracts}</dd></div>
          <div><dt>Active buyers with a recorded offer</dt><dd>${update.offers}</dd></div>
          <div><dt>Highest recorded offer from active buyers</dt><dd>${brief.highestOffer?dollars(brief.highestOffer):'None recorded'}</dd></div></dl></details>
      ${count?`<button type="button" class="os-brief-chase" data-os="review-buyers">${count} ${count===1?'buyer needs':'buyers need'} a follow-up <span aria-hidden="true">→</span></button>`:''}`;
  }
  const ownerVariations=[['quick','Quick update'],['full','Full update'],['offers','Offers first']];
  function shareRecipients(l){
    return ownersFor(l).flatMap((o,i)=>{
      const number=ownerWhatsAppNumber(o.phone);
      return number?[{...o,number,key:(o.id||i)+':'+number}]:[];
    });
  }
  function shareLink(owner,message){
    return owner&&message.trim()?'https://wa.me/'+owner.number+'?text='+encodeURIComponent(message.trim().toWellFormed?.()??message.trim()):'';
  }
  function newOwnerDraft(l,variation){
    const summary=ownerUpdate(l,{today:env.today(),now:Date.now()});
    const draft=ownerWhatsAppDraft({address:l.address,summary,variation}),outstanding=vendorOutstanding(l);
    const extra=outstanding.length?'\n\nStill to confirm\n'+outstanding.map(t=>'• '+t).join('\n'):'';
    return (draft+extra).length<=1800?draft+extra:draft;
  }
  function prepareOwnerShare(l){
    if(ownerShare?.listingId===l.id)return;
    const owners=shareRecipients(l),draft=newOwnerDraft(l,'quick');
    ownerShare={listingId:l.id,variation:'quick',recipient:owners.length===1?owners[0].key:'',draft,generated:draft};
  }
  function ownerShareMarkup(l){
    const owners=shareRecipients(l),owner=owners.find(o=>o.key===ownerShare.recipient),href=shareLink(owner,ownerShare.draft);
    return `<p class="os-muted">Review the draft and the recipient. WhatsApp opens with the text filled in; you press Send there.</p>
      ${!navigator.onLine||!ready||message||outbox.some(o=>o.listingId===l.id)?'<p class="os-muted">This draft may include cached or unsynced campaign information. Check the figures before sharing.</p>':''}
      ${owners.length?`<label>Recipient<select name="ownerShareTo"><option value="">Choose an owner</option>${owners.map(o=>`<option value="${esc(o.key)}"${o.key===owner?.key?' selected':''}>${esc(o.name)} · +${esc(o.number)}</option>`).join('')}</select></label>`:'<p class="os-muted">No owner has a usable WhatsApp number recorded. You can still copy the draft.</p>'}
      <label>Message version<select name="ownerShareVariation">${ownerVariations.map(([key,label])=>`<option value="${key}"${key===ownerShare.variation?' selected':''}>${label}</option>`).join('')}</select></label>
      <label>Message preview<textarea name="ownerShareDraft" rows="8" maxlength="1800" spellcheck="true">${esc(ownerShare.draft)}</textarea></label>
      <div class="os-inline-actions os-owner-share-actions">${button('Refresh draft','owner-share-refresh',l.id)}${button('Copy message','owner-share-copy',l.id)}<a data-os="owner-share-open" data-id="${esc(l.id)}" target="_blank" rel="noopener noreferrer"${href?' href="'+esc(href)+'"':' hidden'}>Open WhatsApp</a></div>`;
  }
  function updateOwnerShareLink(l,host=root()?.querySelector('#osOwnerShare')){
    const owner=shareRecipients(l).find(o=>o.key===ownerShare.recipient),href=shareLink(owner,ownerShare.draft);
    const link=host?.querySelector('[data-os="owner-share-open"]');
    if(link){link.hidden=!href;if(href)link.href=href;else link.removeAttribute('href');}
    return href;
  }
  function refreshOwnerShare(l,host,variant){
    if(ownerShare.draft!==ownerShare.generated&&!window.confirm('Replace your edited message with a fresh campaign summary?')){
      host.querySelector('[name="ownerShareVariation"]').value=ownerShare.variation;return;
    }
    ownerShare.variation=variant;ownerShare.generated=ownerShare.draft=newOwnerDraft(l,variant);
    host.querySelector('[name="ownerShareDraft"]').value=ownerShare.draft;updateOwnerShareLink(l,host);
  }
  function repeatInspectionMarker(buyer,today){
    if(!Array.isArray(buyer.openHomeVisits)||buyer.openHomeVisits.length<2)return '';
    let firstDate='',firstTime=null;
    for(const visit of buyer.openHomeVisits){
      const date=visit?.date;if(!validDate(date)||date>today)continue;
      if(firstDate&&date!==firstDate)return repeatInspectionDot;
      firstDate=date;
      const clock=/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(text(visit.time,40));
      if(!clock)continue; // An undated or untimed duplicate is not evidence of another session.
      const hour=Number(clock[1]),minute=Number(clock[2]),period=clock[3]?.toLowerCase();
      if(minute>=60||hour>23||period&&(hour<1||hour>12))continue;
      const time=(period?hour%12+(period==='pm'?12:0):hour)*60+minute;
      if(firstTime!==null&&time!==firstTime)return repeatInspectionDot;
      firstTime=time;
    }
    return '';
  }
  const repeatInspectionDot='<span class="os-ofi-repeat-dot" role="img" aria-label="Repeat open-home visitor" title="Attended more than one open home"></span>';
  function inspectionMarkup(listing,buyer){
    const visits=buyer.openHomeVisits;
    if(!Array.isArray(visits)||!visits.length)return '';
    return `<details class="os-disclosure"><summary>${visits.length} open-home ${visits.length===1?'visit':'visits'}</summary>
      ${visits.map(v=>`<p><strong>${esc(dateLabel(v.date))} · ${esc(v.time)}</strong>${v.documentsSent?' · Docs sent':''}${v.details?`<br>${esc(v.details)}`:''}</p>`).join('')}
      </details>${!buyer.contactId?`<button type="button" data-os="save-inspection-buyer" data-id="${esc(listing.id)}" data-buyer="${esc(buyer.id)}">Add to Buyer Prospecting</button>`:''}`;
  }
  function blockedListingMarkup(l){
    const blocked=outbox.find(o=>o.listingId===l.id&&o.state==='blocked');
    return blocked?`<div class="os-notice"><p>${esc(blocked.error)}</p>${button('Download unsynced draft','export-draft',l.id)}${button('Discard unsynced changes; use latest','discard-pending',l.id)}</div>`:'';
  }
  function nextMoveFor(l){
    if(!l||!context||!storage||practice||denied||viewDraft||outbox.some(o=>o.listingId===l.id&&o.state==='blocked'))return null;
    return campaignNextMove(l,{uid:context.uid,today:env.today(),excludedIds:new Set(env.excludedContacts?.()||[])});
  }
  function nextMoveMarkup(l){
    const move=nextMoveFor(l);if(!move)return '';
    const {buyer,task,date,evidence}=move;
    const title=task?'Follow up with '+buyer.name:'Call '+buyer.name;
    const why=task?dueLabel(task.dueDate)+' · '+task.title:[evidence,'Inspected '+dateLabel(date),'No campaign follow-up logged'].filter(Boolean).join(' · ');
    return `<button type="button" class="os-next-move" data-os="next-move" data-id="${esc(l.id)}"><span><small>Next move</small><strong>${esc(title)}</strong><small>${esc(why)}</small></span><span aria-hidden="true">›</span></button>`;
  }
  function nextMoveForBuyer(l,buyerId){return nextMoveTarget?.listingId===l?.id&&nextMoveTarget?.buyerId===buyerId?nextMoveTarget:null;}
  function showBuyerOutcome(l,buyer,target){
    showEditor('buyer-call',l,buyer.id,{...buyer,callId:newId(),...(target?{nextMove:true,nextMoveTaskId:target.taskId}:{})});
  }
  function focusNextMoveBuyer(buyerId){
    const row=[...root().querySelectorAll('[data-os-buyer-row]')].find(el=>el.dataset.osBuyerRow===buyerId);
    (row?.querySelector('[data-os="buyer-call"],[data-os="next-move-log"]')||row?.querySelector('summary'))?.focus({preventScroll:true});
    row?.scrollIntoView({block:'center'});
  }
  const planKey=l=>'agnt:targets-v1:'+JSON.stringify([context.uid,context.scope,l.id]);
  function targetsFor(l){
    if(practice)return {};
    try{return JSON.parse(localStorage.getItem(planKey(l))||'{}')||{}}catch{return {}}
  }
  const planning=l=>l&&!l.archived&&!l.importDraft&&!['Withdrawn','Lost','Settled'].includes(l.stage);
  const playTeam=()=>context.mode==='team'?context.scope:'';
  const styleKey=()=> 'agnt:play-style:'+JSON.stringify([context.uid,context.mode,context.scope]);
  function playAllowed(l){
    return !!(l&&context&&!practice&&ready&&!denied&&same(generation)&&!teamLocked()&&!l.archived&&!l.importDraft&&!['Lost','Withdrawn'].includes(l.stage)&&
      [l.leadUid,l.associateUid,...l.tasks.map(t=>t.assignedToUid)].includes(context.uid));
  }
  function playRows(l,plan=campaignPlan(l,targetsFor(l),env.today()),queue=runQueue(l)){
    return communicationPlan(l,{today:env.today(),uid:context.uid,plan,queue});
  }
  function playEntry(l){
    if(!playAllowed(l))return '';
    return `<div class="os-section-head"><div><h3>Campaign updates</h3><p class="os-muted">Messages and vendor reports</p></div>${button('Playbook','playbook',l.id)}</div>`;
  }
  function playWho(l,r){
    if(!r.buyerId&&!r.ownerId)return {name:r.role,phone:'',person:'',team:playTeam(),restricted:true,revision:l.revision};
    return outreachRecipient({listingId:l.id,buyerId:r.buyerId,ownerId:r.ownerId});
  }
  function playIssue(l,r,directory){
    if(r.block)return r.block;
    if(outbox.some(o=>o.listingId===l.id))return 'Wait for campaign changes to sync.';
    if(!r.buyerId&&!r.ownerId)return '';
    const who=playWho(l,r);
    if(!who?.name||!mobileKey(who.phone))return 'Check the linked name and Australian mobile.';
    const person=r.buyerId?l.buyers.find(x=>x.id===r.buyerId):l;
    const mobile=mobileKey(who.phone);
    if(l.buyers.some(b=>mobileKey(b.phone)===mobile&&(b.doNotContact||b.doNotSms)))return 'Messaging is restricted for this number.';
    if(person?.contactId&&person.contactOwnerUid!==context.uid)return 'Ask the contact owner to verify this link and permission.';
    
    return env.playProblem(who,directory);
  }
  function showPlaybook(id,focus='',offset=0){
    const l=byId(id);if(!playAllowed(l))return env.toast('Verify campaign access and assignment first.');
    const token=generation,today=env.today(),snapshot=JSON.stringify(l);
    const current=()=>same(token)&&playAllowed(byId(id))&&today===env.today()&&JSON.stringify(byId(id))===snapshot;
    const back=()=>{if(current())showPlaybook(id,focus,offset)};
    let index,style,entries;
    try{
      index=env.playIndex(playTeam());
      style=Number(localStorage.getItem(styleKey()))||0;
      entries=playRows(l).map(row=>({row,receipt:index(row.key)}));
    }catch{return env.toast('Check device storage. Reopen the playbook before sharing.')}
    const directory=env.playDirectory(),order=e=>e.receipt?.pending?0:e.receipt?.state==='confirmed'?4:e.row.priority&&(!e.row.due||e.row.due<=today)?1:e.row.report?2:3;
    entries.sort((a,b)=>order(a)-order(b)||(a.row.due||'9999').localeCompare(b.row.due||'9999'));
    const ix=entries.findIndex(e=>e.row.key===focus);
    if(ix>=0)entries.unshift(entries.splice(ix,1)[0]);
    const size=12,page=entries.slice(offset,offset+size);
    const line=({row:r,receipt},i)=>{
      const issue=playIssue(l,r,directory),sent=receipt?.state==='confirmed',pending=receipt?.pending;
      const who=playWho(l,r),label=r.buyerId?who?.name:'';
      const copy=!r.ownerId&&!r.buyerId,channel=copy?'Copy':r.report&&ownersFor(l).length===1?'WhatsApp group or SMS':'SMS';
      const result=sent?'Confirmed by you · '+new Date(receipt.confirmedAt).toLocaleDateString('en-AU')+' · '+Math.max(0,Math.round((receipt.confirmedAt-receipt.at)/60000))+' min from draft':pending?'Check before another handoff':receipt?'Last attempt not sent':'';
      return `<div class="field-recipient" data-play="${r.code}"><b>${esc([r.title,label].filter(Boolean).join(' · '))}</b>
        <small>${esc([r.role,channel,r.owner===context.uid?'You':name(r.owner),r.due?'Due '+dateLabel(r.due):''].filter(Boolean).join(' · '))}</small><small>${esc(r.reason)}</small>
        ${result?'<small>'+esc(result)+'</small>':''}
        <div class="play-actions">${pending?`<button data-result="${i}">Review outcome</button>`:sent?'':issue?`<p class="field-warning">${esc(issue)}</p>`:
          `<button data-compose="${i}" data-channel="${copy?'copy':'sms'}">${copy?'Preview update':'Review SMS'}</button>${r.report&&ownersFor(l).length===1?`<button data-compose="${i}" data-channel="group">Preview group update</button>`:''}`}
        ${r.taskId?`<button data-task-row="${i}">View action</button>`:''}
        ${!pending&&!sent&&(issue||r.route==='plan')?`<button data-fix="${i}">${esc(r.block&&r.route==='link'?'Add link':r.route==='plan'&&(!issue||r.block)?'Review plan':r.block&&r.route==='stage'?'Review dates':r.buyerId?'Check buyer':'Check campaign')}</button>`:''}
      </div></div>`;
    };
    const waiting=index.pending.filter(p=>p.listingId===id&&!entries.some(e=>e.receipt?.id===p.id));
    const d=fieldDialog({title:'Campaign playbook',eyebrow:l.address,body:`<p>${esc(l.stage)} · ${entries.filter(e=>e.receipt?.state==='confirmed').length} confirmed by you for these steps on this device. Check with your team before sharing.</p>
      ${waiting.map((p,i)=>`<button data-older="${i}">Review earlier handoff · ${esc(p.title)}</button>`).join('')}
      ${!navigator.onLine?'<p>Offline · check saved facts again when connected.</p>':''}
      ${page.map(line).join('')||'<p>No messages due for your role at this stage. Check campaign actions and dates.</p>'}
      ${offset?'<button data-plays="-1">Previous updates</button>':''}${offset+size<entries.length?'<button data-plays="1">More updates</button>':''}
      <details><summary>Team Pana · message style</summary>
      <label>Closing for my drafts on this device<select data-closing>${playClosings.map((x,i)=>`<option value="${i}" ${i===style?'selected':''}>${esc(x||'No extra closing')}</option>`).join('')}</select></label>
      <button data-reset-style>Reset closing</button><small role="status" data-style-status></small></details>
      <details><summary>Agency checks · optional</summary><p>Only use agency-approved steps. Save status only in a campaign action visible to the team. Keep identity, screening and payment details outside AGNT. A tick does not certify compliance.</p>
      ${agencyChecks.map((t,i)=>{const match=l.tasks.find(a=>a.title===t);return `<button data-check="${i}">${match?(match.status==='done'?'Done · ':'View · '):'Add · '}${esc(t)}</button>`}).join('')}</details>`});
    d.dataset.playbook=id;d.dataset.restricted='1';
    function saveStyle(value){
      if(!current())return d.close();
      try{
        localStorage.setItem(styleKey(),String(value));style=value;
        d.querySelector('[data-closing]').value=String(value);d.querySelector('[data-style-status]').textContent='Saved for your drafts on this device.';
      }catch{d.fail('Could not save the preference.')}
    }
    d.querySelector('[data-closing]').onchange=e=>saveStyle(Number(e.target.value));
    d.onclick=e=>{
      const b=e.target.closest('button');if(!b||!d.open||b.hasAttribute('data-field-close'))return;
      if(!current()){d.close();return env.toast('Campaign changed. Reopen the playbook.')}
      const data=b.dataset;
      if(data.older!==undefined)return env.playReview(waiting[data.older].id);
      if(data.plays)return showPlaybook(id,focus,offset+size*Number(data.plays));
      if(data.resetStyle!==undefined)return saveStyle(0);
      if(data.check!==undefined){
        const title=agencyChecks[data.check],task=l.tasks.find(t=>t.title===title);
        d.close();return showEditor('task',l,task?.id||'',task?null:{title,dueDate:today,assignedToUid:context.uid,kind:'Campaign'});
      }
      const entry=page[data.result??data.taskRow??data.fix??data.compose];if(!entry)return;
      const {row:r,receipt}=entry;
      if(data.result!==undefined)return env.playReview(receipt.id);
      if(data.taskRow!==undefined){d.close();return showEditor('task',l,r.taskId)}
      if(data.fix!==undefined){
        d.close();
        if(r.route==='plan'&&planning(l)&&(!playIssue(l,r)||r.block))return reviewPlan(l);
        if(r.block&&r.route==='link')return showEditor('link',l);
        if(r.block&&r.route==='stage')return showEditor('stage',l,'',{stage:l.stage});
        return r.buyerId?showEditor('buyer',l,r.buyerId):showEditor('listing',l);
      }
      const copy=data.channel!=='sms';
      const resolve=()=>current()&&playRows(byId(id)).some(x=>x.key===r.key&&x.body===r.body)?playWho(l,r):null;
      const problem=()=>!current()?'Reopen the campaign.':playIssue(l,r);
      const issue=problem();if(issue)return d.fail(issue);
      const row={listingId:id,buyerId:r.buyerId,ownerId:r.ownerId,play:r.key,playRevision:l.revision};
      const body=[r.body,playClosings[style]].filter(Boolean).join('\n\n');
      const draft=env.playCompose({row,ref:JSON.stringify([playTeam(),id,r.buyerId,r.ownerId||r.role]),resolve,problem,title:r.title,source:copy?'campaign-copy':'campaign',
        message:body,address:l.address,reason:l.address,copy:copy?(r.report?'Existing vendor WhatsApp group':'Verified '+r.role.toLowerCase()+' conversation'):'',marketing:!copy||r.report,onCancel:back});
      if(draft?.dataset.smsCompose){
        draft.dataset.playbook=id;draft.dataset.restricted='1';
        // A preview is local, ephemeral and distinct from an attempted handoff.
        row.preparedAt=Date.now();
      }
    };
  }

  function planSummary(l){
    if(!planning(l))return '';
    const model=campaignPlan(l,targetsFor(l),env.today());
    const status=model.contract?'Launch blocked · NSW contract unconfirmed':model.blockers.length?model.blockers.length+' launch checks open':'Dates and milestones';
    return `<div class="os-section-head"><div><h3>${esc(status)}</h3><p class="os-muted">${model.missed?'Target missed · revise the plan':model.dates.launch?'Launch · '+esc(model.dates.launch):'Review the proposed schedule'}</p></div>${button('Review plan','review-plan',l.id)}</div>`;
  }
  function reviewPlan(l){
    const token=generation;
    const accessible=()=>same(token)&&!denied&&planning(byId(l.id))&&byId(l.id).revision===l.revision&&env.teamAvailable()&&(context.mode!=='team'||verifiedCampaigns);
    if(!accessible()||practice)return env.toast('Check campaign access before planning.');
    let targets=targetsFor(l),plan;
    const keys=['launch','auction','settlement'];
    const form=fieldDialog({title:'Campaign readiness',eyebrow:l.address,body:`<p>Targets are private to this device. The shared campaign and its existing tasks keep their dates. Suggested dates use calendar days.</p>
      ${keys.map(key=>`<label>Target ${key}<input type="date" data-target="${key}" value="${esc(targets[key]||'')}" ${(key==='launch'&&['Live','Under Offer','Sold'].includes(l.stage)||key==='auction'&&l.stage==='Sold')?'disabled':''}></label><small>Campaign date · ${esc(l[key+'Date']||'None')}</small>`).join('')}
      <button type="button" class="field-primary" data-save-targets>Save targets on this device</button><p role="status" data-impact></p><div data-plan></div>`});
    form.dataset.campaignPlan='1';
    const status=form.querySelector('[data-impact]');
    function preview(){
      targets=Object.fromEntries([...form.querySelectorAll('input[data-target]')].map(i=>[i.dataset.target,i.value]));
      plan=campaignPlan(l,targets,env.today());
      const drift=plan.rows.filter(r=>r.task&&!r.done&&r.suggested&&r.due!==r.suggested).length;
      status.textContent=[plan.missed?'Launch target missed. Choose a fallback date.':'',plan.contract?'Launch blocked until contract readiness is recorded. Verify with the solicitor.':'',plan.blockers.length?plan.blockers.length+' launch checks outstanding.':'',drift?drift+' existing task dates differ from the suggestions.':'','Planning guidance only. Verify all prerequisites independently.'].filter(Boolean).join(' ');
      form.querySelector('[data-plan]').innerHTML=plan.rows.map((r,i)=>`<div class="field-recipient"><b>${esc(r.title)}</b><small>${esc([r.done?'Recorded complete':r.task?'Existing task':'Suggested',name(r.owner),r.due||'Date needed',r.overdue?'Overdue':'',!r.done&&r.task&&r.suggested&&r.due!==r.suggested?'Suggested '+r.suggested:''].filter(Boolean).join(' · '))}</small>${r.done?'':`<button type="button" data-milestone="${i}">${r.task?'Open task':'Review new task'}</button>`}</div>`).join('');
    }
    preview();form.oninput=preview;
    form.onclick=e=>{
      const b=e.target.closest('button');if(!b||!form.open)return;
      if(!accessible())return form.fail('Campaign changed. Close and reopen the plan.');
      const {launch,auction,settlement}=plan.dates;
      if(launch&&auction&&auction<launch||settlement&&(auction||launch)&&settlement<(auction||launch))return form.fail('Review the order of the target dates.');
      if(b.hasAttribute('data-save-targets')){
        try{localStorage.setItem(planKey(l),JSON.stringify(targets))}catch{return form.fail('Check storage before saving.')}
        preview();status.textContent='Saved on this device. '+status.textContent;render();env.scheduleChanged?.();return;
      }
      const row=plan.rows[b.dataset.milestone];if(!row||row.done)return;
      form.close();
      if(row.task)return showEditor('task',l,row.task.id);
      showEditor('task',l,'',{title:row.title,kind:row.kind,assignedToUid:row.owner,dueDate:row.due||env.today()});
    };
  }
  function detailMarkup(l){
    if(!l)return`${button('‹ All campaigns','back')}<div class="os-empty">This campaign is not available in your current workspace.</div>`;
    if(l.archived)return button('‹ Campaigns','back')+`<header class="os-property-head"><span class="os-record-stage">Archived</span><h2>${esc(l.address)}</h2><p>${esc(l.suburb)}</p></header><p class="os-muted">This campaign is archived for the team. Its records and financial history are retained.</p>`+blockedListingMarkup(l)+archiveControl(l);
    if(l.importDraft)return button('‹ Campaigns','back')+blockedListingMarkup(l)+importQueue([l])+archiveControl(l);
    if(detailTab==='actions')detailTab='overview';
    const nextStage=nextCampaignStage(l.stage),queue=actionQueue([l],{mine:false}),done=l.tasks.filter(t=>t.status==='done');
    const nav=`<div class="os-detail-nav">${button('‹ '+(page==='chase'?'Tasks':page==='gci'?'GCI':'Campaigns'),'back')}${button('Edit details','edit',l.id)}</div><header class="os-property-head"><div class="os-property-kicker"><span class="os-record-stage">${esc(l.stage)}</span><span class="os-team-identity"><span class="os-agent-mark">${esc(initials(name(l.leadUid)))}</span>${esc(name(l.leadUid))}${l.associateUid?' + '+esc(name(l.associateUid)):''}</span></div><h2>${esc(l.address)}</h2><p>${esc(l.suburb)} · ${esc(l.vendorName)}</p><div class="os-progress-track" aria-label="${done.length} of ${l.tasks.length} actions complete"><span style="width:${l.tasks.length?Math.round(done.length/l.tasks.length*100):0}%"></span></div><div class="os-property-footer"><small>${done.length}/${l.tasks.length} actions complete</small>${nextStage?button('Move to '+nextStage,'advance',l.id):''}</div></header>${blockedListingMarkup(l)}${nextMoveMarkup(l)}<nav class="os-tabs os-detail-tabs" aria-label="Campaign sections">${[['overview','Plan'],['buyers','People'],['finance','Figures'],['activity','History']].map(([tab,label])=>`<button type="button" data-os="detail-tab" data-id="${tab}" class="${detailTab===tab?'active':''}"${detailTab===tab?' aria-current="page"':''}>${label}</button>`).join('')}</nav>`;
    let body='';
    if(detailTab==='overview'){
      const sold=isSoldCampaign(l),sale=sold?`<section class="os-section os-sale-summary" aria-label="Sale summary"><div class="os-section-head"><h3>Sale summary</h3>${button('View figures','detail-tab','finance')}</div>${saleSnapshot(l)}</section>`:'';
      const dates=[['Pitch',l.pitchDate],['Listed',l.listedDate],['Launch',l.launchDate],['Auction',l.auctionDate],['Exchange',l.exchangeDate],['Expected settlement',sold?'':l.settlementDate]].filter(([,date])=>date);
      body=sale+`<section class="os-section" id="campaignActions">${planSummary(l)}${playEntry(l)}<div class="os-section-head"><div><h3>${queue.length?'Next actions':'Actions up to date'}</h3></div>${button('+ Add action','task',l.id)}</div>${queue.length?taskRows(queue,{buyerLinks:true}):'<p class="os-muted">Add the next step or move the campaign forward.</p>'}${done.length?`<details class="os-disclosure" data-os-expand="completed"${expanded.has(l.id+':completed')?' open':''}><summary>Completed actions <span>${done.length}</span></summary>${taskRows(done.map(task=>({listing:l,task})),{buyerLinks:true})}</details>`:''}<details class="os-disclosure"><summary>Stage checklist</summary><p class="os-muted">Starter actions are assigned to your lead and associate. Without an associate, the lead takes responsibility.</p>${button('Apply stage checklist','checklist',l.id)}</details></section><section class="os-section"><div class="os-section-head"><h3>Campaign dates</h3>${button('Update stage & dates','progress',l.id)}</div>${dates.length?`<dl class="os-facts">${dates.map(([label,date])=>`<div><dt>${label}</dt><dd>${dateLabel(date)}</dd></div>`).join('')}</dl>`:'<p class="os-muted">Add launch, auction and settlement dates as they are confirmed.</p>'}</section><section class="os-section"><div class="os-section-head"><h3>Campaign brief</h3>${button('Edit','edit',l.id)}</div><p class="os-note">${esc(l.notes||'Record what matters to the vendor, campaign priorities and the agreed plan.')}</p></section><section class="os-section"><div class="os-section-head"><h3>Documents & links</h3>${button('+ Add link','link',l.id)}</div>${l.links.map(link=>`<div class="os-link-row"><a href="${esc(safeUrl(link.url))}" target="_blank" rel="noopener noreferrer">${esc(link.label)} <span aria-hidden="true">↗</span></a></div>`).join('')||'<p class="os-muted">Keep the contract, marketing folder and vendor report close.</p>'}</section>`;
    }
    if(detailTab==='buyers'){
      const today=env.today(),suggestions=suggestedCampaignBuyers(l,env.contacts(),{uid:context.uid,excludedIds:new Set(env.excludedContacts?.()||[])}).slice(0,8);
      body=`${vendorSection(l)}<section class="os-section os-people-compact" data-callback-campaign="${esc(l.id)}"><div class="os-section-head"><h3 tabindex="-1" data-run-return>${l.buyers.length} campaign ${l.buyers.length===1?'buyer':'buyers'}</h3>${button('+ Add buyer','buyer',l.id)}</div>
        ${followupRunControl(l)}
        ${buyerCallBrief(l).rows.map(row=>campaignBuyerMarkup(l,row,today)).join('')||'<p class="os-muted">No buyers recorded yet.</p>'}
        <details class="os-disclosure os-compact-disclosure" data-os-expand="buyer-matches"${expanded.has(l.id+':buyer-matches')?' open':''}><summary>Buyer database matches <span>${suggestions.length}</span></summary>
          <p class="os-muted">Matches use recorded suburb and budget. Check suitability before adding. Details are shared with the team only when you add a buyer.</p>
          ${suggestions.map(({contact:p,reasons})=>`<article class="os-suggestion"><div><strong>${esc(p.name)}</strong><small>${esc(reasons.join(' · '))}</small></div><button type="button" data-os="add-suggested-buyer" data-id="${esc(l.id)}" data-contact="${esc(p.id)}" aria-label="Add ${esc(p.name)} to campaign">Add</button></article>`).join('')||`<p class="os-muted">${!l.suburb||!l.estimate?'Set a suburb and expected price to see matches.':'No eligible suburb and budget matches.'}</p>`}</details></section>`;
    }
    if(detailTab==='finance'){
      const gci=listingGci(l),sold=isSoldCampaign(l),fee=listingReferralFee(l);
      const amountLabel=l.feeType==='fixed'?(l.fixedFee?commissionMoney.format(l.fixedFee):'Not set'):(l.feeRate?l.feeRate+'%':'Not set');
      body=`<section class="os-section os-figures-compact os-sale-summary">
        <div class="os-section-head"><h3>${sold?'Sale figures':'Forecast commission'}</h3><button type="button" class="os-edit-action" data-os="edit" data-id="${esc(l.id)}" aria-label="Edit commission and allocation" title="Edit commission and allocation">${editIcon}</button></div>
        ${sold?saleSnapshot(l):commissionPair(l)+`<span class="os-sale-facts">${saleFigure('Referral fee payable',fee.payable?'Yes':'No')}${fee.payable?saleFigure('Referral fee',(fee.kind==='fixed'?commissionMoney.format(fee.amount):fee.amount+'%')+' · '+fee.recipient):''}</span>`}
        <dl class="os-facts">${sold||l.salePrice?`<div><dt>Sale price</dt><dd>${l.salePrice?commissionMoney.format(l.salePrice):'Not set'}</dd></div>`:''}${l.estimate||!sold?`<div><dt>Expected price</dt><dd>${l.estimate?commissionMoney.format(l.estimate):'Not set'}</dd></div>`:''}<div><dt>Agreed fee incl. GST</dt><dd>${esc(amountLabel)}</dd></div></dl>
        <details class="os-disclosure os-compact-disclosure" data-os-expand="commission-allocation"${expanded.has(l.id+':commission-allocation')?' open':''}><summary>Agent allocation · excl. GST</summary><dl class="os-facts">${l.splits.map(split=>`<div><dt>${esc(name(split.uid))} <span class="os-muted">${split.percent}%</span></dt><dd>${dollars(gci*split.percent/100)}</dd></div>`).join('')}</dl></details></section>`;
    }
    if(detailTab==='activity')body=`<section class="os-section os-history-compact"><div class="os-section-head"><h3>Team history</h3>${button('+ Add update','note',l.id)}</div>${[...l.history].reverse().map(h=>campaignHistoryMarkup(l,h)).join('')||'<p class="os-muted">No campaign updates logged yet.</p>'}<details class="os-disclosure os-compact-disclosure"><summary>Export campaign</summary>${button('Download campaign JSON','export-listing',l.id)}</details></section>`;
    return nav+(detailTab==='buyers'?peopleReviewMarkup(l):'')+body+archiveControl(l);
  }
  function peopleReviewMarkup(l){
    const gaps=needsVendor(l)?campaignGaps(l):[];if(!gaps.length)return '';
    return `<details class="os-disclosure os-compact-disclosure os-people-review" data-os-expand="people-review"${expanded.has(l.id+':people-review')?' open':''}><summary>Owner link needs review <span>${gaps.length}</span></summary><p class="os-muted">${esc(gaps.join(' · '))}</p><div class="os-inline-actions">${button('Review campaign details','review-import',l.id)}${button('Mark review complete','mark-review',l.id)}</div></details>`;
  }
  function activeRunDraft(draft){
    return Boolean(draft?.data?.followupRunId&&followupRuns.get(draft.listingId)?.id===draft.data.followupRunId);
  }
  function runQueue(l){
    if(!l||!context||denied||!storage||practice||outbox.some(o=>o.listingId===l.id&&o.state==='blocked'))return [];
    const excludedIds=new Set(env.excludedContacts?.()||[]);
    // Unlinked records are also suppressed when their phone matches a local do-not-contact record.
    const mobile=v=>String(v||'').replace(/\D/g,'').replace(/^61(?=\d{9}$)/,'0');
    const excludedPhones=new Set(excludedIds.size?env.contacts().filter(p=>excludedIds.has(p.id)).map(p=>mobile(env.phone(p))).filter(Boolean):[]);
    const excludedBuyerIds=new Set(excludedPhones.size?l.buyers.filter(b=>excludedPhones.has(mobile(b.phone))).map(b=>b.id):[]);
    return inspectionFollowupQueue(l,{uid:context.uid,today:env.today(),excludedIds,excludedBuyerIds,includeTeamUnassigned:context.mode==='team'});
  }
  function followupRunControl(l){
    if(practice)return '';
    const existing=followupRuns.get(l.id),queue=runQueue(l);
    const active=['Listed','Live','Under Offer'].includes(l.stage),blocked=outbox.some(o=>o.listingId===l.id&&o.state==='blocked');
    const enabled=active&&Boolean(storage)&&!blocked&&Boolean(existing||queue.length);
    const title=existing?'Resume callbacks':queue.length?`Work ${queue.length} ${queue.length===1?'callback':'callbacks'}`:'Work callbacks';
    const help=!active?'Available on active campaigns.':blocked?'Resolve the campaign sync issue first.':!ready&&!queue.length?'Loading campaign buyers…':
      existing?`${existing.buyers.length-existing.index} left in this run`:queue.length?context.mode==='team'?'Your due tasks and unassigned inspection buyers.':'':'No due tasks or unassigned inspection buyers ready to call.';
    return `<div class="os-run-entry">${enabled?button(title,'run-start',l.id):`<button type="button" data-os="run-start" data-id="${esc(l.id)}" disabled>${title}</button>`}${help?`<small>${esc(help)}</small>`:''}</div>`;
  }
  const runCallId=run=>'oh_'+run.id+'_'+run.index;
  function enterFollowupRun(l,receipt){
    if(!l||!storage||denied||l.archived||l.importDraft||!['Listed','Live','Under Offer'].includes(l.stage)||outbox.some(o=>o.listingId===l.id&&o.state==='blocked')){
      editor=null;savePlace();render();return env.toast('This callback run is unavailable. Check the campaign’s sync status.');
    }
    const run=followupRuns.get(l.id);if(!run)return;
    const candidates=new Map(runQueue(l).map(entry=>[entry.buyerId,entry]));
    while(run.index<run.buyers.length&&(!candidates.has(run.buyers[run.index])||l.history.some(h=>h.sourceCallId===runCallId(run))))run.index++;
    if(run.index>=run.buyers.length){
      if(activeRunDraft(viewDraft)&&viewDraft.listingId===l.id)viewDraft=null;
      editor=null;followupRuns.delete(l.id);detailTab='buyers';render();focusCallbackReturn();savePlace();return receipt?env.callReceipt?.(receipt,{finished:true,offline:!navigator.onLine}):env.toast('Callback run finished. Skipped buyers and open tasks remain in Campaigns.');
    }
    selected=l.id;detailTab='buyers';resume=true;
    const id=run.buyers[run.index],buyer=l.buyers.find(b=>b.id===id),entry=candidates.get(id),callId=runCallId(run);
    const previous=viewDraft?.data?.callId===callId?viewDraft:null,oldBuyer=previous?.base?.buyers.find(b=>b.id===id);
    const draft={...buyer,...previous?.data,name:buyer.name,phone:buyer.phone,contactId:buyer.contactId,contactOwnerUid:buyer.contactOwnerUid,callId,nextMove:true,nextMoveTaskId:entry.taskId,followupRunId:run.id};
    if(previous&&oldBuyer){
      if(Number(draft.offer||0)===Number(oldBuyer.offer||0))draft.offer=buyer.offer||'';
      if(Boolean(draft.contractTaken)===Boolean(oldBuyer.contractTaken))draft.contractTaken=Boolean(buyer.contractTaken);
      if(previous.data.nextMoveTaskId!==entry.taskId){delete draft.nextMoveAction;delete draft.nextMoveDate;delete draft.callTaskTitle;}
    }else{
      // The buyer record has a standing note, not a draft for this call.
      delete draft.note;
      draft.outcome='';
    }
    showEditor('buyer-call',l,id,draft);
    root()?.querySelector('[data-run-title]')?.focus({preventScroll:true});
    if(receipt)env.callReceipt?.(receipt,{offline:!navigator.onLine});
  }
  function focusCallbackReturn(preferResume=false,reveal=true){
    const view=root(),fallback=view?.querySelector('[data-run-return]');
    const target=(preferResume&&view?.querySelector('[data-os="run-start"]:not(:disabled)'))||fallback;
    if(!target)return;
    target.focus({preventScroll:true});
    if(reveal)target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  function pauseFollowupRun(){
    if(!editor?.followupRunId||root()?.querySelector('#osEditor')?.dataset.saving)return;
    saveEditorDraft();editor=null;detailTab='buyers';render();focusCallbackReturn(true);savePlace();
  }
  function advanceFollowupRun(l,runId,receipt){
    const run=followupRuns.get(l.id);if(run?.id!==runId)return;
    run.index++;editor=null;viewDraft=null;savePlace();enterFollowupRun(byId(l.id)||l,receipt);
  }
  function runBuyerAlreadySaved(b){
    return Boolean(b.contactId&&b.contactOwnerUid===context.uid&&env.contacts().some(p=>p.id===b.contactId&&!p.archived&&!p.buyerProfileArchived&&(p.buyerProfileActive||p.recordType==='buyer')));
  }
  function returnFromRunBuyer(source,{relinked=false}={}){
    if(!runHandoff||source!==runHandoff||!context||source.uid!==context.uid||source.scope!==context.scope||followupRuns.get(source.listingId)?.id!==source.runId)return false;
    runHandoff=null;selected=source.listingId;detailTab='buyers';resume=true;env.navigate({prepared:true});
    // A save may have linked the new Buyers record. Rebuild with that link and keep the unsaved outcome fields.
    if(relinked||!editor){editor=null;enterFollowupRun(byId(selected));}
    else root()?.querySelector('[data-run-title]')?.focus({preventScroll:true});
    savePlace();return true;
  }
  function campaignBuyerMarkup(l,{buyer:b,active,engaged,followup},today){
    const attrs=`data-id="${esc(l.id)}" data-buyer="${esc(b.id)}"`,target=nextMoveForBuyer(l,b.id);
    const dial=dialNumber(b.phone),canLog=iconsCanLog(),icons=contactIcons(dial,`data-os="buyer-call" ${attrs}`,canLog?`data-os="${target?'next-move-log':'buyer-log'}" ${attrs}`:'',b.name);
    const expandKey='buyer-detail:'+b.id,activityKey='buyer-activity:'+b.id;
    const status=b.offer&&active?`${b.status==='Negotiating'?'Negotiating':'Offer'} · ${dollars(b.offer)}`:b.status||'';
    const evidence=[b.contractTaken?'Contract taken':b.status==='Contract requested'?'Contract requested':'',b.interestLevel?b.interestLevel+' interest':'',!active&&b.offer?'Recorded offer '+dollars(b.offer):'',!b.offer&&b.madeOffer&&b.status!=='Offer received'?'Offer recorded':''].filter(Boolean);
    const callback=Number(b.callbackAt)>0&&Number.isFinite(new Date(Number(b.callbackAt)).getTime())?ownerCallTime.format(Number(b.callbackAt)):'';
    const followupButton=`<button type="button" data-os="buyer-followup" ${active&&engaged&&!followup?'data-needs-followup':''} ${attrs}${followup?' class="os-buyer-followup-line"':''}>${followup?`<span>${esc(followup.title)}</span><small class="${followup.dueDate<env.today()?'os-overdue':''}">${esc(dueLabel(followup.dueDate))}</small>`:'Set follow-up'}</button>`;
    return `<article class="os-buyer os-buyer-compact${!practice&&dial?' has-buyer-phone':''}${canLog?' has-buyer-log':''}" data-os-buyer-row="${esc(b.id)}">
      <details class="os-buyer-record" name="campaign-buyer-record" data-os-expand="${esc(expandKey)}"${expanded.has(l.id+':'+expandKey)?' open':''}>
        <summary><span class="os-buyer-main"><strong>${esc(b.name)}${repeatInspectionMarker(b,today)}</strong>${status?`<small>${esc(status)}</small>`:''}</span></summary>
        <div class="os-buyer-expanded">
          ${followup?followupButton:''}
          ${evidence.length?`<p class="os-muted os-buyer-evidence">${esc(evidence.join(' · '))}</p>`:''}
          ${b.openHomeVisits?.length?inspectionMarkup(l,b):validDate(b.inspectedDate)?`<p class="os-muted os-buyer-evidence">Inspected ${esc(dateLabel(b.inspectedDate))}</p>`:''}
          ${callback||b.note?`<details class="os-disclosure os-compact-disclosure os-buyer-activity" data-os-expand="${esc(activityKey)}"${expanded.has(l.id+':'+activityKey)?' open':''}><summary>Recent activity${callback&&b.callbackOutcome?`<span>${esc(b.callbackOutcome)}</span>`:''}</summary>
              ${callback?`<small>${esc([b.callbackBy?name(b.callbackBy):'',callback].filter(Boolean).join(' · '))}</small>`:''}
              ${b.note?`<p>${esc(b.note)}</p>`:''}
            </details>`:''}
          <div class="os-inline-actions">${!followup?followupButton:''}${b.contactId&&b.contactOwnerUid===context.uid?button('History','contact',b.contactId):''}<button type="button" data-os="book-buyer" ${attrs}>Book</button><button type="button" data-os="edit-buyer" ${attrs}>Update</button></div>
        </div>
      </details>
      ${icons?`<div class="os-icon-actions os-buyer-quick" role="group" aria-label="${esc(b.name)} actions">${icons}</div>`:''}
      </article>`;
  }
  function campaignHistoryMarkup(l,h){
    const [first,...lines]=String(h.message||'').split('\n'),long=first.length>110;
    const key='history:'+h.id,title=first||'Campaign update',expandedText=String(h.message||'');
    const row=lines.length||long?`<details class="os-disclosure os-compact-disclosure" data-os-expand="${esc(key)}"${expanded.has(l.id+':'+key)?' open':''}><summary><strong>${esc(long?title.slice(0,107)+'…':title)}</strong></summary><p>${esc(long?expandedText:lines.join('\n'))}</p></details>`:`<p>${esc(title)}</p>`;
    return `<article class="os-history${h.type==='vendor-call'?' os-vendor-history':''}"><span class="os-history-dot" aria-hidden="true"></span><div><small>${esc(name(h.actor))} · ${esc(new Date(h.at).toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}))}</small>${row}</div></article>`;
  }
  function vendorCallAttributes(l,o,action='vendor-call'){return `data-os="${action}" data-id="${esc(l.id)}" data-owner-id="${esc(o.id)}" data-owner="${esc(o.contactId||'')}" data-owner-uid="${esc(o.contactOwnerUid||'')}" data-phone="${esc(o.phone)}"`;}
  function linkedVendorCampaigns(contactId){return context&&!denied?visible().filter(l=>!l.archived&&ownersFor(l).some(o=>o.contactId===contactId&&o.contactOwnerUid===context.uid)):[];}
  function vendorLogOptions(contactId){const rows=linkedVendorCampaigns(contactId);return rows.length?`<fieldset class="os-vendor-log-options"><legend>Also save to campaign History</legend><p>This note will be visible to your team.</p>${rows.map(l=>`<label><input type="checkbox" name="vendorCampaign" value="${esc(l.id)}"> ${esc(l.address)}</label>`).join('')}${callTaskFields()}</fieldset>`:'';}
  async function recordVendorCall(id,call){
    const l=byId(id);if(!l||l.archived)throw Error('This campaign is no longer available.');
    if(call.contactId&&!ownersFor(l).some(o=>o.contactId===call.contactId&&o.contactOwnerUid===context.uid))throw Error('The vendor link has changed. Review the campaign before sharing.');
    if(l.history.some(h=>h.sourceCallId===call.id))return;
    const entry={id:newId(),actor:context.uid,at:call.at||Date.now(),type:'vendor-call',sourceCallId:call.id,vendorName:text(call.name,160),outcome:text(call.outcome,80),note:text(call.note,2000),message:'Vendor call · '+text(call.name,160)+' · '+text(call.outcome,80)+(call.note?'\n'+text(call.note,2000):'')};
    const title=text(call.task?.title,180),tasks=title?[...l.tasks,{id:'call_'+call.id,title,assignedToUid:call.task.uid||context.uid,dueDate:call.task.date,kind:'Vendor',status:'open',note:entry.note}]:l.tasks;
    if(title&&(!members().some(m=>m.uid===(call.task.uid||context.uid))||!validDate(call.task.date)||call.task.date<env.today()))throw Error('Choose a responsible agent and a follow-up date on or after today.');
    const saved=await enqueue(l,{...l,tasks,history:[...l.history,entry]});if(saved)render();return saved;
  }
  async function saveContactCallCampaigns(contactId,ids,call){const token=generation;for(const id of ids){if(!same(token))return;if(!linkedVendorCampaigns(contactId).some(l=>l.id===id))throw Error('Campaign owner link is no longer verified.');await recordVendorCall(id,{...call,contactId});}}
  function callAttributes(contactId,owner,phone){return owner===context.uid&&contactId&&env.contacts().some(p=>p.id===contactId)?`data-prospect-call="${esc(contactId)}" data-call-from-session="0" data-call-return-mode="listings"`:`data-os="call-phone" data-phone="${esc(phone)}"`;}
  function safeUrl(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}}
  function ownersFor(l){
    const primary=l.vendorName?{id:'primary',name:l.vendorName,phone:l.vendorPhone||'',contactId:l.contactId||'',contactOwnerUid:l.contactOwnerUid||''}:null;
    return [primary,...(l.owners||[]).slice(1)].filter(Boolean);
  }
  function ownerRows(list){
    return list.map((o,i)=>`<div class="os-owner-row"><span><strong>${esc(o.name)}</strong><small>${esc(o.phone||'No phone recorded')}${i===0?' · Primary owner':''}</small></span>${i?'<button type="button" data-os="remove-owner" data-index="'+i+'" aria-label="Remove '+esc(o.name)+'">Remove</button>':''}</div>`).join('');
  }
  function ownersMarkup(l){
    const owners=ownersFor(l);
    return `<div class="os-vendor-owner-list">${owners.map((o,i)=>{
      const icons=i?contactIcons(dialNumber(o.phone),vendorCallAttributes(l,o),iconsCanLog()?vendorCallAttributes(l,o,'vendor-log'):'',o.name):'';
      return `<div class="os-owner-detail"><div><strong>${esc(o.name)}</strong>${i===0?'<small>Primary owner</small>':''}</div>${icons?`<div class="os-icon-actions">${icons}</div>`:''}${o.contactId&&o.contactOwnerUid===context.uid?button('Contact history','contact',o.contactId):''}</div>`;
    }).join('')}<div class="os-inline-actions">${button('Edit owners','edit',l.id)}${button('Book appointment','book',l.id)}</div></div>`;
  }
  function renderPropertyMatches(value){
    const host=root()?.querySelector('#osPropertyResults');if(!host)return;
    const rows=value.trim().length<2?[]:campaignPropertyMatches(env.contacts(),value);
    host.innerHTML=rows.map((row,index)=>`<button type="button" data-os="choose-property" data-index="${index}"><strong>${esc(row.address)}</strong><small>${esc([row.suburb,row.contact.name].filter(Boolean).join(' · '))}</small></button>`).join('');
    editor.propertyMatches=rows;
  }
  function renderOwnerMatches(value){
    const host=root()?.querySelector('#osOwnerResults');if(!host)return;
    const q=value.trim().toLowerCase();
    const selected=new Set((editor.owners||[]).filter(o=>o.contactOwnerUid===context.uid).map(o=>o.contactId));
    const matches=q.length<2?[]:env.contacts().filter(p=>!p.archived&&!selected.has(p.id)&&[p.name,p.phone,p.email,p.address].join(' ').toLowerCase().includes(q)).slice(0,8);
    host.innerHTML=matches.map(p=>`<button type="button" data-os="choose-owner" data-contact="${esc(p.id)}"><strong>${esc(p.name)}</strong><small>${esc([env.phone(p),p.address].filter(Boolean).join(' · '))}</small></button>`).join('');
  }
  function applyAddressSplit(form,infer=false){
    const address=form?.elements.namedItem('address'),suburb=form?.elements.namedItem('suburb');
    if(!address||!suburb)return;
    const parsed=splitCampaignAddress(address.value,infer&&address.value.includes(',')?'':suburb.value);
    address.value=parsed.address;suburb.value=parsed.suburb;
  }
  function contactOptions(selectedId='',buyersOnly=false){const list=env.contacts().filter(p=>!p.archived&&(!buyersOnly||p.buyerProfileActive||p.recordType==='buyer'));return`<option value="">Enter details manually</option>${list.map(p=>`<option value="${esc(p.id)}"${p.id===selectedId?' selected':''}>${esc(p.name)}${p.address?' · '+esc(p.address):''}</option>`).join('')}`}
  function referralFields(l,draft){
    const saved=listingReferralFee(l),d=draft&&Object.prototype.hasOwnProperty.call(draft,'referralPayable')?draft:null,checked=d?d.referralPayable===true:saved.payable;
    const kind=(d?.referralKind||saved.kind)==='fixed'?'fixed':'percent',recipient=d?.referralRecipient??saved.recipient;
    const rate=d?.referralRate??(saved.kind==='percent'&&saved.payable?saved.amount:''),fixed=d?.referralFixed??(saved.kind==='fixed'&&saved.payable?saved.amount:'');
    return `<div class="os-referral-editor"><label class="os-checkbox-label"><input type="checkbox" name="referralPayable" aria-controls="osReferralFields"${checked?' checked':''}> Referral fee payable</label>
      <div id="osReferralFields" class="os-form-grid"${checked?'':' hidden'}>
        ${field('Payable to','referralRecipient',recipient,'text','maxlength="160"')}
        <label>Referral fee type<select name="referralKind"><option value="percent"${kind==='percent'?' selected':''}>Percentage (%)</option><option value="fixed"${kind==='fixed'?' selected':''}>Fixed fee ($)</option></select></label>
        ${field('Referral fee (%)','referralRate',rate,'number','min="0.001" max="100" step="0.001" inputmode="decimal"')}
        ${field('Referral fee ($)','referralFixed',fixed,'number','min="0.01" step="0.01" inputmode="decimal"')}
        <p class="os-muted">Recorded separately. Referral fees do not change commission, GCI or agent splits.</p>
      </div></div>`;
  }
  function updateReferralFields(form){
    const group=form?.querySelector('#osReferralFields');if(!group)return;
    const {referralPayable,referralRecipient,referralKind,referralRate,referralFixed}=form.elements;
    const checked=referralPayable.checked,fixed=referralKind.value==='fixed';
    group.hidden=!checked;
    referralRecipient.disabled=referralKind.disabled=!checked;
    referralRecipient.required=checked;
    referralRate.parentElement.hidden=fixed;referralRate.disabled=!checked||fixed;referralRate.required=!referralRate.disabled;
    referralFixed.parentElement.hidden=!fixed;referralFixed.disabled=!checked||!fixed;referralFixed.required=!referralFixed.disabled;
  }
  function settlementFields(source){
    const inferred=source.stage==='Settled'?0:settlementPeriodFor(source.exchangeDate,source.settlementDate);
    const mode=source.settlementPeriod??(inferred?String(inferred):source.settlementDate?'manual':'');
    const options=[['','Not set'],...SETTLEMENT_PERIODS.map(days=>[String(days),days+' days']),['manual','Custom date']];
    return `<div class="os-settlement-fields" data-os-settlement><label data-period-label>Settlement period<select name="settlementPeriod" aria-describedby="osSettlementPreview">${options.map(([key,label])=>`<option value="${key}"${String(mode)===key?' selected':''}>${label}</option>`).join('')}</select></label>${field('Settlement date','settlementDate',source.settlementDate,'date')}<p id="osSettlementPreview" class="os-settlement-preview" aria-live="polite" hidden></p></div>`;
  }
  const offerMoney=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:2,minimumFractionDigits:0});
  const offerStep=5000,callbackOfferLimit=3000000;
  function offerSliderMax(l,amount){
    const guide=Number(l.estimate)||0;
    return Math.ceil(Math.max(1000000,guide*1.5,amount*1.15)/250000)*250000;
  }
  function offerSlider(l,amount,{callback=false}={}){
    const max=callback?callbackOfferLimit:offerSliderMax(l,Number(amount)||0);
    return `<div class="os-offer-slider" data-offer-slider data-offer-limit="${max}"${callback?' data-offer-fixed':''}><label><span>Offer amount <output data-offer-label>${amount?offerMoney.format(amount):'No amount'}</output></span><input type="range" aria-label="${callback?'Offer amount, $0 to $3 million':'Offer amount'}" min="0" max="${max}" step="${offerStep}" value="${Number(amount)||0}" data-offer-range></label><div class="os-offer-endpoints"><small>No amount</small><small data-offer-max>${dollars(max)}</small></div><details class="os-disclosure os-compact-disclosure"><summary>Exact amount, if needed</summary>${field('Exact offer amount','offer',amount||'','number','min="0" step="any" inputmode="decimal"')}</details></div>`;
  }
  function syncOfferSlider(form,fromRange=false){
    const box=form?.querySelector('[data-offer-slider]');if(!box)return;
    const range=box.querySelector('[data-offer-range]'),amount=form.elements.offer;
    if(fromRange)amount.value=range.value==='0'?'':range.value;
    const value=Math.max(0,Number(amount.value)||0);
    // Exact amounts never round during display or save. Only moving the slider snaps to its step.
    if(!fromRange){
      const floor=Number(box.dataset.offerLimit);
      const max=box.hasAttribute('data-offer-fixed')?floor:Math.max(floor,Math.ceil(value/250000)*250000);
      range.max=String(max);range.value=String(Math.min(max,Math.round(value/offerStep)*offerStep));
      box.querySelector('[data-offer-max]').textContent=dollars(max);
    }
    const label=value?offerMoney.format(value):'No amount';
    const output=box.querySelector('[data-offer-label]');
    if(output.textContent!==label)output.textContent=label;
    const limit=Number(range.max),sliderValue=Number(range.value);
    const sliderLabel=sliderValue===value?label:sliderValue?offerMoney.format(sliderValue):'No amount';
    const valueText=value>limit?`${sliderLabel}, slider limit. Exact offer ${label}`:sliderValue!==value?`${sliderLabel}. Exact offer ${label}`:sliderLabel;
    if(range.getAttribute('aria-valuetext')!==valueText)range.setAttribute('aria-valuetext',valueText);
  }
  function taskBuyerOptions(l,linkedId){
    const buyers=l.buyers.filter(b=>b.id&&b.name),names=new Map();
    for(const b of buyers){const k=b.name.toLocaleLowerCase('en-AU');names.set(k,(names.get(k)||0)+1);}
    return `<option value="">No linked buyer</option>${linkedId&&!buyers.some(b=>b.id===linkedId)?`<option value="${esc(linkedId)}" selected>Linked buyer unavailable</option>`:''}${buyers.map(b=>{
      const duplicate=names.get(b.name.toLocaleLowerCase('en-AU'))>1;
      return `<option value="${esc(b.id)}"${linkedId===b.id?' selected':''}>${esc(b.name+(duplicate?(b.phone?' · '+b.phone:' · '+(b.status||'No phone recorded')):''))}</option>`;
    }).join('')}`;
  }
  function showEditor(kind,l=null,itemId='',draft=null){
    if(!context||denied||!storage&&!practice)return env.toast('Campaign storage is not ready. Retry before editing.');
    contactEntryId='';editor={kind,listingId:l?.id||'',base:l?structuredClone(l):null,itemId};selected=l?.id||selected;
    const d=draft||{};let fields='',title='';
    if(kind==='listing'){
      const source=draft||l||normaliseListing({leadUid:context.uid,splits:[{uid:context.uid,percent:100}],stage:'Pitched'});editor.draftId=source.id||newId();editor.autoSplitUid=source.leadUid;title=l?.importDraft?'Complete imported campaign':l?'Edit campaign':'New campaign';
      editor.owners=draft?.owners||ownersFor(source);
      fields=`<input type="hidden" name="contactId" value="${esc(source.contactId)}"><div class="os-form-grid">${field('Property address','address',source.address,'text','required maxlength="240" autocomplete="off" data-os-property-search aria-controls="osPropertyResults"')+ '<div id="osPropertyResults" class="os-lookup-results" aria-live="polite"></div>'}${field('Suburb','suburb',source.suburb,'text','maxlength="100"')}${field('Vendor name','vendorName',l?.importDraft&&source.vendorName==='Vendor details required'?'':source.vendorName,'text','required maxlength="160"')}${field('Vendor mobile','vendorPhone',source.vendorPhone,'tel','maxlength="40"')}<label>Stage<select name="stage">${STAGES.map(s=>`<option${s===source.stage?' selected':''}>${s}</option>`).join('')}</select></label><label>Lead agent<select name="leadUid">${memberOptions(source.leadUid)}</select></label><label>Associate<select name="associateUid">${memberOptions(source.associateUid,true)}</select></label></div><section class="os-owner-editor"><h3>Owners</h3><div id="osOwnerRows">${ownerRows(editor.owners)}</div>${button('Add another owner','add-owner')}<div id="osOwnerLookup" hidden><label>Find another owner<input type="search" data-os-owner-search autocomplete="off" placeholder="Name, phone or address"></label><div id="osOwnerResults" class="os-lookup-results" aria-live="polite"></div></div></section><h3>Campaign dates</h3><div class="os-form-grid">${[['Pitch','pitchDate'],['Listed','listedDate'],['Launch','launchDate'],['Auction','auctionDate'],['Exchange','exchangeDate']].map(([label,key])=>field(label,key,source[key],'date')).join('')}${settlementFields(source)}</div><h3>Commission</h3><p class="os-muted">Enter the agreed fee including GST. Reporting calculates GCI excluding GST.</p><div class="os-form-grid">${field('Expected sale price','estimate',source.estimate||'','number','min="0" step="0.01" inputmode="decimal"')}${field('Actual sale price','salePrice',source.salePrice||'','number','min="0" step="0.01" inputmode="decimal"')}<label>Fee type<select name="feeType"><option value="percent"${source.feeType==='percent'?' selected':''}>Percentage including GST</option><option value="fixed"${source.feeType==='fixed'?' selected':''}>Fixed fee including GST</option></select></label>${field('Commission % including GST','feeRate',source.feeRate||'','number','min="0" max="100" step="0.001" inputmode="decimal"')}${field('Fixed fee including GST','fixedFee',source.fixedFee||'','number','min="0" step="0.01" inputmode="decimal"')}</div>${referralFields(l,draft)}<h3>Agent allocation</h3><p class="os-muted">Allocate 100% of this listing’s GCI. A team total counts the listing once.</p><div id="osSplitRows">${(source.splits.length?source.splits:[{uid:source.leadUid,percent:100}]).map(split=>splitRow(split)).join('')}</div>${button('Add agent split','add-split')}<label>Campaign notes<textarea name="notes" maxlength="12000" rows="4">${esc(source.notes)}</textarea></label>${!l?`<label class="os-checkbox-label"><input type="checkbox" name="starter"${source.starter===false?'':' checked'}> Create this stage’s starter actions</label>`:''}`;
    }else if(kind==='stage'){
      const target=draft?.stage||l.stage;title='Campaign progression';
      fields=`<p class="os-muted">Move ${esc(l.address)} forward. New stage actions are added once.</p><label>Campaign stage<select name="stage" id="osProgressStage">${STAGES.map(stage=>`<option${stage===target?' selected':''}>${stage}</option>`).join('')}</select></label><div class="os-form-grid">${[['Listed','listedDate'],['Launch','launchDate'],['Auction','auctionDate'],['Exchange','exchangeDate']].map(([label,key])=>field(label,key,l[key],'date')).join('')}${settlementFields(l)}${field('Actual sale price','salePrice',l.salePrice||'','number','min="0" step="0.01" inputmode="decimal"')}</div><p class="os-muted">A sold campaign needs its actual price and exchange date. Use a settlement period or custom date. Mark Settled only after settlement.</p>`;
    }else if(kind==='task'){
      const t=draft||l.tasks.find(t=>t.id===itemId)||{assignedToUid:l.associateUid||l.leadUid,dueDate:env.today(),kind:'Campaign'};title=itemId?'Edit action':'Add action';fields=field('Action','title',t.title,'text','required maxlength="180"')+`<div class="os-form-grid"><label>Assigned to<select name="assignedToUid">${memberOptions(t.assignedToUid)}</select></label>${field('Due date','dueDate',t.dueDate,'date','required')}<label>Task type<select name="kind">${['Campaign','Vendor','Buyer','Contract','Settlement'].map(k=>`<option${k===t.kind?' selected':''}>${k}</option>`).join('')}</select></label></div><label>Link to buyer (optional)<select name="relatedBuyerId">${taskBuyerOptions(l,t.relatedBuyerId||'')}</select></label><label>Instructions / note<textarea name="note" maxlength="3000" rows="3">${esc(t.note)}</textarea></label>`;
    }else if(kind==='buyer'){
      const b=draft||l.buyers.find(b=>b.id===itemId)||{};title=itemId?'Update buyer / offer':'Add buyer / offer';fields=`<label>Link my AGNT buyer<select name="contactId" data-os-contact>${contactOptions(b.contactId,true)}</select></label>${field('Buyer name','name',b.name,'text','required maxlength="160"')}${field('Mobile','phone',b.phone,'tel','maxlength="40"')}<label>Status<select name="status">${['Interested','Inspected','Contract requested','Offer received','Negotiating','Not proceeding','Successful buyer'].map(s=>`<option${s===b.status?' selected':''}>${s}</option>`).join('')}</select></label>${field('Inspection date (manual)','inspectedDate',b.inspectedDate||'','date')}<label>Interest in this property<select name="interestLevel">${['','Low','Medium','High'].map(level=>`<option value="${level}"${level===b.interestLevel?' selected':''}>${level||'Unrecorded'}</option>`).join('')}</select></label><label><input type="checkbox" name="contractTaken"${b.contractTaken?' checked':''}> Took a contract</label><label><input type="checkbox" name="madeOffer"${b.madeOffer||b.offer||b.status==='Offer received'?' checked':''}> Made an offer</label>${offerSlider(l,b.offer)}<label>Feedback / offer terms<textarea name="note" rows="4" maxlength="3000">${esc(b.note)}</textarea></label><p class="os-muted">An offer does not change the campaign stage or record a sale. Add a dated action to chase this buyer.</p>`;
    }else if(kind==='buyer-call'){
      const run=d.followupRunId&&followupRuns.get(l.id);
      editor.followupRunId=run&&run.id===d.followupRunId?run.id:'';
      title=editor.followupRunId?'Open Home Follow-up':'Log buyer follow-up';editor.callId=d.callId||newId();editor.buyer=d;
      const inRun=Boolean(editor.followupRunId);
      const runHeader=inRun?`<div class="os-run-header"><div class="os-run-context"><div class="agnt-session-meta os-run-meta">Buyer ${run.index+1} of ${run.buyers.length} <span>· ${esc(l.address)}</span></div>${!runBuyerAlreadySaved(d)&&(!d.contactId||d.contactOwnerUid===context.uid)?button('Add to Buyers','run-add-buyer',l.id):''}</div><div class="agnt-session-identity os-run-person"><h3 tabindex="-1" data-run-title>${esc(d.name)}${repeatInspectionMarker(l.buyers.find(b=>b.id===itemId)||d,env.today())}</h3><div class="agnt-session-actions os-run-contact">${callbackContactIcons(l.id,d)}</div></div></div>`:`<p>${esc(d.name)} · ${esc(l.address)}</p>`;
      editor.nextMove=d.nextMove===true;editor.nextMoveTaskId=editor.nextMove?d.nextMoveTaskId||'':'';
      const linked=editor.nextMoveTaskId&&l.tasks.find(t=>t.id===editor.nextMoveTaskId&&t.relatedBuyerId===itemId&&t.status!=='done'&&t.assignedToUid===context.uid);
      const hasFollowup=editor.nextMove&&l.tasks.some(t=>t.relatedBuyerId===itemId&&t.status!=='done'&&validDate(t.dueDate));
      const outcome=`<label>${inRun?'Outcome':'Call outcome'}<select name="outcome"${inRun?' required':''}>${inRun?'<option value="">Choose an outcome</option>':''}${(inRun?['Connected','No answer','Left voicemail','Wrong / disconnected']:['Connected','No answer','Left voicemail','Wrong / disconnected','Cancelled']).map(v=>`<option>${v}</option>`).join('')}</select></label>`;
      const note=`<label>${inRun?'Note':'Conversation note'}<textarea name="note" rows="${inRun?2:4}" maxlength="2000"${inRun?' placeholder="What did they say?"':''}></textarea></label>`;
      const interest=inRun?`<fieldset class="os-run-interest"><legend>Property interest</legend><div>${[['Low','Cold'],['Medium','Warm'],['High','Hot']].map(([value,label])=>`<label><input type="radio" name="interestLevel" value="${value}"${value===d.interestLevel?' checked':''}><span>${label}</span></label>`).join('')}</div></fieldset>`:`<label>Interest<select name="interestLevel">${['','Low','Medium','High'].map(v=>`<option${v===d.interestLevel?' selected':''}>${v}</option>`).join('')}</select></label>`;
      const contract=`<label class="os-checkbox-label os-run-contract"><input type="checkbox" name="contractTaken"${d.contractTaken?' checked':''}> Contract taken</label>`;
      const followup=linked?`<label>${inRun?'':'Existing follow-up · '}${esc(linked.title)}<select name="nextMoveAction" aria-label="Existing follow-up"><option value="keep">Keep ${esc(dateLabel(linked.dueDate))}</option><option value="complete">Mark complete</option><option value="move">Change date</option></select></label><div data-next-move-date hidden>${field('New follow-up date','nextMoveDate',linked.dueDate,'date','min="'+env.today()+'" disabled')}</div>`:hasFollowup?'':callTaskFields(inRun);
      const guidance=linked?'Blank interest leaves it unchanged.':hasFollowup?'A dated follow-up is already linked. Open the buyer’s row to review it.':'Unsuccessful attempts need a dated callback task. Blank interest leaves it unchanged.';
      fields=inRun?`${runHeader}<div class="os-run-fields">${outcome}${note}${interest}${contract}${offerSlider(l,d.offer,{callback:true})}${linked?`<details class="os-disclosure os-run-followup"><summary>Follow-up · ${esc(dateLabel(linked.dueDate))}</summary>${followup}</details>`:hasFollowup?'<small class="os-muted">Follow-up already scheduled</small>':followup}</div>`:`${runHeader}${outcome}${note}${interest}${contract}${offerSlider(l,d.offer,{callback:true})}<p class="os-muted">${guidance}</p>${followup}`;
    }else if(kind==='vendor-call'){title='Log vendor call';fields=`<p>${esc(d.name)} · ${esc(l.address)}</p><p class="os-muted">Outcome and note are shared in campaign History.</p><label>Outcome<select name="outcome">${['Connected','No answer','Left voicemail','Wrong / disconnected','Cancelled'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>Conversation note<textarea name="note" maxlength="2000" rows="5"></textarea></label>${callTaskFields()}`;editor.vendor=d;editor.callId=d.callId||newId();}else if(kind==='link'){title='Add campaign link';fields=field('Link label','label',d.label,'text','required maxlength="120"')+field('Web address','url',d.url,'url','required maxlength="1500" placeholder="https://"');}
    else {title='Add team update';fields=`<label>Update<textarea name="message" rows="6" maxlength="2000" required>${esc(d.message)}</textarea></label>`;}
    root().innerHTML=`<div class="os-detail-nav">${editor.followupRunId?button('‹ Pause','run-pause',l.id):button('‹ Cancel','cancel-editor')}<strong>${title}</strong></div><form id="osEditor" class="os-editor${editor.followupRunId?' agnt-session os-run-form':''}" data-kind="${kind}">${fields}<p id="osFormError" class="os-overdue" role="alert"></p><div class="os-editor-actions${editor.followupRunId?' agnt-session-primary':''}"><button type="submit" class="primary">${editor.followupRunId?'Save & next':'Save '+(kind==='listing'?'campaign':kind==='stage'?'stage':kind==='task'?'action':kind==='buyer'?'buyer':kind==='link'?'link':kind==='vendor-call'?'call':kind==='buyer-call'&&editor.nextMove?'outcome':'update')}</button>${editor.followupRunId?button('Skip buyer','run-skip',l.id):button('Cancel','cancel-editor')}</div></form>`;
    if(l&&kind==='listing')root().insertAdjacentHTML('beforeend',blockedListingMarkup(l)+archiveControl(l));
    if(draft&&kind!=='listing')fillDraft(draft);
    if(kind==='buyer-call'||kind==='vendor-call')mountCallOutcome(root().querySelector('#osEditor [name=outcome]'));
    if(editor.followupRunId){
      const form=root().querySelector('#osEditor');
      if(['No answer','Left voicemail','Wrong / disconnected'].includes(form.elements.outcome.value)||draft?.callTaskTitle||['move','complete'].includes(draft?.nextMoveAction)){
        const follow=form.querySelector('.os-run-followup');if(follow)follow.open=true;
      }
    }
    if(kind==='buyer'||kind==='buyer-call')syncOfferSlider(root().querySelector('#osEditor'));
    if(kind==='listing'){
      const form=root().querySelector('#osEditor');applyAddressSplit(form);updateReferralFields(form);
      for(const heading of [...form.querySelectorAll(':scope > h3')]){
        const detail=document.createElement('details');detail.className='os-disclosure os-editor-disclosure';detail.dataset.editorSection=heading.textContent;
        detail.open=detailTab==='finance'&&heading.textContent!=='Campaign dates';
        const summary=document.createElement('summary');summary.textContent=heading.textContent;detail.append(summary);
        let node=heading.nextElementSibling;heading.replaceWith(detail);
        while(node&&node.tagName!=='H3'&&node.tagName!=='LABEL'&&!node.classList.contains('os-editor-actions')&&node.id!=='osFormError'){
          const next=node.nextElementSibling;detail.append(node);node=next;
        }
      }
    }
    if(kind==='stage')updateProgressFields();else if(kind==='listing')updateSettlementFields(root().querySelector('#osEditor'));else if(kind==='buyer-call')updateNextMoveDate(root().querySelector('#osEditor'));saveEditorDraft();root().scrollTop=0;if(editor.followupRunId)sizeCallbackViewport();
  }
  // The keyboard can resize the visual viewport, the WebView, or both.
  // Keep this run's keyboard-free geometry for density; only size its scroll pane.
  let callbackViewportWidth=0,callbackViewportHeight=0,callbackViewportFrame=0,callbackViewportObserver=null;
  function releaseCallbackViewport(){
    if(!callbackViewportObserver&&!callbackViewportFrame)return;
    callbackViewportObserver?.disconnect();callbackViewportObserver=null;
    if(callbackViewportFrame)cancelAnimationFrame(callbackViewportFrame);
    callbackViewportFrame=0;root()?.style.removeProperty('--run-keyboard-height');
  }
  function sizeCallbackViewport(){
    const view=root(),form=view?.querySelector('.os-run-form');
    if(!form||!view.classList.contains('active'))return;
    if(!callbackViewportObserver&&typeof ResizeObserver!=='undefined'){
      callbackViewportObserver=new ResizeObserver(queueCallbackViewport);callbackViewportObserver.observe(view);
    }
    const vv=window.visualViewport,width=Math.round(window.innerWidth),top=vv?.offsetTop||0;
    const visibleHeight=Math.round(vv?.height||window.innerHeight);
    const measured=Math.max(window.innerHeight,document.documentElement.clientHeight,visibleHeight+top);
    const focus=document.activeElement;
    const typing=form.contains(focus)&&focus.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden])');
    if(Math.abs(width-callbackViewportWidth)>24||!callbackViewportHeight){
      callbackViewportWidth=width;callbackViewportHeight=measured;
    }else if((!typing||visibleHeight>callbackViewportHeight+96)&&measured-visibleHeight<96&&measured>=callbackViewportHeight-48){
      callbackViewportHeight=measured;
    }
    const keyboard=Math.max(callbackViewportHeight,measured)-visibleHeight>=96;
    const density=callbackViewportHeight<=780?'compact':'roomy',cap=callbackViewportHeight>=820?'true':'false';
    if(form.dataset.runDensity!==density)form.dataset.runDensity=density;
    if(form.dataset.runEndpoints!==cap)form.dataset.runEndpoints=cap;
    const air=Math.max(0,Math.min(16,(callbackViewportHeight-800)*.09))+'px';
    if(form.style.getPropertyValue('--run-air')!==air)form.style.setProperty('--run-air',air);
    if(!keyboard){
      delete form.dataset.runKeyboard;view.style.removeProperty('--run-keyboard-height');return;
    }
    if(!form.dataset.runKeyboard)form.dataset.runKeyboard='true';
    const rect=view.getBoundingClientRect();
    const height=Math.max(72,Math.floor(top+visibleHeight-rect.top))+'px';
    if(view.style.getPropertyValue('--run-keyboard-height')!==height)view.style.setProperty('--run-keyboard-height',height);
    if(typing){
      const input=focus.getBoundingClientRect(),pane=view.getBoundingClientRect();
      const bottom=Math.min(pane.bottom,top+visibleHeight)-12,upper=Math.max(pane.top,top)+8;
      if(input.bottom>bottom)view.scrollTop+=input.bottom-bottom;
      else if(input.top<upper)view.scrollTop-=upper-input.top;
    }
  }
  function queueCallbackViewport(){
    if(callbackViewportFrame||!root()?.querySelector('.os-run-form'))return;
    callbackViewportFrame=requestAnimationFrame(()=>{callbackViewportFrame=0;sizeCallbackViewport();});
  }
  function updateNextMoveDate(form){
    const group=form.querySelector('[data-next-move-date]');if(!group)return;
    const moving=form.elements.nextMoveAction.value==='move';
    group.hidden=!moving;form.elements.nextMoveDate.disabled=!moving;form.elements.nextMoveDate.required=moving;
  }
  function updateSettlementFields(form,changedPeriod=false){
    const group=form?.querySelector('[data-os-settlement]');if(!group||group.hidden)return;
    const {settlementPeriod:period,exchangeDate:exchange,settlementDate:date,stage}=form.elements;
    const actual=stage.value==='Settled',mode=period.value,choosePeriod=!(actual&&editor?.base?.stage==='Settled');
    const preset=choosePeriod&&SETTLEMENT_PERIODS.includes(Number(mode)),manual=!preset&&(actual||mode==='manual');
    period.parentElement.hidden=!choosePeriod;
    date.parentElement.hidden=!manual;
    date.parentElement.firstChild.textContent=actual?'Actual settlement date':'Settlement date';
    date.required=manual;if(actual&&manual)date.max=env.today();else date.removeAttribute('max');
    exchange.required=preset||['Sold','Settled'].includes(stage.value);
    if(['Sold','Settled'].includes(stage.value))exchange.max=env.today();else exchange.removeAttribute('max');
    if(preset)date.value=settlementDateFor(exchange.value,mode);
    else if(changedPeriod&&choosePeriod&&!mode)date.value='';
    const caption=group.querySelector('#osSettlementPreview');
    caption.hidden=!preset;caption.textContent=preset?(date.value?(actual?'Settlement date: ':'Expected settlement: ')+dateLabel(date.value):'Add an exchange date to calculate settlement.'):'';
  }
  function updateProgressFields(){
    const form=root()?.querySelector('#osEditor[data-kind="stage"]');if(!form)return;
    const stage=form.elements.stage.value,keys={Pitched:['launchDate'],Pending:['launchDate'],Listed:['listedDate','launchDate'],Live:['launchDate','auctionDate'],'Under Offer':['exchangeDate','settlementDate'],Sold:['salePrice','exchangeDate','settlementDate'],Settled:['salePrice','exchangeDate','settlementDate']}[stage]||[];
    for(const input of form.querySelectorAll('.os-form-grid > label > input')){
      input.parentElement.hidden=!keys.includes(input.name);
      input.required=['Sold','Settled'].includes(stage)&&['salePrice','exchangeDate'].includes(input.name);
    }
    const group=form.querySelector('[data-os-settlement]');group.hidden=!keys.includes('settlementDate');
    if(group.hidden){
      const {settlementDate,exchangeDate}=form.elements;settlementDate.required=false;settlementDate.removeAttribute('max');exchangeDate.removeAttribute('max');
    }else updateSettlementFields(form);
  }
  function splitRow(s={}){return`<div class="os-split-row"><label>Agent<select name="splitUid">${memberOptions(s.uid)}</select></label><label>Allocation %<input name="splitPercent" type="number" min="0" max="100" step="0.01" value="${esc(s.percent??'')}" required></label>${button('Remove','remove-split')}</div>`}
  function readForm(){const form=root()?.querySelector('#osEditor');if(!form)return null;const data={...(editor?.kind==='vendor-call'?{...editor.vendor,callId:editor.callId}:editor?.kind==='buyer-call'?{...editor.buyer,callId:editor.callId}:{}),...Object.fromEntries(new FormData(form))};for(const input of form.querySelectorAll('input[type="checkbox"][name]'))data[input.name]=input.checked;if(editor?.kind==='listing')data.owners=structuredClone(editor.owners||[]);data.splits=[...form.querySelectorAll('.os-split-row')].map(row=>({uid:row.querySelector('select').value,percent:Number(row.querySelector('input').value)}));return data}
  function fillDraft(draft){const form=root().querySelector('#osEditor');for(const [key,value]of Object.entries(draft)){const field=form.elements.namedItem(key);if(field?.type==='checkbox')field.checked=value===true||value==='on';else if(field&&'value'in field)field.value=value}}
  function saveEditorDraft(batchCallbackDraft=false){if(practice||!editor||!context)return;viewDraft={...editor,data:readForm()};savePlace(batchCallbackDraft);}
  function cancelEditor(){const buyerId=editor?.nextMove&&editor.itemId;editor=null;viewDraft=null;savePlace();render();if(buyerId)focusNextMoveBuyer(buyerId);else root().scrollTop=selected?0:listScroll}
  async function submit(form){
    if(!editor||form.dataset.saving)return;form.dataset.saving='true';const submit=form.querySelector('[type="submit"]');submit.disabled=true;
    try{
      if(editor.kind==='listing')applyAddressSplit(form);
      updateSettlementFields(form);
      const data=readForm(),editing=editor,l=editing.base,token=generation;let next;
      if(editing.kind==='listing'){
        const primary=(data.owners||[])[0];
        const contact=primary?.contactOwnerUid===context.uid?env.contacts().find(p=>p.id===data.contactId):null;
        const contactId=contact?.id||primary?.contactId||l?.contactId||'',contactOwnerUid=contact?context.uid:primary?.contactOwnerUid||l?.contactOwnerUid||'';
        if(contact&&l&&(l.contactId!==contact.id||l.contactOwnerUid!==context.uid)&&!window.confirm('Link '+contact.name+' as vendor for '+data.address+'?')){submit.disabled=false;delete form.dataset.saving;return;}
        next=normaliseListing({...l,...data,id:l?.id||editing.draftId,createdBy:l?.createdBy||context.uid,createdDate:l?.createdDate||env.today(),contactId,contactOwnerUid,owners:[{id:'primary',name:data.vendorName,phone:data.vendorPhone||'',contactId,contactOwnerUid},...(data.owners||[]).slice(1)],tasks:l?.tasks||[],buyers:l?.buyers||[],links:l?.links||[],history:l?.history||[],splits:data.splits});
        // New stage checklists are added once. Preserve all historic tasks and dates.
        if(l&&l.stage!==next.stage)next=transition({...next,stage:l.stage},next.stage,env.today(),context.uid);
        if(l?.importDraft){if(!next.vendorName||next.vendorName==='Vendor details required')throw Error('Enter the vendor name.');next.importDraft=false;next=applyChecklist(next,env.today());detailTab='buyers';}
        if(!l&&data.starter)next=applyChecklist(next,env.today());
        next=appendHistory(next,context.uid,l?'Listing details updated':'Listing workspace created');
        next=updateListingReferralFee(next,{payable:data.referralPayable,recipient:data.referralRecipient,kind:data.referralKind,amount:data.referralKind==='fixed'?data.referralFixed:data.referralRate},context.uid);
      }else if(editing.kind==='buyer-call'){
        const buyer=l.buyers.find(b=>b.id===editing.itemId);if(!buyer)throw Error('Buyer no longer available.');
        if(l.history.some(h=>h.sourceCallId===editing.callId)){
          if(editing.followupRunId){advanceFollowupRun(l,editing.followupRunId);return;}
          editor=null;viewDraft=null;savePlace();render();return;
        }
        if(editing.followupRunId&&!['Connected','No answer','Left voicemail','Wrong / disconnected'].includes(data.outcome))throw Error('Choose the call outcome.');
        if(editing.followupRunId&&!runQueue(byId(l.id)).some(row=>row.buyerId===buyer.id))throw Error('This buyer is no longer eligible. Pause or skip before continuing.');
        if(data.outcome==='Cancelled'){if(editing.nextMove){cancelEditor();return;}editor=null;viewDraft=null;savePlace();render();return;}
        const linked=editing.nextMoveTaskId&&l.tasks.find(t=>t.id===editing.nextMoveTaskId&&t.relatedBuyerId===buyer.id&&t.status!=='done'&&t.assignedToUid===context.uid);
        if(editing.nextMoveTaskId&&!linked)throw Error('This follow-up changed. Reopen the buyer before logging the outcome.');
        const mode=linked?data.nextMoveAction:'';
        if(linked&&!['keep','complete','move'].includes(mode))throw Error('Choose what to do with the existing follow-up.');
        if(mode==='complete'&&data.outcome!=='Connected')throw Error('Keep or reschedule this follow-up until you connect.');
        if(mode==='move'&&(!validDate(data.nextMoveDate)||data.nextMoveDate<env.today()))throw Error('Choose a follow-up date on or after today.');
        const hasFollowup=editing.nextMove&&l.tasks.some(t=>t.relatedBuyerId===buyer.id&&t.status!=='done'&&validDate(t.dueDate));
        const title=text(data.callTaskTitle,180);if(!linked&&!hasFollowup&&data.outcome!=='Connected'&&!title)throw Error('Add a callback task and date for this contact attempt.');
        if(title&&(!validDate(data.callTaskDate)||data.callTaskDate<env.today()||!members().some(m=>m.uid===data.callTaskUid)))throw Error('Choose an agent and a callback date on or after today.');
        const at=Date.now(),updated={...buyer,callbackAt:at,callbackVisitKey:visitKey(buyer),callbackBy:context.uid,callbackOutcome:data.outcome,note:text(data.note,2000)||buyer.note};
        if(data.outcome==='Connected'){updated.interestLevel=data.interestLevel||buyer.interestLevel;updated.contractTaken=!!data.contractTaken;updated.offer=Math.max(0,Number(data.offer)||0);updated.madeOffer=updated.offer>0||buyer.madeOffer;updated.status=updated.offer>0?'Offer received':buyer.status;}
        if(editing.nextMove&&!linked&&title&&l.tasks.some(t=>t.relatedBuyerId===buyer.id&&t.status!=='done'))throw Error('There is already a follow-up for this buyer. Open it from People.');
        const task=!linked&&title?{id:'buyer_call_'+editing.callId,title,assignedToUid:data.callTaskUid,dueDate:data.callTaskDate,kind:'Buyer',relatedBuyerId:buyer.id,status:'open',note:text(data.note,2000)}:null;
        next=appendHistory({...l,buyers:l.buyers.map(b=>b.id===buyer.id?updated:b),tasks:task?[...l.tasks,task]:mode==='move'||mode==='complete'?l.tasks.map(t=>t.id!==linked.id?t:mode==='move'?{...t,dueDate:data.nextMoveDate}:{...t,status:'done',completedAt:at,completedBy:context.uid}):l.tasks},context.uid,'Buyer call · '+String(buyer.name||'').replace(/[\r\n]+/g,' ')+' · '+data.outcome+(mode==='move'?' · Follow-up moved to '+dateLabel(data.nextMoveDate):mode==='complete'?' · Follow-up completed':'')+(data.note?'\n'+text(data.note,2000):''));
        Object.assign(next.history[next.history.length-1],{type:'buyer-call',buyerId:buyer.id,buyerName:buyer.name,outcome:data.outcome,sourceCallId:editing.callId,at});if(!await enqueue(l,next)||!same(token))return;env.vendorOutcome?.({id:editing.callId,name:buyer.name,contactId:buyer.contactOwnerUid===context.uid?buyer.contactId:'',at,outcome:data.outcome,note:[l.address,data.note].filter(Boolean).join(' · ')});
        if(editor!==editing)return;if(editing.followupRunId){advanceFollowupRun(l,editing.followupRunId,data.outcome);return;}editor=null;viewDraft=null;detailTab='buyers';if(editing.nextMove)nextMoveTarget=null;savePlace();render();if(editing.nextMove)focusNextMoveBuyer(buyer.id);env.callReceipt?.(data.outcome,{offline:!navigator.onLine});return;
      }else if(editing.kind==='vendor-call'){
        const call={id:editing.callId,name:editing.vendor.name,outcome:data.outcome,note:text(data.note,2000),at:Date.now(),task:{title:data.callTaskTitle,uid:data.callTaskUid,date:data.callTaskDate},contactId:editing.vendor.contactOwnerUid===context.uid?editing.vendor.contactId:''};
        if(call.outcome!=='Cancelled'){await recordVendorCall(l.id,call);if(!same(token))return;env.vendorOutcome?.(call);}
        if(editor!==editing)return;editor=null;viewDraft=null;selected=l.id;detailTab='activity';savePlace();render();env.callReceipt?.(call.outcome,{offline:!navigator.onLine});return;
      }else if(editing.kind==='stage'){
        const clean=normaliseListing({...l,...data,splits:l.splits});
        const changed=['launchDate','auctionDate','settlementDate'].filter(k=>clean[k]!==l[k]);
        if(changed.length){
          const dates=changed.map(k=>k.replace('Date','')+' · '+(l[k]||'unset')+' → '+(clean[k]||'unset'));
          if(!confirm(dates.join('\n')+'\nExisting tasks and completed milestones keep their dates. Review the plan after saving. Continue?'))return;
        }
        if(data.stage==='Live'&&l.stage!=='Live'&&campaignPlan(l,{},env.today()).contract&&!confirm('Launch blocked · NSW contract readiness is unconfirmed. Check with the solicitor before marketing. Record an already live listing anyway?'))return;
        next=transition({...clean,stage:l.stage},data.stage,env.today(),context.uid);
        if(l.stage===data.stage)next=appendHistory(next,context.uid,'Campaign dates updated');
      }else if(editing.kind==='task'){
        if(!members().some(m=>m.uid===data.assignedToUid))throw Error('Choose a current team member.');
        const prior=l.tasks.find(t=>t.id===editing.itemId),relatedBuyerId=text(data.relatedBuyerId,80),linkedBuyer=l.buyers.find(b=>b.id===relatedBuyerId);
        if(relatedBuyerId&&!linkedBuyer&&relatedBuyerId!==prior?.relatedBuyerId)throw Error('Choose an existing buyer on this campaign.');
        const task={...prior,id:prior?.id||newId(),title:text(data.title,180),assignedToUid:data.assignedToUid,dueDate:data.dueDate,kind:data.kind,relatedBuyerId,note:text(data.note,3000),status:prior?.status||'open',completedAt:prior?.completedAt||0,completedBy:prior?.completedBy||''};
        next=appendHistory({...l,tasks:prior?l.tasks.map(t=>t.id===prior.id?task:t):[...l.tasks,task]},context.uid,`${prior&&prior.assignedToUid!==task.assignedToUid?'Reassigned from '+name(prior.assignedToUid)+' to '+name(task.assignedToUid):prior?'Updated':'Assigned'} action: ${task.title} · ${name(task.assignedToUid)} · ${task.dueDate}${linkedBuyer?' · Buyer: '+linkedBuyer.name:''}`);
      }else if(editing.kind==='buyer'){
        const prior=l.buyers.find(b=>b.id===editing.itemId),contact=env.contacts().find(p=>p.id===data.contactId),buyer={...prior,id:prior?.id||newId(),name:text(data.name,160),phone:text(data.phone,40),contactId:contact?.id||prior?.contactId||'',contactOwnerUid:contact?context.uid:prior?.contactOwnerUid||'',status:data.status,contractTaken:!!data.contractTaken,madeOffer:!!data.madeOffer||Number(data.offer)>0||data.status==='Offer received',interestLevel:text(data.interestLevel,20),inspectedDate:validDate(data.inspectedDate)?data.inspectedDate:'',offer:Math.max(0,Number(data.offer)||0),note:text(data.note,3000)};
        if(contact&&l.buyers.some(b=>b.id!==prior?.id&&b.contactOwnerUid===context.uid&&b.contactId===contact.id))throw Error('This buyer is already linked to the campaign. Update their existing entry.');
        next=appendHistory({...l,buyers:prior?l.buyers.map(b=>b.id===prior.id?buyer:b):[...l.buyers,buyer]},context.uid,`${prior?'Updated':'Added'} buyer: ${buyer.name} · ${buyer.status}${buyer.offer?' · '+dollars(buyer.offer):''}`);
      }else if(editing.kind==='link'){const url=safeUrl(data.url);if(!url)throw Error('Use a valid http or https link.');next=appendHistory({...l,links:[...l.links,{id:newId(),label:text(data.label,120),url}]},context.uid,'Added link: '+text(data.label,120));}
      else next=appendHistory(l,context.uid,data.message);
      const saved=await enqueue(l,next);if(!saved||!same(token)||editor!==editing)return;selected=saved.id;editor=null;viewDraft=null;savePlace();render();root().scrollTop=0;env.toast(navigator.onLine?'Saved':'Saved offline · will sync when connected');
    }catch(error){if(!form.isConnected)return;for(const details of form.querySelectorAll('details[data-editor-section]')){const section=details.dataset.editorSection;if(/100%|allocation|split/i.test(error.message)&&section==='Agent allocation'||/referral fee/i.test(error.message)&&section==='Commission'||/sale price|exchange|settlement|launch|listing date/i.test(error.message)&&['Commission','Campaign dates'].includes(section))details.open=true;}form.querySelector('#osFormError').textContent=error.message;form.querySelector('#osFormError').scrollIntoView({block:'nearest'});submit.disabled=false;delete form.dataset.saving;}
  }
  function download(name,body,type='application/json'){const blob=new Blob([body],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  function visitKey(b){return JSON.stringify((b.openHomeVisits||[]).map(v=>[v.date||'',v.time||'']).sort());}
  function needsCallback(b){return !!b.openHomeVisits?.length&&!['Not proceeding','Successful buyer'].includes(b.status)&&(!b.callbackAt||b.callbackVisitKey!==visitKey(b));}
  function scheduleWorkload(date){
    if(!context||denied||context.mode==='team'&&(!verifiedCampaigns||!env.teamAvailable()))return null;
    const all=visible().filter(l=>!l.archived&&!l.importDraft&&!['Lost','Withdrawn'].includes(l.stage));
    const tasks=actionQueue(all,{uid:context.uid,mine:!todayTeam,date}),buyers=date<env.today()?0:all.filter(l=>todayTeam||l.leadUid===context.uid||l.associateUid===context.uid).reduce((n,l)=>n+l.buyers.filter(needsCallback).length,0),dates=all.filter(l=>todayTeam||l.leadUid===context.uid||l.associateUid===context.uid).filter(l=>[l.launchDate,l.auctionDate,l.exchangeDate,l.settlementDate].some(d=>validDate(d)&&d>=date&&d<=new Date(Date.parse(date+'T12:00:00Z')+7*86400000).toISOString().slice(0,10))).length;
    if(!tasks.length)return null;
    const pref=planPreferences[date]||{},duration=[15,30,45,60,90].includes(Number(pref.duration))?Number(pref.duration):30;
    return {id:'campaign-work',workloadId:'campaign-work',kind:'campaign-work',title:'Campaign work',dueCount:tasks.length,meta:`${tasks.length} due tasks · ${buyers} buyer callbacks · ${dates} dates today`,kicker:'CAMPAIGNS',duration,requestedTime:/^(?:0[9]|1[0-7]):[0-5]\d$/.test(pref.time||'')?pref.time:'',rank:tasks.some(r=>r.task.dueDate<date)?-80:0,minimumSegment:duration,completed:false,actionable:false,action:'',label:''};
  }
  function renderSchedule(){const host=document.getElementById('osSchedule');if(host){if(!host.hidden)host.hidden=true;if(host.firstChild)host.replaceChildren();}}
  async function handle(event){
    const b=event.target.closest('[data-os]');if(!b)return;if(b.closest('#osSchedule')&&!['today-scope','toggle-task'].includes(b.dataset.os)){returnToday=true;todayScroll=document.getElementById('scheduleView')?.scrollTop||0;todayDate=scheduleDate();}const action=b.dataset.os,id=b.dataset.id,l=byId(id);try{
      if(action==='playbook'&&l)return showPlaybook(l.id);
      if(action==='review-plan'&&l)return reviewPlan(l);
      if(action==='today-scope'){todayTeam=!todayTeam;savePlace();renderSchedule();env.scheduleChanged?.();return;}
      if(action==='open-callbacks'){if(!l)return;open('listings',l.id);detailTab='buyers';savePlace();render();return;}
      if(action.startsWith('owner-share-')){
        if(!l||l.archived||l.importDraft||ownerShare?.listingId!==l.id||selected!==l.id||detailTab!=='buyers'||!['Listed','Live','Under Offer'].includes(l.stage)||!same(generation)){event.preventDefault();return;}
        const host=b.closest('#osOwnerShare');if(!host){event.preventDefault();return;}
        if(action==='owner-share-refresh'){refreshOwnerShare(l,host,ownerShare.variation);return;}
        if(action==='owner-share-copy'){
          const field=host.querySelector('[name="ownerShareDraft"]');if(!ownerShare.draft.trim())return;
          try{await navigator.clipboard.writeText(ownerShare.draft.trim());if(field.isConnected)env.toast('Vendor message copied');}
          catch{if(field.isConnected){field.focus();field.select();env.toast('Select Copy to copy the message.');}}
          return;
        }
        if(action==='owner-share-open'&&!updateOwnerShareLink(l,host)){event.preventDefault();env.toast('Check the owner’s WhatsApp number before opening.');}
        return;
      }
      if(action==='run-start'){
        if(!l||l.id!==selected||detailTab!=='buyers')return;
        if(viewDraft&&!(viewDraft.listingId===l.id&&activeRunDraft(viewDraft)))return env.toast('Resume or discard your other campaign draft first.');
        if(!followupRuns.has(l.id)){
          const queue=runQueue(l);if(!queue.length)return env.toast('No callbacks are due for you on this campaign.');
          if(followupRuns.size>=12)return env.toast('Resume an existing callback run before starting another.');
          followupRuns.set(l.id,{id:newId(),listingId:l.id,buyers:queue.map(row=>row.buyerId),index:0});
        }
        enterFollowupRun(l);return;
      }
      if(action==='run-pause'){pauseFollowupRun();return;}
      if(['run-skip','run-call','run-sms','run-add-buyer'].includes(action)){
        if(action==='run-call'||action==='run-sms')event.preventDefault();
        const form=root()?.querySelector('#osEditor'),run=l&&followupRuns.get(l.id);
        if(!run||editor?.followupRunId!==run.id||form?.dataset.saving)return;
        if(action==='run-skip'){
          const data=readForm();
          const initial=editor.base.buyers.find(b=>b.id===editor.itemId)||{};
          if((data.outcome||data.note||data.callTaskTitle||data.interestLevel&&(data.interestLevel!==initial.interestLevel)||data.nextMoveAction&&data.nextMoveAction!=='keep'||Number(data.offer||0)!==Number(initial.offer||0)||Boolean(data.contractTaken)!==Boolean(initial.contractTaken))&&!window.confirm('Skip this buyer without saving this outcome?'))return;
          advanceFollowupRun(l,run.id);return;
        }
        const buyer=l.buyers.find(buyer=>buyer.id===editor.itemId);
        if(!buyer||!runQueue(l).some(row=>row.buyerId===buyer.id))return env.toast('This buyer is no longer eligible. Pause or skip to continue.');
        if(action==='run-sms'&&buyer.doNotSms===true)return env.toast('SMS is not enabled for this buyer.');
        saveEditorDraft();
        if(action==='run-call'||action==='run-sms'){const dial=dialNumber(buyer.phone);if(action==='run-sms')return env.composeSms({listingId:l.id,buyerId:buyer.id,runId:run.id});if(dial&&outreachRecipient({listingId:l.id,buyerId:buyer.id,runId:run.id})&&env.allowDial(dial,'',buyer))window.location.href='tel:'+dial;return;}
        if(runBuyerAlreadySaved(buyer)||buyer.contactId&&buyer.contactOwnerUid!==context.uid)return;
        runHandoff={listingId:l.id,buyerId:buyer.id,scope:context.scope,uid:context.uid,runId:run.id};
        env.saveVisitor(buyer,runHandoff);return;
      }
      if(action==='task-buyer'){
        if(!l||selected!==l.id||l.archived||detailTab!=='overview')return;
        const task=l.tasks.find(t=>t.id===b.dataset.task),buyer=l.buyers.find(x=>x.id===task?.relatedBuyerId);
        if(!buyer)return;
        nextMoveTarget=task.status!=='done'&&task.kind==='Buyer'&&task.assignedToUid===context.uid?{listingId:l.id,buyerId:buyer.id,taskId:task.id}:null;
        detailTab='buyers';savePlace();render();focusNextMoveBuyer(buyer.id);return;
      }
      if(action==='next-move'){
        const move=nextMoveFor(l);if(!move||selected!==l.id)return;
        nextMoveTarget={listingId:l.id,buyerId:move.buyer.id,taskId:move.task?.id||''};
        detailTab='buyers';savePlace();render();focusNextMoveBuyer(move.buyer.id);return;
      }
      if(action==='buyer-call'||action==='next-move-log'||action==='buyer-log'){
        event.preventDefault();const buyer=l?.buyers.find(x=>x.id===b.dataset.buyer),target=nextMoveForBuyer(l,b.dataset.buyer);
        if(action==='buyer-call'&&(!outreachRecipient({listingId:l?.id,buyerId:buyer?.id})||buyer?.doNotContact))return env.toast('Check buyer access and contact permission.');
        if(!buyer||l.archived||action==='buyer-call'&&!dialNumber(buyer.phone)||action==='next-move-log'&&!target||action==='buyer-log'&&viewDraft)return;
        const own=l.tasks.filter(t=>t.kind==='Buyer'&&t.relatedBuyerId===buyer.id&&t.status!=='done'&&t.assignedToUid===context.uid);
        // Direct logging uses the existing task only when there is exactly one unambiguous match.
        showBuyerOutcome(l,buyer,target||(action==='buyer-log'?{taskId:own.length===1?own[0].id:''}:null));
        if(editor?.kind==='buyer-call'&&action==='buyer-call')window.location.href='tel:'+dialNumber(buyer.phone);
        return;
      }
      if(action==='create-from-contact'){
        const p=env.contacts().find(p=>p.id===id);if(!p)return;
        showEditor('listing',null,'',normaliseListing({contactId:id,contactOwnerUid:context.uid,vendorName:p.name,vendorPhone:env.phone(p),...splitCampaignAddress(p.address,p.suburb),leadUid:context.uid,splits:[{uid:context.uid,percent:100}]}));return;
      }
      if(action==='link-campaign-owner'){
        const p=env.contacts().find(p=>p.id===b.dataset.contact);if(!p||!l)return;
        if(!window.confirm('Link '+p.name+' as an owner of '+l.address+'?'))return;
        const owners=ownersFor(l);
        if(!l.contactId&&(!l.vendorName||l.vendorName==='Vendor details required'||l.vendorName.toLowerCase()===p.name.toLowerCase())){
          const primary={id:'primary',name:p.name,phone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid};
          if(!await updateListing(l,{vendorName:p.name,vendorPhone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid,owners:[primary,...owners.slice(1)]},'Linked primary owner: '+p.name))return;
        }else if(!owners.some(o=>o.contactId===p.id&&o.contactOwnerUid===context.uid)){
          owners.push({id:newId(),name:p.name,phone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid});
          if(!await updateListing(l,{owners},'Linked campaign owner: '+p.name))return;
        }
        open('listings',l.id);detailTab='buyers';savePlace();render();return;
      }
      if(action==='choose-property'){
        if(editor?.kind!=='listing')return;
        const row=editor.propertyMatches?.[Number(b.dataset.index)];if(!row)return;
        const form=root().querySelector('#osEditor'),p=row.contact;
        form.elements.namedItem('address').value=row.address;form.elements.namedItem('suburb').value=row.suburb;
        form.elements.namedItem('vendorName').value=p.name;form.elements.namedItem('vendorPhone').value=env.phone(p);
        form.elements.namedItem('contactId').value=p.id;
        const primary={id:'primary',name:p.name,phone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid};
        editor.owners=[primary,...editor.owners.slice(1).filter(o=>!(o.contactId===p.id&&o.contactOwnerUid===context.uid))];
        root().querySelector('#osOwnerRows').innerHTML=ownerRows(editor.owners);root().querySelector('#osPropertyResults').replaceChildren();saveEditorDraft();return;
      }
      if(action==='add-owner'){
        const lookup=root().querySelector('#osOwnerLookup');lookup.hidden=false;lookup.querySelector('input').focus();return;
      }
      if(action==='choose-owner'){
        if(editor?.kind!=='listing')return;
        const p=env.contacts().find(p=>p.id===b.dataset.contact);
        if(!p||editor.owners.some(o=>o.contactId===p.id&&o.contactOwnerUid===context.uid))return;
        if(!editor.owners.length){
          const f=root().querySelector('#osEditor');editor.owners=[{id:'primary',name:f.elements.namedItem('vendorName').value,phone:f.elements.namedItem('vendorPhone').value,contactId:f.elements.namedItem('contactId').value,contactOwnerUid:context.uid}];
        }
        editor.owners.push({id:newId(),name:p.name,phone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid});
        root().querySelector('#osOwnerRows').innerHTML=ownerRows(editor.owners);root().querySelector('#osOwnerLookup').hidden=true;saveEditorDraft();return;
      }
      if(action==='remove-owner'){
        if(editor?.kind!=='listing')return;
        editor.owners.splice(Number(b.dataset.index),1);root().querySelector('#osOwnerRows').innerHTML=ownerRows(editor.owners);saveEditorDraft();return;
      }
      if(action==='stage-filter'){if(!['All','Pitched','Pending','Listed','Live','Sold','Settled','Archived'].includes(id))return;stage=id;document.activeElement?.blur();savePlace();render();return;}
      if(action==='walkthrough'){void startWalkthrough(true);return;}
      if(action==='toggle-search'){
        if(searchOpen){searchOpen=false;search='';}else searchOpen=true;
        document.activeElement?.blur();savePlace();render();root().querySelector('#osSearch')?.focus({preventScroll:true});return;
      }
      if(action==='gci-view'){gciView=id;gciAgent=gciAgent||context.uid;savePlace();render();return;}
      if(action==='gci-period'){period=id;savePlace();render();return;}
      if(action==='gci-agent'){gciView='individual';gciAgent=id;savePlace();render();root().scrollTop=0;return;}
      if(action==='archive-campaign'||action==='restore-campaign'){
        if(!l)return;
        const archive=action==='archive-campaign';
        if(!archive&&l.history.some(h=>h?.kind==='import-linked'))throw Error('This import has already been linked to another campaign.');
        if(archive&&!window.confirm('Archive '+l.address+' for the whole team? Restore it using the Archived filter. Unsaved form edits will be discarded.'))return;
        const changed={...l,archived:archive,archivedAt:archive?Date.now():0,archivedBy:archive?context.uid:''};
        const next=l.history.length<500?appendHistory(changed,context.uid,archive?'Campaign archived':'Campaign restored'):changed;
        const originalEditor=editor,originalDraft=viewDraft,originalSelection=selected;
        if(!await enqueue(l,next))return;
        if(editor===originalEditor&&viewDraft===originalDraft&&selected===originalSelection){editor=null;if(viewDraft?.listingId===l.id)viewDraft=null;selected='';savePlace();render();root().scrollTop=0;}return;
      }
      if(action==='vendor-call'||action==='vendor-log'){
        event.preventDefault();if(!l||l.archived)return;
        const o=ownersFor(l).find(o=>o.id===b.dataset.ownerId&&o.phone===b.dataset.phone&&o.contactId===b.dataset.owner&&o.contactOwnerUid===b.dataset.ownerUid);
        if(!o||action==='vendor-log'&&viewDraft)return;
        if(action==='vendor-call'&&!outreachRecipient({listingId:l.id,ownerId:o.id}))return env.toast('Check vendor access.');
        showEditor('vendor-call',l,'',{...o,callId:newId()});
        if(editor?.kind==='vendor-call'&&action==='vendor-call')window.location.href='tel:'+o.phone.replace(/[^+\d]/g,'');
        return;
      }
      if(action==='call-phone'){event.preventDefault();env.callPhone(b.dataset.phone);return}
      if(action==='page'){if(id!=='chase'){returnToday=false;todayDate='';}page=id;selected='';editor=null;if(storageOpening)loadingRoute={page,selected,detailTab,resume,returnToday,todayScroll,todayDate,mine,chaseDue};savePlace();render();return}
      if(action==='new'){if(!storage)return env.toast('Campaign storage is not ready. Retry before editing.');open('listings');showEditor('listing');return}
      if(action==='open'||action==='open-task'){open(page,id);render();return}
      if(action==='back-to-schedule'&&returnToday){const date=validDate(todayDate)?todayDate:env.today();returnToday=false;todayDate='';selected='';editor=null;savePlace();env.returnToday?.(todayScroll,date);return;}
      if(action==='back'){nextMoveTarget=null;contactEntryId='';selected='';detailTab='overview';savePlace();render();root().scrollTop=listScroll;return}
      if(action==='detail-tab'){nextMoveTarget=null;detailTab=id;savePlace();render();root().scrollTop=0;return}
      if(action==='review-buyers'){
        detailTab='buyers';savePlace();render();
        const first=root().querySelector('.os-buyer:has([data-os="buyer-followup"][data-needs-followup])');
        const button=first?.querySelector('[data-os="buyer-followup"]'),details=button?.closest('details');if(details)details.open=true;
        button?.focus({preventScroll:true});first?.scrollIntoView({block:'center'});return;
      }
      if(action==='edit'){showEditor('listing',l);return}
      if(action==='progress'){showEditor('stage',l,'',{stage:l.stage});return}
      if(action==='advance'){showEditor('stage',l,'',{stage:nextCampaignStage(l.stage)||l.stage});return}
      if(action==='add-suggested-buyer'){
        if(!l)return;
        const match=suggestedCampaignBuyers(l,env.contacts(),{uid:context.uid,excludedIds:new Set(env.excludedContacts?.()||[])}).find(row=>row.contact.id===b.dataset.contact);
        if(!match)return env.toast('This buyer is already added or no longer matches.');
        const p=match.contact,buyer={id:newId(),name:p.name,phone:env.phone(p),contactId:p.id,contactOwnerUid:context.uid,status:'Interested',offer:0,note:''};
        if(await enqueue(l,appendHistory({...l,buyers:[...l.buyers,buyer]},context.uid,'Added buyer from AGNT: '+p.name)))render();return;
      }
      if(action==='save-inspection-buyer'){
        const visitor=l?.buyers.find(item=>item.id===b.dataset.buyer);
        if(visitor&&!visitor.contactId)env.saveVisitor(visitor,{listingId:l.id,buyerId:visitor.id,scope:context.scope,uid:context.uid});
        return;
      }
      if(action==='mark-review'||action==='reopen-review'){
        if(!l)return;
        await changeReviewState(l,action==='mark-review',b);return;
      }
      if(action==='choose-import-match'||action==='review-picked-import'||action==='review-import-match'||action==='cancel-import-match'||action==='confirm-import-match'){
        if(!l?.importDraft||reviewCloudWrites.has(l.id)||!campaignGaps(l).length||selected&&l.id!==selected)return;
        if(action==='choose-import-match'){importChoice=importChoice===l.id?'':l.id;importConfirmation=null;b.focus({preventScroll:true});render();root()?.querySelector('[data-import-destination]')?.focus({preventScroll:true});return;}
        if(action==='cancel-import-match'){importConfirmation=null;render();return;}
        if(action==='confirm-import-match'){await confirmImportMatch(l,b);return;}
        const dest=action==='review-picked-import'?b.closest('.os-import-record')?.querySelector('[data-import-destination]')?.value:b.dataset.target;
        const target=byId(dest);
        if(action==='review-import-match'&&suggestImportCampaign(l,visible())?.id!==target?.id)throw Error('The suggested match has changed. Open the import again.');
        b.focus({preventScroll:true});showImportReview(l,target);return;
      }
      if(action==='review-import'){
        if(!l||reviewCloudWrites.has(l.id))return;importConfirmation=null;importChoice='';
        open('listings',l.id);
        showEditor('listing',l);
        const form=root().querySelector('#osEditor'),gaps=campaignGaps(l);
        for(const el of form.querySelectorAll('details[data-editor-section]'))el.open=gaps.includes('Commission')||gaps.includes('Expected price')?el.dataset.editorSection==='Commission':gaps.some(g=>g.endsWith('date'))&&el.dataset.editorSection==='Campaign dates';
        const target=!l.contactId?'address':!l.suburb?'suburb':gaps.includes('Commission')?(l.feeType==='fixed'?'fixedFee':'feeRate'):gaps.includes('Expected price')?'estimate':gaps.includes('Listed date')?'listedDate':'launchDate';form.elements.namedItem(target)?.focus({preventScroll:true});
        return;
      }
      if(action==='buyer-followup'){
        const buyer=l?.buyers.find(buyer=>buyer.id===b.dataset.buyer);if(!buyer)return;
        const existing=l.tasks.find(task=>task.relatedBuyerId===buyer.id&&task.status!=='done');
        if(existing){showEditor('task',l,existing.id);return}
        showEditor('task',l,'',{title:(buyer.offer?'Follow up offer · ':'Follow up · ')+buyer.name,assignedToUid:l.leadUid,dueDate:env.today(),kind:'Buyer',note:buyer.note||'',relatedBuyerId:buyer.id});return;
      }
      if(action==='book-buyer'){const buyer=l?.buyers.find(buyer=>buyer.id===b.dataset.buyer);if(buyer)env.book(l,buyer,{id:l.id,scope:context.scope,mode:context.mode});return}

      if(action==='task'||action==='edit-task'){if(b.closest('#osSchedule'))env.navigate();showEditor('task',l,b.dataset.task||'');return}
      if(action==='buyer'||action==='edit-buyer'){showEditor('buyer',l,b.dataset.buyer||'');return}
      if(action==='link'||action==='note'){showEditor(action,l);return}
      if(action==='cancel-editor'){cancelEditor();return}
      if(action==='resume-draft'){const draft=viewDraft;if(draft){const base=draft.base;if(activeRunDraft(draft)){enterFollowupRun(byId(draft.listingId));return;}showEditor(draft.kind,base,draft.itemId,draft.kind==='listing'&&draft.draftId?{...draft.data,id:draft.draftId}:draft.data);}return}
      if(action==='discard-draft'){viewDraft=null;savePlace();render();return}
      if(action==='add-split'){root().querySelector('#osSplitRows').insertAdjacentHTML('beforeend',splitRow());saveEditorDraft();return}
      if(action==='remove-split'){b.closest('.os-split-row').remove();saveEditorDraft();return}
      if(action==='toggle-task'){
        if(!l)return;const task=l.tasks.find(t=>t.id===b.dataset.task);if(!task)return;
        // The scroll container stays mounted through a task repaint. Do not
        // restore an old offset after the async save; the agent may have
        // scrolled, switched task filters, or opened a different campaign.
        const done=task.status!=='done',tasks=l.tasks.map(t=>t.id===task.id?{...t,status:done?'done':'open',completedAt:done?Date.now():0,completedBy:done?context.uid:''}:t);
        await updateListing(l,{tasks},`${done?'Completed':'Reopened'} action: ${task.title}`);return;
      }
      if(action==='checklist'){if(!l)return;const next=applyChecklist(l,env.today());if(next.tasks.length===l.tasks.length)return env.toast('This stage’s checklist is already applied.');if(await enqueue(l,appendHistory(next,context.uid,'Applied '+l.stage+' checklist')))render();return}
      if(action==='contact'){env.openContact(id);return}
      if(action==='book-inspection'){
        if(l?.stage!=='Sold'||l.archived||denied)return;
        if(inspectionBookings().has(l.id)){refreshInspectionRows();return;}
        env.bookInspection(l,ownersFor(l),{id:l.id,scope:context.scope,mode:context.mode});return;
      }
      if(action==='calendar-inspection'){
        if(!l||l.archived||denied)return;
        const entry=inspectionBookings().get(l.id);if(!entry){refreshInspectionRows();return env.toast('Inspection could not be found.');}
        env.exportInspection(entry.id);return;
      }
      if(action==='book'){if(l)env.book(l,null,{id:l.id,scope:context.scope,mode:context.mode});return}
      if(action==='chase'){open('chase');return}
      if(action==='personal-followup'){env.openFollowUp(id);return}
      if(action==='retry'){const previous=key;key='';syncContext();if(!context)key=previous;render();return}
      if(action==='export-outbox'){download('AGNT-Campaigns-unsynced-drafts.json',JSON.stringify({scope:context.scope,operations:outbox},null,2));return}
      if(action==='export-draft'){download('AGNT-Campaigns-unsynced-'+id+'.json',JSON.stringify({scope:context.scope,operations:outbox.filter(o=>o.listingId===id)},null,2));return}
      if(action==='discard-pending'){
        const draftWarning=viewDraft?.listingId===id?' The unfinished form for this listing will also be discarded.':'';
        if(!confirm('Discard this listing’s unsynced changes and use the latest cloud record? Download your draft first if you need to retain it.'+draftWarning))return;
        if(!storage||editLocks.has(id))throw Error('Campaign storage is not ready. Retry before discarding a draft.');
        const token=generation,originalEditor=editor,originalDraft=viewDraft,removed=outbox.filter(o=>o.listingId===id).map(o=>o.id);
        await storage.modify({removeOperations:removed,...(originalDraft?.listingId===id?{draft:null}:{})});
        if(!same(token))return;
        outbox=outbox.filter(o=>!removed.includes(o.id));message='';if(editor===originalEditor&&editor?.listingId===id)editor=null;if(viewDraft===originalDraft&&viewDraft?.listingId===id)viewDraft=null;savePlace();render();renderSchedule();return;
      }
      if(action==='export-listing'){download('AGNT-Campaigns-'+id+'.json',JSON.stringify(l,null,2));return}
      if(action==='export-gci'){
        const csvCell=v=>'"'+String(v??'').replace(/^[=+@\-]/,"'").replaceAll('"','""')+'"';
        const summary=gciSummary(visible(),{uid:context.uid,mine,period,today:env.today()});const rows=[['Address','Stage','Bucket','Reporting date','GCI ex GST','Scope'],...summary.rows.map(r=>[r.listing.address,r.listing.stage,r.bucket,r.date,r.amount,mine?'My allocation':'Full fee'])];download('AGNT-Campaigns-GCI.csv',rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv');return;
      }
    }catch(error){env.toast(quotaError(error)?'Device storage is full. This campaign change could not be saved. Keep any unsynced drafts.':error.message||'The workspace action could not be completed.');}
  }
  // A preview can only render existing templates. It never binds the live
  // input/delegation handlers, subscribes to Firestore or opens device storage.
  if(practice){
    context=practice;
    return {
      paint({rows,route='listings',tab='overview',listingId='',stageFilter='All',imports=false,stageEditor=null,assignedOnly=false,gciMode='team',gciRange='fy',agentId=context.uid}){
        records=rows;page=route;selected=listingId;detailTab=tab;editor=null;stage=stageFilter;mine=assignedOnly;gciView=gciMode;period=gciRange;gciAgent=agentId;
        expanded=new Set([...(imports?['imports']:[]),...rows.map(l=>'property:'+l.id)]);
        const listing=byId(selected);
        if(stageEditor&&listing){showEditor('stage',listing,'',stageEditor);return;}
        root().innerHTML=(selected?'':workspaceTabs())+(selected?detailMarkup(listing):page==='chase'?chaseMarkup():page==='gci'?gciMarkup():listMarkup());
      },
      refreshStage(name){
        if(name==='stage')updateProgressFields();
        else if(name==='settlementPeriod'||name==='exchangeDate')updateSettlementFields(root().querySelector('#osEditor'),name==='settlementPeriod');
      }
    };
  }
  window.addEventListener('resize',queueCallbackViewport,{passive:true});
  window.visualViewport?.addEventListener('resize',queueCallbackViewport,{passive:true});
  window.visualViewport?.addEventListener('scroll',queueCallbackViewport,{passive:true});
  for(const eventName of ['focusin','focusout'])document.addEventListener(eventName,event=>{if(event.target.closest?.('.os-run-form'))queueCallbackViewport();});
  document.addEventListener('click',event=>{if(!demoEvent(event)&&event.target.closest('#listingsView,#osSchedule'))handle(event)});
  document.addEventListener('change',event=>{if(!event.target.matches('[data-os-plan]')||env.viewDate()<env.today())return;const date=env.viewDate();planPreferences[date]={...(planPreferences[date]||{}),[event.target.dataset.osPlan]:event.target.value};savePlace();env.scheduleChanged?.();});
  document.addEventListener('toggle',event=>{const el=event.target;if(el.matches?.('#osSchedule details[data-priority-id]')){const key='today:'+el.dataset.priorityId;if(el.open)expanded.add(key);else expanded.delete(key);savePlace();}},true);
  document.addEventListener('toggle',event=>{const el=event.target;if(!demoEvent(event)&&el.matches?.('#listingsView details[data-os-task-group]')){const key='property:'+el.dataset.osTaskGroup;if(el.open)expanded.add(key);else expanded.delete(key);savePlace();}},true);
  document.addEventListener('toggle',event=>{const el=event.target;if(!demoEvent(event)&&el.matches?.('#listingsView details[data-os-expand]')&&selected){const key=selected+':'+el.dataset.osExpand;if(el.open){
    expanded.add(key);
    if(el.matches('.os-buyer-record')){
      for(const sibling of root().querySelectorAll('.os-buyer-record')){
        if(sibling!==el&&sibling.open)sibling.open=false;
        if(sibling!==el)expanded.delete(selected+':'+sibling.dataset.osExpand);
      }
    }else if(el.dataset.osExpand==='vendor-brief'){
      const l=byId(selected),host=el.querySelector(':scope > .os-vendor-detail');
      if(l&&host&&!host.firstElementChild)host.innerHTML=vendorSectionDetails(l);
    }else if(el.dataset.osExpand==='owner-share'){
      const l=byId(selected),host=el.querySelector('#osOwnerShare');
      if(l&&host&&!host.firstElementChild){prepareOwnerShare(l);host.innerHTML=ownerShareMarkup(l);}
    }
  }else expanded.delete(key)}},true);
  document.addEventListener('invalid',event=>{if(!demoEvent(event)&&event.target.closest?.('#osEditor')){let el=event.target.parentElement;while(el&&el.id!=='osEditor'){if(el.tagName==='DETAILS')el.open=true;el=el.parentElement}}},true);
  document.addEventListener('toggle',event=>{
    if(demoEvent(event))return;
    if(event.target.matches?.('#listingsView [data-import-row]')&&event.target.isConnected){
      const id=event.target.dataset.importRow,key='import-row:'+id;
      if(event.target.open)expanded.add(key);
      else{expanded.delete(key);const pending=importConfirmation?.sourceId===id;if(pending)importConfirmation=null;if(importChoice===id)importChoice='';if(pending)render();}
      return;
    }
    if(!event.target.matches?.('#listingsView [data-os-expand="imports"]')||!event.target.isConnected)return;
    if(event.target.open)expanded.add('imports');else expanded.delete('imports');
  },true);
  document.addEventListener('submit',event=>{if(!demoEvent(event)&&event.target.id==='osEditor'){event.preventDefault();submit(event.target)}});
  document.addEventListener('input',event=>{
    if(demoEvent(event))return;
    if(event.target.matches('#osOwnerShare [name=ownerShareDraft]')){
      const l=byId(selected);if(l&&ownerShare?.listingId===l.id){ownerShare.draft=event.target.value;updateOwnerShareLink(l);}return;
    }
    if(event.target.matches('[data-link-campaign-contact]')){
      const q=event.target.value.trim().toLowerCase(),id=event.target.dataset.linkCampaignContact;
      root().querySelector('#osLinkCampaignResults').innerHTML=q.length<2?'':visible().filter(l=>!l.archived&&[l.address,l.suburb].join(' ').toLowerCase().includes(q)).slice(0,8).map(l=>`<button type="button" data-os="link-campaign-owner" data-id="${esc(l.id)}" data-contact="${esc(id)}">${esc(l.address)} · ${esc(l.suburb)}</button>`).join('');
    }
    if(event.target.matches('[data-os-property-search]'))renderPropertyMatches(event.target.value);
    if(event.target.matches('[data-os-owner-search]'))renderOwnerMatches(event.target.value);
    const form=event.target.closest('#osEditor');
    if(form){
      if(['referralPayable','referralKind'].includes(event.target.name))updateReferralFields(form);
      if(['settlementPeriod','exchangeDate'].includes(event.target.name))updateSettlementFields(form,event.target.name==='settlementPeriod');
      if(event.target.matches('[data-offer-range]')){syncOfferSlider(form,true);return;}
      if(event.target.name==='offer')syncOfferSlider(form);
      saveEditorDraft(Boolean(editor?.followupRunId)&&['note','offer'].includes(event.target.name));
    }
    if(event.target.id==='osSearch')updateCampaignSearch(event.target);
  });
  document.addEventListener('focusout',event=>{
    if(demoEvent(event))return;
    if(event.target.closest?.('.os-run-form')&&['note','offer'].includes(event.target.name))flushPlace();
    if(event.target.id==='osSearch'&&searchRefreshPending)setTimeout(()=>{if(searchRefreshPending)render();},0);
    if(event.target.matches('[data-os-property-search]')){applyAddressSplit(root()?.querySelector('#osEditor'),true);saveEditorDraft();}
  });
  document.addEventListener('change',event=>{
    if(demoEvent(event))return;
    if(event.target.matches('[data-gci-agent]')){gciAgent=event.target.value;savePlace();render();}
    if(event.target.closest('#osOwnerShare')){
      const l=byId(selected),host=event.target.closest('#osOwnerShare');
      if(!l||ownerShare?.listingId!==l.id)return;
      if(event.target.name==='ownerShareTo'){ownerShare.recipient=event.target.value;updateOwnerShareLink(l,host);}
      if(event.target.name==='ownerShareVariation'&&ownerVariations.some(([key])=>key===event.target.value))refreshOwnerShare(l,host,event.target.value);
      return;
    }
    if(event.target.matches('#osEditor [name=outcome]')&&editor?.followupRunId&&['No answer','Left voicemail','Wrong / disconnected'].includes(event.target.value)){
      const follow=event.target.form.elements.callTaskTitle?.closest('details');if(follow)follow.open=true;
    }
    if(event.target.matches('#osEditor [data-offer-range],#osEditor [name=offer]')){
      syncOfferSlider(event.target.form,event.target.matches('[data-offer-range]'));saveEditorDraft();
    }
    if(event.target.matches('#osEditor[data-kind="task"] [name=relatedBuyerId]')){
      const kind=event.target.form.elements.kind;
      if(event.target.value&&kind.value==='Campaign')kind.value='Buyer';
      saveEditorDraft();
    }
    if(event.target.matches('#osEditor :is([name=referralPayable],[name=referralKind])')){updateReferralFields(event.target.form);saveEditorDraft();}
    if(event.target.matches('#osEditor [name=nextMoveAction]')){updateNextMoveDate(event.target.form);saveEditorDraft();}
    if(event.target.id==='osProgressStage'){updateProgressFields();saveEditorDraft();}
    else if(event.target.matches('#osEditor [name=stage],#osEditor [name=exchangeDate],#osEditor [name=settlementPeriod],#osEditor [name=settlementDate]')){updateSettlementFields(event.target.form,event.target.name==='settlementPeriod');saveEditorDraft();}
    if(event.target.name==='leadUid'&&editor?.kind==='listing'&&!editor.base){
      const rows=root().querySelectorAll('.os-split-row');if(rows.length===1){const select=rows[0].querySelector('select'),percent=rows[0].querySelector('input');if(select.value===editor.autoSplitUid&&Number(percent.value)===100)select.value=event.target.value;}editor.autoSplitUid=event.target.value;saveEditorDraft();
    }
    const filter=event.target.dataset.osFilter;if(filter){if(filter==='stage')stage=event.target.value;if(filter==='mine'){mine=event.target.value==='mine';if(document.activeElement?.id==='osSearch')document.activeElement.blur();}if(filter==='period')period=event.target.value;if(filter==='chase')chaseDue=event.target.value==='due';savePlace();render();}
    if(event.target.matches('[data-os-contact]')){const p=env.contacts().find(p=>p.id===event.target.value),form=root()?.querySelector('#osEditor');if(p&&form){const listing=editor.kind==='listing';form.elements.namedItem(listing?'vendorName':'name').value=p.name;form.elements.namedItem(listing?'vendorPhone':'phone').value=env.phone(p);if(listing&&!editor.base){form.elements.namedItem('address').value=p.address||'';form.elements.namedItem('suburb').value=p.suburb||'';}}saveEditorDraft();}
  });
  window.addEventListener('offline',()=>{
    if(context?.mode==='team'){stream++;unsubscribe?.();unsubscribe=null;verifiedCampaigns=false;accessChanged()}
  });
  window.addEventListener('online',()=>{
    resetRetry();message='';syncContext();
    if(context?.mode==='team'&&!unsubscribe&&!storageOpening)subscribeCampaigns(env.context(),context.scope,generation);
    flush();render();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(editor)saveEditorDraft()}else{syncContext();flush();renderSchedule();}});
  async function linkVisitor(source,id,canReturn=()=>true){
    if(!context||context.uid!==source.uid||context.scope!==source.scope)throw Error('Workspace changed');
    const listing=byId(source.listingId), buyer=listing?.buyers.find(item=>item.id===source.buyerId);
    if(!buyer||buyer.contactId&&buyer.contactId!==id||listing.buyers.some(item=>item.id!==buyer.id&&item.contactOwnerUid===context.uid&&item.contactId===id))throw Error('Contact link needs review');
    if(!buyer.contactId&&!await enqueue(listing,{...listing,buyers:listing.buyers.map(item=>item.id===buyer.id?{...item,contactId:id,contactOwnerUid:context.uid}:item)}))return false;
    if(canReturn()){open('listings',listing.id);detailTab='buyers';savePlace();render();}return true;
  }
  function contactEntryMarkup(id){
    const p=env.contacts().find(p=>p.id===id);if(!p)return button('‹ Campaigns','back');
    const linked=visible().filter(l=>!l.archived&&ownersFor(l).some(o=>o.contactId===id&&o.contactOwnerUid===context.uid));
    return button('‹ Campaigns','back')+`<section class="os-section"><h3>${esc(p.name)}</h3><p>Choose a property or open an existing campaign.</p><div class="os-contact-campaigns">${linked.map(l=>button(l.address,'open',l.id)).join('')}</div>${button('Create campaign','create-from-contact',id)}<label>Find an existing campaign<input type="search" data-link-campaign-contact="${esc(id)}" placeholder="Search property address"></label><div id="osLinkCampaignResults" class="os-lookup-results"></div></section>`;
  }
  function scheduleDate(){const date=env.viewDate?.();return validDate(date)?date:env.today();}
  function outreachRecipient({listingId,buyerId,ownerId,runId}){
    if(!context||!same(generation)||practice||denied||!env.teamAvailable()||context.mode==='team'&&!verifiedCampaigns)return null;
    const l=byId(listingId);if(!l||l.archived||l.importDraft)return null;
    const p=buyerId?l.buyers.find(b=>b.id===buyerId):ownersFor(l).find(o=>o.id===ownerId);
    if(!p||runId&&followupRuns.get(l.id)?.id!==runId)return null;
    return {name:p.name,phone:p.phone,person:p.contactOwnerUid===context.uid?p.contactId||'':'',doNotSms:p.doNotSms,doNotContact:p.doNotContact,restricted:context.mode==='team',team:context.mode==='team'?context.scope:'',revision:l.revision,address:l.address};
  }
  function priorityActions(){
    if(!context||!ready||!same(generation)||practice||denied||!env.teamAvailable()||context.mode==='team'&&!verifiedCampaigns)return [];
    const today=env.today(),uid=context.uid,excludedIds=new Set(env.excludedContacts()),blocked=new Set(outbox.filter(o=>o.state==='blocked').map(o=>o.listingId));
    const all=visible().filter(l=>!l.archived&&!l.importDraft&&!blocked.has(l.id)&&!['Lost','Withdrawn','Settled'].includes(l.stage));
    const rows=actionQueue(all,{uid,mine:true,date:today}).map(({listing:l,task:t})=>({
      id:['task',l.id,t.id],title:t.title,why:l.address+' · Assigned to you',due:t.dueDate,rank:t.dueDate<today?1:3,
      open:()=>{open('listings',l.id);showEditor('task',byId(l.id),t.id)}
    }));
    for(const l of all){
      if(l.leadUid!==uid)continue;
      const plan=campaignPlan(l,targetsFor(l),today);
      if(validDate(plan.dates.launch)&&plan.dates.launch<=new Date(Date.parse(today+'T12:00:00Z')+7*86400000).toISOString().slice(0,10)){
        const missing=plan.blockers.filter(r=>!r.task);
        if(missing.length)rows.push({id:['launch',l.id,plan.dates.launch],title:l.address,why:(plan.missed?'Launch target missed · ':'')+(missing.some(r=>r.key==='contract')?'NSW contract readiness unconfirmed':missing[0].title),due:plan.dates.launch,rank:1,open:()=>{open('listings',l.id);reviewPlan(l)}});
      }
      const move=campaignNextMove(l,{uid,today,excludedIds});
      for(const item of runQueue(l)){
        if(item.taskId)continue;
        const b=l.buyers.find(x=>x.id===item.buyerId);if(!b||b.doNotContact)continue;
        const visits=new Set([b.inspectedDate,...(b.openHomeVisits||[]).map(v=>v.date)].filter(d=>validDate(d)&&d<=today));
        const signal=move?.buyer.id===b.id&&move.evidence||((b.madeOffer||b.offer>0)?'Offer recorded':b.contractTaken?'Contract taken':b.status==='Contract requested'?'Contract requested':'');
        rows.push({id:['inspection',l.id,b.id,item.date],title:b.name,why:[l.address,signal,visits.size>1?'Repeat inspections':'Inspected '+item.date,'No follow-up recorded'].filter(Boolean).join(' · '),rank:signal?3:visits.size>1?4:6,
          open:()=>{open('listings',l.id,()=>{detailTab='buyers'});focusNextMoveBuyer(b.id)}});
      }
    }
    // Enrich the same task / inspection / launch identity. Explicit task completion
    // stays independent of the agent's private message receipt.
    if(env.playIndex){
      const positions=new Map(rows.map((r,i)=>[JSON.stringify(r.id),i]));
      let index;
      try{index=env.playIndex(playTeam())}catch{return rows}
      const eligible=visible().filter(l=>playAllowed(l)&&!blocked.has(l.id)&&!outbox.some(o=>o.listingId===l.id));
      for(const l of eligible){
        const plan=campaignPlan(l,targetsFor(l),today),queue=runQueue(l);
        const buyerSteps=new Map(queue.map(q=>[q.buyerId,q]));
        const next=campaignNextMove(l,{uid,today,excludedIds});
        let urgent=null;
        const messages=playRows(l,plan,queue);
        for(const prior of index.pending)if(prior.listingId===l.id&&!messages.some(m=>m.key===prior.play)){
          rows.push({id:['review',l.id,prior.id],title:'Review earlier handoff',why:l.address+' · '+prior.title+' · You',rank:1,open:()=>env.playReview(prior.id)});
        }
        for(const r of messages){
          let receipt;
          try{receipt=index(r.key)}catch{continue}
          const pending=receipt?.pending,visit=buyerSteps.get(r.buyerId);
          let id=r.taskId?['task',l.id,r.taskId]:visit?['inspection',l.id,r.buyerId,visit.date]:['update',l.id,r.key];
          if(['contract','delay'].includes(r.code)&&!r.taskId&&positions.has(JSON.stringify(['launch',l.id,plan.dates.launch])))id=['launch',l.id,plan.dates.launch];
          const pos=positions.get(JSON.stringify(id)),base=rows[pos];
          if(receipt?.state==='confirmed'){
            if(base&&id[0]==='inspection')rows[pos]=null;
            continue;
          }
          if(!pending&&(!r.priority||r.due&&r.due>today||!base&&r.taskId&&l.tasks.some(t=>t.id===r.taskId&&t.status==='done')&&r.code!=='invoice'))continue;
          if(!pending&&!base&&r.due&&r.due<addDays(today,-7)&&['live','settled','exchange','after'].includes(r.code))continue;
          if(!pending&&r.buyerId&&!base)continue;
          if(!pending&&base&&base.play)continue;
          const evidence=r.buyerId&&next?.buyer?.id===r.buyerId?next.evidence:'';
          const rank=pending?1:base?.rank??(r.code==='offer'||r.code==='delay'||r.code==='contract'&&r.due&&r.due<=today?1:r.block?2:4);
          const item={id,play:true,title:pending?'Review outcome · '+r.title:base?.title||r.title,
            why:[base?.why||l.address,base&&r.title,evidence&&!base?evidence:'',r.block||r.reason,r.owner===uid?'You':name(r.owner)].filter(Boolean).join(' · '),
            due:base?.due||r.due||'',rank,open:()=>{open('listings',l.id);showPlaybook(l.id,r.key)}};
          if(base)rows[pos]=item;
          else if(pending)rows.push(item);
          else if(!urgent||item.rank<urgent.rank||item.rank===urgent.rank&&(item.due||'9999')<(urgent.due||'9999'))urgent=item;
        }
        if(urgent)rows.push(urgent);
      }
    }
    return rows.filter(Boolean);

  }
  return {accessChanged,priorityActions,outreachRecipient,refreshInspectionRows,highlightInspectionBooking,offerWalkthrough:startWalkthrough,openScheduledTasks(){const scroll=document.getElementById('scheduleView')?.scrollTop||0,date=scheduleDate();open('chase','',()=>{returnToday=true;todayScroll=scroll;todayDate=date;mine=!todayTeam;chaseDue=true;});},scheduleWorkload,vendorLogOptions,saveContactCallCampaigns,propertyHistory,linkVisitor,returnFromRunBuyer,syncContext,stop,open,visit,leaving,restore,renderSchedule,render,fromContact(id){
    open('listings');if(!context){env.toast('Choose Solo or a team in Profile first.');return}
    if(!env.contacts().some(p=>p.id===id))return;
    contactEntryId=id;render();
  }};
}
