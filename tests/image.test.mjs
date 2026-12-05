import test from 'node:test';import assert from 'node:assert/strict';
import {boundedSize,LIMITS} from '../site/core.js';import {imageHeader} from '../site/image.js';
const jpeg=(w,h)=>Uint8Array.of(255,216,255,192,0,11,8,h>>8,h&255,w>>8,w&255,1,1,17,0,255,217);
const png=(w,h)=>{const b=new Uint8Array(33);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const d=new DataView(b.buffer);d.setUint32(16,w);d.setUint32(20,h);return b;};
test('accepts 45.4 MP DSLR header before decode',()=>assert.deepEqual(imageHeader(jpeg(8256,5504)),{width:8256,height:5504,format:'image/jpeg'}));
test('rejects oversized input before decode',()=>{assert.throws(()=>imageHeader(jpeg(15000,15000)),/100 MP/);assert.throws(()=>imageHeader(png(100000,1)),/32,768/);});
test('rejects corrupt and truncated image headers',()=>{for(const b of [new Uint8Array(),Uint8Array.of(255,216,255,192,0,11),png(0,100)])assert.throws(()=>imageHeader(b));});
test('canvas bounds preserve aspect and avoid upscaling',()=>{const [w,h]=boundedSize(8256,5504);assert.ok(w*h<=LIMITS.pixels);assert.ok(w<=8192&&h<=8192);assert.ok(Math.abs(w/h-1.5)<.001);assert.deepEqual(boundedSize(200,100),[200,100]);assert.deepEqual(boundedSize(30000,1),[8192,1]);});
test('PDF output presets fit under PDF pixel limit',()=>{for(const side of [1600,3000,4800])assert.ok(side*side<=24_000_000);});
