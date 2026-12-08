import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { normalizeOrderDocuments, publicDocumentError } from "../app/api/_lib/order-documents.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const clientRoot = path.join(projectRoot, "dist", "client");

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost:3000/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("renders the sales application shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="pt-BR">/i);
  assert.match(html, /<title>Norte Sul Vendas<\/title>/i);
  assert.match(html, /Conectando ao Sankhya/);
  assert.match(html, /rel="manifest"\s+href="\/manifest\.webmanifest"/);
  assert.doesNotMatch(html, /rel="manifest"[^>]+localhost/i);
  assert.match(html, /\/assets\/[^"]+\.css/);
  assert.match(html, /\/assets\/[^"]+\.js/);
});

test("emits every stylesheet and script referenced by the page", async () => {
  const html = await (await render()).text();
  const assetPaths = [...html.matchAll(/["'](\/assets\/[^"'?]+?\.(?:css|js))["']/g)]
    .map((match) => match[1]);
  const uniqueAssets = [...new Set(assetPaths)];

  assert.ok(uniqueAssets.length >= 2);
  await Promise.all(uniqueAssets.map((assetPath) =>
    access(path.join(clientRoot, ...assetPath.split("/").filter(Boolean))),
  ));
});

test("ships installable PWA files with the current cache policy", async () => {
  const [manifest, serviceWorker] = await Promise.all([
    readFile(path.join(clientRoot, "manifest.webmanifest"), "utf8"),
    readFile(path.join(clientRoot, "sw.js"), "utf8"),
  ]);

  assert.match(manifest, /"display"\s*:\s*"standalone"/);
  assert.match(manifest, /Norte Sul/);
  assert.match(serviceWorker, /norte-sul-vendas-v8/);
  assert.match(manifest, /brand-app-icon-192\.png/);
  assert.match(manifest, /brand-app-icon-512\.png/);
  assert.match(manifest, /brand-app-icon-maskable-512\.png/);
  assert.match(manifest, /"scope"\s*:\s*"\/"/);
  assert.match(serviceWorker, /cache\.put\(["']\/["']/);
  assert.match(serviceWorker, /html\.matchAll/);
  assert.match(serviceWorker, /cache\.addAll/);
  assert.match(serviceWorker, /response\.ok/);
  assert.match(serviceWorker, /notificationclick/);
  assert.match(serviceWorker, /OPEN_COMMUNICATION/);
  assert.match(serviceWorker, /addEventListener\("push"/);
  assert.match(serviceWorker, /showNotification/);
});

test("keeps anchored order actions above other elements and independently scrollable", async () => {
  const [css, source] = await Promise.all([
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
    readFile(path.join(projectRoot, "app", "order-actions-menu.tsx"), "utf8"),
  ]);
  assert.match(css, /\.order-actions-list \{[^}]*overflow-y: auto/);
  assert.match(css, /\.order-actions-list:popover-open \{[^}]*flex-direction: column/);
  assert.doesNotMatch(css, /\.client-detail-orders article > div\s*\{/);
  assert.match(source, /showPopover/);
  assert.match(source, /getBoundingClientRect/);
  assert.match(source, /visualViewport/);
  assert.doesNotMatch(source, /<dialog|showModal/);
});

test("keeps a seller-scoped offline load and manual refresh screen", async () => {
  const [appSource, storeSource, syncSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "offline-store.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "sync", "route.ts"), "utf8"),
  ]);

  assert.match(storeSource, /indexedDB\.open/);
  assert.match(storeSource, /seller\.sellerId/);
  assert.match(syncSource, /clients,\s*partnerCompanies,\s*orders,\s*tables,\s*negotiations,\s*operations,\s*products/);
  assert.match(syncSource, /NVL\(V\.AD_MOBILIDADE, 'N'\) = 'S'/);
  assert.match(syncSource, /TGFPAEM E ON E\.CODPARC = P\.CODPARC/);
  assert.doesNotMatch(syncSource, /TGFPAEM E ON E\.CODPARC = P\.CODPARC AND E\.CODEMP = 1/);
  assert.match(syncSource, /SELECT DISTINCT E\.CODEMP, N\.CODTAB, N\.NOMETAB/);
  assert.match(syncSource, /SELECT PR\.CODEMP, PR\.CODTAB/);
  assert.match(appSource, /offlineData\.partnerCompanies/);
  assert.match(appSource, /offlineProductMatchesCompany/);
  assert.match(syncSource, /CODGRUPAI/);
  assert.match(syncSource, /P\.MARCA/);
  assert.match(appSource, /function MoreScreen/);
  assert.match(appSource, />Fazer carga</);
  assert.match(appSource, /error instanceof ApiError && error\.status === 401/);
  assert.match(appSource, /const returnToLogin = \(\) =>[\s\S]*?setAuthenticated\(false\)/);
  assert.match(appSource, /Aguardando internet/);
  assert.match(appSource, /beforeinstallprompt/);
  assert.match(appSource, /Instalar aplicativo/);
  assert.match(storeSource, /seller-drafts/);
  assert.match(storeSource, /saveOfflineDrafts/);
  assert.match(storeSource, /getOfflineDrafts/);
  assert.match(appSource, /Deseja sair do aplicativo/);
  assert.doesNotMatch(appSource, /button className="avatar"/);
  assert.match(appSource, /addEventListener\("popstate"/);
  assert.match(appSource, /history\.pushState/);
  assert.match(appSource, /phase:\s*nextPhase/);
});

test("backs up drafts in the cloud and offers authenticated recovery", async () => {
  const [appSource, routeSource, storeSource, styleSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "drafts", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "db", "drafts.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
  ]);

  assert.match(routeSource, /requireSession/);
  assert.match(routeSource, /canAnalyzeOtherSellers/);
  assert.match(routeSource, /saveDraftBackup/);
  assert.match(storeSource, /draft-backups\.sqlite/);
  assert.match(storeSource, /CREATE TABLE IF NOT EXISTS draft_backups/);
  assert.match(storeSource, /recovery_payload/);
  assert.match(storeSource, /WHEN excluded\.item_count > 0 THEN excluded\.payload/);
  assert.match(appSource, /api\("\/api\/drafts"/);
  assert.match(appSource, /setInterval\(syncDraftBackups, 5_000\)/);
  assert.match(appSource, /Restaurar rascunhos/);
  assert.match(appSource, /Backup na Nuvem/);
  assert.match(appSource, /Rascunho restaurado e disponível na aba Pedidos/);
  assert.match(appSource, /saveOfflineDrafts/);
  assert.match(styleSource, /\.draft-restore-modal/);
});

test("shows a seller-scoped monthly performance dashboard", async () => {
  const [appSource, dataSource, styleSource, sankhyaSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "data", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "_lib", "sankhya.ts"), "utf8"),
  ]);

  assert.match(appSource, /function HomeScreen/);
  assert.match(appSource, /useState<AppScreen>\("home"\)/);
  assert.match(appSource, /replaceHistoryView\("home"\)/);
  assert.match(appSource, /Produtos mais vendidos/);
  assert.match(appSource, /<h2>Vendas por dia<\/h2>/);
  assert.match(appSource, /<h2>Principais clientes<\/h2>/);
  assert.match(appSource, /function DashboardDetailPanel/);
  assert.match(appSource, /Abrir pedidos do dia/);
  assert.match(appSource, /Ver detalhes <ArrowRight/);
  assert.match(appSource, /dialog: "dashboard-detail"/);
  assert.match(appSource, /Carteira de clientes/);
  assert.match(appSource, /Clientes reativados/);
  assert.match(appSource, /type: "newClients"/);
  assert.match(appSource, /type: "recurringClients"/);
  assert.match(appSource, /type: "reactivatedClients"/);
  assert.match(appSource, /Tempo sem comprar/);
  assert.match(appSource, /<h2>Vendas por grupo<\/h2>/);
  assert.match(appSource, /Gerar relatório completo/);
  assert.match(appSource, /buildSalesReportPdf/);
  assert.match(appSource, /buildDashboardPanelReportPdf/);
  assert.match(appSource, /className="panel-pdf-button"/);
  assert.match(appSource, /panelPdfButton\("evolution"/);
  assert.match(appSource, /panelPdfButton\("products"/);
  assert.match(appSource, /panelPdfButton\("groups"/);
  assert.match(appSource, /panelPdfButton\("clients"/);
  assert.match(appSource, /panelPdfButton\("portfolio"/);
  assert.match(appSource, /salesGroupPie/);
  assert.match(appSource, /Top 10 produtos mais vendidos/);
  assert.match(appSource, /sort\(\(left, right\) => Number\(right\.SALES_VALUE\) - Number\(left\.SALES_VALUE\)\)\s*\.slice\(0, 10\)/);
  assert.match(appSource, /Grafico vertical por dia/);
  assert.match(appSource, /Lista completa de produtos vendidos/);
  const panelProductReport = appSource.slice(appSource.indexOf('if (kind === "products")'), appSource.indexOf('if (kind === "groups")'));
  assert.doesNotMatch(panelProductReport, /slice\(0, 10\)/);
  assert.match(appSource, /document\.save\(`relatorio-vendas-/);
  assert.match(appSource, /kind=dashboardProducts/);
  assert.match(appSource, /kind=dashboardClients/);
  assert.match(appSource, /group-sales-bars/);
  assert.match(appSource, /type: "groupProducts"/);
  assert.match(appSource, /Produtos vendidos —/);
  assert.match(appSource, /dashboardInactiveClients/);
  assert.match(appSource, /Últimos 30 dias/);
  assert.match(appSource, /type="date"/);
  assert.match(appSource, /norte-sul-vendas:dashboard:/);
  assert.match(appSource, /if \(cached\) \{[\s\S]*setDashboard\(cached\)[\s\S]*setLoading\(false\)/);
  assert.match(appSource, /canAnalyzeSellers/);
  assert.match(appSource, /kind=dashboardSellers/);
  assert.match(appSource, /className="overview-scope">Vendedor/);
  assert.match(appSource, /seller: String\(selectedSellerId\)/);
  assert.match(dataSource, /kind === "dashboardSellers"/);
  assert.match(dataSource, /canAnalyzeOtherSellers\(session\)/);
  assert.match(dataSource, /dashboardSellerId = requestedSellerId/);
  assert.match(dataSource, /Vendedor inválido ou inativo/);
  assert.match(sankhyaSource, /JOIN TSIGRU G ON G\.CODGRUPO = U\.CODGRUPO/);
  assert.match(sankhyaSource, /group === "diretoria" \|\| group === "gerente" \|\| group === "supervisor"/);
  assert.match(sankhyaSource, /V\.TIPVEND/);
  assert.match(sankhyaSource, /type === "s" \|\| type === "supervisor"/);
  assert.match(dataSource, /kind === "dashboard"/);
  assert.match(dataSource, /DASHBOARD_CACHE_TTL_MS/);
  assert.match(dataSource, /dashboardResponseCache/);
  assert.match(dataSource, /C\.CODVEND = \$\{dashboardSellerId\}/);
  assert.match(dataSource, /TRUNC\(SYSDATE, 'MM'\)/);
  assert.match(dataSource, /safeDate\(url\.searchParams\.get\("dateFrom"\)\)/);
  assert.match(dataSource, /JOIN TGFITE/);
  assert.match(dataSource, /kind === "dashboardDay"/);
  assert.match(dataSource, /kind === "dashboardProducts"/);
  assert.match(dataSource, /kind === "dashboardGroupProducts"/);
  assert.match(dataSource, /P\.CODGRUPOPROD = \$\{group\}/);
  assert.match(dataSource, /kind === "dashboardClients"/);
  assert.match(dataSource, /CODPROD ENTITY_ID, P\.DESCRPROD ENTITY_NAME/);
  assert.match(dataSource, /CODPARC ENTITY_ID, P\.NOMEPARC ENTITY_NAME/);
  assert.match(dataSource, /NEW_CLIENTS/);
  assert.match(dataSource, /RECURRING_CLIENTS/);
  assert.match(dataSource, /REACTIVATED_CLIENTS/);
  assert.match(dataSource, /INACTIVE_30/);
  assert.match(dataSource, /kind === "dashboardInactiveClients"/);
  assert.match(dataSource, /kind === "dashboardNewClients"/);
  assert.match(dataSource, /kind === "dashboardRecurringClients"/);
  assert.match(dataSource, /kind === "dashboardReactivatedClients"/);
  assert.match(dataSource, /DESCRGRUPOPROD/);
  assert.match(dataSource, /AND C\.STATUSNOTA = 'L'/);
  assert.match(styleSource, /\.dashboard-kpis/);
  assert.match(styleSource, /\.dashboard-detail-panel/);
  assert.match(styleSource, /\.dashboard-secondary-grid/);
  assert.ok(
    appSource.indexOf('className="dashboard-card product-ranking-card"') < appSource.indexOf('className="dashboard-card group-sales-card"')
      && appSource.indexOf('className="dashboard-card group-sales-card"') < appSource.indexOf('className="dashboard-card clients-ranking-card"'),
    "sales by group should stay next to the sales mix and before customer relationship",
  );
});

test("defaults the orders list to the current month with quick period filters", async () => {
  const [appSource, dataSource, styleSource, syncSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "data", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "sync", "route.ts"), "utf8"),
  ]);
  const ordersScreen = appSource.slice(appSource.indexOf("function OrdersScreen"), appSource.indexOf("function Metric"));
  const clientsScreen = appSource.slice(appSource.indexOf("function ClientsScreen"), appSource.indexOf("function MoreScreen"));

  assert.match(ordersScreen, /useState\(appliedFrom\)/);
  assert.match(appSource, /sellerId, from: currentMonthStart\(\), to: inputDate\(new Date\(\)\)/);
  assert.match(ordersScreen, /Últimos 30 dias/);
  assert.match(ordersScreen, /Últimos 3 meses/);
  assert.match(ordersScreen, /period-filter-presets/);
  assert.match(ordersScreen, /order-code/);
  assert.match(ordersScreen, /orders-entry-meta/);
  assert.match(ordersScreen, /Mais opções do rascunho/);
  assert.match(ordersScreen, /Excluir rascunho/);
  assert.match(ordersScreen, /draftPendingDeletion/);
  assert.match(ordersScreen, /className="confirm-modal draft-delete-modal"/);
  assert.match(ordersScreen, /Negociação: /);
  assert.match(ordersScreen, /Faturamento: /);
  assert.match(ordersScreen, /order\.DTFAT/);
  assert.match(ordersScreen, /canDownloadOrderNfe\(order\) && <button[^>]+aria-label="Abrir DANFE"/);
  assert.match(ordersScreen, /canDownloadOrderBoleto\(order\) && <button[^>]+aria-label="Abrir boleto"/);
  assert.doesNotMatch(ordersScreen, /Ver todos|Período ativo|Rascunho automático · Vendedor/);
  assert.match(ordersScreen, /tab = openOrderReportPreview\(title\)/);
  assert.match(ordersScreen, /tab\.show\(await fetchOrderPdf/);
  assert.match(ordersScreen, /isOrderBilled\(order\)/);
  assert.match(ordersScreen, /Number\(order\.CODTIPOPER\) === 6 \? "Bonificação" : "Pedido de venda"/);
  assert.match(ordersScreen, /order\.NUNOTA[\s\S]*?order\.NUMNOTA[\s\S]*?order\.CODPARC[\s\S]*?order\.NOMEPARC/);
  assert.match(ordersScreen, /Buscar pedido, cliente ou código/);
  assert.doesNotMatch(ordersScreen, /<small>Prazo<\/small>/);
  assert.match(dataSource, /kind === "orders"[\s\S]*?F\.DTENTSAI >= \$\{startExpression\}/);
  assert.match(dataSource, /kind === "orders"[\s\S]*?AND C\.DTNEG >= \$\{startExpression\}/);
  assert.match(dataSource, /kind === "orders"[\s\S]*?C\.CODTIPOPER IN \(5, 6\)/);
  assert.match(syncSource, /C\.CODTIPOPER IN \(5, 6\)/);
  assert.match(syncSource, /orderBillingFields/);
  assert.match(dataSource, /C\.DTENTSAI[\s\S]*C\.CODTIPOPER/);
  assert.match(dataSource, /orderBillingFields/);
  assert.doesNotMatch(ordersScreen, /★ TOP/);
  assert.match(styleSource, /@media \(max-width: 760px\)[\s\S]*\.orders-page \.orders-entry \{ grid-template-columns: minmax\(0,1fr\) auto/);
  assert.match(clientsScreen, /className="clients-scope"><span>Vendedor<\/span>/);
  assert.match(clientsScreen, /kind=portfolio&seller=\$\{selectedSellerId\}/);
  assert.match(styleSource, /\.clients-controls/);
});

test("restricts and renders the consolidated company sales monitor", async () => {
  const [appSource, dataSource, styleSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "data", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
  ]);
  const generalSalesSource = dataSource.slice(
    dataSource.indexOf('if (kind === "generalSalesCompanies"'),
    dataSource.indexOf('if (kind === "dashboardSellers"'),
  );

  assert.match(appSource, /function GeneralSalesScreen/);
  assert.match(appSource, /function MonthlySalesChart/);
  assert.match(appSource, /canMonitorSales/);
  assert.match(appSource, /general-sales/);
  assert.match(appSource, /Ranking de vendedores/);
  assert.match(appSource, /Grupos mais vendidos/);
  assert.match(appSource, /Vendas por m.s/);
  assert.match(dataSource, /kind === "generalSalesCompanies" \|\| kind === "generalSales"/);
  assert.match(dataSource, /canAnalyzeOtherSellers\(session\)/);
  assert.match(dataSource, /JOIN TSIEMP E ON E\.CODEMP = D\.CODEMP/);
  assert.match(dataSource, /JOIN TGFVEN V ON V\.CODVEND = D\.CODVEND/);
  assert.match(dataSource, /TRUNC\(C\.DTENTSAI, 'MM'\)/);
  assert.match(dataSource, /OPEN_ORDER_COUNT/);
  assert.match(generalSalesSource, /C\.CODTIPOPER = 35/);
  assert.match(generalSalesSource, /C\.TIPMOV = 'V'/);
  assert.match(generalSalesSource, /SUM\(I\.VLRTOT\)/);
  assert.match(generalSalesSource, /ITEM_VALUE/);
  assert.doesNotMatch(generalSalesSource, /C\.VLRNOTA/);
  assert.doesNotMatch(generalSalesSource, /C\.CODTIPOPER = 5/);
  assert.match(styleSource, /\.general-monitor-grid/);
  assert.match(styleSource, /\.general-line-chart/);
  assert.match(styleSource, /\.general-donut/);
  assert.match(styleSource, /\.general-company-table/);
  assert.match(styleSource, /\.general-company-row/);
  assert.match(styleSource, /\.mobile-nav\.management/);
});

test("moves mobile communication into More while keeping the unread indicator", async () => {
  const source = await readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8");
  const nav = source.slice(source.indexOf("function MobileNav("));
  assert.doesNotMatch(nav, /onCommunication|<span>Comunicação<\/span>/);
  assert.match(nav, /onClick=\{onMore\}[\s\S]*nav-unread-badge[\s\S]*<span>Mais<\/span>/);
  assert.match(source, /<MoreScreen\b[^>]*onCommunication=\{openCommunication\}[^>]*unreadMessages=\{unreadMessages\}/);
  assert.match(source, /className="more-communication-item" onClick=\{onCommunication\}[\s\S]*?className="load-card-icon"[\s\S]*?<span className="more-communication-title">Comunicação<\/span>[\s\S]*?nav-unread-badge/);
  const css = await readFile(path.join(projectRoot, "app", "globals.css"), "utf8");
  assert.match(css, /\.load-card, \.install-card, \.restore-card, \.more-communication-item \{/);
});

test("provides authenticated shared communication between Sankhya users", async () => {
  const [appSource, styleSource, usersSource, conversationsSource, messagesSource, pushSource, chatStore] = await Promise.all([
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
    readFile(path.join(projectRoot, "app", "globals.css"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "chat", "users", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "chat", "conversations", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "chat", "messages", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "chat", "push", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "db", "chat.ts"), "utf8"),
  ]);

  assert.match(appSource, /function CommunicationScreen/);
  assert.match(appSource, />Comunicação</);
  assert.doesNotMatch(appSource, /Equipe Norte Sul/);
  assert.match(appSource, /Pesquisar usuário/);
  assert.match(appSource, /setInterval\(\(\) => void refresh\(true\), 3000\)/);
  assert.match(appSource, /unreadMessages/);
  assert.match(appSource, /Notification\.requestPermission/);
  assert.match(appSource, /pushManager\.subscribe/);
  assert.match(appSource, /\/api\/chat\/push/);
  assert.match(appSource, /nav-unread-badge/);
  assert.match(usersSource, /FROM TSIUSU/);
  assert.match(usersSource, /requireSession/);
  assert.match(conversationsSource, /createConversation/);
  assert.match(messagesSource, /addMessage/);
  assert.match(messagesSource, /sendChatPush/);
  assert.match(pushSource, /savePushSubscription/);
  assert.match(chatStore, /chat-store\.json/);
  assert.match(chatStore, /mutationQueue/);
  assert.match(styleSource, /\.chat-shell\s*\{[\s\S]*?min-height:\s*0/);
  assert.doesNotMatch(styleSource, /\.chat-shell\s*\{[\s\S]*?min-height:\s*520px/);
  assert.match(styleSource, /\.communication-page\s*\{\s*height:\s*calc\(100dvh - var\(--mobile-nav-height\)\)/);
  assert.match(styleSource, /\.communication-page\s*\{[\s\S]*?min-height:\s*0/);
  assert.match(styleSource, /\.message-bubble p\s*\{[^}]*font-size:\s*14px/);
  assert.match(styleSource, /\.message-bubble p\s*\{[^}]*font-size:\s*15px/);
});

test("keeps the new sales-order flow modal, paginated and draft-aware", async () => {
  const source = await readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8");
  const activeFlow = source.slice(
    source.indexOf("function NewOrderV2"),
    source.indexOf("function NewOrder(", source.indexOf("function NewOrderV2")),
  );

  assert.match(source, /function ClientPickerModal/);
  assert.match(source, /Novo pedido — \{sellerName/);
  assert.match(activeFlow, /const shouldLoad = phase === "products" && !!priceCode && !!companyCode && browseProducts && !delegatedOptionsUnavailable/);
  assert.match(source, /normalizeProductSearch/);
  assert.match(activeFlow, /!showGroupFilter && !showBrandFilter/);
  assert.match(activeFlow, />Aplicar</);
  assert.match(activeFlow, /Rascunho automático/);
  assert.match(activeFlow, /kind=productGroups/);
  assert.match(activeFlow, /Filtrar por grupo/);
  assert.doesNotMatch(activeFlow, /placeholder="Procurar grupo\.\.\." autoFocus/);
  assert.match(activeFlow, /groups:\s*selectedGroups\.join/);
  assert.match(activeFlow, /Todas as marcas/);
  assert.match(activeFlow, /CODGRUPAI/);
  assert.match(activeFlow, /setExpandedGroups\(\[\]\)/);
  assert.match(activeFlow, /clearProductFilters/);
  assert.match(activeFlow, /Limpar filtros/);
  assert.match(source, /PRODUCT_PAGE_SIZE\s*=\s*15/);
  assert.match(activeFlow, /hasMoreProducts/);
  assert.match(activeFlow, /IntersectionObserver/);
  assert.match(activeFlow, /AGRUPMIN/);
  assert.match(activeFlow, /change \* grouping/);
  assert.match(activeFlow, /productImageUrl\(product\)/);
  assert.match(activeFlow, /productImagePreview/);
  assert.match(activeFlow, /openProductDetails/);
  assert.match(activeFlow, /product-details-modal/);
  assert.match(activeFlow, /product-details-image/);
  assert.match(activeFlow, /Quantidade no pedido/);
  assert.match(activeFlow, /Quantidade total disponível/);
  assert.match(activeFlow, /Controle \/ lote/);
  assert.match(activeFlow, /event\.target === event\.currentTarget/);
  assert.match(activeFlow, /review-item-quantity/);
  assert.match(source, /− Desc\. \/ \+ Acrésc\./);
  assert.match(activeFlow, /OrderAdjustmentField/);
  assert.match(activeFlow, /adjustmentPercent: itemAdjustment\(item\)/);
  assert.match(activeFlow, /cartItemTotal\(item\)/);
  assert.match(activeFlow, /Salvar e enviar/);
  assert.match(activeFlow, /saveAndClose/);
  assert.match(activeFlow, /onSaved\(\)/);
  assert.match(source, /onDraftSent/);
  assert.match(source, /className="send-draft"/);
  assert.match(source, /sellerNameForDraft/);
  assert.match(source, /Vendedor: \$\{sellerNameForDraft\(draft\)\}/);
  assert.match(source, /sellerName: actingSellerName/);
  assert.doesNotMatch(source, /draftSellerId === selectedSellerId/);
  assert.match(source, /<OrderActionsMenu/);
  assert.match(source, /buildOrderReportPdf/);
  assert.match(source, /D A D O S   D O   C L I E N T E/);
  assert.match(source, /Pedido com Código de barras/);
  assert.match(source, /pdf\.setProperties\(\{ title: reportTitle/);
  assert.match(source, /\["Cód\.", "Descrição", "Código de barras", "Un\.", "Qtd", "Vlr Unit", "Impostos", "Valor Total"\]/);
  assert.match(source, /item\.REFERENCIA \|\| "--"/);
  assert.match(source, /kind=productReferences&products=/);
  assert.match(source, /REFERENCIA: item\.REFERENCIA \|\| references\.get/);
  assert.match(source, /reportDraft\(draft, true\)/);
  const pdfPreview = await readFile(path.join(projectRoot, "app", "pdf-preview.ts"), "utf8");
  assert.match(source, /const tab = openPdfTab\(\)/);
  assert.match(pdfPreview, /window\.open\("about:blank", "_blank"\)/);
  assert.match(source, /className="draft-report"/);
  assert.match(activeFlow, /className="order-phase-nav"/);
  assert.match(activeFlow, /Tabela ativa do Grupo ICMS\/ISS para a empresa selecionada/);
  assert.match(activeFlow, /Empresa vinculada ao Grupo ICMS\/ISS do cliente/);
  assert.match(activeFlow, /TOP \{item\.CODTIPOPER\} — \{item\.DESCROPER\}/);
  assert.match(activeFlow, /operation === 6 \? 53 : 23/);
  assert.doesNotMatch(activeFlow, /className="stepper"/);
});

test("sends orders through an authenticated Sankhya service session", async () => {
  const [sankhyaSource, orderSource, dataSource, logoutSource, appSource] = await Promise.all([
    readFile(path.join(projectRoot, "app", "api", "_lib", "sankhya.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "orders", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "sankhya", "data", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "api", "auth", "logout", "route.ts"), "utf8"),
    readFile(path.join(projectRoot, "app", "sales-app.tsx"), "utf8"),
  ]);

  assert.match(sankhyaSource, /mgeSession=/);
  assert.match(sankhyaSource, /A sessão do Sankhya não foi reconhecida/);
  assert.match(sankhyaSource, /SESSION_DURATION_HOURS\s*=\s*12/);
  assert.match(sankhyaSource, /maxAge\s*=\s*SESSION_DURATION_SECONDS/);
  assert.match(sankhyaSource, /TECHNICAL_SESSION_REUSE_MS\s*=\s*15\s*\*\s*60\s*\*\s*1000/);
  assert.match(sankhyaSource, /isSankhyaAuthenticationError/);
  assert.match(sankhyaSource, /getTechnicalSession\(true\)/);
  assert.match(sankhyaSource, /return \{ \.\.\.session, jsessionid: technicalSession\.jsessionid \}/);
  assert.doesNotMatch(logoutSource, /MobileLoginSP\.logout/);
  assert.match(dataSource, /RELEVANCIA/);
  assert.match(dataSource, /hasMore: rows.length > productLimit/);
  assert.match(dataSource, /productLimit/);
  assert.match(dataSource, /P\.AGRUPMIN/);
  assert.match(dataSource, /kind === "productLots"/);
  assert.match(dataSource, /E\.DTFABRICACAO/);
  assert.match(dataSource, /E\.DTVAL/);
  assert.match(dataSource, /SUM\(DISPONIVEL\) DISPONIVEL/);
  assert.match(dataSource, /C\.CODEMP = \$\{company\}/);
  assert.match(appSource, /api\/sankhya\/product-image/);
  assert.doesNotMatch(dataSource, /EncodeBASE64/);
  assert.match(dataSource, /searchTokens\.map/);
  assert.match(dataSource, /!search && productGroups\.length/);
  assert.match(orderSource, /DHTIPOPER/);
  assert.match(orderSource, /DHTIPVENDA/);
  assert.match(orderSource, /company\?: number/);
  assert.match(orderSource, /CODEMP:\s*\{ \$: String\(company\) \}/);
  assert.match(orderSource, /seller !== session\.sellerId && !\(await canAnalyzeOtherSellers\(session\)\)/);
  assert.match(orderSource, /CODVEND:\s*\{ \$: String\(seller\) \}/);
  assert.match(orderSource, /operation !== 5 && operation !== 6/);
  assert.match(orderSource, /operation === 6 && negotiation !== 53/);
  assert.match(orderSource, /orderPricesSql\(/);
  assert.match(await readFile(path.join(projectRoot, 'app/api/_lib/order-prices.ts'), 'utf8'), /P\.AGRUPMIN/);
  assert.match(orderSource, /prepareOrderWithoutLots\(items, validRows\)/);
  assert.doesNotMatch(orderSource, /FROM TGFEST|allocateOrderLots\(items, validRows\)/);
  assert.match(await readFile(path.join(projectRoot, "app", "stock-lots.ts"), "utf8"), /múltiplos de \$\{grouping\}/);
  assert.match(orderSource, /PERCDESC:\s*\{ \$: String\(\(1 - Number\(item\.promotionalPrice \?\? item\.unitPrice\)/);
  assert.match(orderSource, /loadPromotions\(session, seller\)/);
  assert.match(orderSource, /NUPROMOCAO: \{ \$: String\(item\.promotionId\) \}/);
  assert.match(orderSource, /desconto ou acréscimo percentual inválido/);
  assert.match(orderSource, /CODNAT:\s*\{\s*\$:\s*"1010000"\s*\}/);
});

test("normalizes an authorized NF-e with an available boleto", () => {
  const result = normalizeOrderDocuments({
    NUNOTA: 900, NUMNOTA: 123, SERIENOTA: 1, CODEMP: 6, CODPARC: 10,
    NOMEPARC: "CLIENTE", VLRNOTA: 250, STATUSNOTA: "L", STATUSNFE: "A",
    CHAVENFE: "1".repeat(44), POSSUIXML: "S", CODTIPOPER: 35, TIPMOV: 'V',
  }, [{ NUFIN: 80, VLRDESDOB: 250, DTVENC: "10/09/2026", CODCTABCOINT: 2, NOMEBCO: "BANCO" }]);

  assert.equal(result.nfe.available, true);
  assert.equal(result.nfe.xmlAvailable, true);
  assert.equal(result.boletos[0].available, true);
});

test("keeps every installment linked to an invoice", () => {
  const result = normalizeOrderDocuments({ NUNOTA: 900, STATUSNOTA: 'L', CODTIPOPER: 35, TIPMOV: 'V' }, [
    { NUFIN: 1, VLRDESDOB: 100, CODCTABCOINT: 2 },
    { NUFIN: 2, VLRDESDOB: 150, CODCTABCOINT: 2 },
  ]);
  assert.deepEqual(result.boletos.map((item) => item.nufin), [1, 2]);
});

test("handles an invoice without boleto", () => {
  const result = normalizeOrderDocuments({ NUNOTA: 900, STATUSNOTA: 'L', CODTIPOPER: 10, TIPMOV: 'V' }, []);
  assert.equal(result.billed, true);
  assert.deepEqual(result.boletos, []);
});

test("hides technical Sankhya integration details from the browser", () => {
  const message = publicDocumentError(new Error("token=secret; ORA-00942; JSESSIONID=private"));
  assert.match(message, /temporariamente indisponível/);
  assert.doesNotMatch(message, /secret|ORA-|JSESSIONID/);
});
