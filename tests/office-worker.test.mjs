import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,chmod,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runOfficeConversion} from "../server/office-worker.mjs";

test("Office worker accepts valid five-byte PDF and four-byte OOXML signatures",async t=>{
 if(process.platform==="win32"){t.skip("Uses a temporary executable shim on POSIX.");return;}
 const root=await mkdtemp(join(tmpdir(),"fileflow-worker-signature-"));
 const shim=join(root,"fake-python");
 const previous=process.env.PYTHON;
 await writeFile(shim,'#!/bin/sh\nprintf "%s" "$FAKE_OUTPUT" > "$4"\n');
 await chmod(shim,0o700);
 process.env.PYTHON=shim;
 t.after(async()=>{if(previous===undefined)delete process.env.PYTHON;else process.env.PYTHON=previous;await rm(root,{recursive:true,force:true});});
 const input=join(root,"input");await writeFile(input,"fixture");
 const pdf=join(root,"output.pdf");process.env.FAKE_OUTPUT="%PDF-1.7 valid";
 const pdfResult=await runOfficeConversion({inputPath:input,outputPath:pdf,operation:"docx-to-pdf",maxOutputBytes:1024});
 assert.equal(pdfResult.ok,true);assert.equal((await readFile(pdf)).subarray(0,5).toString()," %PDF-".trim());
 const docx=join(root,"output.docx");process.env.FAKE_OUTPUT="PK\\x03\\x04";
 const officeResult=await runOfficeConversion({inputPath:input,outputPath:docx,operation:"pdf-to-docx",maxOutputBytes:1024});
 assert.equal(officeResult.ok,true);assert.equal((await readFile(docx)).subarray(0,2).toString(),"PK");
});
