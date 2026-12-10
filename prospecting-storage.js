// AGNT archive engine 2.30.39
// Versioned, immutable, UID-local snapshots. Publish the head only after every
// chunk and the pre-migration recovery manifest have been acknowledged.
export const STORAGE_VERSION=3;
const FIELDS=['prospects','interactions','marketPulseEvents','marketPulseHistory','marketPulseLedger'];
const CHUNK_BYTES=180000;
const IO_WIDTH=4;
const encoder=new TextEncoder();
const scopeCheck=isCurrent=>{if(!isCurrent())throw new Error('Account changed during sync')};
export async function digest(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('')}
export function splitText(text){
  if(!text.length)return [];
  if(text.length<=CHUNK_BYTES/3)return [text];
  const result=[];let start=0,size=0;
  for(let i=0;i<text.length;){
    const point=text.codePointAt(i),bytes=point<=0x7f?1:point<=0x7ff?2:point<=0xffff?3:4;
    if(size+bytes>CHUNK_BYTES){result.push(text.slice(start,i));start=i;size=0}
    size+=bytes;i+=point>0xffff?2:1;
  }
  result.push(text.slice(start));return result;
}
export async function encodeSnapshot(data){
  const chunks=[],fields={},knownText=new Map();
  for(const field of FIELDS){
    const rows=field==='marketPulseLedger'&&data[field]===undefined?[]:data[field];
    if(!Array.isArray(rows))throw new Error('Invalid prospecting array: '+field);
    fields[field]=[];
    for(const text of splitText(JSON.stringify(rows))){
      let id=knownText.get(text);
      if(!id){id='chunk_'+await digest(text);knownText.set(text,id);chunks.push({id,text})}
      fields[field].push(id);
    }
  }
  const manifest={storageVersion:STORAGE_VERSION,fields};
  if(encoder.encode(JSON.stringify(manifest)).length>500000)throw new Error('Snapshot index is too large. Existing cloud data has been retained.');
  return{manifest,chunks};
}
// A failed request must not launch another batch, nor leave writes racing a retry.
async function runChunkBatches(items,isCurrent,run,consume=()=>{}){
  for(let index=0;index<items.length;index+=IO_WIDTH){
    scopeCheck(isCurrent);
    const outcomes=await Promise.allSettled(items.slice(index,index+IO_WIDTH).map(async item=>{
      scopeCheck(isCurrent);const value=await run(item);scopeCheck(isCurrent);return value;
    }));
    scopeCheck(isCurrent);
    const failure=outcomes.find(item=>item.status==='rejected');if(failure)throw failure.reason;
    consume(outcomes.map(item=>item.value));
  }
}
export async function decodeSnapshot(data,read,isCurrent=()=>true,fields=FIELDS){
  if(data.storageVersion===undefined)return data;
  if(![2,STORAGE_VERSION].includes(data.storageVersion))throw new Error('This data needs a newer AGNT version.');
  scopeCheck(isCurrent);
  const result={...data},references=new Map(),plans=[];
  for(const field of fields){
    if(field==='marketPulseLedger'&&data.storageVersion===2){plans.push({field,ids:[]});continue}
    const ids=data.fields?.[field];if(!Array.isArray(ids)||!ids.length)throw new Error('Incomplete snapshot index');
    for(const id of ids){
      if(typeof id!=='string'||!/^chunk_[a-f0-9]{64}$/.test(id))throw new Error('Invalid snapshot reference');
      references.set(id,(references.get(id)||0)+1);
    }
    plans.push({field,ids});
  }
  const texts=new Map();
  let nextField=0;
  function consumeFields(){
    while(nextField<plans.length){
      const {field,ids}=plans[nextField];
      if(ids.some(id=>!texts.has(id)))return;
      const rows=ids.length?JSON.parse(ids.map(id=>texts.get(id)).join('')):[];
      if(!Array.isArray(rows))throw new Error('Invalid snapshot content');
      result[field]=rows;nextField++;
      // Drop raw text as soon as the last referencing field has been decoded.
      for(const id of ids){
        const left=references.get(id)-1;
        if(left)references.set(id,left);else{references.delete(id);texts.delete(id)}
      }
    }
  }
  await runChunkBatches([...references.keys()],isCurrent,async id=>{
    const chunk=await read(id);scopeCheck(isCurrent);
    if(!chunk||typeof chunk.text!=='string'||'chunk_'+await digest(chunk.text)!==id)throw new Error('Snapshot integrity check failed. Existing local data has been retained.');
    return [id,chunk.text];
  },batch=>{for(const [id,text] of batch)texts.set(id,text);consumeFields()});
  scopeCheck(isCurrent);consumeFields();return result;
}
export async function publishSnapshot(data,previous,io,isCurrent=()=>true){
  const encoded=await encodeSnapshot(data);scopeCheck(isCurrent);
  // Retain a complete, independently readable recovery snapshot before migration.
  if(previous&&previous.storageVersion===undefined){
    const legacy={};for(const field of FIELDS)legacy[field]=previous[field]||[];
    const backup=await encodeSnapshot(legacy);
    await runChunkBatches(backup.chunks,isCurrent,chunk=>io.writeChunk(chunk));
    scopeCheck(isCurrent);await io.writeRecovery(backup.manifest);
  }
  if(previous?.storageVersion){scopeCheck(isCurrent);await io.writeRecovery(previous)}
  await runChunkBatches(encoded.chunks,isCurrent,chunk=>io.writeChunk(chunk));
  scopeCheck(isCurrent);await io.commitHead({...encoded.manifest,clientUpdatedAt:data.clientUpdatedAt},previous);return encoded.manifest;
}

// Durable device checkpoints avoid the small localStorage quota as history grows.
// Keys are exact Firebase UIDs; an account switch never changes a queued key.
let deviceDatabase;
const deviceWrites=new Map();
function openDeviceDatabase(){
  if(!deviceDatabase)deviceDatabase=new Promise((resolve,reject)=>{
    const request=indexedDB.open('agnt-prospecting-snapshots-v2',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Device archive is blocked'));
  }).catch(error=>{deviceDatabase=null;throw error});
  return deviceDatabase;
}
export function saveDeviceSnapshot(userId,data){
  const snapshot=structuredClone(data);
  const previous=deviceWrites.get(userId)||Promise.resolve();
  const saving=previous.catch(()=>{}).then(async()=>{
    const db=await openDeviceDatabase();
    await new Promise((resolve,reject)=>{const transaction=db.transaction('snapshots','readwrite');transaction.objectStore('snapshots').put(snapshot,userId);transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error||new Error('Device archive write interrupted'))});
  });
  deviceWrites.set(userId,saving);return saving;
}
export async function loadDeviceSnapshot(userId){
  await (deviceWrites.get(userId)||Promise.resolve());
  const db=await openDeviceDatabase();
  return new Promise((resolve,reject)=>{const transaction=db.transaction('snapshots','readonly'),request=transaction.objectStore('snapshots').get(userId);transaction.oncomplete=()=>resolve(request.result||null);transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error||new Error('Device archive read interrupted'))});
}
