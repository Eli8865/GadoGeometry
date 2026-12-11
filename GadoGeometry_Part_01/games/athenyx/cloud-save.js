'use strict';
(function(root){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function createCloud({request,storage,uuid,initial,normalize,onStatus=()=>{},onBlocked=()=>{}}){
  let scope,revision=null,baseline=null,current=null,pending=null,inflight=null,queued=false,blocked=false,storageFailed=false,backupKey='';
  function status(text){onStatus(text+(storageFailed?' Browser backup unavailable.':''))}
  function persist(){
   if(!backupKey||!current)return;
   try{storage.setItem(backupKey,JSON.stringify({revision,state:current,pending}));storageFailed=false}catch(e){storageFailed=true}
  }
  function archive(record){try{storage.setItem(backupKey+':conflict',JSON.stringify(record))}catch(e){storageFailed=true}}
  function read(key){try{return JSON.parse(storage.getItem(key))}catch(e){return null}}
  async function load(legacyKey,accountId){
   const response=await request('GET');
   if(!response.ok)throw Error(response.status===401?'Sign in again to load your account save.':'Account save unavailable. Reload to retry; existing progress is safe.');
   const data=await response.json();
   if(data.accountId!==accountId||typeof data.scope!=='string'||!data.scope)throw Error('Account changed. Reload the game to continue.');
   scope=data.scope;revision=data.revision;backupKey='gado-athenyx-cloud-v1:'+scope;
   baseline=data.state?normalize(data.state):null;
   const local=read(backupKey);let recovered=false,conflict=false;
   if(local&&local.state&&Array.isArray(local.state.characters)){
    if(local.revision===revision||(local.pending&&local.pending.revision===revision)){
     current=normalize(local.state);recovered=!same(current,baseline);
    }else{archive(local);conflict=true}
   }
   if(!current){const old=data.allowLegacy&&!baseline&&!local?read(legacyKey):null;current=baseline?clone(baseline):old?normalize(old):initial();recovered=!!old}
   persist();
   if(conflict)status('Loaded newer account save. An older unsynced copy was retained in this browser.');
   else if(!baseline||recovered)status('Syncing progress to your account…');
   else status('Progress saved to your account.');
   return clone(current);
  }
  function change(value){if(blocked)return;current=clone(value);persist();status('Changes pending account save…')}
  async function flush(){
   if(blocked||!scope||!current)return false;
   if(inflight){queued=true;return inflight}
   if(!pending&&same(current,baseline)){status('Progress saved to your account.');return true}
   if(!pending)pending={scope,baseRevision:revision,revision:uuid(),state:clone(current)};
   persist();
   const packet=pending;
   inflight=(async()=>{
    try{
     status('Saving to your account…');
     const res=await request('POST',packet);
     if(res.status===409||res.status===401||res.status===400||res.status===403){
      blocked=true;persist();status(res.status===409?'Newer account save detected. Reload to continue; local backup retained.':'Account session changed. Sign in again to continue; local backup retained.');onBlocked();return false
     }
     if(!res.ok)throw Error('Save unavailable');
     const data=await res.json();if(data.revision!==packet.revision)throw Error('Invalid save acknowledgement');
     revision=data.revision;baseline=clone(packet.state);pending=null;persist();
     status(same(current,baseline)?'Progress saved to your account.':'Changes pending account save…');return true
    }catch(e){status(storageFailed?'Account save not confirmed. Keep this page open while retrying.':'Account save not confirmed. Retrying automatically; progress backed up locally.');return false}
   })();
   let success=false;try{success=await inflight;return success}finally{inflight=null;const again=queued;queued=false;if(success&&again&&!blocked&&!same(current,baseline))void flush()}
  }
  return {load,change,flush,isBlocked:()=>blocked,isDirty:()=>!same(current,baseline)};
 }
 const api={createCloud};if(typeof module==='object'&&module.exports)module.exports=api;else root.AthenyxCloud=api;
})(typeof window==='undefined'?globalThis:window);
