// AGNT message review 3.0.0-rc.5. All opens require a user gesture.
import {mobileKey,counts,unresolved,smsTemplates} from './outreach.js';
import {fieldDialog,htmlText as esc} from './field-dialog.js';

const labels={prepared:'Prepared only',launched:'Check Messages',confirming:'Save pending',confirmed:'Confirmed sent',cancelled:'Not sent',skipped:'Skipped',failed:'Failed'};
const formatTime=at=>new Date(at).toLocaleString('en-AU',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const summary=b=>{const n=counts(b);return [n.confirmed+' confirmed',n.pending?n.pending+' to review':'',n.cancelled?n.cancelled+' not sent':'',n.failed?n.failed+' failed':'',n.skipped?n.skipped+' skipped':''].filter(Boolean).join(' · ')};
export function createMessageReview(env){
  const journal=env.journal;
  function refresh(){
    const btn=document.querySelector('#reviewMessages'),list=journal.read();
    const pending=list.reduce((n,b)=>n+counts(b).pending,0);
    if(btn){btn.textContent=pending?'Review messages ('+pending+')':'Message history';btn.hidden=!list.length}
    const latest=document.querySelector('#reviewLastBatch');
    const group=list.find(b=>b.id===env.lastBatch());
    if(latest){latest.hidden=!group;latest.textContent=group?'Review · '+summary(group):''}
    return pending;
  }
  function history(openPending=false){
    const list=journal.read();
    if(openPending){
      const waiting=list.filter(b=>b.rows.some(unresolved));
      if(waiting.length===1)return review(waiting[0].id,true);
    }
    if(!list.length)return env.toast('No messages to review on this device.');
    const d=fieldDialog({title:'Message history',eyebrow:'THIS DEVICE',body:`<p>Only confirm messages you sent. No delivery receipts are available.</p>${list.map((b,i)=>`<button type="button" class="field-record" data-review="${i}"><b>${esc(b.title)}</b><small>${esc(formatTime(b.at))} · ${summary(b)}</small></button>`).join('')}`});
    d.onclick=e=>{const btn=e.target.closest('[data-review]');if(btn)review(list[Number(btn.dataset.review)].id,true)};
  }
  function review(id,fromHistory=false,offset=0){
    const b=journal.read().find(x=>x.id===id);if(!b)return;
    const copy=b.source==='campaign-copy';
    const active=env.current(),n=counts(b),many=b.rows.length>1,chunk=30;
    const ordered=b.rows.slice().sort((a,b)=>Number(unresolved(b))-Number(unresolved(a)));
    const current=ordered.slice(offset,offset+chunk);
    const detail=ordered.length>chunk?`<p>${offset+1}–${offset+current.length} of ${ordered.length}. Save changes before changing pages.</p>`:'';
    const d=fieldDialog({eyebrow:formatTime(b.at),title:n.pending?'Review messages':'Message history',back:fromHistory?'Back':'Close',onExit:()=>{if(fromHistory&&active())history()},
      body:`<strong>${esc(b.title)}</strong><p>${summary(b)}</p>
      ${n.pending?`<p>${copy?'Check the intended conversation. A copy request does not mean anything was sent.':'Check Messages on your phone. Confirm only what you sent. Unknown results stay here and won’t be sent again automatically.'}</p>`:''}
      ${detail}
      ${current.map((r,i)=>{
        const who=env.label(r,b)||'Recipient '+(b.rows.indexOf(r)+1);
        const choose=unresolved(r)&&r.state!=='confirming';
        return `<div class="field-recipient"><b>${esc(who)}</b><small>${copy&&r.state==='launched'?'Copy requested · check outcome':labels[r.state]}${r.receiptOnly?' · private receipt only':''}</small>
          ${r.message&&unresolved(r)?`<details><summary>Prepared draft</summary><p>${esc(r.message)}</p></details>`:''}
          ${choose&&many?`<select aria-label="Outcome for ${esc(who)}" data-recipient="${i}"><option value="">Unknown</option>${r.state==='launched'?'<option value="sent">I sent this</option>':''}<option value="skipped">Skipped</option><option value="cancelled">Not sent</option><option value="failed">Failed</option></select>`:''}</div>`;
      }).join('')}
      ${n.pending?`<div class="field-actions">${many?'<button type="button" class="field-primary" data-save-sms="selected">Save reviewed results</button>':n.confirming?'<button type="button" class="field-primary" data-save-sms="selected">Retry saving</button>':`${n.launched?`<button type="button" class="field-primary" data-save-sms="sent">${copy?'I sent this update':'I sent this SMS'}</button>`:''}<button type="button" data-save-sms="cancelled">Not sent</button><button type="button" data-save-sms="failed">${copy?'Copy failed':'Failed to open'}</button>`}
      ${many&&n.pending>Number(n.confirming||0)?'<button type="button" data-save-sms="cancelled">Remaining messages weren’t sent</button>':''}</div>`:''}
      ${offset?'<button type="button" data-review-page="-1">Previous recipients</button>':''}
      ${offset+chunk<ordered.length?'<button type="button" data-review-page="1">Next recipients</button>':''}
      ${!n.pending&&env.canRetry(b)?'<button type="button" data-rebuild>Review unsent recipients</button>':''}`});
    d.dataset.smsReview=b.id;
    // Keep private reviews usable offline. Hide anything linked to a team on loss of access.
    if(b.team||b.source==='campaign'||b.rows.some(r=>r.teamAppointmentId||r.restricted||r.person&&!r.number||env.restricted(r)))d.dataset.restricted='1';
    let busy=false;
    d.onclick=async event=>{
      if(busy||!active()||!d.open)return;
      const page=event.target.closest('[data-review-page]');
      if(page){
        if([...d.querySelectorAll('select')].some(s=>s.value))return d.fail('Save the selected outcomes first.');
        review(id,fromHistory,offset+Number(page.dataset.reviewPage)*chunk);return;
      }
      if(event.target.closest('[data-rebuild]')){d.close();env.retry(b);return}
      const button=event.target.closest('[data-save-sms]');if(!button)return;
      const next=new Map(),action=button.dataset.saveSms;
      if(many){
        for(const s of d.querySelectorAll('select'))if(s.value)next.set(current[Number(s.dataset.recipient)].id,s.value);
        if(action==='cancelled'){
          if(next.size)return d.fail('Save your selected results first.');
          if(!confirm('Mark every remaining unknown recipient in this batch as not sent? Check Messages first.'))return;
          for(const r of b.rows)if(unresolved(r))next.set(r.id,'cancelled');
        }
      }else if(action!=='selected')next.set(b.rows[0].id,action);
      if(!next.size&&!n.confirming){
        d.fail('Choose a result. Leave uncertain messages for later.');
        d.querySelector('[data-recipient]')?.focus();
        return;
      }
      busy=true;button.disabled=true;d.setAttribute('aria-busy','true');
      try{
        const updated=await journal.settle(id,next,env.apply);
        if(!active())return;
        if(!updated){if(d.open)review(id,fromHistory);return}
        const rest=counts(updated);
        refresh();env.changed(updated);
        if(!d.open)return;
        if(many&&(rest.pending||env.canRetry(updated)))review(id,fromHistory);
        else d.close();
        env.after(updated);
      }catch{
        if(active()&&d.open){
          const retained=journal.read().find(x=>x.id===id);
          if(retained&&counts(retained).confirming){
            review(id,fromHistory);
            document.querySelector('dialog.agnt-field[open]')?.fail('Your confirmation is pending. Retry saving here. Do not send again.');
          }else d.fail('Could not save on this device. Check storage and try again.');
        }
      }finally{busy=false;button.disabled=false;d.removeAttribute('aria-busy')}
    };
    return d;
  }
  function compose(options){
    const active=env.current(),initial=options.resolve(),revision=journal.revision();
    if(!initial)return env.toast('Recipient is no longer available.');
    const number=mobileKey(initial.phone);
    if(!number&&!options.copy)return env.toast('Check the Australian mobile number first.');
    const error=options.copy?options.problem():env.check(initial,number);
    if(error)return env.toast(error);
    const prior=journal.read().find(b=>b.rows.some(r=>unresolved(r)&&(number&&r.number===number||r.person&&r.person===initial.person||options.ref&&options.ref===r.ref)));
    if(prior)return review(prior.id);
    const templates=options.row?.play?[[options.title,options.message]]:smsTemplates({suggested:options.message,agent:env.agent(),first:env.first(initial.name),address:options.address});
    const message=templates[0][1];
    const d=fieldDialog({eyebrow:options.title,title:options.copy?'Review update':'Review SMS',back:'Cancel',onExit:options.onCancel,
      body:`<strong>${esc(initial.name||'Recipient')}</strong><p>${esc(options.copy?options.copy:initial.phone)}${options.reason?' · '+esc(options.reason):''}</p>
      ${!options.copy&&env.recent(initial,number)?'<p class="field-warning">Recent contact or earlier launch. Check Messages before continuing.</p>':''}
      <label${options.row?.play?' hidden':''}>Template<select data-sms-template>${templates.map(([label],i)=>`<option value="${i}">${esc(label)}</option>`).join('')}</select></label>
      <label>Message<textarea data-sms-body rows="${options.row?.play?9:5}" maxlength="10000">${esc(message)}</textarea></label>
      <p>${options.copy?'Check the wording and permission. Paste only in the verified conversation. Copying puts the text on your device clipboard.':'Review the number, permission and wording. You’ll send it yourself in Messages.'}</p>
      ${options.marketing?'<label class="field-check"><input type="checkbox" data-sms-permission> I checked permission, sender details and opt-out instructions.</label>':''}
      <button type="button" class="field-primary" data-open-sms>${options.copy?'Copy update':'Open Messages'}</button>`});
    d.dataset.smsCompose=options.source;if(initial.restricted)d.dataset.restricted='1';
    const text=d.querySelector('textarea'),select=d.querySelector('select'),open=d.querySelector('[data-open-sms]');
    let selected=0;
    select.onchange=()=>{
      if(text.value&&text.value!==templates[selected][1]&&!confirm('Replace the edited message with this template?')){select.value=String(selected);return}
      selected=Number(select.value);text.value=templates[selected][1];text.focus();
    };
    open.onclick=()=>journal.exclusive(async()=>{
      if(!active()||!d.open||open.disabled)return;
      if(revision!==journal.revision())return d.fail('Message history changed. Check it and reopen this draft.');
      const who=options.resolve(),draft=text.value.trim();
      if(!who||who.person!==initial.person||mobileKey(who.phone)!==number||who.revision!==initial.revision)return d.fail('Recipient or source changed. Reopen the draft.');
      const issue=options.problem?.()||(!options.copy&&env.check(who,number));
      if(issue)return d.fail(issue);
      const permission=d.querySelector('[data-sms-permission]');
      if(options.marketing&&!permission.checked){
        d.fail('Review permission and opt-out details before opening Messages.');
        permission.focus();return;
      }
      if(!draft&&options.message)return d.fail('Enter a message or cancel the draft.');
      open.disabled=true;
      try{
        const row={...options.row,ref:options.ref||'',person:who.person||''};
        // Team details stay behind the verified source. The private journal retains IDs only.
        if(who.restricted||options.copy)row.restricted=true;else{row.number=number;row.message=draft}
        const b=journal.prepare({title:options.title,source:options.source,rows:[row],team:who.team||'',eventId:options.eventId||''});
        journal.launched(b.id);
        if(options.copy){
          try{await navigator.clipboard.writeText(draft)}
          catch{
            if(!active())return;
            journal.failedCopy(b.id);refresh();env.playChanged();
            if(d.open)d.fail('Copy failed. Go back and reopen the draft to try again.');
            return;
          }
          if(!active()||!d.open)return;
          review(b.id);refresh();env.toast('Copied. Send it yourself, then confirm.');
        }else{
          review(b.id);refresh();env.open(number,draft);
        }
        if(options.row?.play&&active())env.playChanged();

      }catch(err){
        if(active()&&d.open){open.disabled=false;d.fail(err.message)}
        else if(active())env.toast('Check Messages before trying again. Use message review to record the result.');
      }
    }).catch(err=>{if(active()&&d.open)d.fail(err.message)});
    return d;
  }
  return {compose,review,history,refresh,summary};
}
