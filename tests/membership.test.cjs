'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {makeHandler}=require('../lib/membership.cjs');
const owner='The_onlygado',ownerPassword='fixture-owner-only-1234',memberPassword='fixture-member-only-5678',key='fixture-session-signing-secret-1234567890';
function setup(){
 const map=new Map();let seq=0;
 const store={async read(p){return map.has(p)?structuredClone(map.get(p)):null},async write(p,data,etag){const old=map.get(p);if(old?.etag!==etag){const e=new Error('conflict');e.conflict=true;throw e}map.set(p,{data:structuredClone(data),etag:String(++seq)})}};
 const handler=makeHandler(store,{GADO_OWNER_PASSWORD:ownerPassword,GADO_SESSION_SECRET:key});
 async function request(route,{method='GET',body,cookie='',origin='https://test.invalid',ip='127.0.0.1'}={}){
  const headers={host:'test.invalid',origin,cookie,'x-vercel-forwarded-for':ip};let output={status:200,headers:{}};
  const res={setHeader(k,v){output.headers[k.toLowerCase()]=v},status(n){output.status=n;return this},json(v){output.body=v;return this},end(v){output.body=v;return this}};
  await handler({method,body,headers,query:{path:route},url:'/'+route},res);return output;
 }
 const post=(route,body,cookie='',opts={})=>request(route,{method:'POST',body,cookie,...opts});
 const login=(username,password)=>post('api/login',{username,password});
 const getCookie=r=>r.headers['set-cookie'].split(';')[0];
 return {map,request,post,login,getCookie};
}
test('public login, private pages, direct games and assets',async()=>{const a=setup();assert.equal((await a.request('login.html')).status,200);for(const p of ['','index.html','games/limit-break/index.html','games/star-drift/game.js','branding/gado.svg','admin.html','GadoGeometry_Part_01/index.html']){const r=await a.request(p);assert.equal(r.status,303,p);assert.equal(r.headers.location,'/login.html')}assert.equal((await a.request('api/members')).status,401)});
test('owner login, secure cookie, greeting and rejected credentials',async()=>{const a=setup();assert.equal((await a.login(owner,'incorrect-password')).status,401);assert.equal((await a.login('not-owner',ownerPassword)).status,401);assert.equal((await a.login('',ownerPassword)).status,401);const r=await a.login(owner,ownerPassword);assert.equal(r.status,200);assert.equal(r.body.role,'owner');assert.match(r.headers['set-cookie'],/Secure; HttpOnly; SameSite=Strict/);const c=a.getCookie(r);assert.equal((await a.request('admin.html',{cookie:c})).status,200);assert.equal((await a.request('api/session',{cookie:c})).body.id,owner);assert.equal((await a.request('api/session',{cookie:c+'x'})).status,401);assert.equal((await a.request('index.html',{cookie:c})).status,200)});
test('member creation, private hash, uniqueness and greeting',async()=>{const a=setup(),c=a.getCookie(await a.login(owner,ownerPassword));const data={action:'save',id:'testmember',name:'Test Member',greeting:'Hello test!',password:memberPassword};const r=await a.post('api/members',data,c);assert.equal(r.status,200);assert.equal(r.body[0].greeting,'Hello test!');assert.equal('password' in r.body[0],false);assert.equal('passwordTag' in r.body[0],false);assert.ok(!JSON.stringify([...a.map.values()]).includes(memberPassword));assert.equal((await a.post('api/members',{...data,id:'other'},c)).status,409);assert.equal((await a.post('api/members',{...data,id:'weak',password:'123456'},c)).status,400);const m=await a.login('',memberPassword);assert.equal(m.status,200);assert.equal(m.body.name,'Test Member');assert.equal(m.body.role,'member');const mc=a.getCookie(m);assert.equal((await a.request('games/limit-break/index.html',{cookie:mc})).status,200);assert.equal((await a.request('games/star-drift/game.js',{cookie:mc})).status,200);assert.equal((await a.request('admin.html',{cookie:mc})).status,403);assert.equal((await a.post('api/members',data,mc)).status,403)});
test('greeting edits, password reset, revocation and logout',async()=>{const a=setup(),c=a.getCookie(await a.login(owner,ownerPassword));const data={action:'save',id:'person',name:'Person',password:memberPassword,greeting:'Hello'};await a.post('api/members',data,c);const mc=a.getCookie(await a.login('person',memberPassword));assert.equal((await a.post('api/members',{...data,password:'',greeting:'Updated'},c)).status,200);assert.equal((await a.request('api/session',{cookie:mc})).body.greeting,'Updated');assert.equal((await a.post('api/members',{...data,password:'fixture-changed-12345'},c)).status,200);assert.equal((await a.request('api/session',{cookie:mc})).status,401);assert.equal((await a.login('person',memberPassword)).status,401);const next=a.getCookie(await a.login('person','fixture-changed-12345'));assert.equal((await a.post('api/members',{action:'remove',id:'person'},c)).status,200);assert.equal((await a.request('api/session',{cookie:next})).status,401);assert.equal((await a.post('api/logout',{},c)).status,200);assert.equal((await a.request('api/session',{cookie:c})).status,401)});
test('origin protection, invalid paths, unsupported methods',async()=>{const a=setup(),c=a.getCookie(await a.login(owner,ownerPassword));assert.equal((await a.post('api/logout',{},c,{origin:'https://other.invalid'})).status,403);assert.equal((await a.request('../package.json',{cookie:c})).status,404);assert.equal((await a.request('lib/membership.cjs',{cookie:c})).status,404);assert.equal((await a.request('index.html',{method:'PUT',cookie:c})).status,405);assert.equal((await a.post('api/members',{action:'remove',id:'__proto__'},c)).status,400)});
test('login rate limit',async()=>{const a=setup();for(let i=0;i<10;i++)assert.equal((await a.login(owner,'incorrect-password')).status,401);assert.equal((await a.login(owner,ownerPassword)).status,429)});
test('expired session denied',async()=>{const a=setup();const c=a.getCookie(await a.login(owner,ownerPassword));for(const [k,v] of a.map){if(k.includes('/sessions/'))v.data.exp=Date.now()-1}assert.equal((await a.request('api/session',{cookie:c})).status,401)});

/* Browser game regression tests: validate the actual shipped animation manifest and loader. */
const vm=require('node:vm');
const gameRoot=path.join(__dirname,'..','GadoGeometry_Part_01','games','limit-break');
async function gameSource(){return fs.readFile(path.join(gameRoot,'index.html'),'utf8')}
test('Limit Break scripts parse and all 588 sprite files exist',async()=>{
 const html=await gameSource(),scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 for(const source of scripts)new vm.Script(source);
 const art=JSON.parse(html.split('window.ART=')[1].split(';</script>')[0]);
 const urls=[...new Set(JSON.stringify(art).match(/assets\/[a-f0-9]+\.webp/g))];
 assert.equal(Object.keys(art).length,12);assert.equal(urls.length,588);
 const remaining=new Set(urls.map(u=>u.split('/').pop()));
 for(let i=1;i<=7;i++){const dir=path.join(__dirname,'..','GadoGeometry_Part_'+String(i).padStart(2,'0'),'games','limit-break','assets');for(const name of await fs.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e}))remaining.delete(name)}
 assert.deepEqual([...remaining],[]);
});
test('Limit Break keeps the last visible fighter while a new frame is loading or fails',async()=>{
 const html=await gameSource(),source=html.slice(html.indexOf('const spriteQueue='),html.indexOf('function picture('));
 class MockImage{constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0}set src(v){this.url=v}load(){this.complete=true;this.naturalWidth=100;this.naturalHeight=200;this.onload?.()}fail(){this.onerror?.()}}
 const ctx=vm.createContext({Image:MockImage,images:new Map(),$:()=>null,setTimeout:()=>1,clearTimeout:()=>{}});
 vm.runInContext(source,ctx);
 const result=vm.runInContext(`
 const f={},set={idle:['idle']},info={base:set,select:'select',portrait:'portrait'},clip=['idle','walk'];
 const idle=image('idle');idle.load();
 const a=spriteFor(f,info,set,clip,0);
 const b=spriteFor(f,info,set,clip,1);
 const walk=image('walk');walk.fail();
 const c=spriteFor(f,info,set,clip,1);
 walk.load();
 const d=spriteFor(f,info,set,clip,1);
 [a===idle,b===idle,c===idle,d===walk,f.lastSprite===walk]
 `,ctx);
 assert.equal(JSON.stringify(result),'[true,true,true,true,true]');
 vm.runInContext("for(let i=0;i<40;i++)image('extra'+i)",ctx);
 assert.equal(vm.runInContext('activeSpriteLoads<=MAX_SPRITE_LOADS&&spriteQueue.length>0',ctx),true);
});

test('original Limit Break campaign, dialogue and Ability Forge run in the browser script',async()=>{
 const html=await gameSource(),art=JSON.parse(html.split('window.ART=')[1].split(';</script>')[0]),source=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
 class Element{
  constructor(){this.children=[];this.value='';this.hidden=false;this.style={setProperty(){}};this.classList={toggle(){}};this.parentElement={hidden:false};this.disabled=false}
  append(...v){this.children.push(...v)}
  replaceChildren(...v){this.children=v}
  add(o){this.children.push(o);if(this.children.length===1)this.value=String(o.value)}
  getContext(){return {}}
  addEventListener(){}
  focus(){}
  showModal(){this.open=true}
  close(){this.open=false}
 }
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
 get('mode').value='cpu';get('race').value='0';get('heroName').value='Astral Guardian';get('stage').value='sunset';get('difficulty').value='1';
 const context=vm.createContext({window:{ART:art,addEventListener(){},scrollTo(){}},document:{getElementById:get,createElement:()=>new Element()},Option:class{constructor(text,value){this.text=text;this.value=value}},Image:class{},confirm:()=>true,requestAnimationFrame(){},performance:{now:()=>0},setTimeout:()=>1,clearTimeout:()=>{}});
 vm.runInContext(source,context);
 const result=vm.runInContext(`
 const output=[];
 output.push(roster.length===12,chapters.map(c=>c[1]).join(',')==='0,1,2,0,1,2',traits.length===8);
 const m=getMove(roster[0],{blast:{pattern:1,name:'Test',focus:1,color:'#00ffff'}},false);
 output.push(m.name==='Test',m.cost===5,Math.abs(m.damage-4.5)<1e-9,m.color==='#00ffff');
 $('mode').value='story';$('race').value='2';refresh();output.push(p1===2,p2===0,formsUnlocked()===0);
 chapter=1;refresh();output.push(p2===1,formsUnlocked()===1);
 openForge();output.push($('forge').open,$('forgeSlots').children.length===2);$('forgeSave').onclick();output.push(!!storyLoadout);
 start(true);output.push($('introDialog').open,$('introP1').src===art.raien.portrait,$('introP2').src===art.ranji.portrait);$('introNext').onclick();$('introSkip').onclick();output.push(playing,fighters[0].r.id==='raien',fighters[1].r.id==='ranji');
 output.push(orbHits({x:200,y:40,r:10},{x:100,y:100},0,40));
 output.push(W===1400,H===760,GROUND===650,fighters[0].x===322,fighters[1].x===1078);
 const high={x:-500,y:-500},low={x:2000,y:2000};clampFighter(high);clampFighter(low);output.push(high.x===125,high.y===245,low.x===1275,low.y===650,low.y-high.y>400);
 fighters[0].hp=100;fighters[1].hp=0;end();output.push(chapter===2,finished);
 chapter=5;fighters[0].hp=100;fighters[1].hp=0;end();output.push(storyComplete,chapter===6);
 `,context);
 const checks=vm.runInContext('output',context);
 assert.ok(checks.every(Boolean),JSON.stringify(checks));
});

test('all three Limit Break backgrounds render and cache at native resolution',async()=>{
 const html=await gameSource(),source=html.slice(html.indexOf('const stageBackdropCache='),html.indexOf('function bar('));
 let layers=0,draws=0,painted=0;
 const gradient={addColorStop(){}};
 const canvasContext={save(){},restore(){},scale(x,y){assert.equal(x,1400/1100);assert.equal(y,760/620)},createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},arc(){},ellipse(){},stroke(){},fillRect(){painted++}};
 const sandbox=vm.createContext({W:1400,H:760,stage:'sunset',ctx:{drawImage(layer,x,y){assert.equal(layer.width,1400);assert.equal(layer.height,760);assert.equal(x,0);assert.equal(y,0);draws++}},document:{createElement(type){assert.equal(type,'canvas');layers++;return {getContext:()=>canvasContext}}}});
 vm.runInContext(source,sandbox);
 vm.runInContext("for(const id of ['sunset','moon','ember']){stage=id;terrain();terrain()}",sandbox);
 assert.equal(layers,3);assert.equal(draws,6);assert.ok(painted>0);
});

test('expanded arena browser dimensions and aspect ratios agree',async()=>{
 const html=await gameSource(),css=await fs.readFile(path.join(gameRoot,'style.css'),'utf8');
 assert.match(html,/<canvas id="arena" width="1400" height="760"/);
 assert.match(html,/1400 × 760/);
 assert.match(css,/aspect-ratio:1400\/760/);
 assert.doesNotMatch(css,/1100\s*\/\s*620/);
});

test('account requests require explicit owner approval and never expose password hashes',async()=>{
 const a=setup(),oc=a.getCookie(await a.login(owner,ownerPassword)),p='new-member-password-12345';
 const reg=await a.post('api/register',{id:'new_player',name:'New Player',password:p});
 assert.equal(reg.status,201);assert.equal(reg.body.status,'pending');assert.equal(reg.headers['set-cookie'],undefined);
 assert.equal((await a.login('new_player',p)).status,403);assert.equal((await a.login('',p)).status,401);
 assert.equal((await a.request('api/requests')).status,401);
 const pending=await a.request('api/requests',{cookie:oc});assert.equal(pending.status,200);assert.deepEqual(Object.keys(pending.body[0]).sort(),['id','name','requestedAt']);
 assert.equal((await a.request('api/members',{cookie:oc})).body.length,0);
 assert.equal((await a.post('api/members',{action:'save',id:'new_player',name:'Bypass'},oc)).status,409);
 assert.equal((await a.post('api/register',{id:'NEW_PLAYER',name:'Duplicate',password:'another-password-1234'})).status,409);
 assert.equal((await a.post('api/register',{id:'constructor',name:'Invalid',password:'another-password-1234'})).status,400);
 assert.equal((await a.post('api/requests',{id:'new_player',action:'approve'},oc)).status,200);
 const mc=a.getCookie(await a.login('new_player',p));
 assert.equal((await a.request('api/session',{cookie:mc})).body.id,'new_player');
 assert.equal((await a.login('',p)).status,401);
 assert.equal((await a.request('api/requests',{cookie:mc})).status,403);
 assert.equal((await a.post('api/requests',{id:'new_player',action:'reject'},mc)).status,403);
 const member=(await a.request('api/members',{cookie:oc})).body[0];assert.deepEqual(Object.keys(member).sort(),['greeting','id','name','role']);
 assert.equal((await a.post('api/register',{id:'reject_me',name:'Rejected',password:'rejected-password-1234'})).status,201);
 assert.equal((await a.post('api/requests',{id:'reject_me',action:'reject'},oc)).status,200);
 assert.equal((await a.login('reject_me','rejected-password-1234')).status,401);
 assert.ok(!JSON.stringify([...a.map.values()]).includes(p));
 const newPass='registered-new-password-4321';assert.equal((await a.post('api/password',{currentPassword:p,newPassword:newPass},mc)).status,200);assert.equal((await a.login('new_player',newPass,{ip:'127.0.0.2'})).status,200);
});
test('member password change and owner reset revoke old sessions and require correct current password',async()=>{
 const a=setup(),oc=a.getCookie(await a.login(owner,ownerPassword)),p='initial-member-password-1234',next='changed-member-password-1234',reset='owner-reset-password-1234';
 await a.post('api/members',{action:'save',id:'player',name:'Player',password:p},oc);
 const mc=a.getCookie(await a.login('player',p)),mc2=a.getCookie(await a.login('',p));
 assert.equal((await a.post('api/password',{currentPassword:'incorrect-password',newPassword:next},mc)).status,403);
 assert.equal((await a.post('api/password',{currentPassword:p,newPassword:ownerPassword},mc)).status,409);
 assert.equal((await a.post('api/password',{currentPassword:p,newPassword:next},mc,{origin:'https://other.invalid'})).status,403);
 assert.equal((await a.post('api/password',{currentPassword:p,newPassword:next},mc)).status,200);
 assert.equal((await a.request('api/session',{cookie:mc})).status,401);
 assert.equal((await a.request('api/session',{cookie:mc2})).status,401);
 assert.equal((await a.login('player',p)).status,401);
 const fresh=a.getCookie(await a.login('player',next));
 assert.equal((await a.post('api/members',{action:'save',id:'player',name:'Player',password:reset},oc)).status,200);
 assert.equal((await a.request('api/session',{cookie:fresh})).status,401);
 assert.equal((await a.login('',reset)).status,200);
 assert.ok(!JSON.stringify([...a.map.values()]).includes(reset));
});
test('registration, account settings and owner dashboard scripts parse',async()=>{
 for(const page of ['login.html','account.html','admin.html']){const html=await fs.readFile(path.join(gameRoot,'..','..',page),'utf8');for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);}
});

test('real Blob adapter accepts weak read ETags and retains conditional writes',async()=>{
 const {makeBlobStore}=require('../api/site.js');
 const blobs=new Map();let serial=0;
 const sdk={async get(name,opts){
  assert.equal(opts.access,'private');assert.equal(opts.useCache,false);
  const b=blobs.get(name);return b?{statusCode:200,stream:new Response(b.body).body,blob:{etag:'W/'+b.etag}}:null;
 },async put(name,body,opts){
  const old=blobs.get(name);
  assert.equal(opts.access,'private');assert.equal(opts.addRandomSuffix,false);
  if(old&&(!opts.allowOverwrite||opts.ifMatch!==old.etag)){const e=new Error('ETag mismatch');e.name='BlobPreconditionFailedError';throw e}
  if(!old&&opts.ifMatch){const e=new Error('ETag mismatch');e.name='BlobPreconditionFailedError';throw e}
  blobs.set(name,{body,etag:'"'+(++serial)+'"'});
 }};
 const store=makeBlobStore(async()=>sdk),handler=makeHandler(store,{GADO_OWNER_PASSWORD:ownerPassword,GADO_SESSION_SECRET:key});
 async function req(route,body,cookie=''){const out={headers:{},status:200};const res={setHeader(k,v){out.headers[k.toLowerCase()]=v},status(n){out.status=n;return this},json(v){out.body=v;return this},end(v){out.body=v;return this}};await handler({method:body?'POST':'GET',body,headers:{host:'test.invalid',origin:'https://test.invalid',cookie},query:{path:route},url:'/'+route},res);return out}
 const p='fixture-registration-password-456';
 const ownerLogin=await req('api/login',{username:owner,password:ownerPassword});assert.equal(ownerLogin.status,200);
 const oc=ownerLogin.headers['set-cookie'].split(';')[0];
 assert.equal((await req('api/register',{id:'newplayer',name:'New Player',password:p})).status,201);
 assert.equal((await req('api/requests',{id:'newplayer',action:'approve'},oc)).status,200);
 assert.equal((await req('api/members',{action:'save',id:'newplayer',name:'Edited Player',greeting:'Updated',password:''},oc)).status,200);
 const login=await req('api/login',{username:'newplayer',password:p});assert.equal(login.status,200);assert.equal(login.body.name,'Edited Player');
 assert.equal((await req('api/members',{action:'save',id:'newplayer',name:'Edited Player',password:'fixture-reset-password-567'},oc)).status,200);
 assert.equal((await req('api/login',{username:'newplayer',password:p})).status,401);
 assert.equal((await req('api/login',{username:'newplayer',password:'fixture-reset-password-567'})).status,200);
 const old=await store.read('membership/v1/members.json');await store.write('membership/v1/members.json',old.data,old.etag);
 await assert.rejects(store.write('membership/v1/members.json',{},old.etag),e=>e.conflict===true);
 assert.equal((await store.read('membership/v1/members.json')).data.newplayer.name,'Edited Player');
});

test('dedicated owner password reset keeps member profile intact and revokes previous login',async()=>{
 const a=setup(),oc=a.getCookie(await a.login(owner,ownerPassword));
 const old='legacy-member-password-123',next='replacement-member-password-123',reg='registered-member-password-123',regNext='registered-replacement-123';
 await a.post('api/members',{action:'save',id:'legacy',name:'Legacy Player',greeting:'Custom greeting',password:old},oc);
 const mc=a.getCookie(await a.login('',old));
 const reset=(id,password,cookie=oc)=>a.post('api/members',{action:'reset-password',id,password},cookie);
 assert.equal((await reset('legacy',next,mc)).status,403);
 assert.equal((await reset('legacy',next,'')).status,401);
 assert.equal((await reset('legacy','short')).status,400);
 assert.equal((await reset('legacy',old)).status,400);
 assert.equal((await reset('legacy',ownerPassword)).status,409);
 assert.equal((await reset('missing',next)).status,404);
 const result=await reset('legacy',next);assert.equal(result.status,200);
 assert.deepEqual(result.body.find(m=>m.id==='legacy'),{id:'legacy',name:'Legacy Player',greeting:'Custom greeting',role:'member'});
 assert.equal((await a.request('api/session',{cookie:mc})).status,401);
 assert.equal((await a.login('',old)).status,401);assert.equal((await a.login('',next)).status,200);
 await a.post('api/register',{id:'registered',name:'Registered',password:reg});
 assert.equal((await reset('registered',regNext)).status,409);
 assert.equal((await a.post('api/requests',{action:'approve',id:'registered'},oc)).status,200);
 const rc=a.getCookie(await a.login('registered',reg));
 assert.equal((await reset('registered',regNext)).status,200);
 assert.equal((await a.request('api/session',{cookie:rc})).status,401);
 assert.equal((await a.login('registered',reg)).status,401);
 assert.equal((await a.login('registered',regNext)).status,200);
 assert.equal((await a.login('',regNext)).status,401);
 const stored=JSON.stringify([...a.map.values()]);assert.ok(!stored.includes(next)&&!stored.includes(regNext));
});

const athenyxRoot=path.join(gameRoot,'..','athenyx');
const Athenyx=require('../GadoGeometry_Part_01/games/athenyx/engine.js');
test('Athenyx original 17 warriors, income, banner costs and draw tables',()=>{
 const E=Athenyx,s=E.initial();assert.equal(E.roster.length,17);
 assert.equal(s.characters.filter(c=>c.owned).length,1);assert.equal(E.totalIncome(s),50);assert.equal(E.tick(s),50);
 assert.equal(E.summon(s,'standard',1,()=>0),null);
 s.gold=10000;
 assert.deepEqual(E.summon(s,'standard',1,()=>0),[{i:1,isNew:true}]);assert.equal(s.gold,9500);
 assert.deepEqual(E.summon(s,'standard',1,()=>0),[{i:1,isNew:false}]);assert.equal(s.gold,9000);
 assert.equal(E.draw('standard',()=>.55),4);assert.equal(E.draw('special',()=>.55),9);
 assert.equal(E.draw('special',()=>.55,true),4);
 assert.equal(E.draw('standard',()=>.9992),15);
 assert.equal(E.draw('standard',()=>.9996),16);
 assert.equal(E.draw('standard',()=>.99995),-1);
 assert.equal(E.summon(s,'special',10,()=>.91).length,10);assert.equal(s.gold,0);
});
test('Athenyx class and stat rerolls, save validation and reset',()=>{
 const E=Athenyx,s=E.initial();s.gold=2000;s.rerolls=6;
 assert.equal(E.reroll(s,1,'gold',()=>.999),null);
 assert.equal(E.reroll(s,0,'trait',()=>.995),'Monarch');
 assert.equal(E.reroll(s,0,'class',()=>.99),'Archer');assert.equal(s.rerolls,0);
 assert.equal(E.reroll(s,0,'gold',()=>.99),6);assert.equal(E.reroll(s,0,'affinity',()=>.99),6);
 assert.equal(E.reroll(s,0,'rate',()=>.7),2);
 assert.equal(E.totalIncome(s),1350);
 assert.equal(E.convert(s),true);assert.equal(s.gold,700);assert.equal(s.rerolls,1);
 assert.deepEqual(E.normalize(JSON.parse(JSON.stringify(s))),s);
 const corrupted=E.normalize({gold:-1,rerolls:Infinity,characters:Array(17).fill({owned:false,gold:99,trait:'bad'})});
 assert.equal(corrupted.gold,0);assert.equal(corrupted.rerolls,0);assert.equal(corrupted.characters[0].owned,true);assert.equal(corrupted.characters[0].gold,1);
 assert.equal(E.initial().gold,0);
});
test('Athenyx browser assets parse, sprite sheet has all dimensions, and game is protected',async()=>{
 const html=await fs.readFile(path.join(athenyxRoot,'index.html'),'utf8');
 for(const file of ['engine.js','portraits.js','game.js']){assert.ok(html.includes('src="'+file+'"'));new vm.Script(await fs.readFile(path.join(athenyxRoot,file),'utf8'))}
 const c=vm.createContext({window:{}});vm.runInContext(await fs.readFile(path.join(athenyxRoot,'portraits.js'),'utf8'),c);
 const buf=Buffer.from(c.window.ATHENYX_SPRITES.split(',')[1],'base64');assert.equal(buf.length,211486);assert.equal(buf.toString('ascii',0,4),'RIFF');assert.equal(buf.readUInt32LE(4)+8,buf.length);assert.equal(buf.toString('ascii',8,12),'WEBP');assert.equal(buf.readUInt16LE(26)&0x3fff,1280);assert.equal(buf.readUInt16LE(28)&0x3fff,1024);assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),'ba498fe39a0e60b316ffb7c25fbac4dc7973609a6cdca085abd986fab87608a3');assert.match(html,/\.sprite\{[^}]*aspect-ratio:1[^}]*background-size:500% 400%/);assert.match(html,/\.portrait\{width:min\(256px,100%\)/);
 const a=setup(),route='games/athenyx/index.html';assert.equal((await a.request(route)).status,303);
 const oc=a.getCookie(await a.login(owner,ownerPassword));assert.equal((await a.request(route,{cookie:oc})).status,200);
 const library=(await a.request('index.html',{cookie:oc})).body.toString();assert.ok(library.includes('/games/athenyx/index.html'));assert.ok(library.includes('/games/limit-break/index.html'));assert.ok(library.includes('/games/star-drift/index.html'));
});

test('Athenyx summoning hall uses intact original artwork and renders labeled results',async()=>{
 const html=await fs.readFile(path.join(athenyxRoot,'index.html'),'utf8');
 assert.match(html,/src="summoning-art.js"/);
 for(const id of ['hallTitle','hallGold','standardArt','specialArt','resultSummary','results'])assert.ok(html.includes('id="'+id+'"'),id);
 for(const [banner,count] of [['standard',1],['standard',10],['special',1],['special',10]])assert.ok(html.includes('data-banner="'+banner+'" data-count="'+count+'"'));
 const elements=new Map();
 class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.textContent='';this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};const classes=new Set();this.classList={add:(k)=>classes.add(k),remove:(k)=>classes.delete(k),contains:(k)=>classes.has(k)}}append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children}setAttribute(k,v){this.attrs[k]=v}}
 const doc={documentElement:new Element('html'),getElementById:id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id)},createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
 const context=vm.createContext({window:{Athenyx},document:doc});
 vm.runInContext(await fs.readFile(path.join(athenyxRoot,'summoning-art.js'),'utf8'),context);
 const expected={hall:[152046,'56ef55096d962e697fbf001ae697ad4aef6397e690e4ad44193923ebda0f018c'],standard:[108206,'a7924d53c404ecf9fda217c936af7cd22efc13aa4f649c7d4ecc247229f3b776'],special:[83532,'6ddb678f1c9e4e31901e8f648f7c72b8439e1b1c1b0be8a729785f8de5e3eadb'],frame:[18686,'f5652636e5e7ea894dd205e2ed9fcbf5d35ccc18f4b61806c752b4544de748a7']};
 for(const [name,[size,hash]] of Object.entries(expected)){const data=context.window.ATHENYX_HALL[name];assert.match(data,/^data:image\/webp;base64,/);const buf=Buffer.from(data.split(',')[1],'base64');assert.equal(buf.length,size,name);assert.equal(buf.toString('ascii',8,12),'WEBP');assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),hash,name)}
 const js=await fs.readFile(path.join(athenyxRoot,'game.js'),'utf8');vm.runInContext(js.replace(/\ninit\(\);\s*$/,''),context);
 vm.runInContext('initSummoningArt(); renderWallet(); renderSummoningResults([{i:1,isNew:true},{i:16,isNew:false},{i:-1,isNew:false}]);',context);
 assert.equal(elements.get('standardArt').src,context.window.ATHENYX_HALL.standard);assert.equal(elements.get('specialArt').src,context.window.ATHENYX_HALL.special);assert.ok(doc.documentElement.styles['--hall-art']);assert.ok(doc.documentElement.styles['--summon-frame']);assert.equal(elements.get('hallGold').textContent,'0');
 const cards=elements.get('results').children;assert.equal(cards.length,3);assert.equal(cards[0].children[1].textContent,Athenyx.roster[1].name);assert.equal(cards[0].children[2].textContent,Athenyx.roster[1].tier);assert.equal(cards[0].children[3].textContent,'New warrior');assert.equal(cards[1].dataset.tier,'Secret');assert.equal(cards[1].children[3].textContent,'Already owned');assert.equal(cards[2].children[1].textContent,'No unlock');assert.equal(elements.get('resultSummary').textContent,'3 summons · 1 new');
 vm.runInContext('clearSummoningResults()',context);assert.equal(elements.get('resultSummary').textContent,'No results yet');assert.ok(elements.get('results').classList.contains('empty-results'));
 const a=setup();assert.equal((await a.request('games/athenyx/summoning-art.js')).status,303);const c=a.getCookie(await a.login(owner,ownerPassword));assert.equal((await a.request('games/athenyx/summoning-art.js',{cookie:c})).status,200);
});

test('Athenyx reroll chamber shows HD selected warrior, actual before and after values, costs and reset',async()=>{
 const html=await fs.readFile(path.join(athenyxRoot,'index.html'),'utf8');
 for(const id of ['chamberTitle','chamberGold','chamberRerolls','rerollPortrait','trainName','trainTier','trainCharacter','trainInfo','trainStats','trainIncome','valueTrait','valueClass','valueGold','valueRate','valueAffinity','convert','rerollResult','rerollBefore','rerollAfter','rerollMessage'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 assert.match(html,/#training\{[^}]*var\(--hall-art\)/);assert.match(html,/@media\(prefers-reduced-motion:reduce\)/);
 for(const kind of ['trait','class','gold','rate','affinity'])assert.equal((html.match(new RegExp('data-kind="'+kind+'"','g'))||[]).length,1);
 const elements=new Map(),saved=new Map();
 class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.textContent='';this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};const classes=new Set();this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)}}append(...c){this.children.push(...c)}replaceChildren(...c){this.children=c}setAttribute(k,v){this.attrs[k]=v}}
 const doc={documentElement:new Element('html'),getElementById:id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id)},createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
 let allow=false,rolls=0,random=.99;const prompts=[];const fixed={...Athenyx,reroll:(s,i,k)=>{rolls++;return Athenyx.reroll(s,i,k,()=>random)}};
 const ctx=vm.createContext({window:{Athenyx:fixed,confirm:m=>{prompts.push(m);return allow}},document:doc,localStorage:{setItem:(k,v)=>saved.set(k,v)}});
 const js=await fs.readFile(path.join(athenyxRoot,'game.js'),'utf8');vm.runInContext(js.replace(/\ninit\(\);\s*$/,''),ctx);
 vm.runInContext("key='fixture';state.gold=1000;state.characters[1].owned=true;render();applyReroll('gold')",ctx);
 assert.equal(elements.get('trainName').textContent,'Kale');assert.equal(elements.get('rerollPortrait').attrs['aria-label'],'Kale');assert.equal(elements.get('valueGold').textContent,'6 / 6');assert.equal(elements.get('rerollBefore').textContent,'1');assert.equal(elements.get('rerollAfter').textContent,'6');assert.equal(elements.get('chamberGold').textContent,'900');assert.equal(elements.get('rerollMessage').textContent,'Attribute increased. 100 gold used.');assert.equal(JSON.parse(saved.get('fixture')).characters[0].gold,6);
 assert.equal(prompts.length,0);
 const snapshot=saved.get('fixture');vm.runInContext("applyReroll('gold')",ctx);assert.equal(prompts.length,1);assert.match(prompts[0],/6\/6.*100 gold.*lower/);assert.equal(rolls,1);assert.equal(vm.runInContext('state.gold',ctx),900);assert.equal(saved.get('fixture'),snapshot);assert.equal(elements.get('valueGold').textContent,'6 / 6');
 for(const kind of ['rate','affinity']){
  vm.runInContext("state.characters[0]."+kind+"=6;render();applyReroll('"+kind+"')",ctx);assert.equal(vm.runInContext('state.characters[0].'+kind,ctx),6);assert.equal(vm.runInContext('state.gold',ctx),900);assert.equal(rolls,1);
 }
 assert.equal(prompts.length,3);
 allow=true;vm.runInContext("applyReroll('gold')",ctx);assert.equal(prompts.length,4);assert.equal(rolls,2);assert.equal(elements.get('rerollMessage').textContent,'Attribute unchanged. 100 gold used.');
 random=0;vm.runInContext("applyReroll('rate')",ctx);assert.equal(prompts.length,5);assert.equal(vm.runInContext('state.characters[0].rate',ctx),1);assert.equal(vm.runInContext('state.gold',ctx),700);
 vm.runInContext("state.gold=0;applyReroll('affinity')",ctx);assert.equal(prompts.length,5);assert.equal(rolls,3);assert.equal(vm.runInContext('state.characters[0].affinity',ctx),6);assert.equal(elements.get('rerollMessage').textContent,'Not enough in-game resources.');random=.99;
 vm.runInContext("select(1)",ctx);assert.equal(elements.get('trainName').textContent,Athenyx.roster[1].name);assert.equal(elements.get('rerollPortrait').styles['--x'],'25%');assert.equal(elements.get('rerollComparison').hidden,true);assert.equal(elements.get('trainCharacter').value,'1');
 vm.runInContext("applyReroll('trait')",ctx);assert.equal(elements.get('rerollMessage').textContent,'Not enough in-game resources.');assert.equal(vm.runInContext('state.rerolls',ctx),0);
 vm.runInContext("state.rerolls=5;applyReroll('class')",ctx);assert.equal(elements.get('valueClass').textContent,'Archer');assert.equal(elements.get('chamberRerolls').textContent,'0');assert.equal(elements.get('rerollAfter').textContent,'Archer');
 vm.runInContext("clearRerollResult()",ctx);assert.equal(elements.get('rerollResult').dataset.shown,'false');assert.equal(elements.get('rerollComparison').hidden,true);
});

test('Athenyx roster uses icon-only discovered slots and never renders locked character identity or art',async()=>{
 const html=await fs.readFile(path.join(athenyxRoot,'index.html'),'utf8');
 for(const id of ['collectionProgress','collectionMeter','rosterTitle','characterPreview','selectedPortrait'])assert.ok(html.includes('id="'+id+'"'));
 const elements=new Map(),saved=new Map();
 class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.textContent='';this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};const classes=new Set();this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)}}append(...c){this.children.push(...c)}replaceChildren(...c){this.children=c}setAttribute(k,v){this.attrs[k]=v}}
 const doc={documentElement:new Element('html'),getElementById:id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id)},createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
 const ctx=vm.createContext({window:{Athenyx},document:doc,localStorage:{setItem:(k,v)=>saved.set(k,v)}});
 const js=await fs.readFile(path.join(athenyxRoot,'game.js'),'utf8');vm.runInContext(js.replace(/\ninit\(\);\s*$/,''),ctx);
 vm.runInContext("key='fixture';render()",ctx);
 let slots=elements.get('roster').children;assert.equal(slots.length,17);assert.equal(slots[0].children.length,1);assert.equal(slots[0].children[0].className,'sprite');assert.equal(slots[0].attrs['aria-label'],'Kale, Common');assert.equal(slots[0].attrs['aria-pressed'],'true');
 for(const slot of slots.slice(1)){assert.equal(slot.disabled,true);assert.equal(slot.attrs['aria-label'],'Undiscovered warrior');assert.equal(slot.title,'Undiscovered warrior');assert.equal(slot.children.length,1);assert.equal(slot.children[0].className,'mystery-icon');assert.equal(slot.children[0].textContent,'?');assert.deepEqual(slot.children[0].styles,{});assert.equal(slot.onclick,undefined);assert.equal(slot.attrs['aria-pressed'],'false')}
 assert.equal(elements.get('trainCharacter').children.length,1);assert.equal(elements.get('collectionProgress').textContent,'1 of 17 discovered');
 vm.runInContext('select(16)',ctx);assert.equal(elements.get('selectedName').textContent,'Kale · Common');
 vm.runInContext("state.characters[1].owned=true;render()",ctx);
 slots=elements.get('roster').children;assert.equal(slots[1].children[0].className,'sprite');assert.notEqual(slots[1].disabled,true);assert.equal(elements.get('collectionProgress').textContent,'2 of 17 discovered');slots[1].onclick();assert.equal(elements.get('selectedName').textContent,Athenyx.roster[1].name+' · '+Athenyx.roster[1].tier);assert.equal(elements.get('selectedPortrait').styles['--x'],'25%');assert.equal(elements.get('roster').children[1].attrs['aria-pressed'],'true');assert.equal(elements.get('trainCharacter').children.length,2);
 vm.runInContext("state=E.initial();selected=0;render()",ctx);assert.equal(elements.get('roster').children[1].children[0].className,'mystery-icon');assert.equal(elements.get('trainCharacter').children.length,1);
});

test('Athenyx account saves require the signed-in account, validate data, reject stale writes and survive password resets',async()=>{
 const a=setup(),route='api/athenyx-save',oc=a.getCookie(await a.login(owner,ownerPassword));
 assert.equal((await a.request(route)).status,401);assert.equal((await a.post(route,{})).status,401);
 const profile={action:'save',id:'cloudplayer',name:'Cloud Player',password:memberPassword};
 assert.equal((await a.post('api/members',profile,oc)).status,200);
 const c=a.getCookie(await a.login('cloudplayer',memberPassword));
 const load=async cookie=>(await a.request(route,{cookie})).body;
 const start=await load(c);assert.equal(start.accountId,'cloudplayer');assert.equal(start.state,null);assert.equal(start.revision,null);assert.equal(start.allowLegacy,false);
 const progress=Athenyx.initial();progress.gold=12345;progress.rerolls=8;progress.characters[2].owned=true;progress.characters[2].gold=6;
 const packet={scope:start.scope,baseRevision:null,revision:crypto.randomUUID(),state:progress};
 assert.equal((await a.post(route,packet,c,{origin:'https://wrong.invalid'})).status,403);
 assert.equal((await a.post(route,{...packet,state:{...progress,gold:-1}},c)).status,400);
 assert.equal((await a.post(route,{...packet,state:{...progress,characters:[]}},c)).status,400);
 assert.equal((await a.post(route,{...packet,scope:(await load(oc)).scope},c)).status,400);
 assert.equal((await a.post(route,packet,c)).status,200);
 assert.equal((await a.post(route,packet,c)).status,200);
 assert.equal((await a.post(route,{...packet,state:{...progress,gold:20}},c)).status,409);
 assert.equal((await a.post(route,{...packet,revision:crypto.randomUUID()},c)).status,409);
 assert.deepEqual((await load(c)).state,progress);assert.equal((await load(oc)).state,null);
 const otherDevice=a.getCookie(await a.login('cloudplayer',memberPassword));assert.deepEqual((await load(otherDevice)).state,progress);
 const next={...packet,baseRevision:packet.revision,revision:crypto.randomUUID(),state:{...progress,gold:23456}};
 const rival={...next,revision:crypto.randomUUID(),state:{...progress,gold:34567}};
 const outcomes=await Promise.all([a.post(route,next,c),a.post(route,rival,otherDevice)]);assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);
 const final=await load(c);assert.equal(final.state.gold,outcomes[0].status===200?23456:34567);
 assert.equal((await a.post('api/members',{action:'reset-password',id:'cloudplayer',password:'fixture-cloud-changed-9876'},oc)).status,200);
 assert.equal((await a.request(route,{cookie:c})).status,401);
 const fresh=a.getCookie(await a.login('cloudplayer','fixture-cloud-changed-9876'));assert.deepEqual((await load(fresh)).state,final.state);
 assert.equal((await a.post('api/members',{action:'remove',id:'cloudplayer'},oc)).status,200);
 assert.equal((await a.post('api/members',profile,oc)).status,200);
 const replacement=a.getCookie(await a.login('cloudplayer',memberPassword));const empty=await load(replacement);assert.notEqual(empty.scope,start.scope);assert.equal(empty.state,null);assert.equal(empty.allowLegacy,false);
 assert.equal((await a.post(route,next,replacement)).status,400);
});
test('Athenyx browser sync migrates legacy saves, retries lost acknowledgements, and protects newer cloud progress',async()=>{
 const {createCloud}=require('../GadoGeometry_Part_01/games/athenyx/cloud-save.js');
 const a=setup(),c=a.getCookie(await a.login(owner,ownerPassword)),route='api/athenyx-save';
 const response=r=>({ok:r.status>=200&&r.status<300,status:r.status,json:async()=>r.body});
 const server=async(method,body)=>response(method==='GET'?await a.request(route,{cookie:c}):await a.post(route,body,c));
 const legacy=Athenyx.initial();legacy.gold=5000;legacy.characters[1].owned=true;legacy.characters[1].affinity=6;
 const map=new Map([['legacy',JSON.stringify(legacy)]]),messages=[];const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 let lost=false,blocked=false;
 const make=(store=storage,request=server)=>createCloud({request,storage:store,uuid:crypto.randomUUID,initial:Athenyx.initial,normalize:Athenyx.normalize,onStatus:s=>messages.push(s),onBlocked:()=>blocked=true});
 const first=make(storage,async(method,body)=>{const res=await server(method,body);if(method==='POST'&&!lost){lost=true;throw Error('lost acknowledgement')}return res});
 assert.deepEqual(await first.load('legacy',owner),legacy);
 assert.equal(await first.flush(),false);assert.equal(first.isDirty(),true);
 assert.equal(await first.flush(),true);assert.equal(first.isDirty(),false);assert.match(messages.at(-1),/saved to your account/);
 const device=make({getItem:()=>null,setItem:()=>{}});assert.deepEqual(await device.load('legacy',owner),legacy);
 const next={...legacy,gold:9000};device.change(next);assert.equal(await device.flush(),true);
 first.change({...legacy,gold:8000});assert.equal(await first.flush(),false);assert.equal(first.isBlocked(),true);assert.equal(blocked,true);
 const recovered=make();assert.deepEqual(await recovered.load('legacy',owner),next);assert.ok([...map.keys()].some(k=>k.endsWith(':conflict')));
 const pending={...next,gold:9500};recovered.change(pending);
 const reload=make();assert.deepEqual(await reload.load('legacy',owner),pending);assert.equal(await reload.flush(),true);
 assert.equal((await a.request(route,{cookie:c})).body.state.gold,9500);
 await assert.rejects(make().load('legacy','someone-else'),/Account changed/);
 const html=await fs.readFile(path.join(athenyxRoot,'index.html'),'utf8');assert.match(html,/src="cloud-save.js"/);assert.match(html,/id="saveNow"/);assert.match(html,/id="accountSaveStatus"/);
 new vm.Script(await fs.readFile(path.join(athenyxRoot,'cloud-save.js'),'utf8'));
});

test('Athenyx sync queues changes made while a save is in flight',async()=>{
 const {createCloud}=require('../GadoGeometry_Part_01/games/athenyx/cloud-save.js');
 const initial=Athenyx.initial();let record=null,posts=0,release,finished;
 const gate=new Promise(resolve=>release=resolve),done=new Promise(resolve=>finished=resolve);
 const request=async(method,packet)=>{
  if(method==='GET')return {ok:true,status:200,json:async()=>({accountId:'test',scope:'scope',revision:null,state:null,allowLegacy:false})};
  posts++;if(posts===1)await gate;
  assert.equal(packet.baseRevision,record?.revision??null);record=structuredClone(packet);
  return {ok:true,status:200,json:async()=>({revision:packet.revision})};
 };
 const sync=createCloud({request,storage:{getItem:()=>null,setItem:()=>{}},uuid:crypto.randomUUID,initial:Athenyx.initial,normalize:Athenyx.normalize,onStatus:s=>{if(posts===2&&s==='Progress saved to your account.')finished()}});
 await sync.load('legacy','test');sync.change({...initial,gold:100});const first=sync.flush();
 sync.change({...initial,gold:250});void sync.flush();release();await first;await done;
 assert.equal(posts,2);assert.equal(record.state.gold,250);assert.equal(sync.isDirty(),false);
});
