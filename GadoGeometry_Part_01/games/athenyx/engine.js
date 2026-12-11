'use strict';
(function(root){
 const names=['Kale','Reimu','Alfa','Almu','Einheart','Niho','Rukia','Belga','Meguma','Ragna','Eclair','Ainz','Elphera','Mordecai','Khaos','Alphirex','Marcellius'];
 const tiers=['Common','Rare','Epic','Legendary','Secret'];
 const classes=['Warrior','Thief','Mage','Archer'];
 const traits=['Commoner','Advanced','Expert','Master','Legend','Monarch'];
 const defaults=['Warrior','Thief','Thief','Warrior','Archer','Mage','Warrior','Thief','Thief','Thief','Thief','Thief','Warrior','Thief','Warrior','Archer','Archer'];
 const bases=[50,100,250,150,100,450,400,700,550,1550,2800,2100,5750,8100,6300,19000,26700.42];
 const ranks=['WTAM','ATMW','WAMT','MTAW','WMTA','TAMW','AWMT','WAMT','MWAT','AWMT','MWAT','WMAT','MATW','WAMT','AMTW','WMTA','MWTA'];
 const roster=names.map((name,i)=>({name,tier:tiers[i<5?0:i<9?1:i<12?2:i<15?3:4],base:bases[i],order:ranks[i],defaultClass:defaults[i]}));
 const standard=[150,300,450,600,650,725,800,875,930,965,990,993,996,1000,1000.45,1000.9],special=[50,100,150,200,275,350,425,550,650,750,900,930,960,1000,1000.45,1000.9];
 const prices={standard:{1:500,10:4500},special:{1:1000,10:9000}};
 function initial(){return {gold:0,rerolls:0,characters:roster.map((r,i)=>({owned:i===0,trait:'Commoner',class:r.defaultClass,gold:1,rate:1,affinity:1}))}}
 function normalize(s){
  const fresh=initial();if(!s||typeof s!=='object'||!Array.isArray(s.characters)||s.characters.length!==17)return fresh;
  const number=(v,cap)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(cap,v)):0;
  fresh.gold=number(s.gold,1e15);fresh.rerolls=Math.floor(number(s.rerolls,1e9));
  fresh.characters.forEach((c,i)=>{const v=s.characters[i];if(!v||typeof v!=='object')return;c.owned=i===0||v.owned===true;if(traits.includes(v.trait))c.trait=v.trait;if(classes.includes(v.class))c.class=v.class;for(const k of ['gold','rate','affinity'])if(Number.isInteger(v[k])&&v[k]>=1&&v[k]<=6)c[k]=v[k]});
  return fresh;
 }
 function income(c,i){if(!c.owned)return 0;const pos=roster[i].order.indexOf(c.class[0]);return roster[i].base*c.gold*c.affinity*(pos===0&&i>=15?3:[1,.9,.75,.65][pos]||0)}
 const totalIncome=s=>s.characters.reduce((v,c,i)=>v+income(c,i),0);
 function tick(s){s.gold=Math.min(1e15,s.gold+totalIncome(s));return s.gold}
 function draw(banner,random=Math.random,batch=false){const r=random()*1000+1;const n=(banner==='special'&&!batch?special:standard).findIndex(x=>r<x);return n===-1?-1:n+1}
 function summon(s,banner,count,random=Math.random){const cost=prices[banner]?.[count];if(!cost||s.gold<cost)return null;s.gold-=cost;return Array.from({length:count},()=>{const i=draw(banner,random,count===10),isNew=i>=0&&!s.characters[i].owned;if(i>=0)s.characters[i].owned=true;return {i,isNew}})}
 function convert(s){if(s.gold<1000)return false;s.gold-=1000;s.rerolls++;return true}
 function reroll(s,i,kind,random=Math.random){
  const c=s.characters[i];if(!c?.owned)return null;
  if(kind==='class'){if(s.rerolls<5)return null;s.rerolls-=5;c.class=classes[Math.floor(random()*4)];return c.class}
  if(kind==='trait'){if(s.rerolls<1)return null;s.rerolls--;const n=Math.floor(random()*1000)+1,j=[600,850,900,950,990,1000].findIndex(x=>n<x);if(j>=0)c.trait=traits[j];return c.trait}
  if(!['gold','rate','affinity'].includes(kind)||s.gold<100)return null;s.gold-=100;const n=Math.floor(random()*1000)+1,j=[500,750,875,950,985,1000].findIndex(x=>n<x);if(j>=0)c[kind]=j+1;return c[kind]
 }
 const api={roster,classes,traits,prices,initial,normalize,income,totalIncome,tick,draw,summon,convert,reroll};if(typeof module==='object'&&module.exports)module.exports=api;else root.Athenyx=api;
})(typeof window==='undefined'?globalThis:window);
