import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = await readFile(new URL('../app/sales-app.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('sales-app.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const picker = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'ClientPickerModal');
const code = ts.transpileModule(picker.getText(ast), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
const icon = () => React.createElement('svg');
const clients = [
  { CODPARC: 1, NOMEPARC: 'Comércio Central', NOMECID: 'Bom Jardim', UF: 'MT', CGCCPF: '12.345.678/0001-90' },
  { CODPARC: 2, NOMEPARC: 'Loja da Serra', NOMECID: 'bom jardim', UF: 'mt', CGCCPF: '22345678000191' },
  { CODPARC: 3, NOMEPARC: 'Comércio Central Filial', NOMECID: 'Bom Jardim', UF: 'RJ', CGCCPF: '32345678000192' },
  { CODPARC: 4, NOMEPARC: 'Cliente sem cidade' },
];

function render(query = '', city = '', loading = false) {
  let state = 0;
  const ClientPicker = new Function('React', 'useState', 'useMemo', 'Search', 'X', 'LoaderCircle', 'Building2', 'ArrowRight', code + ';return ClientPickerModal;')(
    React, () => [[query, city][state++], () => {}], fn => fn(), icon, icon, icon, icon, icon);
  return renderToStaticMarkup(React.createElement(ClientPicker, { clients, loading }));
}

test('city options come from the whole wallet, deduplicate names and distinguish states', () => {
  const html = render('Loja da Serra');
  assert.match(html, /Todas as cidades[\s\S]*Bom Jardim - MT[\s\S]*Bom Jardim - RJ/);
  assert.equal((html.match(/<option value="bom jardim\|MT"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Filtro de cidade ativo/);
  assert.match(render(), /Cliente sem cidade/);
  assert.match(render('', '', true), /<select[^>]*disabled/);
});

test('active city scopes name, CPF/CNPJ and customer-code searches', () => {
  const html = render('comercio central', 'bom jardim|MT');
  assert.match(html, /Filtro de cidade ativo: <strong>Bom Jardim - MT<\/strong>/);
  assert.match(html, /Limpar cidade/);
  assert.match(html, /Comércio Central/);
  assert.doesNotMatch(html, /Comércio Central Filial|Cliente sem cidade|Loja da Serra/);
  assert.match(render('12345678000190', 'bom jardim|MT'), /Comércio Central/);
  assert.match(render('22.345.678\/0001-91', 'bom jardim|MT'), /Loja da Serra/);
  assert.match(render('3', 'bom jardim|RJ'), /Comércio Central Filial/);
  assert.match(render('cliente inexistente', 'bom jardim|RJ'), /Nenhum cliente encontrado em Bom Jardim - RJ/);
});
