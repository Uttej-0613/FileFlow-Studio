import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFileFlowServer} from "../server/api.mjs";

const inputs={
 "docx-to-pdf":["application/vnd.openxmlformats-officedocument.wordprocessingml.document",Buffer.from("PK\\x03\\x04fake-docx")],
 "pptx-to-pdf":["application/vnd.openxmlformats-officedocument.presentationml.presentation",Buffer.from("PK\\x03\\x04fake-pptx")],
 "xlsx-to-pdf":["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",Buffer.from("PK\\x03\\x04fake-xlsx")],
 "odt-to-pdf":["application/vnd.oasis.opendocument.text",Buffer.from("PK\\x03\\x04fake-odt")],
 "pdf-to-docx":["application/pdf",Buffer.from("%PDF-1.7 fake-pdf")],
 "pdf-to-xlsx":["application/pdf",Buffer.from("%PDF-1.7 fake-pdf")],
 "pdf-to-pptx":["application/pdf",Buffer.from("%PDF-1.7 fake-pdf")]
};
const output={pdf:"%PDF-1.7 test-result",docx:"PK\\x03\\x04docx-result",xlsx:"PK\\x03\\x04xlsx-result",pptx:"PK\\x03\\x04pptx-result"};
const mime={pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
async function start(t){
 const root=await mkdtemp(join(tmpdir(),"fileflow-office-api-"));
 const {server,api}=createFileFlowServer({limits:{tempRoot:join(root,"tmp"),maxRssBytes:1024*1024*1024},officeRunner:async({outputPath,operation})=>{const ext=operation.endsWith("-to-pdf")?"pdf":operation.slice(7);await writeFile(outputPath,Buffer.from(output[ext]));return {ok:true,outputBytes:Buffer.byteLength(output[ext])};}});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const url="http://127.0.0.1:"+server.address().port;
 t.after(async()=>{await api.close();await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});});
 return url;
}
async function session(url){const r=await fetch(url+"/api/session");const cookie=r.headers.get("set-cookie").split(";")[0];return {cookie,headers:{cookie,origin:url,"x-fileflow-request":"1"}};}
async function wait(url,user,id){for(let i=0;i<200;i++){const r=await fetch(url+"/api/jobs/"+id,{headers:user.headers});const d=await r.json();if(["completed","failed"].includes(d.status))return d;await new Promise(resolve=>setTimeout(resolve,10));}throw Error("job timeout");}

test("all seven Office conversion routes enforce MIME, sessions and output formats",async t=>{
 const url=await start(t),user=await session(url);
 for(const [operation,[contentType,bytes]] of Object.entries(inputs)){
  const upload=await fetch(url+"/api/jobs/"+operation,{method:"POST",headers:{...user.headers,"content-type":contentType},body:bytes});
  assert.equal(upload.status,202,operation);const job=await upload.json();const state=await wait(url,user,job.jobId);assert.equal(state.status,"completed",operation);
  const download=await fetch(url+job.downloadUrl,{headers:user.headers});assert.equal(download.status,200,operation);
  const expected=operation.endsWith("-to-pdf")?"pdf":operation.slice(7);
  assert.equal(download.headers.get("content-type"),mime[expected],operation);
  assert.ok((await download.arrayBuffer()).byteLength>0);
 }
 const wrong=await fetch(url+"/api/jobs/docx-to-pdf",{method:"POST",headers:{...user.headers,"content-type":"application/pdf"},body:Buffer.from("%PDF-")});
 assert.equal(wrong.status,415);
 const badOrigin=await fetch(url+"/api/jobs/docx-to-pdf",{method:"POST",headers:{...user.headers,origin:"https://evil.example","content-type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},body:inputs["docx-to-pdf"][1]});
 assert.equal(badOrigin.status,403);
});
test("office-client.js uses location.origin and no deleted staging URL",async()=>{
 const clientSource=await readFile(new URL("../site/office-client.js",import.meta.url),"utf8");
 assert.match(clientSource,/const API_BASE\s*=\s*location\.origin\s*;/);
 assert.doesNotMatch(clientSource,/fileflow-office-staging\.onrender\.com/);
});
