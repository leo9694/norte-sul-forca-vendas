import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
function worker() {
  const handlers = new Map(), stored = new Map();
  let network = async () => new Response('not found', {status:404});
  let calls = 0;
  runInNewContext(source, {
    self: {location:new URL('https://app.local'),addEventListener:(name,fn)=>handlers.set(name,fn)},
    caches: {
      match:async req=>stored.get(req.url ?? req)?.clone(),
      open:async()=>({put:async(req,res)=>{stored.set(req.url ?? req,res);}}),
    },
    fetch:(...args)=>{calls++;return network(...args);}, URL, Response,
  });
  return {
    request(path, mode='cors') {
      let result;
      handlers.get('fetch')({request:{url:'https://app.local'+path,method:'GET',mode},respondWith:value=>{result=value;}});
      return result;
    },
    setNetwork(fn) {network=fn;},
    get calls() {return calls;},
  };
}

test('already downloaded hashed PDF module survives removal from the next deployment', async () => {
  const sw=worker(), old='/assets/jspdf.es.min-DfK0YwS5.js';
  sw.setNetwork(async()=>new Response('previous JS'));
  assert.equal(await (await sw.request(old)).text(),'previous JS');
  sw.setNetwork(async()=>new Response('not found',{status:404}));
  assert.equal(await (await sw.request(old)).text(),'previous JS');
  assert.equal(sw.calls,1);
  assert.equal((await sw.request('/assets/jspdf.es.min-NewHash1.js')).status,404);
});

test('navigation still fetches the latest HTML and never caches API responses', async () => {
  const sw=worker();
  sw.setNetwork(async(_request,options)=>new Response(options?.cache));
  assert.equal(await (await sw.request('/', 'navigate')).text(),'no-cache');
  sw.setNetwork(async()=>new Response('new HTML'));
  assert.equal(await (await sw.request('/', 'navigate')).text(),'new HTML');
  assert.equal(sw.request('/api/example'),undefined);
});
