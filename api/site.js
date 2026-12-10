'use strict';
const {makeHandler}=require('../lib/membership.cjs');
const store={
 async read(name){
  const {get}=await import('@vercel/blob');
  const r=await get(name,{access:'private',useCache:false});
  if(!r)return null;
  if(r.statusCode!==200||!r.stream)throw Error('Storage read failed');
  return {data:await new Response(r.stream).json(),etag:r.blob.etag};
 },
 async write(name,data,etag){
  const {put}=await import('@vercel/blob');
  try{await put(name,JSON.stringify(data),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),contentType:'application/json'});}
  catch(e){if(['BlobPreconditionFailedError','BlobAlreadyExistsError'].includes(e.name)||/already exists|precondition/i.test(e.message)){e.conflict=true;}throw e;}
 }
};
module.exports=makeHandler(store);
