import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ArrowLeft,Building2,Check,ChevronRight,CircleDollarSign,ClipboardList,Copy,FileText,LoaderCircle,Mail,MapPin,MoreVertical,Phone,Plus,Search,Trash2,UserRound,UsersRound,X} from 'lucide-react';
import ts from 'typescript';
import * as detailsModel from '../app/client-details-model.ts';
import * as registrationModel from '../app/client-registration-model.ts';
import * as orderStatus from '../app/order-status.ts';

const source=await readFile(new URL('../app/sales-app.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('sales-app.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const declaration=name=>ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);
const compile=code=>ts.transpileModule(code,{compilerOptions:{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022}}).outputText;
const customers=[
  {CODPARC:101,NOMEPARC:'Mercado Central',CGCCPF:'11222333000181',TELEFONE:'(65) 3333-3333',EMAIL:'contato@mercado.example',CODTAB:4,GRUPOICMS:2},
  {CODPARC:104,NOMEPARC:'Agropecuária Flores e Sementes',TELEFONE:'(65) 3333-2222',CODTAB:null},
];
export function renderClients(overrides={}){
  const bindings={React,Building2,ChevronRight,CircleDollarSign,ClipboardList,LoaderCircle,Mail,Phone,Plus,Search,UsersRound,
    currentUserId:2,currentSellerId:7,selectedSellerId:8,selectedSellerName:'Representante 08',sellers:[{CODVEND:8,APELIDO:'Representante 08'}],
    query:'',canAnalyzeSellers:true,online:true,registrationOpen:false,registrationNotice:'',selectedClient:null,
    filtered:customers,scopedPortfolio:customers,configured:1,isLoading:false,cityFilter:{trigger:React.createElement('button',{'aria-label':'Filtrar por cidade'}),cityLabel:''},...overrides};
  const body=declaration('ClientsScreen').body.statements.find(ts.isReturnStatement).getText(ast);
  const js=compile(declaration('Metric').getText(ast)+declaration('BrandMark').getText(ast)+'function Preview(){'+body+'}');
  const Preview=new Function(...Object.keys(bindings),js+';return Preview;')(...Object.values(bindings));
  return renderToStaticMarkup(React.createElement(Preview));
}

export async function renderClientPanel(kind,overrides={}, menu=null){
  const details=kind==='details';
  const name=details?'ClientDetailsPanel':'ClientRegistrationForm';
  const raw=await readFile(new URL(details?'../app/client-details-panel.tsx':'../app/client-registration-form.tsx',import.meta.url),'utf8');
  let hook=0;
  const bindings={React,useState:initial=>React.useState(++hook===7&&details?menu:initial),useRef:React.useRef,useId:React.useId,useEffect:React.useEffect,
    Building2,ClipboardList,Copy,FileText,LoaderCircle,MapPin,MoreVertical,Phone,UserRound,X,ArrowLeft,Check,Plus,Search,Trash2,...detailsModel,...registrationModel,...orderStatus,
    OrderActionsMenu:({title,children})=>React.createElement('section',{'aria-label':title},children),
    localStorage:{getItem:()=>null},RegistrationFeedbackPanel:()=>null};
  const js=compile(raw.replace(/^import[^\n]+\n/gm,'').replace('export function','function'));
  const Panel=new Function(...Object.keys(bindings),js+';return '+name+';')(...Object.values(bindings));
  return renderToStaticMarkup(React.createElement(Panel,{userId:2,sessionSellerId:7,sellerId:8,sellerName:'Representante 08',
    online:false,client:{...customers[0],RAZAOSOCIAL:'Mercado Central Ltda.',TIPPESSOA:'J'},orders:[],onClose(){},onCreated(){},onCreateOrder(){},...overrides}));
}

test('portfolio keeps a single create action, labeled filters, and native client buttons',()=>{
  const html=renderClients();
  assert.equal((html.match(/Novo cliente/g)||[]).length,1);
  assert.match(html,/clients-controls[\s\S]*aria-label="Buscar cliente por nome, código ou CPF\/CNPJ"[\s\S]*>Vendedor<\/span>/);
  assert.match(html,/aria-label="Filtrar por cidade"/);
  assert.match(html,/<button type="button" class="client-card client-card-open" aria-label="Ver informações de Mercado Central"/);
  assert.match(html,/Cód. 101 · 11222333000181/);
  assert.match(html,/contato@mercado.example/);
  assert.match(html,/Tabela 4/);assert.match(html,/Sem tabela/);
  assert.doesNotMatch(html,/Grupo ICMS|Clientes e tabelas de preço respeitam/);
});

test('client panel groups contacts and address and keeps order details together',async()=>{
  const html=await renderClientPanel('details',{orders:[{CODPARC:101,NUNOTA:556,CODTIPOPER:6,DTNEG:'01/12/2026',VLRNOTA:29.99}]});
  assert.match(html,/<h3>Contato principal<\/h3>[\s\S]*E-mail para NF[\s\S]*Município fiscal/);
  assert.match(html,/client-order-heading[\s\S]*Pedido 556[\s\S]*Bonificação[\s\S]*client-order-value[^>]*>R\$\s29,99[\s\S]*Negociação[\s\S]*Faturamento/);
  assert.doesNotMatch(html,/Histórico da última carga\./);
});

test('client history shows negotiation and billing dates without filters and retains gated actions',async()=>{
  const order={CODPARC:101,NUNOTA:556,DTNEG:'17112026 00:00:00',DTFAT:'18112026',FATURADO:'S',STATUS_FATURAMENTO:'L',NFE_DISPONIVEL:'S'};
  const html=await renderClientPanel('details',{online:true,orders:[order],onDuplicateOrder(){}},556);
  assert.doesNotMatch(html,/Filtrar pedidos por data|Limpar datas|type="date"/);
  assert.match(html,/Mais opções do pedido 556[\s\S]*Negociação[\s\S]*17\/11\/2026[\s\S]*Faturamento[\s\S]*18\/11\/2026/);
  assert.match(html,/Opções do pedido 556[\s\S]*Abrir NF-e[\s\S]*Duplicar pedido/);
  assert.doesNotMatch(html.slice(html.indexOf('Opções do pedido 556')),/disabled/);
  const unavailable=await renderClientPanel('details',{online:true,orders:[{...order,NFE_DISPONIVEL:'N'}],onDuplicateOrder(){}},556);
  assert.match(unavailable,/<button type="button" disabled="">[^]*?Abrir NF-e/);
});
test('portfolio distinguishes loading, empty results and an empty portfolio',()=>{
  const pending=renderClients({isLoading:true});
  assert.match(pending,/role="status"[\s\S]*Carregando carteira/);
  assert.doesNotMatch(pending,/Mercado Central|2 clientes/);
  assert.match(renderClients({query:'inexistente',filtered:[]}),/Nenhum cliente encontrado\./);
  assert.match(renderClients({filtered:[]}),/Nenhum cliente nesta carteira\./);
  assert.match(renderClients({filtered:[],cityFilter:{cityLabel:'Jaciara - MT'}}),/Nenhum cliente encontrado em Jaciara - MT\./);
});

test('client details retain the four tabs and the ICMS group, and registration keeps its four steps',async()=>{
  const details=await renderClientPanel('details');
  assert.equal((details.match(/role="tab"/g)||[]).length,4);
  assert.match(details,/Mercado Central[\s\S]*Cód. 101/);
  assert.match(details,/<h3>Cadastro<\/h3>[\s\S]*Inscrição estadual[\s\S]*<h3>Comercial<\/h3>[\s\S]*Tabela de preço/);
  assert.match(details,/Grupo ICMS<\/dt><dd>2/);
  assert.match(details,/Criar pedido/);
  const registration=await renderClientPanel('registration');
  assert.match(registration,/Etapas do cadastro[\s\S]*Dados[\s\S]*Perfil[\s\S]*Contatos[\s\S]*Endereço/);
  assert.match(registration,/Fechar e limpar cadastro/);
  assert.doesNotMatch(registration,/Tipo de cadastro:|Etapa 1 de 4/);
});
