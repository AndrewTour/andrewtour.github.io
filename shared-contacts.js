// AGNT shared contacts 3.0.0-rc.5. The emulator is separate from the Main feature and can never select production.
export const sharedEmulator=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('shared-contact-pilot')==='1';
export const PILOT_PROJECT='demo-agnt-shared';
export const sharedContactsEnabled=sharedEmulator||location.hostname==='andrewtour.github.io';
const projectOK=db=>Boolean(db?.app?.options?.projectId)&&(sharedEmulator?db.app.options.projectId===PILOT_PROJECT:db.app.options.projectId!==PILOT_PROJECT);
export const SHARED_FIELDS=Object.freeze({name:120,phone:50,email:180,address:240,suburb:100,stage:80,temperature:20});
const idOK=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
export function sharedProfile(person={}){
  const profile=Object.fromEntries(Object.entries(SHARED_FIELDS).map(([key,max])=>[key,String(person[key]??'').trim().slice(0,max)]));
  if(!['Cold','Warm','Hot'].includes(profile.temperature))profile.temperature='Cold';
  return profile;
}
export function sharedPhoneKey(raw){
  const numbers=String(raw||'').split(/[|;,/·\n]+/).map(value=>value.replace(/\D/g,''));
  const mobile=numbers.find(value=>/^(04\d{8}|614\d{8})$/.test(value));
  return mobile?.replace(/^61/,'0')||'';
}
const sameEpoch=(a,b)=>a&&b&&a.seconds===b.seconds&&a.nanoseconds===b.nanoseconds;
export const grantStamp=value=>Number.isInteger(value?.seconds)?value.seconds+':'+value.nanoseconds:'';
const sameGrant=(a,b)=>a?.uid===b?.uid&&sameEpoch(a?.joinedAt,b?.joinedAt);
const grantsEqual=(a,b)=>a?.length===b?.length&&a.every((g,i)=>sameGrant(g,b[i]));
export function createSharedContacts(sdk,context,notify=()=>{}){
  let generation=0,stamp='',stops=[],lease,retry,records=new Map(),ready=false,memberToken=null;
  const check=()=>{const c=context();return sharedContactsEnabled&&projectOK(c.db)&&idOK(c.uid)&&idOK(c.teamId)&&navigator.onLine&&!document.hidden?c:null;};
  const active=(g,c)=>{const n=check();return g===generation&&n?.db===c.db&&n.uid===c.uid&&n.teamId===c.teamId;};
  const indexRef=(c,id)=>sdk.doc(c.db,'sharedContactOwners',c.uid,'links',id);
  const contactRef=(c,key)=>sdk.doc(c.db,'teams',c.teamId,'sharedContactsV2',key);
  const memberRef=(c,uid=c.uid)=>sdk.doc(c.db,'teams',c.teamId,'members',uid);
  function stop({notifyUI=true}={}){
    generation++;stamp='';clearTimeout(lease);clearTimeout(retry);stops.splice(0).forEach(off=>off());ready=false;memberToken=null;records.clear();if(notifyUI)notify();
  }
  function sync(){
    const c=check();if(!c){if(stamp)stop();return;}
    const key=c.uid+'|'+c.teamId;if(stamp===key)return;
    stop();stamp=key;const g=generation;
    const state={owner:null,guest:null};let epochInitialising=false;
    const invalid=(err)=>{if(active(g,c)){
      stop();
      if(err&&!['permission-denied','unauthenticated'].includes(err.code))retry=setTimeout(sync,1800);
    }};
    const emit=()=>{
      const prevReady=ready;ready=Boolean(memberToken&&state.owner&&state.guest);
      records=ready?new Map([...state.owner,...state.guest]):new Map();
      if(ready||prevReady)notify();
    };
    const listen=(source,query)=>{
      let accepted=new Map();
      const off=sdk.onSnapshot(query,{includeMetadataChanges:true},snap=>{
        if(!active(g,c))return;
        if(snap.metadata.fromCache){state[source]=null;emit();return;}
        const next=new Map();
        for(const d of snap.docs){
          if(d.metadata.hasPendingWrites){if(accepted.has(d.id))next.set(d.id,accepted.get(d.id));continue;}
          const row=d.data(),grants=row.readerMemberships||[];
          if(idOK(row.ownerUid)&&idOK(row.originalId)&&d.id===row.ownerUid+'~'+row.originalId&&(row.ownerUid===c.uid||grants.some(grant=>sameGrant(grant,memberToken)))){
            next.set(d.id,{key:d.id,ownerUid:row.ownerUid,originalId:row.originalId,grants:[...grants],readerUids:[row.ownerUid,...grants.map(grant=>grant.uid)],profile:sharedProfile(row.profile)});
          }
        }
        accepted=next;state[source]=next;emit();
      },invalid);
      stops.push(off);
    };
    const applyMembership=snap=>{
      if(!active(g,c))return;
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites){
        if(memberToken)invalid({code:'unavailable'});
        return;
      }
      if(!snap.exists()){invalid();return;}
      if(!grantStamp(snap.data().joinedAt)){
        if(epochInitialising)return;
        epochInitialising=true;
        const target=memberRef(c);
        void sdk.runTransaction(c.db,async tx=>{
          const latest=await tx.get(target);
          if(!active(g,c)||!latest.exists())throw Error('Membership changed.');
          if(!grantStamp(latest.data().joinedAt))tx.update(target,{joinedAt:sdk.serverTimestamp()});
        }).then(()=>{epochInitialising=false;},invalid);
        return;
      }
      const next={uid:c.uid,joinedAt:snap.data().joinedAt};
      if(memberToken&&!sameGrant(next,memberToken)){stop();sync();return;}
      if(memberToken)return;
      memberToken=next;
      const col=sdk.collection(c.db,'teams',c.teamId,'sharedContactsV2');
      listen('owner',sdk.query(col,sdk.where('ownerUid','==',c.uid)));
      listen('guest',sdk.query(col,sdk.where('readerMemberships','array-contains',memberToken)));
    };
    stops.push(sdk.onSnapshot(memberRef(c),{includeMetadataChanges:true},applyMembership,invalid));
    const reverify=async()=>{
      if(!active(g,c))return;
      lease=setTimeout(()=>{if(active(g,c))invalid({code:'deadline-exceeded'});},10000);
      try{
        const member=await sdk.getDocFromServer(memberRef(c));
        if(!active(g,c))return;
        clearTimeout(lease);applyMembership(member);
        if(active(g,c))lease=setTimeout(reverify,20000);
      }catch(err){invalid(err);}
    };
    void reverify();
  }
  function session(){
    const c=check(),g=generation;
    if(!c||!ready)throw Error('Shared contacts require a verified team connection.');
    return {...c,check:()=>{if(!active(g,c)||!ready)throw Error('Team access changed. Reopen the contact.');}};
  }
  async function grant(originalId,person,recipients,members,expected,selection=Object.create(null),capture=null){
    const c=session();if(!idOK(originalId))throw Error('This contact ID needs review.');
    const readers=[...new Set(recipients.filter(other=>other!==c.uid))];
    if(readers.length>6||readers.some(id=>!idOK(id)||!members.includes(id)))throw Error('Choose up to six current teammates.');
    const key=c.uid+'~'+originalId,ref=contactRef(c,key);
    const receipt=capture?sdk.doc(c.db,'agentContactActivity',c.uid,'captures',originalId):null;
    if(capture&&!/^\d{4}-\d{2}-\d{2}$/.test(capture.date))throw Error('This capture date needs review.');
    return sdk.runTransaction(c.db,async tx=>{
      c.check();const [snap,index,previous,...membership]=await Promise.all([tx.get(ref),tx.get(indexRef(c,originalId)),receipt?tx.get(receipt):null,...readers.map(id=>tx.get(memberRef(c,id)))]);c.check();
      if(index.exists()&&index.data().teamId!==c.teamId)throw Error('This contact already has a shared profile in another workspace.');
      const grants=membership.map((m,i)=>{
        const joinedAt=m.data()?.joinedAt;
        if(!grantStamp(joinedAt)||selection[readers[i]]!==grantStamp(joinedAt))throw Error('Team membership changed. Reopen sharing and select the teammate again.');
        return {uid:readers[i],joinedAt};
      });
      if(!snap.exists()){
        const profile=sharedProfile(person);if(!profile.name)throw Error('Add a contact name first.');
        if(!grants.length)throw Error('Choose a teammate before sharing.');
        tx.set(ref,{ownerUid:c.uid,originalId,readerMemberships:grants,profile,createdAt:sdk.serverTimestamp(),updatedAt:sdk.serverTimestamp()});
        if(!index.exists())tx.set(indexRef(c,originalId),{teamId:c.teamId,originalId});
        if(receipt){
          tx.set(receipt,{teamId:c.teamId,date:capture.date,source:capture.source,createdAt:sdk.serverTimestamp()});
          const entry=(kind,note,followUpDate)=>tx.set(sdk.doc(c.db,'agentContactActivity',c.uid,'entries','capture-'+kind+'-'+originalId),{teamId:c.teamId,contactKey:key,kind,outcome:'',note,followUpDate,date:capture.date,createdAt:sdk.serverTimestamp()});
          if(capture.note)entry('note',capture.note,'');
          if(capture.followUpDate)entry('followup','',capture.followUpDate);
        }
      }else{
        if(capture){
          if(previous.exists()&&previous.data().teamId===c.teamId&&previous.data().source===capture.source&&Object.entries(sharedProfile(person)).every(([field,val])=>val===sharedProfile(snap.data().profile)[field]))return key;
          throw Error('A contact was already saved with this draft. Reopen it before editing.');
        }
        const prior=snap.data().readerMemberships;
        if(grantsEqual(prior,grants))return key;
        if(!grantsEqual(expected,prior))throw Error('Access changed on another device. Reopen sharing before saving.');
        tx.update(ref,{readerMemberships:grants,updatedAt:sdk.serverTimestamp()});
      }
      return key;
    });
  }
  async function dismiss(key){
    const c=session(),ref=contactRef(c,key),who=memberToken;
    return sdk.runTransaction(c.db,async tx=>{
      c.check();const snap=await tx.get(ref);c.check();
      const row=snap.data();if(!row||row.ownerUid===c.uid||!row.readerMemberships.some(token=>sameGrant(token,who)))throw Error('This shared contact is no longer available.');
      tx.update(ref,{readerMemberships:row.readerMemberships.filter(token=>!sameGrant(token,who)),updatedAt:sdk.serverTimestamp()});
    });
  }
  async function update(key,base,values){
    const c=session(),shown=records.get(key);if(!shown)throw Error('Contact is no longer available.');
    const next=sharedProfile(values),dirty=Object.keys(SHARED_FIELDS).filter(k=>next[k]!==base[k]);
    if(!next.name)throw Error('A name is required.');
    if(!dirty.length)return;
    const ref=contactRef(c,key);
    return sdk.runTransaction(c.db,async tx=>{
      c.check();const snap=await tx.get(ref);c.check();if(!snap.exists())throw Error('Contact is no longer available.');
      const profile=sharedProfile(snap.data().profile);
      if(dirty.some(key=>profile[key]!==base[key]&&profile[key]!==next[key]))throw Error('Another agent edited the same field. Reopen the shared profile before trying again.');
      const fields=Object.fromEntries(dirty.map(k=>['profile.'+k,next[k]]));
      tx.update(ref,{...fields,updatedAt:sdk.serverTimestamp()});
    });
  }
  async function ownedDirectory(){
    const c=context(),g=generation;
    const valid=()=>sharedContactsEnabled&&idOK(c.uid)&&projectOK(c.db)&&context().uid===c.uid&&context().db===c.db&&g===generation&&navigator.onLine&&!document.hidden;
    if(!valid())throw Error('Connect to recover your shared contacts.');
    const index=await sdk.getDocsFromServer(sdk.collection(c.db,'sharedContactOwners',c.uid,'links'));
    if(!valid())throw Error('Account changed.');
    return index.docs.map(d=>d.data()).filter(row=>idOK(row.originalId)&&idOK(row.teamId)&&row.teamId!==c.teamId);
  }
  async function recoverOwned(id,{revoke=false}={}){
    const c=context(),g=generation;
    const valid=()=>sharedContactsEnabled&&idOK(id)&&idOK(c.uid)&&projectOK(c.db)&&context().uid===c.uid&&context().db===c.db&&g===generation&&navigator.onLine&&!document.hidden;
    if(!valid())throw Error('Reopen this contact on a verified connection.');
    const index=await sdk.getDocFromServer(indexRef(c,id));if(!valid()||!index.exists())return null;
    const teamId=index.data().teamId;if(!idOK(teamId))return null;
    const target=contactRef({...c,teamId},c.uid+'~'+id);
    if(revoke){
      await sdk.runTransaction(c.db,async tx=>{
        const snap=await tx.get(target);
        if(!valid()||!snap.exists()||snap.data().ownerUid!==c.uid)throw Error('Owner could not be verified.');
        if(snap.data().readerMemberships.length)tx.update(target,{readerMemberships:[],updatedAt:sdk.serverTimestamp()});
      });
      if(!valid())return null;
    }
    const snap=await sdk.getDocFromServer(target);
    if(!valid()||!snap.exists()||snap.data().ownerUid!==c.uid)return null;
    return {teamId,activeGrants:snap.data().readerMemberships.length,profile:sharedProfile(snap.data().profile)};
  }
  return {sync,stop,grant,dismiss,update,recoverOwned,ownedDirectory,list:()=>check()&&ready?[...records.values()]:[],get:key=>check()&&ready?records.get(key):null,ready:()=>Boolean(check()&&ready)};
}
