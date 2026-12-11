'use strict';
const crypto=require('node:crypto'),fs=require('node:fs/promises'),path=require('node:path');
const {promisify}=require('node:util');
const Athenyx=require('../GadoGeometry_Part_01/games/athenyx/engine.js');
const revisionValid=v=>v===null||(typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v));
function validGameState(s){return !!s&&typeof s==='object'&&Number.isFinite(s.gold)&&s.gold>=0&&s.gold<=1e15&&Number.isSafeInteger(s.rerolls)&&s.rerolls>=0&&s.rerolls<=1e9&&Array.isArray(s.characters)&&s.characters.length===17&&s.characters.every((c,i)=>c&&typeof c.owned==='boolean'&&(i!==0||c.owned)&&Athenyx.classes.includes(c.class)&&Athenyx.traits.includes(c.trait)&&['gold','rate','affinity'].every(k=>Number.isInteger(c[k])&&c[k]>=1&&c[k]<=6))}
const scrypt=promisify(crypto.scrypt);
const OWNER='The_onlygado', COOKIE='__Host-gado', PREFIX='membership/v1/';
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(s);
const memberId=id=>validId(id)&&id.toLowerCase()!==OWNER.toLowerCase()&&!['__proto__','constructor','prototype'].includes(id.toLowerCase());
const approved=m=>!!m&&m.status!=='pending'&&memberId(m.id);
const own=(o,id)=>Object.hasOwn(o,id)?o[id]:null;
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const hash=async p=>{const salt=crypto.randomBytes(16).toString('hex');return salt+':'+(await scrypt(p,salt,64)).toString('hex')};
const verify=async(p,h)=>{if(!validPassword(p)||typeof h!=='string')return false;const [salt,key]=h.split(':');return !!key&&equal((await scrypt(p,salt,64)).toString('hex'),key)};
const ownerProfile={id:OWNER,name:'Elijah',role:'owner',greeting:'Welcome back, Elijah! The arcade is yours.'};
const publicMember=m=>({id:m.id,name:m.name,greeting:m.greeting,role:m.role||'member'});
const mac=(key,s)=>crypto.createHmac('sha256',key).update(s).digest('base64url');
const cookie=(value,age)=>COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
function makeHandler(store,env=process.env,root=process.cwd()){
 const key=env.GADO_SESSION_SECRET,ownerPassword=env.GADO_OWNER_PASSWORD;
 const configured=()=>typeof key==='string'&&key.length>=32&&validPassword(ownerPassword);
 const read=async p=>store.read(PREFIX+p);
 const write=async(p,data,etag)=>store.write(PREFIX+p,data,etag);
 async function session(req){
  const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));
  if(!raw)return null;
  const [id,sig,extra]=raw.slice(COOKIE.length+1).split('.');
  if(extra||!id||!/^[a-f0-9]{48}$/.test(id)||!sig||!equal(mac(key,id),sig))return null;
  const s=(await read('sessions/'+id+'.json'))?.data;
  if(!s||s.revoked||s.exp<=Date.now())return null;
  if(s.user===OWNER)return s.version===mac(key,ownerPassword)?{id,profile:ownerProfile,saveIdentity:'owner',legacySave:true}:null;
  if(!validId(s.user))return null;
  const m=own((await read('members.json'))?.data||{},s.user);
  return approved(m)&&m.version===s.version?{id,profile:publicMember(m),saveIdentity:m.saveId?'member-'+m.saveId:'legacy-'+m.id,legacySave:!m.saveId}:null;
 }
 async function rate(req,scope='login'){
  const ip=String(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
  const p='rate/'+mac(key,scope==='login'?ip:scope+':'+ip)+'-'+Math.floor(Date.now()/900000)+'.json';
  for(let i=0;i<4;i++){const old=await read(p);const count=old?.data?.count||0;if(count>=10)return false;
   try{await write(p,{count:count+1},old?.etag);return true}catch(e){if(!e.conflict)throw e}}
  return false;
 }
 async function serve(file,res,head){
  if(!/^[a-zA-Z0-9_./-]+$/.test(file)||file.split('/').some(x=>x==='..'||x==='.'||!x))return res.status(404).end();
  const ext=path.extname(file).toLowerCase(),types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.json':'application/json','.mp3':'audio/mpeg','.wav':'audio/wav'};
  if(!types[ext])return res.status(404).end();
  for(let i=1;i<=7;i++){
   const target=path.join(root,'GadoGeometry_Part_'+String(i).padStart(2,'0'),file);
   try{const data=await fs.readFile(target);res.setHeader('Content-Type',types[ext]);return head?res.end():res.end(data)}catch(e){if(e.code!=='ENOENT'&&e.code!=='ENOTDIR')throw e}
  }
  return res.status(404).end();
 }
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  const json=(status,data)=>res.status(status).json(data);
  const redirect=url=>{res.setHeader('Location',url);return res.status(303).end()};
  try{
   const raw=req.query?.path??new URL(req.url,'https://local.invalid').pathname.slice(1);
   if(typeof raw!=='string'||raw.length>300)return json(400,{error:'Invalid path'});
   const route=raw.replace(/^\/+|\/+$/g,'');
   const post=req.method==='POST',get=req.method==='GET'||req.method==='HEAD';
   if(!get&&!post)return json(405,{error:'Method not allowed'});
   if(post&&req.headers.origin!=='https://'+req.headers.host)return json(403,{error:'Invalid origin'});
   if(route==='login.html'&&get)return await serve('login.html',res,req.method==='HEAD');
   if(route==='api/setup-status'&&get&&env.VERCEL_ENV==='preview')return json(200,{ownerPasswordReady:validPassword(ownerPassword),sessionSecretReady:typeof key==='string'&&key.length>=32,storageConnected:!!env.BLOB_READ_WRITE_TOKEN});
   if(!configured())return json(503,{error:'Account setup required'});
   if(route==='api/register'&&post){
    if(!await rate(req,'register'))return json(429,{error:'Too many requests. Try again later.'});
    const {id,name,password}=req.body||{};
    if(!memberId(id)||!clean(name,60)||!validPassword(password))return json(400,{error:'Choose a username, display name and a unique password of 12–128 characters.'});
    const old=await read('members.json'),members=Object.assign(Object.create(null),old?.data||{});
    if(Object.keys(members).some(x=>x.toLowerCase()===id.toLowerCase()))return json(409,{error:'Username unavailable.'});
    if(Object.values(members).filter(m=>m.status==='pending').length>=50)return json(409,{error:'Requests are temporarily full. Contact the owner.'});
    // Self-registered accounts require a username. Do not expose a password-existence oracle on public registration.
    members[id]={id,name:clean(name,60),greeting:'Welcome back, '+clean(name,60)+'!',password:await hash(password),loginWithUsername:true,saveId:crypto.randomUUID(),version:crypto.randomUUID(),status:'pending',requestedAt:new Date().toISOString()};
    try{await write('members.json',members,old?.etag)}catch(e){if(e.conflict)return json(409,{error:'Please retry your request.'});throw e}
    return json(201,{status:'pending',message:'Request sent. You can sign in after the owner approves your account.'});
   }
   if(route==='api/login'&&post){
    if(!await rate(req))return json(429,{error:'Too many attempts. Try again later.'});
    const {username,password}=req.body||{};
    if(!validPassword(password)||(username!==''&&!validId(username)))return json(401,{error:'Invalid credentials'});
    let user,version;
    if(username===OWNER){if(equal(mac(key,password),mac(key,ownerPassword))){user=ownerProfile;version=mac(key,ownerPassword)}}
    else{const members=(await read('members.json'))?.data||{};const tag=mac(key,'member-password:'+password);const m=username?own(members,username):Object.values(members).find(x=>!x.loginWithUsername&&x.passwordTag&&equal(x.passwordTag,tag));if(m&&memberId(m.id)&&await verify(password,m.password)){if(m.status==='pending')return json(403,{error:'Your account request is awaiting owner approval.'});if(approved(m)){user=publicMember(m);version=m.version}}}
    if(!user)return json(401,{error:'Invalid credentials'});
    const id=crypto.randomBytes(24).toString('hex');
    await write('sessions/'+id+'.json',{user:user.id,version,exp:Date.now()+3600000});
    res.setHeader('Set-Cookie',cookie(id+'.'+mac(key,id),3600));return json(200,user);
   }
   const active=await session(req);
   if(!active){if(route.startsWith('api/'))return json(401,{error:'Sign in required'});return redirect('/login.html')}
   const user=active.profile;
   if(route==='api/session'&&get)return json(200,user);
   if(route==='api/athenyx-save'){
    // The authenticated account alone determines the private storage path.
    const scope=crypto.createHash('sha256').update(active.saveIdentity).digest('hex');
    const p='saves/athenyx/'+scope+'.json',old=await read(p);
    if(get)return json(200,{scope,accountId:user.id,allowLegacy:active.legacySave,revision:old?.data?.revision??null,state:old?.data?.state??null,updatedAt:old?.data?.updatedAt??null});
    const body=req.body;
    if(!body||typeof body!=='object'||body.scope!==scope||!revisionValid(body.baseRevision)||!revisionValid(body.revision)||body.revision===null||body.revision===body.baseRevision||!validGameState(body.state))return json(400,{error:'Invalid save or account changed. Reload the game.'});
    const normalized=Athenyx.normalize(body.state),current=old?.data;
    if(current?.revision===body.revision){
     if(JSON.stringify(current.state)!==JSON.stringify(normalized))return json(409,{error:'Save revision conflict. Reload the game.'});
     return json(200,{revision:current.revision,updatedAt:current.updatedAt});
    }
    if((current?.revision??null)!==body.baseRevision)return json(409,{error:'A newer account save exists. Reload the game.'});
    const record={revision:body.revision,state:normalized,updatedAt:new Date().toISOString()};
    try{await write(p,record,old?.etag)}catch(e){if(e.conflict)return json(409,{error:'A newer account save exists. Reload the game.'});throw e}
    return json(200,{revision:record.revision,updatedAt:record.updatedAt});
   }
   if(route==='api/logout'&&post){
    const p='sessions/'+active.id+'.json',old=await read(p);
    if(old)await write(p,{...old.data,revoked:true},old.etag);
    res.setHeader('Set-Cookie',cookie('',0));return json(200,{loggedOut:true});
   }
   if(route==='api/password'&&post){
    if(user.role!=='member')return json(403,{error:'Owner credentials are managed in deployment settings.'});
    if(!await rate(req,'password'))return json(429,{error:'Too many attempts. Try again later.'});
    const {currentPassword,newPassword}=req.body||{};
    if(!validPassword(newPassword)||currentPassword===newPassword)return json(400,{error:'Choose a different password of 12–128 characters.'});
    const old=await read('members.json'),members=Object.assign(Object.create(null),old?.data||{}),m=own(members,user.id);
    if(!approved(m)||!await verify(currentPassword,m.password))return json(403,{error:'Current password is incorrect.'});
    const tag=mac(key,'member-password:'+newPassword);
    if(!m.loginWithUsername&&(equal(mac(key,newPassword),mac(key,ownerPassword))||Object.values(members).some(x=>x.id!==user.id&&x.passwordTag&&equal(x.passwordTag,tag))))return json(409,{error:'Choose a different password.'});
    members[user.id]={...m,password:await hash(newPassword),...(m.loginWithUsername?{}:{passwordTag:tag}),version:crypto.randomUUID()};
    try{await write('members.json',members,old?.etag)}catch(e){if(e.conflict)return json(409,{error:'Concurrent edit. Sign in and try again.'});throw e}
    res.setHeader('Set-Cookie',cookie('',0));return json(200,{changed:true});
   }
   if(route==='api/requests'){
    if(user.role!=='owner')return json(403,{error:'Owner access required'});
    const old=await read('members.json'),members=Object.assign(Object.create(null),old?.data||{});
    const pending=()=>Object.values(members).filter(m=>m.status==='pending').map(m=>({id:m.id,name:m.name,requestedAt:m.requestedAt}));
    if(get)return json(200,pending());
    const {id,action}=req.body||{};
    if(!memberId(id)||!['approve','reject'].includes(action))return json(400,{error:'Invalid request action'});
    const m=own(members,id);if(!m||m.status!=='pending')return json(404,{error:'Pending request not found'});
    if(action==='approve'){
     if(Object.values(members).filter(approved).length>=100)return json(409,{error:'Member limit reached'});
     members[id]={...m,status:'approved',version:crypto.randomUUID()};
    }else delete members[id];
    try{await write('members.json',members,old?.etag)}catch(e){if(e.conflict)return json(409,{error:'Concurrent edit. Reload and try again.'});throw e}
    return json(200,pending());
   }
   if(route==='admin.html'||route==='api/members'){
    if(user.role!=='owner')return json(403,{error:'Owner access required'});
    if(route==='admin.html'&&get)return await serve('admin.html',res,req.method==='HEAD');
    const old=await read('members.json'),members=Object.assign(Object.create(null),old?.data||{});
    if(get)return json(200,Object.values(members).filter(approved).map(publicMember));
    const {action,id,password,name,greeting}=req.body||{};
    if(!memberId(id))return json(400,{error:'Invalid member ID'});
    if(own(members,id)?.status==='pending')return json(409,{error:'Use the account requests panel to approve or reject pending accounts.'});
    if(action==='remove'){if(!members[id])return json(404,{error:'Member not found'});delete members[id]}
    else if(action==='reset-password'){
     const previous=own(members,id);
     if(!approved(previous))return json(404,{error:'Member not found'});
     if(!validPassword(password))return json(400,{error:'New password must be 12–128 characters'});
     if(await verify(password,previous.password))return json(400,{error:'Choose a different password'});
     const usernameOnly=!!previous.loginWithUsername,tag=mac(key,'member-password:'+password);
     if(!usernameOnly&&(equal(mac(key,password),mac(key,ownerPassword))||Object.values(members).some(m=>m.id!==id&&m.passwordTag&&equal(m.passwordTag,tag))))return json(409,{error:'Choose a unique password'});
     members[id]={...previous,password:await hash(password),...(usernameOnly?{}:{passwordTag:tag}),version:crypto.randomUUID()};
    }
    else if(action==='save'){
     const previous=members[id];if(!previous&&Object.keys(members).some(x=>x.toLowerCase()===id.toLowerCase()))return json(409,{error:'Username unavailable'});if(!previous&&Object.values(members).filter(approved).length>=100)return json(400,{error:'Member limit reached'});
     if(!clean(name,60)||(!previous&&!validPassword(password))||(password&&!validPassword(password)))return json(400,{error:'Name required; passwords must be 12–128 characters'});
     const usernameOnly=!!previous?.loginWithUsername;const passwordTag=usernameOnly?undefined:password?mac(key,'member-password:'+password):previous.passwordTag;
     if(password&&!usernameOnly&&(equal(mac(key,password),mac(key,ownerPassword))||Object.values(members).some(m=>m.id!==id&&m.passwordTag&&equal(m.passwordTag,passwordTag))))return json(409,{error:'Choose a unique password'});
     members[id]={...previous,...(!previous?{saveId:crypto.randomUUID()}:{}),id,name:clean(name,60),greeting:clean(greeting,240)||'Welcome back, '+clean(name,60)+'!',password:password?await hash(password):previous.password,...(usernameOnly?{loginWithUsername:true}:{passwordTag}),version:password?crypto.randomUUID():previous.version};
    }else return json(400,{error:'Unknown action'});
    try{await write('members.json',members,old?.etag)}catch(e){if(e.conflict)return json(409,{error:'Concurrent edit. Reload and try again.'});throw e}
    return json(200,Object.values(members).filter(approved).map(publicMember));
   }
   if(!get||route.startsWith('api/'))return json(404,{error:'Not found'});
   return await serve(route?(/\.[a-z0-9]+$/i.test(route)?route:route+'/index.html'):'index.html',res,req.method==='HEAD');
  }catch(e){return json(503,{error:'Service temporarily unavailable'})}
 };
}
module.exports={makeHandler,hash,verify};
