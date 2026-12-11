// AGNT private contact activity 2.31.7. Private to the acting agent. No data is written back into the team contact.
const dateValid=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date);
export const PRIVATE_CALL_OUTCOMES=Object.freeze(['Connected','Left voicemail','No answer','Wrong / disconnected']);
export function createPrivateContactActivity(sdk,context,changed=()=>{}){
  let stamp='',serial=0,stopDays=null,stopFollowups=null,stopCaptures=null,days=new Map(),captures=new Map(),followups=new Map(),state='idle',captureState='idle';
  const session=()=>{
    const c=context();
    return c.enabled&&c.uid&&c.db&&navigator.onLine&&!document.hidden?c:null;
  };
  const key=c=>c.uid;
  const current=(c,token)=>{const n=session();return token===serial&&n?.db===c.db&&n.uid===c.uid;};
  const root=(c,group)=>sdk.collection(c.db,'agentContactActivity',c.uid,group);
  function stop(){
    serial++;stamp='';stopDays?.();stopFollowups?.();stopCaptures?.();stopDays=stopFollowups=stopCaptures=null;days.clear();captures.clear();followups.clear();state=captureState='idle';changed();
  }
  function sync(){
    const c=session();if(!c){if(stamp)stop();return;}
    if(stamp===key(c))return;
    stop();stamp=key(c);const token=serial;state=captureState='loading';
    stopDays=sdk.onSnapshot(root(c,'days'),{includeMetadataChanges:true},snap=>{
      if(!current(c,token))return;
      if(snap.metadata.fromCache){if(days.size){days.clear();changed();}return;}
      const next=new Map();
      for(const d of snap.docs){if(dateValid(d.id)&&!d.metadata.hasPendingWrites)next.set(d.id,d.data());else if(days.has(d.id))next.set(d.id,days.get(d.id));}
      const different=next.size!==days.size||[...next].some(([date,row])=>days.get(date)?.calls!==row.calls||days.get(date)?.connects!==row.connects);
      const first=state!=='ready';days=next;state='ready';if(different||first)changed(true);
    },()=>{if(current(c,token)){state='unavailable';days.clear();changed(true);}});
    stopCaptures=sdk.onSnapshot(root(c,'captures'),{includeMetadataChanges:true},snap=>{
      if(!current(c,token)||snap.metadata.fromCache)return;
      const next=new Map();
      for(const d of snap.docs){if(d.metadata.hasPendingWrites)continue;const date=d.data().date;if(dateValid(date))next.set(date,(next.get(date)||0)+1);}
      const different=next.size!==captures.size||[...next].some(([date,count])=>captures.get(date)!==count);
      const first=captureState!=='ready';captures=next;captureState='ready';if(different||first)changed(true);
    },()=>{if(current(c,token)){captures.clear();captureState='unavailable';changed(true);}});
    stopFollowups=sdk.onSnapshot(sdk.query(root(c,'entries'),sdk.where('kind','==','followup')),{includeMetadataChanges:true},snap=>{
      if(!current(c,token))return;
      const next=new Map();
      if(!snap.metadata.fromCache)for(const d of snap.docs){
        const row=d.data(),prev=next.get(row.contactKey);
        if(d.metadata.hasPendingWrites)continue;
        if(!prev||row.createdAt?.seconds>prev.createdAt?.seconds||row.createdAt?.seconds===prev.createdAt?.seconds&&row.createdAt?.nanoseconds>prev.createdAt?.nanoseconds)next.set(row.contactKey,row);
      }
      followups=next;changed();
    },()=>{if(current(c,token)){followups.clear();changed();}});
  }
  const metric=(date)=>session()?{...(state==='ready'?days.get(date):null),data:captures.get(date)||0}:null;
  const metricDates=()=>session()?[...new Set([...days.keys(),...captures.keys()])]:[];
  async function list(contactKey){
    const c=session(),token=serial;if(!c)throw Error('Connect to open your private history.');
    const snapshot=await sdk.getDocsFromServer(sdk.query(root(c,'entries'),sdk.where('contactKey','==',contactKey)));
    if(!current(c,token))throw Error('Account changed.');
    return snapshot.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)||(b.createdAt?.nanoseconds||0)-(a.createdAt?.nanoseconds||0));
  }
  async function append({id,teamId,contactKey,kind,outcome='',note='',followUpDate='',date}){
    const c=session(),token=serial;if(!c||!dateValid(date))throw Error('Connect before saving this activity.');
    if(kind==='call'&&!PRIVATE_CALL_OUTCOMES.includes(outcome))throw Error('Choose a call outcome.');
    note=String(note||'').trim().slice(0,2000);
    if(kind==='note'&&!note)throw Error('Enter a private note.');
    if(kind==='followup'&&followUpDate&&(!dateValid(followUpDate)||followUpDate<date))throw Error('Choose today or a future date.');
    const entry=sdk.doc(c.db,'agentContactActivity',c.uid,'entries',id);
    const day=sdk.doc(c.db,'agentContactActivity',c.uid,'days',date);
    return sdk.runTransaction(c.db,async tx=>{
      if(!current(c,token))throw Error('Account changed.');
      const [existing,prior]=await Promise.all([tx.get(entry),kind==='call'?tx.get(day):null]);
      if(!current(c,token))throw Error('Account changed.');
      if(existing.exists())return id;
      tx.set(entry,{teamId,contactKey,kind,outcome,note,followUpDate,date,createdAt:sdk.serverTimestamp()});
      if(kind==='call'){
        const counts=prior.data()||{};
        tx.set(day,{calls:(counts.calls||0)+1,connects:(counts.connects||0)+(outcome==='Connected'?1:0),lastOperation:id});
      }
      return id;
    });
  }
  return {sync,stop,metric,metricDates,canPublish:()=>Boolean(session()&&['ready','unavailable'].includes(state)&&['ready','unavailable'].includes(captureState)),append,list,nextFollowUp:key=>session()?followups.get(key)?.followUpDate||'':''};
}
