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
export function campaignPropertyMatches(contacts,query){
  const needle=text(query).toLowerCase();if(needle.length<2)return [];
  return contacts.filter(p=>!p.archived).flatMap(p=>{
    const properties=[{address:p.address||p.company,suburb:p.suburb},...(p.additionalProperties||[])];
    return properties.filter(property=>property.address).map(property=>({contact:p,...splitCampaignAddress(property.address,property.suburb)}));
  }).filter(row=>[row.contact.name,row.contact.phone,row.address,row.suburb].join(' ').toLowerCase().includes(needle))
    .sort((a,b)=>a.address.localeCompare(b.address)||a.contact.name.localeCompare(b.contact.name)).slice(0,8);
}
