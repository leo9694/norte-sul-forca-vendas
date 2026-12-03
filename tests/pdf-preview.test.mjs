import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const file = path => readFile(new URL(path, import.meta.url), 'utf8');
const source = await file('../app/pdf-preview.ts');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^export /gm, '');

test('opens a safe tab immediately and only navigates after receiving the PDF', () => {
  const events = [], tab = { opener: {}, closed: false, document: { body: { style: {} } }, location: { replace: url => events.push(url) }, close() { this.closed = true; } };
  let cleanup;
  const open = new Function('window', 'URL', code + ';return openPdfTab;')(
    { open: (...args) => { events.push(args); return tab; }, setTimeout: callback => { cleanup = callback; } },
    { createObjectURL: blob => { assert.equal(blob.type, 'application/pdf'); return 'blob:pdf'; }, revokeObjectURL: url => events.push('released:' + url) },
  );
  const preview = open();
  assert.deepEqual(events, [['about:blank', '_blank']]);
  assert.equal(tab.opener, null);
  assert.equal(tab.document.body.textContent, 'Carregando PDF…');
  preview.show(new Blob(['%PDF'], { type: 'application/pdf' }));
  assert.deepEqual(events.at(-1), 'blob:pdf');
  cleanup();
  assert.equal(events.at(-1), 'released:blob:pdf');
  preview.close();
  assert.equal(tab.closed, true);
});

test('a blocked popup returns without allocating a PDF URL', () => {
  const open = new Function('window', 'URL', code + ';return openPdfTab;')(
    { open: () => null }, { createObjectURL: () => assert.fail('No PDF URL without a tab') },
  );
  assert.equal(open(), null);
});

test('orders, dashboards and goals open tabs before async report generation, never calling share', async () => {
  const [sales, goals] = await Promise.all([file('../app/sales-app.tsx'), file('../app/goals-export.ts')]);
  assert.doesNotMatch(sales, /navigator\.(?:share|canShare)/);
  const ast = ts.createSourceFile('sales-app.tsx', sales, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bodies = new Map();
  const scan = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isArrowFunction(node.initializer)) bodies.set(node.name.text, node.initializer.body.getText(ast));
    ts.forEachChild(node, scan);
  };
  scan(ast);
  for (const name of ['reportDraft','reportSentOrder','openOrderPdf','generateCompleteReport','generatePanelReport']) {
    const body = bodies.get(name);
    assert.match(body, /const tab = openPdfTab\(\);[\s\S]*tab\.show\(/);
    assert.ok(body.indexOf('openPdfTab()') < body.indexOf('await '), name);
  }
  assert.match(goals, /function openGoalsPdf[^]*?const tab=openPdfTab\(\);[^]*?await import\('jspdf'\)[^]*?tab.show/);
});
