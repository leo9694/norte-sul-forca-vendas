// Execute against a local instance with Playwright Core installed separately.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_CORE_ENTRY).href);
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
const origin = 'http://127.0.0.1:3188';
const seller = { user:'Gerente teste', userId:9001, sellerId:81, sellerName:'Vendedor login' };
const catalogFixture = {
  tables:[{CODEMP:1,CODTAB:4,NOMETAB:'Tabela teste'},{CODEMP:1,CODTAB:8,NOMETAB:'Tabela alternativa'}],
  catalogProducts:[{CODPROD:1018,DESCRPROD:'Almeirão',MARCA:'Feltrin',CODVOL:'UN'},{CODPROD:1020,DESCRPROD:'Abóbora',MARCA:'Outra',CODVOL:'UN'}],
  catalogStock:[{CODEMP:1,CODPROD:1018,DISPONIVEL:12}],
  basePrices:[{CODEMP:1,CODTAB:4,CODPROD:1018,VLRVENDA:4.49},{CODEMP:1,CODTAB:4,CODPROD:1020,VLRVENDA:6},{CODEMP:1,CODTAB:8,CODPROD:1018,VLRVENDA:5.2}],
};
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
      if (url.pathname.endsWith('/product-image')) {
        if (url.searchParams.get('product') !== '1018') return route.fulfill({ status:404 });
        await page.waitForFunction(() => window.releaseCatalogPhoto === true);
        if (route.request().failure()) return;
        return route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="#078454"/></svg>' });
      }
      const json = url.pathname.endsWith('/sync')
        ? { version:1, syncedAt:Date.now(), seller, clients:[], orders:[], negotiations:[], products:[], ...catalogFixture }
        : url.pathname.endsWith('/catalog') ? url.searchParams.has('company')
          ? { company:2, table:16, rows:[{CODPROD:9999,DESCRPROD:'Produto disponível online',MARCA:'Marca online',CODGRUPOPROD:80,CODVOL:'UN',DISPONIVEL:20,VLRVENDA:9}], groups:[{CODGRUPOPROD:80,DESCRGRUPOPROD:'Grupo online'}] }
          : { options:[{CODEMP:2,CODTAB:16,NOMETAB:'Tabela online',NOMEFANTASIA:'Empresa online'}] }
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
    await navigation.getByRole('button', {name:'Catálogo',exact:true}).click();
    await page.getByText('Escolha uma tabela de preço para ver os produtos.').waitFor();
    assert.equal(await page.locator('.catalog-product').count(),0);
    await page.getByRole('combobox',{name:/Tabela de preço/}).selectOption('4');
    await page.getByRole('checkbox',{name:'Mostrar itens sem estoque'}).check();
    const cards = page.locator('.catalog-product');
    await cards.first().waitFor();
    assert.equal(await cards.count(),2);
    const pendingPhoto = cards.filter({hasText:'Almeirão'}).locator('.catalog-product-image[data-photo-state="loading"]');
    await pendingPhoto.locator('.catalog-photo-spinner').waitFor();
    assert.equal((await pendingPhoto.locator('.catalog-photo-spinner').evaluate(node=>getComputedStyle(node).animationName)).includes('spin'),reducedMotion !== 'reduce');
    await page.locator('.catalog-product-image[data-photo-state="missing"]').waitFor();
    await page.evaluate(() => { window.releaseCatalogPhoto = true; });
    await page.locator('.catalog-product-image[data-photo-state="ready"] img').waitFor();
    await page.getByRole('button',{name:'Ampliar foto de Almeirão'}).click();
    const preview=page.getByRole('dialog',{name:'Foto de Almeirão'});
    await preview.getByRole('img',{name:'Almeirão'}).waitFor();
    assert.equal(await preview.locator('img').getAttribute('src'),await cards.filter({hasText:'Almeirão'}).locator('.catalog-photo-open img').getAttribute('src'));
    await preview.getByRole('button',{name:'Fechar foto'}).click();
    assert.equal(await page.locator('.catalog-photo-spinner').count(),0);
    const positions=await cards.evaluateAll(nodes=>nodes.map(el=>({top:el.offsetTop,left:el.offsetLeft})));
    assert.equal(positions[0].top,positions[1].top);
    assert.ok(positions[0].left<positions[1].left);
    await page.getByRole('button',{name:'Marca',exact:true}).click();
    const brands=page.getByRole('dialog',{name:'Marca'});
    await brands.getByRole('button',{name:'Feltrin',exact:true}).click();
    await brands.getByRole('button',{name:'Aplicar',exact:true}).click();
    assert.equal(await cards.count(),1);
    assert.match(await cards.first().innerText(),/Almeirão[\s\S]*12 em estoque[\s\S]*4,49/);
    await page.getByRole('combobox',{name:/Tabela de preço/}).selectOption('8');
    assert.match(await cards.first().innerText(),/5,20/);
    const catalogCompany = page.getByRole('combobox',{name:/^Empresa/});
    await catalogCompany.selectOption('2');
    await page.getByText('Escolha uma tabela de preço para ver os produtos.').waitFor();
    await page.getByRole('combobox',{name:/Tabela de preço/}).selectOption('16');
    await page.getByRole('heading',{name:'Produto disponível online'}).waitFor();
    assert.match(await cards.first().innerText(),/20 em estoque[\s\S]*9,00/);
    await page.getByRole('button',{name:'Grupo',exact:true}).click();
    const groups=page.getByRole('dialog',{name:'Filtrar por grupo'});
    await groups.getByRole('textbox',{name:'Procurar grupo'}).fill('grupo online');
    await groups.getByRole('checkbox',{name:'Selecionar Grupo online'}).check();
    await groups.getByRole('button',{name:'Aplicar filtros'}).click();
    assert.equal(await cards.count(),1);
    await page.context().setOffline(true);
    await page.getByText('Escolha uma tabela de preço para ver os produtos.').waitFor();
    await page.getByRole('combobox',{name:/Tabela de preço/}).selectOption('4');
    await page.getByRole('heading',{name:'Almeirão'}).waitFor();
    assert.doesNotMatch(await catalogCompany.innerText(),/Empresa online/);
    assert.equal(await page.locator('.catalog-product-image img, .catalog-photo-spinner').count(),0);
    await page.getByRole('button',{name:'Marca',exact:true}).click();
    assert.equal(await brands.getByRole('button',{name:'Marca online'}).count(),0);
    await brands.getByRole('button',{name:'Cancelar'}).click();
    assert.equal(await page.locator('.catalog-page').getByRole('button',{name:/PDF/i}).count(),0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Passou: ${width}px, ${reducedMotion}: filtros, carregamento, gráficos, navegação e catálogo`);
  }
} finally { await browser.close(); }
