import {processImage as fallback} from './image.js';
// One worker per operation; terminate on completion, timeout or crash.
export async function processImage(file,workflow,options){
 if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||typeof createImageBitmap==='undefined')return fallback(file,workflow,options);
 return new Promise((resolve,reject)=>{
   let worker;
   try{worker=new Worker(new URL('./image-worker.js',import.meta.url),{type:'module'});}catch{return fallback(file,workflow,options).then(resolve,reject);}
   const finish=(error,value)=>{clearTimeout(timer);worker.terminate();error?reject(Error(error)):resolve(value);};
   const timer=setTimeout(()=>finish('Image processing timed out. Try a smaller image.'),120000);
   worker.onmessage=e=>finish(e.data.error,e.data.result);
   worker.onerror=()=>finish('Image worker failed. Try a smaller image or refresh.');
   worker.onmessageerror=()=>finish('Image worker output could not be read.');
   worker.postMessage({file,workflow,options});
 });
}
