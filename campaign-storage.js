// AGNT Campaign storage 2.30.39
// Per-account/workspace rows. Firestore remains the cloud source of truth.
const databaseName='agnt-campaign-cache-v2';
const stores=['workspace','drafts','campaigns','outbox','migration'];
let opening=null;
function database(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    const request=indexedDB.open(databaseName,1);let blocked=false;
    request.onupgradeneeded=()=>{
      const db=request.result;
      for(const name of stores){
        const scoped=name==='campaigns'||name==='outbox';
        const store=db.createObjectStore(name,{keyPath:scoped?['scope','id']:'scope'});
        if(scoped)store.createIndex('scope','scope');
        if(name==='outbox')store.createIndex('listing',['scope','listingId']);
      }
    };
    request.onblocked=()=>{blocked=true;reject(Error('Campaign storage is open in another tab. Close older AGNT tabs and retry.'));};
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      db.onversionchange=()=>{db.close();opening=null;};
      db.onclose=()=>{opening=null;};
      resolve(db);
    };
  }).catch(error=>{opening=null;throw error;});
  return opening;
}
function transaction(db,names,mode,job){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(names,mode);
    let result,customError;
    const abort=error=>{customError=error;tx.abort();};
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(customError||tx.error||Error('Campaign storage write was interrupted.'));
    // Keep native error bubbling: an individual request must abort the whole write.
    try{job(name=>tx.objectStore(name),value=>{result=value;},abort);}
    catch(error){abort(error);}
  });
}
const byScope=(store,scope)=>store.index('scope').getAll(scope);
function load(db,scope){
  return transaction(db,stores,'readonly',(get,set)=>{
    const view=get('workspace').get(scope),draft=get('drafts').get(scope);
    const records=byScope(get('campaigns'),scope),outbox=byScope(get('outbox'),scope);
    // Requests run in this order; all four results are ready at the last callback.
    outbox.onsuccess=()=>set({
      view:view.result?.value??null,
      draft:draft.result?.value??null,
      records:records.result.map(row=>row.value),
      outbox:outbox.result.sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)).map(row=>row.value),
    });
  });
}
function insertLegacy(db,scope,legacy,raw){
  return transaction(db,stores,'readwrite',(get,set,abort)=>{
    const workspace=get('workspace'),existing=workspace.get(scope);
    existing.onsuccess=()=>{
      if(existing.result)return set(false);
      try{
        const {records=[],outbox=[],viewDraft=null,...view}=legacy;
        if(!Array.isArray(records)||!Array.isArray(outbox)||records.some(row=>!row?.id)||outbox.some(row=>!row?.id||!row?.listingId))throw Error('Legacy campaign cache could not be read safely.');
        workspace.put({scope,value:view});
        if(viewDraft)get('drafts').put({scope,value:viewDraft});
        for(const value of records){
        const store=get('campaigns'),request=store.get([scope,value.id]);
        request.onsuccess=()=>{if((Number(request.result?.value?.revision)||0)<=(Number(value.revision)||0))store.put({scope,id:value.id,value});};
      }
        outbox.forEach((value,order)=>get('outbox').put({scope,id:value.id,listingId:value.listingId,order,value}));
        if(raw!==null)get('migration').put({scope,raw});
        set(true);
      }catch(error){abort(error);}
    };
  });
}
export async function openCampaignStorage(scope,{onMigration}={}){
  const db=await database();
  let snapshot=await load(db,scope);
  if(!snapshot.view){
    const raw=localStorage.getItem(scope);
    if(raw!==null)onMigration?.();
    const legacy=raw===null?{}:JSON.parse(raw);
    if(!legacy||Array.isArray(legacy)||typeof legacy!=='object')throw Error('Legacy campaign cache could not be read safely.');
    await insertLegacy(db,scope,legacy,raw);
    snapshot=await load(db,scope);
  }
  // An interrupted cleanup is retried only against a durable, exact backup.
  // Mark a verified readback before deletion so later writes cannot prevent retry.
  try{
    const raw=localStorage.getItem(scope);
    if(raw!==null&&snapshot.view){
      const verified=await transaction(db,['migration'],'readwrite',(get,set)=>{
        const store=get('migration'),request=store.get(scope);
        request.onsuccess=()=>{
          const backup=request.result;
          if(backup?.raw!==raw)return set(false);
          if(backup.verified)return set(true);
          try{
            const {records=[],outbox=[],viewDraft,...view}=JSON.parse(raw);
            const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
            const exact=(a,b)=>{const ids=new Map(b.map(row=>[row.id,row]));return Array.isArray(a)&&a.length===b.length&&a.every(row=>same(row,ids.get(row.id)));};
            if(!same(view,snapshot.view)||!exact(records,snapshot.records)||!exact(outbox,snapshot.outbox)||!same(viewDraft??null,snapshot.draft))return set(false);
            store.put({...backup,verified:true});set(true);
          }catch{set(false);}
        };
      });
      if(verified&&localStorage.getItem(scope)===raw)localStorage.removeItem(scope);
    }
  }catch{/* The durable workspace remains usable if cleanup is unavailable. */}
  const modify=async ({view,draft,records=[],removeRecords=[],operations=[],removeOperations=[]})=>{
    const names=[];
    if(view!==undefined)names.push('workspace');
    if(draft!==undefined)names.push('drafts');
    if(records.length||removeRecords.length)names.push('campaigns');
    if(operations.length||removeOperations.length)names.push('outbox');
    if(!names.length)return;
    await transaction(db,names,'readwrite',get=>{
      if(view!==undefined)get('workspace').put({scope,value:view});
      if(draft!==undefined)draft?get('drafts').put({scope,value:draft}):get('drafts').delete(scope);
      for(const id of removeRecords)get('campaigns').delete([scope,id]);
      for(const value of records){
        const store=get('campaigns'),request=store.get([scope,value.id]);
        request.onsuccess=()=>{if((Number(request.result?.value?.revision)||0)<=(Number(value.revision)||0))store.put({scope,id:value.id,value});};
      }
      for(const id of removeOperations)get('outbox').delete([scope,id]);
      for(const value of operations){
        const store=get('outbox'),request=store.get([scope,value.id]);
        request.onsuccess=()=>{if(request.result)store.put({...request.result,value});};
      }
    });
  };
  const append=value=>transaction(db,['outbox','campaigns'],'readwrite',(get,set,abort)=>{
    const store=get('outbox'),listing=value.listingId;
    const record=get('campaigns').get([scope,listing]);
    const request=store.index('listing').getAll([scope,listing]);
    request.onsuccess=()=>{
      const pending=request.result;
      const revision=Math.max(Number(record.result?.value?.revision)||0,...pending.map(row=>Number(row.value.record?.revision)||0));
      if(pending.some(row=>row.value.state==='blocked')||revision>value.expectedRevision){
        const error=Error('This campaign changed in another tab. Reopen it before saving.');
        error.code='os/conflict';abort(error);return;
      }
      const order=Math.max(Date.now()*1000,...pending.map(row=>row.order+1));
      try{store.add({scope,id:value.id,listingId:listing,order,value});set(value);}catch(error){abort(error);}
    };
  });
  const resolveFailure=(listingId,operationId,error)=>transaction(db,['campaigns','outbox'],'readwrite',(get,set)=>{
    const store=get('outbox'),receipt=get('campaigns').get([scope,listingId]);
    const request=store.index('listing').getAll([scope,listingId]);
    request.onsuccess=()=>{
      const pending=request.result.sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
      const blocked=pending.some(row=>row.id===operationId);
      // If another tab retired the operation, do not recreate or block it.
      const operations=pending.map(row=>{
        if(!blocked)return row.value;
        const value={...row.value,state:'blocked',error};
        store.put({...row,value});return value;
      });
      set({record:receipt.result?.value,operations});
    };
  });
  return {snapshot,modify,append,resolveFailure};
}
