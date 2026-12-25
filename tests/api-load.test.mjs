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
const startedAt=process.hrtime.bigint();
const pending=users.map((u,i)=>upload(app.url,u,paths[i],i%2?"pdf-extract-page":"pdf-rotate"));
const health=await fetch(app.url+"/api/health");assert.equal(health.status,200);
const results=await Promise.all(pending);
const elapsedMs=Number(process.hrtime.bigint()-startedAt)/1e6;
for(const r of results){assert.equal(r.response.status,202,JSON.stringify(r.body));}
const statuses=await Promise.all(results.map((r,i)=>waitForJob(app.url,users[i],r.body.jobId)));assert.ok(statuses.every(s=>s.status==="completed"));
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
assert.equal(badResult.response.status,202);assert.equal(goodResult.response.status,202);
const [badStatus,goodStatus]=await Promise.all([waitForJob(app.url,a,badResult.body.jobId),waitForJob(app.url,b,goodResult.body.jobId)]);
assert.equal(badStatus.status,"failed");assert.equal(goodStatus.status,"completed");
const cross=await fetch(app.url+goodResult.body.downloadUrl,{headers:a.headers});assert.equal(cross.status,404);
const own=await fetch(app.url+goodResult.body.downloadUrl,{headers:b.headers});assert.equal(own.status,200);await own.arrayBuffer();
});
test("completed results expire automatically without leaving temporary files",async t=>{
const root=await mkdtemp(join(tmpdir(),"fileflow-api-expiry-"));
const app=await start({limits:{tempRoot:join(root,"server-tmp"),resultTtlSeconds:1},sweepIntervalMs:20});
t.after(async()=>{await app.close();await rm(root,{recursive:true,force:true});});
const file=join(root,"expire.pdf");await writeFile(file,await fixture(2));
const user=await client(app.url),job=await upload(app.url,user,file);assert.equal(job.response.status,202);
const status=await waitForJob(app.url,user,job.body.jobId);assert.equal(status.status,"completed");
await new Promise(resolve=>setTimeout(resolve,1150));
const expired=await fetch(app.url+"/api/jobs/"+job.body.jobId,{headers:user.headers});assert.equal(expired.status,404);
const dirs=await import("node:fs/promises").then(m=>m.readdir(join(root,"server-tmp")));assert.equal(dirs.length,0);
});
