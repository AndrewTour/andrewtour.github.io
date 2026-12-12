import {text} from './operating-system-data.js';
export function splitCampaignAddress(address,suburb=''){
  const value=text(address),known=text(suburb,100);
  const parts=value.split(',').map(s=>s.trim()).filter(Boolean);
  if(parts.length<2)return {address:value,suburb:known};
  // Keep unit/street commas together. Suburb is normally the final place component.
  let tail=parts.at(-1);
  while(/^(?:NSW|New South Wales|Australia|\d{4})(?:\s|$)/i.test(tail)&&parts.length>2){parts.pop();tail=parts.at(-1);}
  if(/^\d/.test(tail))return {address:value,suburb:known};
  const inferred=tail.replace(/\s+(?:NSW|New South Wales)\b.*$/i,'').replace(/\s+\d{4}$/,'').trim();
  if(!inferred)return {address:value,suburb:known};
  if(known&&known.toLowerCase()!==inferred.toLowerCase())return {address:value,suburb:known};
  return {address:parts.slice(0,-1).join(', '),suburb:known||inferred};
}
// AGNT property search 2.32.2. Only currently supplied contacts are eligible.
// Weak keys let removed records be collected. Recheck every mutable input.
const searchRows=new WeakMap();
function propertyRow(contact,property,address){
  const prior=searchRows.get(property);
  if(prior&&prior.contact===contact&&prior.raw===address&&prior.area===property.suburb&&
      prior.name===contact.name&&prior.phone===contact.phone)return prior;
  const row={contact,...splitCampaignAddress(address,property.suburb)};
  const entry={contact,raw:address,area:property.suburb,name:contact.name,phone:contact.phone,row,
    search:[contact.name,contact.phone,row.address,row.suburb].join(' ').toLowerCase()};
  searchRows.set(property,entry);
  return entry;
}
function compareProperty(a,b){
  return a.address.localeCompare(b.address)||String(a.contact.name??'').localeCompare(String(b.contact.name??''));
}
export function campaignPropertyMatches(contacts,query){
  const needle=text(query).toLowerCase();if(needle.length<2)return [];
  const top=[];
  function visit(contact,property,address){
    if(!address)return;
    const {row,search}=propertyRow(contact,property,address);
    if(!search.includes(needle))return;
    if(top.length===8&&compareProperty(row,top[7])>=0)return;
    let i=top.length;
    while(i>0&&compareProperty(row,top[i-1])<0)i--;
    top.splice(i,0,row);
    if(top.length>8)top.pop();
  }
  for(const p of contacts){
    if(!p||p.archived)continue;
    visit(p,p,p.address||p.company);
    if(Array.isArray(p.additionalProperties))for(const property of p.additionalProperties)visit(p,property,property?.address);
  }
  return top.map(row=>({...row}));
}
