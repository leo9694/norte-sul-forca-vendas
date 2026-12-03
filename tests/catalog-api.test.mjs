import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { orderPricesSql } from './helpers/order-prices.mjs';

const source=await readFile(new URL('../app/api/sankhya/catalog/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source.replace(/^import[^\n]+\n/gm,'').replace('export async function GET','return async function GET'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
async function request(params='', { manager=false, allowed=true, expired=false, truncated=false }={}) {
  const sql=[];
  const read=async (_session, statement)=>{
    sql.push(statement);
    if(statement.includes('COUNT(*) OVER () CATALOG_TOTAL')) return [{CODEMP:2,CODTAB:4,CATALOG_TOTAL:truncated?2:1}];
    if(truncated) return [{CODEMP:2,CODTAB:4},{CODEMP:2,CODTAB:8}];
    if(statement.includes('1 AUTORIZADO')) return allowed?[{AUTORIZADO:1}]:[];
    return [];
  };
  const GET = new Function('requireSession','canAnalyzeOtherSellers','queuedSankhyaQuery','readAllQueryRows','orderPricesSql',js)(
    async()=>{if(expired)throw new Error('AUTH_REQUIRED');return {sellerId:7};}, async(_session,query)=>{assert.equal(query,read);return manager;},
    ()=>read, (query,stmt)=>query(stmt), orderPricesSql);
  return {response:await GET(new Request('http://local/api/sankhya/catalog'+params)),sql};
}
test('live catalog lists only enabled tables in the authorized seller scope',async()=>{
  const seller=await request();
  assert.equal(seller.response.status,200);
  assert.match(seller.sql[0],/SELECT DISTINCT E.CODEMP,E.CODTAB,N.NOMETAB,EM.NOMEFANTASIA/);
  assert.match(seller.sql[0],/N.ATIVO='S'[\s\S]*N.AD_MOBILIDADE[\s\S]*P.CODVEND=7/);
  assert.equal(seller.sql.length,1);
  assert.deepEqual(await seller.response.json(),{options:[{CODEMP:2,CODTAB:4}]});
  const manager=await request('',{manager:true});
  assert.match(manager.sql[0],/V.CODVEND=P.CODVEND AND V.ATIVO='S'/);
  assert.equal(manager.response.headers.get('cache-control'),'private, no-store');
});
test('option lookup checks for truncation without querying products',async()=>{
  const result=await request('',{truncated:true});
  assert.equal(result.sql.length,2);
  assert.ok(result.sql.every(sql=>!sql.includes('TGFPRO') && !sql.includes('TGFGRU')));
  assert.deepEqual(await result.response.json(),{options:[{CODEMP:2,CODTAB:4},{CODEMP:2,CODTAB:8}]});
});
test('live catalog validates scope before reading products and uses only the selected table and company stock',async()=>{
  const denied=await request('?company=2&table=4',{allowed:false});
  assert.equal(denied.response.status,403);
  assert.equal(denied.sql.length,1);
  const result=await request('?company=2&table=4');
  assert.equal(result.response.status,200);
  assert.match(result.sql[0],/P.CODVEND=7[\s\S]*E.CODEMP=2 AND E.CODTAB=4/);
  assert.match(result.sql[2],/SELECT 2 CODEMP,4 CODTAB FROM DUAL/);
  assert.match(result.sql[2],/E.CODEMP=2 AND E.CODLOCAL=1010101/);
  assert.match(result.sql[2],/I.RN=1 AND I.VLRVENDA>0/);
  assert.equal((await request('?company=2')).response.status,400);
  assert.equal((await request('',{expired:true})).response.status,401);
});
