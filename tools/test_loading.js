// Delayed status requests must not overlap or restart a ready lesson.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync('static/js/lesson.js','utf8');
const body=source.slice(source.indexOf('function pollStatus()'),source.indexOf('// ---------- from stored lesson'));
let callback,resolve,calls=0,loads=0;
const ctx={pollTimer:null,pollEpoch:0,SUBJECT:'mathematics',TOPIC:'numbers',fromCache:null,LESSON_CACHE:'fixture',
 clearInterval:()=>{},setInterval:fn=>(callback=fn,1),
 fetch:()=>{calls++;return new Promise(r=>{resolve=r;});},readJSON:async r=>r,
 cacheWrite:()=>{},loadScript:()=>loads++,showError:()=>{},showNote:()=>{}};
vm.createContext(ctx);vm.runInContext(body,ctx);
(async()=>{
 ctx.pollStatus();const first=callback();await callback();assert.equal(calls,1);
 ctx.pollStatus();resolve({status:'ready'});await first;assert.equal(loads,0);assert.equal(calls,1);
 const next=callback();resolve({status:'pending'});await next;assert.equal(calls,2);
 console.log('PASS slow lesson polls: no overlap; stale responses ignored');
})().catch(e=>{console.error(e);process.exitCode=1;});
