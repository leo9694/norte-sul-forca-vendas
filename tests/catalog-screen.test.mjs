import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Box, Check, ChevronDown, Leaf, LoaderCircle, PackageCheck, Search, X } from 'lucide-react';
import ts from 'typescript';
import { loadedOrderCatalog } from '../app/order-catalog.ts';

const snapshot = {
  partnerCompanies:[{CODEMP:1,NOMEFANTASIA:'Matriz'},{CODEMP:2,NOMEFANTASIA:'Filial'}],
  tables:[{CODEMP:1,CODTAB:4,NOMETAB:'Agro'},{CODEMP:1,CODTAB:8,NOMETAB:'Varejo'},{CODEMP:2,CODTAB:4,NOMETAB:'Agro Filial'}],
  productGroups:[{CODGRUPOPROD:10,DESCRGRUPOPROD:'Sementes'},{CODGRUPOPROD:11,CODGRUPAI:10,DESCRGRUPOPROD:'Hortaliças'}],
  catalogProducts:[
    {CODPROD:1018,DESCRPROD:'Almeirão',CODVOL:'UN',CODGRUPOPROD:11,MARCA:'Feltrin'},
    {CODPROD:2000,DESCRPROD:'Abóbora',CODVOL:'UN',CODGRUPOPROD:11,MARCA:'Outra'},
    {CODPROD:3000,DESCRPROD:'Sem preço',CODVOL:'UN'},
  ],
  catalogStock:[{CODEMP:1,CODPROD:1018,DISPONIVEL:12},{CODEMP:2,CODPROD:1018,DISPONIVEL:99}],
  basePrices:[
    {CODEMP:1,CODTAB:4,CODPROD:1018,VLRVENDA:4.49},{CODEMP:1,CODTAB:8,CODPROD:1018,VLRVENDA:5.19},
    {CODEMP:2,CODTAB:4,CODPROD:1018,VLRVENDA:8.25},{CODEMP:1,CODTAB:4,CODPROD:2000,VLRVENDA:6.5},
  ],
};
const source = await readFile(new URL('../app/catalog-screen.tsx',import.meta.url),'utf8');
const filtersSource = await readFile(new URL('../app/catalog-product-filter.tsx',import.meta.url),'utf8');
const js = ts.transpileModule((source+'\n'+filtersSource).replace(/^import[^\n]+\n/gm,'').replace(/^export (function|type)/gm,'$1'),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
function catalog(initial={}) {
  const names=['onlineOptions','optionsError','optionsLoading','optionsAttempt','remote','attempt','company','table','brand','groups','search','limit','filterPanel','showOutOfStock','hideImages','photoState','photoRetry','photoSrc','photoPreview'];
  let counter=0;
  return new Function('React','useEffect','useMemo','useState','useRef','useId','loadedOrderCatalog','Box','PackageCheck','Search','LoaderCircle','Check','ChevronDown','Leaf','X',js+';return { CatalogScreen, catalogOptions, catalogGroupIndex, filterCatalog };')(
    React,React.useEffect,React.useMemo,value=>React.useState(initial[names[counter++]] ?? value),React.useRef,React.useId,loadedOrderCatalog,Box,PackageCheck,Search,LoaderCircle,Check,ChevronDown,Leaf,X);
}
function render(initial={}, overrides={}) {
  return renderToStaticMarkup(React.createElement(catalog({table:4,...initial}).CatalogScreen,{snapshot,online:false,...overrides}));
}
test('catalog waits for an explicit table selection before listing products or photos',()=>{
  for(const online of [false,true]){
    const html=render({table:null},{online});
    assert.match(html,/Selecione a tabela de preço[\s\S]*Escolha uma tabela de preço para ver os produtos/);
    assert.doesNotMatch(html,/Almeirão|catalog-product-image|Consultando produtos no Sankhya/);
  }
  assert.doesNotMatch(render({company:2,table:5}),/Almeirão/);
});
test('catalog lists the current table prices and company stock, including priced items without stock',()=>{
  const html = render();
  assert.match(html,/Empresa[\s\S]*Tabela de preço[\s\S]*Marca[\s\S]*Grupo[\s\S]*placeholder="Buscar por nome ou código"/);
  assert.doesNotMatch(html,/PDF/);
  assert.doesNotMatch(html,/Abóbora/);
  assert.match(html,/Mostrar itens sem estoque[\s\S]*Ocultar imagens/);
  assert.match(render({showOutOfStock:true}),/Cód\. 2000[\s\S]*Abóbora[\s\S]*Sem estoque[\s\S]*6,50/);
  assert.match(html,/Cód\. 1018[\s\S]*Almeirão[\s\S]*12 em estoque[\s\S]*4,49/);
  assert.doesNotMatch(html,/Sem preço|<img/);
  assert.match(render({company:2,table:4}),/Almeirão[\s\S]*99 em estoque[\s\S]*8,25/);
  assert.match(render({company:1,table:8}),/Almeirão[\s\S]*12 em estoque[\s\S]*5,19/);
});

test('catalog combines brand, selected groups and accent-insensitive product search',()=>{
  const html = render({ brand:'Feltrin', groups:[11,12], search:'almeirao 1018' });
  assert.match(html,/1 produto[\s\S]*Almeirão/);
  assert.doesNotMatch(html,/Abóbora/);
  assert.match(render({search:'não existe'}),/Nenhum produto encontrado/);
  assert.match(render({}, {snapshot:{...snapshot,basePrices:undefined}}),/Atualize a carga/);
});

test('catalog offers order-style brand and hierarchical group dialogs instead of native selects',()=>{
  const brands=render({filterPanel:'brand'});
  assert.match(brands,/product-filter-tabs catalog-filter-tabs[\s\S]*<dialog[^>]*brand-filter-modal[\s\S]*Todas as marcas[\s\S]*Feltrin[\s\S]*Cancelar[\s\S]*Aplicar/);
  assert.doesNotMatch(brands,/<select[^>]*>[\s\S]*<option[^>]*>Feltrin<\/option>/);
  const groups=render({filterPanel:'group',brand:'Feltrin'});
  assert.match(groups,/<dialog[^>]*group-filter-modal[\s\S]*Marca: <strong>Feltrin[\s\S]*Procurar grupo[\s\S]*aria-label="Expandir grupo"[\s\S]*Selecionar Sementes[\s\S]*Aplicar filtros/);
});

test('catalog bounds initial rendering and does not download images offline',()=>{
  const products=Array.from({length:30},(_,index)=>({...snapshot.catalogProducts[0],CODPROD:100+index}));
  const large={...snapshot,catalogProducts:products,basePrices:products.map(row=>({CODEMP:1,CODTAB:4,CODPROD:row.CODPROD,VLRVENDA:1}))};
  const html=render({showOutOfStock:true}, {snapshot:large});
  assert.equal((html.match(/class="catalog-product"/g)||[]).length,24);
  assert.match(html,/Mostrar mais/);
  assert.doesNotMatch(html,/<img/);
});

test('hiding photos removes the image requests without hiding products',()=>{
  const live=render({}, {online:true});
  assert.match(live,/catalog-photo-spinner/);
  const hidden=render({hideImages:true}, {online:true});
  assert.match(hidden,/Almeirão/);
  assert.doesNotMatch(hidden,/<img|catalog-product-image/);
});

test('an unavailable photo can be retried while a missing photo is identified separately',()=>{
  const failed=render({photoState:'unavailable'}, {online:true});
  assert.match(failed,/data-photo-state="unavailable"[\s\S]*Recarregar foto/);
  assert.doesNotMatch(failed,/<img/);
  const missing=render({photoState:'missing'},{online:true});
  assert.match(missing,/data-photo-state="missing"[\s\S]*Sem foto disponível/);
  assert.doesNotMatch(missing,/Recarregar foto/);
});

test('photo preview uses the already loaded image',()=>{
  const state={photoState:'ready',photoSrc:'blob:http://local/photo'};
  const closed=render(state,{online:true});
  assert.match(closed,/Ampliar foto de Almeirão/);
  assert.doesNotMatch(closed,/catalog-photo-dialog/);
  const open=render({...state,photoPreview:true},{online:true});
  assert.match(open,/catalog-photo-dialog/);
  assert.equal((open.match(/src="blob:http:\/\/local\/photo"/g)||[]).length,2);
});

test('online-only selection uses its own rows and filters, which never appear offline',()=>{
  const onlineOptions=[{CODEMP:3,CODTAB:5,NOMETAB:'Tabela remota',NOMEFANTASIA:'Empresa remota'}];
  const remote={ key:'3:5:0', data:{ company:3, table:5,
    rows:[{CODPROD:786,DESCRPROD:'Produto remoto',CODVOL:'UN',CODGRUPOPROD:80,MARCA:'Marca remota',DISPONIVEL:44,VLRVENDA:25}],
    groups:[{CODGRUPOPROD:80,DESCRGRUPOPROD:'Grupo remoto'}] }};
  const state={onlineOptions,remote,company:3,table:5};
  const live=render({...state,filterPanel:'group'},{online:true});
  assert.match(live,/Empresa remota[\s\S]*Tabela remota[\s\S]*Grupo remoto[\s\S]*Consulta online[\s\S]*Produto remoto[\s\S]*44 em estoque/);
  assert.doesNotMatch(live,/Almeirão|Abóbora/);
  const offline=render(state,{online:false});
  assert.doesNotMatch(offline,/Empresa remota|Tabela remota|Produto remoto|Marca remota|Grupo remoto|Consulta online/);
  assert.match(offline,/Escolha uma tabela de preço/);
  assert.doesNotMatch(offline,/Almeirão/);
  assert.match(render({...state,remote:null},{online:true}),/Consultando produtos no Sankhya/);
});

test('catalog is between Metas and Mais and only receives the signed-in seller snapshot', async ()=>{
  const app=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
  for(const name of ['DesktopSidebar','MobileNav']){
    const start=app.indexOf(`function ${name}(`),end=app.indexOf('\nfunction ',start+1);
    const nav=app.slice(start,end===-1?undefined:end);
    assert.match(nav,/onClick=\{onGoals\}[\s\S]*onClick=\{onCatalog\}[\s\S]*onClick=\{onMore\}/);
  }
  assert.match(app,/screen === "catalog"[\s\S]*offlineData\?\.seller.userId === userId && offlineData.seller.sellerId === sellerId[\s\S]*<CatalogScreen/);
});
