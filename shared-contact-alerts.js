// AGNT shared contact alerts 2.31.4. Recipients store read receipts in their own account.
export function createSharedContactAlerts(sdk,context,changed=()=>{}){
  let scoped=null,stopListening=null,reads=null,pending=new Map(),confirmed=new Set();
  const same=(a,b)=>Boolean(a&&b&&a.uid===b.uid&&a.teamId===b.teamId&&a.db===b.db);
  const key=(c,row)=>c.teamId+'!'+row.key;
  function stop(){
    if(!scoped)return;
    const off=stopListening;scoped=null;stopListening=null;reads=null;pending.clear();confirmed.clear();off?.();changed();
  }
  function sync(){
    const c=context();
    if(!c){stop();return;}
    if(same(c,scoped))return;
    stop();
    scoped=c;
    const ref=sdk.collection(c.db,'users',c.uid,'sharedContactAlertReads');
    stopListening=sdk.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
      if(scoped!==c||!same(context(),c))return;
      if(snap.metadata.fromCache)return;
      reads=new Set(snap.docs.filter(doc=>!doc.metadata.hasPendingWrites&&doc.data().read===true).map(doc=>doc.id));
      changed();
    },()=>{if(scoped===c){reads=null;changed();}});
  }
  function list(rows){
    const c=context();
    if(!reads||!same(c,scoped))return [];
    return rows.filter(row=>row.ownerUid!==c.uid&&!reads.has(key(c,row))&&!confirmed.has(key(c,row))&&!pending.has(key(c,row)));
  }
  async function markRead(row){
    const c=scoped;
    if(!c||!same(context(),c)||row.ownerUid===c.uid)return;
    const id=key(c,row),action={};
    if(reads?.has(id)||confirmed.has(id)||pending.has(id))return;
    pending.set(id,action);changed();
    try{
      await sdk.setDoc(sdk.doc(c.db,'users',c.uid,'sharedContactAlertReads',id),{read:true});
      if(scoped===c)confirmed.add(id);
    }finally{
      if(scoped===c&&pending.get(id)===action){pending.delete(id);changed();}
    }
  }
  return {sync,stop,list,markRead};
}
