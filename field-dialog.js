// AGNT field dialogs 3.0.0-rc.3. Native modality, keyboard focus and safe areas.
export const htmlText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function closeFieldDialog(){document.querySelector('dialog.agnt-field')?.close()}
export function fieldDialog({title,eyebrow='',body,back='Close',onExit}){
  const previous=document.querySelector('dialog.agnt-field');
  const trigger=previous?._trigger||document.activeElement;
  if(previous){previous.close();previous.remove()}
  const dialog=document.createElement('dialog');
  dialog.className='agnt-field';dialog._trigger=trigger;
  dialog.setAttribute('aria-labelledby','agntFieldTitle');
  dialog.innerHTML=`<header><div><small>${htmlText(eyebrow)}</small><h2 id="agntFieldTitle" tabindex="-1">${htmlText(title)}</h2></div><button type="button" data-field-close>${htmlText(back)}</button></header><div class="field-body">${body}</div><p role="alert" class="field-error" hidden></p>`;
  dialog.fail=message=>{const n=dialog.querySelector('.field-error');n.textContent=message;n.hidden=false;n.scrollIntoView({block:'nearest'})};
  dialog.querySelector('[data-field-close]').onclick=()=>dialog.close('back');
  dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close('back')});
  const fit=()=>{if(!window.visualViewport)return;dialog.style.setProperty('--field-height',visualViewport.height+'px');dialog.style.setProperty('--field-top',visualViewport.offsetTop+'px')};
  window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit);
  dialog.addEventListener('close',()=>{
    window.visualViewport?.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('scroll',fit);
    dialog.remove();
    if(!document.querySelector('dialog.agnt-field[open]')){
      if(trigger?.isConnected)trigger.focus?.({preventScroll:true});
      if(dialog.returnValue==='back')onExit?.();
    }
  },{once:true});
  document.body.append(dialog);fit();dialog.showModal();
  dialog.querySelector('h2').focus({preventScroll:true});
  return dialog;
}
