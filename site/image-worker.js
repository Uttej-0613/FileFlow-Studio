import {processImage} from './image.js';
self.onmessage=async ({data:{file,workflow,options}})=>{
 try{self.postMessage({result:await processImage(file,workflow,options)});}
 catch(e){self.postMessage({error:e.message||'Image processing failed.'});}
};
