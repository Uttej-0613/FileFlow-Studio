import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
const root=new URL('../',import.meta.url);
test('local HTTP server serves every offline asset and rejects non-read requests', {timeout:15000},async()=>{
 const child=spawn(process.execPath,['serve.mjs'],{cwd:root,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
 try{
  const address=await new Promise((resolve,reject)=>{let buf='';child.stdout.on('data',d=>{buf+=d;const m=buf.match(/http:\/\/(?:127\.0\.0\.1|0\.0\.0\.0):(\d+)/);if(m)resolve(`http://127.0.0.1:${m[1]}`);});child.once('error',reject);child.once('exit',code=>reject(Error(`Server exited ${code}`)));});
  const sw=await readFile(new URL('site/sw.js',root),'utf8');const assets=JSON.parse(sw.match(/const ASSETS=(\[.*?\]);/)[1]);
  for(const asset of [...assets,'sw.js']){const r=await fetch(`${address}/${asset}`);assert.equal(r.status,200,asset);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile(new URL(`site/${asset}`,root)),asset);}
  assert.equal((await fetch(address+'/')).status,200);assert.equal((await fetch(address+'/index.html',{method:'HEAD'})).status,200);
  assert.equal((await fetch(address+'/index.html',{method:'POST',body:'private'})).status,405);
  assert.equal((await fetch(address+'/..%2fpackage.json')).status,404);
  assert.equal((await fetch(address+'/not-found.js')).status,404);
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}}
});
