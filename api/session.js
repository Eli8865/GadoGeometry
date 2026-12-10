const crypto=require('node:crypto');
module.exports=function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method==='POST'){
  if(req.headers.origin!==('https://'+req.headers.host)) return res.status(403).end();
  res.setHeader('Set-Cookie','__Host-gado=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
  return res.status(200).json({loggedOut:true});
 }
 if(req.method!=='GET')return res.status(405).end();
 try{
  const key=process.env.GADO_SESSION_SECRET;
  if(!key||key.length<32)throw Error();
  const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-gado='));
  const parts=(cookie||'').slice(12).split('.');
  if(parts.length!==2)throw Error();
  const [payload,sig]=parts;
  const expected=crypto.createHmac('sha256',key).update(payload).digest();
  const actual=Buffer.from(sig,'base64url');
  if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))throw Error();
  const user=JSON.parse(Buffer.from(payload,'base64url').toString());
  if(user.sub!=='The_onlygado'||!Number.isFinite(user.exp)||user.exp<=Date.now())throw Error();
  return res.status(200).json({username:user.sub,role:'owner',greeting:'Welcome back, Elijah! The arcade is yours.'});
 }catch{return res.status(401).json({error:'Sign in required'});}
};
