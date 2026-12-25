import {parentPort,workerData} from "node:worker_threads";
import {readFile,writeFile} from "node:fs/promises";
import {PDFDocument,degrees} from "pdf-lib";
try{
const input=await readFile(workerData.inputPath);
if(input.byteLength>workerData.maxInputBytes)throw Object.assign(new Error("Input exceeds the conversion limit."),{code:"FILE_SIZE_LIMIT"});
const doc=await PDFDocument.load(input,{updateMetadata:false,throwOnInvalidObject:true});
const count=doc.getPageCount();
if(count<1||count>100)throw Object.assign(new Error("PDF must contain 1–100 pages."),{code:"PAGE_LIMIT"});
let output;
if(workerData.operation==="pdf-rotate"){
const angle=Number(workerData.options.angle??90);
if(![90,180,270].includes(angle))throw Object.assign(new Error("Rotation must be 90, 180 or 270 degrees."),{code:"INVALID_OPTION"});
for(const page of doc.getPages())page.setRotation(degrees((page.getRotation().angle+angle)%360));
output=await doc.save();
}else if(workerData.operation==="pdf-extract-page"){
const page=Number(workerData.options.page??1);
if(!Number.isInteger(page)||page<1||page>count)throw Object.assign(new Error("Page number is outside this PDF."),{code:"INVALID_OPTION"});
const out=await PDFDocument.create();const [copied]=await out.copyPages(doc,[page-1]);out.addPage(copied);output=await out.save();
}else throw Object.assign(new Error("Unsupported conversion operation."),{code:"UNSUPPORTED_OPERATION"});
if(output.byteLength>workerData.maxOutputBytes)throw Object.assign(new Error("Converted output exceeds the output size limit."),{code:"OUTPUT_SIZE_LIMIT"});
await writeFile(workerData.outputPath,output,{flag:"wx",mode:0o600});
parentPort.postMessage({ok:true,outputBytes:output.byteLength,pageCount:workerData.operation==="pdf-extract-page"?1:count});parentPort.close();
}catch(error){parentPort.postMessage({ok:false,code:error.code||"CONVERSION_FAILED",message:error.message||"Conversion failed."});parentPort.close();}
