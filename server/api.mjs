import http from "node:http";
import os from "node:os";
import {Worker} from "node:worker_threads";
import {createReadStream,createWriteStream} from "node:fs";
import {mkdir,open,stat,readdir,rm} from "node:fs/promises";
import {join,resolve,basename} from "node:path";
import {once} from "node:events";
import {finished} from "node:stream/promises";
import {limits as defaultLimits} from "./config.mjs";
import {ResourceManager} from "./resource-manager.mjs";
import {createOpaqueId,createOpaqueToken,hashToken,safeFilename} from "./security.mjs";
import {createJobTempDirectory,cleanupStaleTempDirectories} from "./temp-files.mjs";
import {timingSafeEqual} from "node:crypto";
import {runOfficeConversion} from "./office-worker.mjs";

const COOKIE="ff_session";
const json=(res,status,data,extra={})=>{if(res.headersSent)return;res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...extra});res.end(JSON.stringify(data));};
const cookieValue=req=>{const item=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));return item?item.slice(COOKIE.length+1):"";};
const sameOwner=(a,b)=>{if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);};
function requestIsSameOrigin(req){const origin=req.headers.origin;if(!origin||req.headers["x-fileflow-request"]!=="1")return false;try{const allowed=process.env.FRONTEND_ORIGIN;if(allowed)return new URL(origin).origin===new URL(allowed).origin;return new URL(origin).host===req.headers.host;}catch{return false;}}
function contentDisposition(name){return "attachment; filename=\""+safeFilename(name).replace(/["\\]/g,"_")+"\"";}
async function headerBytes(path){const handle=await open(path,"r");try{const b=Buffer.alloc(16);const {bytesRead}=await handle.read(b,0,b.length,0);return b.subarray(0,bytesRead);}finally{await handle.close();}}
export function runConversionWorker({inputPath,outputPath,operation,options,maxInputBytes,maxOutputBytes,signal}){
return new Promise((resolve,reject)=>{
const worker=new Worker(new URL("./conversion-worker.mjs",import.meta.url),{workerData:{inputPath,outputPath,operation,options,maxInputBytes,maxOutputBytes},resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:32,stackSizeMb:4}});
let settled=false;const finish=(error,value)=>{if(settled)return;settled=true;signal.removeEventListener("abort",abort);void worker.terminate().catch(()=>{});error?reject(error):resolve(value);};
const abort=()=>{const timedOut=signal.reason?.message==="Processing timed out";finish(Object.assign(new Error(timedOut?"Processing timed out. Please retry with a smaller PDF.":"Conversion cancelled."),{code:timedOut?"PROCESSING_TIMEOUT":"JOB_CANCELLED"}));};
signal.addEventListener("abort",abort,{once:true});
worker.once("message",message=>{if(message.ok)finish(null,message);else finish(Object.assign(new Error(message.message),{code:message.code}));});
worker.once("error",error=>finish(error));
worker.once("exit",code=>{if(!settled)finish(Object.assign(new Error(code===0?"Conversion worker exited without a result.":"Conversion worker exited unexpectedly."),{code:"WORKER_FAILED"}));});
if(signal.aborted)abort();
});
}
export function createFileFlowApi({limits:overrides={},snapshot,pollIntervalMs=50,sweepIntervalMs=30000,workerRunner=runConversionWorker,officeRunner=runOfficeConversion}={}){
const limits={...defaultLimits,...overrides};
const tempRoot=resolve(limits.tempRoot||join(os.tmpdir(),"fileflow-studio-v2"));
const startupCleanup=cleanupStaleTempDirectories(tempRoot,{olderThanMs:0});
const sessions=new Map(),jobs=new Map(),uploadCounts=new Map();
let uploadsActive=0;
const manager=new ResourceManager(limits,{...(snapshot?{snapshot}:{}),pollIntervalMs});
let closing=false;
const sessionFor=req=>{const token=cookieValue(req);if(!token)return null;let id;try{id=hashToken(token);}catch{return null;}const record=sessions.get(id);if(!record||record.expiresAt<Date.now()){sessions.delete(id);return null;}record.expiresAt=Date.now()+24*60*60*1000;return id;};
const removeTemp=async job=>{if(job.cleaned)return;job.cleaned=true;try{await job.temp.cleanup();}catch{}};
const cleanup=async job=>{await removeTemp(job);jobs.delete(job.id);};
const sweep=async()=>{const now=Date.now();for(const [id,s] of sessions)if(s.expiresAt<now)sessions.delete(id);for(const job of jobs.values())if(job.expiresAt<now){if(job.status==="queued"||job.status==="processing")manager.cancel(job.schedulerId,job.owner);await cleanup(job);}};
const sweeper=setInterval(()=>{void sweep();},sweepIntervalMs);sweeper.unref?.();
async function handle(req,res){
const url=new URL(req.url,"http://fileflow.local");
if(!url.pathname.startsWith("/api/"))return false;
await startupCleanup;
if(closing){json(res,503,{error:"SERVICE_SHUTTING_DOWN",message:"FileFlow is restarting. Please retry shortly."});return true;}
if(req.method==="GET"&&url.pathname==="/api/health"){json(res,200,{status:"ok"});return true;}
if(req.method==="GET"&&url.pathname==="/api/session"){
let id=sessionFor(req),token=cookieValue(req);
if(!id){token=createOpaqueToken();id=hashToken(token);sessions.set(id,{expiresAt:Date.now()+24*60*60*1000});}
const secure=req.headers["x-forwarded-proto"]==="https"||Boolean(req.socket.encrypted);
const value=COOKIE+"="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400"+(secure?"; Secure":"");
json(res,200,{ok:true},{ "Set-Cookie":value });return true;
}
if(req.method==="POST"&&url.pathname.startsWith("/api/jobs/")){
if(!requestIsSameOrigin(req)){req.resume();json(res,403,{error:"ORIGIN_REJECTED",message:"This request could not be verified. Refresh FileFlow and try again."},{"Connection":"close"});return true;}
const owner=sessionFor(req);if(!owner){req.resume();json(res,401,{error:"SESSION_REQUIRED",message:"Your temporary session expired. Refresh and upload again."},{"Connection":"close"});return true;}
const operation=url.pathname.slice("/api/jobs/".length);
const officeOperations=["docx-to-pdf","pptx-to-pdf","xlsx-to-pdf","odt-to-pdf","pdf-to-docx","pdf-to-xlsx","pdf-to-pptx"];
if(!["pdf-rotate","pdf-extract-page",...officeOperations].includes(operation)){req.resume();json(res,404,{error:"UNSUPPORTED_OPERATION",message:"This conversion is not available through the server API."},{"Connection":"close"});return true;}
const isPdfInput=operation.startsWith("pdf-");
const expectedType=isPdfInput||operation.startsWith("pdf-")?"application/pdf":({"docx-to-pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","pptx-to-pdf":"application/vnd.openxmlformats-officedocument.presentationml.presentation","xlsx-to-pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","odt-to-pdf":"application/vnd.oasis.opendocument.text"}[operation]);
if(req.headers["content-type"]?.split(";")[0].trim()!==expectedType){req.resume();json(res,415,{error:"UNSUPPORTED_MEDIA_TYPE",message:"The uploaded file type does not match this conversion."},{"Connection":"close"});return true;}
if(Number(req.headers["content-length"])>limits.maxUploadBytes){req.resume();json(res,413,{error:"FILE_SIZE_LIMIT",message:"This file exceeds the per-file upload limit."},{"Connection":"close"});return true;}
const userUploads=uploadCounts.get(owner)||0;
if(uploadsActive>=limits.maxConcurrentUploads||userUploads+manager.pendingFor(owner)>=limits.perUserConcurrentJobs){json(res,429,{error:"UPLOAD_CAPACITY_FULL",message:"FileFlow is handling other uploads. Please retry in a few seconds.",retryAfterSeconds:5},{"Retry-After":"5"});return true;}
uploadsActive++;uploadCounts.set(owner,userUploads+1);
let uploadReservationReleased=false;
const releaseUploadReservation=()=>{if(uploadReservationReleased)return;uploadReservationReleased=true;uploadsActive=Math.max(0,uploadsActive-1);const remaining=(uploadCounts.get(owner)||1)-1;if(remaining)uploadCounts.set(owner,remaining);else uploadCounts.delete(owner);};
const id=createOpaqueId();let temp;
try{
await mkdir(tempRoot,{recursive:true,mode:0o700});
temp=await createJobTempDirectory(id,{root:tempRoot});
const inputExt=isPdfInput?"pdf":({"docx-to-pdf":"docx","pptx-to-pdf":"pptx","xlsx-to-pdf":"xlsx","odt-to-pdf":"odt"}[operation]);
const outputExt=operation.endsWith("-to-pdf")||(operation.startsWith("pdf-")&&!operation.startsWith("pdf-to-"))?"pdf":operation.slice("pdf-to-".length);
const inputPath=join(temp.path,"input."+inputExt),outputPath=join(temp.path,"result."+outputExt);
let received=0;
const sink=createWriteStream(inputPath,{flags:"wx",mode:0o600});const sinkDone=finished(sink);sink.on("error",()=>{});let oversized=false;
try{for await(const chunk of req){received+=chunk.length;if(received>limits.maxUploadBytes){oversized=true;continue;}if(!sink.write(chunk))await once(sink,"drain");}sink.end();await sinkDone;}catch(error){sink.destroy();await sinkDone.catch(()=>{});throw error;}
if(oversized)throw Object.assign(new Error("Upload exceeds the per-file size limit."),{code:"FILE_SIZE_LIMIT"});
if(received<8)throw Object.assign(new Error("The uploaded file is empty or incomplete."),{code:"INVALID_FILE"});
const signature=await headerBytes(inputPath);
if(isPdfInput?signature.subarray(0,5).toString("ascii")!=="%PDF-":signature.subarray(0,2).toString("ascii")!=="PK")throw Object.assign(new Error("The uploaded file signature does not match the selected format."),{code:"INVALID_FILE"});
const size=(await stat(inputPath)).size;
const options=operation==="pdf-rotate"?{angle:Number(url.searchParams.get("angle")||90)}:{page:Number(url.searchParams.get("page")||1)};
releaseUploadReservation();
const outputNames={"pdf-rotate":"rotated.pdf","pdf-extract-page":"page.pdf","docx-to-pdf":"converted.pdf","pptx-to-pdf":"converted.pdf","xlsx-to-pdf":"converted.pdf","odt-to-pdf":"converted.pdf","pdf-to-docx":"converted.docx","pdf-to-xlsx":"converted.xlsx","pdf-to-pptx":"converted.pptx"};
const outputMimes={"pdf":"application/pdf","docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","pptx":"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
const job={id,owner,temp,status:"queued",createdAt:Date.now(),expiresAt:Date.now()+60*60*1000,outputPath,outputName:outputNames[operation],outputMime:outputMimes[outputExt],error:null};
const admitted=manager.submit({sessionId:owner,bytes:size,cpuIntensive:true,run:async({signal})=>{job.status="processing";const runner=officeOperations.includes(operation)?officeRunner:workerRunner;const result=await runner({inputPath,outputPath,operation,options,maxInputBytes:limits.maxUploadBytes,maxOutputBytes:limits.maxBatchBytes,signal});job.status="completed";job.result=result;job.expiresAt=Date.now()+limits.resultTtlSeconds*1000;return result;}});
if(!admitted.accepted){await temp.cleanup();json(res,admitted.code==="SESSION_LIMIT"?429:503,{error:admitted.code,message:admitted.message,retryAfterSeconds:admitted.retryAfterSeconds},{"Retry-After":String(admitted.retryAfterSeconds||5)});return true;}
job.schedulerId=admitted.jobId;jobs.set(id,job);
res.once("close",()=>{if(!res.writableEnded){manager.cancel(admitted.jobId,owner);void cleanup(job);}});
admitted.completion.then(async result=>{if(job.status==="cancelled")return;job.status="completed";job.result=result;job.expiresAt=Date.now()+limits.resultTtlSeconds*1000;},async error=>{if(job.status!=="cancelled"){job.status=error.code==="JOB_CANCELLED"?"cancelled":"failed";job.error=error.code||"CONVERSION_FAILED";job.errorMessage=error.message||"Conversion failed.";job.expiresAt=Date.now()+limits.resultTtlSeconds*1000;}await removeTemp(job);}).catch(()=>{});
json(res,202,{jobId:id,status:job.status,statusUrl:"/api/jobs/"+id,downloadUrl:"/api/jobs/"+id+"/download",expiresAt:new Date(job.expiresAt).toISOString()});
return true;
}catch(error){
if(temp)await temp.cleanup();
const code=error.code||"UPLOAD_FAILED",status=code==="FILE_SIZE_LIMIT"?413:code==="INVALID_FILE"?415:400;
if(!res.destroyed)json(res,status,{error:code,message:error.message||"Upload failed. Please retry."});
}finally{releaseUploadReservation();}
return true;
}
if(req.method==="DELETE"){
if(!requestIsSameOrigin(req)){json(res,403,{error:"ORIGIN_REJECTED",message:"This request could not be verified."});return true;}
const owner=sessionFor(req);if(!owner){json(res,401,{error:"SESSION_REQUIRED",message:"Your temporary session expired."});return true;}
const cancelMatch=url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]{40,64})$/);
if(!cancelMatch){json(res,404,{error:"NOT_FOUND"});return true;}
const job=jobs.get(cancelMatch[1]);if(!job||!sameOwner(job.owner,owner)){json(res,404,{error:"JOB_NOT_FOUND",message:"This job is unavailable or has expired."});return true;}
if(job.status==="completed"||job.status==="failed"||job.status==="cancelled"){if(job.status==="completed")job.status="expired";await cleanup(job);json(res,200,{jobId:job.id,status:job.status});return true;}
const cancelled=manager.cancel(job.schedulerId,owner);if(!cancelled){json(res,409,{error:"JOB_NOT_CANCELLABLE",message:"This job has already finished."});return true;}
job.status="cancelled";job.expiresAt=Date.now()+limits.resultTtlSeconds*1000;void removeTemp(job);json(res,202,{jobId:job.id,status:"cancelled"});return true;
}
const match=url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]{40,64})(?:\/(download))?$/);
if(req.method==="GET"&&match){
const owner=sessionFor(req);if(!owner){json(res,401,{error:"SESSION_REQUIRED",message:"Your temporary session expired."});return true;}
const job=jobs.get(match[1]);if(!job||!sameOwner(job.owner,owner)){json(res,404,{error:"JOB_NOT_FOUND",message:"This job is unavailable or has expired."});return true;}
if(match[2]==="download"){
if(job.status!=="completed"){json(res,409,{error:"JOB_NOT_READY",message:"The converted file is not ready yet."});return true;}
let info;try{info=await stat(job.outputPath);}catch{await cleanup(job);json(res,410,{error:"RESULT_EXPIRED",message:"This result has expired. Upload the file again."});return true;}
res.writeHead(200,{"Content-Type":job.outputMime||"application/pdf","Content-Length":info.size,"Content-Disposition":contentDisposition(job.outputName),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
const stream=createReadStream(job.outputPath);stream.on("error",()=>{if(!res.headersSent)json(res,500,{error:"DOWNLOAD_FAILED",message:"The download failed. Retry before the result expires."});else res.destroy();});
res.once("finish",()=>{void cleanup(job);});stream.pipe(res);return true;
}
json(res,200,{jobId:job.id,status:job.status,error:job.error,expiresAt:new Date(job.expiresAt).toISOString()});return true;
}
json(res,404,{error:"NOT_FOUND",message:"API route not found."});return true;
}
return {handle,manager,stats:()=>manager.stats(),async close(){closing=true;clearInterval(sweeper);manager.close();for(const job of jobs.values())await cleanup(job);sessions.clear();}};
}
export function createFileFlowServer(options){const api=createFileFlowApi(options);const server=http.createServer((req,res)=>{void api.handle(req,res).then(handled=>{if(!handled)json(res,404,{error:"NOT_FOUND"});}).catch(()=>json(res,500,{error:"INTERNAL_ERROR",message:"Unexpected server error."}));});return {server,api};}
