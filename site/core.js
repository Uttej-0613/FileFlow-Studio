export const LIMITS = Object.freeze({files:50, fileBytes:64*1024**2, batchBytes:200*1024**2, outputBytes:200*1024**2, inputPixels:100_000_000, pixels:36_000_000, maxSide:8192, steps:12});
export const FORMATS = Object.freeze({'image/webp':'webp','image/jpeg':'jpg','image/png':'png'});
export const DEFAULT = Object.freeze({version:1,steps:[{type:'resize',width:1920,height:1920}],format:'image/webp',quality:85,prefix:'',suffix:'-processed'});
export const PRESETS = {
  web: DEFAULT,
  private: {version:1,steps:[],format:'image/jpeg',quality:90,prefix:'',suffix:'-clean'},
  gray: {version:1,steps:[{type:'resize',width:1600,height:1600},{type:'grayscale'}],format:'image/png',quality:100,prefix:'',suffix:'-gray'}
};
function integer(n,min,max,label){if(!Number.isInteger(n)||n<min||n>max)throw new Error(`${label} must be ${min}–${max}.`);return n;}
export function validateWorkflow(w){
  if(!w||w.version!==1||!Array.isArray(w.steps)||w.steps.length>LIMITS.steps)throw new Error('Invalid workflow version or step count.');
  if(!Object.hasOwn(FORMATS,w.format))throw new Error('Unsupported output format.');
  const steps=w.steps.map(s=>{
    if(!s||typeof s!=='object')throw new Error('Invalid step.');
    if(s.type==='resize')return {type:s.type,width:integer(s.width,1,6000,'Width'),height:integer(s.height,1,6000,'Height'),...(s.stretch===true?{stretch:true}:{})};
    if(s.type==='crop')return {type:s.type,x:integer(s.x,0,24000,'Left'),y:integer(s.y,0,24000,'Top'),width:integer(s.width,1,24000,'Crop width'),height:integer(s.height,1,24000,'Crop height')};
    if(s.type==='encode'&&Object.hasOwn(FORMATS,s.format))return {type:'encode',format:s.format,quality:integer(s.quality,1,100,'Quality')};
    if(s.type==='rotate'&&[90,180,270].includes(s.degrees))return {type:s.type,degrees:s.degrees};
    if(['grayscale','flipH','flipV'].includes(s.type))return {type:s.type};
    throw new Error('Unsupported or invalid step.');
  });
  for(const k of ['prefix','suffix'])if(typeof w[k]!=='string'||w[k].length>40||/[\\/:*?"<>|\x00-\x1f]/.test(w[k]))throw new Error('Invalid filename prefix or suffix (40 characters max; no path separators).');
  return {version:1,steps,format:w.format,quality:integer(w.quality,1,100,'Quality'),prefix:w.prefix,suffix:w.suffix};
}
export function fitSize(w,h,maxW,maxH){if(![w,h,maxW,maxH].every(n=>Number.isFinite(n)&&n>0))throw new Error('Invalid dimensions.');const r=Math.min(1,maxW/w,maxH/h);return [Math.max(1,Math.round(w*r)),Math.max(1,Math.round(h*r))];}
// Fit within a pixel budget as well as the browser canvas side limit.
export function boundedSize(w,h,maxPixels=LIMITS.pixels,maxSide=LIMITS.maxSide){
 if(![w,h,maxPixels,maxSide].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid image dimensions.');
 const r=Math.min(1,maxSide/w,maxSide/h,Math.sqrt(maxPixels/(w*h)));
 return [Math.max(1,Math.floor(w*r)),Math.max(1,Math.floor(h*r))];
}
export function outputName(name,workflow,used){
  let stem=name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').trim().replace(/[. ]+$/,'').slice(0,120)||'image';
  let base=(workflow.prefix+stem+workflow.suffix).replace(/^[. ]+|[. ]+$/g,'')||'image';
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base))base='_'+base;
  const ext=FORMATS[workflow.format];let candidate=`${base}.${ext}`,i=2;
  while(used.has(candidate.toLowerCase()))candidate=`${base}-${i++}.${ext}`;
  used.add(candidate.toLowerCase());return candidate;
}
export function bytesLabel(n){if(n<1024)return `${n} B`;if(n<1024**2)return `${(n/1024).toFixed(1)} KB`;return `${(n/1024**2).toFixed(1)} MB`;}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
// ZIP32, stored entries (images are already compressed), UTF-8 filenames.
export async function makeZip(entries){
  if(!entries.length||entries.length>LIMITS.files)throw new Error('Invalid ZIP entry count.');
  const local=[],central=[],encoder=new TextEncoder(),seen=new Set();let offset=0,total=0;
  for(const {name,blob} of entries){
    if(typeof name!=='string'||!name||/[\\/\x00-\x1f]/.test(name)||name==='.'||name==='..'||seen.has(name.toLowerCase()))throw new Error('Unsafe or duplicate ZIP filename.');seen.add(name.toLowerCase());
    total+=blob.size;if(total>LIMITS.outputBytes)throw new Error('ZIP exceeds output limit.');
    const filename=encoder.encode(name);if(filename.length>65535)throw new Error('Filename too long.');
    const crc=crc32(new Uint8Array(await blob.arrayBuffer()));
    const lh=new Uint8Array(30),l=new DataView(lh.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,blob.size,true);l.setUint32(22,blob.size,true);l.setUint16(26,filename.length,true);
    const ch=new Uint8Array(46),c=new DataView(ch.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,blob.size,true);c.setUint32(24,blob.size,true);c.setUint16(28,filename.length,true);c.setUint32(42,offset,true);
    local.push(lh,filename,blob);central.push(ch,filename);offset+=lh.length+filename.length+blob.size;
  }
  const size=central.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);return new Blob([...local,...central,end],{type:'application/zip'});
}
