import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { loadedOrderOptions } from '../app/order-header-options.ts';
import { refreshDraftPrices } from '../app/draft-prices.ts';

const snapshot = {
  seller:{ userId:4, sellerId:7 }, clients:[{CODPARC:23,CODVEND:7,CODEMP:2,CODTAB:8}],
  partnerCompanies:[{CODPARC:23,CODEMP:2,CODTAB:8,GRUPOICMS:3},{CODPARC:23,CODEMP:3,CODTAB:9,GRUPOICMS:4}],
  tables:[{CODEMP:2,CODTAB:8,NOMETAB:'MT'},{CODEMP:3,CODTAB:9,NOMETAB:'MS'}],
  operations:[{CODTIPOPER:5},{CODTIPOPER:6}], negotiations:[{CODTIPVENDA:23},{CODTIPVENDA:53}],
};

test('order header selects commercial terms from the current seller, customer and company only',()=>{
  const own=loadedOrderOptions(snapshot,4,7,23,3,6);
  assert.equal(own.company,3);
  assert.equal(own.companies[1].GRUPOICMS,4);
  assert.deepEqual(own.tables,[{CODEMP:3,CODTAB:9,NOMETAB:'MS'}]);
  assert.equal(loadedOrderOptions(snapshot,4,7,23,0,5).company,2);
  assert.equal(loadedOrderOptions(snapshot,4,7,23,4,5),null);
  assert.equal(loadedOrderOptions(snapshot,4,8,23,2,5),null);
  assert.equal(loadedOrderOptions(snapshot,5,7,23,2,5),null);
  assert.equal(loadedOrderOptions({...snapshot,negotiations:[]},4,7,23,2,5),null);
  assert.equal(loadedOrderOptions({...snapshot,operations:undefined},4,7,23,2,5),null);
  assert.equal(loadedOrderOptions({...snapshot,tables:[snapshot.tables[0]]},4,7,23,3,5),null);
});

test('online order opening skips Sankhya for a complete saved header, but requests missing or delegated terms',async()=>{
  const source = await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  const ast = ts.createSourceFile('sales-app.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const editor = ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='NewOrderV2');
  const local = editor.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(ast)==='applyOfflineOptions')).getText(ast);
  const effect = editor.body.statements.find(n=>ts.isExpressionStatement(n)&&n.getText(ast).includes('kind=orderOptions')).expression.arguments[0].getText(ast);
  const compiled=ts.transpileModule(local+'\nconst effect='+effect+';', {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  function open(overrides){
    const calls=[],tables=[], errors=[];
    const binding={loadedOrderOptions,ownOrderSnapshot:snapshot,currentUserId:4,actingSellerId:7,delegatedOrder:false,companyCode:2,operation:5,partner:{CODPARC:23},priceCode:8,negotiation:23,online:true,
      setTables:value=>tables.push(value),setOptionsError:value=>errors.push(value),
      setLoading(){},setCompanies(){},setNegotiations(){},setOperations(){},setCompanyCode(){},setPriceCode(){},setNegotiation(){},
      api:url=>{calls.push(url);return new Promise(()=>{});},...overrides};
    const cleanup = new Function(...Object.keys(binding),compiled+';return effect();')(...Object.values(binding));
    cleanup?.();
    return {calls,tables,errors};
  }
  assert.deepEqual(open({}).calls,[]);
  assert.equal(open({}).tables[0][0].CODTAB,8);
  assert.deepEqual(open({online:false}).calls,[]);
  assert.match(open({ownOrderSnapshot:null}).calls[0],/kind=orderOptions&partner=23&seller=7&company=2/);
  assert.match(open({ownOrderSnapshot:null,actingSellerId:8,delegatedOrder:true}).calls[0],/kind=orderOptions&partner=23&seller=8&company=2/);
  assert.deepEqual(open({ownOrderSnapshot:null,actingSellerId:8,delegatedOrder:true,online:false}).calls,[]);
});

test('saved prices and promotions are used online without a request, but missing prices are fetched',async()=>{
  const source=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  const ast=ts.createSourceFile('sales-app.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const editor=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='NewOrderV2');
  const find=marker=>editor.body.statements.find(n=>ts.isExpressionStatement(n)&&n.getText(ast).startsWith('useEffect(')&&n.getText(ast).includes(marker)).expression.arguments[0].getText(ast);
  const calls=[], readiness=[], savedPromotions=[];
  let cart=[{CODPROD:42,CODLOCAL:1010101,CONTROLE:' ',VLRVENDA:2,NUTAB:5,quantity:2}];
  const promotions={seller:7,rules:[]};
  const ownOrderSnapshot={promotions,basePrices:[{CODEMP:2,CODTAB:8,CODPROD:42,CODLOCAL:1010101,CONTROLE:' ',VLRVENDA:3,NUTAB:6}]};
  const bindings={prepared:{current:null},preparedPriceKey:{current:null},online:true,canLoadOrderPromotions:true,
    actingSellerId:7,ownOrderSnapshot,companyCode:2,priceCode:8,partner:{CODPARC:23},cartProductCodes:'42',currentPricingKey:'fixture',cart,
    refreshDraftPrices,promotions:null,setCart:change=>{cart=change(cart);},setPromotions:value=>savedPromotions.push(value),
    setPromotionsError(){},setPricesError(){},setPricesReady:value=>readiness.push(value),
    api:url=>{calls.push(url);return new Promise(()=>{});}};
  function run(marker,override) {
    const env={...bindings,...override};
    const js=ts.transpileModule(`const effect=${find(marker)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
    const cleanup=new Function(...Object.keys(env),js+';return effect();')(...Object.values(env));
    cleanup?.();
  }
  run('setPromotions(null)');
  run('preparedPriceKey.current');
  assert.deepEqual(calls,[]);
  assert.equal(savedPromotions.at(-1),promotions);
  assert.equal(cart[0].VLRVENDA,3);
  assert.equal(cart[0].quantity,2);
  assert.equal(readiness.at(-1),true);
  run('preparedPriceKey.current',{ownOrderSnapshot:{...ownOrderSnapshot,basePrices:[]}});
  assert.deepEqual(calls,['/api/sankhya/order-prices']);
});
