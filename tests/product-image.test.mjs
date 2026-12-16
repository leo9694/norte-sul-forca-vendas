import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../app/api/sankhya/product-image/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source.replace(/^import[^\n]+\n/gm,'').replace('export async function GET','return async function GET'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const run=(fetch,requireAppSession=async()=>({sellerId:10}),query='product=15',requireSession=async()=>({jsessionid:'demo'}))=>
  new Function('fetch','requireAppSession','sankhyaProductImageUrl','requireSession',js)(fetch,requireAppSession,code=>`https://images.invalid/${code}`,requireSession)(
    new Request(`http://localhost/api/sankhya/product-image?${query}`));

test('requires an app session, then streams the image without a technical login',async()=>{
  assert.equal((await run(()=>assert.fail('no image request allowed'),async()=>{throw new Error('AUTH_REQUIRED');})).status,401);
  const photo=await run(async url=>{
    assert.equal(url,'https://images.invalid/15');
    return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});
  },undefined,'product=15&retry=123');
  assert.equal(photo.status,200);
  assert.equal(photo.headers.get('content-type'),'image/jpeg');
  assert.equal(photo.headers.get('cache-control'),'private, max-age=86400');
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()),new Uint8Array([1,2,3]));
});

test('builds the OM image path with or without an explicit mge suffix',async()=>{
  const lib=await readFile(new URL('../app/api/_lib/sankhya.ts',import.meta.url),'utf8');
  const fn=lib.match(/export function sankhyaProductImageUrl[\s\S]*?\n}/)[0];
  const makeUrl=new Function('env',ts.transpileModule(fn.replace('export function','return function'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText);
  for(const suffix of ['','/','/mge','/mge/','/mge//']){
    assert.equal(makeUrl(()=>`https://om.invalid/base${suffix}`)(3247),'https://om.invalid/base/mge/Produto@IMAGEM@CODPROD=3247.dbimage');
  }
});

test('retries protected images once using only the server session at the original address',async()=>{
  for(const status of [200,401,403]){
    let calls=0;
    const photo=await run(async(url,options)=>{
      if(++calls===1)return new Response('login',{status,headers:{'content-type':'text/html; charset=utf-8'}});
      assert.equal(String(url),'https://images.invalid/15?mgeSession=demo');
      assert.equal(options.redirect,'manual');
      assert.equal(options.headers.Cookie,'JSESSIONID=demo');
      return new Response(new Uint8Array([1,2]),{headers:{'content-type':'image/png','set-cookie':'demo'}});
    });
    assert.equal(calls,2);
    assert.equal(photo.status,200);
    assert.equal(photo.headers.get('set-cookie'),null);
    assert.equal(photo.headers.get('content-type'),'image/png');
  }
});

test('does not request technical credentials for an absent photo',async()=>{
  let calls=0;
  const photo=await run(async()=>new Response('missing',{status:404,headers:{'content-type':'text/html'}}),
    undefined,undefined,async()=>{calls++;});
  assert.equal(photo.status,404);
  assert.equal(calls,0);
});

test('distinguishes a missing photo from a temporary failure and never caches an error as an image',async()=>{
  const missing=await run(async()=>new Response(null,{status:404}));
  const html=await run(async()=>new Response('<html>login</html>',{headers:{'content-type':'text/html'}}));
  const timeout=await run(async()=>{throw new DOMException('deadline','TimeoutError');});
  assert.equal(missing.status,404);
  assert.equal(html.status,502);
  assert.equal(timeout.status,504);
  for(const response of [missing,html,timeout])assert.match(response.headers.get('cache-control'),/no-store/);
});
