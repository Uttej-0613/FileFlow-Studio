import {table,serializeCSV,TEXT_LIMIT,jsonToCSV} from './data.js';
const enc=new TextEncoder();
export function checkedText(s,max=TEXT_LIMIT){if(typeof s!=='string'||enc.encode(s).length>max)throw Error('Text exceeds the supported size limit.');return s;}
export function csvOperation(id,input,o={}){
 const {header,rows}=table(input),col=()=>{const i=header.indexOf(o.column);if(i<0)throw Error('Enter an exact column name: '+header.slice(0,12).join(', '));return i;};
 let h=header,r=rows;const seen=new Set(),dups=[];
 if(id==='validate-csv'||id==='detect-duplicates'){rows.forEach((row,i)=>{const k=JSON.stringify(row);if(seen.has(k))dups.push(i+2);seen.add(k);});const report={valid:true,columns:header.length,dataRows:rows.length,duplicateRows:dups.length,duplicateRecordNumbers:dups};return {text:JSON.stringify(report,null,2),name:'report.json',rows:[header,...rows.slice(0,30)]};}
 if(id==='filter-csv'){const i=col();r=rows.filter(row=>o.match==='exact'?row[i]===o.value:row[i].toLowerCase().includes((o.value||'').toLowerCase()));}
 if(id==='sort-csv'){const i=col();const cmp=o.numeric?(a,b)=>{const x=Number(a[i]),y=Number(b[i]);if(!Number.isFinite(x)||!Number.isFinite(y)||!a[i].trim()||!b[i].trim())throw Error('Numeric sort requires numbers in every selected cell.');return x-y;}: (a,b)=>a[i].localeCompare(b[i],undefined,{numeric:true});r=[...rows].sort((a,b)=>(o.direction==='desc'?-1:1)*cmp(a,b));}
 if(id==='remove-columns'){const remove=new Set(o.column.split(',').map(s=>s.trim()).filter(Boolean));if(!remove.size||[...remove].some(c=>!header.includes(c)))throw Error('Enter one or more exact column names separated by commas.');const keep=header.map((c,i)=>remove.has(c)?-1:i).filter(i=>i>=0);if(!keep.length)throw Error('At least one column must remain.');h=keep.map(i=>header[i]);r=rows.map(row=>keep.map(i=>row[i]));}
 return {text:serializeCSV([h,...r],o.protect!==false),name:'result.csv',rows:[h,...r.slice(0,30)]};
}
export function textOperation(id,input,o={}){
 checkedText(input);
 let text;
 switch(id){
 case 'replace-text':{if(!o.find)throw Error('Enter text to find.');const find=checkedText(o.find),replacement=checkedText(o.replacement||'');let count=0,at=0;while((at=input.indexOf(find,at))!==-1){count++;at+=find.length;}if(enc.encode(input).length+count*(enc.encode(replacement).length-enc.encode(find).length)>16*1024**2)throw Error('Replacement output exceeds 16 MiB.');text=input.split(find).join(replacement);break;}
 case 'trim-spaces':text=input.split(/\r\n|\r|\n/).map(l=>l.trim().replace(/[^\S\r\n]+/g,' ')).join('\n');break;
 case 'remove-blank':text=input.split(/\r\n|\r|\n/).filter(l=>l.trim()).join('\n');break;
 case 'text-to-csv':{const rows=[['text'],...input.split(/\r\n|\r|\n/).map(l=>[l])];return {text:serializeCSV(rows,o.protect!==false),name:'text.csv',rows:rows.slice(0,31)};}
 case 'base64-encode':{const a=enc.encode(input);let b='';for(let i=0;i<a.length;i+=8192)b+=String.fromCharCode(...a.subarray(i,i+8192));text=btoa(b);break;}
 case 'base64-decode':{const v=input.replace(/\s/g,'');if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v))throw Error('Invalid Base64. Use standard padded Base64.');text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(v),c=>c.charCodeAt(0)));break;}
 case 'url-encode':text=encodeURIComponent(input);break;
 case 'url-decode':try{text=decodeURIComponent(input);}catch{throw Error('Invalid percent encoding.');}break;
 default:throw Error('Unknown text operation');
 }
 return {text:checkedText(text,16*1024**2),name:'result.txt'};
}
export function parseXML(text){
 checkedText(text,8*1024**2);if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(text))throw Error('XML DTDs and entities are not supported.');
 const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror')||!doc.documentElement)throw Error('Invalid XML.');return doc;
}
export function xmlToJSON(text){
 const doc=parseXML(text);let count=0;
 const walk=(e,depth)=>{if(++count>30000||depth>64)throw Error('XML tree exceeds safety limits.');return {name:e.tagName,attributes:Object.fromEntries([...e.attributes].map(a=>[a.name,a.value])),children:[...e.childNodes].filter(n=>n.nodeType===1||n.nodeType===3||n.nodeType===4).map(n=>n.nodeType===1?walk(n,depth+1):n.nodeValue)};};
 return JSON.stringify(walk(doc.documentElement,0),null,2);
}
export const xmlEscape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
export function jsonToXML(text){const data=JSON.parse(text);let count=0;const walk=(v,d)=>{if(++count>30000||d>64)throw Error('JSON tree exceeds safety limits.');if(v===null)return '<null/>';if(Array.isArray(v))return '<array>'+v.map(x=>'<item>'+walk(x,d+1)+'</item>').join('')+'</array>';if(typeof v==='object')return '<object>'+Object.entries(v).map(([k,x])=>'<entry key="'+xmlEscape(k)+'">'+walk(x,d+1)+'</entry>').join('')+'</object>';return '<'+typeof v+'>'+xmlEscape(v)+'</'+typeof v+'>';};const result='<?xml version="1.0" encoding="UTF-8"?>\n<json>'+walk(data,0)+'</json>';if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(result))throw Error('JSON contains characters not valid in XML 1.0.');return checkedText(result,16*1024**2);}
export function recordsTable(text){return table(jsonToCSV(text,false));}
