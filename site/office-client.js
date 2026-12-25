import {bytesLabel} from './core.js';
const API_BASE=['localhost','127.0.0.1'].includes(location.hostname)?location.origin:'https://fileflow-office-staging.onrender.com';
const apiPath=path=>API_BASE+path;
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
const specs={
 'docx-to-pdf':{ext:'.docx',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',label:'Word document (.docx)'},
 'pptx-to-pdf':{ext:'.pptx',mime:'application/vnd.openxmlformats-officedocument.presentationml.presentation',label:'PowerPoint presentation (.pptx)'},
 'xlsx-to-pdf':{ext:'.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',label:'Excel workbook (.xlsx)'},
 'odt-to-pdf':{ext:'.odt',mime:'application/vnd.oasis.opendocument.text',label:'OpenDocument text (.odt)'},
 'pdf-to-docx':{ext:'.pdf',mime:'application/pdf',label:'PDF document (.pdf)',out:'DOCX'},
 'pdf-to-xlsx':{ext:'.pdf',mime:'application/pdf',label:'PDF document (.pdf)',out:'XLSX'},
 'pdf-to-pptx':{ext:'.pdf',mime:'application/pdf',label:'PDF document (.pdf)',out:'PPTX'}
};
export function officeTool(tool,root){
 const spec=specs[tool.id];let files=[],busy=false;
 root.innerHTML='<section class="panel"><div class="panel-head"><h2>Choose files</h2></div><div id="drop" class="drop"><strong>Drop files here</strong><p>'+spec.label+' · Up to 32 MiB per file</p><button id="choose" class="primary">Choose files</button><input id="file" type="file" multiple accept="'+spec.ext+'" hidden></div><div id="files" class="files"></div><div class="actions"><button id="clear">Clear queue</button><span id="count" class="hint">No files selected</span></div></section><section class="panel"><div class="panel-head"><h2>Convert</h2></div><p class="hint">'+(spec.out==='DOCX'?'Extracts selectable text into editable Word paragraphs. Original page layout, tables and complex formatting may not be preserved.':spec.out==='XLSX'?'Extracts selectable PDF text into separate worksheet pages. Table structure may need manual cleanup.':spec.out==='PPTX'?'Creates one editable-text slide per PDF page. Original design and layout are approximated.':'Converts the Office document using LibreOffice. Complex fonts, macros, embedded objects and unsupported features may not be preserved.')+'</p><button id="run" class="primary" disabled>'+tool.title+'</button><progress id="progress" max="1" value="0" aria-label="Conversion progress"></progress><p id="status" class="status" role="status" aria-live="polite">Select files to begin.</p></section><section class="panel"><div class="panel-head"><h2>Results</h2></div><p id="empty" class="empty">Converted files will appear here.</p><div id="results" class="results"></div></section>';
 const render=()=>{$('files').replaceChildren();files.forEach((f,i)=>{const r=el('div',undefined,'file-row'),info=el('div',undefined,'file-info');info.append(el('strong',f.name),el('small',bytesLabel(f.size)+' · '+(f.state||'Queued')));r.append(info);const b=el('button','Remove','quiet');b.type='button';b.disabled=busy;b.onclick=()=>{files.splice(i,1);render();};r.append(b);$('files').append(r);});$('count').textContent=files.length+' file(s)';$('run').disabled=busy||!files.length;};
 const add=list=>{let rejected=0;for(const f of list){if(files.length>=10||!f.name.toLowerCase().endsWith(spec.ext)||!f.size||f.size>32*1024**2){rejected++;continue;}files.push(f);}render();status(rejected?rejected+' file(s) rejected. Check extension and 32 MiB size limit.':'Files ready.',!!rejected);};
 $('choose').onclick=()=>$('file').click();$('file').onchange=()=>{add($('file').files);$('file').value='';};$('clear').onclick=()=>{if(busy)return;files=[];render();$('results').replaceChildren();$('empty').hidden=false;};
 for(const ev of ['dragover','dragenter','dragleave','drop'])$('drop').addEventListener(ev,e=>{e.preventDefault();$('drop').classList.toggle('drag',ev==='dragover'||ev==='dragenter');if(ev==='drop')add(e.dataTransfer.files);});
 async function convert(file){
   const session=await fetch(apiPath('/api/session'),{credentials:'include'});if(!session.ok)throw Error('Could not create a temporary conversion session.');
   const response=await fetch(apiPath('/api/jobs/'+tool.id),{method:'POST',credentials:'include',headers:{'Content-Type':spec.mime,'X-FileFlow-Request':'1'},body:file});
   const body=await response.json().catch(()=>({}));if(!response.ok)throw Error(body.message||'Upload failed ('+response.status+').');
   const job=body.jobId;if(!job)throw Error('The server did not return a conversion job.');
   const started=Date.now();let state;
   while(Date.now()-started<125000){
     await new Promise(r=>setTimeout(r,800));
     const poll=await fetch(apiPath('/api/jobs/'+job),{credentials:'include'});const data=await poll.json().catch(()=>({}));
     if(!poll.ok)throw Error(data.message||'Could not read conversion status.');
     state=data.status;
     if(state==='failed'||state==='cancelled')throw Error(data.errorMessage||data.error||'Conversion failed.');
     if(state==='completed'){
       const dl=await fetch(apiPath('/api/jobs/'+job+'/download'),{credentials:'include'});
       if(!dl.ok){const d=await dl.json().catch(()=>({}));throw Error(d.message||'Download failed.');}
       const blob=await dl.blob();const ext=tool.id.endsWith('to-pdf')?'.pdf':tool.id.endsWith('docx')?'.docx':tool.id.endsWith('xlsx')?'.xlsx':'.pptx';
       return {blob,name:file.name.replace(/\.[^.]+$/,'')+ext};
     }
     status(state==='queued'?'Waiting for an available conversion slot…':'Converting '+file.name+'…');
   }
   await fetch(apiPath('/api/jobs/'+job),{method:'DELETE',credentials:'include',headers:{'X-FileFlow-Request':'1'}});
   throw Error('Conversion timed out while waiting for the result. Try a smaller file.');
 }
 $('run').onclick=async()=>{if(busy||!files.length)return;busy=true;render();$('results').replaceChildren();$('empty').hidden=true;$('progress').max=files.length;$('progress').value=0;let done=0,failed=0;
   for(const file of files){file.state='Processing';render();status('Uploading '+file.name+'…');try{const result=await convert(file);const row=el('div',undefined,'result-row'),info=el('div',undefined,'file-info');info.append(el('strong',result.name),el('small',bytesLabel(result.blob.size)+' · Conversion complete'));const b=el('button','Download','quiet');b.type='button';b.onclick=()=>download(result.blob,result.name);row.append(info,b);$('results').append(row);done++;file.state='Complete';}catch(e){failed++;file.state='Failed';$('results').append(el('p',file.name+': '+e.message,'error'));}finally{$('progress').value=done+failed;render();}}
   busy=false;render();status(done+' completed · '+failed+' failed.',!!failed);
 };
 render();
}
