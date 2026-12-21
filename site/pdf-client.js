import {pdfOperation} from './pdf-tools.js';
const rendering=new Set(['pdf-text','preview-pdf','compress-pdf']);
export function processPDF(id,files,options,progress){
 if(rendering.has(id)||typeof Worker==='undefined')return pdfOperation(id,files,options,progress);
 return new Promise((resolve,reject)=>{
   let worker;
   try{worker=new Worker(new URL('./pdf-edit-worker.js',import.meta.url),{type:'module'});}catch{return pdfOperation(id,files,options,progress).then(resolve,reject);}
   const finish=(error,result)=>{clearTimeout(timer);worker.terminate();error?reject(Error(error)):resolve(result);};
   const timer=setTimeout(()=>finish('PDF processing timed out. Try a smaller document.'),120000);
   worker.onmessage=e=>{if(e.data.progress)progress(...e.data.progress);else finish(e.data.error,e.data.result);};
   worker.onerror=()=>finish('PDF worker failed. Try a smaller document or refresh.');
   worker.onmessageerror=()=>finish('PDF worker output could not be read.');
   worker.postMessage({id,files,options});
 });
}
