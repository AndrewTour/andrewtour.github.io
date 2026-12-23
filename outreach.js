// AGNT outreach 3.0.0-rc.5. A device handoff has no delivery semantics.
export function mobileKey(value){
  const s=String(value||'').replace(/[\s().-]/g,'');
  if(/^(?:\+?61|0)?4\d{8}$/.test(s))return '0'+s.slice(-9);
  return '';
}
export function phoneKey(value){
  const s=String(value||'').replace(/[\s().-]/g,'');
  return mobileKey(s)||(/^\+?61[2378]\d{8}$/.test(s)?'0'+s.slice(-9):/^(?:0[2378]\d{8}|\+[1-9]\d{7,14})$/.test(s)?s:'');
}
export function phoneKeys(person){
  return [...new Set(String(person?.phone||'').split(/[|;,/·\n]+/).map(phoneKey).filter(Boolean))];
}
export function phoneDirectory(people,blocked=new Set(),readPhone=p=>p.phone){
  const index=new Map();
  for(const p of people){
    const deny=blocked.has(p.id)||p.mergedProspectIds?.some(id=>blocked.has(id))||p.doNotContact===true||p.tags?.some(t=>/^(dnc|dnd|do not contact|do not call)$/i.test(t));
    for(const number of phoneKeys({phone:readPhone(p)})){
      const slot=index.get(number)||{ids:new Set(),blocked:false,noSms:false};
      slot.ids.add(p.id);slot.blocked||=Boolean(deny);slot.noSms||=p.doNotSms===true||p.tags?.some(t=>/^(no sms|do not sms|unsubscribed)$/i.test(t));
      index.set(number,slot);
    }
  }
  return index;
}
export const unresolved=row=>['prepared','launched','confirming'].includes(row.state);
export const counts=batch=>batch.rows.reduce((n,row)=>{n[row.state]=(n[row.state]||0)+1;if(unresolved(row))n.pending++;return n;},{confirmed:0,pending:0});
export const confirmedSms=row=>row?.type==='SMS'&&!/launch|draft|prepared|cancel|skip|failed|unconfirmed|not sent/i.test(row.outcome||'')&&/\bsent\b/i.test(row.outcome||'');
const states=['prepared','launched','confirming','confirmed','cancelled','failed','skipped'];
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=80;
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
export function createOutreachJournal({scope,storage=()=>localStorage,now=Date.now,uuid=token}){
  const requireScope=()=>{
    const c=scope();
    if(!c?.uid||c.uid==='local')throw Error('Sign in to review messages.');
    return c;
  };
  const key=c=>'da:'+c.uid+':outreach-v1';
  const same=c=>{const s=requireScope();return c.uid===s.uid&&c.epoch===s.epoch&&c.team===s.team};
  function read(c=requireScope()){
    if(!same(c))throw Error('Account changed. Reopen messages.');
    let list;
    try{list=JSON.parse(storage().getItem(key(c))||'[]')}catch{throw Error('Cannot read message history on this device. Check storage.')}
    if(!Array.isArray(list)||!list.every(b=>b&&b.uid===c.uid&&validId(b.id)&&Array.isArray(b.rows)&&b.rows.length&&b.rows.every(r=>r&&validId(r.id)&&states.includes(r.state))))throw Error('Message history needs recovery. No message was opened.');
    return list;
  }
  // Keep compact confirmed campaign receipts when the normal 40-batch window rolls over.
  const archiveKey=(c,team,play)=>key(c)+':play:'+JSON.stringify([team||'',play]);
  function playIndex(team){
    const c=requireScope(),records=new Map(),pending=[];
    for(const b of read(c)){
      if((b.team||'')!==(team||''))continue;
      for(const r of b.rows){
        if(!r.play||records.has(r.play))continue;
        if(unresolved(r))pending.push({id:b.id,listingId:r.listingId,title:b.title,play:r.play});
        records.set(r.play,{id:b.id,state:r.state,at:r.preparedAt||b.at,confirmedAt:r.confirmedAt,pending:unresolved(r)});
      }
    }
    const lookup=play=>{
      if(!same(c))throw Error('Account changed.');
      const cached=records.get(play);
      if(cached)return cached;
      const raw=storage().getItem(archiveKey(c,team,play));
      if(!raw)return null;
      const [at,confirmedAt]=JSON.parse(raw);
      if(!Number.isFinite(at)||!Number.isFinite(confirmedAt))throw Error('Campaign receipt unavailable.');
      return {state:'confirmed',at,confirmedAt};
    };
    lookup.pending=pending;return lookup;
  }
  function commit(c,list){
    if(!same(c))throw Error('Account changed. Reopen messages.');
    // Never evict an unresolved recipient to make room for another launch.
    let closed=0;
    const keep=list.filter(b=>b.rows.some(unresolved)||++closed<=40);
    try{
      const bytes=JSON.stringify(keep),store=storage();
      for(const b of list)if(!keep.includes(b))for(const r of b.rows){
        if(!r.play||r.state!=='confirmed')continue;
        const k=archiveKey(c,b.team,r.play),receipt=JSON.stringify([r.preparedAt||b.at,r.confirmedAt]);
        store.setItem(k,receipt);
        if(store.getItem(k)!==receipt)throw Error();
      }
      store.setItem(key(c),bytes);
      if(store.getItem(key(c))!==bytes)throw Error();
    }catch{throw Error('Could not save message status on this device. Check storage before continuing.')}
  }
  // Never queue a handoff behind another tab or a slow device checkpoint.
  async function exclusive(fn,wait=false){
    const c=requireScope(),locks=globalThis.navigator?.locks;
    if(!locks)return fn();
    return locks.request(key(c), {ifAvailable:!wait},lock=>{
      if(!lock)throw Error('Messages are busy in another window. Check history before retrying.');
      if(!same(c))throw Error('Account changed. Reopen messages.');
      return fn();
    });
  }
  function revision(){
    const head=read()[0];
    return head?.id||'';
  }
  function pending(){
    const rows=read().flatMap(b=>b.rows.filter(unresolved));
    return {rows,phones:new Set(rows.map(r=>r.number).filter(Boolean)),people:new Set(rows.map(r=>r.person).filter(Boolean))};
  }
  function prepare({source,title='',id=uuid(),rows,at=now(),eventId='',type='',audience=null,legacy='',team=''}){
    const c=requireScope(),all=read(c),refs=new Set(),conflicts=all.flatMap(b=>b.rows.filter(unresolved)),numbers=new Set(),people=new Set(),ids=new Set();
    if(all.some(b=>b.id===id))throw Error('Review the existing handoff first.');
    if(!validId(id)||!rows.length)throw Error('Check the message details.');
    for(const row of conflicts){if(row.ref)refs.add(row.ref);if(row.number)numbers.add(row.number);if(row.person)people.add(row.person)}
    const items=rows.map((r,i)=>{
      if(r.play){
        const prior=playIndex(team)(r.play);
        if(prior?.pending||prior?.state==='confirmed')throw Error('Already handed off. Check the existing campaign receipt.');
      }
      const next={...r,id:r.id||id+'-'+i.toString(36),state:'prepared'};
      if(!validId(next.id)||ids.has(next.id))throw Error('Review duplicate selections.');
      if(r.ref&&refs.has(r.ref)||r.number&&numbers.has(r.number)||r.person&&people.has(r.person))throw Error('Review the outstanding message for this recipient before another handoff.');
      if(r.ref)refs.add(r.ref);if(r.number)numbers.add(r.number);if(r.person)people.add(r.person);ids.add(next.id);
      return next;
    });
    const group={id,uid:c.uid,at,source,title,rows:items,eventId,type,audience,legacy,team};
    commit(c,[group,...all]);return group;
  }
  function update(c,id,change){
    const list=read(c),group=list.find(b=>b.id===id);
    if(!group)throw Error('Message record unavailable. Reopen review.');
    change(group);commit(c,list);return group;
  }
  function launched(id){
    return update(requireScope(),id,b=>{
      if(!b.rows.every(r=>r.state==='prepared'))throw Error('This handoff has already been requested.');
      b.launchedAt=now();for(const r of b.rows)r.state='launched';
    });
  }
  function failedCopy(id){
    return update(requireScope(),id,b=>{
      if(b.source!=='campaign-copy'||b.rows.length!==1||b.rows[0].state!=='launched')throw Error('Check the existing result.');
      b.rows[0].state='failed';
    });
  }
  const busy=new Set();
  function settle(id,choices,apply){
    return exclusive(()=>saveResults(id,choices,apply),true);
  }
  async function saveResults(id,choices,apply){
    const record=read().find(b=>b.id===id);
    if(record&&!record.rows.some(r=>r.state==='confirming'||unresolved(r)&&choices.has(r.id)))return null;
    const c=requireScope(),guard=JSON.stringify([c.uid,c.epoch,id]);
    if(busy.has(guard))return null;
    busy.add(guard);
    try{
      // The user's explicit decisions are a write-ahead log, even on quota failure
      // in the independent contact/diary checkpoint that follows.
      const b=update(c,id,group=>{
        for(const r of group.rows){
          if(!unresolved(r)||r.state==='confirming')continue;
          const action=choices.get(r.id);
          if(!action)continue;
          if(action==='sent'&&r.state==='launched'){r.state='confirming';r.confirmedAt=now()}
          else if(['skipped','cancelled','failed'].includes(action)){r.state=action;delete r.message;delete r.number}
          else throw Error('Check the selected outcome.');
        }
      });
      const awaiting=b.rows.filter(r=>r.state==='confirming');
      if(!awaiting.length)return b;
      await apply(b,awaiting,()=>same(c));
      return update(c,id,group=>{
        const accepted=new Map(awaiting.map(r=>[r.id,r]));
        for(const r of group.rows){
          if(r.state!=='confirming'||!accepted.has(r.id))continue;
          r.state='confirmed';r.acceptedAt=now();
          if(accepted.get(r.id).receiptOnly)r.receiptOnly=true;
          delete r.message;delete r.number;
        }
      });
    }finally{busy.delete(guard)}
  }
  return {read,playIndex,failedCopy,pending,prepare,launched,settle,exclusive,revision};
}

export function smsTemplates({first='there',agent='',suggested='',address=''}){
  const hello='Hi '+first+',\n\n',end=agent?'\n\n'+agent:'',place=address?' at '+address:'';
  return [
    ...(suggested?[['Suggested message',suggested]]:[]),
    ['Write a message',''],
    ['Quick follow-up',hello+'When would be a good time to talk?'+end],
    ['After inspection',hello+'Thanks for coming through'+place+'. What did you think? Happy to answer any questions.'+end],
    ['Missed call',hello+'I tried to reach you earlier. Please let me know when it suits you to chat.'+end],
    ['Contract enquiry',hello+'Just following up on your contract enquiry. Is there anything you’d like me to check?'+end],
    ['Reschedule',hello+'Could we find another time to meet'+place+'? Let me know what works for you.'+end]
  ];
}
