// Run against the compiled local app on port 3188, using the same browser env as ui-motion-browser.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_CORE_ENTRY).href);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
const seller={user:'Teste',userId:9001,sellerId:81,sellerName:'Vendedor teste'};
const names=['Foto válida','Foto ausente','Foto temporária',...Array.from({length:21},(_,i)=>`Z Foto ${String(i+1).padStart(2,'0')}`)];
const products=names.map((DESCRPROD,i)=>({DESCRPROD,CODPROD:i+1001,CODVOL:'UN',MARCA:'Marca teste',CODGRUPOPROD:10}));
const snapshot={version:1,syncedAt:Date.now(),seller,clients:[],orders:[],negotiations:[],products:[],
  tables:[{CODEMP:1,CODTAB:4,NOMETAB:'Tabela teste'}],
  catalogProducts:products,productGroups:[{CODGRUPOPROD:10,DESCRGRUPOPROD:'Grupo teste'}],
  basePrices:products.map(row=>({CODEMP:1,CODTAB:4,CODPROD:row.CODPROD,VLRVENDA:4.49})),
  catalogStock:products.map(row=>({CODEMP:1,CODPROD:row.CODPROD,DISPONIVEL:17}))};
const dashboard={summary:{SALES_VALUE:0,ORDER_COUNT:0},dailySales:[],topProducts:[],salesByGroup:[],topClients:[],clientPortfolio:{}};
try {
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1200,height:850}});
  const hits=new Map();
  const png=await readFile(new URL('../public/brand-app-icon-192.png',import.meta.url));
  await context.route('**/api/**',route=>{
    const url=new URL(route.request().url()),kind=url.searchParams.get('kind');
    if(url.pathname.endsWith('/product-image')){
      const code=Number(url.searchParams.get('product'));
      hits.set(code,(hits.get(code)??0)+1);
      if(code===1002)return route.fulfill({status:404});
      if(code===1003 && hits.get(code)===1)return route.fulfill({status:503});
      return route.fulfill({contentType:'image/png',body:png});
    }
    return route.fulfill({json:url.pathname.endsWith('/sync')?snapshot:
      url.pathname.endsWith('/catalog')?{options:[]}:kind==='orders'?{...seller,rows:[]}:kind==='dashboard'?dashboard:{rows:[]}});
  });
  const page=await context.newPage();
  await page.goto('http://127.0.0.1:3188/');
  await page.getByRole('button',{name:'Fazer carga',exact:true}).click();
  await page.locator('.desktop-sidebar').getByRole('button',{name:'Catálogo',exact:true}).click();
  await page.getByText('Escolha uma tabela de preço para ver os produtos.').waitFor();
  assert.equal(hits.size,0);
  await page.getByRole('combobox',{name:/Tabela de preço/}).selectOption('4');
  const card=name=>page.locator('.catalog-product').filter({hasText:name});
  await card('Foto ausente').getByText('Sem foto disponível').waitFor();
  assert.equal(await card('Foto ausente').getByRole('button').count(),0);
  await card('Foto temporária').getByRole('button',{name:'Recarregar foto'}).click();
  await card('Foto temporária').getByRole('button',{name:/Ampliar/}).waitFor();
  assert.equal(hits.get(1024),undefined,'não deve buscar a última foto fora da área visível');
  await card('Foto válida').getByRole('button',{name:/Ampliar/}).click();
  const dialog=page.getByRole('dialog',{name:'Foto de Foto válida'});
  await dialog.getByRole('img',{name:'Foto válida'}).waitFor();
  const previewSrc=await dialog.locator('img').getAttribute('src');
  assert.match(previewSrc,/^blob:/);
  assert.equal(previewSrc,await card('Foto válida').locator('.catalog-photo-open img').getAttribute('src'));
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.getByRole('textbox',{name:'Buscar produto no catálogo'}).fill('Z Foto 21');
  await card('Z Foto 21').getByRole('button',{name:/Ampliar/}).waitFor();
  assert.equal(hits.get(1024),1,'o item deve carregar assim que entrar no filtro e ficar visível');
  await page.getByRole('checkbox',{name:'Ocultar imagens'}).check();
  assert.equal(await page.locator('.catalog-product-image').count(),0);
  assert.deepEqual([...hits.entries()].filter(([code])=>code<=1003).sort(),[[1001,1],[1002,1],[1003,2]]);
  console.log('Catálogo: foto disponível, ausência, nova tentativa, ampliação sem novo download e ocultação passaram.');
} finally {await browser.close();}
