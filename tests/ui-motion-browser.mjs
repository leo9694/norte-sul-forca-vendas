// Execute against a local dev instance with Playwright Core installed separately.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE_ENTRY).href);
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
const origin = 'http://127.0.0.1:3188';
const seller = { user:'Gerente teste', userId:9001, sellerId:81, sellerName:'Vendedor login' };
const summary = { SALES_VALUE:1234.56, BONUS_VALUE:40, ORDER_COUNT:2, AVG_TICKET:617.28, CLIENT_COUNT:2, SELLER_COUNT:2, OPEN_ORDER_COUNT:0, OPEN_VALUE:0 };
const dashboard = { summary, dailySales:[{ SALE_DATE:'03/12/2026', SALES_VALUE:1234.56, ORDER_COUNT:2 }], topProducts:[], topClients:[], salesByGroup:[],
  clientPortfolio:{ NEW_CLIENTS:0, RECURRING_CLIENTS:0, REACTIVATED_CLIENTS:0, INACTIVE_30:0, INACTIVE_60:0, INACTIVE_90:0 } };
try {
  for (const [width, reducedMotion] of [[1440, 'no-preference'], [360, 'no-preference'], [360, 'reduce']]) {
    const page = await browser.newPage({ viewport:{ width, height:850 }, reducedMotion, serviceWorkers:'block' });
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.testAnimations = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(...args) {
        window.testAnimations.push(this.className);
        return animate.apply(this, args);
      };
    });
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const kind = url.searchParams.get('kind');
      const json = url.pathname.endsWith('/sync')
        ? { version:1, syncedAt:Date.now(), seller, clients:[], orders:[], tables:[], negotiations:[], products:[] }
        : kind === 'orders' ? { ...seller, rows:[] }
        : kind === 'dashboardSellers' ? { rows:[{ CODVEND:81, APELIDO:'Vendedor login', ATIVO:'S' }, { CODVEND:82, APELIDO:'Vendedor escolhido', ATIVO:'S' }] }
        : kind === 'dashboard' ? url.searchParams.get('seller') === '82' ? dashboard
          : { ...dashboard, summary:{ ...summary, SALES_VALUE:0 }, dailySales:[] }
        : kind === 'generalSales' ? { summary, companies:[], sellers:[], groups:[], monthly:[{ SALE_MONTH:'11/26', SALES_VALUE:900 }, { SALE_MONTH:'12/26', SALES_VALUE:1234.56 }] }
        : { rows:[] };
      if (kind === 'dashboard' && url.searchParams.get('seller') === '82') {
        requests.push(url.searchParams.get('dateFrom'));
        // Hold the response until the test has inspected the actual loading state.
        await page.waitForFunction(() => window.releaseDashboard === true);
      }
      await route.fulfill({ json });
    });
    await page.goto(origin);
    await page.getByRole('button', { name:'Fazer carga', exact:true }).click();
    const overview = page.locator('.dashboard-page');
    const scope = overview.locator('.overview-scope select');
    await scope.selectOption('82');
    const loading = page.locator('.dashboard-loading');
    await loading.waitFor();
    assert.equal(await loading.evaluate(el => getComputedStyle(el, '::after').animationName),
      reducedMotion === 'reduce' ? 'none' : 'ui-loading-sweep');
    assert.equal(await page.locator('.dashboard-kpis').count(), 0);
    await page.evaluate(() => { window.releaseDashboard = true; });
    const bar = overview.locator('.sales-bar-item i').first();
    await bar.waitFor();
    assert.equal(await bar.evaluate(el => getComputedStyle(el).animationName),
      reducedMotion === 'reduce' ? 'none' : 'ui-chart-columns');
    await overview.getByRole('button', { name:'Últimos 30 dias' }).click();
    await page.waitForFunction(() => Boolean(document.querySelector('.dashboard-kpis')));
    const before = requests.at(-1);
    const navigation = page.locator(width > 900 ? '.desktop-sidebar nav' : '.mobile-nav');
    await navigation.getByRole('button', { name:'Pedidos', exact:true }).click();
    await page.locator('.orders-page').waitFor();
    await navigation.getByRole('button', { name:width > 900 ? 'Visão geral' : 'Início', exact:true }).click();
    await scope.waitFor();
    assert.equal(await scope.inputValue(), '82');
    await page.locator('.dashboard-kpis').waitFor();
    assert.equal(requests.at(-1), before);
    assert.match(await page.locator('.dashboard-kpi.featured').innerText(), /1\.234,56/);
    await navigation.getByRole('button', { name:width > 900 ? 'Vendas gerais' : 'Vendas', exact:true }).click();
    await page.locator('.general-line-chart').waitFor();
    const animations = await page.evaluate(() => window.testAnimations);
    const header = width > 900 ? 'desktop-header' : 'mobile-header';
    assert.equal(animations.some(name => String(name).includes(header)), reducedMotion !== 'reduce');
    assert.equal(animations.includes('general-line-chart'), reducedMotion !== 'reduce');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Passou: ${width}px, ${reducedMotion}: filtros, carregamento, barras, linha e navegação`);
  }
} finally { await browser.close(); }
