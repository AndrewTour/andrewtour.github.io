import {doc,setDoc,onSnapshot} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

export function createEmailImports(env){
  let owner='',unsubscribe=null,status={},requestId='',generation=0,busy=false,error='';
  const host=()=>document.getElementById('emailImportSettings');
  function stop(){generation++;unsubscribe?.();unsubscribe=null;owner='';status={};requestId='';busy=false;error='';host()?.replaceChildren();}
  function render(){
    const root=host();if(!root)return;
    const c=env.context(),connected=status.state==='verified';
    const focused=root.contains(document.activeElement);
    if(focused)return;
    const esc=v=>String(v||'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
    root.innerHTML=`<p role="status">${esc(error||status.message||(connected?'Work email verified':status.state==='sent'?'Check your work email for a verification code.':'Connect your work email to receive open-home reports.'))}</p>
      <p>Campaigns route to your current team · ${esc(c.teamName||'Choose a team in Profile')}</p>
      ${connected?`<strong>${esc(status.email)}</strong><p>Forward visitor reports to <strong>agnt.marketpulse@gmail.com</strong>. Use Outlook’s Forward rule from this address. The original recipient must include your verified address.</p><p>New properties appear in Campaigns → Imports to review. Visitors attach automatically. Every team member can forward the same report.</p><button type="button" data-email-import="disable">Disconnect email imports</button>`:
      `<label>Work email<input id="emailImportAddress" type="email" autocomplete="email" value="${esc(status.email||c.email)}"></label><button type="button" data-email-import="start">Send verification code</button>
      ${status.requestId&&status.state!=='disabled'?`<label>Verification code<input id="emailImportCode" type="text" maxlength="8" autocomplete="one-time-code" autocapitalize="characters"></label><button type="button" data-email-import="verify">Verify work email</button>`:''}`}
      ${!connected&&status.verifiedEmail?`<p>Currently connected · ${esc(status.verifiedEmail)}</p><button type="button" data-email-import="disable">Disconnect current email</button>`:''}<small>Verification checks every five minutes. Visitor reports import hourly.</small>`;
    root.querySelectorAll('button').forEach(b=>b.disabled=busy||!owner||(!c.teamId&&b.dataset.emailImport!=='disable'));
  }
  function syncContext(){
    const c=env.context();
    if(!c.uid||c.uid==='local'||!env.db()){if(owner)stop();render();return;}
    if(owner!==c.uid){
      stop();owner=c.uid;const token=generation;
      unsubscribe=onSnapshot(doc(env.db(),'emailImportStatus',owner),snap=>{
        if(token!==generation)return;
        status=snap.exists()?snap.data():{};requestId=status.requestId||'';error='';render();
      },()=>{if(token===generation){error='Email registration could not connect. Check the email import rules.';render();}});
    }
    render();
  }
  document.addEventListener('click',async event=>{
    const action=event.target.closest('[data-email-import]')?.dataset.emailImport;
    if(!action||busy)return;
    const c=env.context(),token=generation;
    if(!owner||c.uid!==owner||(!c.teamId&&action!=='disable'))return;
    const email=(document.getElementById('emailImportAddress')?.value||status.email||'').trim().toLowerCase();
    if(!/^[a-z0-9._%+-]+@mcgrath\.com\.au$/.test(email)){env.toast('Enter your McGrath work email.');return;}
    const code=action==='verify'?(document.getElementById('emailImportCode')?.value||'').trim().toUpperCase():'';
    if(action==='verify'&&!/^[A-F0-9]{8}$/.test(code)){env.toast('Enter the eight-character code from your email.');return;}
    const id=action==='verify'?requestId:crypto.randomUUID().replaceAll('-','');
    if(!id)return;
    busy=true;document.activeElement?.blur();render();
    try{
      await setDoc(doc(env.db(),'emailImportRequests',owner),{requestId:id,email,code,enabled:action!=='disable',state:'pending'});
      if(token===generation){error='Request saved. The email bridge will check it shortly.';requestId=id;}
    }catch{if(token===generation)error='Request could not sync. Check your connection and the email import rules.';}
    finally{if(token===generation){busy=false;render();}}
  });
  return {syncContext,stop};
}
