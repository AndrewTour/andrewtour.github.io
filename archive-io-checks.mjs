import assert from 'node:assert/strict';
import {decodeSnapshot,digest,encodeSnapshot,publishSnapshot,splitText} from './prospecting-storage.js';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const encoder=new TextEncoder();
const sample='α'.repeat(90001)+'😀'.repeat(90500)+'x\ud800y'+ 'a'.repeat(180001);
const referenceSplit=text=>{
  const result=[];let part='',bytes=0;
  for(const char of text){
    const point=char.codePointAt(0),n=point<=0x7f?1:point<=0x7ff?2:point<=0xffff?3:4;
    if(bytes+n>180000){result.push(part);part='';bytes=0}
    part+=char;bytes+=n;
  }
  if(part)result.push(part);return result;
};
assert.deepEqual(splitText(sample),referenceSplit(sample));
assert.equal(splitText(sample).join(''),sample);
assert(splitText(sample).every(chunk=>encoder.encode(chunk).length<=180000));
assert.deepEqual(splitText(''),[]);
assert.deepEqual(splitText('澳'.repeat(60001)),referenceSplit('澳'.repeat(60001)));

const rows={prospects:Array.from({length:2200},(_,id)=>({id,note:'售😀'+String(id)+'x'.repeat(370)})),interactions:Array.from({length:1800},(_,id)=>({id,note:'s'.repeat(260)})),marketPulseEvents:[],marketPulseHistory:[],marketPulseLedger:[],clientUpdatedAt:4242};
const {manifest,chunks}=await encodeSnapshot(rows);
const backing=new Map(chunks.map(chunk=>[chunk.id,chunk]));
const refs=Object.values(manifest.fields).flat();
assert.equal(new Set(refs).size,chunks.length);
assert.equal(refs.length-chunks.length,2); // three empty fields share the same hash
for(const [field,ids] of Object.entries(manifest.fields)){
  const priorHashes=await Promise.all(referenceSplit(JSON.stringify(rows[field])).map(async text=>'chunk_'+await digest(text)));
  assert.deepEqual(ids,priorHashes);
}
const readStats={calls:[],active:0,peak:0};
const timedRead=async id=>{
  readStats.calls.push(id);readStats.active++;readStats.peak=Math.max(readStats.peak,readStats.active);
  try{await pause(id.charCodeAt(8)%5+1);return backing.get(id)}
  finally{readStats.active--}
};
const result=await decodeSnapshot(manifest,timedRead);
for(const [key,value] of Object.entries(rows))if(key!=='clientUpdatedAt')assert.deepEqual(result[key],value);
assert.equal(readStats.calls.length,backing.size);
assert.equal(readStats.peak,4);
const beforePartial=readStats.calls.length;
const partial=await decodeSnapshot({...manifest,storageVersion:2},timedRead,()=>true,['marketPulseHistory','marketPulseLedger']);
assert.deepEqual(partial.marketPulseHistory,[]);assert.deepEqual(partial.marketPulseLedger,[]);
assert.equal(readStats.calls.length-beforePartial,1);
const inline={prospects:[],custom:'old'};
assert.equal(await decodeSnapshot(inline,()=>assert.fail('Legacy inline data should not read chunks')),inline);
await assert.rejects(decodeSnapshot({...manifest,storageVersion:99},timedRead),/newer AGNT/);
await assert.rejects(decodeSnapshot({...manifest,fields:{...manifest.fields,interactions:['invalid']}},()=>assert.fail('Invalid index should not read')),/Invalid snapshot reference/);
await assert.rejects(decodeSnapshot({...manifest,fields:{...manifest.fields,interactions:[]}},timedRead),/Incomplete snapshot index/);
await assert.rejects(decodeSnapshot(manifest,id=>id===refs[0]?undefined:backing.get(id)),/integrity check/);
await assert.rejects(decodeSnapshot(manifest,id=>id===refs[0]?{text:'different'}:backing.get(id)),/integrity check/);
const notArray='{"id":1}',nonArrayId='chunk_'+await digest(notArray);
await assert.rejects(decodeSnapshot({...manifest,fields:{...manifest.fields,prospects:[nonArrayId]}},id=>id===nonArrayId?{text:notArray}:backing.get(id)),/Invalid snapshot content/);

let current=true,reads=0;
await assert.rejects(decodeSnapshot(manifest,async id=>{reads++;await pause(2);current=false;await pause(5);return backing.get(id)},()=>current),/Account changed/);
assert.equal(reads,4,'must not start a new look-up batch after scope changes');

const published=new Map(),recovery=[],heads=[],written=[];let active=0,peak=0;
const legacy={prospects:[{id:'old'}],interactions:[],marketPulseHistory:[],marketPulseEvents:[]};
const io={
  async writeChunk(chunk){written.push(chunk.id);active++;peak=Math.max(active,peak);await pause(chunk.id.charCodeAt(8)%5+1);published.set(chunk.id,chunk);active--;},
  async writeRecovery(value){assert.equal(active,0);for(const ids of Object.values(value.fields))for(const id of ids)assert(published.has(id));recovery.push(value)},
  async commitHead(value,previous){assert.equal(active,0);assert.equal(previous,legacy);assert.equal(recovery.length,1);for(const ids of Object.values(value.fields))for(const id of ids)assert(published.has(id));heads.push(value)}
};
assert.deepEqual(await publishSnapshot(rows,legacy,io),manifest);
assert.equal(peak,4);
assert.equal(heads[0].clientUpdatedAt,4242);
assert.equal(heads.length,1);
assert.equal(written.length,chunks.length+2,'new and initial backup each dedupe their own empty chunk');
assert.deepEqual((await decodeSnapshot(recovery[0],id=>published.get(id))).prospects,legacy.prospects);

let tried=0,inFlight=0,completed=0;
await assert.rejects(publishSnapshot(rows,manifest,{
  async writeRecovery(value){assert.equal(value,manifest)},
  async writeChunk(){const order=++tried;inFlight++;try{if(order===1)throw Error('Firestore unavailable');await pause(10);completed++}finally{inFlight--}},
  async commitHead(){assert.fail('Head cannot move after any failed chunk')}
}),/Firestore unavailable/);
assert.equal(tried,4);assert.equal(completed,3);assert.equal(inFlight,0);
current=true;tried=0;
await assert.rejects(publishSnapshot(rows,manifest,{
  async writeRecovery(){},
  async writeChunk(){tried++;await pause(2);current=false},
  async commitHead(){assert.fail('Head cannot move after account change')}
},()=>current),/Account changed/);
assert.equal(tried,4);
console.log('PASS: exact old UTF-8 chunk boundaries/hash/order, v2/v3 and legacy compatibility, one read per chunk, four-request ceiling, missing/corrupt/invalid data, recovery-before-head, drained failed batch and account-switch isolation.');
