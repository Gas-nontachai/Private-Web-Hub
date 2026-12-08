const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('assets/adguard/worker.js','utf8');
test('worker reports loading and indexing times only after the full engine is ready', async () => {
  const messages=[], clocks=[0,10,30];
  const env={importScripts(){}, performance:{now:()=>clocks.shift()}, self:{postMessage:m=>messages.push(m)},
    fetch:async url=>({ok:true,json:async()=>url.startsWith('filter_')?{id:Number(url.match(/\d+/)[0])}:[]}),
    adguard:{init(filters){assert.deepEqual(Array.from(filters,f=>f.id),[2,3,11]);return {rules:123};}}};
  vm.createContext(env); vm.runInContext(source,env);
  await new Promise(setImmediate);
  assert.equal(messages.length,1); assert.equal(messages[0].kind,'ready');
  assert.equal(messages[0].rules,123);
  assert.equal(messages[0].timings.loadMs,10); assert.equal(messages[0].timings.indexMs,20);
});
