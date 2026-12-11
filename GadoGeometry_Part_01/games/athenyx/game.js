'use strict';
const $=id=>document.getElementById(id),E=window.Athenyx,fmt=n=>Math.floor(n).toLocaleString(),rarity={Common:'#b8c6d7',Rare:'#86c8ff',Epic:'#c3a1ff',Legendary:'#ffe39e',Secret:'#ff95c1'};
let state=E.initial(),selected=0,tab='collection',key='',timer=null,cloud=null,cloudTimer=null;
function sprite(el,i){el.style.setProperty('--x',i%5*25+'%');el.style.setProperty('--y',Math.floor(i/5)*100/3+'%');el.style.setProperty('--rarity',rarity[E.roster[i].tier])}
function save(immediate=true){
 if(cloud){if(cloud.isBlocked())return;cloud.change(state);if(immediate)void cloud.flush();return}
 try{localStorage.setItem(key,JSON.stringify(state))}catch(e){}
}
function syncBlocked(){return !!cloud?.isBlocked()}
function syncStatus(message){$('saveStatus').textContent=message;$('accountSaveStatus').textContent=message}
function flushSave(){if(cloud)void cloud.flush()}

function say(text){$('status').textContent=text}
function changeTab(name){tab=name;for(const id of ['collection','summoning','training'])$(id).hidden=id!==name;for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===name));render();say('')}
function select(i){if(!state.characters[i]?.owned){say('This warrior is not unlocked yet.');return}if(selected!==i)clearRerollResult();selected=i;render();say('')}
function renderWallet(){$('gold').textContent=$('hallGold').textContent=$('chamberGold').textContent=fmt(state.gold);$('rerolls').textContent=$('chamberRerolls').textContent=fmt(state.rerolls);$('owned').textContent=state.characters.filter(c=>c.owned).length+' / 17';$('income').textContent='+'+fmt(E.totalIncome(state))+' / 4s';for(const b of document.querySelectorAll('[data-banner]'))b.disabled=syncBlocked()||state.gold<E.prices[b.dataset.banner][+b.dataset.count];for(const b of document.querySelectorAll('[data-kind]'))b.disabled=syncBlocked()||(b.dataset.kind==='trait'?state.rerolls<1:b.dataset.kind==='class'?state.rerolls<5:state.gold<100);$('convert').disabled=syncBlocked()||state.gold<1000;$('reset').disabled=syncBlocked();$('saveNow').disabled=syncBlocked()}
function render(){renderWallet();const c=state.characters[selected],r=E.roster[selected];sprite($('selectedPortrait'),selected);$('selectedPortrait').setAttribute('role','img');$('selectedPortrait').setAttribute('aria-label',r.name);$('selectedName').textContent=r.name+' · '+r.tier;$('selectedTrait').textContent=c.class+' / '+c.trait;$('selectedIncome').textContent=fmt(E.income(c,selected))+' gold per roster tick';$('selectedStats').replaceChildren();for(const [label,value] of [['Gold',c.gold],['Rate',c.rate],['Affinity',c.affinity]]){const cell=document.createElement('div'),small=document.createElement('small'),strong=document.createElement('strong');small.textContent=label;strong.textContent=value;cell.append(small,strong);$('selectedStats').append(cell)}
 renderCollectionIcons();renderChamber(c,r);
}
function renderCollectionIcons(){
 const count=state.characters.filter(c=>c.owned).length;
 $('collectionProgress').textContent=count+' of '+E.roster.length+' discovered';
 $('collectionMeter').style.setProperty('--completion',(100*count/E.roster.length)+'%');
 $('roster').replaceChildren();$('trainCharacter').replaceChildren();
 E.roster.forEach((r,i)=>{
  const char=state.characters[i],b=document.createElement('button');b.type='button';b.className='hero'+(char.owned?'':' locked');
  b.setAttribute('aria-pressed',String(char.owned&&selected===i));
  if(!char.owned){
   b.disabled=true;b.setAttribute('aria-label','Undiscovered warrior');b.title='Undiscovered warrior';
   const mystery=document.createElement('span');mystery.className='mystery-icon';mystery.textContent='?';mystery.setAttribute('aria-hidden','true');b.append(mystery);
  }else{
   b.setAttribute('aria-label',r.name+', '+r.tier);b.title=r.name+' · '+r.tier;
   const art=document.createElement('span');art.className='sprite';art.setAttribute('aria-hidden','true');sprite(art,i);b.style.setProperty('--rarity',rarity[r.tier]);b.append(art);
   b.onclick=()=>{select(i);if(typeof window.matchMedia==='function'&&window.matchMedia('(max-width:760px)').matches){$('characterPreview').scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}};
   const o=document.createElement('option');o.value=String(i);o.textContent=r.name+' · '+r.tier;$('trainCharacter').append(o);
  }
  $('roster').append(b);
 });
 $('trainCharacter').value=String(selected);
}
const attributeNames={trait:'Trait',class:'Class',gold:'Gold stat',rate:'Rate stat',affinity:'Affinity'};
function renderChamber(c,r){
 sprite($('rerollPortrait'),selected);$('rerollPortrait').setAttribute('aria-label',r.name);
 $('trainName').textContent=r.name;$('trainTier').textContent=r.tier;$('trainTier').style.setProperty('--rarity',rarity[r.tier]);
 $('trainInfo').textContent=c.class+' · '+c.trait;$('trainIncome').textContent=fmt(E.income(c,selected))+' gold per roster tick';
 $('valueTrait').textContent=c.trait;$('valueClass').textContent=c.class;
 for(const [id,value] of [['valueGold',c.gold],['valueRate',c.rate],['valueAffinity',c.affinity]])$(id).textContent=value+' / 6';
 $('trainStats').replaceChildren();
 for(const [label,value] of [['Gold',c.gold],['Rate',c.rate],['Affinity',c.affinity]]){const cell=document.createElement('div'),small=document.createElement('small'),strong=document.createElement('strong');small.textContent=label;strong.textContent=value;cell.append(small,strong);$('trainStats').append(cell)}
}
function clearRerollResult(){
 const result=$('rerollResult');result.dataset.shown='false';result.classList.remove('revealed');$('rerollResultTitle').textContent='Reroll result';$('rerollComparison').hidden=true;$('rerollBefore').textContent=$('rerollAfter').textContent='';$('rerollMessage').textContent='Your last change will appear here.';
}
function showRerollResult(kind,before,after){
 const result=$('rerollResult');const r=E.roster[selected];result.dataset.shown='true';result.style.setProperty('--result-color',rarity[r.tier]);$('rerollResultTitle').textContent=r.name+' · '+attributeNames[kind];$('rerollBefore').textContent=String(before);$('rerollAfter').textContent=String(after);$('rerollComparison').hidden=false;
 let description=before===after?'Attribute unchanged.':'Attribute updated.';
 if(typeof before==='number'&&after!==before)description=after>before?'Attribute increased.':'Attribute decreased.';
 $('rerollMessage').textContent=description+' '+(kind==='trait'?'1 reroll used.':kind==='class'?'5 rerolls used.':'100 gold used.');
 result.classList.remove('revealed');void result.offsetWidth;result.classList.add('revealed');
}
function applyReroll(kind){
 if(syncBlocked()||!Object.hasOwn(attributeNames,kind))return;
 const before=state.characters[selected][kind];
 if(['gold','rate','affinity'].includes(kind)&&before===6){
  if(state.gold<100){clearRerollResult();$('rerollMessage').textContent='Not enough in-game resources.';return}
  if(!window.confirm(E.roster[selected].name+' already has a maximum '+attributeNames[kind]+' of 6/6. Rerolling costs 100 gold and may lower this stat. Do you want to continue?')){
   say('Reroll canceled. Your 6/6 stat and gold are unchanged.');return
  }
 }
 const after=E.reroll(state,selected,kind);
 if(after===null){clearRerollResult();$('rerollMessage').textContent='Not enough in-game resources.';return}
 save();render();showRerollResult(kind,before,after);say('');
}
function initSummoningArt(){
 const art=window.ATHENYX_HALL||{};
 for(const [id,name] of [['standardArt','standard'],['specialArt','special']])if(typeof art[name]==='string')$(id).src=art[name];
 for(const [prop,name] of [['--hall-art','hall'],['--summon-frame','frame']])if(typeof art[name]==='string')document.documentElement.style.setProperty(prop,'url("'+art[name]+'")');
}
function clearSummoningResults(){
 const p=document.createElement('p');p.textContent='No summons yet. Your results will appear here.';$('results').replaceChildren(p);$('results').classList.add('empty-results');$('resultSummary').textContent='No results yet';
}
function renderSummoningResults(result){
 const results=$('results');results.replaceChildren();results.classList.remove('empty-results');
 const newCount=result.filter(item=>item.isNew).length;
 $('resultSummary').textContent=result.length+' '+(result.length===1?'summon':'summons')+' · '+newCount+' new';
 for(const item of result){
  const el=document.createElement('article'),frame=document.createElement('div'),n=document.createElement('strong'),tier=document.createElement('small'),status=document.createElement('small');
  el.className='reward';frame.className='reward-art';frame.setAttribute('aria-hidden','true');tier.className='reward-tier';status.className='reward-status';
  if(item.i>=0){
   const r=E.roster[item.i],art=document.createElement('span');art.className='sprite';sprite(art,item.i);frame.append(art);el.dataset.tier=r.tier;el.style.setProperty('--rarity',rarity[r.tier]);n.textContent=r.name;tier.textContent=r.tier;status.textContent=item.isNew?'New warrior':'Already owned';
  }else{el.classList.add('no-unlock');frame.textContent='—';n.textContent='No unlock';tier.textContent='No warrior';status.textContent='Roster unchanged'}
  el.append(frame,n,tier,status);results.append(el);
 }
}
function summon(banner,count){if(syncBlocked())return;const result=E.summon(state,banner,count);if(!result){say('Not enough in-game gold.');return}renderSummoningResults(result);save();render();say('Summoning complete. '+result.filter(x=>x.isNew).length+' new warriors added.')}
async function init(){try{const r=await fetch('/api/session',{cache:'no-store'});if(r.status===401){location.replace('/login.html');return}if(!r.ok)throw Error('Account unavailable. Reload to try again.');const user=await r.json();key='gado-athenyx-v1:'+user.id;cloud=window.AthenyxCloud.createCloud({
 request:(method,body)=>fetch('/api/athenyx-save',{method,cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true}:{})}),
 storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)},
 uuid:()=>crypto.randomUUID(),initial:E.initial,normalize:E.normalize,onStatus:syncStatus,onBlocked:()=>{renderWallet();$('reloadSave').hidden=false}
 });state=await cloud.load(key,user.id);document.documentElement.style.setProperty('--portraits','url("'+window.ATHENYX_SPRITES+'")');initSummoningArt();$('loading').hidden=true;$('game').hidden=false;render();for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>changeTab(b.dataset.tab);for(const b of document.querySelectorAll('[data-banner]'))b.onclick=()=>summon(b.dataset.banner,+b.dataset.count);for(const b of document.querySelectorAll('[data-kind]'))b.onclick=()=>applyReroll(b.dataset.kind);$('trainSelected').onclick=()=>changeTab('training');$('trainCharacter').onchange=()=>select(+$('trainCharacter').value);$('convert').onclick=()=>{if(!syncBlocked()&&E.convert(state)){save();render();say('Converted gold into one reroll.')}};$('reset').onclick=()=>{if(syncBlocked()||!confirm('Reset all Warriors of the Athenyx progress on your account? This will affect every device.'))return;state=E.initial();selected=0;clearSummoningResults();clearRerollResult();save();changeTab('collection');say('Game progress reset.')};$('saveNow').onclick=flushSave;$('reloadSave').onclick=()=>location.reload();timer=setInterval(()=>{if(!syncBlocked()&&tab==='collection'&&!document.hidden){E.tick(state);renderWallet();save(false)}},4000);cloudTimer=setInterval(flushSave,30000);document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSave()});window.addEventListener('pagehide',()=>{flushSave();clearInterval(timer);clearInterval(cloudTimer)});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});flushSave()}catch(e){$('loading').textContent=e.message}}
init();
