import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { readDraftRecords, writeDraftRecord } from '../app/draft-journal.ts';
import { parseOrderQuantity } from '../app/order-quantity.ts';

// Isola os handlers da tela sem montar a aplicação nem inicializar a integração.
const app = new URL('../app/', import.meta.url);
const source = await readFile(new URL('sales-app.tsx', app), 'utf8');
const tree = ts.createSourceFile('sales-app.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const flow = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'NewOrderV2');
const handlers = flow.body.statements.filter(n => ts.isVariableStatement(n) &&
  n.declarationList.declarations.some(d => ['setQuantity', 'editQuantity'].includes(d.name.getText(tree))));
assert.equal(handlers.length, 2);
const compile = code => ts.transpileModule(code, { compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022
} }).outputText;
const setup = new Function('setCart', 'setError', 'parseOrderQuantity',
  compile(handlers.map(n => n.getText(tree)).join('\n')) + ';return { editQuantity, setQuantity };');
const syncSource = (await readFile(new URL('draft-backup-sync.ts', app), 'utf8'))
  .replace("'./draft-backup-model'", JSON.stringify(new URL('draft-backup-model.ts', app).href));
const { createDraftBackupSync } = await import('data:text/javascript;base64,' + Buffer.from(compile(syncSource)).toString('base64'));

test('queda durante backup, edição offline e reconexão com a revisão mais recente', async () => {
  const sellerId = 900001;
  const product = { CODPROD: 900002, DESCRPROD: 'Item fictício', AGRUPMIN: 10, VLRVENDA: 2 };
  let cart = [], error = '', connected = false;
  const { editQuantity, setQuantity } = setup(update => { cart = update(cart); },
    value => { error = typeof value === 'function' ? value(error) : value; }, parseOrderQuantity);
  const data = new Map();
  const storage = {
    get length() { return data.size; }, key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value)
  };
  const record = updatedAt => writeDraftRecord(storage, sellerId, { id: 'demo', sellerId, updatedAt, cart });
  const read = () => readDraftRecords(storage, sellerId).drafts;
  const requests = [], saved = [], notices = [];
  async function mockApi(path, body) {
    requests.push(path);
    if (!connected) throw new TypeError('Rede simulada indisponível');
    saved.push(JSON.parse(body).draft);
    return { ok: true };
  }
  const start = () => createDraftBackupSync({ sessionSellerId: sellerId,
    save: draft => mockApi('/api/drafts', JSON.stringify({ draft })),
    onProblem: message => notices.push(message) });
  setQuantity(product, 1);
  record(1);
  const first = start();
  const old = read();
  await first.sync(old);
  assert.equal(saved.length, 0);
  assert.match(notices.at(-1), /pendente/);
  first.stop();
  assert.equal(read()[0].cart[0].quantity, 10);
  editQuantity(product, '21');
  assert.match(error, /inválida/);
  assert.equal(cart[0].quantity, 10);
  editQuantity(product, '20');
  assert.equal(error, '');
  assert.equal(cart[0].quantity, 20);
  record(2);
  connected = true;
  const resumed = start();
  await resumed.sync([...read(), ...old]);
  await resumed.sync(read());
  resumed.stop();
  assert.deepEqual(requests, ['/api/drafts', '/api/drafts']);
  assert.deepEqual(saved, read());
  assert.equal(saved[0].cart[0].quantity, 20);
  assert.equal(notices.at(-1), '');
});
