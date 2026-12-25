import http from 'node:http';import {readFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import path from 'node:path';
import {createFileFlowApi} from './server/api.mjs';
const root=fileURLToPath(new URL('./site/',import.meta.url));const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.ttf':'font/ttf','.icc':'application/octet-stream','.md':'text/plain; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json'};
const port=Number(process.env.PORT||4174),api=createFileFlowApi();
const frontendOrigin=process.env.FRONTEND_ORIGIN||'https://fileflow-studio.onrender.com';
const server=http.createServer(async(req,res)=>{try{
 const origin=req.headers.origin;
 if(origin===frontendOrigin){
  res.setHeader('Access-Control-Allow-Origin',frontendOrigin);
  res.setHeader('Access-Control-Allow-Credentials','true');
  res.setHeader('Vary','Origin');
  if(req.method==='OPTIONS'){
   res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');
   res.setHeader('Access-Control-Allow-Headers','Content-Type, X-FileFlow-Request');
   res.setHeader('Access-Control-Max-Age','600');
   res.writeHead(204);res.end();return;
  }
 }
 if(await api.handle(req,res))return;if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}const url=new URL(req.url,'http://localhost');const name=decodeURIComponent(url.pathname).replace(/^\/+/, '')||'index.html';const target=path.resolve(root,name);if(!target.startsWith(root.endsWith(path.sep)?root:root+path.sep)||!Object.hasOwn(types,path.extname(target))&&!/^LICENSE(?:_[A-Z]+)?$/.test(path.basename(target))){res.writeHead(404);res.end('Not found');return;}const data=await readFile(target);res.writeHead(200,{'Content-Type':types[path.extname(target)]||'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:data);}catch{if(!res.headersSent){res.writeHead(404);res.end('Not found');}else res.destroy();}}).listen(port,'0.0.0.0',()=>console.log(`FileFlow Studio: http://0.0.0.0:${server.address().port}`));
const shutdown=()=>{api.close().finally(()=>server.close(()=>process.exit(0)));setTimeout(()=>process.exit(1),10000).unref();};process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
