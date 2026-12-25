import os from "node:os";\nimport {readFileSync} from "node:fs";
import {createOpaqueId} from "./security.mjs";
const clock=()=>performance.now();
function readLimit(path){try{const value=readFileSync(path,"utf8").trim();if(value==="max")return null;const parsed=Number(value);return Number.isSafeInteger(parsed)&&parsed>0?parsed:null;}catch{return null;}}
export function readResourceSnapshot(){const rssBytes=process.memoryUsage().rss,hostFree=os.freemem();const limit=readLimit("/sys/fs/cgroup/memory.max");const current=readLimit("/sys/fs/cgroup/memory.current");const cgroupFree=limit!==null&&current!==null?Math.max(0,limit-current):null;return {freeMemoryBytes:cgroupFree===null?hostFree:Math.min(hostFree,cgroupFree),totalMemoryBytes:limit??os.totalmem(),rssBytes};}
export class ResourceManager{
#limits;#snapshot;#queue=[];#active=new Map();#pending=new Map();#cpu=0;#timer;
#metrics={accepted:0,rejected:0,completed:0,failed:0,timedOut:0,peakRssBytes:0,totalQueueWaitMs:0,totalDurationMs:0,cpuSamples:[]};
constructor(limits,{snapshot=readResourceSnapshot,pollIntervalMs=250}={}){this.#limits=limits;this.#snapshot=snapshot;this.#metrics.peakRssBytes=snapshot().rssBytes;if(pollIntervalMs>0){this.#timer=setInterval(()=>this.#pump(),pollIntervalMs);this.#timer.unref?.();}}
submit({sessionId,bytes,cpuIntensive=true,run}){
if(typeof sessionId!=="string"||!sessionId||typeof run!=="function")return {accepted:false,code:"INVALID_JOB",message:"The job request is invalid."};
if(!Number.isSafeInteger(bytes)||bytes<1||bytes>this.#limits.maxBatchBytes)return {accepted:false,code:"BATCH_SIZE_LIMIT",message:"This upload exceeds the allowed batch size."};
if((this.#pending.get(sessionId)||0)>=this.#limits.perUserConcurrentJobs)return this.#reject("SESSION_LIMIT","You already have the maximum number of active or queued jobs.");
if(this.#queue.length>=this.#limits.maxQueuedJobs)return this.#reject("QUEUE_FULL","FileFlow is busy. Your job was not queued; please retry shortly.");
const job={id:createOpaqueId(),sessionId,bytes,cpuIntensive,run,enqueuedAt:clock()};job.completion=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject;});this.#queue.push(job);this.#pending.set(sessionId,(this.#pending.get(sessionId)||0)+1);this.#metrics.accepted++;this.#pump();
return {accepted:true,jobId:job.id,status:this.#active.has(job.id)?"processing":"queued",completion:job.completion};
}
#reject(code,message){this.#metrics.rejected++;return {accepted:false,code,message,retryAfterSeconds:5};}
#canStart(job,r){return this.#active.size<this.#limits.globalConcurrentJobs&&(!job.cpuIntensive||this.#cpu<this.#limits.cpuConcurrentJobs)&&r.rssBytes<this.#limits.maxRssBytes&&r.freeMemoryBytes>=this.#limits.minFreeMemoryBytes;}
#pump(){let r;try{r=this.#snapshot();}catch{return;}this.#metrics.peakRssBytes=Math.max(this.#metrics.peakRssBytes,r.rssBytes||0);while(this.#queue.length){const i=this.#queue.findIndex(j=>this.#canStart(j,r));if(i<0)break;this.#start(this.#queue.splice(i,1)[0]);}}
#start(job){const started=clock(),wait=Math.max(0,started-job.enqueuedAt),cpuBefore=process.cpuUsage(),controller=new AbortController();this.#active.set(job.id,{sessionId:job.sessionId,started});if(job.cpuIntensive)this.#cpu++;this.#metrics.totalQueueWaitMs+=wait;
let timer;const task=Promise.resolve().then(()=>job.run({signal:controller.signal,jobId:job.id}));
timer=setTimeout(()=>{controller.abort(new Error("Processing timed out"));this.#metrics.timedOut++;job.reject(Object.assign(new Error("Processing timed out. Retry with a smaller file."),{code:"PROCESSING_TIMEOUT"}));},this.#limits.processingTimeoutMs);timer.unref?.();
task.then(value=>{clearTimeout(timer);job.resolve(value);this.#release(job,started,cpuBefore,null);},error=>{clearTimeout(timer);job.reject(error);this.#release(job,started,cpuBefore,error);});
}
#release(job,started,cpuBefore,null),e=>this.#release(job,started,cpuBefore,e));
const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort(new Error("Processing timed out"));this.#metrics.timedOut++;reject(Object.assign(new Error("Processing timed out. Retry with a smaller file."),{code:"PROCESSING_TIMEOUT"}));},this.#limits.processingTimeoutMs);timer.unref?.();});
job.completion=Promise.race([task,timeout]).finally(()=>clearTimeout(timer));
}
#release(job,started,cpuBefore,error){const duration=clock()-started,cpu=process.cpuUsage(cpuBefore),micros=Math.max(1,duration*1000);this.#metrics.cpuSamples.push(((cpu.user+cpu.system)/micros/Math.max(1,os.cpus().length))*100);this.#metrics.totalDurationMs+=duration;if(error)this.#metrics.failed++;else this.#metrics.completed++;this.#active.delete(job.id);if(job.cpuIntensive)this.#cpu--;const n=(this.#pending.get(job.sessionId)||1)-1;if(n)this.#pending.set(job.sessionId,n);else this.#pending.delete(job.sessionId);this.#pump();}
notifyResourcesChanged(){this.#pump();}
stats(){const s=[...this.#metrics.cpuSamples].sort((a,b)=>a-b),p=q=>s.length?s[Math.min(s.length-1,Math.ceil(s.length*q)-1)]:0,done=this.#metrics.completed+this.#metrics.failed;return {...this.#metrics,cpuSamples:undefined,activeJobs:this.#active.size,queuedJobs:this.#queue.length,cpuActiveJobs:this.#cpu,averageQueueWaitMs:done?this.#metrics.totalQueueWaitMs/done:0,averageDurationMs:done?this.#metrics.totalDurationMs/done:0,cpuPercentP50:p(.5),cpuPercentP95:p(.95),resources:this.#snapshot()};}
close(){clearInterval(this.#timer);const lost=this.#queue.splice(0);for(const j of lost){j.reject(Object.assign(new Error("Server is shutting down; please re-upload this file."),{code:"JOB_INTERRUPTED"}));const n=(this.#pending.get(j.sessionId)||1)-1;if(n)this.#pending.set(j.sessionId,n);else this.#pending.delete(j.sessionId);}return lost.length;}
}