import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Barcode,CalendarDays,CheckCircle2,ChevronRight,CircleDollarSign,Copy,FileText,LoaderCircle,MoreVertical,Plus,Search,Send,X} from 'lucide-react';
import ts from 'typescript';
import * as status from '../app/order-status.ts';

const source=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
const menuSource=await readFile(new URL('../app/order-actions-menu.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(menuSource.replace(/^import[^\n]+\n/gm,'').replaceAll('export function','function')+'\n'+source.slice(source.indexOf('function OrdersScreen('),source.indexOf('function ClientsScreen(')),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}
}).outputText;
const props={
  orders:[
    {NUNOTA:101,CODPARC:11,NOMEPARC:'Mercado faturado',CODTIPOPER:5,DTNEG:'10/11/2026',DTFAT:'12/11/2026',FATURADO:'S',STATUS_FATURAMENTO:'L',NFE_DISPONIVEL:'S',BOLETO_DISPONIVEL:'S',VLRNOTA:4200},
    {NUNOTA:102,CODPARC:12,NOMEPARC:'Cliente em conferência',CODTIPOPER:6,DTNEG:'12/11/2026',STATUS_CONFERENCIA:'D',NFE_DISPONIVEL:'S',BOLETO_DISPONIVEL:'S',VLRNOTA:780},
  ],
  drafts:[{id:'draft-1',partner:{CODPARC:13,NOMEPARC:'Cliente do rascunho'},updatedAt:1794470400000,cart:[],sellerName:'Representante 01'}],
  online:true,currentSellerId:1,currentSellerName:'Representante 01',loading:false,canAnalyzeSellers:false,sellers:[],selectedSellerId:1,appliedFrom:'2026-11-01',appliedTo:'2026-11-26',
};
const money=value=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function renderOrders(overrides={},filter='Todos',withPeriod=false,menu=null, pdfFailure=false){
  let hook=0;
  const bindings={Barcode,CalendarDays,CheckCircle2,ChevronRight,CircleDollarSign,Copy,FileText,LoaderCircle,MoreVertical,Plus,Search,Send,X,...status,React,useRef:React.useRef,useId:React.useId,useLayoutEffect:React.useLayoutEffect,useEffect:React.useEffect,
    useState:initial=>React.useState(++hook===2?filter:hook===3?withPeriod:hook===6?menu:pdfFailure&&hook===12?'Não foi possível carregar o módulo do PDF.':pdfFailure&&hook===13?true:initial),
    BrandMark:()=>null,currentMonthStart:()=> '2026-11-01',inputDate:()=> '2026-11-26',
    sankhyaDate:value=>value||'—',cartTotal:()=>120,money};
  const Component=new Function(...Object.keys(bindings),code+';return OrdersScreen;')(...Object.values(bindings));
  return renderToStaticMarkup(React.createElement(Component,{...props,...overrides}));
}

test('a PDF module failure offers an app reload only while online',()=>{
  assert.match(renderOrders({},'Todos',false,null,true),/Não foi possível carregar o módulo do PDF\.[\s\S]*Atualizar app/);
  assert.doesNotMatch(renderOrders({online:false},'Todos',false,null,true),/Atualizar app/);
});

test('orders keep draft and sent actions separate and only expose available invoices and slips',()=>{
  const html=renderOrders();
  assert.match(html,/aria-label="Rascunhos"[\s\S]*Cliente do rascunho[\s\S]*Continuar[\s\S]*aria-label="Pedidos enviados"/);
  assert.match(html,/Mercado faturado[\s\S]*Faturamento: 12\/11\/2026[\s\S]*aria-label="Abrir DANFE"[\s\S]*aria-label="Abrir boleto"/);
  assert.match(html,/PED-102[\s\S]*Bonificação[\s\S]*Conferência divergente/);
  assert.doesNotMatch(html.slice(html.indexOf('PED-102')),/Faturamento:|Abrir DANFE|Abrir boleto/);
  assert.doesNotMatch(html,/Ver todos|Rascunho automático/);
  assert.match(renderOrders({online:false}),/disabled="" aria-label="Abrir DANFE"/);
});

test('both three-dot menus open an anchored popover with every action',()=>{
  const draft=renderOrders({},'Todos',false,'draft-1');
  assert.match(draft,/<div popover="manual" class="order-actions-list"[\s\S]*Opções do rascunho[\s\S]*Relatório do pedido[\s\S]*Código de barras[\s\S]*Enviar[\s\S]*Duplicar pedido[\s\S]*Excluir rascunho<\/button><\/div>/);
  const sent=renderOrders({},'Todos',false,'pedido-102');
  assert.match(sent,/<div popover="manual" class="order-actions-list"[\s\S]*Opções do pedido 102[\s\S]*Relatório do pedido[\s\S]*Código de barras[\s\S]*Duplicar pedido<\/button><\/div>/);
  assert.doesNotMatch(sent, /Excluir rascunho|<dialog/);
});

test('billed orders keep value, status and documents separate without repeating a completed conference',()=>{
  const order={...props.orders[0],ORIGEM_CONFERENCIA:'APP'};
  const html=renderOrders({ orders:[{...order,STATUS_CONFERENCIA:'C'}] });
  assert.match(html,/orders-entry-total[^>]*>[\s\S]*?order-status-group[\s\S]*?Faturado<\/span><\/div><div class="order-document-links"/);
  assert.doesNotMatch(html,/Conferido/);
  assert.match(renderOrders({ orders:[{...order,STATUS_CONFERENCIA:'CD'}] }),/Conferido com divergência/);
});

test('menu opens down when it fits, opens up near navigation, and stays scrollable on short screens',()=>{
  const position=new Function(code+';return positionOrderActions;')();
  const viewport={top:0,left:0,right:360,bottom:610};
  const low=position({top:550,bottom:590,right:350,left:310},viewport,244,230);
  assert.equal(low.top,314);
  assert.equal(low.left,106);
  const high=position({top:25,bottom:65,right:35,left:0},viewport,244,230);
  assert.equal(high.top,71);
  assert.equal(high.left,8);
  const short=position({top:110,bottom:150,right:200,left:160},{top:10,bottom:235,left:30,right:260},244,280);
  assert.equal(short.width,214);
  assert.equal(short.left,38);
  assert.equal(short.top,18);
  assert.equal(short.maxHeight,86);
});

test('sales and bonuses in the order summary use fiscal totals, not the listed orders',()=>{
  const html=renderOrders({invoiceTotals:{SALES_VALUE:3010.5,BONUS_VALUE:92.1}});
  assert.match(html,/Vendas faturadas[\s\S]*3\.010,50[\s\S]*Bonificação faturada[\s\S]*92,10/);
  assert.match(renderOrders(),/Vendas faturadas<\/small><strong>—/);
});

test('draft filter hides sent loading state and date panel has one current-month action',()=>{
  const html=renderOrders({loading:true},'Rascunhos',true);
  assert.match(html,/aria-pressed="true">Rascunhos/);
  assert.doesNotMatch(html,/Carregando pedidos|Mercado faturado/);
  assert.equal((html.match(/>Este mês</g)||[]).length,1);
  assert.match(renderOrders({drafts:[],loading:true},'Rascunhos'),/Nenhum rascunho encontrado/);
});

test('reopening Orders uses the seller and period held by the parent, not the login seller',()=>{
  const sellers=[{CODVEND:1,APELIDO:'Gerente'},{CODVEND:8,APELIDO:'Representante 08'}];
  const html=renderOrders({canAnalyzeSellers:true,sellers,selectedSellerId:8,appliedFrom:'2026-10-01',appliedTo:'2026-10-31'},'Todos',true);
  assert.match(html,/<option value="8" selected="">Representante 08<\/option>/);
  assert.match(html,/value="2026-10-01"/);assert.match(html,/value="2026-10-31"/);
  assert.doesNotMatch(code,/kind=dashboardSellers/);
  assert.doesNotMatch(renderOrders({sellers}),/orders-seller-switch/);
});

test('an authorized seller filter stays visible without options and while offline',()=>{
  assert.match(renderOrders({canAnalyzeSellers:true,selectedSellerId:8}),/<span>Vendedor<\/span><select disabled=""><option value="8" disabled="" selected="">Vendedor 8/);
  const sellers=[{CODVEND:8,APELIDO:'Representante 08'}];
  assert.match(renderOrders({canAnalyzeSellers:true,sellers,selectedSellerId:8,online:false}),/<select disabled=""><option value="8" selected="">Representante 08/);
});
