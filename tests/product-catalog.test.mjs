import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { loadedOrderCatalog } from '../app/order-catalog.ts';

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

test('loaded catalog combines active products with the selected company stock and table price',()=>{
  const company=1,table=8;
  const snapshot={
    tables:[{CODEMP:company,CODTAB:table}],
    catalogProducts:[
      {CODPROD:3,DESCRPROD:'Tomate',CODVOL:'UN'},
      {CODPROD:2,DESCRPROD:'Cenoura',CODVOL:'UN'},
      {CODPROD:1,DESCRPROD:'Alface',CODVOL:'UN'},
    ],
    catalogStock:[{CODEMP:1,CODPROD:1,DISPONIVEL:12},{CODEMP:2,CODPROD:2,DISPONIVEL:200}],
    basePrices:[{CODEMP:1,CODTAB:8,CODPROD:1,VLRVENDA:3},{CODEMP:1,CODTAB:8,CODPROD:2,VLRVENDA:5},{CODEMP:1,CODTAB:9,CODPROD:3,VLRVENDA:9}],
  };
  const rows=loadedOrderCatalog(snapshot,company,table);
  assert.deepEqual(rows.map(row=>[row.CODPROD,row.DISPONIVEL,row.VLRVENDA]),[[1,12,3],[2,0,5],[3,0,0]]);
  assert.equal(loadedOrderCatalog(snapshot,2,table),null);
  assert.equal(loadedOrderCatalog(snapshot,company,9),null);
  assert.equal(loadedOrderCatalog({...snapshot,catalogStock:undefined},company,table),null);
});

test('regular catalog filters and subsequent pages use the loaded list without an ERP request',async()=>{
  const sales=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  const ast=ts.createSourceFile('sales-app.tsx',sales,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const flow=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='NewOrderV2');
  const get=name=>flow.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(ast)===name)).getText(ast);
  const localEffect=flow.body.statements.find(n=>ts.isExpressionStatement(n)&&n.getText(ast).includes('const shouldLoad')).expression.arguments[0].getText(ast);
  const bindings={online:true,catalogRows:[{CODPROD:1,DESCRPROD:'Alface',CODLOCAL:1010101,CODEMP:1,CODTAB:8,DISPONIVEL:1},{CODPROD:2,DESCRPROD:'Alface lisa',CODLOCAL:1010101,CODEMP:1,CODTAB:8,DISPONIVEL:0}],
    productHighlight:'',search:'alface',selectedGroups:[],brand:'',companyCode:1,priceCode:8,PRODUCT_PAGE_SIZE:1,phase:'products',browseProducts:true,
    catalogRequestRef:{current:null},productPage:1,loadingProducts:false,loadingMoreProducts:false,hasMoreProducts:true,
    normalizeProductSearch:v=>String(v).toLowerCase(),setProductPage(){},setHasMoreProducts(){},setLoadingMoreProducts(){},setLoadingProducts(){},setError(){},setProducts:rows=>pages.push(rows.map(row=>row.CODPROD)),
    api(){assert.fail('Cached browsing should not call the ERP');}};
  const pages=[];
  const code=ts.transpileModule([get('offlineProductMatchesCompany'),get('useLocalProducts'),get('filterOfflineProducts'),'const localProducts=filterOfflineProducts();',get('loadMoreProducts'),`const start=${localEffect};start();loadMoreProducts();`].join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  new Function(...Object.keys(bindings),code)(...Object.values(bindings));
  assert.deepEqual(pages,[[],[1],[1,2]]);
});
