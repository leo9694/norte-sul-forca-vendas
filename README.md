# Força de vendas | PWA integrada ao Sankhya

Um vendedor precisa montar um pedido mesmo quando o sinal cai durante a visita. Com a carteira já carregada, ele pode escolher um cliente, incluir um produto vendido em múltiplos de 10 e trocar a quantidade de 10 para 20 sem rede. Quando a conexão volta, o aplicativo retoma o backup do rascunho. **A venda só segue para o Sankhya com confirmação do usuário.**

![Norte Sul Vendas — Pedidos integrados ao Sankhya](public/og.png)

## Do cliente ao pedido

1. Com conexão e sessão válida, o vendedor carrega sua carteira, empresas, tabelas, condições comerciais, produtos, preços e promoções.
2. Seleciona o cliente e define empresa, operação, tabela e negociação. Atender outra carteira depende de permissão e consulta online.
3. Busca produtos, usa os botões de quantidade ou digita o total. Um valor fora do múltiplo é recusado; zero remove o produto.
4. Revisa o pedido. No envio, a API verifica sessão, carteira, condições, preços e promoções antes de solicitar a inclusão no ERP. No fluxo principal, o número retornado confirma a inclusão.

### Pedido em três telas

Capturas dos componentes da aplicação com produtos da linha Golden, preços, cliente e conexão simulados. Clique nas imagens para ampliar.

| Produtos | Carrinho | Finalização |
| --- | --- | --- |
| [![Busca por Golden, preços e estoque](docs/images/produtos.png)](docs/images/produtos.png) | [![Revisão das quantidades e do desconto](docs/images/carrinho.png)](docs/images/carrinho.png) | [![Confirmação do total de R$ 120,70](docs/images/finalizacao.png)](docs/images/finalizacao.png) |

## Visão geral no celular

O painel reúne vendas, bonificações, notas e ticket médio por vendedor e período.

<p align="center">
  <img src="docs/images/visao-geral-mobile.png" width="320" alt="Visão geral no celular, com filtros de vendedor e período, indicadores e gráfico de vendas por dia">
  <br>
  <em>Captura da interface com dados fictícios.</em>
</p>

## Arquitetura

A interface usa React e TypeScript. O projeto usa a estrutura de rotas do Next.js com Vinext/Vite e APIs em Node.js. O navegador usa Service Worker, IndexedDB e localStorage. O servidor mantém backups em SQLite e integra os pedidos ao Sankhya.

```mermaid
flowchart TD
    SW[Service Worker] -->|Interface em cache| UI[PWA]
    ERP[Sankhya] -->|Dados da carteira| Carga[API de carga]
    Carga -->|Com conexão| UI
    UI <-->|Carga e rascunhos| IDB[(IndexedDB)]
    UI <-->|Diário local| LS[(localStorage)]
    UI -->|Reconexão e sessão válida| Backup[API de rascunhos]
    Backup --> DB[(SQLite)]
    UI -->|Confirmação online| Pedidos[API de pedidos]
    Pedidos -->|Validação e inclusão| ERP
    ERP -->|Número do pedido| Pedidos
```

### Onde conferir no código

- [Carga da carteira](app/api/sankhya/sync/route.ts) e [persistência no navegador](app/offline-store.ts).
- [Fila de backup](app/draft-backup-sync.ts), [comparação de revisões](app/draft-backup-model.ts) e [gravação em SQLite](db/drafts.ts).
- [Duplicação de pedidos](app/order-duplication.ts) e [validação e envio ao ERP](app/api/sankhya/orders/route.ts).

### O que persiste e o que sincroniza

- **Interface:** o Service Worker guarda recursos da aplicação e permite recuperar a página em cache. Não intercepta as rotas de API para reproduzir vendas depois.
- **Dados comerciais:** a carga é uma fotografia por vendedor no IndexedDB. Consultar offline não atualiza preços ou estoque. O primeiro acesso precisa de rede e os dados disponíveis dependem da última carga concluída.
- **Rascunhos:** o IndexedDB guarda a lista por vendedor e o histórico de revisões. O localStorage mantém uma cópia da lista e um diário por pedido com marcações de remoção. Limpar os dados do navegador pode apagar alterações ainda sem backup.
- **Reconexão:** com a aplicação aberta, sessão ativa e rascunhos prontos, a fila automática considera os rascunhos do vendedor da sessão e os antigos sem vendedor. Compara conteúdo, prioriza a revisão mais recente de cada identidade e tenta novamente após falhas temporárias com intervalos crescentes. Uma sessão expirada ou divergente interrompe a fila. O backup não é uma fila de vendas nem uma mesclagem automática entre aparelhos.

### Duplicar não é reenviar

**Duplicar pedido** cria outro rascunho, com identificador novo, preservando as quantidades. A cópia volta ao cabeçalho e descarta preços antigos, ajustes, promoções e lote. Se mudar o cliente, também limpa empresa e tabela. As condições precisam ser novamente determinadas.

**Repetir uma transmissão** é diferente. A interface desabilita a confirmação durante o envio, mas a rota de inclusão não apresenta uma chave persistente de idempotência. Se a resposta se perder após o ERP aceitar o pedido, confira o registro no ERP antes de tentar de novo. A deduplicação dos backups não protege essa operação.

## Preparação local

O projeto requer Node.js 22.13 ou superior e npm. Para os testes abaixo, use Node.js 24 com suporte nativo a TypeScript. Em uma cópia nova e isolada, instale as versões do `package-lock.json`:

```sh
npm ci --ignore-scripts
```

Para instalar sem acesso à rede, use `npm ci --offline --ignore-scripts` com o cache do npm completo. Os testes não precisam de credenciais, banco ou servidor.

### Configuração fictícia e execução da interface

O comando de desenvolvimento lê `.env.treinamento`. Exemplo ilustrativo para um ambiente isolado, com saída de rede bloqueada e um simulador local separado:

```dotenv
SANKHYA_OM_BASE_URL=http://127.0.0.1:9100/mge/
SANKHYA_ACCESS_USER=demo
SESSION_SECRET=
SANKHYA_ACCESS_PASSWORD=
```

Os campos sensíveis estão vazios de propósito. Preencha-os apenas no arquivo local, com valores descartáveis compatíveis com o simulador. Não versione esse arquivo. Para iniciar a interface:

```sh
npm run dev
```

Abra o endereço local indicado no terminal. O teste em memória não implementa um servidor de login ou carga; não há demonstração autenticada pronta nesse exemplo.

## Teste local sem venda

Na raiz do repositório, com as dependências disponíveis:

```sh
node --test tests/order-reconnection.test.mjs tests/order-item-pricing.test.mjs tests/order-duplication.test.mjs
```

O [teste de reconexão](tests/order-reconnection.test.mjs) usa os manipuladores de quantidade do pedido, o diário e a fila de backup. Simula perda de rede na primeira gravação, recusa 21 para um múltiplo de 10, aceita 20 e recria a fila na reconexão. Verifica que apenas a última revisão é salva com sucesso e que uma nova consulta da fila não repete o backup.

A API e o armazenamento do diário são simulados em memória. O teste não cobre o navegador, IndexedDB real, eventos de rede do aparelho, SQLite, login ou confirmação no ERP.
