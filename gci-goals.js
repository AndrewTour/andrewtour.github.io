import {collection,doc,onSnapshot,runTransaction} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import {fiscalYear} from './gci-data.js';
export function createGciGoals(env){
  let key='',context=null,unsubscribe=null,records=[],generation=0,error='',saving=false;
  const escape=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const collectionParts=()=>context.mode==='team'?['teams',context.teamId,'gciTargets']:['users',context.uid,'gciTargets'];
  function stop(){generation++;unsubscribe?.();unsubscribe=null;context=null;key='';records=[];error='';saving=false;document.getElementById('gciGoalSettings')?.replaceChildren();}
  function target(owner){return records.find(r=>r.fy===fiscalYear(env.today())&&r.ownerUid===owner)?.amount||0;}
  function notify(){renderProfile();env.changed();}
  function syncContext(){
    const c=env.context(),scope=c.mode==='team'?c.teamId:c.mode==='solo'?'solo':'';
    if(!c.uid||c.uid==='local'||!scope||!env.db()){if(context)stop();return;}
    const nextKey='agnt:gci-goals:'+c.uid+':'+scope;
    if(key===nextKey){context={...c};return;}
    stop();key=nextKey;context={...c};const token=generation;
    try{const stored=JSON.parse(localStorage.getItem(key)||'[]');records=Array.isArray(stored)?stored:[];}catch{records=[];}
    unsubscribe=onSnapshot(collection(env.db(),...collectionParts()),snap=>{
      if(token!==generation)return;
      records=snap.docs.map(d=>({id:d.id,...d.data()}));error='';
      try{localStorage.setItem(key,JSON.stringify(records));}catch{}
      notify();
    },()=>{if(token!==generation)return;error='GCI goals could not connect. Check team membership and the GCI target rules.';notify();});
  }
  function renderProfile(){
    syncContext();const host=document.getElementById('gciGoalSettings');if(!host||host.contains(document.activeElement))return;
    if(!context){host.innerHTML='<p>Sign in and choose Solo or a team to set your GCI goal.</p>';return;}
    const fy=fiscalYear(env.today()),owner=context.role==='owner';
    host.innerHTML=`<p>FY ${fy}–${String(Number(fy)+1).slice(-2)} · goals exclude GST.</p>
      <label>Your FY GCI goal<input id="gciOwnGoal" type="number" min="0" max="1000000000" step="1" inputmode="decimal" value="${target(context.uid)||''}"></label>
      <button type="button" data-save-gci-goal="${escape(context.uid)}"${saving?' disabled':''}>Save your goal</button>
      ${context.mode==='team'&&owner?`<label>Team FY GCI goal<input id="gciTeamGoal" type="number" min="0" max="1000000000" step="1" inputmode="decimal" value="${target('team')||''}"></label><button type="button" data-save-gci-goal="team"${saving?' disabled':''}>Save team goal</button>`:context.mode==='team'?'<p>The team leader sets the team goal.</p>':''}
      <p role="status">${escape(error)}</p>`;
    for(const button of host.querySelectorAll('[data-save-gci-goal]')){
      const ownerUid=button.dataset.saveGciGoal;
      button.dataset.revision=String(records.find(r=>r.fy===fy&&r.ownerUid===ownerUid)?.revision||0);
      button.dataset.fy=fy;
    }
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-save-gci-goal]');if(!button||saving)return;
    syncContext();if(!context||!button.isConnected)return;
    const ownerUid=button.dataset.saveGciGoal;
    if(ownerUid!==context.uid&&!(ownerUid==='team'&&context.role==='owner'))return;
    const input=document.getElementById(ownerUid==='team'?'gciTeamGoal':'gciOwnGoal');
    if(!input)return;
    const amount=Number(input.value),revision=Number(button.dataset.revision),fy=fiscalYear(env.today());
    if(button.dataset.fy!==fy){env.toast('The financial year changed. Review the new FY before saving.');renderProfile();return;}
    if(!input.checkValidity()||!Number.isFinite(amount)||amount<0||amount>1000000000){env.toast('Enter a GCI goal from $0 to $1 billion.');return;}
    const token=generation,actor=context.uid,parts=collectionParts();saving=true;button.disabled=true;
    let saved=false;
    try{
      await runTransaction(env.db(),async tx=>{
        const ref=doc(env.db(),...parts,fy+'__'+ownerUid),snap=await tx.get(ref);
        if((snap.exists()?snap.data().revision||0:0)!==revision)throw Error('This goal changed on another device. Reload Profile and review it.');
        tx.set(ref,{ownerUid,fy,amount,revision:revision+1,updatedBy:actor,updatedAt:Date.now()});
      });
      saved=true;
      if(token===generation){error='';env.toast('GCI goal saved');}
    }catch(e){if(token===generation)error=e.message||'Goal could not save. Check your connection.';}
    finally{
      if(token===generation){
        saving=false;
        const host=document.getElementById('gciGoalSettings');
        // A failed remote save must keep the entered value; a late completion must not blur another screen.
        for(const save of host?.querySelectorAll('[data-save-gci-goal]')||[])save.disabled=false;
        const status=host?.querySelector('[role="status"]');
        if(status)status.textContent=error;
        if(saved)notify();else env.changed();
      }
    }
  });
  return {syncContext,stop,renderProfile,target,error:()=>error,
    agentIds:()=>records.filter(r=>r.fy===fiscalYear(env.today())&&r.ownerUid!=='team').map(r=>r.ownerUid)};
}
