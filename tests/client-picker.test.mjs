import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { queueSankhyaRead } from '../app/api/_lib/sankhya-read-queue.ts';

const source = await readFile(new URL('../app/sales-app.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('sales-app.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const picker = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'ClientPickerModal');
const cityFilter = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'useClientCityFilter');
const code = ts.transpileModule(cityFilter.getText(ast)+'\n'+picker.getText(ast), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
const icon = () => React.createElement('svg');
const clients = [
  { CODPARC: 1, NOMEPARC: 'Comércio Central', NOMECID: 'Bom Jardim', UF: 'MT', CGCCPF: '12.345.678/0001-90' },
  { CODPARC: 2, NOMEPARC: 'Loja da Serra', NOMECID: 'bom jardim', UF: 'mt', CGCCPF: '22345678000191' },
  { CODPARC: 3, NOMEPARC: 'Comércio Central Filial', NOMECID: 'Bom Jardim', UF: 'RJ', CGCCPF: '32345678000192' },
  { CODPARC: 4, NOMEPARC: 'Cliente sem cidade' },
];

function render(query = '', city = '', loading = false, offlineWarning = undefined, cityOpen = false) {
  let state = 0;
  let id = 0;
  const ClientPicker = new Function('React', 'useState', 'useMemo', 'useRef', 'useId', 'Search', 'X', 'LoaderCircle', 'Building2', 'ArrowRight', 'MapPin', 'ChevronDown', 'Check', code + ';return ClientPickerModal;')(
    React, () => [[query, city, cityOpen, ''][state++], () => {}], fn => fn(), () => ({ current: null }), () => `picker-${++id}`, icon, icon, icon, icon, icon, icon, icon, icon);
  return renderToStaticMarkup(React.createElement(ClientPicker, { clients, loading, offlineWarning }));
}

test('city options come from the whole wallet, deduplicate names and distinguish states', () => {
  const html = render('Loja da Serra', '', false, undefined, true);
  assert.match(html, /Todas as cidades[\s\S]*Bom Jardim - MT[\s\S]*Bom Jardim - RJ/);
  assert.equal((html.match(/<span>Bom Jardim - MT<\/span>/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<select|<option|client-picker-list"/);
  assert.match(html, /aria-expanded="true" aria-controls="picker-1"/);
  assert.doesNotMatch(html, /Filtro de cidade ativo/);
  assert.match(render(), /Cliente sem cidade/);
  assert.match(render('', '', true), /aria-label="Filtrar por cidade: Todas as cidades" disabled/);
  assert.match(render('', 'bom jardim|RJ', false, undefined, true), /aria-pressed="true"><span>Bom Jardim - RJ<\/span>/);
});

test('city selector is directly underneath search, without an extra filter panel', async () => {
  assert.match(render(), /client-picker-filters">[\s\S]*<\/label><button[^>]*aria-label="Filtrar por cidade:/);
  assert.match(render(), /class="client-picker-city"[^>]*><svg><\/svg><span>Cidade<\/span>/);
  assert.doesNotMatch(render(), /Filtros do pedido|client-picker-filter-toggle/);
  const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.client-picker-filters \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
});

test('offline delegated picker warns instead of offering previously loaded clients', () => {
  const html = render('', '', false, 'Conecte-se para consultar outro vendedor.');
  assert.match(html, /role="alert">Conecte-se para consultar outro vendedor/);
  assert.doesNotMatch(html, /Comércio Central|Filtrar por cidade/);
});

test('delegated portfolio and header resolve the requested seller on the server', async () => {
  const route = await readFile(new URL('../app/api/sankhya/data/route.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(route.replace(/^import[^\n]+\n/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const queries = [];
  const session = {sellerId:7,jsessionid:'delegated-order-fixture'};
  let inFlight = 0;
  async function execute(_session, sql) {
    assert.equal(++inFlight,1,'The same ERP session must not receive simultaneous reads');
    try {
      await new Promise(setImmediate);
      if (sql !== 'PROMOTIONS') queries.push(sql);
      if(sql.includes('FROM TGFVEN')) return [{CODVEND:8}];
      if(sql.includes('FROM TGFPAR P')) return [{CODPARC:23,CODVEND:8,CODEMP:6,CODTAB:9}];
      if(sql.includes('JOIN TGFNTA N')) return [{CODTAB:9}];
      if(sql.includes('FROM TGFTPV V')) return [{CODTIPVENDA:23}];
      if(sql.includes('FROM TGFTOP O')) return [{CODTIPOPER:5}];
      return [];
    } finally { inFlight--; }
  }
  const get = new Function('requireSession', 'canAnalyzeOtherSellers', 'executeSankhyaQuery', 'isConcurrentSankhyaRead', 'queueSankhyaRead', js+';return GET;')(
    async()=>session, async()=>true, execute,()=>false,queueSankhyaRead);
  const portfolio = await get(new Request('https://app.example/?kind=portfolio&seller=8'));
  assert.equal((await portfolio.json()).rows[0].CODVEND,8);
  assert.match(queries[1],/P\.CODVEND = 8/);
  const request = new Request('https://app.example/?kind=orderOptions&seller=8&partner=23');
  const [header] = await Promise.all([get(request),queueSankhyaRead(session.jsessionid,request.signal,()=>execute(session,'PROMOTIONS'))]);
  assert.match(header.headers.get('cache-control'), /no-store/);
  assert.match(queries[3],/P\.CODPARC = 23[\s\S]*P\.CODVEND = 8/);
  const data = await header.json();
  assert.equal(data.company,6);
  assert.equal(data.tables[0].CODTAB,9);
  assert.equal(data.negotiations[0].CODTIPVENDA,23);
  assert.equal(data.operations[0].CODTIPOPER,5);
});

test('active city scopes name, CPF/CNPJ and customer-code searches', () => {
  const html = render('comercio central', 'bom jardim|MT');
  assert.match(html, /Filtro de cidade ativo: <strong>Bom Jardim - MT<\/strong>/);
  assert.match(html, /Limpar cidade/);
  assert.match(html, /Comércio Central/);
  assert.match(html, /12\.345\.678\/0001-90 · <b class="client-picker-city-name">Bom Jardim - MT<\/b>/);
  assert.doesNotMatch(html, /Comércio Central Filial|Cliente sem cidade|Loja da Serra/);
  assert.match(render('12345678000190', 'bom jardim|MT'), /Comércio Central/);
  assert.match(render('22.345.678\/0001-91', 'bom jardim|MT'), /Loja da Serra/);
  assert.match(render('3', 'bom jardim|RJ'), /Comércio Central Filial/);
  assert.match(render('cliente inexistente', 'bom jardim|RJ'), /Nenhum cliente encontrado em Bom Jardim - RJ/);
});
