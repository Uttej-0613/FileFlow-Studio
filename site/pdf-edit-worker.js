import {pdfOperation} from './pdf-tools.js';
self.onmessage=async ({data:{id,files,options}})=>{
 try{const result=await pdfOperation(id,files,options,(n,total)=>self.postMessage({progress:[n,total]}));self.postMessage({result});}
 catch(e){self.postMessage({error:e.message||'PDF processing failed.'});}
};
