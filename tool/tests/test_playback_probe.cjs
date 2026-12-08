const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('probe reports video frame deltas and buffering, then removes all listeners', () => {
  let now = 0, cleared = false;
  const listeners = new Map(), windowListeners = new Map();
  const env = {performance:{now:()=>now}, console:{log(){}}, setTimeout:()=>1, clearTimeout:()=>cleared=true,
    window:{addEventListener:(k,v)=>windowListeners.set(k,v), removeEventListener:k=>windowListeners.delete(k)}};
  vm.createContext(env);
  vm.runInContext(fs.readFileSync('tool/android/playback_probe.js','utf8'), env);
  let total = 100, dropped = 5;
  const video = {tagName:'VIDEO', paused:false, readyState:4, videoWidth:1280, videoHeight:720,
    getVideoPlaybackQuality:()=>({totalVideoFrames:total,droppedVideoFrames:dropped}),
    addEventListener:(k,v)=>listeners.set(k,v), removeEventListener:k=>listeners.delete(k)};
  const probe = env.startPlaybackProbe(video);
  now=1000; listeners.get('waiting')(); now=3000; listeners.get('playing')();
  now=10000; total=400; dropped=15;
  const result=probe.stop();
  assert.equal(result.totalFrames,300); assert.equal(result.droppedFrames,10);
  assert.equal(result.waitingMs,2000); assert.equal(result.waitingEvents,1);
  assert.equal(listeners.size,0); assert.equal(windowListeners.size,0); assert(cleared);
  assert.equal(probe.stop(),result);
  assert.throws(()=>env.startPlaybackProbe(null),/frame/);
  assert.throws(()=>env.startPlaybackProbe(video,NaN),/Duration/);
});
