import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { loadedOrderCatalog } from '../app/order-catalog.ts';
import { queueSankhyaRead } from '../app/api/_lib/sankhya-read-queue.ts';
import { priceInheritanceCtes } from '../app/api/_lib/price-inheritance.ts';
import { readAllQueryRows } from '../app/api/_lib/query-pagination.ts';

const source=await readFile(new URL('../app/api/sankhya/data/route.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source.replace(/^import[^\n]+\n/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/export /g,'');
const route = (...args) => new Function('requireSession','executeSankhyaQuery','priceInheritanceCtes','canAnalyzeOtherSellers','isConcurrentSankhyaRead','queueSankhyaRead','readAllQueryRows',js+';return GET;')(...args, () => false, queueSankhyaRead, readAllQueryRows);

test('opt-in catalog includes products without stock or prices, keeps customer scope and paginates',async()=>{
  const queries=[];
  const get=route(async()=>({sellerId:7}),async(_session,sql)=>{queries.push(sql);return Array.from({length:16},(_,i)=>({CODPROD:i+1}));},()=> 'HERANCA_PRECOS AS (SELECT 1 FROM DUAL)',async()=>false);
  const query=(kind,extra='')=>get(new Request(`http://local?kind=${kind}&partner=12&priceCode=3&company=1${extra}`));
  const first = await (await query('products')).json();
  assert.deepEqual(first,{rows:[],hasMore:false});
  assert.equal(queries.length,0);
  await query('products','&q=ALFACE');
  assert.match(queries[0],/\n\s+JOIN ESTOQUE E/);
  assert.match(queries[0],/AND VLRVENDA > 0/);
  const enabled=await query('products','&includeOutOfStock=1&page=2&limit=15');
  assert.equal(enabled.status,200);
  const {hasMore,rows}=await enabled.json();
  assert.equal(hasMore,true);
  assert.equal(rows.length,15);
  assert.match(queries[1],/LEFT JOIN ESTOQUE E[\s\S]*LEFT JOIN PRECOS PR/);
  assert.match(queries[1],/NVL\(E\.DISPONIVEL, 0\) DISPONIVEL/);
  assert.match(queries[1],/P\.ATIVO = 'S'[\s\S]*P\.AD_MOBILIDADE = 'S'[\s\S]*CL\.CODVEND = 7/);
  assert.match(queries[1],/PAGE_ROW BETWEEN 16 AND 31/);
  assert.doesNotMatch(queries[1],/COUNT\(\*\) OVER/);
  assert.doesNotMatch(queries[1],/AND VLRVENDA > 0/);
  await query('productGroups','&includeOutOfStock=1');
  for(const sql of queries.slice(2)){
    assert.match(sql,/P\.ATIVO = 'S' AND P\.AD_MOBILIDADE = 'S'[\s\S]*CL\.CODVEND = 7/);
    assert.doesNotMatch(sql,/TGFEST/);
  }
});

test('delegated best sellers rank only eligible products and keep the selected seller, company and price scope', async ()=>{
  const queries=[];
  const get=route(async()=>({sellerId:7}),async(_session,sql)=>{
    queries.push(sql);
    return sql.includes("V.CODVEND = 12") ? [{CODVEND:12}] : [{CODPROD:1018}];
  },priceInheritanceCtes,async()=>true);
  const response=await get(new Request('http://local?kind=products&seller=12&partner=100&priceCode=4&company=2&highlight=bestSellers'));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{rows:[{CODPROD:1018}],hasMore:false});
  assert.match(queries[1],/CANDIDATOS AS \([\s\S]*PE\.CODEMP = 2[\s\S]*PE\.CODTAB = 4[\s\S]*CL\.CODVEND = 12/);
  assert.match(queries[1],/MAIS_VENDIDOS AS \([\s\S]*JOIN CANDIDATOS CP ON CP\.CODPROD = I\.CODPROD/);
  assert.match(queries[1],/ORDER BY RELEVANCIA, SALES_FREQUENCY DESC/);
  assert.match(queries[1],/FROM CONFIG_PRECOS\s+WHERE CODTAB = 4\s+UNION ALL/);
});

test('Últimas compras includes the entire confirmed purchase history of the selected customer and company', async ()=>{
  const queries=[];
  const get=route(async()=>({sellerId:7}),async(_session,sql)=>{
    queries.push(sql);
    return [{CODPROD:1010,DISPONIVEL:0},{CODPROD:1018,DISPONIVEL:12}];
  },priceInheritanceCtes,async()=>false);
  const response=await get(new Request('http://local?kind=products&partner=100&priceCode=4&company=2&highlight=lastPurchase&includeOutOfStock=0&limit=1&page=2'));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{rows:[{CODPROD:1010,DISPONIVEL:0}],hasMore:true});
  const [sql]=queries;
  assert.match(sql,/P\.CODPROD IN \([\s\S]*C\.CODPARC = 100\s+AND C\.CODEMP = 2\s+AND C\.TIPMOV = 'V' AND C\.STATUSNOTA = 'L' AND C\.CODTIPOPER <> 10/);
  assert.doesNotMatch(sql,/DTNEG|ADD_MONTHS/);
  assert.match(sql,/PE\.CODEMP = 2[\s\S]*PE\.CODTAB = 4[\s\S]*CL\.CODVEND = 7/);
  assert.match(sql,/LEFT JOIN ESTOQUE E[\s\S]*LEFT JOIN PRECOS PR/);
  assert.match(sql,/PAGE_ROW BETWEEN 2 AND 3/);
});

test('purchase badges and note details require a matching customer, seller, company and table', async ()=>{
  const queries=[];
  let allowed=false;
  const get=route(async()=>({sellerId:7}),async(_session,sql)=>{
    queries.push(sql);
    if(sql.includes('1 AUTORIZADO'))return allowed?[{AUTORIZADO:1}]:[];
    if(sql.includes('COUNT(*) FV_TOTAL'))return [{FV_TOTAL:1}];
    if(sql.includes('FV_ROW_NUMBER'))return [{CODPROD:1010,FV_ROW_NUMBER:1}];
    return [{NUNOTA:55,NUMNOTA:32,CODTIPOPER:35,QUANTIDADE:12,DTNEG:'01/12/2026'}];
  },priceInheritanceCtes,async()=>false);
  const getKind=(kind,extra='')=>get(new Request(`http://local?kind=${kind}&partner=100&company=2&priceCode=4${extra}`));
  assert.equal((await getKind('productPurchases','&product=1010')).status,403);
  assert.equal(queries.length,1);
  assert.match(queries[0],/CL\.CODPARC = 100 AND CL\.CODVEND = 7[\s\S]*PE\.CODEMP = 2 AND PE\.CODTAB = 4/);
  allowed=true;
  assert.deepEqual(await (await getKind('purchasedProducts')).json(),{rows:[{CODPROD:1010}]});
  assert.match(queries.at(-1),/SELECT DISTINCT I\.CODPROD[\s\S]*C\.CODPARC = 100 AND C\.CODEMP = 2/);
  const history=await (await getKind('productPurchases','&product=1010&page=2')).json();
  assert.equal(history.rows[0].NUMNOTA,32);
  assert.equal(history.hasMore,false);
  assert.match(queries.at(-1),/SUM\(I\.QTDNEG\)[\s\S]*AND I\.CODPROD = 1010[\s\S]*GROUP BY C\.NUNOTA[\s\S]*PAGE_ROW BETWEEN 16 AND 31/);
  assert.equal((await getKind('purchasedProducts','&seller=9')).status,403);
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
    delegatedOrder:false,delegatedOptionsUnavailable:false,normalizeProductSearch:v=>String(v).toLowerCase(),setProductPage(){},setHasMoreProducts(){},setLoadingMoreProducts(){},setLoadingProducts(){},setProductSearchError(){},setProducts:rows=>pages.push(rows.map(row=>row.CODPROD)),
    api(){assert.fail('Cached browsing should not call the ERP');}};
  const pages=[];
  const code=ts.transpileModule([get('offlineProductMatchesCompany'),get('useLocalProducts'),get('filterOfflineProducts'),'const localProducts=filterOfflineProducts();',get('loadMoreProducts'),`const start=${localEffect};start();loadMoreProducts();`].join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  new Function(...Object.keys(bindings),code)(...Object.values(bindings));
  assert.deepEqual(pages,[[],[1],[1,2]]);
});

test('delegated browsing never uses the manager cache and separates errors from no results',async()=>{
  const sales=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  assert.match(sales,/const useLocalProducts = !delegatedOrder &&/);
  assert.match(sales,/historyNeedsInternet = productHighlight === "lastPurchase" && !online/);
  assert.match(sales,/>Últimas compras<\/button>/);
  assert.match(sales,/const canLoadOrderPromotions = !delegatedOrder \|\| \(online && !loading && !optionsError\)/);
  assert.match(sales,/!productSearchError && !products.length && <div className="empty-state">Nenhum produto encontrado/);
  assert.match(sales,/product-search-error"[\s\S]*setProductSearchAttempt/);
  assert.match(sales,/className="order-editor-heading"><h1>\{draft \? "Continuar pedido" : "Novo pedido"\}<\/h1><p title=\{actingSellerName\}/);
});

test('delegated order waits for a search, fetches the client table online and recovers from timeout',async()=>{
  const sales=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  const ast=ts.createSourceFile('sales-app.tsx',sales,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const flow=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='NewOrderV2');
  const effect=flow.body.statements.find(n=>ts.isExpressionStatement(n)&&n.getText(ast).includes('const shouldLoad')).expression.arguments[0].getText(ast);
  const compiled=ts.transpileModule(`const start=${effect};`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const calls=[], loading=[], errors=[], products=[];
  let timer;
  let fail=true;
  const bindings={
    phase:'products',priceCode:4,companyCode:2,delegatedOptionsUnavailable:false,useLocalProducts:false,
    delegatedOrder:true,productHighlight:'',search:'alface',browseProducts:true,selectedGroups:[],brand:'',partner:{CODPARC:100},actingSellerId:12,showOutOfStock:false,PRODUCT_PAGE_SIZE:15,
    catalogRequestRef:{current:null},window:{setTimeout(fn){timer=fn;return 1;},clearTimeout(){}},
    setProducts:rows=>products.push(rows),setLoadingProducts:value=>loading.push(value),setProductSearchError:value=>errors.push(value),
    setProductPage(){},setHasMoreProducts(){},setLoadingMoreProducts(){},
    api:async url=>{calls.push(new URL(url,'http://local').searchParams);if(fail)throw new Error('Tempo limite');return {rows:[{CODPROD:1018}],hasMore:false};},
  };
  const idle={...bindings,browseProducts:false,search:''};
  new Function(...Object.keys(idle),compiled+';start();')(...Object.values(idle));
  assert.equal(timer,undefined);
  assert.equal(loading.at(-1),false);
  const offlineHistory={...bindings,online:false,delegatedOrder:false,useLocalProducts:true,productHighlight:'lastPurchase',search:''};
  new Function(...Object.keys(offlineHistory),compiled+';start();')(...Object.values(offlineHistory));
  assert.equal(timer,undefined);
  assert.equal(loading.at(-1),false);
  assert.deepEqual(products.at(-1),[]);
  const start=new Function(...Object.keys(bindings),compiled+';return start;')(...Object.values(bindings));
  const cleanup=start();
  timer();
  await new Promise(setImmediate);
  assert.equal(loading.at(-1),false);
  assert.equal(errors.at(-1),'Tempo limite');
  cleanup();
  fail=false;
  const finish=start();
  timer();
  await new Promise(setImmediate);
  finish();
  assert.equal(calls.length,2);
  for(const call of calls) assert.deepEqual(['seller','partner','company','priceCode','q','groups','highlight','includeOutOfStock','page'].map(k=>call.get(k)),['12','100','2','4','alface','','','0','1']);
  assert.deepEqual(products.at(-1),[{CODPROD:1018}]);
  assert.equal(loading.at(-1),false);
  assert.equal(errors.at(-1),'');
});
