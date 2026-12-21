import {LIMITS,fitSize,boundedSize} from './core.js';
// Read dimensions before allocating a decoded bitmap. Reject unsupported or animated files.
export function imageHeader(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
 const str=(i,len)=>String.fromCharCode(...bytes.subarray(i,i+len));
 const u24=i=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536;
 const checked=(w,h,format)=>{if(!w||!h||w*h>LIMITS.inputPixels||Math.max(w,h)>32768)throw Error('Image exceeds the 100 MP / 32,768 px input safety limit.');return {width:w,height:h,format};};
 if(n>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&str(12,4)==='IHDR'){
   for(let i=8;i+12<=n;){const len=d.getUint32(i),tag=str(i+4,4);if(tag==='acTL')throw Error('Animated PNG is not supported.');if(tag==='IDAT')break;if(len>n-i-12)throw Error('Truncated PNG.');i+=len+12;}
   return checked(d.getUint32(16),d.getUint32(20),'image/png');
 }
 if(n>=4&&bytes[0]===255&&bytes[1]===216){
   let i=2;while(i<n){if(bytes[i++]!==255)break;while(bytes[i]===255)i++;const marker=bytes[i++];if(marker===0xda||marker===0xd9)break;if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;if(i+2>n)break;const len=d.getUint16(i);if(len<2||i+len>n)break;
     if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8)return checked(d.getUint16(i+5),d.getUint16(i+3),'image/jpeg');i+=len;}
   throw Error('Invalid or truncated JPEG header.');
 }
 if(n>=20&&str(0,4)==='RIFF'&&str(8,4)==='WEBP'){
   for(let i=12;i+8<=n;){const tag=str(i,4),len=d.getUint32(i+4,true),p=i+8;if(len>n-p)break;
     if(tag==='VP8X'&&len>=10){if(bytes[p]&2)throw Error('Animated WebP is not supported.');return checked(u24(p+4)+1,u24(p+7)+1,'image/webp');}
     if(tag==='VP8L'&&len>=5&&bytes[p]===0x2f){const bits=d.getUint32(p+1,true);return checked((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1,'image/webp');}
     if(tag==='VP8 '&&len>=10&&bytes[p+3]===0x9d&&bytes[p+4]===1&&bytes[p+5]===0x2a)return checked(d.getUint16(p+6,true)&0x3fff,d.getUint16(p+8,true)&0x3fff,'image/webp');i=p+len+(len%2);}
   throw Error('Invalid or truncated WebP header.');
 }
 throw Error('Unsupported or corrupt image. Choose a static JPEG, PNG or WebP file.');
}
function canvas(w,h){if(w*h>LIMITS.pixels||Math.max(w,h)>LIMITS.maxSide)throw Error('Output exceeds canvas safety limit. Choose smaller dimensions.');const c=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas unavailable.');return [c,ctx];}
function release(c){c.width=c.height=1;}
function encode(c,format,quality){if(typeof c.convertToBlob==='function')return c.convertToBlob({type:format,quality:quality/100}).then(b=>{if(!b||b.type!==format)throw Error('Browser cannot encode selected format. Try JPEG or PNG.');return b;});return new Promise((resolve,reject)=>c.toBlob(b=>{if(!b||b.type!==format)reject(Error('Browser cannot encode selected format. Try JPEG or PNG.'));else resolve(b);},format,quality/100));}
export async function processImage(file,w,{preview=false}={}){
 if(file.size>LIMITS.fileBytes)throw Error('File exceeds 64 MiB.');
 const header=imageHeader(new Uint8Array(await file.arrayBuffer()));
 const ext=file.name?.split('.').pop().toLowerCase(),expected=ext==='jpg'||ext==='jpeg'?'image/jpeg':ext==='png'?'image/png':ext==='webp'?'image/webp':null;
 if(expected&&expected!==header.format||file.type&&file.type!=='application/octet-stream'&&file.type!==header.format)throw Error('File extension or MIME type does not match image contents.');
 let bitmap,c,optimized=false,before=null;
 try{
   try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{throw Error('Image could not be decoded. Check that it opens in your photo viewer.');}
   const original=[bitmap.width,bitmap.height];if(original[0]*original[1]>LIMITS.inputPixels)throw Error('Decoded image exceeds the 100 MP input safety limit.');
   if(preview){const [small,ctx]=canvas(...fitSize(...original,160,160));try{ctx.drawImage(bitmap,0,0,small.width,small.height);before=await encode(small,'image/png',100);}catch{}finally{release(small);}}
   // First resize/crop directly from the decoded source; do not allocate a full-size canvas.
   let ops=w.steps.slice(),first=ops[0],width=original[0],height=original[1],source=null;
   if(first?.type==='crop'){if(first.x+first.width>width||first.y+first.height>height)throw Error('Crop extends outside the image.');source=[first.x,first.y,first.width,first.height];width=first.width;height=first.height;ops.shift();}
   else if(first?.type==='resize'){[width,height]=first.stretch?[first.width,first.height]:fitSize(width,height,first.width,first.height);ops.shift();}
   const dims=boundedSize(width,height);optimized=dims[0]!==width||dims[1]!==height;
   // Never silently change coordinates for a later crop in a multi-step workflow.
   if(optimized&&ops.some(s=>s.type==='crop'))throw Error('Large image workflow: add Resize or Crop as the first step so crop coordinates remain predictable.');
   let ctx;[c,ctx]=canvas(...dims);ctx.imageSmoothingQuality='high';if(source)ctx.drawImage(bitmap,...source,0,0,...dims);else ctx.drawImage(bitmap,0,0,...dims);bitmap.close();bitmap=null;
   for(const step of ops){
     if(step.type==='encode'){const x=c.getContext('2d');if(step.format==='image/jpeg'){x.globalCompositeOperation='destination-over';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.globalCompositeOperation='source-over';}const intermediate=await encode(c,step.format,step.quality);const b=await createImageBitmap(intermediate);try{x.clearRect(0,0,c.width,c.height);x.drawImage(b,0,0);}finally{b.close();}continue;}
     let width=c.width,height=c.height;
     if(step.type==='crop'){if(step.x+step.width>width||step.y+step.height>height)throw Error('Crop extends outside the image.');width=step.width;height=step.height;}
     if(step.type==='resize')[width,height]=step.stretch?[step.width,step.height]:fitSize(width,height,step.width,step.height);
     if(step.type==='rotate'&&step.degrees!==180)[width,height]=[height,width];
     const [next,n]=canvas(width,height);
     try{if(step.type==='crop')n.drawImage(c,step.x,step.y,width,height,0,0,width,height);
       else if(step.type==='rotate'){n.translate(width/2,height/2);n.rotate(step.degrees*Math.PI/180);n.drawImage(c,-c.width/2,-c.height/2);}
       else if(step.type==='flipH'||step.type==='flipV'){n.translate(step.type==='flipH'?width:0,step.type==='flipV'?height:0);n.scale(step.type==='flipH'?-1:1,step.type==='flipV'?-1:1);n.drawImage(c,0,0);}
       else if(step.type==='grayscale'){n.filter='grayscale(100%)';n.drawImage(c,0,0);}
       else{n.imageSmoothingQuality='high';n.drawImage(c,0,0,width,height);}
     }catch(e){release(next);throw e;}release(c);c=next;
   }
   // Composite white behind transparency without allocating another large canvas.
   if(w.format==='image/jpeg'){const n=c.getContext('2d');n.globalCompositeOperation='destination-over';n.fillStyle='#fff';n.fillRect(0,0,c.width,c.height);n.globalCompositeOperation='source-over';}
   const dimensions=[c.width,c.height],blob=await encode(c,w.format,w.quality);
   let thumbnail=null;
   if(preview){const [small,ctx]=canvas(...fitSize(c.width,c.height,160,160));try{ctx.imageSmoothingQuality='high';ctx.drawImage(c,0,0,small.width,small.height);thumbnail=await encode(small,'image/png',100);}catch{/* Thumbnail is optional; keep the valid output. */}finally{release(small);}}
   return {blob,original,dimensions,optimized,inputFormat:header.format,thumbnail,before};
 }finally{bitmap?.close();if(c)release(c);}
}
