import test from 'node:test';import assert from 'node:assert/strict';import {parseCSV,table,serializeCSV,csvToJSON,jsonToCSV,dedupeCSV,cleanCSV,countWords,summarize} from '../site/data.js';import {imagesToPDF} from '../site/pdf.js';import {validateWorkflow,DEFAULT} from '../site/core.js';
test('CSV quotes, escaped quotes, commas, CRLF and multiline',()=>assert.deepEqual(parseCSV('\ufeffa,b\r\n"x,y","say ""hi""\nnext"\r\n'),[['a','b'],['x,y','say "hi"\nnext']]));
test('CSV malformed quotes',()=>{for(const s of ['a\n"x','a\nx"','a\n"x"z'])assert.throws(()=>parseCSV(s));});
test('CSV invalid headers and widths',()=>{for(const s of ['a,a\n1,2','a,\n1,2','a,b\n1'])assert.throws(()=>table(s));});
test('CSV conversion preserves strings and prototype-like keys',()=>assert.deepEqual(JSON.parse(csvToJSON('__proto__,id\nhello,001')),JSON.parse('[{"__proto__":"hello","id":"001"}]')));
test('JSON union headers, null and missing values',()=>assert.equal(jsonToCSV('[{"a":1},{"b":null,"a":false}]',false),'a,b\r\n1,\r\nfalse,'));
test('JSON rejects nested, empty and non-record values',()=>{for(const s of ['{}','[]','[null]','[{"x":[]}]','[{"x":{}}]'])assert.throws(()=>jsonToCSV(s));});
test('CSV spreadsheet formula protection',()=>{assert.equal(serializeCSV([['=1+1','  @x','normal','-42']]),"'=1+1,'  @x,normal,'-42");assert.equal(serializeCSV([['-42']],false),'-42');});
test('CSV duplicate rows stable order',()=>assert.deepEqual(dedupeCSV('a,b\n1,2\n2,1\n1,2'),{text:'a,b\r\n1,2\r\n2,1',removed:1}));
test('CSV trim and blank rows',()=>assert.equal(cleanCSV(' a ,b\n 1 , 2 \n\n , \n'),'a,b\r\n1,2'));
test('CSV cleaning rejects colliding headers',()=>assert.throws(()=>cleanCSV('a, a\n1,2')));
test('word count Unicode and line endings',()=>assert.deepEqual(countWords('Hello 世界\r\nDon’t stop!'),{words:4,characters:21,lines:2}));
test('empty word count',()=>assert.deepEqual(countWords(''),{words:0,characters:0,lines:0}));
test('extractive summary preserves original sentences',()=>{assert.equal(summarize('Cats eat fish. Cats like fish. Birds fly.',1),'Cats eat fish.');assert.throws(()=>summarize('',2));assert.throws(()=>summarize('x',0));});
test('crop validation',()=>{assert.deepEqual(validateWorkflow({...DEFAULT,steps:[{type:'crop',x:0,y:0,width:1,height:1}]}).steps,[{type:'crop',x:0,y:0,width:1,height:1}]);assert.throws(()=>validateWorkflow({...DEFAULT,steps:[{type:'crop',x:-1,y:0,width:1,height:1}]}));});
test('PDF rejects empty and malformed inputs',()=>{assert.throws(()=>imagesToPDF([]));assert.throws(()=>imagesToPDF([{bytes:new Uint8Array([1,2]),width:1,height:1}]));});

test('sparse JSON expansion is bounded before allocating a giant table',()=>{const records=Array.from({length:3000},(_,i)=>({['key'+i%1000]:i}));assert.throws(()=>jsonToCSV(JSON.stringify(records)),/2 million cells/);});
test('CSV JSON expansion is bounded',()=>{const text='a'.repeat(10000)+'\n'+Array(2000).fill('x').join('\n');assert.throws(()=>csvToJSON(text),/Output exceeds/);});
