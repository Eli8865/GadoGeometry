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
