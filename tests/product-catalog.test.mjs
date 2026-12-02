import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../app/api/sankhya/data/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source.replace(/^import[^\n]+\n/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/export /g,'');

test('opt-in catalog includes products without stock or prices, keeps customer scope and paginates',async()=>{
  const queries=[];
  const get=new Function('requireSession','executeQuery','priceInheritanceCtes',js+';return GET;')(
    async()=>({sellerId:7}),async(_session,sql)=>{queries.push(sql);return [{TOTAL_COUNT:45}];},()=> 'HERANCA_PRECOS AS (SELECT 1 FROM DUAL)');
  const query=(kind,extra='')=>get(new Request(`http://local?kind=${kind}&partner=12&priceCode=3&company=1${extra}`));
  assert.deepEqual(await (await query('products')).json(),{rows:[]});
  assert.equal(queries.length,0);
  await query('products','&q=ALFACE');
  assert.match(queries[0],/\n\s+JOIN ESTOQUE E/);
  assert.match(queries[0],/AND VLRVENDA > 0/);
  const enabled=await query('products','&includeOutOfStock=1&page=2&limit=15');
  assert.equal(enabled.status,200);
  assert.equal((await enabled.json()).hasMore,true);
  assert.match(queries[1],/LEFT JOIN ESTOQUE E[\s\S]*LEFT JOIN PRECOS PR/);
  assert.match(queries[1],/NVL\(E\.DISPONIVEL, 0\) DISPONIVEL/);
  assert.match(queries[1],/P\.ATIVO = 'S'[\s\S]*P\.AD_MOBILIDADE = 'S'[\s\S]*CL\.CODVEND = 7/);
  assert.match(queries[1],/PAGE_ROW BETWEEN 16 AND 30/);
  assert.doesNotMatch(queries[1],/AND VLRVENDA > 0/);
  await query('productGroups','&includeOutOfStock=1');
  for(const sql of queries.slice(2)){
    assert.match(sql,/P\.ATIVO = 'S' AND P\.AD_MOBILIDADE = 'S'[\s\S]*CL\.CODVEND = 7/);
    assert.doesNotMatch(sql,/TGFEST/);
  }
});
