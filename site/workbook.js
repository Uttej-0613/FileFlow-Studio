// Bounded, values-only OOXML workbook support. No macro or formula execution.
import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/zip.js';
import {parseXML,xmlEscape} from './advanced-data.js';
import {table,serializeCSV} from './data.js';
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',RELS='http://schemas.openxmlformats.org/package/2006/relationships',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CELL_LIMIT=100000, MAX_ENTRY=8*1024**2, MAX_TOTAL=32*1024**2;
const colName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
function checkGrid(rows){if(!rows.length||!rows[0].length||rows.length*rows[0].length>CELL_LIMIT||rows[0].length>1000||rows.some(r=>r.length!==rows[0].length))throw Error('Workbook must contain a rectangular table of at most 100,000 cells and 1,000 columns.');}
const xml=s=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s;
export function createXLSX(rows){
 checkGrid(rows);if(rows.flat().some(v=>String(v).length>32767||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(String(v))))throw Error('Workbook contains an invalid or oversized cell.');
 const sheet=xml('<worksheet xmlns="'+NS+'"><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>'<c r="'+colName(j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(v??'')+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>');
 if(sheet.length>MAX_ENTRY)throw Error('Worksheet exceeds XML size limit.');
 const parts={
 '[Content_Types].xml':xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
 '_rels/.rels':xml('<Relationships xmlns="'+RELS+'"><Relationship Id="rId1" Type="'+R+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
 'xl/workbook.xml':xml('<workbook xmlns="'+NS+'" xmlns:r="'+R+'"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>'),
 'xl/_rels/workbook.xml.rels':xml('<Relationships xmlns="'+RELS+'"><Relationship Id="rId1" Type="'+R+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
 'xl/worksheets/sheet1.xml':sheet};
 return new Blob([zipSync(Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,strToU8(v)])),{level:6})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export async function readXLSX(file){
 if(file.size>16*1024**2||!file.name.toLowerCase().endsWith('.xlsx')||file.type&&!['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream','application/zip'].includes(file.type))throw Error('Choose an XLSX file up to 16 MiB.');
 const a=new Uint8Array(await file.arrayBuffer());if(a[0]!==80||a[1]!==75)throw Error('Invalid XLSX ZIP signature.');
 // fflate checks the central directory; filter before allocation. Only workbook XML parts are inflated.
 let total=0,entries=0;const files=unzipSync(a,{filter:f=>{if(++entries>2000)throw Error('Too many archive entries.');if(!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name))return false;total+=f.originalSize;if(f.originalSize>MAX_ENTRY||f.size>MAX_ENTRY||total>MAX_TOTAL||f.compression===0&&f.originalSize!==f.size)throw Error('Expanded workbook exceeds safety limits.');return true;}});
 const doc=p=>{if(!Object.hasOwn(files,p))throw Error('Workbook is missing '+p);const bytes=files[p];if(bytes.length>MAX_ENTRY)throw Error('Expanded XML exceeds size limit.');return parseXML(strFromU8(bytes));};
 const workbook=doc('xl/workbook.xml'),rel=doc('xl/_rels/workbook.xml.rels');const first=workbook.getElementsByTagNameNS(NS,'sheet')[0];if(!first)throw Error('Workbook has no worksheets.');
 const rid=first.getAttributeNS(R,'id'),relation=[...rel.getElementsByTagNameNS(RELS,'Relationship')].find(x=>x.getAttribute('Id')===rid);if(!relation||relation.getAttribute('TargetMode')==='External')throw Error('Unsupported sheet relationship.');
 const target=relation.getAttribute('Target')||'',path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))throw Error('Unsupported worksheet path.');
 const sheet=doc(path),strings=Object.hasOwn(files,'xl/sharedStrings.xml')?[...doc('xl/sharedStrings.xml').getElementsByTagNameNS(NS,'si')].map(x=>[...x.getElementsByTagNameNS(NS,'t')].map(t=>t.textContent).join('')):[];
 const cells=[];let maxRow=0,maxCol=0,expanded=0;const seen=new Set();
 for(const c of sheet.getElementsByTagNameNS(NS,'c')){const m=/^([A-Z]{1,3})([1-9]\d*)$/.exec(c.getAttribute('r')||'');if(!m)throw Error('Invalid worksheet cell reference.');let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;const row=Number(m[2]);maxRow=Math.max(maxRow,row);maxCol=Math.max(maxCol,col);if(maxRow*maxCol>CELL_LIMIT||maxCol>1000||cells.length>=CELL_LIMIT)throw Error('Workbook exceeds 100,000-cell limit.');
 const t=c.getAttribute('t'),v=c.getElementsByTagNameNS(NS,'v')[0]?.textContent??'';let value=v;if(t==='s'){const i=Number(v);if(!Number.isInteger(i)||i<0||i>=strings.length)throw Error('Invalid shared string reference.');value=strings[i];}else if(t==='inlineStr')value=[...c.getElementsByTagNameNS(NS,'t')].map(x=>x.textContent).join('');else if(t==='b')value=v==='1'?'TRUE':'FALSE';if(seen.has(m[0]))throw Error('Duplicate cell reference.');seen.add(m[0]);expanded+=value.length;if(value.length>32767||expanded>8*1024**2)throw Error('Expanded worksheet values exceed safety limits.');cells.push([row-1,col-1,value]);}
 if(!maxRow||!maxCol)throw Error('First worksheet is empty.');const rows=Array.from({length:maxRow},()=>Array(maxCol).fill(''));for(const [r,c,v] of cells)rows[r][c]=v;checkGrid(rows);return rows;
}
export function workbookJSON(rows){const [header,...rest]=rows;if(header.some(h=>!h.trim())||new Set(header).size!==header.length)throw Error('The first worksheet row must contain unique nonempty headers.');const parts=[];let length=2;for(const r of rest){const line=JSON.stringify(Object.fromEntries(header.map((h,i)=>[h,r[i]])));length+=line.length+2;if(length>16*1024**2)throw Error('Expanded JSON exceeds 16 MiB.');parts.push(line);}return '['+parts.join(',\n')+']';}
