import {spawn} from "node:child_process";
import {stat,open} from "node:fs/promises";
import {join} from "node:path";
import {once} from "node:events";

export async function runOfficeConversion({inputPath,outputPath,operation,signal,maxOutputBytes}) {
  const python=process.env.PYTHON||"python3";
  const child=spawn(python,["companion/office_convert.py",operation,inputPath,outputPath],{stdio:["ignore","pipe","pipe"],shell:false,detached:process.platform!=="win32",env:{...process.env,HOME:process.env.HOME||"/tmp"}});
  let stdout="",stderr="";
  child.stdout.setEncoding("utf8");child.stderr.setEncoding("utf8");
  child.stdout.on("data",x=>{stdout=(stdout+x).slice(-8192);});
  child.stderr.on("data",x=>{stderr=(stderr+x).slice(-8192);});
  const killTree=()=>{try{if(process.platform!=="win32"&&child.pid)process.kill(-child.pid,"SIGKILL");else child.kill("SIGKILL");}catch{}};
  const abort=()=>{killTree();};
  signal?.addEventListener("abort",abort,{once:true});
  try {
    const [code]=await once(child,"close");
    if(signal?.aborted)throw Object.assign(new Error("Conversion cancelled or timed out."),{code:"JOB_CANCELLED"});
    if(code!==0)throw Object.assign(new Error(stderr.trim().slice(-1200)||"The Office conversion engine failed."),{code:"CONVERSION_FAILED"});
    const info=await stat(outputPath);
    if(!info.size||info.size>maxOutputBytes)throw Object.assign(new Error("Converted output exceeds the output size limit."),{code:"OUTPUT_SIZE_LIMIT"});
    const handle=await open(outputPath,"r");const header=Buffer.alloc(8);try{await handle.read(header,0,header.length,0);}finally{await handle.close();}
    const expectsPdf=operation.endsWith("-to-pdf");
    if(expectsPdf?header.subarray(0,5).toString("ascii")!=="%PDF-":header.subarray(0,2).toString("ascii")!=="PK")throw Object.assign(new Error("The conversion engine produced an invalid output file."),{code:"INVALID_OUTPUT"});
    return {ok:true,outputBytes:info.size,detail:stdout.trim().slice(-500)};
  } finally {signal?.removeEventListener("abort",abort);if(child.exitCode===null)killTree();}
}
