import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogPhotoQueue } from '../app/catalog-photo-queue.ts';

test('visible photos have bounded concurrency and removed work is never started', async()=>{
  const queue=createCatalogPhotoQueue(4), started=[], releases=new Map(), cancelled=new AbortController();
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const add=(code,signal=new AbortController().signal,urgent=false)=>queue(signal,()=>new Promise(resolve=>{
    started.push(code);
    releases.set(code,resolve);
  }),urgent);
  for(let code=1;code<=5;code++)add(code);
  add(6,cancelled.signal);
  add(7,undefined,true);
  await flush();
  assert.deepEqual(started,[1,2,3,4]);
  cancelled.abort();
  releases.get(1)();
  await flush();
  assert.deepEqual(started,[1,2,3,4,7]);
  releases.get(2)();
  await flush();
  assert.deepEqual(started,[1,2,3,4,7,5]);
  for(const release of releases.values())release();
  await flush();
});
