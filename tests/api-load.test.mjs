import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createReadStream} from "node:fs";
import {PDFDocument} from "pdf-lib";
import {randomBytes} from "node:crypto";
import {runConversionWorker} from "../server/api.mjs";
import {createFileFlowServer} from "../server/api.mjs";

async function fixture(pages=2,padding=0){const doc=await PDFDocument.create();for(let i=0;i<pages;i++)doc.addPage([300,400]);if(padding)await doc.attach(randomBytes(padding),"load-test.bin",{mimeType:"application/octet-stream"});return Buffer.from(await doc.save());}
async function start(options={}){const {server,api}=createFileFlowServer(options);await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const url="http://127.0.0.1:"+server.address().port;return {server,api,url,async close(){await api.close();await new Promise(resolve=>server.close(resolve));}};}
async function client(url){const r=await fetch(url+"/api/session");assert.equal(r.status,200);const cookie=r.headers.get("set-cookie").split(";")[0];return {cookie,headers:{cookie,origin:url,"x-fileflow-request":"1"}};}
async function upload(url,user,file,operation="pdf-rotate"){const r=await fetch(url+"/api/jobs/"+operation,{method:"POST",headers:{...user.headers,"content-type":"application/pdf"},body:createReadStream(file),duplex:"half"});return {response:r,body:await r.json()};}
async function waitForJob(url,user,id){for(let i=0;i<400;i++){const r=await fetch(url+"/api/jobs/"+id,{headers:user.headers});if(r.status!==200)throw Error("Job status endpoint returned "+r.status);const body=await r.json();if(["completed","failed","cancelled","expired"].includes(body.status))return body;await new Promise(resolve=>setTimeout(resolve,25));}throw Error("Job did not finish before the integration-test deadline.");}
test("four independent clients stream mixed real PDF files, convert, isolate and download",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-load-"));const app=await start({limits:{tempRoot:join(root,"server-tmp"),maxRssBytes:1024*1024*1024}});t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
const inputs=[await fixture(2),await fixture(3,2*1024*1024),await fixture(1),await fixture(4,6*1024*1024)];
const paths=[];for(let i=0;i<inputs.length;i++){const p=join(root,"client-"+i+".pdf");await writeFile(p,inputs[i]);paths.push(p);}
const users=await Promise.all(Array.from({length:4},()=>client(app.url)));
const start=process.hrtime.bigint();
const pending=users.map((u,i)=>upload(app.url,u,paths[i],i%2?"pdf-extract-page":"pdf-rotate"));
const health=await fetch(app.url+"/api/health");assert.equal(health.status,200);
const results=await Promise.all(pending);
const elapsedMs=Number(process.hrtime.bigint()-start)/1e6;
for(const r of results){assert.equal(r.response.status,202,JSON.stringify(r.body));}\nconst statuses=await Promise.all(results.map((r,i)=>waitForJob(app.url,users[i],r.body.jobId)));assert.ok(statuses.every(s=>s.status==="completed"));
const ids=results.map(r=>r.body.jobId);assert.equal(new Set(ids).size,4);
const denied=await fetch(app.url+results[1].body.downloadUrl,{headers:users[0].headers});assert.equal(denied.status,404);
const downloads=await Promise.all(results.map((r,i)=>fetch(app.url+r.body.downloadUrl,{headers:users[i].headers})));
for(const d of downloads){assert.equal(d.status,200);const bytes=Buffer.from(await d.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),"%PDF-");assert.ok(bytes.length>100);}
await new Promise(resolve=>setTimeout(resolve,50));
const metrics=app.api.stats();assert.equal(metrics.completed,4);assert.equal(metrics.failed,0);assert.ok(metrics.peakRssBytes>0);assert.ok(metrics.durationP50Ms>0);assert.ok(metrics.cpuPercentP50>=0);assert.ok(metrics.queueWaitP95Ms>=0);assert.equal(metrics.activeJobs,0);
for(const r of results){const status=await fetch(app.url+"/api/jobs/"+r.body.jobId,{headers:users[results.indexOf(r)].headers});assert.equal(status.status,404);}
const tempEntries=await import("node:fs/promises").then(m=>m.readdir(join(root,"server-tmp")));assert.equal(tempEntries.length,0);
t.diagnostic("FILEFLOW_REAL_FILE_FOUR_CLIENT_REPORT "+JSON.stringify({clients:4,inputBytes:inputs.map(x=>x.length),uploadAndConversionWallMs:elapsedMs,metrics}));
});
test("a malformed PDF fails independently and cannot expose another user's result",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-isolation-"));const app=await start({limits:{tempRoot:join(root,"server-tmp"),maxRssBytes:1024*1024*1024}});t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
const good=join(root,"good.pdf"),bad=join(root,"bad.pdf");await writeFile(good,await fixture(2));await writeFile(bad,Buffer.from("%PDF-1.7\nnot a real PDF"));
const [a,b]=await Promise.all([client(app.url),client(app.url)]);
const [badResult,goodResult]=await Promise.all([upload(app.url,a,bad),upload(app.url,b,good)]);
assert.ok([422,500].includes(badResult.response.status));assert.equal(goodResult.response.status,201);
const cross=await fetch(app.url+goodResult.body.downloadUrl,{headers:a.headers});assert.equal(cross.status,404);
const own=await fetch(app.url+goodResult.body.downloadUrl,{headers:b.headers});assert.equal(own.status,200);await own.arrayBuffer();
});
test("oversized and interrupted uploads are rejected and temporary data is removed",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-abort-"));const app=await start({limits:{maxUploadBytes:1024,tempRoot:join(root,"server-tmp")}});t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
await import("node:fs/promises").then(m=>m.mkdir(join(root,"server-tmp"),{recursive:true}));
const u=await client(app.url),tooBig=await fetch(app.url+"/api/jobs/pdf-rotate",{method:"POST",headers:{...u.headers,"content-type":"application/pdf"},body:Buffer.concat([Buffer.from("%PDF-1.7"),Buffer.alloc(2048)])});
assert.equal(tooBig.status,413);
const health=await fetch(app.url+"/api/health");assert.equal(health.status,200);
const dirs=await import("node:fs/promises").then(m=>m.readdir(join(root,"server-tmp")));assert.equal(dirs.length,0);
let interval;const body=new ReadableStream({start(controller){controller.enqueue(Buffer.from("%PDF-1.7"));interval=setInterval(()=>controller.enqueue(Buffer.alloc(128)),10);},cancel(){clearInterval(interval);}});
const controller=new AbortController();const interruptedRequest=fetch(app.url+"/api/jobs/pdf-rotate",{method:"POST",headers:{...u.headers,"content-type":"application/pdf"},body,duplex:"half",signal:controller.signal});
setTimeout(()=>controller.abort(),45);await assert.rejects(interruptedRequest);await new Promise(resolve=>setTimeout(resolve,50));
const afterAbort=await import("node:fs/promises").then(m=>m.readdir(join(root,"server-tmp")));assert.equal(afterAbort.length,0);
});

test("API applies real queue backpressure while conversions execute in workers",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-queue-"));
const workerRunner=async args=>{await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,350);args.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(args.signal.reason);},{once:true});});return runConversionWorker(args);};
const app=await start({limits:{globalConcurrentJobs:1,cpuConcurrentJobs:1,maxQueuedJobs:1,maxConcurrentUploads:4,maxRssBytes:1024*1024*1024,tempRoot:join(root,"server-tmp")},workerRunner});
t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
const pdf=join(root,"queue.pdf");await writeFile(pdf,await fixture(3,1024*1024));
const users=await Promise.all(Array.from({length:4},()=>client(app.url)));
const pending=users.map(u=>upload(app.url,u,pdf));
const results=await Promise.all(pending);
const accepted=results.filter(x=>x.response.status===201);
const rejected=results.filter(x=>x.response.status===503);
assert.ok(accepted.length>=2,"one active conversion and one queued conversion should be admitted");
assert.ok(rejected.length>=1,"queue capacity must reject excess work");
assert.ok(rejected.every(x=>x.body.error==="QUEUE_FULL"||x.body.error==="GLOBAL_CAPACITY_FULL"));
for(let i=0;i<results.length;i++)if(results[i].response.status===202){const status=await waitForJob(app.url,users[i],results[i].body.jobId);assert.equal(status.status,"completed");const d=await fetch(app.url+results[i].body.downloadUrl,{headers:users[i].headers});assert.equal(d.status,200);await d.arrayBuffer();}
const m=app.api.stats();assert.equal(m.failed,0);assert.equal(m.activeJobs,0);assert.equal(m.queuedJobs,0);
t.diagnostic("FILEFLOW_QUEUE_BACKPRESSURE_REPORT "+JSON.stringify({clients:4,accepted:accepted.length,rejected:rejected.length,metrics:m}));
});

test("owner can cancel a real conversion and other sessions cannot cancel it",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-cancel-"));
const workerRunner=async args=>{await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,5000);args.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(args.signal.reason);},{once:true});});return runConversionWorker(args);};
const app=await start({limits:{tempRoot:join(root,"server-tmp")},workerRunner});
t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
const file=join(root,"cancel.pdf");await writeFile(file,await fixture(2));
const [owner,other]=await Promise.all([client(app.url),client(app.url)]);
const submitted=await upload(app.url,owner,file);assert.equal(submitted.response.status,202);
const forbidden=await fetch(app.url+"/api/jobs/"+submitted.body.jobId,{method:"DELETE",headers:other.headers});assert.equal(forbidden.status,404);
const cancelled=await fetch(app.url+"/api/jobs/"+submitted.body.jobId,{method:"DELETE",headers:owner.headers});assert.equal(cancelled.status,202);
const status=await waitForJob(app.url,owner,submitted.body.jobId);assert.equal(status.status,"cancelled");
const health=await fetch(app.url+"/api/health");assert.equal(health.status,200);
});
