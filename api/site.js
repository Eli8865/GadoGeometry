'use strict';
const {makeHandler}=require('../lib/membership.cjs');
const store=makeBlobStore();
function makeBlobStore(load=()=>import('@vercel/blob')){return {
 async read(name){
  const {get}=await load();
  const r=await get(name,{access:'private',useCache:false});
  if(!r)return null;
  if(r.statusCode!==200||!r.stream)throw Error('Storage read failed');
  const etag=r.blob?.etag;if(typeof etag!=='string'||!etag)throw Error('Storage version missing');
  return {data:await new Response(r.stream).json(),etag};
 },
 async write(name,data,etag){
  const {put}=await load();
  try{await put(name,JSON.stringify(data),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag.replace(/^W\//,'')}:{}),contentType:'application/json'});}
  catch(e){if(['BlobPreconditionFailedError','BlobAlreadyExistsError'].includes(e.name)||/already exists|precondition/i.test(e.message)){e.conflict=true;}throw e;}
 }
};}
module.exports=makeHandler(store);
module.exports.makeBlobStore=makeBlobStore;
