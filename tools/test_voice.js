// Exercise the real narrator against controlled audio clocks; no speech service calls.
const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  let pending = null, clip = null;
  const sandbox = {
    window: {}, AbortSignal, SERVER_TTS: true, performance: {now: () => 1000},
    setTimeout: (fn,ms) => {if(ms<4000)queueMicrotask(fn)},clearTimeout: () => {}, csrfHeaders: x=>x,
    URL: {createObjectURL: ()=>'blob:fixture',revokeObjectURL:()=>{}},
    fetch: () => new Promise(resolve=> { pending=resolve; }),
    Audio: class {
      constructor(){ this.currentTime=0;this.duration=8;this.played=false;clip=this; }
      play(){this.played=true;if(this.onplaying)this.onplaying();return Promise.resolve();}
      pause(){this.played=false;}
    },
  };
  vm.createContext(sandbox);vm.runInContext(fs.readFileSync('static/js/voice.js','utf8'),sandbox);
  const voice=sandbox.window.Voice;
  voice.speak('A controlled narration line.');
  assert.equal(voice.progress(30),0,'freeze while waiting for synthesis');
  voice.pause();
  pending({ok:true,status:200,blob:async()=>({size:100,type:"audio/wav"})});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(clip.played,false,'pausing pending synthesis must also prevent late playback');
  voice.resume();assert.equal(clip.played,true);
  clip.currentTime=2;
  assert.equal(voice.progress(30),.25,'use actual audio length, not the estimated speech duration');
  voice.setRate(1.25);assert.equal(clip.playbackRate,1.25);assert.equal(voice.progress(30),.25);
  voice.pause();assert.equal(clip.played,false);assert.equal(voice.progress(30),.25);
  voice.resume();clip.currentTime=8;clip.onended();assert.equal(voice.isDone(),true);assert.equal(voice.progress(30),1);
  voice.cancel();assert.equal(voice.isDone(),true);
  let browserCalls=0, completed=0;
  sandbox.window.speechSynthesis={speak(){browserCalls++;}};
  sandbox.speechSynthesis=sandbox.window.speechSynthesis;
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  voice.preload("A slow response.");
  const firstRequest=pending;
  voice.speak("A slow response.",()=>completed++);
  assert.equal(pending,firstRequest);
  pending({ok:false,status:429});
  await flush();
  assert(!voice.isBlocked()&&!voice.isDone());
  assert.notEqual(pending,firstRequest);
  pending({ok:false,status:403});
  await flush();
  assert(voice.isBlocked() && !voice.isDone());
  assert.equal(completed,0);
  voice.retry();
  pending({ok:true,status:200,blob:async()=>({size:100,type:"audio/wav"})});
  await flush();
  clip.onerror();
  assert(voice.isBlocked() && !voice.isDone());
  voice.retry();
  pending({ok:true,status:200,blob:async()=>({size:100,type:"audio/wav"})});
  await flush();
  clip.onended();
  assert.equal(completed,1);
  voice.speak("Stale reply.",()=>completed++);
  voice.cancel();
  pending({ok:true,status:200,blob:async()=>({size:100,type:"audio/wav"})});
  await flush();
  assert.equal(completed,1);
  const requests=[];
  sandbox.fetch=async (_,options)=>{
    requests.push(JSON.parse(options.body).text);
    if(requests.length===1)return new Promise(resolve=>{pending=resolve;});
    if(requests.length===2)throw new TypeError("connection closed");
    return {ok:true,status:200,blob:async()=>({size:100,type:"audio/mpeg"})};
  };
  voice.preload("First.");
  voice.preload("Later.");
  voice.speak("Now.",()=>completed++);
  assert.deepEqual(requests,["First."]);
  pending({ok:false,status:502});
  await flush();
  assert.deepEqual(requests,["First.","Now.","Now.","Later."]);
  clip.onended();
  assert.equal(completed,2);
  let attempts=0;
  sandbox.fetch=async (_,options)=>{
    assert.deepEqual(JSON.parse(options.body),{text:"A.",upcoming:["B.","C."]});
    if(++attempts<4)return {ok:false,status:502};
    return {ok:true,status:200,headers:{get:()=>"3,6,9"},blob:async()=>new Blob(["abcdefghi"],{type:"audio/mpeg"})};
  };
  voice.plan(["A.","B.","C."]);
  voice.speak("A.",()=>completed++);
  voice.preload("B.");
  voice.preload("C.");
  await flush();
  clip.onended();
  for(const line of ["B.","C."]){
    voice.speak(line,()=>completed++);
    clip.onended();
  }
  assert.equal(attempts,4);
  assert.equal(completed,5);
  assert.equal(browserCalls,0);
  console.log('PASS audio clock: synthesis wait, pending pause, duration scaling, speed, pause/resume, completion');
})();
