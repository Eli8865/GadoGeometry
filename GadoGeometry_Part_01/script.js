'use strict';
const $=id=>document.getElementById(id),search=$('search'),cards=[...document.querySelectorAll('.game')],filters=[...document.querySelectorAll('[data-filter]')];
const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let category='all';
const compatible=card=>card.dataset.device==='all'||card.dataset.device===(mobile?'mobile':'pc');
function updateLibrary(){
 const query=search.value.trim().toLowerCase();let visible=0;
 for(const card of cards){const match=category==='all'||category===card.dataset.category||(category==='compatible'&&compatible(card));card.hidden=!(match&&card.dataset.name.includes(query));if(!card.hidden)visible++}
 $('count').textContent=visible+' '+(visible===1?'game':'games');$('empty').hidden=visible!==0;
}
search.addEventListener('input',updateLibrary);
filters.forEach(button=>button.addEventListener('click',()=>{category=button.dataset.filter;filters.forEach(f=>{f.classList.toggle('active',f===button);f.setAttribute('aria-pressed',String(f===button))});updateLibrary()}));
$('deviceLabel').textContent=mobile?'Mobile / tablet detected':'Desktop / laptop detected';
for(const card of cards){if(!compatible(card)){card.classList.add('unavailable');card.querySelectorAll('a').forEach(a=>{a.removeAttribute('href');a.setAttribute('aria-disabled','true');a.removeAttribute('aria-label');if(a.classList.contains('launch'))a.textContent=card.dataset.device==='pc'?'PC only — unavailable on mobile':'Mobile only — unavailable on PC'})}}
if(mobile){
 $('featureTitle').replaceChildren(document.createTextNode('Star '),Object.assign(document.createElement('em'),{textContent:'Drift'}));
 $('featureDescription').textContent='Navigate a starfield, dodge asteroids and chase a new survival record. Play with your touchscreen.';
 $('featureDevice').textContent='PC + MOBILE';$('featureGenre').textContent='Arcade · 1 player';
 $('featurePlay').href='/games/star-drift/index.html';$('featureArt').href='/games/star-drift/index.html';$('featureImage').src='/branding/star-drift.svg';$('featureImage').alt='Star Drift';
}
updateLibrary();
async function session(){
 try{const r=await fetch('/api/session',{cache:'no-store'});if(r.status===401){location.replace('/login.html');return}if(!r.ok)throw Error('Unable to load your account. Reload to try again.');const u=await r.json();$('greeting').textContent=u.greeting||'Welcome back!';$('displayName').textContent=u.name||'Member';$('avatar').textContent=(u.name||'G').charAt(0).toUpperCase();$('roleLabel').textContent=u.role==='owner'?'Owner':'Member';$('adminLink').hidden=u.role!=='owner'}catch(e){$('sessionStatus').textContent=e.message}
}
$('logout').addEventListener('click',async()=>{const b=$('logout');b.disabled=true;try{const r=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok&&r.status!==401)throw Error('Logout failed. Please try again.');location.replace('/login.html')}catch(e){$('sessionStatus').textContent=e.message;b.disabled=false}});
session();
