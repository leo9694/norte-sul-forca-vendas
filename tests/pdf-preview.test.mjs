import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const file = path => readFile(new URL(path, import.meta.url), 'utf8');
const source = await file('../app/pdf-preview.ts');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^export /gm, '');

test('the PDF filename uses the customer and the report date in Cuiabá, removing unsafe characters', () => {
  const name = new Function(code + ';return orderReportFilename;')();
  assert.equal(name('  Sítio São João / Filial: MT  ', Date.parse('2026-12-08T02:30:00Z')), 'Sítio São João Filial MT - 07-12-2026.pdf');
  assert.equal(name('...', NaN), 'Cliente - sem data.pdf');
  assert.match(name('A'.repeat(100), Date.parse('2026-12-08T12:00:00Z')), /^A{58} - 08-12-2026\.pdf$/);
});

test('DANFE and boleto have meaningful titles and separate filenames', () => {
  const info = new Function(code + ';return orderDocumentInfo;')();
  assert.deepEqual(info(42,'danfe'), {title:'DANFE da nota fiscal',filename:'danfe-pedido-42.pdf'});
  assert.deepEqual(info(42,'boleto'), {title:'Boleto do pedido',filename:'boleto-pedido-42.pdf'});
});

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

test('order reports open inside the app on mobile and when a desktop popup is blocked', () => {
  for (const mobile of [true, false]) {
    let popupAttempts = 0, removed = false, close;
    const dialog = {
      style: {}, setAttribute() {}, append() {},
      showModal() { this.open = true; },
      close() { this.open = false; close(); },
      addEventListener(name, handler) { assert.equal(name, 'close'); close = handler; },
      remove() { removed = true; },
    };
    const doc = { createElement: tag => tag === 'dialog' ? dialog : { style: {}, setAttribute() {}, addEventListener() {}, append() {} },
      body: { append: child => assert.equal(child, dialog) } };
    const open = new Function('window', 'document', code + ';return openOrderReportPreview;')({
      navigator: {}, matchMedia: () => ({ matches: mobile }),
      open: () => { popupAttempts++; return null; },
    }, doc);
    const preview = open();
    assert.equal(dialog.open, true);
    assert.equal(popupAttempts, mobile ? 0 : 1);
    preview.close();
    assert.equal(removed, true);
  }
});

for (const mobile of [false, true]) test(`the order preview downloads and shares only the named PDF file (mobile: ${mobile})`, async () => {
  const node = () => ({
    style:{}, children:[], listeners:{},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children=children; },
    addEventListener(name, fn) { this.listeners[name]=fn; },
    setAttribute() {},
  });
  const shared=[], revoked=[];
  const tab = { closed:false, opener:{}, addEventListener(name,fn){ this[name]=fn; },
    matchMedia:()=>({matches:mobile}),
    document:{createElement:node,createElementNS:node,body:node(),head:node(),documentElement:node()},
    navigator:{canShare:data=>data.files.length===1, share:async data=>shared.push(data)},
    location:{replace:()=>assert.fail('order preview must retain the file actions')},
    open:()=>null,
  };
  const open = new Function('window', 'URL', code + ';return openPdfTab;')(
    {open:()=>tab},
    {createObjectURL:()=> 'blob:report', revokeObjectURL:url=>revoked.push(url)},
  );
  open().show(new Blob(['%PDF']), 'pedido-42.pdf');
  const [page]=tab.document.body.children;
  const [card,preview]=page.children;
  const [,toolbar,notice,hint]=card.children;
  const [share,download,openFile]=toolbar.children;
  assert.equal(share.className,'pdf-action pdf-primary');
  assert.equal(openFile.className,'pdf-action');
  if (mobile) {
    assert.equal(preview,undefined);
    assert.match(hint.textContent,/Abra no leitor/);
  } else assert.equal(preview.src,'blob:report');
  assert.equal(download.href,'blob:report');
  assert.equal(download.download,'pedido-42.pdf');
  openFile.listeners.click();
  assert.match(notice.textContent,/bloqueou a abertura/);
  let openedUrl;
  const reader={opener:tab,location:{replace:url=>{openedUrl=url;}}};
  tab.open=()=>reader;
  openFile.listeners.click();
  assert.equal(reader.opener,null);
  assert.equal(openedUrl,download.href);
  await share.listeners.click();
  assert.deepEqual(Object.keys(shared[0]),['files']);
  const [file]=shared[0].files;
  assert.equal(file.name,'pedido-42.pdf');
  assert.equal(file.type,'application/pdf');
  assert.equal(await file.text(),'%PDF');
  tab.navigator.share=async()=>{throw new DOMException('Denied','NotAllowedError');};
  await share.listeners.click();
  assert.match(notice.textContent,/não autorizou compartilhar/);
  tab.navigator.share=async()=>{throw new DOMException('Canceled','AbortError');};
  await share.listeners.click();
  assert.match(notice.textContent,/cancelado ou nenhum aplicativo/);
  tab.navigator.canShare=()=>false;
  await share.listeners.click();
  assert.match(notice.textContent,/Baixe o PDF/);
  assert.equal(shared.length,1);
  tab.pagehide({persisted:false});
  assert.deepEqual(revoked,['blob:report']);
});

test('a missing PDF module reports recovery in Portuguese without exposing the asset URL', async () => {
  const makeLoader = online => new Function('navigator', code + ';return loadOrderPdfEngine;')({ onLine: online });
  const failed = async () => { throw new TypeError('Failed to fetch dynamically imported module: /assets/jspdf-oldhash1.js'); };
  await assert.rejects(makeLoader(true)(failed), { message: 'Não foi possível carregar o módulo do PDF. Atualize o app e abra o relatório novamente.' });
  await assert.rejects(makeLoader(false)(failed), { message: 'Conecte-se à internet para carregar o módulo do PDF.' });
  const engine = { jsPDF: () => {} };
  assert.equal(await makeLoader(true)(async () => engine), engine);
});

test('orders, client history, dashboards and goals open previews before fetching or generating PDFs', async () => {
  const [sales, goals, clients] = await Promise.all([file('../app/sales-app.tsx'), file('../app/goals-export.ts'), file('../app/client-details-panel.tsx')]);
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
    const opener = name === 'openOrderPdf' ? 'openOrderReportPreview(title)' :
      ['reportDraft','reportSentOrder'].includes(name) ? 'openOrderReportPreview()' : 'openPdfTab()';
    assert.ok(body.includes(`tab = ${opener};`) && body.includes('tab.show('), name);
    assert.ok(body.indexOf(opener) < body.indexOf('await '), name);
  }
  assert.match(bodies.get('openOrderPdf'), /tab\.show\(await fetchOrderPdf\(orderId, action\), filename\)/);
  assert.match(clients, /pdfTab = openOrderReportPreview\(title\);\s*pdfTab\.show\(await fetchOrderPdf\(orderId, 'danfe'\), filename\)/);
  for (const name of ['reportDraft','reportSentOrder']) {
    assert.match(bodies.get(name), /orderReportFilename\([^,]+\.partner\.NOMEPARC, [^)]+\.updatedAt\)/);
  }
  assert.match(goals, /function openGoalsPdf[^]*?const tab=openPdfTab\(\);[^]*?await import\('jspdf'\)[^]*?tab.show/);
});
