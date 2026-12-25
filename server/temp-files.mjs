import {mkdtemp,rm,mkdir,readdir,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {privateTempDirectoryName} from "./security.mjs";
export async function createJobTempDirectory(jobId,{root=tmpdir()}={}){const name=privateTempDirectoryName(jobId),directory=await mkdtemp(join(resolve(root),"fileflow-"+name.slice(0,12)+"-"));let cleaned=false;return {path:directory,async cleanup(){if(cleaned)return;cleaned=true;await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});}};}
export async function withJobTempDirectory(jobId,options,operation){const temp=await createJobTempDirectory(jobId,options);try{return await operation(temp.path);}finally{await temp.cleanup();}}
export async function cleanupStaleTempDirectories(root,{olderThanMs=24*60*60*1000,now=Date.now()}={}){await mkdir(root,{recursive:true,mode:0o700});let removed=0;for(const entry of await readdir(root,{withFileTypes:true})){if(!entry.isDirectory()||!entry.name.startsWith("fileflow-"))continue;const path=join(root,entry.name);try{const info=await stat(path);if(now-info.mtimeMs>olderThanMs){await rm(path,{recursive:true,force:true,maxRetries:2,retryDelay:100});removed++;}}catch{}}return removed;}
