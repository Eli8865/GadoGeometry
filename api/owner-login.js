const crypto = require('node:crypto');
module.exports = async function(req,res) {
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST') return res.status(405).end();
 const secret=process.env.GADO_OWNER_PASSWORD, signing=process.env.GADO_SESSION_SECRET;
 if(!secret||secret.length<12||!signing||signing.length<32) return res.status(503).json({error:'Owner credentials not configured'});
 const {username,password}=req.body||{};
 if(typeof password!=='string'||password.length>512||username!=='The_onlygado') return res.status(401).json({error:'Invalid credentials'});
 const digest=x=>crypto.createHash('sha256').update(x).digest();
 if(!crypto.timingSafeEqual(digest(password),digest(secret))) return res.status(401).json({error:'Invalid credentials'});
 const payload=Buffer.from(JSON.stringify({sub:'The_onlygado',exp:Date.now()+3600000})).toString('base64url');
 const sig=crypto.createHmac('sha256',signing).update(payload).digest('base64url');
 res.setHeader('Set-Cookie','__Host-gado='+payload+'.'+sig+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600');
 return res.status(200).json({name:'Elijah',greeting:'Welcome back, Elijah! The arcade is yours.'});
};
