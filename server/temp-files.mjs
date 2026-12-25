import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {privateTempDirectoryName} from "./security.mjs";
export async function createJobTempDirectory(jobId,{root=tmpdir()}={}){const name=privateTempDirectoryName(jobId),directory=await mkdtemp(join(resolve(root),"fileflow-"+name.slice(0,12)+"-"));let cleaned=false;return {path:directory,async cleanup(){if(cleaned)return;cleaned=true;await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});}};}
export async function withJobTempDirectory(jobId,options,operation){const temp=await createJobTempDirectory(jobId,options);try{return await operation(temp.path);}finally{await temp.cleanup();}}