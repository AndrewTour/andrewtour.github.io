// AGNT GCI view 2.30.39
let currencyFormatter,compactFormatter;
const money=n=>(currencyFormatter??=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0})).format(n||0);
const compact=n=>(compactFormatter??=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',notation:'compact',maximumFractionDigits:1})).format(n||0);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const percent=n=>Math.max(0,Math.min(100,n||0));
function bar(actual,target,projection=0){
  return `<span class="gci-bar"><i class="gci-projection" style="width:${percent(target?projection/target*100:0)}%"></i><i style="width:${percent(target?actual/target*100:0)}%"></i></span>`;
}
export function gciDashboard({team,teamAvailable=true,agent,period,members,summary,leaderboard,error}){
  const options=(choices,value,key)=>choices.map(([id,label])=>`<button type="button" data-os="${key}" data-id="${id}"${key==='gci-view'&&id==='team'&&!teamAvailable?' disabled':''} class="${id===value?'active':''}" aria-pressed="${id===value}">${label}</button>`).join('');
  const selector=`<div class="gci-selectors"><div class="gci-segments" aria-label="GCI view">${options([['team','Team'],['individual','Individual']],team?'team':'individual','gci-view')}</div><div class="gci-segments" aria-label="GCI period">${options([['month','Monthly'],['year','Calendar'],['fy','FY']],period,'gci-period')}</div></div>`;
  const selection=team?'':`<label class="gci-agent-select"><span class="os-visually-hidden">Agent</span><select data-gci-agent>${members.map(m=>`<option value="${esc(m.uid)}"${m.uid===agent?' selected':''}>${esc(m.name)}</option>`).join('')}</select></label>`;
  const s=summary,ring=`<div class="gci-ring" role="img" aria-label="${s.target?Math.round(s.percent)+' percent of GCI target achieved':'GCI target not set'}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="gci-track" cx="50" cy="50" r="44"/><circle class="gci-ring-projection" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${percent(s.projectionPercent)} 100"/><circle class="gci-ring-actual" cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${percent(s.percent)} 100"/></svg><div><strong>${s.target?Math.round(s.percent)+'%':'—'}</strong><small>${esc(period==='fy'?'FY':period==='year'?'Year':'Month')}</small></div></div>`;
  const hero=`<section class="gci-overview">${ring}<div class="gci-hero-copy"><span>${esc(s.bounds.label)} · ${team?'TEAM GCI':esc(members.find(m=>m.uid===agent)?.name||'Individual')}</span><h3>${money(s.actual)}</h3><p>${s.target?money(s.remaining)+' to target':'Set the FY goal in Profile'}</p><small>Actual · ex GST</small></div></section>
  <div class="gci-totals"><div><strong>${money(s.projected)}</strong><span>Projected incl. listed</span></div><div><strong>${money(s.target)}</strong><span>Period goal</span></div><div><strong>${money(s.paceTarget)}</strong><span>Pace to today</span></div></div>
  <p class="gci-legend"><span class="gci-key actual"></span>Actual <span class="gci-key"></span>Projected · actual + listed</p>`;
  const stats=(label,value,fill)=>`<div><span>${label}</span><strong>${value}</strong>${fill}</div>`;
  const insight=team?'':`<div class="gci-totals"><div><strong>${money(s.listedGci)}</strong><span>Listed GCI</span></div><div><strong>${s.rows.filter(row=>row.pipeline).length}</strong><span>Open campaigns</span></div><div><strong>${money(Math.max(0,s.target-s.projected))}</strong><span>Gap after forecast</span></div></div>`;
  let maxListed=1,maxSold=1;
  if(team)for(const row of leaderboard){maxListed=Math.max(maxListed,row.listed);maxSold=Math.max(maxSold,row.sold)}
  const ranking=team?`<section class="gci-rankings"><div class="os-section-head"><h3>Team rankings</h3><small>${esc(s.bounds.label)}</small></div>${leaderboard.map((row,index)=>`<article class="gci-rank"><div class="gci-rank-heading"><span>${index+1}</span><button type="button" data-os="gci-agent" data-id="${esc(row.uid)}">${esc(row.name)}</button><div><strong>${row.target?Math.round(row.percent)+'%':'—'}</strong><small>${row.target?'of goal':'Goal not set'}</small></div></div><div class="gci-rank-stats">
    ${stats('Listed',row.listed,bar(row.listed,maxListed))}
    ${stats('Sold',row.sold,bar(row.sold,maxSold))}
    ${stats('Actual',compact(row.actual),bar(row.actual,row.target,row.projected))}
    ${stats('Listed',compact(row.listedGci),bar(row.listedGci,row.target))}
    ${stats('Target',row.target?compact(row.remaining):'—',bar(row.actual,row.target))}
    </div></article>`).join('')}</section>`:
    `<section class="gci-detail"><div class="os-section-head"><h3>Listings & sales</h3><small>${s.listed} listed · ${s.sold} sold</small></div>${s.rows.map(row=>`<button class="os-listing-row" type="button" data-os="open" data-id="${esc(row.listing.id)}"><span><strong>${esc(row.listing.address)}</strong><small>${esc(row.listing.stage)} · ${row.sale?'Actual':row.pipeline?'Listed forecast':'Listed in period'}${row.listing.archived?' · Archived':''}</small></span><span>${money(row.amount)}</span></button>`).join('')||'<p>No listings or sales recorded in this period.</p>'}</section>`;
  return selector+selection+(error?`<p class="os-overdue" role="status">${esc(error)}</p>`:'')+hero+insight+ranking+`<details class="os-disclosure gci-method"><summary>How GCI is calculated</summary><p>All GCI excludes GST. Actual uses exchanged sales, including settled sales counted once, dated by exchange. Listed GCI shows current unarchived open listed stock in every period. Projection is actual plus that stock, with no probability weighting. Forecast uses expected price and the agreed fee. Individual GCI uses recorded agent splits. Listed counts use confirmed listing dates; sold counts use exchange dates. They count properties once per participating agent. Target shows the amount still needed.</p><p>The current FY goal is used for FY and Calendar views. Monthly uses one twelfth. Grey shows actual plus listed projection. Pace shows the goal scaled to today. Goals are set in Profile.</p></details>`;
}
