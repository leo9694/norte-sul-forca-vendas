"use client";

import {
  ArrowLeft,
  ArrowRight,
  Barcode,
  Bell,
  Box,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Copy,
  ClipboardList,
  CloudCheck,
  CloudOff,
  Database,
  Download,
  FileText,
  Filter,
  Home,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  MoreVertical,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sprout,
  Target,
  Trash2,
  UserRound,
  UsersRound,
  Wifi,
  X,
} from "lucide-react";
import { FormEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate } from "motion/mini";
import { readDraftRecords, writeDraftRecord } from "./draft-journal";
import { createDraftBackupSync } from "./draft-backup-sync";
import { refreshDraftPrices } from "./draft-prices";
import { adjustedUnitPrice, applyPromotions, displayedAdjustment, itemAdjustment, manualAdjustmentFromDisplay, type Promotions } from './promotional-prices';
import { compareLotExpiry } from "./stock-lots";
import { ClientRegistrationForm } from "./client-registration-form";
import { RegistrationFeedbackPanel } from "./registration-feedback-panel";
import { ClientDetailsPanel } from "./client-details-panel";
import { DuplicateOrderPanel } from "./duplicate-order-panel";
import { OrderActionsMenu } from './order-actions-menu';
import { duplicatePricingKey } from "./order-duplication";
import { GoalsScreen } from './goals-screen';
import { activeSellers } from './goals-model';
import { draftBackupContent, draftBackupIdentity, groupDraftBackups } from './draft-backup-model';
import { canDownloadOrderBoleto, canDownloadOrderNfe, isOrderBilled, orderConferenceLabel } from './order-status';
import { loadedOrderCatalog } from './order-catalog';
import { parseOrderQuantity } from './order-quantity';
import { CatalogScreen } from './catalog-screen';
import { loadedOrderOptions } from './order-header-options';
import { APP_REFRESH_PARAM, checkForAppUpdate } from './app-refresh';
import { fetchOrderPdf, loadOrderPdfEngine, openOrderReportPreview, openPdfTab, orderDocumentInfo, orderReportDate, orderReportFilename, PdfModuleUnavailable, PDF_POPUP_ERROR } from './pdf-preview';
import {
  getOfflineDrafts,
  getOfflineDraftHistory,
  getLatestOfflineSnapshot,
  getOfflineSnapshot,
  OfflineSnapshot,
  saveOfflineDrafts,
  saveOfflineSnapshot,
} from "./offline-store";

const DELEGATED_ORDER_OFFLINE = "Você está offline. Para criar um pedido para outro vendedor, conecte-se à internet para consultar a carteira e as condições do cliente.";

type ApiRow = Record<string, string | number | null>;
type InvoiceTotals = { SALES_VALUE: number; BONUS_VALUE: number; ORDER_COUNT: number };
export type Partner = ApiRow & {
  CODPARC: number;
  NOMEPARC: string;
  CODTAB?: number | null;
  GRUPOICMS?: number | null;
};
type Product = ApiRow & {
  CODPROD: number;
  DESCRPROD: string;
  CODVOL: string;
  CODLOCAL: number;
  CONTROLE: string;
  DISPONIVEL: number;
  LOT_DISPONIVEL?: number;
  NUTAB: number;
  VLRVENDA: number;
  AGRUPMIN?: number | null;
  IMAGEM?: string | null;
  DESCRGRUPOPROD?: string;
  MARCA?: string;
};
type ProductLot = ApiRow & {
  REFERENCIA?: string | null;
  CODLOCAL: number;
  CONTROLE: string;
  DTFABRICACAO?: string | null;
  DTVAL?: string | null;
  ESTOQUE: number;
  RESERVADO: number;
  DISPONIVEL: number;
};
type ProductPurchase = { NUNOTA: number; NUMNOTA: number | null; CODTIPOPER: number; QUANTIDADE: number; DTNEG: string };
type CartItem = Product & { quantity: number; adjustmentPercent?: number; promotionId?: number; promotionalPrice?: number; promotionError?: string };
type PriceTable = { CODEMP?: number; CODTAB: number; NOMETAB: string };
type OrderPriceResult = { company: number; priceCode: number; priceName: string; rows: ApiRow[] };
type PreparedDuplicate = { draftId: string; sellerId: number; online: boolean; priceKey: string; promotions: Promotions };
type Negotiation = { CODTIPVENDA: number; DESCRTIPVENDA: string };
type OrderOperation = { CODTIPOPER: number; DESCROPER: string };
type OrderCompany = { CODEMP: number; NOMEFANTASIA: string; GRUPOICMS?: number | null; CODTAB?: number | null };
type ProductGroup = {
  CODGRUPOPROD: number;
  DESCRGRUPOPROD: string;
  CODGRUPAI?: number | null;
  GRAU?: number;
  ANALITICO?: string;
  ELEGIVEL?: number;
};
type ProductBrand = { MARCA: string };
type OrderPhase = "header" | "products" | "review";
type AppScreen = "home" | "general-sales" | "orders" | "new" | "clients" | "goals" | "catalog" | "communication" | "more";
type AppHistoryView = AppScreen | "client-picker" | "logout";
type AppHistoryState = {
  norteSulVendas: true;
  view: AppHistoryView;
  baseScreen?: Exclude<AppScreen, "new">;
  phase?: OrderPhase;
  dialog?: "send" | "groups" | "brand" | "dashboard-detail";
  conversationId?: string;
};
export type OrderDraft = {
  id: string;
  backupId?: string;
  updatedAt: number;
  sellerId?: number;
  sellerName?: string;
  phase: OrderPhase;
  partner: Partner;
  companyCode?: number;
  operation?: number;
  priceCode: number;
  priceName: string;
  negotiation: number;
  negotiationName: string;
  observation: string;
  cart: CartItem[];
};

type DraftBackup = {
  draft_id: string;
  seller_id: number;
  seller_name: string;
  partner_id: number;
  partner_name: string;
  item_count: number;
  total_units: number;
  updated_at: number;
  backed_up_at: number;
  draft: OrderDraft;
};

type ChatConversation = {
  id: string;
  other_user_id: number;
  other_user_name: string;
  updated_at: number;
  last_message?: string | null;
  last_message_at?: number | null;
  unread_count?: number;
};
type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_user_id: number;
  sender_name: string;
  body: string;
  created_at: number;
  read_at?: number | null;
};
type SankhyaChatUser = {
  CODUSU: number;
  NOME: string;
  LOGIN: string;
  CODVEND?: number | null;
};

type DashboardData = {
  summary: InvoiceTotals & {
    AVG_TICKET: number;
    CLIENT_COUNT: number;
  };
  dailySales: Array<{ SALE_DATE: string; SALES_VALUE: number; ORDER_COUNT: number }>;
  topProducts: Array<{ CODPROD: number; DESCRPROD: string; QUANTITY: number; SALES_VALUE: number }>;
  topClients: Array<{ CODPARC: number; NOMEPARC: string; SALES_VALUE: number; ORDER_COUNT: number }>;
  clientPortfolio: {
    NEW_CLIENTS: number;
    RECURRING_CLIENTS: number;
    REACTIVATED_CLIENTS: number;
    INACTIVE_30: number;
    INACTIVE_60: number;
    INACTIVE_90: number;
  };
  salesByGroup: Array<{ CODGRUPOPROD: number; DESCRGRUPOPROD: string; SALES_VALUE: number }>;
};
type DashboardDetailType = "day" | "products" | "groupProducts" | "clients" | "newClients" | "recurringClients" | "reactivatedClients" | "inactiveClients";
type DashboardDetailSelection = { type: DashboardDetailType; date?: string; groupId?: number; groupName?: string };
type DashboardSeller = { CODVEND: number; APELIDO: string; ATIVO?: string };
type GeneralSalesCompany = { CODEMP: number; NOMEFANTASIA: string };
type GeneralSalesData = {
  summary: {
    SALES_VALUE: number;
    BONUS_VALUE: number;
    ORDER_COUNT: number;
    AVG_TICKET: number;
    CLIENT_COUNT: number;
    SELLER_COUNT: number;
    OPEN_ORDER_COUNT: number;
    OPEN_VALUE: number;
  };
  companies: Array<GeneralSalesCompany & {
    SALES_VALUE: number;
    ORDER_COUNT: number;
    AVG_TICKET: number;
    CLIENT_COUNT: number;
    SELLER_COUNT: number;
    OPEN_ORDER_COUNT: number;
    OPEN_VALUE: number;
  }>;
  sellers: Array<{ CODVEND: number; APELIDO: string; SALES_VALUE: number; ORDER_COUNT: number; CLIENT_COUNT: number; AVG_TICKET: number }>;
  groups: Array<{ CODGRUPOPROD: number; DESCRGRUPOPROD: string; SALES_VALUE: number; QUANTITY: number }>;
  monthly: Array<{ SALE_MONTH: string; SALES_VALUE: number; ORDER_COUNT: number }>;
};
const dashboardDetailKinds: Record<DashboardDetailType, string> = {
  day: "dashboardDay",
  products: "dashboardProducts",
  groupProducts: "dashboardGroupProducts",
  clients: "dashboardClients",
  newClients: "dashboardNewClients",
  recurringClients: "dashboardRecurringClients",
  reactivatedClients: "dashboardReactivatedClients",
  inactiveClients: "dashboardInactiveClients",
};

const OFFLINE_SESSION_KEY = "norte-sul-vendas:offline-session-enabled";
const PRODUCT_PAGE_SIZE = 15;

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};
type Client = ApiRow & {
  CODPARC: number;
  NOMEPARC: string;
  CGCCPF?: string;
  TELEFONE?: string;
  EMAIL?: string;
  CODTAB?: number | null;
  GRUPOICMS?: number | null;
};

const money = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const cartItemTotal = (item: CartItem) => adjustedUnitPrice(item) * item.quantity;
const cartTotal = (cart: CartItem[]) => cart.reduce((sum, item) => sum + cartItemTotal(item), 0);

function OrderQuantityField({ name, quantity, onCommit }: { name: string; quantity: number; onCommit: (value: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const canceled = useRef(false);
  return <input type="text" className="order-quantity-input" inputMode="decimal" aria-label={`Quantidade de ${name}`}
    value={typed ?? String(quantity).replace(".", ",")} onFocus={event => event.currentTarget.select()}
    onChange={event => setTyped(event.currentTarget.value)}
    onBlur={() => {
      if (!canceled.current && typed?.trim()) onCommit(typed);
      canceled.current = false;
      setTyped(null);
    }}
    onKeyDown={event => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      canceled.current = event.key === "Escape";
      event.currentTarget.blur();
    }} />;
}

function OrderAdjustmentField({ item, onEdit, review = false }: { item: CartItem; onEdit: (value: string) => void; review?: boolean }) {
  const shown = displayedAdjustment(item);
  return <label className={`item-adjustment${review ? ' review-adjustment' : ''}`}>
    {!review && <span>− Desc. / + Acrésc.</span>}
    <input key={shown} type="text" inputMode="decimal" defaultValue={shown}
      title="Percentual total sobre o preço de tabela. Negativo: desconto; positivo: acréscimo."
      aria-label={`Desconto ou acréscimo percentual de ${item.DESCRPROD}`}
      onBlur={event => {
        const value = event.currentTarget.value;
        event.currentTarget.value = shown;
        if (value !== shown) onEdit(value);
      }} />
    <b>%</b>
  </label>;
}

const compactMoney = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 }).format(value);

const inputDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const daysAgo = (days: number) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return inputDate(date);
};

const currentMonthStart = () => {
  const today = new Date();
  return inputDate(new Date(today.getFullYear(), today.getMonth(), 1));
};

const displayPeriodDate = (value: string) => value.split("-").reverse().join("/");

const orderPeriodDate = (order: ApiRow) => isOrderBilled(order) ? order.DTFAT : order.DTNEG;

const filterOrdersByPeriod = (rows: ApiRow[], dateFrom: string, dateTo: string) =>
  rows.filter((order) => {
    const raw = String(orderPeriodDate(order) ?? "");
    const date = /^\d{8}/.test(raw)
      ? `${raw.slice(4, 8)}-${raw.slice(2, 4)}-${raw.slice(0, 2)}`
      : raw.slice(0, 10);
    return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });

const reportColors = ["#087a4d", "#23a46d", "#6abc8d", "#d7b348", "#e17b45", "#4c84b8", "#8c6bb1", "#69766f"];

function salesGroupPie(groups: DashboardData["salesByGroup"]) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 720;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const values = groups.map((item) => Math.max(0, Number(item.SALES_VALUE)));
  const total = values.reduce((sum, value) => sum + value, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!total) {
    context.fillStyle = "#e8efeb";
    context.beginPath();
    context.arc(360, 360, 290, 0, Math.PI * 2);
    context.fill();
  } else {
    let angle = -Math.PI / 2;
    values.forEach((value, index) => {
      const next = angle + (value / total) * Math.PI * 2;
      context.fillStyle = reportColors[index % reportColors.length];
      context.beginPath();
      context.moveTo(360, 360);
      context.arc(360, 360, 290, angle, next);
      context.closePath();
      context.fill();
      angle = next;
    });
  }
  context.fillStyle = "white";
  context.beginPath();
  context.arc(360, 360, 135, 0, Math.PI * 2);
  context.fill();
  return canvas.toDataURL("image/png");
}

async function imageDataUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) return "";
  const blob = await response.blob();
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(blob);
  });
}

async function buildOrderReportPdf(draft: OrderDraft, sellerName: string, withReference = false) {
  const { jsPDF } = await loadOrderPdfEngine();
  const pdf = new jsPDF({ unit: "mm", format: "letter", orientation: "portrait" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const width = pageWidth - margin * 2;
  const black = [0, 0, 0] as const;
  const total = cartTotal(draft.cart);
  const reportTitle = withReference ? "Pedido com Código de barras" : "Pedido de venda";
  pdf.setProperties({ title: reportTitle, subject: `Pedido de ${draft.partner.NOMEPARC}` });
  let y = 15;

  const pageHeader = (continuation = false) => {
    if (continuation) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...black);
      pdf.text("ITENS DO PEDIDO", margin, 18);
      y = 24;
      return;
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.setTextColor(...black);
    pdf.text("N O R T E   S U L   S E M E N T E S   L T D A", pageWidth / 2, 14, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.8);
    pdf.text("Endereço: MARAJA, PLANALTO, -- - JACIARA - MT - N: 843", margin + 10, 25);
    pdf.setFont("helvetica", "bold");
    pdf.text("CNPJ:", margin + 10, 29.2);
    pdf.setFont("helvetica", "normal");
    pdf.text("05961048000180", margin + 19, 29.2);
    pdf.setFont("helvetica", "bold");
    pdf.text("Insc. Estad.:", margin + 59, 29.2);
    pdf.setFont("helvetica", "normal");
    pdf.text("132376237", margin + 77, 29.2);
    y = 41;
  };
  const addPage = () => {
    pdf.addPage();
    pageHeader(true);
  };
  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 14) addPage();
  };
  const section = (title: string) => {
    ensureSpace(12);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.setTextColor(...black);
    pdf.text(title, pageWidth / 2, y, { align: "center" });
    y += 12;
  };
  const labelValue = (label: string, value: string, x: number, rowY: number) => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    pdf.setTextColor(...black);
    pdf.text(`${label}:`, x, rowY);
    pdf.setFont("helvetica", "normal");
    pdf.text(value || "--", x + pdf.getTextWidth(`${label}: `), rowY);
  };
  const cell = (x: number, cellY: number, cellWidth: number, cellHeight: number, value: string | string[], align: "left" | "right" | "center" = "left", bold = false) => {
    pdf.setDrawColor(...black);
    pdf.roundedRect(x, cellY, cellWidth, cellHeight, 0.8, 0.8, "S");
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(6.5);
    pdf.setTextColor(...black);
    pdf.text(value, align === "left" ? x + 2 : align === "right" ? x + cellWidth - 2 : x + cellWidth / 2, cellY + 5.2, { align });
  };

  pageHeader();
  section("D A D O S   D O   C L I E N T E");
  labelValue("Cliente", draft.partner.NOMEPARC, margin + 10, y);
  y += 5;
  labelValue("Raz. Social", String(draft.partner.RAZAOSOCIAL || draft.partner.NOMEPARC), margin + 10, y);
  y += 5;
  const address = [draft.partner.ENDERECO, draft.partner.NUMEND, draft.partner.COMPLEMENTO, draft.partner.BAIRRO, draft.partner.NOMECID, draft.partner.UF]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(", ");
  labelValue("Endereço", address, margin + 10, y);
  y += 5;
  labelValue("CEP", String(draft.partner.CEP || "--"), margin + 10, y);
  labelValue("Fone", String(draft.partner.TELEFONE || "--"), margin + 52, y);
  labelValue("Email", String(draft.partner.EMAIL || "--"), margin + 93, y);
  y += 5;
  labelValue("Cod. Parc.", String(draft.partner.CODPARC), margin + 10, y);
  labelValue("CNPJ", String(draft.partner.CGCCPF || "--"), margin + 52, y);
  labelValue("Insc. Estad.", String(draft.partner.INSCESTAD || "--"), margin + 101, y);
  y += 22;

  section("I N F O R M A Ç Õ E S   D A   N E G O C I A Ç Ã O");
  const dateBoxX = pageWidth - margin - 72;
  cell(dateBoxX, y, 29, 10, "Data de negociação", "center", true);
  cell(dateBoxX + 29, y, 43, 10, orderReportDate(draft.updatedAt) || "--", "center");
  y += 22;

  const headers = withReference
    ? ["Cód.", "Descrição", "Código de barras", "Un.", "Qtd", "Vlr Unit", "Impostos", "Valor Total"]
    : ["Cód.", "Descrição", "Un.", "Qtd", "Vlr Unit", "Impostos", "Valor Total"];
  const columns = withReference
    ? [16, 53, 22, 13, 13, 25, 25, 28]
    : [16, 75, 13, 13, 25, 25, 28];
  const drawTableHeader = () => {
    ensureSpace(10);
    let x = margin;
    headers.forEach((header, index) => {
      cell(x, y, columns[index], 8, header, "center", true);
      x += columns[index];
    });
    y += 9;
  };
  drawTableHeader();
  draft.cart.forEach((item, index) => {
    const description = pdf.splitTextToSize(item.DESCRPROD, columns[1] - 6) as string[];
    const reference = withReference
      ? pdf.splitTextToSize(String(item.REFERENCIA || "--"), columns[2] - 4) as string[]
      : [];
    const height = Math.max(8, Math.max(description.length, reference.length) * 3.5 + 3);
    if (y + height > pageHeight - 14) {
      addPage();
      drawTableHeader();
    }
    const values = withReference
      ? [String(item.CODPROD), description, reference, item.CODVOL, item.quantity.toLocaleString("pt-BR"), money(adjustedUnitPrice(item)), "R$ 0,00", money(cartItemTotal(item))]
      : [String(item.CODPROD), description, item.CODVOL, item.quantity.toLocaleString("pt-BR"), money(adjustedUnitPrice(item)), "R$ 0,00", money(cartItemTotal(item))];
    let x = margin;
    values.forEach((value, valueIndex) => {
      const quantityIndex = withReference ? 4 : 3;
      cell(x, y, columns[valueIndex], height, value as string | string[], valueIndex >= quantityIndex ? "right" : valueIndex === 1 ? "left" : "center");
      x += columns[valueIndex];
    });
    y += height;
  });
  y += 8;
  ensureSpace(45);
  const paymentWidth = 80;
  const detailsHeight = 44;
  pdf.setDrawColor(...black);
  pdf.roundedRect(margin, y, paymentWidth, detailsHeight, .8, .8, "S");
  labelValue("Cond. de pagamento", draft.negotiationName || "--", margin + 2, y + 6);
  labelValue("Vendedor", sellerName || "--", margin + 2, y + 16);
  labelValue("OBS", draft.observation || "--", margin + 2, y + 26);
  const summaryX = pageWidth - margin - 72;
  cell(summaryX, y, 38, 9, "Total de Mercadorias", "left", true);
  cell(summaryX + 38, y, 34, 9, money(total), "right");
  cell(summaryX, y + 9, 38, 9, "Total de imposto", "left", true);
  cell(summaryX + 38, y + 9, 34, 9, "R$ 0,00", "right");
  cell(summaryX, y + 18, 38, 9, "Total", "left", true);
  cell(summaryX + 38, y + 18, 34, 9, money(total), "right");

  return pdf.output("blob");
}

async function buildSalesReportPdf(input: {
  dashboard: DashboardData;
  sellerName: string;
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
  products: ApiRow[];
  clients: ApiRow[];
}) {
  const { jsPDF } = await import("jspdf");
  const { dashboard, sellerName, periodLabel, products, clients } = input;
  const document = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const green = [7, 122, 77] as const;
  const darkGreen = [8, 74, 49] as const;
  const ink = [26, 42, 34] as const;
  const muted = [103, 119, 110] as const;
  const line = [221, 231, 225] as const;
  const soft = [237, 248, 242] as const;
  let y = 14;

  const pageHeader = () => {
    document.setFont("helvetica", "bold");
    document.setFontSize(8);
    document.setTextColor(...green);
    document.text("NORTE SUL SEMENTES - FORCA DE VENDAS", margin, 11);
    document.setDrawColor(...line);
    document.line(margin, 14, pageWidth - margin, 14);
    y = 20;
  };
  const newPage = () => {
    document.addPage();
    pageHeader();
  };
  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 16) newPage();
  };
  const sectionTitle = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 18 : 13);
    document.setFont("helvetica", "bold");
    document.setFontSize(12);
    document.setTextColor(...ink);
    document.text(title, margin, y);
    y += 5;
    if (subtitle) {
      document.setFont("helvetica", "normal");
      document.setFontSize(7.5);
      document.setTextColor(...muted);
      document.text(subtitle, margin, y);
      y += 5;
    }
    document.setDrawColor(...line);
    document.line(margin, y, pageWidth - margin, y);
    y += 7;
  };
  const table = (title: string, headers: string[], widths: number[], rows: Array<Array<string | number>>) => {
    sectionTitle(title, `${rows.length} registros ordenados por valor faturado.`);
    const drawHeader = () => {
      ensureSpace(10);
      document.setFillColor(...darkGreen);
      document.roundedRect(margin, y, contentWidth, 8, 2, 2, "F");
      document.setFont("helvetica", "bold");
      document.setFontSize(7);
      document.setTextColor(255, 255, 255);
      let x = margin + 3;
      headers.forEach((header, index) => {
        document.text(header, index === headers.length - 1 ? x + widths[index] - 3 : x, y + 5.2, { align: index === headers.length - 1 ? "right" : "left" });
        x += widths[index];
      });
      y += 9;
    };
    drawHeader();
    rows.forEach((row, rowIndex) => {
      const wrapped = row.map((cell, index) => document.splitTextToSize(String(cell), Math.max(8, widths[index] - 6)) as string[]);
      const rowHeight = Math.max(8, Math.max(...wrapped.map((lines) => lines.length)) * 3.6 + 3);
      if (y + rowHeight > pageHeight - 16) {
        newPage();
        drawHeader();
      }
      if (rowIndex % 2 === 0) {
        document.setFillColor(247, 250, 248);
        document.rect(margin, y, contentWidth, rowHeight, "F");
      }
      document.setFont("helvetica", "normal");
      document.setFontSize(7.2);
      document.setTextColor(...ink);
      let x = margin + 3;
      wrapped.forEach((cellLines, index) => {
        document.text(cellLines, index === wrapped.length - 1 ? x + widths[index] - 3 : x, y + 5, { align: index === wrapped.length - 1 ? "right" : "left" });
        x += widths[index];
      });
      document.setDrawColor(...line);
      document.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
      y += rowHeight;
    });
    y += 7;
  };

  document.setFillColor(...darkGreen);
  document.rect(0, 0, pageWidth, 54, "F");
  const logo = await imageDataUrl("/brand-logo.png").catch(() => "");
  if (logo) document.addImage(logo, "PNG", margin, 10, 28, 28, undefined, "FAST");
  document.setFont("helvetica", "bold");
  document.setFontSize(20);
  document.setTextColor(255, 255, 255);
  document.text("Relatorio de vendas", logo ? 48 : margin, 20);
  document.setFontSize(10);
  document.setFont("helvetica", "normal");
  document.text(`Vendedor: ${sellerName}`, logo ? 48 : margin, 28);
  document.text(`Periodo: ${periodLabel}`, logo ? 48 : margin, 34);
  document.setFontSize(7.5);
  document.setTextColor(200, 231, 216);
  document.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, logo ? 48 : margin, 41);
  y = 64;

  const cards = [
    ["Faturamento", money(Number(dashboard.summary.SALES_VALUE))],
    ["Pedidos faturados", Number(dashboard.summary.ORDER_COUNT).toLocaleString("pt-BR")],
    ["Ticket medio", money(Number(dashboard.summary.AVG_TICKET))],
    ["Clientes atendidos", Number(dashboard.summary.CLIENT_COUNT).toLocaleString("pt-BR")],
  ];
  const cardGap = 3;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  cards.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + cardGap);
    document.setFillColor(...soft);
    document.roundedRect(x, y, cardWidth, 22, 3, 3, "F");
    document.setFont("helvetica", "normal");
    document.setFontSize(6.5);
    document.setTextColor(...muted);
    document.text(label, x + 4, y + 7);
    document.setFont("helvetica", "bold");
    document.setFontSize(index === 0 || index === 2 ? 10 : 13);
    document.setTextColor(...green);
    document.text(value, x + 4, y + 16);
  });
  y += 33;

  sectionTitle("Participacao por grupo de produto", "Distribuicao do valor faturado entre os grupos vendidos.");
  const pieGroups = dashboard.salesByGroup.slice(0, 7);
  const otherValue = dashboard.salesByGroup.slice(7).reduce((sum, item) => sum + Number(item.SALES_VALUE), 0);
  const chartGroups = otherValue > 0
    ? [...pieGroups, { CODGRUPOPROD: -1, DESCRGRUPOPROD: "OUTROS", SALES_VALUE: otherValue }]
    : pieGroups;
  const pie = salesGroupPie(chartGroups);
  if (pie) document.addImage(pie, "PNG", margin + 3, y, 55, 55, undefined, "FAST");
  const groupTotal = dashboard.salesByGroup.reduce((sum, item) => sum + Number(item.SALES_VALUE), 0);
  chartGroups.forEach((group, index) => {
    const legendY = y + 4 + index * 6.3;
    document.setFillColor(reportColors[index % reportColors.length]);
    document.circle(margin + 66, legendY - 1, 1.7, "F");
    document.setFont("helvetica", "bold");
    document.setFontSize(7);
    document.setTextColor(...ink);
    document.text(String(group.DESCRGRUPOPROD).slice(0, 30), margin + 70, legendY);
    const share = groupTotal ? (Number(group.SALES_VALUE) / groupTotal) * 100 : 0;
    document.setFont("helvetica", "normal");
    document.setTextColor(...muted);
    document.text(`${share.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%  ${money(Number(group.SALES_VALUE))}`, pageWidth - margin, legendY, { align: "right" });
  });
  y += 63;

  table(
    "Vendas por grupo de produto",
    ["Grupo", "Participacao", "Valor faturado"],
    [94, 38, 50],
    dashboard.salesByGroup.map((group) => [
      String(group.DESCRGRUPOPROD),
      `${(groupTotal ? Number(group.SALES_VALUE) / groupTotal * 100 : 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
      money(Number(group.SALES_VALUE)),
    ]),
  );

  table(
    "Evolucao diaria das vendas",
    ["Data", "Pedidos", "Valor faturado"],
    [78, 54, 50],
    dashboard.dailySales.map((day) => [
      day.SALE_DATE,
      Number(day.ORDER_COUNT).toLocaleString("pt-BR"),
      money(Number(day.SALES_VALUE)),
    ]),
  );

  table(
    "Top 10 produtos mais vendidos",
    ["Produto", "Quantidade", "Valor faturado"],
    [104, 28, 50],
    products
      .slice()
      .sort((left, right) => Number(right.SALES_VALUE) - Number(left.SALES_VALUE))
      .slice(0, 10)
      .map((product) => [
        `${product.ENTITY_ID ?? product.CODPROD} - ${product.ENTITY_NAME ?? product.DESCRPROD}`,
        Number(product.QUANTITY || 0).toLocaleString("pt-BR"),
        money(Number(product.SALES_VALUE || 0)),
      ]),
  );

  table(
    "Clientes do periodo",
    ["Cliente", "Pedidos", "Valor faturado"],
    [104, 28, 50],
    clients
      .slice()
      .sort((left, right) => Number(right.SALES_VALUE) - Number(left.SALES_VALUE))
      .map((client) => [
        `${client.ENTITY_ID ?? client.CODPARC} - ${client.ENTITY_NAME ?? client.NOMEPARC}`,
        Number(client.ORDER_COUNT || 0).toLocaleString("pt-BR"),
        money(Number(client.SALES_VALUE || 0)),
      ]),
  );

  sectionTitle("Relacionamento comercial", "Resumo da carteira no periodo selecionado.");
  const portfolioRows = [
    ["Clientes novos", dashboard.clientPortfolio.NEW_CLIENTS],
    ["Clientes recorrentes", dashboard.clientPortfolio.RECURRING_CLIENTS],
    ["Clientes reativados", dashboard.clientPortfolio.REACTIVATED_CLIENTS],
    ["Sem comprar ha 30 dias", dashboard.clientPortfolio.INACTIVE_30],
    ["Sem comprar ha 60 dias", dashboard.clientPortfolio.INACTIVE_60],
    ["Sem comprar ha 90 dias", dashboard.clientPortfolio.INACTIVE_90],
  ];
  portfolioRows.forEach(([label, value], index) => {
    ensureSpace(10);
    const x = index % 2 === 0 ? margin : margin + contentWidth / 2 + 2;
    if (index % 2 === 0 && index > 0) y += 12;
    document.setFillColor(247, 250, 248);
    document.roundedRect(x, y, contentWidth / 2 - 2, 10, 2, 2, "F");
    document.setFont("helvetica", "normal");
    document.setFontSize(7.5);
    document.setTextColor(...muted);
    document.text(String(label), x + 4, y + 6.3);
    document.setFont("helvetica", "bold");
    document.setFontSize(10);
    document.setTextColor(...green);
    document.text(Number(value).toLocaleString("pt-BR"), x + contentWidth / 2 - 7, y + 6.5, { align: "right" });
  });

  const pageCount = document.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page);
    document.setDrawColor(...line);
    document.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    document.setFont("helvetica", "normal");
    document.setFontSize(7);
    document.setTextColor(...muted);
    document.text("Norte Sul Sementes - Relatorio comercial", margin, pageHeight - 6);
    document.text(`Pagina ${page} de ${pageCount}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }

  return document.output("blob");
}

type DashboardPanelReport = "evolution" | "products" | "groups" | "clients" | "portfolio";

async function buildDashboardPanelReportPdf(input: {
  kind: DashboardPanelReport;
  dashboard: DashboardData;
  sellerName: string;
  periodLabel: string;
  dateFrom: string;
  dateTo: string;
  rows?: ApiRow[];
  portfolioRows?: Array<{ segment: string; rows: ApiRow[] }>;
}) {
  const { jsPDF } = await import("jspdf");
  const { kind, dashboard, sellerName, periodLabel } = input;
  const titles: Record<DashboardPanelReport, string> = {
    evolution: "Evolucao das vendas",
    products: "Mix de vendas",
    groups: "Vendas por grupo de produto",
    clients: "Relacionamento com clientes",
    portfolio: "Carteira de clientes",
  };
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const green = [7, 122, 77] as const;
  const darkGreen = [8, 74, 49] as const;
  const ink = [26, 42, 34] as const;
  const muted = [103, 119, 110] as const;
  const line = [221, 231, 225] as const;
  let y = 62;

  const drawPageHeading = (firstPage = false) => {
    if (!firstPage) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(...green);
      pdf.text(`NORTE SUL SEMENTES - ${titles[kind].toUpperCase()}`, margin, 11);
      pdf.setDrawColor(...line);
      pdf.line(margin, 14, pageWidth - margin, 14);
      y = 21;
    }
  };
  const addPage = () => {
    pdf.addPage();
    drawPageHeading();
  };
  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 16) addPage();
  };
  const section = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 18 : 13);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.setTextColor(...ink);
    pdf.text(title, margin, y);
    y += 5;
    if (subtitle) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(...muted);
      pdf.text(subtitle, margin, y);
      y += 5;
    }
    pdf.setDrawColor(...line);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 7;
  };
  const drawTable = (headers: string[], widths: number[], rows: Array<Array<string | number>>) => {
    const header = () => {
      ensureSpace(10);
      pdf.setFillColor(...darkGreen);
      pdf.roundedRect(margin, y, contentWidth, 8, 2, 2, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(255, 255, 255);
      let x = margin + 3;
      headers.forEach((label, index) => {
        pdf.text(label, index === headers.length - 1 ? x + widths[index] - 3 : x, y + 5.2, { align: index === headers.length - 1 ? "right" : "left" });
        x += widths[index];
      });
      y += 9;
    };
    header();
    rows.forEach((row, rowIndex) => {
      const wrapped = row.map((cell, index) => pdf.splitTextToSize(String(cell), Math.max(8, widths[index] - 6)) as string[]);
      const height = Math.max(8, Math.max(...wrapped.map((value) => value.length)) * 3.6 + 3);
      if (y + height > pageHeight - 16) {
        addPage();
        header();
      }
      if (rowIndex % 2 === 0) {
        pdf.setFillColor(247, 250, 248);
        pdf.rect(margin, y, contentWidth, height, "F");
      }
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.2);
      pdf.setTextColor(...ink);
      let x = margin + 3;
      wrapped.forEach((cell, index) => {
        pdf.text(cell, index === wrapped.length - 1 ? x + widths[index] - 3 : x, y + 5, { align: index === wrapped.length - 1 ? "right" : "left" });
        x += widths[index];
      });
      pdf.setDrawColor(...line);
      pdf.line(margin, y + height, pageWidth - margin, y + height);
      y += height;
    });
    y += 7;
  };
  const metricCards = (cards: Array<[string, string]>) => {
    const gap = 4;
    const width = (contentWidth - gap * (cards.length - 1)) / cards.length;
    cards.forEach(([label, value], index) => {
      const x = margin + index * (width + gap);
      pdf.setFillColor(237, 248, 242);
      pdf.roundedRect(x, y, width, 21, 3, 3, "F");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(6.5);
      pdf.setTextColor(...muted);
      pdf.text(label, x + 4, y + 7);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(value.length > 17 ? 9 : 12);
      pdf.setTextColor(...green);
      pdf.text(value, x + 4, y + 15.5);
    });
    y += 31;
  };

  pdf.setFillColor(...darkGreen);
  pdf.rect(0, 0, pageWidth, 50, "F");
  const logo = await imageDataUrl("/brand-logo.png").catch(() => "");
  if (logo) pdf.addImage(logo, "PNG", margin, 9, 25, 25, undefined, "FAST");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(19);
  pdf.setTextColor(255, 255, 255);
  pdf.text(titles[kind], logo ? 45 : margin, 19);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(`Vendedor: ${sellerName}`, logo ? 45 : margin, 27);
  pdf.text(`Periodo: ${periodLabel}`, logo ? 45 : margin, 33);
  pdf.setFontSize(7);
  pdf.setTextColor(200, 231, 216);
  pdf.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, logo ? 45 : margin, 40);

  if (kind === "evolution") {
    metricCards([
      ["Faturamento", money(Number(dashboard.summary.SALES_VALUE))],
      ["Pedidos", Number(dashboard.summary.ORDER_COUNT).toLocaleString("pt-BR")],
      ["Dias com vendas", dashboard.dailySales.length.toLocaleString("pt-BR")],
    ]);
    section("Grafico vertical por dia", "Cada linha apresenta a data, os pedidos e o valor faturado sem abreviacoes.");
    const max = Math.max(...dashboard.dailySales.map((item) => Number(item.SALES_VALUE)), 1);
    dashboard.dailySales.forEach((day) => {
      ensureSpace(13);
      const barX = margin + 31;
      const barWidth = 91;
      const valueWidth = Math.max(2, Number(day.SALES_VALUE) / max * barWidth);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      pdf.setTextColor(...ink);
      pdf.text(day.SALE_DATE, margin, y + 4.3);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(6.2);
      pdf.setTextColor(...muted);
      pdf.text(`${Number(day.ORDER_COUNT).toLocaleString("pt-BR")} ${Number(day.ORDER_COUNT) === 1 ? "pedido" : "pedidos"}`, margin, y + 8.2);
      pdf.setFillColor(232, 239, 235);
      pdf.roundedRect(barX, y + 1.5, barWidth, 7, 2, 2, "F");
      pdf.setFillColor(...green);
      pdf.roundedRect(barX, y + 1.5, valueWidth, 7, 2, 2, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      pdf.setTextColor(...green);
      pdf.text(money(Number(day.SALES_VALUE)), pageWidth - margin, y + 5.8, { align: "right" });
      pdf.setDrawColor(...line);
      pdf.line(margin, y + 11, pageWidth - margin, y + 11);
      y += 12.5;
    });
    y += 5;
  }

  if (kind === "products") {
    const products = (input.rows ?? []).slice().sort((left, right) => Number(right.SALES_VALUE) - Number(left.SALES_VALUE));
    metricCards([
      ["Produtos vendidos", products.length.toLocaleString("pt-BR")],
      ["Unidades vendidas", products.reduce((sum, item) => sum + Number(item.QUANTITY || 0), 0).toLocaleString("pt-BR")],
      ["Valor total", money(products.reduce((sum, item) => sum + Number(item.SALES_VALUE || 0), 0))],
    ]);
    section("Lista completa de produtos vendidos", "Todos os produtos ordenados pelo valor faturado.");
    drawTable(["Produto", "Quantidade", "Valor faturado"], [104, 28, 50], products.map((product) => [`${product.ENTITY_ID ?? product.CODPROD} - ${product.ENTITY_NAME ?? product.DESCRPROD}`, Number(product.QUANTITY || 0).toLocaleString("pt-BR"), money(Number(product.SALES_VALUE || 0))]));
  }

  if (kind === "groups") {
    const groups = dashboard.salesByGroup.slice().sort((left, right) => Number(right.SALES_VALUE) - Number(left.SALES_VALUE));
    const total = groups.reduce((sum, item) => sum + Number(item.SALES_VALUE), 0);
    metricCards([
      ["Faturamento", money(total)],
      ["Grupos vendidos", groups.length.toLocaleString("pt-BR")],
      ["Maior grupo", groups[0]?.DESCRGRUPOPROD || "Sem vendas"],
    ]);
    section("Participacao por grupo", "Distribuicao percentual do faturamento.");
    const firstGroups = groups.slice(0, 7);
    const other = groups.slice(7).reduce((sum, item) => sum + Number(item.SALES_VALUE), 0);
    const chartGroups = other > 0 ? [...firstGroups, { CODGRUPOPROD: -1, DESCRGRUPOPROD: "OUTROS", SALES_VALUE: other }] : firstGroups;
    const pie = salesGroupPie(chartGroups);
    if (pie) pdf.addImage(pie, "PNG", margin + 4, y, 54, 54, undefined, "FAST");
    chartGroups.forEach((group, index) => {
      const legendY = y + 4 + index * 6.2;
      pdf.setFillColor(reportColors[index % reportColors.length]);
      pdf.circle(margin + 66, legendY - 1, 1.7, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...ink);
      pdf.text(String(group.DESCRGRUPOPROD).slice(0, 27), margin + 70, legendY);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(...muted);
      pdf.text(`${(total ? Number(group.SALES_VALUE) / total * 100 : 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`, pageWidth - margin, legendY, { align: "right" });
    });
    y += 62;
    drawTable(["Grupo", "Participacao", "Valor faturado"], [94, 38, 50], groups.map((group) => [group.DESCRGRUPOPROD, `${(total ? Number(group.SALES_VALUE) / total * 100 : 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`, money(Number(group.SALES_VALUE))]));
  }

  if (kind === "clients") {
    const clients = (input.rows ?? []).slice().sort((left, right) => Number(right.SALES_VALUE) - Number(left.SALES_VALUE));
    metricCards([
      ["Clientes atendidos", clients.length.toLocaleString("pt-BR")],
      ["Pedidos", clients.reduce((sum, item) => sum + Number(item.ORDER_COUNT || 0), 0).toLocaleString("pt-BR")],
      ["Valor faturado", money(clients.reduce((sum, item) => sum + Number(item.SALES_VALUE || 0), 0))],
    ]);
    section("Clientes do periodo", "Relacionamento ordenado pelo valor faturado.");
    drawTable(["Cliente", "Pedidos", "Valor faturado"], [104, 28, 50], clients.map((client) => [`${client.ENTITY_ID ?? client.CODPARC} - ${client.ENTITY_NAME ?? client.NOMEPARC}`, Number(client.ORDER_COUNT || 0).toLocaleString("pt-BR"), money(Number(client.SALES_VALUE || 0))]));
  }

  if (kind === "portfolio") {
    metricCards([
      ["Novos", Number(dashboard.clientPortfolio.NEW_CLIENTS).toLocaleString("pt-BR")],
      ["Recorrentes", Number(dashboard.clientPortfolio.RECURRING_CLIENTS).toLocaleString("pt-BR")],
      ["Reativados", Number(dashboard.clientPortfolio.REACTIVATED_CLIENTS).toLocaleString("pt-BR")],
      ["Atencao 30+", Number(dashboard.clientPortfolio.INACTIVE_30).toLocaleString("pt-BR")],
    ]);
    const portfolioRows = input.portfolioRows ?? [];
    if (!portfolioRows.some((segment) => segment.rows.length)) {
      section("Resumo da carteira", "Os indicadores acima representam os dados disponiveis neste aparelho.");
    }
    portfolioRows.forEach((segment) => {
      if (!segment.rows.length) return;
      section(segment.segment, `${segment.rows.length} clientes neste segmento.`);
      drawTable(["Cliente", "Data de referencia", "Informacao"], [106, 38, 38], segment.rows.map((client) => [
        `${client.ENTITY_ID} - ${client.ENTITY_NAME}`,
        String(client.REFERENCE_DATE || client.LAST_PURCHASE || "Sem compra"),
        client.DAYS_WITHOUT_PURCHASE != null ? `${Number(client.DAYS_WITHOUT_PURCHASE).toLocaleString("pt-BR")} dias` : `${Number(client.ORDER_COUNT || 0).toLocaleString("pt-BR")} pedidos`,
      ]));
    });
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(...line);
    pdf.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(...muted);
    pdf.text(`Norte Sul Sementes - ${titles[kind]}`, margin, pageHeight - 6);
    pdf.text(`Pagina ${page} de ${pages}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }
  return pdf.output("blob");
}

const normalizeProductSearch = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

const productImageUrl = (product: Product) => {
  return `/api/sankhya/product-image?product=${encodeURIComponent(String(product.CODPROD))}`;
};

const sankhyaDate = (value: unknown) => {
  const raw = String(value ?? "");
  if (/^\d{8}/.test(raw)) return `${raw.slice(0, 2)}/${raw.slice(2, 4)}/${raw.slice(4, 8)}`;
  return raw || "Hoje";
};

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  // Só leituras recebem prazo padrão. Um POST de pedido não pode ser tratado
  // como uma leitura cancelável, pois o ERP pode já ter gravado o documento.
  const read = !init?.method || init.method.toUpperCase() === 'GET';
  const signal = init?.signal ?? (read ? AbortSignal.timeout(url === '/api/sankhya/sync' ? 600_000 : 45_000) : undefined);
  let response: Response, text: string;
  try {
    response = await fetch(url, signal ? { ...init, signal } : init);
    text = await response.text();
  } catch (error) {
    if (signal?.aborted && signal.reason?.name === 'TimeoutError') throw new Error('A consulta demorou demais. Tente novamente; seus dados locais foram mantidos.');
    throw error;
  }
  let data: ({ error?: string } & T);
  try {
    data = JSON.parse(text) as ({ error?: string } & T);
  } catch {
    throw new Error(
      response.ok
        ? "O servidor retornou uma resposta inválida."
        : "O servidor não conseguiu concluir a solicitação. Reinicie o app e tente novamente.",
    );
  }
  if (!response.ok) throw new ApiError(data.error || "Não foi possível concluir.", response.status);
  return data as T;
}

function decodeVapidPublicKey(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

async function loadOrderForDuplication(orderId: number, userId: number, sessionSellerId: number, signal?: AbortSignal) {
  const result = await api<{ draft: OrderDraft }>(`/api/sankhya/order-report?nunota=${orderId}&purpose=duplicate`, {
    cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : undefined,
    headers: { "X-FV-User-Id": String(userId), "X-FV-Seller-Id": String(sessionSellerId) },
  });
  if (!result.draft?.cart?.length) throw new Error("Pedido sem itens para duplicar.");
  return result.draft;
}

async function registerPushNotifications() {
  if (
    !window.isSecureContext
    || !("serviceWorker" in navigator)
    || !("PushManager" in window)
    || !("Notification" in window)
    || Notification.permission !== "granted"
  ) return false;

  const { publicKey } = await api<{ publicKey: string }>("/api/chat/push");
  if (!publicKey) return false;
  const registration = await navigator.serviceWorker.ready;
  const current = await registration.pushManager.getSubscription();
  const subscription = current || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeVapidPublicKey(publicKey),
  });
  await api("/api/chat/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return true;
}

async function unregisterPushNotifications() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  if (navigator.onLine) {
    await api("/api/chat/push", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => null);
  }
  await subscription.unsubscribe();
}

export function SalesApp() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [user, setUser] = useState("Leonardo");
  const [userId, setUserId] = useState(0);
  const [sellerId, setSellerId] = useState(0);
  const [sellerName, setSellerName] = useState("");
  const [screen, setScreen] = useState<AppScreen>("home");
  const mainRef = useRef<HTMLElement>(null);
  const [orders, setOrders] = useState<ApiRow[]>([]);
  const [orderInvoiceSummary, setOrderInvoiceSummary] = useState<{ sellerId: number; from: string; to: string; totals: InvoiceTotals } | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [orderPortfolio, setOrderPortfolio] = useState<{ sellerId: number; clients: Client[] } | null>(null);
  const orderClientsRequestRef = useRef(0);
  const [loadingClients, setLoadingClients] = useState(false);
  const [offlineData, setOfflineData] = useState<OfflineSnapshot | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadStage, setLoadStage] = useState("Preparando a primeira carga...");
  const [loadError, setLoadError] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosDevice, setIosDevice] = useState(false);
  const [secureContext, setSecureContext] = useState(true);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [startingPartner, setStartingPartner] = useState<Partner | null>(null);
  const [orderSellerId, setOrderSellerId] = useState<number | null>(null);
  const [orderSellerName, setOrderSellerName] = useState("");
  const [activeDraft, setActiveDraft] = useState<OrderDraft | null>(null);
  const [preparedDuplicate, setPreparedDuplicate] = useState<PreparedDuplicate | null>(null);
  const [ordersSelection, setOrdersSelection] = useState<{ userId: number; sellerId: number; from: string; to: string } | null>(null);
  const [overviewSelection, setOverviewSelection] = useState<{ userId: number; sellerId: number; from: string; to: string } | null>(null);
  const [drafts, setDrafts] = useState<OrderDraft[]>([]);
  const [draftsReady, setDraftsReady] = useState(false);
  const [draftBackupIssue, setDraftBackupIssue] = useState("");
  const draftsRef = useRef<OrderDraft[]>([]);
  const draftOwnerRef = useRef(0);
  const [toast, setToastText] = useState("");
  const [toastVersion, setToastVersion] = useState(0);
  const setToast = (message: string) => { setToastText(message); setToastVersion(current => current + 1); };
  const sessionEpochRef = useRef(0);
  const ordersRequestRef = useRef(0);
  const loadInFlightRef = useRef(false);
  const loadAbortRef = useRef<AbortController | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [sellerAccess, setSellerAccess] = useState<{ userId: number; sellers: DashboardSeller[] } | null>(null);
  const currentSellerAccess = authenticated && sellerAccess?.userId === userId ? sellerAccess : null;
  const canMonitorSales = Boolean(currentSellerAccess);
  const orderFilters = ordersSelection?.userId === userId && (canMonitorSales || ordersSelection.sellerId === sellerId)
    ? ordersSelection : { sellerId, from: currentMonthStart(), to: inputDate(new Date()) };
  const overviewFilters = overviewSelection?.userId === userId
    ? { ...overviewSelection, sellerId: canMonitorSales ? overviewSelection.sellerId : sellerId }
    : { sellerId, from: currentMonthStart(), to: inputDate(new Date()) };
  const renderHome = () => <HomeScreen sellerName={sellerName || user} online={online}
    sellers={currentSellerAccess?.sellers ?? []} filters={overviewFilters}
    onFiltersChange={filters => setOverviewSelection({ ...filters, userId })} />;

  useLayoutEffect(() => {
    if (!authenticated || !mainRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const targets = [...mainRef.current.querySelectorAll<HTMLElement>(
      ":scope > .page > :is(.desktop-header, .mobile-header, .goals-heading, .new-header, .orders-controls, .dashboard-period-filter, .general-sales-filter, .dashboard-kpis, .general-kpis, .filter-chips, .goals-tabs)",
    )].filter(element => element.getClientRects().length > 0 && typeof element.animate === "function");
    if (!targets.length) return;
    // Don't animate the entire page: fixed controls and popovers must keep their stacking context.
    const motion = animate(targets, { opacity: [.35, 1], transform: ["translateY(9px)", "none"] }, { duration: .34, ease: [.2, .65, .3, 1] });
    return () => motion.cancel();
  }, [authenticated, screen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToastText(''), 5_000);
    return () => window.clearTimeout(timer);
  }, [toast, toastVersion]);

  const applySnapshot = (snapshot: OfflineSnapshot, replaceOrders = true) => {
    setOfflineData(snapshot);
    setUser(snapshot.seller.user);
    setUserId(snapshot.seller.userId);
    setSellerId(snapshot.seller.sellerId);
    setSellerName(snapshot.seller.sellerName);
    setClients(snapshot.clients as Client[]);
    if (replaceOrders && (!orderFilters.sellerId || orderFilters.sellerId === snapshot.seller.sellerId)) {
      setOrders(filterOrdersByPeriod(snapshot.orders, orderFilters.from, orderFilters.to));
    }
    setAuthenticated(true);
  };

  const pushHistoryView = (view: AppHistoryView, baseScreen?: Exclude<AppScreen, "new">) => {
    const state: AppHistoryState = { norteSulVendas: true, view, baseScreen };
    window.history.pushState(state, "", window.location.href);
  };

  const replaceHistoryView = (view: AppHistoryView, baseScreen?: Exclude<AppScreen, "new">) => {
    const state: AppHistoryState = { norteSulVendas: true, view, baseScreen };
    window.history.replaceState(state, "", window.location.href);
  };

  const navigateTo = (nextScreen: Exclude<AppScreen, "new">) => {
    if (screen === nextScreen && !clientPickerOpen && !logoutConfirmOpen) return;
    pushHistoryView(nextScreen);
    setClientPickerOpen(false);
    setLogoutConfirmOpen(false);
    setScreen(nextScreen);
  };

  const openCommunication = () => {
    navigateTo("communication");
    const mobileDevice = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    if (!mobileDevice || !window.isSecureContext || !("Notification" in window)) return;
    void (async () => {
      if (Notification.permission === "default") await Notification.requestPermission();
      if (Notification.permission === "granted") await registerPushNotifications();
    })().catch(() => null);
  };

  useEffect(() => {
    setUnreadMessages(0);
  }, [userId]);

  useEffect(() => {
    if (!authenticated || !userId) return;
    const permissionKey = `norte-sul-vendas:general-sales:${userId}`;
    if (!online) {
      setSellerAccess((current) => current?.userId === userId ? current
        : localStorage.getItem(permissionKey) === "true" ? { userId, sellers: [] } : null);
      return;
    }
    let cancelled = false;
    api<{ rows: DashboardSeller[] }>("/api/sankhya/data?kind=dashboardSellers", { cache: "no-store" })
      .then(({ rows }) => {
        if (cancelled) return;
        setSellerAccess({ userId, sellers: activeSellers(rows) });
        localStorage.setItem(permissionKey, "true");
      })
      .catch((error) => {
        // Uma falha de consulta não invalida uma permissão já confirmada.
        if (cancelled || !(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) return;
        setSellerAccess(null);
        localStorage.removeItem(permissionKey);
        if (screen === "general-sales") navigateTo("home");
      });
    return () => { cancelled = true; };
  }, [authenticated, online, userId]);

  useEffect(() => {
    if (
      authenticated
      && /android|iphone|ipad|ipod/i.test(navigator.userAgent)
      && "Notification" in window
      && Notification.permission === "granted"
    ) {
      void registerPushNotifications().catch(() => null);
    }
  }, [authenticated, userId]);

  useEffect(() => {
    if (!authenticated || !online || !userId) return;
    let cancelled = false;
    let refreshing = false;
    const refreshUnreadMessages = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const result = await api<{ rows: ChatConversation[] }>("/api/chat/conversations");
        if (cancelled) return;
        const total = result.rows.reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
        setUnreadMessages(total);
      } catch {
        // O contador é auxiliar e não deve interromper o restante do aplicativo.
      } finally {
        refreshing = false;
      }
    };
    void refreshUnreadMessages();
    const timer = window.setInterval(() => void refreshUnreadMessages(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authenticated, online, userId]);

  const loadOrders = async (dateFrom = currentMonthStart(), dateTo = inputDate(new Date()), requestedSellerId = sellerId) => {
    const requestId = ++ordersRequestRef.current, epoch = sessionEpochRef.current;
    const current = () => requestId === ordersRequestRef.current && epoch === sessionEpochRef.current;
    setLoadingOrders(true);
    try {
      const params = new URLSearchParams({ kind: "orders" });
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (requestedSellerId) params.set("seller", String(requestedSellerId));
      const result = await api<{ rows: ApiRow[]; invoiceTotals?: InvoiceTotals; user?: string; userId?: number; sellerId?: number; sellerName?: string }>(`/api/sankhya/data?${params}`);
      if (!current()) return;
      setOrders(result.rows);
      setOrderInvoiceSummary(result.invoiceTotals ? { sellerId: requestedSellerId || Number(result.sellerId), from: dateFrom, to: dateTo, totals: result.invoiceTotals } : null);
      if (result.user) setUser(result.user);
      if (result.userId) setUserId(Number(result.userId));
      if (result.sellerId) setSellerId(Number(result.sellerId));
      if (result.sellerName) setSellerName(String(result.sellerName));
      setAuthenticated(true);
    } catch (error) {
      if (!current()) return;
      setOrderInvoiceSummary(null);
      const cached = requestedSellerId === sellerId
        ? offlineData ?? (sellerId ? await getOfflineSnapshot(sellerId).catch(() => null) : await getLatestOfflineSnapshot().catch(() => null))
        : null;
      if (!current()) return;
      if (cached) {
        applySnapshot(cached, false);
        setOrders(filterOrdersByPeriod(cached.orders, dateFrom, dateTo));
        setToast("Exibindo os pedidos da última carga salva neste aparelho.");
      } else {
        if (error instanceof ApiError && error.status === 401) setAuthenticated(false);
        setToast(error instanceof Error ? error.message : "Não foi possível carregar os pedidos.");
      }
    } finally {
      if (current()) {
        setLoadingOrders(false);
        setCheckingSession(false);
      }
    }
  };

  const reloadOrderSelection = () => loadOrders(orderFilters.from, orderFilters.to, orderFilters.sellerId);
  const changeOrderSelection = (from: string, to: string, nextSellerId: number) => {
    if (nextSellerId !== orderFilters.sellerId) setOrders([]);
    setOrdersSelection({ userId, sellerId: nextSellerId, from, to });
    void loadOrders(from, to, nextSellerId);
  };
  const showOrders = () => {
    navigateTo("orders");
    void reloadOrderSelection();
  };

  const returnToLogin = () => {
    sessionEpochRef.current++;
    loadAbortRef.current?.abort(); loadInFlightRef.current = false;
    localStorage.setItem(OFFLINE_SESSION_KEY, "false");
    setAuthenticated(false);
    setOfflineData(null);
    setDraftBackupIssue("");
    setUserId(0);
    setSellerId(0);
    setSellerName("");
    setUnreadMessages(0);
    setSellerAccess(null);
    setOrdersSelection(null);
    setOverviewSelection(null);
    setOrderInvoiceSummary(null);
    setPreparedDuplicate(null);
    setScreen("home");
    setClientPickerOpen(false);
    setLogoutConfirmOpen(false);
    replaceHistoryView("home");
  };

  const makeLoad = async (showSuccess = true, refreshApp = false) => {
    if (loadInFlightRef.current) return null;
    if (!navigator.onLine) {
      setLoadError("Conecte-se à internet para concluir a primeira carga.");
      setToast("Conecte-se à internet para fazer uma nova carga.");
      return null;
    }
    loadInFlightRef.current = true;
    const epoch = sessionEpochRef.current;
    const ordersRequestAtStart = ordersRequestRef.current;
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setSyncing(true);
    setLoadError("");
    setLoadStage("Consultando clientes, tabelas, preços e estoque no Sankhya...");
    try {
      const snapshot = await api<OfflineSnapshot>("/api/sankhya/sync", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(600_000)]) });
      if (epoch !== sessionEpochRef.current) return null;
      setLoadStage("Salvando os dados neste aparelho para uso offline...");
      await saveOfflineSnapshot(snapshot);
      if (epoch !== sessionEpochRef.current) return null;
      localStorage.setItem(OFFLINE_SESSION_KEY, "true");
      applySnapshot(snapshot, ordersRequestAtStart === ordersRequestRef.current);
      if (refreshApp) {
        setLoadStage("Verificando atualização do aplicativo...");
        const updatedUrl = await checkForAppUpdate().catch(() => null);
        if (epoch !== sessionEpochRef.current) return null;
        if (updatedUrl) {
          if ((window.history.state as AppHistoryState | null)?.view === "more") {
            window.location.replace(updatedUrl);
          } else {
            setToast("Carga concluída. Há uma atualização do app; recarregue quando terminar o que estiver fazendo.");
          }
          return snapshot;
        }
      }
      if (showSuccess) {
        setToast(`Carga concluída: ${snapshot.clients.length} clientes e ${snapshot.products.length} saldos de produtos.`);
      }
      return snapshot;
    } catch (error) {
      if (epoch !== sessionEpochRef.current) return null;
      if (error instanceof ApiError && error.status === 401) {
        returnToLogin();
        return null;
      }
      const message = error instanceof Error ? error.message : "Não foi possível fazer a carga.";
      setLoadError(message);
      setToast(message);
      return null;
    } finally {
      if (loadAbortRef.current === controller) {
        loadAbortRef.current = null;
        loadInFlightRef.current = false;
        setSyncing(false);
      }
    }
  };

  const loadCachedData = async (requestedSellerId: number, requestedUserId: number) => {
    const epoch = sessionEpochRef.current;
    const cached = await getOfflineSnapshot(requestedSellerId).catch(() => null);
    if (!cached || cached.seller.userId !== requestedUserId || epoch !== sessionEpochRef.current) return;
    // Restaura somente os dados: a identidade é a da sessão recém-validada.
    setOfflineData(cached);
    setClients(cached.clients as Client[]);
    setOrders(filterOrdersByPeriod(cached.orders, currentMonthStart(), inputDate(new Date())));
    return cached;
  };

  const installApplication = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setToast("Aplicativo instalado com sucesso.");
    setInstallPrompt(null);
  };

  const loadPortfolio = async (requestedSellerId = sellerId) => {
    const epoch = sessionEpochRef.current;
    const isOwnPortfolio = requestedSellerId === sellerId;
    if (isOwnPortfolio && clients.length) return clients;
    if (!isOwnPortfolio && !navigator.onLine) {
      setToast(DELEGATED_ORDER_OFFLINE);
      return [];
    }
    setLoadingClients(true);
    try {
      const params = new URLSearchParams({ kind: "portfolio" });
      if (requestedSellerId) params.set("seller", String(requestedSellerId));
      const result = await api<{ rows: Client[] }>(`/api/sankhya/data?${params}`, { cache: "no-store" });
      if (epoch !== sessionEpochRef.current) return [];
      if (isOwnPortfolio) setClients(result.rows);
      return result.rows;
    } catch (error) {
      if (epoch !== sessionEpochRef.current) return [];
      const cached = isOwnPortfolio
        ? offlineData ?? (sellerId ? await getOfflineSnapshot(sellerId).catch(() => null) : await getLatestOfflineSnapshot().catch(() => null))
        : null;
      if (epoch !== sessionEpochRef.current) return [];
      if (cached) {
        setOfflineData(cached);
        setClients(cached.clients as Client[]);
        return cached.clients as Client[];
      }
      setToast(error instanceof Error ? error.message : "Não foi possível carregar a carteira.");
      return [];
    } finally {
      if (epoch === sessionEpochRef.current) setLoadingClients(false);
    }
  };

  const showClients = async () => {
    navigateTo("clients");
    await loadPortfolio();
  };

  const openNewOrder = async (requestedSellerId = sellerId, requestedSellerName = requestedSellerId === sellerId ? sellerName : "") => {
    if (requestedSellerId !== sellerId && !navigator.onLine) {
      setToast(DELEGATED_ORDER_OFFLINE);
      return;
    }
    const request = ++orderClientsRequestRef.current, epoch = sessionEpochRef.current;
    setOrderSellerId(requestedSellerId);
    setOrderSellerName(requestedSellerName);
    setOrderPortfolio(null);
    pushHistoryView("client-picker", screen === "new" ? "orders" : screen);
    setClientPickerOpen(true);
    const portfolio = await loadPortfolio(requestedSellerId);
    if (request === orderClientsRequestRef.current && epoch === sessionEpochRef.current) {
      setOrderPortfolio({ sellerId: requestedSellerId, clients: portfolio });
    }
  };

  const openOrderForClient = (client: Client, requestedSellerId: number, requestedSellerName: string) => {
    if (requestedSellerId !== sellerId && !navigator.onLine) {
      setToast(DELEGATED_ORDER_OFFLINE);
      return;
    }
    setPreparedDuplicate(null);
    setActiveDraft(null);
    setStartingPartner(client);
    setOrderSellerId(requestedSellerId);
    setOrderSellerName(requestedSellerName);
    pushHistoryView("new");
    setScreen("new");
  };

  const draftKey = sellerId ? `norte-sul-vendas:drafts:${sellerId}` : "";

  useEffect(() => {
    if (!draftKey || !sellerId) {
      setDraftsReady(false);
      return;
    }
    let cancelled = false;
    setDraftsReady(false);
    if (draftOwnerRef.current !== sellerId) {
      draftsRef.current = [];
      draftOwnerRef.current = sellerId;
      setDrafts([]);
    }
    let stored: OrderDraft[] = [];
    let removed = new Set<string>();
    try {
      const parsed = JSON.parse(localStorage.getItem(draftKey) || "[]") as OrderDraft[];
      stored = Array.isArray(parsed) ? parsed : [];
    } catch {
      stored = [];
    }
    try {
      const journal = readDraftRecords<OrderDraft>(localStorage, sellerId);
      stored.push(...journal.drafts);
      removed = journal.removed;
    } catch { /* IndexedDB continua disponível como fonte alternativa. */ }
    void getOfflineDrafts<OrderDraft>(sellerId)
      .catch(() => [])
      .then((indexedDrafts) => {
        if (cancelled) return;
        setDrafts((currentDrafts) => {
          const merged = new Map<string, OrderDraft>();
          [...stored, ...indexedDrafts, ...currentDrafts].forEach((item) => {
            if (!item?.id || removed.has(item.id)) return;
            const current = merged.get(item.id);
            if (!current || Number(item.updatedAt || 0) >= Number(current.updatedAt || 0)) merged.set(item.id, item);
          });
          const next = [...merged.values()].sort((left, right) => right.updatedAt - left.updatedAt);
          draftsRef.current = next;
          try {
            localStorage.setItem(draftKey, JSON.stringify(next));
          } catch {
            // O IndexedDB permanece como a cópia local principal quando o localStorage está indisponível.
          }
          void saveOfflineDrafts(sellerId, next).catch(() => null);
          return next;
        });
        setDraftsReady(true);
      });
    return () => { cancelled = true; };
  }, [draftKey, sellerId]);

  const persistDraftsLocally = async (next: OrderDraft[]) => {
    let savedSynchronously = false;
    try {
      if (draftKey) {
        localStorage.setItem(draftKey, JSON.stringify(next));
        savedSynchronously = true;
      }
    } catch {
      // O salvamento continua no IndexedDB, que suporta rascunhos maiores.
    }
    try {
      if (!sellerId) throw new Error("Vendedor indisponível.");
      await saveOfflineDrafts(sellerId, next);
    } catch (error) {
      if (!savedSynchronously) {
        setToast("Falha ao salvar o pedido neste aparelho. Mantenha esta tela aberta.");
        throw error;
      }
      setToast("Rascunho salvo; a cópia adicional offline está indisponível.");
    }
  };

  const saveDraft = (draft: OrderDraft) => {
      const current = draftsRef.current;
      const previous = current.find(item => item.id === draft.id);
      draft = { ...draft, updatedAt: Math.max(draft.updatedAt, Number(previous?.updatedAt || 0) + 1) };
      try { writeDraftRecord(localStorage, sellerId, draft); } catch { /* Tenta os dois armazenamentos abaixo. */ }
      const next = [draft, ...current.filter((item) => item.id !== draft.id)]
        .sort((a, b) => b.updatedAt - a.updatedAt);
      draftsRef.current = next;
      setDrafts(next);
      return persistDraftsLocally(next);
  };

  const removeDraft = (id: string) => {
      const current = draftsRef.current;
      const removed = current.find(draft => draft.id === id);
      if (removed) {
        try { writeDraftRecord(localStorage, sellerId, removed, true); } catch { /* Mantém a cópia no backup da nuvem. */ }
      }
      const next = current.filter((draft) => draft.id !== id);
      draftsRef.current = next;
      setDrafts(next);
      void persistDraftsLocally(next).catch(() => {});
  };

  useEffect(() => {
    const data = offlineData?.promotions;
    if (!draftsReady || !data || data.seller !== sellerId || !offlineData.basePrices) return;
    for (const draft of draftsRef.current) {
      if (Number(draft.sellerId || sellerId) !== sellerId || !draft.companyCode || !draft.priceCode) continue;
      let base: CartItem[];
      try { base = refreshDraftPrices(draft.cart, offlineData.basePrices, draft.companyCode, draft.priceCode, true); }
      catch { continue; } // Mantém o rascunho íntegro; a revisão online mostra o preço ausente.
      const cart = applyPromotions(base, data, { partner: Number(draft.partner.CODPARC), company: draft.companyCode, table: draft.priceCode, negotiation: draft.negotiation, operation: Number(draft.operation || 5) });
      if (cart !== draft.cart) void saveDraft({ ...draft, cart, updatedAt: Date.now() }).catch(() => {});
    }
  }, [offlineData, draftsReady, sellerId]);

  useEffect(() => {
    if (!authenticated || !online || !draftsReady || !userId) return;
    const abort = new AbortController();
    const backup = createDraftBackupSync<OrderDraft>({
      sessionSellerId: sellerId,
      save: draft => api("/api/drafts", {
        method: "POST",
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]),
        headers: { "Content-Type": "application/json", "X-FV-User-Id": String(userId), "X-FV-Seller-Id": String(sellerId) },
        // Rascunhos antigos não tinham vendedor; o dono da fila é o padrão.
        // Nunca substitui um vendedor que já esteja informado no pedido.
        body: JSON.stringify({ draft: { ...draft, sellerId: draft.sellerId ?? sellerId } }),
      }),
      onProblem: message => {
        if (abort.signal.aborted) return;
        setDraftBackupIssue(message);
        if (message) setToast(message);
      },
    });
    const syncDraftBackups = () => {
      if (draftOwnerRef.current !== sellerId) return;
      let pending = draftsRef.current;
      try {
        const journal = readDraftRecords<OrderDraft>(localStorage, sellerId);
        pending = [...pending, ...journal.drafts, ...journal.archived];
      } catch { /* Sincroniza ao menos os pedidos em memória. */ }
      void backup.sync(pending);
    };
    const initialSync = window.setTimeout(syncDraftBackups, 700);
    const retrySync = window.setInterval(syncDraftBackups, 5_000);
    return () => {
      backup.stop();
      abort.abort();
      window.clearTimeout(initialSync);
      window.clearInterval(retrySync);
    };
  }, [authenticated, online, draftsReady, sellerId, userId]);

  useEffect(() => {
    const notificationTarget = new URLSearchParams(window.location.search).get("open");
    if (notificationTarget === "communication") {
      window.history.replaceState(
        { norteSulVendas: true, view: "communication" } satisfies AppHistoryState,
        "",
        window.location.pathname,
      );
      setScreen("communication");
    } else {
      replaceHistoryView("home");
    }
    const handleHistoryBack = (event: PopStateEvent) => {
      const state = event.state as AppHistoryState | null;
      const view = state?.norteSulVendas ? state.view : "home";
      setLogoutConfirmOpen(view === "logout");
      setClientPickerOpen(view === "client-picker");

      if (view === "client-picker" || view === "logout") {
        setScreen(state?.baseScreen ?? "home");
        return;
      }

      setScreen(view);
      if (view !== "new") {
        setActiveDraft(null);
        setPreparedDuplicate(null);
        setStartingPartner(null);
      }
    };
    const updateConnection = () => setOnline(navigator.onLine);
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    setIosDevice(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setSecureContext(window.isSecureContext);
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const markInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const openCommunicationFromNotification = (event: MessageEvent) => {
      if (event.data?.type !== "OPEN_COMMUNICATION") return;
      pushHistoryView("communication");
      setScreen("communication");
    };
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    window.addEventListener("popstate", handleHistoryBack);
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", markInstalled);
    navigator.serviceWorker?.addEventListener("message", openCommunicationFromNotification);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => null);
    const refreshedUrl = new URL(window.location.href);
    const refreshAt = Number(refreshedUrl.searchParams.get(APP_REFRESH_PARAM));
    if (refreshedUrl.searchParams.has(APP_REFRESH_PARAM)) {
      refreshedUrl.searchParams.delete(APP_REFRESH_PARAM);
      window.history.replaceState(window.history.state, "", refreshedUrl);
    }
    navigator.storage?.persist?.().catch(() => false);

    const bootstrap = async () => {
      const restoreOffline = async () => {
        if (localStorage.getItem(OFFLINE_SESSION_KEY) !== "true") return;
        const cached = await getLatestOfflineSnapshot().catch(() => null);
        if (cached) applySnapshot(cached);
      };
      try {
        if (!navigator.onLine) {
          await restoreOffline();
          return;
        }
        const result = await api<{ rows: ApiRow[]; user?: string; userId?: number; sellerId?: number; sellerName?: string }>(
          "/api/sankhya/data?kind=orders",
        );
        setUser(result.user || "");
        setUserId(Number(result.userId || 0));
        setSellerId(Number(result.sellerId || 0));
        setSellerName(result.sellerName || result.user || "");
        const cached = await loadCachedData(Number(result.sellerId || 0), Number(result.userId || 0));
        setOrders(result.rows);
        setAuthenticated(true);
        localStorage.setItem(OFFLINE_SESSION_KEY, "true");
        if (cached && refreshAt > 0 && Math.abs(Date.now() - refreshAt) < 60_000) setToast("Carga concluída. Aplicativo atualizado.");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) returnToLogin();
        else await restoreOffline();
      } finally {
        setCheckingSession(false);
      }
    };
    void bootstrap();
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener("popstate", handleHistoryBack);
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", markInstalled);
      navigator.serviceWorker?.removeEventListener("message", openCommunicationFromNotification);
    };
  }, []);

  const requestLogout = () => {
    if (logoutConfirmOpen) return;
    pushHistoryView("logout", screen === "new" ? "orders" : screen);
    setLogoutConfirmOpen(true);
  };

  const closeLogoutConfirmation = () => {
    if (logoutConfirmOpen) window.history.back();
  };

  const logout = async () => {
    sessionEpochRef.current++;
    loadAbortRef.current?.abort(); loadInFlightRef.current = false;
    setLoggingOut(true);
    try {
      await unregisterPushNotifications().catch(() => null);
      if (navigator.onLine) await fetch("/api/auth/logout", { method: "POST", signal: AbortSignal.timeout(10_000) }).catch(() => null);
      localStorage.setItem(OFFLINE_SESSION_KEY, "false");
      setAuthenticated(false);
      setOfflineData(null);
      setDraftBackupIssue("");
      setUnreadMessages(0);
      setSellerAccess(null);
      setOrdersSelection(null);
      setOverviewSelection(null);
      setOrderInvoiceSummary(null);
      setScreen("home");
      setLogoutConfirmOpen(false);
      replaceHistoryView("home");
    } finally {
      setLoggingOut(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="app-loader">
        <BrandMark />
        <LoaderCircle className="spin" size={26} />
        <span>Conectando ao Sankhya...</span>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <LoginScreen
        onLogin={(loginData) => {
          sessionEpochRef.current++;
          loadAbortRef.current?.abort(); loadInFlightRef.current = false;
          setOfflineData(null);
          setDraftBackupIssue("");
          setLoadError("");
          setLoadStage("Preparando a primeira carga...");
          setUser(loginData.user);
          setUserId(loginData.userId);
          setSellerId(loginData.sellerId);
          setSellerName(loginData.sellerName);
          setAuthenticated(true);
          setScreen("home");
          replaceHistoryView("home");
          localStorage.setItem(OFFLINE_SESSION_KEY, "true");
          void loadCachedData(loginData.sellerId, loginData.userId).then(() => makeLoad());
        }}
      />
    );
  }

  const duplicateDraft = async (draft: OrderDraft) => {
    const targetSeller = Number(draft.sellerId || sellerId);
    if (!online && targetSeller !== sellerId) throw new Error(DELEGATED_ORDER_OFFLINE);
    let priceData: OrderPriceResult;
    if (online) {
      priceData = await api<OrderPriceResult>('/api/sankhya/order-prices', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type':'application/json' },
        body: JSON.stringify({ partner: draft.partner.CODPARC, company: Number(draft.companyCode || 0), seller: targetSeller, products: [...new Set(draft.cart.map(item => Number(item.CODPROD)))] }),
      });
    } else {
      if (offlineData?.seller.sellerId !== targetSeller || !offlineData.basePrices) throw new Error('Faça uma nova carga para atualizar os preços antes de duplicar.');
      const binding = offlineData.partnerCompanies?.find(row => Number(row.CODPARC)===Number(draft.partner.CODPARC) && (!draft.companyCode || Number(row.CODEMP)===draft.companyCode));
      if (!binding) throw new Error('Cliente sem tabela nesta empresa. Conecte-se para atualizar o cadastro.');
      priceData = { company: Number(binding.CODEMP), priceCode: Number(binding.CODTAB), priceName: String(offlineData.tables.find(row => Number(row.CODTAB)===Number(binding.CODTAB))?.NOMETAB || ''), rows: offlineData.basePrices };
    }
    const baseCart = refreshDraftPrices(draft.cart, priceData.rows, priceData.company, priceData.priceCode, true);
    const promotionData = online
      ? await api<Promotions>(`/api/sankhya/promotions?seller=${targetSeller}`, { cache: 'no-store' })
      : offlineData?.promotions?.seller === targetSeller ? offlineData.promotions : null;
    if (!promotionData) throw new Error('Faça uma nova carga para atualizar os descontos antes de duplicar.');
    draft = { ...draft, companyCode: priceData.company, priceCode: priceData.priceCode, priceName: priceData.priceName, cart: applyPromotions(baseCart, promotionData, {
      partner: Number(draft.partner.CODPARC), company: priceData.company,
      table: priceData.priceCode, negotiation: draft.negotiation, operation: Number(draft.operation || 5),
    }) };
    await saveDraft(draft);
    setPreparedDuplicate({ draftId: draft.id, sellerId: targetSeller, online,
      priceKey: duplicatePricingKey(draft.partner.CODPARC, priceData.company, priceData.priceCode, draft.cart), promotions: promotionData });
    setActiveDraft(draft);
    setStartingPartner(draft.partner);
    setOrderSellerId(draft.sellerId ?? sellerId);
    setOrderSellerName(draft.sellerName || sellerName);
    pushHistoryView("new");
    setScreen("new");
    setToast("Pedido duplicado como novo rascunho. Revise antes de enviar.");
  };

  const firstLoad = !offlineData || offlineData.seller.sellerId !== sellerId;
  if (syncing || firstLoad) {
    return (
      <main className="app-loader first-load-screen">
        <section className="first-load-card" aria-labelledby="first-load-title" aria-busy={syncing}>
          <BrandMark />
          <div className="first-load-icon"><Database size={28} /></div>
          <h1 id="first-load-title">{loadError ? "Não foi possível concluir a carga" : !syncing ? "Faça a primeira carga" : firstLoad ? "Preparando seu aplicativo" : "Atualizando seu aplicativo"}</h1>
          <p>{loadError
            ? "Tente novamente para concluir a carga."
            : !syncing
              ? "Não há uma carga salva para este usuário neste aparelho."
              : firstLoad
              ? "Estamos fazendo a primeira carga de dados. O app será liberado assim que tudo estiver salvo neste aparelho."
              : "O app será liberado assim que os dados atualizados estiverem salvos neste aparelho."}</p>
          {syncing ? (
            <div role="status" aria-live="polite">
              <progress className="first-load-progress" aria-label="Carga em andamento" />
              <p className="first-load-stage">{loadStage}</p>
              <small>Aguarde e mantenha esta página aberta. Isso pode levar alguns minutos.</small>
            </div>
          ) : (
            <div className="first-load-error" role={loadError ? "alert" : undefined}>
              {loadError && <p>{loadError}</p>}
              <button className="primary" disabled={!online} onClick={() => void makeLoad(true, screen === "more")}>{loadError ? "Tentar novamente" : "Fazer carga"}</button>
              {!online && <small>Conecte-se à internet para continuar.</small>}
              <button className="secondary" onClick={() => void logout()}>Voltar ao login</button>
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <DesktopSidebar
        active={screen}
        user={user}
        onHome={() => navigateTo("home")}
        canMonitorSales={canMonitorSales}
        onGeneralSales={() => navigateTo("general-sales")}
        onOrders={showOrders}
        onClients={showClients}
        onGoals={() => navigateTo('goals')}
        onCatalog={() => navigateTo('catalog')}
        onCommunication={openCommunication}
        unreadMessages={unreadMessages}
        onMore={() => navigateTo("more")}
        onLogout={requestLogout}
      />
      <main ref={mainRef} className="main-shell">
        {loadError && <div className="load-fallback-notice" role="status">
          <span><strong>Não foi possível atualizar a carga.</strong> Você pode continuar usando a última carga salva.</span>
          {screen === "more" && <button className="secondary" type="button" disabled={!online} onClick={() => void makeLoad(true, true)}>Tentar novamente</button>}
        </div>}
        {screen === "home" ? (
          renderHome()
        ) : screen === "general-sales" ? (
          canMonitorSales
            ? <GeneralSalesScreen online={online} />
            : renderHome()
        ) : screen === "orders" ? (
          <OrdersScreen
            currentUserId={userId}
            orders={orders}
            invoiceTotals={orderInvoiceSummary?.sellerId === orderFilters.sellerId && orderInvoiceSummary.from === orderFilters.from && orderInvoiceSummary.to === orderFilters.to ? orderInvoiceSummary.totals : undefined}
            loading={loadingOrders}
            drafts={drafts}
            offlineData={offlineData}
            online={online}
            canAnalyzeSellers={canMonitorSales}
            sellers={currentSellerAccess?.sellers ?? []}
            currentSellerId={sellerId}
            currentSellerName={sellerName || user}
            selectedSellerId={orderFilters.sellerId}
            appliedFrom={orderFilters.from}
            appliedTo={orderFilters.to}
            onNew={openNewOrder}
            onDuplicate={duplicateDraft}
            onDeleteDraft={(id) => {
              removeDraft(id);
              setToast("Rascunho excluído.");
            }}
            onDraftSent={(id, draftId) => {
              removeDraft(draftId);
              setToast(`Pedido ${id || ""} enviado ao Sankhya com sucesso.`);
              void reloadOrderSelection();
            }}
            onResume={(draft) => {
              setPreparedDuplicate(null);
              setActiveDraft(draft);
              setStartingPartner(draft.partner);
              setOrderSellerId(draft.sellerId ?? sellerId);
              setOrderSellerName(draft.sellerName || (Number(draft.sellerId || sellerId) === sellerId ? sellerName : ""));
              pushHistoryView("new");
              setScreen("new");
            }}
            onPeriodChange={changeOrderSelection}
          />
        ) : screen === "clients" ? (
          <ClientsScreen
            currentUserId={userId}
            clients={clients}
            orders={[...(offlineData?.orders || []), ...orders]}
            loading={loadingClients}
            online={online}
            canAnalyzeSellers={canMonitorSales}
            currentSellerId={sellerId}
            currentSellerName={sellerName || user}
            onCreateOrder={openOrderForClient}
            onDuplicate={duplicateDraft}
            offlineData={offlineData}
          />
        ) : screen === "goals" ? (
          <GoalsScreen key={userId} online={online} onNotice={message=>setToast(message)} />
        ) : screen === "catalog" ? (
          offlineData?.seller.userId === userId && offlineData.seller.sellerId === sellerId &&
            <CatalogScreen key={userId} snapshot={offlineData} online={online} mobileBrand={<BrandMark compact />} />
        ) : screen === "communication" ? (
          <CommunicationScreen currentUserId={userId} currentUserName={user} online={online} />
        ) : screen === "more" ? (
          <MoreScreen
            user={user}
            sellerId={sellerId}
            sellerName={sellerName}
            online={online}
            syncing={syncing}
            draftBackupIssue={draftBackupIssue}
            snapshot={offlineData}
            canInstall={Boolean(installPrompt)}
            installed={installed}
            iosDevice={iosDevice}
            secureContext={secureContext}
            onCommunication={openCommunication}
            unreadMessages={unreadMessages}
            onInstall={() => void installApplication()}
            onLoad={() => void makeLoad(true, true)}
            onRestoreDraft={async (draft) => {
              const backupId = draftBackupIdentity(draft);
              const existing = draftsRef.current.find(item => draftBackupIdentity(item) === backupId && draftBackupContent(item) === draftBackupContent(draft));
              if (!existing) await saveDraft({ ...draft, backupId, id: `draft-${crypto.randomUUID()}`, updatedAt: Date.now() });
              setToast("Rascunho restaurado e disponível na aba Pedidos.");
              navigateTo("orders");
            }}
            onLogout={requestLogout}
          />
        ) : (
          <NewOrderV2
            key={`${userId}:${orderSellerId ?? sellerId}:${activeDraft?.id ?? `new-${startingPartner?.CODPARC}`}`}
            currentUserId={userId}
            partner={startingPartner!}
            draft={activeDraft}
            preparedDuplicate={preparedDuplicate?.draftId === activeDraft?.id ? preparedDuplicate : null}
            actingSellerId={orderSellerId ?? sellerId}
            actingSellerName={orderSellerName || sellerName || user}
            ownSellerId={sellerId}
            offlineData={(orderSellerId ?? sellerId) === sellerId ? offlineData : null}
            online={online}
            onSaveDraft={saveDraft}
            onBack={() => {
              window.history.back();
            }}
            onSaved={() => {
              setToast("Rascunho salvo localmente.");
              replaceHistoryView("orders");
              setScreen("orders");
              setActiveDraft(null);
              setPreparedDuplicate(null);
              setStartingPartner(null);
              setOrderSellerId(null);
            }}
            onSent={(id, draftId) => {
              removeDraft(draftId);
              setToast(`Pedido ${id || ""} enviado ao Sankhya com sucesso.`);
              replaceHistoryView("orders");
              setScreen("orders");
              setActiveDraft(null);
              setPreparedDuplicate(null);
              setStartingPartner(null);
              setOrderSellerId(null);
              void reloadOrderSelection();
            }}
          />
        )}
      </main>
      {screen !== "new" && (
        <MobileNav
          active={screen}
          onHome={() => navigateTo("home")}
          canMonitorSales={canMonitorSales}
          onGeneralSales={() => navigateTo("general-sales")}
          onOrders={showOrders}
          onClients={showClients}
          onGoals={() => navigateTo('goals')}
          onCatalog={() => navigateTo('catalog')}
          unreadMessages={unreadMessages}
          onMore={() => navigateTo("more")}
        />
      )}
      {clientPickerOpen && (
        <ClientPickerModal
          key={orderSellerId ?? sellerId}
          clients={orderPortfolio?.sellerId === (orderSellerId ?? sellerId) ? orderPortfolio.clients : []}
          loading={loadingClients}
          sellerName={orderSellerName || sellerName}
          offlineWarning={!online && (orderSellerId ?? sellerId) !== sellerId ? DELEGATED_ORDER_OFFLINE : undefined}
          onClose={() => window.history.back()}
          onSelect={(client) => {
            if ((orderSellerId ?? sellerId) !== sellerId && !navigator.onLine) {
              setToast(DELEGATED_ORDER_OFFLINE);
              return;
            }
            setStartingPartner(client);
            setActiveDraft(null);
            setClientPickerOpen(false);
            replaceHistoryView("new");
            setScreen("new");
          }}
        />
      )}
      {logoutConfirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirmar saída">
          <div className="confirm-modal logout-confirm-modal">
            <button className="modal-close" onClick={closeLogoutConfirmation} aria-label="Fechar"><X size={20} /></button>
            <span className="confirm-icon logout-icon"><LogOut size={27} /></span>
            <h2>Deseja sair do aplicativo?</h2>
            <p>Será necessário informar novamente suas credenciais para fazer carga ou enviar pedidos. Seus dados offline e rascunhos continuarão salvos neste aparelho.</p>
            <div className="modal-actions">
              <button className="secondary" onClick={closeLogoutConfirmation} disabled={loggingOut}>Cancelar</button>
              <button className="primary logout-action" onClick={logout} disabled={loggingOut}>
                {loggingOut ? <LoaderCircle className="spin" size={18} /> : <><LogOut size={18} /> Sim, sair</>}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <button className="toast" onClick={() => setToast("")}>
          <CheckCircle2 size={20} />
          {toast}
          <X size={17} />
        </button>
      )}
    </div>
  );
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "compact" : ""}`}>
      <span className="brand-mark">
        <img src="/brand-logo.png" alt={compact ? "Norte Sul" : ""} />
      </span>
      {!compact && (
        <span><strong>Norte Sul</strong><small>Força de vendas</small></span>
      )}
    </div>
  );
}

function LoginScreen({ onLogin }: { onLogin: (data: { user: string; userId: number; sellerId: number; sellerName: string }) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    const signal = AbortSignal.timeout(25_000);
    try {
      const result = await api<{ user: string; userId: number; sellerId: number; sellerName: string }>("/api/auth/login", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      onLogin({
        user: result.user || username,
        userId: Number(result.userId),
        sellerId: Number(result.sellerId),
        sellerName: result.sellerName || result.user || username,
      });
    } catch (err) {
      setError(signal.aborted ? "O login demorou demais. Tente novamente." : err instanceof Error ? err.message : "Falha ao entrar.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-story">
        <BrandMark />
        <div className="story-copy">
          <span className="eyebrow light"><Wifi size={15} /> Conectado ao seu ERP</span>
          <h1>Vendas no campo.<br />Gestão em tempo real.</h1>
          <p>Crie pedidos com preços, estoque e regras comerciais sincronizados com o Sankhya.</p>
        </div>
        <div className="login-benefits">
          <span><ShieldCheck size={19} /> Regras comerciais validadas</span>
          <span><PackageCheck size={19} /> Estoque disponível em tempo real</span>
          <span><CloudCheck size={19} /> Envio direto para o Sankhya</span>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-mobile-brand"><BrandMark /></div>
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">Acesso seguro</span>
          <h2>Bem-vindo de volta</h2>
          <p>Use as mesmas credenciais do Sankhya.</p>
          <label>
            Usuário
            <span className="field">
              <UserRound size={19} />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Seu usuário Sankhya"
                autoComplete="username"
                required
              />
            </span>
          </label>
          <label>
            Senha
            <span className="field">
              <LockKeyhole size={19} />
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                placeholder="Sua senha"
                autoComplete="current-password"
                required
              />
            </span>
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary large" disabled={loading}>
            {loading ? <LoaderCircle className="spin" size={20} /> : <>Entrar <ArrowRight size={19} /></>}
          </button>
          <div className="security-note"><ShieldCheck size={16} /> Suas credenciais não ficam salvas neste dispositivo.</div>
        </form>
      </section>
    </main>
  );
}

function DesktopSidebar({
  active,
  user,
  onHome,
  canMonitorSales,
  onGeneralSales,
  onOrders,
  onClients,
  onGoals,
  onCatalog,
  onCommunication,
  unreadMessages,
  onMore,
  onLogout,
}: {
  active: string;
  user: string;
  onHome: () => void;
  canMonitorSales: boolean;
  onGeneralSales: () => void;
  onOrders: () => void;
  onClients: () => void;
  onGoals: () => void;
  onCatalog: () => void;
  onCommunication: () => void;
  unreadMessages: number;
  onMore: () => void;
  onLogout: () => void;
}) {
  return (
    <aside className="desktop-sidebar">
      <BrandMark />
      <nav>
        <button className={active === "home" ? "active" : ""} onClick={onHome}><Home size={20} /> Visão geral</button>
        {canMonitorSales && (
          <button className={active === "general-sales" ? "active" : ""} onClick={onGeneralSales}>
            <CircleDollarSign size={20} /> Vendas gerais
          </button>
        )}
        <button className={active === "orders" || active === "new" ? "active" : ""} onClick={onOrders}>
          <ShoppingBag size={20} /> Pedidos
        </button>
        <button className={active === "clients" ? "active" : ""} onClick={onClients}><UsersRound size={20} /> Clientes</button>
        <button className={active === 'goals' ? 'active' : ''} onClick={onGoals}><Target size={20} /> Metas</button>
        <button className={active === 'catalog' ? 'active' : ''} aria-current={active === 'catalog' ? 'page' : undefined} onClick={onCatalog}><Box size={20} /> Catálogo</button>
        <button className={active === "communication" ? "active" : ""} onClick={onCommunication}>
          <MessageCircle size={20} /> Comunicação
          {unreadMessages > 0 && <span className="nav-unread-badge">{unreadMessages}</span>}
        </button>
        <button className={active === "more" ? "active" : ""} onClick={onMore}><Menu size={20} /> Mais</button>
      </nav>
      <div className="sidebar-user">
        <span className="avatar">{user.charAt(0).toUpperCase()}</span>
        <span><strong>{user}</strong><small>Vendedor</small></span>
        <button onClick={onLogout} aria-label="Sair"><LogOut size={18} /></button>
      </div>
    </aside>
  );
}

function MonthlySalesChart({ rows }: { rows: GeneralSalesData["monthly"] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !rows.length) return;
    const draw = () => {
      const bounds = canvas.getBoundingClientRect();
      const ratio = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.round(bounds.width * ratio);
      canvas.height = Math.round(bounds.height * ratio);
      const context = canvas.getContext("2d");
      if (!context) return;
      context.scale(ratio, ratio);
      const width = bounds.width;
      const height = bounds.height;
      const padding = { left: width < 520 ? 46 : 62, right: 18, top: 34, bottom: 42 };
      const chartWidth = Math.max(1, width - padding.left - padding.right);
      const chartHeight = Math.max(1, height - padding.top - padding.bottom);
      const maximum = Math.max(...rows.map((item) => Number(item.SALES_VALUE)), 1);
      const points = rows.map((item, index) => ({
        x: padding.left + (rows.length === 1 ? chartWidth / 2 : (index / (rows.length - 1)) * chartWidth),
        y: padding.top + chartHeight - (Number(item.SALES_VALUE) / maximum) * chartHeight,
        item,
      }));
      context.clearRect(0, 0, width, height);
      context.font = "10px Manrope, Arial";
      context.textAlign = "right";
      context.textBaseline = "middle";
      for (let line = 0; line <= 4; line += 1) {
        const y = padding.top + (line / 4) * chartHeight;
        context.strokeStyle = "#e4ebe7";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(padding.left, y);
        context.lineTo(width - padding.right, y);
        context.stroke();
        context.fillStyle = "#697870";
        context.fillText(compactMoney(maximum * (1 - line / 4)), padding.left - 8, y);
      }
      const gradient = context.createLinearGradient(0, padding.top, 0, padding.top + chartHeight);
      gradient.addColorStop(0, "rgba(8, 132, 84, .27)");
      gradient.addColorStop(1, "rgba(8, 132, 84, .03)");
      context.beginPath();
      context.moveTo(points[0].x, padding.top + chartHeight);
      points.forEach((point) => context.lineTo(point.x, point.y));
      context.lineTo(points[points.length - 1].x, padding.top + chartHeight);
      context.closePath();
      context.fillStyle = gradient;
      context.fill();
      context.beginPath();
      points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
      context.strokeStyle = "#078454";
      context.lineWidth = 3;
      context.lineJoin = "round";
      context.stroke();
      const labelInterval = width < 520 ? Math.ceil(rows.length / 5) : 1;
      points.forEach((point, index) => {
        context.beginPath();
        context.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
        context.fillStyle = "white";
        context.fill();
        context.strokeStyle = "#078454";
        context.lineWidth = 2.5;
        context.stroke();
        if (index % labelInterval === 0 || index === points.length - 1) {
          context.fillStyle = "#26372f";
          context.font = "700 9px Manrope, Arial";
          context.textAlign = "center";
          context.fillText(compactMoney(Number(point.item.SALES_VALUE)), point.x, Math.max(13, point.y - 14));
          context.fillStyle = "#697870";
          context.font = "9px Manrope, Arial";
          context.fillText(point.item.SALE_MONTH, point.x, height - 17);
        }
      });
    };
    draw();
    const reveal = typeof canvas.animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? animate(canvas, { clipPath: ["inset(0 100% 0 0)", "inset(0)"] }, { duration: .46, ease: [.2, .65, .3, 1] })
      : null;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => { observer.disconnect(); reveal?.cancel(); };
  }, [rows]);

  if (!rows.length) return <div className="dashboard-empty">Sem vendas mensais no período.</div>;
  return <canvas ref={canvasRef} className="general-line-chart" role="img" aria-label="Gráfico da evolução mensal do faturamento" />;
}

function GeneralSalesScreen({ online }: { online: boolean }) {
  const today = new Date();
  const yearStart = inputDate(new Date(today.getFullYear(), 0, 1));
  const todayValue = inputDate(today);
  const [companies, setCompanies] = useState<GeneralSalesCompany[]>([]);
  const [company, setCompany] = useState(0);
  const [dateFrom, setDateFrom] = useState(yearStart);
  const [dateTo, setDateTo] = useState(todayValue);
  const [applied, setApplied] = useState({ from: yearStart, to: todayValue, company: 0 });
  const [data, setData] = useState<GeneralSalesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const cacheKey = `norte-sul-vendas:general-sales:v4:${applied.company}:${applied.from}:${applied.to}`;

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    api<{ rows: GeneralSalesCompany[] }>("/api/sankhya/data?kind=generalSalesCompanies",
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) })
      .then((result) => setCompanies(result.rows))
      .catch(() => { if (!controller.signal.aborted) setCompanies([]); });
    return () => controller.abort();
  }, [online]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setNotice("");
      try {
        if (!online) throw new Error("OFFLINE");
        const params = new URLSearchParams({
          kind: "generalSales",
          dateFrom: applied.from,
          dateTo: applied.to,
        });
        if (applied.company) params.set("company", String(applied.company));
        const result = await api<GeneralSalesData>(`/api/sankhya/data?${params}`,
          { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]) });
        if (controller.signal.aborted) return;
        setData(result);
        try { localStorage.setItem(cacheKey, JSON.stringify(result)); } catch { /* Use the successful response. */ }
      } catch (error) {
        if (controller.signal.aborted) return;
        let cached: GeneralSalesData | null = null;
        try { cached = JSON.parse(localStorage.getItem(cacheKey) || "null") as GeneralSalesData | null; } catch { /* Invalid local cache. */ }
        if (cached) {
          setData(cached);
          setNotice("Exibindo o último monitoramento salvo neste aparelho.");
        } else {
          setData(null);
          setNotice(online
            ? error instanceof ApiError && error.status === 503 ? error.message : "Não foi possível carregar o monitoramento geral."
            : "Conecte-se para carregar este monitoramento pela primeira vez.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [applied, cacheKey, online]);

  const selectPeriod = (from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
    setApplied({ from, to, company });
  };
  const monthStart = currentMonthStart();
  const twelveMonthsStart = inputDate(new Date(today.getFullYear(), today.getMonth() - 11, 1));
  const maxGroup = Math.max(...(data?.groups.map((item) => Number(item.SALES_VALUE)) ?? [0]), 1);
  const groupTotal = data?.groups.reduce((sum, item) => sum + Number(item.SALES_VALUE), 0) ?? 0;
  const formatPeriod = (value: string) => value.split("-").reverse().join("/");
  const confirmedOrders = Number(data?.summary.ORDER_COUNT || 0);
  const openOrders = Number(data?.summary.OPEN_ORDER_COUNT || 0);
  const totalOrders = confirmedOrders + openOrders;

  return (
    <div className="page dashboard-page general-sales-page">
      <header className="mobile-header dashboard-mobile-header">
        <BrandMark compact />
        <div className="page-title"><h1>Visão geral</h1></div>
        <span className={`connection-dot ${online ? "online" : "offline"}`} aria-label={online ? "Online" : "Offline"} />
      </header>
      <header className="desktop-header">
        <h1>Visão geral</h1>
        <span className="sync-badge"><CloudCheck size={15} /> {online ? "Dados do Sankhya" : "Dados salvos"}</span>
      </header>

      <section className="general-sales-filter" aria-label="Filtros do monitoramento geral">
        <div className="dashboard-period-title"><CalendarDays size={19} /><strong>{formatPeriod(applied.from)} a {formatPeriod(applied.to)}</strong></div>
        <div className="dashboard-period-presets">
          <button className={applied.from === monthStart && applied.to === todayValue ? "active" : ""} onClick={() => selectPeriod(monthStart, todayValue)}>Este mês</button>
          <button className={applied.from === yearStart && applied.to === todayValue ? "active" : ""} onClick={() => selectPeriod(yearStart, todayValue)}>Este ano</button>
          <button className={applied.from === twelveMonthsStart && applied.to === todayValue ? "active" : ""} aria-label="Últimos 12 meses" onClick={() => selectPeriod(twelveMonthsStart, todayValue)}>12 meses</button>
        </div>
        <label className="overview-scope">Empresa<select value={company} onChange={(event) => setCompany(Number(event.target.value))}><option value={0}>Todas as empresas</option>{companies.map((item) => <option key={item.CODEMP} value={item.CODEMP}>{item.CODEMP} — {item.NOMEFANTASIA}</option>)}</select></label>
        <label>De<input type="date" value={dateFrom} max={dateTo} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label>Até<input type="date" value={dateTo} min={dateFrom} max={todayValue} onChange={(event) => setDateTo(event.target.value)} /></label>
        <button className="primary dashboard-period-apply" disabled={!dateFrom || !dateTo || dateFrom > dateTo || (dateFrom === applied.from && dateTo === applied.to && company === applied.company)} onClick={() => setApplied({ from: dateFrom, to: dateTo, company })}><Filter size={15} /> Aplicar</button>
      </section>

      {notice && <div className="dashboard-notice"><CloudOff size={16} /> {notice}</div>}
      {loading ? (
        <div className="dashboard-loading"><LoaderCircle className="spin" /><span>Consolidando as vendas...</span></div>
      ) : data ? (
        <>
          <section className="general-kpis" aria-label="Resumo do período">
            <article className="dashboard-kpi general-kpi sales"><span><CircleDollarSign /></span><div><small>Vendas no período</small><strong>{money(Number(data.summary.SALES_VALUE))}</strong><em>{totalOrders.toLocaleString("pt-BR")} pedidos no total</em></div></article>
            <article className="dashboard-kpi general-kpi"><span><FileText /></span><div><small>Bonificação</small><strong>{money(Number(data.summary.BONUS_VALUE ?? 0))}</strong></div></article>
            <article className="dashboard-kpi general-kpi ticket"><span><ClipboardList /></span><div><small>Ticket médio</small><strong>{money(Number(data.summary.AVG_TICKET))}</strong><em>por pedido faturado</em></div></article>
            <article className="dashboard-kpi general-kpi clients"><span><UsersRound /></span><div><small>Clientes atendidos</small><strong>{Number(data.summary.CLIENT_COUNT).toLocaleString("pt-BR")}</strong><em>{Number(data.summary.SELLER_COUNT).toLocaleString("pt-BR")} vendedores</em></div></article>
            <article className="dashboard-kpi general-kpi orders"><span><PackageCheck /></span><div><small>Pedidos faturados</small><strong>{confirmedOrders.toLocaleString("pt-BR")}</strong><em>{totalOrders ? ((confirmedOrders / totalOrders) * 100).toFixed(1).replace(".", ",") : "0,0"}% do total</em></div></article>
          </section>

          <section className="general-monitor-grid">
            <article className="dashboard-card general-monthly-card">
              <div className="dashboard-card-heading"><div><h2>Vendas por mês</h2></div><span className="general-legend"><i /> Valor vendido</span></div>
              <MonthlySalesChart rows={data.monthly} />
            </article>

            <article className="dashboard-card general-pipeline-card">
              <div className="dashboard-card-heading"><div><h2>Status dos pedidos</h2></div></div>
              <div className="general-pipeline-content">
                <div className="general-donut" style={{ background: `conic-gradient(#078454 0 ${totalOrders ? (confirmedOrders / totalOrders) * 360 : 0}deg, #efa85d 0 360deg)` }}>
                  <span><strong>{totalOrders.toLocaleString("pt-BR")}</strong><small>pedidos</small></span>
                </div>
                <div className="pipeline-legend">
                  <div><i className="confirmed" /><span>Faturados</span><strong>{confirmedOrders.toLocaleString("pt-BR")}</strong></div>
                  <div><i className="open" /><span>Em aberto</span><strong>{openOrders.toLocaleString("pt-BR")}</strong></div>
                  <small>{money(Number(data.summary.OPEN_VALUE))} aguardando faturamento</small>
                </div>
              </div>
            </article>

            <article className="dashboard-card general-seller-card">
              <div className="dashboard-card-heading"><div><h2>Ranking de vendedores</h2></div><span className="general-card-tag">Top 10</span></div>
              <div className="general-seller-ranking general-ranking-scroll">
                {data.sellers.slice(0, 10).map((item, index) => <div className="general-seller-row" key={item.CODVEND}><b className={index < 3 ? `podium podium-${index + 1}` : ""}>{index + 1}</b><div><strong>{item.APELIDO}</strong><small>{Number(item.ORDER_COUNT)} pedidos · ticket {money(Number(item.AVG_TICKET))}</small></div><em>{compactMoney(Number(item.SALES_VALUE))}</em></div>)}
                {!data.sellers.length && <div className="dashboard-empty">Nenhum vendedor com vendas.</div>}
              </div>
            </article>

            <article className="dashboard-card general-group-card">
              <div className="dashboard-card-heading"><div><h2>Grupos mais vendidos</h2></div></div>
              <div className="general-group-ranking general-ranking-scroll">
                {data.groups.slice(0, 10).map((item) => <div className="general-group-row" key={item.CODGRUPOPROD}><div><strong>{item.DESCRGRUPOPROD}</strong><em>{compactMoney(Number(item.SALES_VALUE))}</em></div><small>{groupTotal ? ((Number(item.SALES_VALUE) / groupTotal) * 100).toFixed(1).replace(".", ",") : "0,0"}% de participação</small><span><i style={{ width: `${(Number(item.SALES_VALUE) / maxGroup) * 100}%` }} /></span></div>)}
                {!data.groups.length && <div className="dashboard-empty">Nenhum grupo vendido no período.</div>}
              </div>
            </article>

            <article className="dashboard-card general-company-card">
              <div className="dashboard-card-heading"><div><h2>Desempenho por empresa</h2></div><Building2 /></div>
              <div className="general-company-table-wrap">
                <div className="general-company-table general-company-head"><span>Empresa</span><span>Pedidos</span><span>Clientes</span><span>Ticket médio</span><span>Vendas</span><span>Participação</span></div>
                {data.companies.map((item) => {
                  const participation = data.summary.SALES_VALUE ? (Number(item.SALES_VALUE) / Number(data.summary.SALES_VALUE)) * 100 : 0;
                  return <div className="general-company-table general-company-row" key={item.CODEMP}><div className="general-company-name"><b>{String(item.NOMEFANTASIA || "E").charAt(0)}</b><strong>{item.CODEMP} - {item.NOMEFANTASIA}</strong></div><span data-label="Pedidos">{Number(item.ORDER_COUNT).toLocaleString("pt-BR")}</span><span data-label="Clientes">{Number(item.CLIENT_COUNT).toLocaleString("pt-BR")}</span><span data-label="Ticket médio">{money(Number(item.AVG_TICKET))}</span><span data-label="Vendas">{money(Number(item.SALES_VALUE))}</span><span className="company-participation" data-label="Participação"><i><b style={{ width: `${participation}%` }} /></i>{participation.toFixed(1).replace(".", ",")}%</span></div>;
                })}
                {!data.companies.length && <div className="dashboard-empty">Nenhuma venda no período.</div>}
              </div>
            </article>
          </section>
        </>
      ) : null}
    </div>
  );
}

type OverviewFilters = { sellerId: number; from: string; to: string };
function HomeScreen({ sellerName, online, sellers: dashboardSellers, filters, onFiltersChange }: {
  sellerName: string; online: boolean; sellers: DashboardSeller[]; filters: OverviewFilters; onFiltersChange: (filters: OverviewFilters) => void;
}) {
  const [loaded, setLoaded] = useState<{ key: string; data: DashboardData | null } | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { sellerId: selectedSellerId } = filters;
  const [dateFrom, setDateFrom] = useState(filters.from);
  const [dateTo, setDateTo] = useState(filters.to);
  const appliedPeriod = filters;
  const setAppliedPeriod = (period: Pick<OverviewFilters, "from" | "to">) => onFiltersChange({ ...period, sellerId: selectedSellerId });
  const setSelectedSellerId = (id: number) => onFiltersChange({ ...filters, sellerId: id });
  const [detail, setDetail] = useState<DashboardDetailSelection | null>(null);
  const [detailRows, setDetailRows] = useState<ApiRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [generatingReport, setGeneratingReport] = useState(false);
  const [generatingPanelReport, setGeneratingPanelReport] = useState<DashboardPanelReport | null>(null);
  const [reportError, setReportError] = useState("");
  const selectedSellerName = dashboardSellers.find((item) => Number(item.CODVEND) === selectedSellerId)?.APELIDO || sellerName;
  const cacheKey = `norte-sul-vendas:dashboard:v3:${selectedSellerId}:${appliedPeriod.from}:${appliedPeriod.to}`;
  const dashboard = loaded?.key === cacheKey ? loaded.data : null;
  const loading = loaded?.key !== cacheKey || loadingKey === cacheKey;
  const periodLabel = `${displayPeriodDate(appliedPeriod.from)} a ${displayPeriodDate(appliedPeriod.to)}`;

  const selectPeriod = (from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
    setAppliedPeriod({ from, to });
  };

  const selectCurrentMonth = () => {
    const today = new Date();
    selectPeriod(inputDate(new Date(today.getFullYear(), today.getMonth(), 1)), inputDate(today));
  };

  const selectLastThreeMonths = () => {
    const today = new Date();
    const start = new Date(today);
    start.setMonth(start.getMonth() - 3);
    start.setDate(start.getDate() + 1);
    selectPeriod(inputDate(start), inputDate(today));
  };

  const generateCompleteReport = async () => {
    if (!dashboard || generatingReport) return;
    const tab = openPdfTab();
    if (!tab) { setReportError(PDF_POPUP_ERROR); return; }
    setGeneratingReport(true);
    setReportError("");
    try {
      let products: ApiRow[] = dashboard.topProducts;
      let clients: ApiRow[] = dashboard.topClients;
      if (online) {
        try {
          const reportParams = new URLSearchParams({ dateFrom: appliedPeriod.from, dateTo: appliedPeriod.to, seller: String(selectedSellerId) });
          const [productResult, clientResult] = await Promise.all([
            api<{ rows: ApiRow[] }>(`/api/sankhya/data?kind=dashboardProducts&${reportParams}`, { cache: "no-store" }),
            api<{ rows: ApiRow[] }>(`/api/sankhya/data?kind=dashboardClients&${reportParams}`, { cache: "no-store" }),
          ]);
          products = productResult.rows;
          clients = clientResult.rows;
        } catch {
          // O resumo carregado permite gerar o PDF mesmo se a consulta detalhada falhar.
        }
      }
      tab.show(await buildSalesReportPdf({
        dashboard,
        sellerName: selectedSellerName,
        periodLabel,
        dateFrom: appliedPeriod.from,
        dateTo: appliedPeriod.to,
        products,
        clients,
      }));
    } catch (error) {
      tab.close();
      setReportError(error instanceof Error ? error.message : "Não foi possível gerar o relatório agora.");
    } finally {
      setGeneratingReport(false);
    }
  };

  const generatePanelReport = async (kind: DashboardPanelReport) => {
    if (!dashboard || generatingPanelReport || generatingReport) return;
    const tab = openPdfTab();
    if (!tab) { setReportError(PDF_POPUP_ERROR); return; }
    setGeneratingPanelReport(kind);
    setReportError("");
    const cachedRows = (type: DashboardDetailType) => {
      try {
        const key = `norte-sul-vendas:dashboard-detail:v2:${selectedSellerId}:${type}:${appliedPeriod.from}:${appliedPeriod.to}:all:all`;
        return JSON.parse(localStorage.getItem(key) || "null") as ApiRow[] | null;
      } catch {
        return null;
      }
    };
    const loadRows = async (type: DashboardDetailType, fallback: ApiRow[]) => {
      const cached = cachedRows(type);
      if (!online) return cached ?? fallback;
      try {
        const params = new URLSearchParams({
          kind: dashboardDetailKinds[type],
          dateFrom: appliedPeriod.from,
          dateTo: appliedPeriod.to,
          seller: String(selectedSellerId),
          _: String(Date.now()),
        });
        const result = await api<{ rows: ApiRow[] }>(`/api/sankhya/data?${params}`, { cache: "no-store" });
        const key = `norte-sul-vendas:dashboard-detail:v2:${selectedSellerId}:${type}:${appliedPeriod.from}:${appliedPeriod.to}:all:all`;
        localStorage.setItem(key, JSON.stringify(result.rows));
        return result.rows;
      } catch {
        return cached ?? fallback;
      }
    };
    try {
      let rows: ApiRow[] = [];
      let portfolioRows: Array<{ segment: string; rows: ApiRow[] }> = [];
      if (kind === "products") rows = await loadRows("products", dashboard.topProducts);
      if (kind === "clients") rows = await loadRows("clients", dashboard.topClients);
      if (kind === "portfolio") {
        const [newClients, recurringClients, reactivatedClients, inactiveClients] = await Promise.all([
          loadRows("newClients", []),
          loadRows("recurringClients", []),
          loadRows("reactivatedClients", []),
          loadRows("inactiveClients", []),
        ]);
        portfolioRows = [
          { segment: "Clientes novos", rows: newClients },
          { segment: "Clientes recorrentes", rows: recurringClients },
          { segment: "Clientes reativados", rows: reactivatedClients },
          { segment: "Clientes que precisam de atencao", rows: inactiveClients },
        ];
      }
      tab.show(await buildDashboardPanelReportPdf({
        kind,
        dashboard,
        sellerName: selectedSellerName,
        periodLabel,
        dateFrom: appliedPeriod.from,
        dateTo: appliedPeriod.to,
        rows,
        portfolioRows,
      }));
    } catch (error) {
      tab.close();
      setReportError(error instanceof Error ? error.message : "Não foi possível gerar o PDF deste painel.");
    } finally {
      setGeneratingPanelReport(null);
    }
  };

  const panelPdfButton = (kind: DashboardPanelReport, label: string) => (
    <button
      className="panel-pdf-button"
      onClick={() => void generatePanelReport(kind)}
      disabled={generatingPanelReport !== null || generatingReport}
      aria-label={`Gerar PDF de ${label}`}
      title={`Gerar PDF de ${label}`}
    >
      {generatingPanelReport === kind ? <LoaderCircle className="spin" size={14} /> : <FileText size={14} />}
      <span>PDF</span>
    </button>
  );

  const openDashboardDetail = (selection: DashboardDetailSelection) => {
    setDetail(selection);
    window.history.pushState(
      { norteSulVendas: true, view: "home", dialog: "dashboard-detail" } satisfies AppHistoryState,
      "",
      window.location.href,
    );
  };

  const closeDashboardDetail = () => window.history.back();

  useEffect(() => {
    const closeOnBack = (event: PopStateEvent) => {
      const state = event.state as AppHistoryState | null;
      if (state?.dialog !== "dashboard-detail") setDetail(null);
    };
    window.addEventListener("popstate", closeOnBack);
    return () => window.removeEventListener("popstate", closeOnBack);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadDashboard = async () => {
      let cached: DashboardData | null = null;
      try {
        cached = JSON.parse(localStorage.getItem(cacheKey) || "null") as DashboardData | null;
      } catch {
        cached = null;
      }
      setLoaded({ key: cacheKey, data: cached });
      setLoadingKey(cached ? null : cacheKey);
      setError("");
      try {
        if (!online) throw new Error("OFFLINE");
        const params = new URLSearchParams({ kind: "dashboard", dateFrom: appliedPeriod.from, dateTo: appliedPeriod.to, seller: String(selectedSellerId) });
        const result = await api<DashboardData>(`/api/sankhya/data?${params}`,
          { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]) });
        if (controller.signal.aborted) return;
        setLoaded({ key: cacheKey, data: result });
        try { localStorage.setItem(cacheKey, JSON.stringify(result)); } catch { /* The online result is still valid. */ }
      } catch {
        try {
          if (!controller.signal.aborted && cached) {
            setError("Exibindo o último resumo salvo neste aparelho.");
          } else if (!controller.signal.aborted) {
            setError(online ? "Não foi possível carregar o desempenho agora." : "Faça uma carga online para salvar o painel neste aparelho.");
          }
        } catch {
          if (!controller.signal.aborted) setError("Não foi possível carregar o desempenho agora.");
        }
      } finally {
        if (!controller.signal.aborted) setLoadingKey(null);
      }
    };
    void loadDashboard();
    return () => controller.abort();
  }, [appliedPeriod.from, appliedPeriod.to, cacheKey, online, selectedSellerId]);

  useEffect(() => {
    if (!detail) return;
    let cancelled = false;
    const loadDetail = async () => {
      setDetailLoading(true);
      setDetailRows([]);
      setDetailError("");
      const detailCacheKey = `norte-sul-vendas:dashboard-detail:v2:${selectedSellerId}:${detail.type}:${appliedPeriod.from}:${appliedPeriod.to}:${detail.date || "all"}:${detail.groupId || "all"}`;
      try {
        if (!online) throw new Error("OFFLINE");
        const params = new URLSearchParams({
          kind: dashboardDetailKinds[detail.type],
          dateFrom: appliedPeriod.from,
          dateTo: appliedPeriod.to,
          seller: String(selectedSellerId),
        });
        if (detail.date) {
          const [day, month, year] = detail.date.split("/");
          params.set("date", `${year}-${month}-${day}`);
        }
        if (detail.groupId) params.set("group", String(detail.groupId));
        params.set("_", String(Date.now()));
        const result = await api<{ rows: ApiRow[] }>(`/api/sankhya/data?${params}`, { cache: "no-store" });
        if (cancelled) return;
        const validRows = detail.type === "day"
          ? result.rows.every((row) => row.NUNOTA != null && row.NOMEPARC != null)
          : detail.type === "products" || detail.type === "groupProducts"
            ? result.rows.every((row) => row.ENTITY_ID != null && row.ENTITY_NAME != null && row.QUANTITY != null)
            : detail.type === "clients"
              ? result.rows.every((row) => row.ENTITY_ID != null && row.ENTITY_NAME != null && row.AVG_TICKET != null)
              : detail.type === "inactiveClients"
                ? result.rows.every((row) => row.ENTITY_ID != null && row.ENTITY_NAME != null && row.DAYS_WITHOUT_PURCHASE != null)
                : result.rows.every((row) => row.ENTITY_ID != null && row.ENTITY_NAME != null && row.REFERENCE_DATE != null);
        if (!validRows) throw new Error("INVALID_DETAIL_RESPONSE");
        setDetailRows(result.rows);
        localStorage.setItem(detailCacheKey, JSON.stringify(result.rows));
      } catch {
        try {
          const cached = JSON.parse(localStorage.getItem(detailCacheKey) || "null") as ApiRow[] | null;
          if (!cancelled && cached) {
            setDetailRows(cached);
            setDetailError("Exibindo os últimos detalhes salvos neste aparelho.");
          } else if (!cancelled) {
            setDetailError(online ? "Não foi possível carregar os detalhes agora." : "Estes detalhes ainda não foram consultados neste aparelho.");
          }
        } catch {
          if (!cancelled) setDetailError("Não foi possível carregar os detalhes agora.");
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    };
    void loadDetail();
    return () => { cancelled = true; };
  }, [appliedPeriod.from, appliedPeriod.to, detail, online, selectedSellerId]);

  const maxDaily = Math.max(...(dashboard?.dailySales.map((item) => Number(item.SALES_VALUE)) ?? [0]), 1);
  const maxProduct = Math.max(...(dashboard?.topProducts.map((item) => Number(item.QUANTITY)) ?? [0]), 1);
  const groupSalesTotal = dashboard?.salesByGroup.reduce((sum, item) => sum + Number(item.SALES_VALUE), 0) ?? 0;
  const maxGroupSales = Math.max(...(dashboard?.salesByGroup.map((item) => Number(item.SALES_VALUE)) ?? [0]), 1);

  return (
    <div className="page dashboard-page">
      <header className="mobile-header dashboard-mobile-header">
        <BrandMark compact />
        <div className="page-title"><h1>Visão geral</h1></div>
        <div className="dashboard-mobile-actions">
          <button className="icon-button dashboard-report-mobile" onClick={() => void generateCompleteReport()} disabled={!dashboard || loading || generatingReport} aria-label="Gerar relatório completo em PDF" title="Gerar relatório em PDF">
            {generatingReport ? <LoaderCircle className="spin" size={19} /> : <FileText size={19} />}
          </button>
          <span className={`connection-dot ${online ? "online" : "offline"}`} aria-label={online ? "Online" : "Offline"} />
        </div>
      </header>
      <header className="desktop-header">
        <h1>Visão geral</h1>
        <div className="dashboard-header-actions">
          <button className="primary dashboard-report-button" onClick={() => void generateCompleteReport()} disabled={!dashboard || loading || generatingReport}>
            {generatingReport ? <LoaderCircle className="spin" size={17} /> : <FileText size={17} />}
            {generatingReport ? "Gerando relatório..." : "Relatório em PDF"}
          </button>
          <span className={`connection-badge ${online ? "online" : "offline"}`}>{online ? <CloudCheck size={16} /> : <CloudOff size={16} />}{online ? "Dados do Sankhya" : "Dados salvos"}</span>
        </div>
      </header>

      <section className="dashboard-period-filter" aria-label="Período do desempenho">
        <div className="dashboard-period-title"><CalendarDays size={20} /><strong>{periodLabel}</strong></div>
        <div className="dashboard-period-presets">
          <button className={appliedPeriod.from === currentMonthStart() && appliedPeriod.to === inputDate(new Date()) ? "active" : ""} onClick={selectCurrentMonth}>Este mês</button>
          <button aria-label="Últimos 30 dias" onClick={() => selectPeriod(daysAgo(29), inputDate(new Date()))}>30 dias</button>
          <button aria-label="Últimos 3 meses" onClick={selectLastThreeMonths}>3 meses</button>
        </div>
        {dashboardSellers.length > 0 && <label className="overview-scope">Vendedor
          <select value={selectedSellerId} onChange={(event) => setSelectedSellerId(Number(event.target.value))}>
            {dashboardSellers.map((seller) => <option key={seller.CODVEND} value={seller.CODVEND}>{seller.APELIDO}</option>)}
          </select>
        </label>}
        <label>De<input type="date" value={dateFrom} max={dateTo || inputDate(new Date())} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label>Até<input type="date" value={dateTo} min={dateFrom} max={inputDate(new Date())} onChange={(event) => setDateTo(event.target.value)} /></label>
        <button className="primary dashboard-period-apply" disabled={!dateFrom || !dateTo || dateFrom > dateTo || (dateFrom === appliedPeriod.from && dateTo === appliedPeriod.to)} onClick={() => setAppliedPeriod({ from: dateFrom, to: dateTo })}>
          {loading ? <LoaderCircle className="spin" size={17} /> : <Filter size={17} />} Aplicar
        </button>
      </section>

      {error && <div className="dashboard-notice"><CloudOff size={17} /> {error}</div>}
      {reportError && <div className="dashboard-notice"><FileText size={17} /> {reportError}</div>}
      {loading && !dashboard ? (
        <div className="dashboard-loading"><LoaderCircle className="spin" /><span>Calculando seu desempenho...</span></div>
      ) : dashboard ? (
        <>
          <section className="dashboard-kpis" aria-label="Resumo do período">
            <article className="dashboard-kpi featured"><span><CircleDollarSign /></span><div><small>Vendas no período</small><strong>{money(Number(dashboard.summary.SALES_VALUE))}</strong></div></article>
            <article className="dashboard-kpi"><span><FileText /></span><div><small>Bonificação</small><strong>{dashboard.summary.BONUS_VALUE == null ? "—" : money(Number(dashboard.summary.BONUS_VALUE))}</strong></div></article>
            <article className="dashboard-kpi"><span><ShoppingBag /></span><div><small>Notas de venda</small><strong>{dashboard.summary.ORDER_COUNT}</strong></div></article>
            <article className="dashboard-kpi"><span><ClipboardList /></span><div><small>Ticket médio</small><strong>{money(Number(dashboard.summary.AVG_TICKET))}</strong><em>por pedido</em></div></article>
            <article className="dashboard-kpi"><span><UsersRound /></span><div><small>Clientes atendidos</small><strong>{dashboard.summary.CLIENT_COUNT}</strong></div></article>
          </section>

          <section className="dashboard-grid">
            <article className="dashboard-card sales-chart-card">
              <div className="dashboard-card-heading"><h2>Vendas por dia</h2>{panelPdfButton("evolution", "Evolução das vendas")}</div>
              {dashboard.dailySales.length ? (
                <div className="sales-bars" aria-label="Gráfico diário de vendas">
                  {dashboard.dailySales.map((item) => (
                    <button className="sales-bar-item" key={item.SALE_DATE} title={`${item.SALE_DATE}: ${money(Number(item.SALES_VALUE))}. Abrir notas do dia.`} onClick={() => openDashboardDetail({ type: "day", date: item.SALE_DATE })}>
                      <span>{compactMoney(Number(item.SALES_VALUE)).replace(/^R\$\s*/, "")}</span>
                      <div><i style={{ height: `${Math.max(8, (Number(item.SALES_VALUE) / maxDaily) * 100)}%` }} /></div>
                      <small>{item.SALE_DATE.slice(0, 5)}</small>
                    </button>
                  ))}
                </div>
              ) : <div className="dashboard-empty">Nenhuma venda faturada neste período.</div>}
            </article>

            <article className="dashboard-card product-ranking-card">
              <div className="dashboard-card-heading"><h2>Produtos mais vendidos</h2><span className="dashboard-card-actions">{panelPdfButton("products", "Mix de vendas")}<button onClick={() => openDashboardDetail({ type: "products" })}>Ver detalhes <ArrowRight size={14} /></button></span></div>
              {dashboard.topProducts.length ? (
                <div className="ranking-list">
                  {dashboard.topProducts.map((item, index) => (
                    <div className="ranking-row" key={`${item.CODPROD}-${index}`}>
                      <b>{index + 1}</b><div><strong>{item.DESCRPROD}</strong><small>Cód. {item.CODPROD} · {Number(item.QUANTITY).toLocaleString("pt-BR")} un.</small><span><i style={{ width: `${Math.max(6, (Number(item.QUANTITY) / maxProduct) * 100)}%` }} /></span></div><em>{money(Number(item.SALES_VALUE))}</em>
                    </div>
                  ))}
                </div>
              ) : <div className="dashboard-empty">Nenhum produto vendido neste período.</div>}
            </article>

            <article className="dashboard-card group-sales-card">
              <div className="dashboard-card-heading"><h2>Vendas por grupo</h2>{panelPdfButton("groups", "Grupos de produtos")}</div>
              {dashboard.salesByGroup.length ? (
                <div className="group-sales-bars">
                  {dashboard.salesByGroup.map((item) => {
                    const value = Number(item.SALES_VALUE);
                    const share = groupSalesTotal ? (value / groupSalesTotal) * 100 : 0;
                    return (
                      <button className="group-sales-row" key={item.CODGRUPOPROD} onClick={() => openDashboardDetail({ type: "groupProducts", groupId: Number(item.CODGRUPOPROD), groupName: String(item.DESCRGRUPOPROD) })} title={`Ver produtos vendidos do grupo ${item.DESCRGRUPOPROD}`}>
                        <div><strong>{item.DESCRGRUPOPROD}</strong><small>{share.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% de participação</small></div>
                        <em>{money(value)}</em>
                        <span><i style={{ width: `${Math.max(2, (value / maxGroupSales) * 100)}%` }} /></span>
                      </button>
                    );
                  })}
                </div>
              ) : <div className="dashboard-empty">Nenhuma venda por grupo neste período.</div>}
            </article>

            <article className="dashboard-card clients-ranking-card">
              <div className="dashboard-card-heading"><h2>Principais clientes</h2><span className="dashboard-card-actions">{panelPdfButton("clients", "Relacionamento com clientes")}<button onClick={() => openDashboardDetail({ type: "clients" })}>Ver detalhes <ArrowRight size={14} /></button></span></div>
              {dashboard.topClients.length ? (
                <div className="client-ranking-list">
                  {dashboard.topClients.map((item, index) => (
                    <div key={item.CODPARC}><b>{index + 1}</b><span><strong>{item.NOMEPARC}</strong><small>{item.ORDER_COUNT} {Number(item.ORDER_COUNT) === 1 ? "pedido" : "pedidos"}</small></span><em>{money(Number(item.SALES_VALUE))}</em></div>
                  ))}
                </div>
              ) : <div className="dashboard-empty">Nenhum cliente faturado neste período.</div>}
            </article>
          </section>

          <section className="dashboard-secondary-grid">
            <article className="dashboard-card client-portfolio-card">
              <div className="dashboard-card-heading"><h2>Carteira de clientes</h2>{panelPdfButton("portfolio", "Carteira de clientes")}</div>
              <div className="portfolio-indicators">
                <button onClick={() => openDashboardDetail({ type: "newClients" })}><span><UserRound /></span><div><small>Clientes novos</small><strong>{Number(dashboard.clientPortfolio.NEW_CLIENTS)}</strong></div><ArrowRight className="portfolio-card-arrow" /></button>
                <button onClick={() => openDashboardDetail({ type: "recurringClients" })}><span><UsersRound /></span><div><small>Clientes recorrentes</small><strong>{Number(dashboard.clientPortfolio.RECURRING_CLIENTS)}</strong></div><ArrowRight className="portfolio-card-arrow" /></button>
                <button onClick={() => openDashboardDetail({ type: "reactivatedClients" })}><span><RefreshCw /></span><div><small>Clientes reativados</small><strong>{Number(dashboard.clientPortfolio.REACTIVATED_CLIENTS)}</strong></div><ArrowRight className="portfolio-card-arrow" /></button>
                <button className="attention" onClick={() => openDashboardDetail({ type: "inactiveClients" })}><span><CalendarDays /></span><div><small>Precisam de atenção</small><strong>{Number(dashboard.clientPortfolio.INACTIVE_30)}</strong><em>30+ dias sem comprar</em></div><ArrowRight className="portfolio-card-arrow" /></button>
              </div>
              <div className="portfolio-attention-strip">
                <div><strong>Tempo sem comprar</strong><span><small>60+ dias <b>{Number(dashboard.clientPortfolio.INACTIVE_60)}</b></small><small>90+ dias <b>{Number(dashboard.clientPortfolio.INACTIVE_90)}</b></small></span></div>
              </div>
            </article>
          </section>
        </>
      ) : null}
      {detail && (
        <DashboardDetailPanel
          selection={detail}
          rows={detailRows}
          loading={detailLoading}
          error={detailError}
          periodLabel={periodLabel}
          onClose={closeDashboardDetail}
        />
      )}
    </div>
  );
}

function DashboardDetailPanel({
  selection,
  rows,
  loading,
  error,
  periodLabel,
  onClose,
}: {
  selection: DashboardDetailSelection;
  rows: ApiRow[];
  loading: boolean;
  error: string;
  periodLabel: string;
  onClose: () => void;
}) {
  const title = selection.type === "day"
    ? `Pedidos de ${selection.date}`
    : selection.type === "products"
      ? "Mix de vendas completo"
      : selection.type === "groupProducts"
        ? `Produtos vendidos — ${selection.groupName}`
        : selection.type === "clients"
        ? "Relacionamento completo"
        : selection.type === "newClients"
          ? "Clientes novos"
          : selection.type === "recurringClients"
            ? "Clientes recorrentes"
            : selection.type === "reactivatedClients"
              ? "Clientes reativados"
              : "Clientes que precisam de atenção";
  const productDetail = selection.type === "products" || selection.type === "groupProducts";
  const clientSegment = selection.type === "newClients" || selection.type === "recurringClients" || selection.type === "reactivatedClients";
  const total = rows.reduce((sum, row) => sum + Number(row.SALES_VALUE ?? row.VLRNOTA ?? 0), 0);
  const quantity = rows.reduce((sum, row) => sum + Number(row.QUANTITY ?? 0), 0);

  return (
    <div className="dashboard-detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="dashboard-detail-panel" role="dialog" aria-modal="true" aria-labelledby="dashboard-detail-title">
        <header>
          <div><h2 id="dashboard-detail-title">{title}</h2><p>{selection.type === "day" ? "Notas de venda confirmadas no dia selecionado." : selection.type === "inactiveClients" ? "Clientes da sua carteira sem comprar há 30 dias ou mais." : clientSegment ? `Clientes classificados no período de ${periodLabel}.` : periodLabel}</p></div>
          <button className="modal-close" onClick={onClose} aria-label="Fechar painel"><X size={20} /></button>
        </header>

        {error && <div className="dashboard-detail-notice"><CloudOff size={16} /> {error}</div>}
        <section className="dashboard-detail-summary">
          <article><small>{selection.type === "day" ? "Pedidos" : selection.type === "inactiveClients" ? "Clientes que precisam de atenção" : clientSegment ? "Clientes" : "Registros"}</small><strong>{rows.length}</strong></article>
          {productDetail && <article><small>Unidades vendidas</small><strong>{quantity.toLocaleString("pt-BR")}</strong></article>}
          {selection.type !== "inactiveClients" && <article><small>Valor total</small><strong>{money(total)}</strong></article>}
        </section>

        <div className="dashboard-detail-content">
          {loading ? <div className="dashboard-detail-empty"><LoaderCircle className="spin" /> Carregando detalhes...</div> : selection.type === "day" ? (
            <div className="detail-order-list">
              {rows.map((row) => (
                <article key={String(row.NUNOTA)}>
                  <span className="order-icon"><ShoppingBag size={18} /></span>
                  <div><strong>{String(row.NOMEPARC)}</strong><small>Nota {String(row.NUMNOTA || row.NUNOTA)} · Cliente {String(row.CODPARC)}</small></div>
                  <em>{money(Number(row.VLRNOTA || 0))}</em>
                </article>
              ))}
            </div>
          ) : productDetail ? (
            <div className="detail-ranking-list">
              {rows.map((row, index) => (
                <article key={String(row.ENTITY_ID)}><b>{index + 1}</b><div><strong>{String(row.ENTITY_NAME)}</strong><small>Cód. {String(row.ENTITY_ID)} · {Number(row.QUANTITY).toLocaleString("pt-BR")} unidades</small></div><em>{money(Number(row.SALES_VALUE || 0))}</em></article>
              ))}
            </div>
          ) : selection.type === "clients" ? (
            <div className="detail-ranking-list">
              {rows.map((row, index) => (
                <article key={String(row.ENTITY_ID)}><b>{index + 1}</b><div><strong>{String(row.ENTITY_NAME)}</strong><small>Cód. {String(row.ENTITY_ID)} · {String(row.ORDER_COUNT)} {Number(row.ORDER_COUNT) === 1 ? "pedido" : "pedidos"}</small></div><em>{money(Number(row.SALES_VALUE || 0))}</em></article>
              ))}
            </div>
          ) : clientSegment ? (
            <div className="detail-client-segment-list">
              {rows.map((row) => (
                <article key={String(row.ENTITY_ID)}>
                  <span className="client-avatar"><UserRound size={18} /></span>
                  <div><strong>{String(row.ENTITY_NAME)}</strong><small>Cód. {String(row.ENTITY_ID)} · {selection.type === "newClients" ? `Primeira compra: ${String(row.REFERENCE_DATE)}` : selection.type === "recurringClients" ? `Compra no período: ${String(row.REFERENCE_DATE)} · Anterior: ${String(row.PREVIOUS_PURCHASE)}` : `Reativado em: ${String(row.REFERENCE_DATE)} · ${Number(row.DAYS_TO_RETURN)} dias de intervalo`}</small></div>
                  <em>{money(Number(row.SALES_VALUE || 0))}</em>
                </article>
              ))}
            </div>
          ) : (
            <div className="detail-inactive-list">
              {rows.map((row) => (
                <article key={String(row.ENTITY_ID)}>
                  <span className="client-avatar"><Building2 size={18} /></span>
                  <div><strong>{String(row.ENTITY_NAME)}</strong><small>Cód. {String(row.ENTITY_ID)} · Última compra: {row.LAST_PURCHASE ? String(row.LAST_PURCHASE) : "Sem histórico"}</small></div>
                  <em>{Number(row.DAYS_WITHOUT_PURCHASE) >= 99999 ? "Sem compra" : `${Number(row.DAYS_WITHOUT_PURCHASE)} dias`}</em>
                </article>
              ))}
            </div>
          )}
          {!loading && !rows.length && <div className="dashboard-detail-empty">Nenhuma informação encontrada para este filtro.</div>}
        </div>
      </aside>
    </div>
  );
}

function OrdersScreen({
  currentUserId,
  orders,
  invoiceTotals,
  loading,
  drafts,
  offlineData,
  online,
  canAnalyzeSellers,
  sellers,
  currentSellerId,
  currentSellerName,
  selectedSellerId,
  appliedFrom,
  appliedTo,
  onNew,
  onDuplicate,
  onDeleteDraft,
  onDraftSent,
  onResume,
  onPeriodChange,
}: {
  currentUserId: number;
  orders: ApiRow[];
  invoiceTotals?: InvoiceTotals;
  loading: boolean;
  drafts: OrderDraft[];
  offlineData: OfflineSnapshot | null;
  online: boolean;
  canAnalyzeSellers: boolean;
  sellers: DashboardSeller[];
  currentSellerId: number;
  currentSellerName: string;
  selectedSellerId: number;
  appliedFrom: string;
  appliedTo: string;
  onNew: (sellerId?: number, sellerName?: string) => void;
  onDuplicate: (draft: OrderDraft) => Promise<void>;
  onDeleteDraft: (id: string) => void;
  onDraftSent: (id: string | undefined, draftId: string) => void;
  onResume: (draft: OrderDraft) => void;
  onPeriodChange: (dateFrom: string, dateTo: string, sellerId: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [showPeriod, setShowPeriod] = useState(false);
  const [dateFrom, setDateFrom] = useState(appliedFrom);
  const [dateTo, setDateTo] = useState(appliedTo);
  const [draftMenuId, setDraftMenuId] = useState<string | null>(null);
  const [draftPendingDeletion, setDraftPendingDeletion] = useState<OrderDraft | null>(null);
  const [draftPendingSend, setDraftPendingSend] = useState<OrderDraft | null>(null);
  const [sendingDraft, setSendingDraft] = useState(false);
  const [draftSendError, setDraftSendError] = useState("");
  const [reportingDraftKey, setReportingDraftKey] = useState<string | null>(null);
  const [draftReportError, setDraftReportError] = useState("");
  const [draftReportNeedsRefresh, setDraftReportNeedsRefresh] = useState(false);
  const [openingOrderDocument, setOpeningOrderDocument] = useState<string | null>(null);
  const [orderDocumentError, setOrderDocumentError] = useState("");
  const [duplicateSource, setDuplicateSource] = useState<OrderDraft | null>(null);
  const [loadingDuplicate, setLoadingDuplicate] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const duplicateLoadingRef = useRef(false);
  useEffect(() => {
    if (!online || !navigator.serviceWorker?.controller) return;
    const timer = window.setTimeout(() => { void loadOrderPdfEngine().catch(() => {}); }, 1500);
    return () => window.clearTimeout(timer);
  }, [online]);
  const duplicateSentOrder = async (order: ApiRow) => {
    if (duplicateLoadingRef.current || !online) return;
    duplicateLoadingRef.current = true;
    setDraftMenuId(null); setDuplicateError(''); setLoadingDuplicate(true);
    try {
      setDuplicateSource(await loadOrderForDuplication(Number(order.NUNOTA), currentUserId, currentSellerId));
    } catch (e) { setDuplicateError(e instanceof Error ? e.message : 'Não foi possível consultar os itens do pedido.'); }
    finally { duplicateLoadingRef.current = false; setLoadingDuplicate(false); }
  };
  const applySuggestedPeriod = (from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
    onPeriodChange(from, to, selectedSellerId);
    setShowPeriod(false);
  };
  const lastThreeMonthsStart = () => {
    const start = new Date();
    start.setMonth(start.getMonth() - 3);
    start.setDate(start.getDate() + 1);
    return inputDate(start);
  };
  const sellerNameForDraft = (draft: OrderDraft) => draft.sellerName
    || sellers.find((seller) => Number(seller.CODVEND) === Number(draft.sellerId || currentSellerId))?.APELIDO
    || currentSellerName;
  const filtered = orders.filter((order) => {
    const matchesSearch = `${order.NUNOTA} ${order.NUMNOTA} ${order.CODPARC} ${order.NOMEPARC}`.toLowerCase().includes(query.toLowerCase());
    const state = isOrderBilled(order) ? "Faturados" : "Aguardando";
    return matchesSearch && filter !== "Rascunhos" && (filter === "Todos" || filter === state);
  });
  const filteredDrafts = drafts.filter((draft) => {
    const matchesSearch = `${draft.partner.NOMEPARC} ${draft.partner.CODPARC} ${draft.sellerName || ""}`.toLowerCase().includes(query.toLowerCase());
    return matchesSearch && (filter === "Todos" || filter === "Rascunhos");
  });
  const sendDraft = async () => {
    if (!draftPendingSend) return;
    setSendingDraft(true);
    setDraftSendError("");
    try {
      await api("/api/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: draftPendingSend }),
      });
      const result = await api<{ orderId?: string }>("/api/sankhya/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partner: draftPendingSend.partner.CODPARC,
          operation: Number(draftPendingSend.operation),
          negotiation: Number(draftPendingSend.negotiation),
          priceCode: Number(draftPendingSend.priceCode),
          company: Number(draftPendingSend.companyCode),
          seller: Number(draftPendingSend.sellerId || currentSellerId),
          observation: draftPendingSend.observation,
          items: draftPendingSend.cart.map((item) => ({
            product: Number(item.CODPROD), quantity: item.quantity, unitPrice: Number(item.VLRVENDA),
            adjustmentPercent: itemAdjustment(item),
            promotionId: item.promotionId, promotionalPrice: item.promotionalPrice,
            volume: item.CODVOL, location: Number(item.CODLOCAL), control: item.CONTROLE, priceTable: Number(item.NUTAB),
          })),
        }),
      });
      if (!result.orderId) throw new Error("Envio sem confirmação do número do pedido. Rascunho preservado; confira no Sankhya antes de reenviar.");
      onDraftSent(result.orderId, draftPendingSend.id);
      setDraftPendingSend(null);
    } catch (err) {
      setDraftSendError(err instanceof Error ? err.message : "Falha no envio.");
    } finally {
      setSendingDraft(false);
    }
  };
  const reportDraft = async (draft: OrderDraft, withReference = false) => {
    setDraftReportNeedsRefresh(false);
    let tab: ReturnType<typeof openOrderReportPreview> | undefined;
    const reportKey = `${draft.id}:${withReference ? "barcode" : "standard"}`;
    setReportingDraftKey(reportKey);
    setDraftReportError("");
    try {
      tab = openOrderReportPreview();
      let reportDraftData = draft;
      if (withReference) {
        const references = new Map<number, string>();
        (offlineData?.products ?? []).forEach((product) => {
          if (product.REFERENCIA) references.set(Number(product.CODPROD), String(product.REFERENCIA));
        });
        const missingCodes = [...new Set(draft.cart
          .filter((item) => !item.REFERENCIA && !references.has(Number(item.CODPROD)))
          .map((item) => Number(item.CODPROD))
          .filter((code) => code > 0))];
        if (online && missingCodes.length) {
          const result = await api<{ rows: Array<{ CODPROD: number; REFERENCIA?: string | null }> }>(
            `/api/sankhya/data?kind=productReferences&products=${missingCodes.join(",")}`,
          );
          result.rows.forEach((product) => {
            if (product.REFERENCIA) references.set(Number(product.CODPROD), String(product.REFERENCIA));
          });
        }
        reportDraftData = {
          ...draft,
          cart: draft.cart.map((item) => ({
            ...item,
            REFERENCIA: item.REFERENCIA || references.get(Number(item.CODPROD)) || null,
          })),
        };
      }
      tab.show(await buildOrderReportPdf(reportDraftData, sellerNameForDraft(draft), withReference),
        orderReportFilename(reportDraftData.partner.NOMEPARC, reportDraftData.updatedAt));
    } catch (err) {
      tab?.close();
      setDraftReportNeedsRefresh(err instanceof PdfModuleUnavailable);
      setDraftReportError(err instanceof DOMException && err.name === "AbortError"
        ? "A geração do PDF foi interrompida. Tente abrir o relatório novamente."
        : err instanceof Error ? err.message : "Não foi possível gerar o relatório.");
    } finally {
      setReportingDraftKey(null);
    }
  };
  const reportSentOrder = async (order: ApiRow, withReference = false) => {
    setDraftReportNeedsRefresh(false);
    setDraftMenuId(null);
    let tab: ReturnType<typeof openOrderReportPreview> | undefined;
    setDraftReportError("");
    setReportingDraftKey(`pedido-${order.NUNOTA}`);
    try {
      tab = openOrderReportPreview();
      const result = await api<{ draft: OrderDraft }>(`/api/sankhya/order-report?nunota=${Number(order.NUNOTA)}`, { cache: "no-store" });
      tab.show(await buildOrderReportPdf(result.draft, result.draft.sellerName || "", withReference),
        orderReportFilename(result.draft.partner.NOMEPARC, result.draft.updatedAt));
    } catch (error) {
      tab?.close();
      setDraftReportNeedsRefresh(error instanceof PdfModuleUnavailable);
      setDraftReportError(error instanceof DOMException && error.name === "AbortError"
        ? "A geração do PDF foi interrompida. Tente abrir o relatório novamente."
        : error instanceof Error ? error.message : "Não foi possível gerar o relatório.");
    } finally {
      setReportingDraftKey(null);
    }
  };
  const openOrderPdf = async (order: ApiRow, action: "danfe" | "boleto") => {
    const key = `${order.NUNOTA}:${action}`;
    const orderId = Number(order.NUNOTA);
    const { title, filename } = orderDocumentInfo(orderId, action);
    let tab: ReturnType<typeof openOrderReportPreview> | undefined;
    setOpeningOrderDocument(key);
    setOrderDocumentError("");
    try {
      tab = openOrderReportPreview(title);
      tab.show(await fetchOrderPdf(orderId, action), filename);
    } catch (error) {
      tab?.close();
      setOrderDocumentError(error instanceof Error ? error.message : "Não foi possível abrir o documento.");
    } finally {
      setOpeningOrderDocument(null);
    }
  };

  return (
    <div className="page orders-page">
      <header className="mobile-header">
        <BrandMark compact />
        <div className="page-title"><h1>Pedidos</h1></div>
      </header>
      <header className="desktop-header">
        <h1>Pedidos</h1>
        <button className="primary" onClick={() => onNew(selectedSellerId, sellers.find((seller) => Number(seller.CODVEND) === selectedSellerId)?.APELIDO)}><Plus size={19} /> Novo pedido</button>
      </header>

      <div className="orders-controls">
      <div className="search-row">
        <label className="search-box"><Search size={18} aria-hidden="true" /><input aria-label="Buscar pedido, cliente ou código" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar pedidos" /></label>
        <button className={`filter-button ${showPeriod ? "active" : ""}`} onClick={() => setShowPeriod((current) => !current)} aria-expanded={showPeriod} aria-controls="orders-period">
          <CalendarDays size={17} /><span>Período</span>
        </button>
      </div>
      {canAnalyzeSellers && (
        <section className="orders-seller-switch">
          <label><span>Vendedor</span><select value={selectedSellerId} disabled={!online || sellers.length === 0} onChange={(event) => {
            const nextSellerId = Number(event.target.value);
            onPeriodChange(appliedFrom, appliedTo, nextSellerId);
          }}>
            {!sellers.some((seller) => Number(seller.CODVEND) === selectedSellerId) && <option value={selectedSellerId} disabled>{selectedSellerId === currentSellerId ? currentSellerName : `Vendedor ${selectedSellerId}`}</option>}
            {sellers.map((seller) => <option key={seller.CODVEND} value={seller.CODVEND}>{seller.APELIDO}</option>)}
          </select></label>
        </section>
      )}
      </div>

      {showPeriod && (
        <section className="period-filter" id="orders-period" aria-label="Filtrar por período">
          <div className="period-filter-presets" aria-label="Períodos sugeridos">
            <button className={dateFrom === currentMonthStart() && dateTo === inputDate(new Date()) ? "active" : ""} onClick={() => applySuggestedPeriod(currentMonthStart(), inputDate(new Date()))}>Este mês</button>
            <button onClick={() => applySuggestedPeriod(daysAgo(29), inputDate(new Date()))}>Últimos 30 dias</button>
            <button onClick={() => applySuggestedPeriod(lastThreeMonthsStart(), inputDate(new Date()))}>Últimos 3 meses</button>
          </div>
          <label>De<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label>Até<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
          <button className="primary" disabled={!dateFrom || !dateTo || dateFrom > dateTo} onClick={() => {
            onPeriodChange(dateFrom, dateTo, selectedSellerId);
            setShowPeriod(false);
          }}>Aplicar</button>
        </section>
      )}

      <section className="metrics" aria-label="Resumo dos pedidos">
        <Metric icon={<CircleDollarSign />} label="Vendas faturadas" value={invoiceTotals ? money(Number(invoiceTotals.SALES_VALUE)) : "—"} />
        <Metric icon={<FileText />} label="Bonificação faturada" value={invoiceTotals ? money(Number(invoiceTotals.BONUS_VALUE)) : "—"} />
        <Metric icon={<CheckCircle2 />} label="Faturados" value={String(orders.filter(isOrderBilled).length)} />
        <Metric blue icon={<FileText />} label="Rascunhos" value={String(drafts.length)} />
      </section>

      <div className="filter-chips" role="group" aria-label="Situação dos pedidos">
        {["Todos", "Faturados", "Rascunhos", "Aguardando"].map((item) => (
          <button key={item} className={filter === item ? "active" : ""} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>
        ))}
      </div>

      {draftReportError && <div className="global-error" role="alert">
        {draftReportError}
        {draftReportNeedsRefresh && online && <button type="button" className="secondary" onClick={() => window.location.reload()}>Atualizar app</button>}
      </div>}
      {orderDocumentError && <div className="global-error" role="alert">{orderDocumentError}</div>}
      {loadingDuplicate && <p className="client-detail-status" role="status"><LoaderCircle size={17} className="spin" /> Carregando pedido para duplicar…</p>}
      {duplicateError && <div className="global-error" role="alert">{duplicateError}</div>}
      {filteredDrafts.length > 0 && <section className="orders-section" aria-label="Rascunhos">
        <div className="orders-list-heading"><h2>Rascunhos</h2><span>{filteredDrafts.length}</span></div>
        <div className="order-list">
          {filteredDrafts.map((draft) => (
            <article className="order-card orders-entry orders-entry-draft" key={draft.id}>
              <div className="order-client orders-entry-client"><strong title={`${draft.partner.CODPARC} - ${draft.partner.NOMEPARC}`}>{draft.partner.CODPARC} - {draft.partner.NOMEPARC}</strong><div className="orders-entry-meta"><span title={`Vendedor: ${sellerNameForDraft(draft)}`}>{sellerNameForDraft(draft)}</span><time title="Última alteração">{new Date(draft.updatedAt).toLocaleDateString("pt-BR")}</time></div></div>
              <strong className="orders-entry-total">{money(cartTotal(draft.cart))}</strong>
              <div className="orders-entry-action"><button className="secondary orders-resume" onClick={() => onResume({ ...draft, sellerName: sellerNameForDraft(draft) })}>Continuar <ChevronRight size={15} /></button></div>
              <div className="draft-actions">
                <button type="button" className="draft-menu-trigger" aria-label="Mais opções do rascunho" aria-expanded={draftMenuId === draft.id} onClick={() => setDraftMenuId(current => current === draft.id ? null : draft.id)}><MoreVertical size={20} /></button>
                {draftMenuId === draft.id && (
                  <OrderActionsMenu title="Opções do rascunho" onClose={() => setDraftMenuId(null)}>
                    <button type="button" className="draft-report" disabled={reportingDraftKey !== null} onClick={() => {
                      setDraftMenuId(null);
                      void reportDraft(draft);
                    }}>{reportingDraftKey === `${draft.id}:standard` ? <LoaderCircle className="spin" size={14} /> : <FileText size={14} />} Relatório do pedido</button>
                    <button type="button" className="draft-report" disabled={reportingDraftKey !== null} onClick={() => {
                      setDraftMenuId(null);
                      void reportDraft(draft, true);
                    }}>{reportingDraftKey === `${draft.id}:barcode` ? <LoaderCircle className="spin" size={14} /> : <Barcode size={14} />} Pedido com Código de barras</button>
                    <button type="button" className="send-draft" disabled={!online || !draft.cart.length} onClick={() => {
                      setDraftPendingSend({ ...draft, sellerName: sellerNameForDraft(draft) });
                      setDraftSendError("");
                      setDraftMenuId(null);
                    }}><Send size={14} /> Enviar</button>
                    <button type="button" className="draft-report" onClick={() => { setDraftMenuId(null); setDuplicateError(''); setDuplicateSource({ ...draft, sellerName: sellerNameForDraft(draft) }); }}><Copy size={14} /> Duplicar pedido</button>
                    <button type="button" className="danger" onClick={() => {
                      setDraftPendingDeletion(draft);
                      setDraftMenuId(null);
                    }}>Excluir rascunho</button>
                  </OrderActionsMenu>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>}
      {filter !== "Rascunhos" && (loading || filtered.length > 0) && <section className="orders-section" aria-label="Pedidos enviados">
        <div className="orders-list-heading"><h2>{filter === "Todos" ? "Enviados" : filter}</h2>{!loading && <span>{filtered.length}</span>}</div>
        <div className="order-list">
          {loading ? <div className="empty-state" role="status"><LoaderCircle className="spin" /> Carregando pedidos…</div> : filtered.map((order) => {
            const billed = isOrderBilled(order);
            const conference = orderConferenceLabel(order);
            return <article className="order-card orders-entry orders-entry-sent" key={String(order.NUNOTA)}>
              <div className="order-client orders-entry-client">
                <strong title={`${order.CODPARC} - ${order.NOMEPARC}`}>{String(order.CODPARC)} - {String(order.NOMEPARC)}</strong>
                <div className="orders-entry-meta"><span className="order-code">PED-{String(order.NUNOTA)}</span><span>{Number(order.CODTIPOPER) === 6 ? "Bonificação" : "Pedido de venda"}</span></div>
                <div className="orders-entry-meta orders-entry-dates"><span>Negociação: {sankhyaDate(order.DTNEG)}</span>{billed && order.DTFAT && <span>Faturamento: {sankhyaDate(order.DTFAT)}</span>}</div>
              </div>
              <strong className="orders-entry-total">{money(Number(order.VLRNOTA || 0))}</strong>
              <div className="order-status-group"><span className={`status ${billed ? "sent" : "waiting"}`}>
                {billed ? <><CheckCircle2 size={14} aria-hidden="true" /> Faturado</> : conference}
              </span>{billed && order.STATUS_CONFERENCIA && conference !== "Conferido" && <small title="Conferência">{conference}</small>}</div>
              {(canDownloadOrderNfe(order) || canDownloadOrderBoleto(order)) && (
                <div className="order-document-links">
                  {canDownloadOrderNfe(order) && <button disabled={!online || openingOrderDocument !== null} aria-label="Abrir DANFE" onClick={() => void openOrderPdf(order, "danfe")}>{openingOrderDocument === `${order.NUNOTA}:danfe` ? <LoaderCircle className="spin" size={15} /> : <FileText size={15} />} DANFE</button>}
                  {canDownloadOrderBoleto(order) && <button disabled={!online || openingOrderDocument !== null} aria-label="Abrir boleto" onClick={() => void openOrderPdf(order, "boleto")}>{openingOrderDocument === `${order.NUNOTA}:boleto` ? <LoaderCircle className="spin" size={15} /> : <Barcode size={15} />} Boleto</button>}
                </div>
              )}
              <div className="draft-actions sent-order-actions">
                <button type="button" className="draft-menu-trigger" aria-label={`Mais opções do pedido ${order.NUNOTA}`} aria-expanded={draftMenuId === `pedido-${order.NUNOTA}`} onClick={() => setDraftMenuId(current => current === `pedido-${order.NUNOTA}` ? null : `pedido-${order.NUNOTA}`)}><MoreVertical size={20} /></button>
                {draftMenuId === `pedido-${order.NUNOTA}` && <OrderActionsMenu title={`Opções do pedido ${order.NUNOTA}`} onClose={() => setDraftMenuId(null)}>
                  <button type="button" className="draft-report" disabled={!online || reportingDraftKey !== null} onClick={() => void reportSentOrder(order)}><FileText size={14} /> Relatório do pedido</button>
                  <button type="button" className="draft-report" disabled={!online || reportingDraftKey !== null} onClick={() => void reportSentOrder(order, true)}><Barcode size={14} /> Pedido com Código de barras</button>
                  <button type="button" className="draft-report" disabled={!online || loadingDuplicate} onClick={() => void duplicateSentOrder(order)}><Copy size={14} /> Duplicar pedido</button>
                  {!online && <small>Conecte-se para consultar os itens do pedido.</small>}
                </OrderActionsMenu>}
              </div>
            </article>;
          })}
        </div>
      </section>}
      {(!loading || filter === "Rascunhos") && !filtered.length && !filteredDrafts.length && <div className="empty-state orders-empty">{filter === "Rascunhos" ? "Nenhum rascunho encontrado." : "Nenhum pedido encontrado."}</div>}
      {duplicateSource && <DuplicateOrderPanel source={duplicateSource} userId={currentUserId} sessionSellerId={currentSellerId} sellerId={Number(duplicateSource.sellerId || currentSellerId)} sellerName={sellerNameForDraft(duplicateSource)} online={online} offlineData={offlineData} onClose={() => setDuplicateSource(null)} onDuplicate={onDuplicate} />}
      {draftPendingDeletion && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Excluir rascunho">
          <div className="confirm-modal draft-delete-modal">
            <button className="modal-close" onClick={() => setDraftPendingDeletion(null)} aria-label="Fechar"><X size={20} /></button>
            <span className="confirm-icon draft-delete-icon"><FileText size={27} /></span>
            <h2>Excluir este rascunho?</h2>
            <p>O pedido de <strong>{draftPendingDeletion.partner.NOMEPARC}</strong> será removido deste dispositivo e não poderá ser recuperado.</p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setDraftPendingDeletion(null)}>Cancelar</button>
              <button className="primary draft-delete-action" onClick={() => {
                onDeleteDraft(draftPendingDeletion.id);
                setDraftPendingDeletion(null);
              }}>Excluir rascunho</button>
            </div>
          </div>
        </div>
      )}
      {draftPendingSend && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Enviar rascunho">
          <div className="confirm-modal">
            <button className="modal-close" onClick={() => setDraftPendingSend(null)} aria-label="Fechar"><X size={20} /></button>
            <span className="confirm-icon"><Send size={27} /></span>
            <h2>Enviar pedido ao Sankhya?</h2>
            <p>O rascunho será validado novamente antes do envio.</p>
            <div className="confirm-summary"><span><small>Cliente</small><strong>{draftPendingSend.partner.NOMEPARC}</strong></span><span><small>Vendedor</small><strong>{sellerNameForDraft(draftPendingSend)}</strong></span><span><small>Total</small><strong>{money(cartTotal(draftPendingSend.cart))}</strong></span></div>
            {draftSendError && <div className="global-error">{draftSendError}</div>}
            <div className="modal-actions"><button className="secondary" onClick={() => setDraftPendingSend(null)}>Cancelar</button><button className="primary" onClick={sendDraft} disabled={sendingDraft}>{sendingDraft ? <LoaderCircle className="spin" /> : <><Send size={18} /> Salvar e enviar</>}</button></div>
          </div>
        </div>
      )}
      <button className="mobile-fab" onClick={() => onNew(selectedSellerId, sellers.find((seller) => Number(seller.CODVEND) === selectedSellerId)?.APELIDO)}><Plus size={23} /> Novo pedido</button>
    </div>
  );
}

function Metric({ icon, label, value, blue }: { icon: React.ReactNode; label: string; value: string; blue?: boolean }) {
  return <div className={`metric ${blue ? "blue" : ""}`}><span>{icon}</span><div><small>{label}</small><strong>{value}</strong></div></div>;
}

function ClientsScreen({
  currentUserId,
  clients,
  orders,
  loading,
  online,
  canAnalyzeSellers,
  currentSellerId,
  currentSellerName,
  onCreateOrder,
  onDuplicate,
  offlineData,
}: {
  currentUserId: number;
  clients: Client[];
  orders: ApiRow[];
  loading: boolean;
  online: boolean;
  canAnalyzeSellers: boolean;
  currentSellerId: number;
  currentSellerName: string;
  onCreateOrder: (client: Client, sellerId: number, sellerName: string) => void;
  onDuplicate: (draft: OrderDraft) => Promise<void>;
  offlineData: OfflineSnapshot | null;
}) {
  const [query, setQuery] = useState("");
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationNotice, setRegistrationNotice] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<OrderDraft | null>(null);
  const [selectedSellerId, setSelectedSellerId] = useState(currentSellerId);
  const [sellers, setSellers] = useState<DashboardSeller[]>([]);
  const [portfolio, setPortfolio] = useState<Client[]>(clients);
  const [portfolioSellerId, setPortfolioSellerId] = useState(currentSellerId);
  useEffect(() => { setSelectedClient(null); setDuplicateSource(null); }, [currentUserId, currentSellerId, selectedSellerId]);
  const [loadingSelectedPortfolio, setLoadingSelectedPortfolio] = useState(false);
  useEffect(() => setSelectedSellerId(currentSellerId), [currentSellerId]);
  useEffect(() => {
    if (!canAnalyzeSellers || !online) return;
    api<{ rows: DashboardSeller[] }>("/api/sankhya/data?kind=dashboardSellers", { cache: "no-store" })
      .then((result) => setSellers(activeSellers(result.rows).map((item) => ({ CODVEND: Number(item.CODVEND), APELIDO: String(item.APELIDO || `Vendedor ${item.CODVEND}`), ATIVO:'S' }))))
      .catch(() => setSellers([]));
  }, [canAnalyzeSellers, online]);
  useEffect(() => {
    if (selectedSellerId === currentSellerId) {
      setPortfolio(clients);
      setPortfolioSellerId(currentSellerId);
      setLoadingSelectedPortfolio(false);
      return;
    }
    if (!online) { setLoadingSelectedPortfolio(false); return; }
    let cancelled = false;
    setLoadingSelectedPortfolio(true);
    api<{ rows: Client[] }>(`/api/sankhya/data?kind=portfolio&seller=${selectedSellerId}`, { cache: "no-store" })
      .then((result) => { if (!cancelled) { setPortfolio(result.rows); setPortfolioSellerId(selectedSellerId); } })
      .catch(() => { if (!cancelled) { setPortfolio([]); setPortfolioSellerId(selectedSellerId); } })
      .finally(() => { if (!cancelled) setLoadingSelectedPortfolio(false); });
    return () => { cancelled = true; };
  }, [selectedSellerId, currentSellerId, clients, online]);
  const selectedSellerName = sellers.find((seller) => seller.CODVEND === selectedSellerId)?.APELIDO || currentSellerName;
  const scopedPortfolio = portfolioSellerId === selectedSellerId ? portfolio : [];
  const configured = scopedPortfolio.filter((client) => client.CODTAB != null).length;
  const isLoading = loading || loadingSelectedPortfolio || (online && portfolioSellerId !== selectedSellerId);
  const cityFilter = useClientCityFilter(scopedPortfolio, isLoading);
  const filtered = cityFilter.filterClients(query).map(entry => entry.client);

  return (
    <div className="page clients-page">
      <header className="clients-heading"><div><div className="clients-heading-brand"><BrandMark compact /></div><h1>Clientes</h1></div><button className="primary" onClick={() => { setRegistrationNotice(''); setRegistrationOpen(true); }}><Plus size={18} /> Novo cliente</button></header>
      {registrationNotice && <RegistrationFeedbackPanel kind="success" message={registrationNotice} onClose={() => setRegistrationNotice('')} />}

      <div className="clients-controls">
        <label className="search-box clients-search">
          <Search size={18} aria-hidden="true" />
          <input aria-label="Buscar cliente por nome, código ou CPF/CNPJ" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome, código ou CPF/CNPJ" />
        </label>
        {canAnalyzeSellers && sellers.length > 0 && (
          <label className="clients-scope"><span>Vendedor</span><select value={selectedSellerId} onChange={(event) => { cityFilter.resetCity(); setSelectedClient(null); setSelectedSellerId(Number(event.target.value)); }}>
            {sellers.map((seller) => <option key={seller.CODVEND} value={seller.CODVEND}>{seller.APELIDO}</option>)}
          </select></label>
        )}
        {cityFilter.trigger}
      </div>
      {cityFilter.panel}
      {cityFilter.notice}

      <section className="metrics client-metrics" aria-label="Resumo da carteira">
        <Metric icon={<UsersRound />} label="Na carteira" value={isLoading ? "—" : String(scopedPortfolio.length)} />
        <Metric icon={<CircleDollarSign />} label="Com tabela" value={isLoading ? "—" : String(configured)} />
        <Metric blue icon={<ClipboardList />} label="Sem tabela" value={isLoading ? "—" : String(scopedPortfolio.length - configured)} />
      </section>

      <section>
        <div className="clients-list-heading">
          <h2>Carteira</h2>{!isLoading && <span>{filtered.length} {filtered.length === 1 ? "cliente" : "clientes"}</span>}
        </div>
        <div className="client-grid">
          {isLoading ? <div className="empty-state" role="status"><LoaderCircle className="spin" /> Carregando carteira…</div> : filtered.map((client) => (
            <button type="button" className="client-card client-card-open" key={client.CODPARC} aria-label={`Ver informações de ${client.NOMEPARC}`} onClick={() => setSelectedClient(client)}>
              <span className="client-avatar"><Building2 size={20} /></span>
              <span className="client-main">
                <strong>{client.NOMEPARC}</strong>
                <small>Cód. {client.CODPARC}{client.CGCCPF ? ` · ${client.CGCCPF}` : ""}</small>
                {(client.TELEFONE || client.EMAIL) && <span className="client-contact">
                  {client.TELEFONE && <span><Phone size={13} /> {client.TELEFONE}</span>}
                  {client.EMAIL && <span><Mail size={13} /> {client.EMAIL}</span>}
                </span>}
              </span>
              <span className="client-commercial">
                <span className={client.CODTAB != null ? "configured" : "missing"}>
                  {client.CODTAB != null ? `Tabela ${client.CODTAB}` : "Sem tabela"}
                </span>
                <ChevronRight size={17} aria-hidden="true" />
              </span>
            </button>
          ))}
          {!isLoading && !filtered.length && <div className="empty-state">{cityFilter.cityLabel ? `Nenhum cliente encontrado em ${cityFilter.cityLabel}.` : query.trim() ? "Nenhum cliente encontrado." : "Nenhum cliente nesta carteira."}</div>}
        </div>
      </section>
      {selectedClient && <ClientDetailsPanel key={`${currentUserId}:${selectedSellerId}:${selectedClient.CODPARC}`} client={selectedClient} orders={selectedSellerId === currentSellerId ? orders : []} userId={currentUserId} sessionSellerId={currentSellerId} sellerId={selectedSellerId} online={online}
        onCreateOrder={() => { setSelectedClient(null); onCreateOrder(selectedClient, selectedSellerId, selectedSellerName); }}
        onDuplicateOrder={async (orderId, signal) => {
          const source = await loadOrderForDuplication(orderId, currentUserId, currentSellerId, signal);
          if (signal.aborted) return;
          if (source.sellerId !== selectedSellerId || Number(source.partner.CODPARC) !== Number(selectedClient.CODPARC)) throw new Error("O pedido não pertence a este cliente e vendedor.");
          setDuplicateSource(source);
        }}
        onClose={() => setSelectedClient(null)} />}
      {selectedClient && duplicateSource && <DuplicateOrderPanel source={duplicateSource} userId={currentUserId} sessionSellerId={currentSellerId} sellerId={selectedSellerId} sellerName={duplicateSource.sellerName || selectedSellerName} online={online} offlineData={offlineData} onClose={() => setDuplicateSource(null)} onDuplicate={onDuplicate} />}
      {registrationOpen && <ClientRegistrationForm key={`${currentUserId}:${selectedSellerId}`} userId={currentUserId} sessionSellerId={currentSellerId} sellerId={selectedSellerId} sellerName={selectedSellerName} online={online}
        onClose={() => setRegistrationOpen(false)} onCreated={(id, data) => {
          setRegistrationOpen(false);
          setRegistrationNotice(`Cliente ${id} cadastrado com os contatos no Sankhya. Faça uma nova carga para atualizar os dados offline.`);
          setPortfolio(current => [{ CODPARC: id, NOMEPARC: data.tradeName, RAZAOSOCIAL: data.legalName, TELEFONE: data.phone, EMAIL: data.email, CGCCPF: data.document, CODTAB: null, CODVEND: data.sellerId }, ...current.filter(c => c.CODPARC !== id)] as Client[]);
          void api<{ rows: Client[] }>(`/api/sankhya/data?kind=portfolio&seller=${selectedSellerId}`, { cache: 'no-store' }).then(result => setPortfolio(result.rows)).catch(() => {});
        }} />}
    </div>
  );
}

function CommunicationScreen({
  currentUserId,
  currentUserName,
  online,
}: {
  currentUserId: number;
  currentUserName: string;
  online: boolean;
}) {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageBody, setMessageBody] = useState("");
  const [showUserSearch, setShowUserSearch] = useState(false);
  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState<SankhyaChatUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadConversations = async () => {
    if (!online) return;
    try {
      const result = await api<{ rows: ChatConversation[] }>("/api/chat/conversations");
      setConversations(result.rows);
      setActiveConversation((current) =>
        current ? result.rows.find((item) => item.id === current.id) ?? current : current,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as conversas.");
    }
  };

  const loadMessages = async (conversation: ChatConversation, quiet = false, signal?: AbortSignal) => {
    if (!online) return;
    if (!quiet) setLoading(true);
    try {
      const result = await api<{ rows: ChatMessage[] }>(
        `/api/chat/messages?conversation=${encodeURIComponent(conversation.id)}`,
        signal ? { signal } : undefined,
      );
      if (signal?.aborted) return;
      setMessages(result.rows);
      setConversations((current) =>
        current.map((item) => item.id === conversation.id ? { ...item, unread_count: 0 } : item),
      );
      window.setTimeout(() => {
        const container = document.querySelector(".chat-messages");
        if (container) container.scrollTop = container.scrollHeight;
      }, 0);
    } catch (err) {
      if (!quiet && !signal?.aborted) setError(err instanceof Error ? err.message : "Não foi possível carregar as mensagens.");
    } finally {
      if (!quiet && !signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    if (!online) return;
    void loadConversations();
    const timer = window.setInterval(() => void loadConversations(), 5000);
    return () => window.clearInterval(timer);
  }, [online]);

  useEffect(() => {
    if (!activeConversation || !online) {
      setMessages([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let busy = false;
    const refresh = async (quiet = false) => {
      if (busy) return;
      busy = true;
      try { await loadMessages(activeConversation, quiet, AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)])); }
      finally { busy = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 3000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [activeConversation?.id, online]);

  useEffect(() => {
    const handleChatBack = (event: PopStateEvent) => {
      const state = event.state as AppHistoryState | null;
      if (state?.norteSulVendas && state.view === "communication" && !state.conversationId) {
        setActiveConversation(null);
      }
    };
    window.addEventListener("popstate", handleChatBack);
    return () => window.removeEventListener("popstate", handleChatBack);
  }, []);

  useEffect(() => {
    if (!showUserSearch || !online || !userQuery.trim()) {
      setUsers([]);
      return;
    }
    const timer = window.setTimeout(() => {
      api<{ rows: SankhyaChatUser[] }>(`/api/chat/users?q=${encodeURIComponent(userQuery)}`)
        .then((result) => setUsers(result.rows))
        .catch((err) => setError(err instanceof Error ? err.message : "Falha na pesquisa."));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [showUserSearch, userQuery, online]);

  const openConversation = (conversation: ChatConversation) => {
    setShowUserSearch(false);
    const current = window.history.state as AppHistoryState | null;
    window.history.pushState(
      { ...(current ?? {}), norteSulVendas: true, view: "communication", conversationId: conversation.id } satisfies AppHistoryState,
      "",
      window.location.href,
    );
    setActiveConversation(conversation);
    setError("");
  };

  const startConversation = async (chatUser: SankhyaChatUser) => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ conversation: ChatConversation }>("/api/chat/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUserId: Number(chatUser.CODUSU) }),
      });
      setConversations((current) => [
        result.conversation,
        ...current.filter((item) => item.id !== result.conversation.id),
      ]);
      setShowUserSearch(false);
      setUserQuery("");
      const current = window.history.state as AppHistoryState | null;
      window.history.pushState(
        { ...(current ?? {}), norteSulVendas: true, view: "communication", conversationId: result.conversation.id } satisfies AppHistoryState,
        "",
        window.location.href,
      );
      setActiveConversation(result.conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar a conversa.");
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = messageBody.trim();
    if (!body || !activeConversation || sending || !online) return;
    setSending(true);
    setError("");
    try {
      const result = await api<{ message: ChatMessage }>("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: activeConversation.id, body }),
      });
      setMessages((current) => [...current, result.message]);
      setMessageBody("");
      void loadConversations();
      window.setTimeout(() => {
        const container = document.querySelector(".chat-messages");
        if (container) container.scrollTop = container.scrollHeight;
      }, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
    }
  };

  const chatTime = (value?: number | null) =>
    value ? new Date(Number(value)).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";

  return (
    <div className="page communication-page">
      <header className="mobile-header chat-mobile-heading">
        <BrandMark compact />
        <div className="page-title"><h1>Comunicação</h1><p>Converse com a equipe</p></div>
        <span className={`connection-dot ${online ? "online" : "offline"}`} />
      </header>
      {!online ? (
        <div className="chat-offline"><CloudOff size={28} /><strong>Comunicação indisponível offline</strong><span>Conecte-se à internet para receber e enviar mensagens.</span></div>
      ) : (
        <section className={`chat-shell ${activeConversation ? "has-active-chat" : ""}`}>
          <aside className="chat-sidebar">
            <div className="chat-sidebar-header">
              <div><strong>Conversas</strong><small>{currentUserName}</small></div>
              <button aria-label="Nova conversa" onClick={() => {
                setShowUserSearch(true);
                setActiveConversation(null);
                setUserQuery("");
              }}><Plus size={20} /></button>
            </div>
            <label className="search-box chat-search">
              <Search size={18} />
              <input
                value={showUserSearch ? userQuery : ""}
                onFocus={() => setShowUserSearch(true)}
                onChange={(event) => {
                  setShowUserSearch(true);
                  setUserQuery(event.target.value);
                }}
                placeholder="Pesquisar usuário..."
              />
              {showUserSearch && <button onClick={() => { setShowUserSearch(false); setUserQuery(""); }}><X size={16} /></button>}
            </label>
            <div className="chat-list">
              {showUserSearch ? (
                <>
                  {!userQuery.trim() && <div className="chat-list-empty">Digite o nome ou login do usuário.</div>}
                  {userQuery.trim() && !users.length && !loading && <div className="chat-list-empty">Nenhum usuário encontrado.</div>}
                  {users.map((chatUser) => (
                    <button key={chatUser.CODUSU} className="chat-user-row" onClick={() => void startConversation(chatUser)}>
                      <span className="chat-avatar">{String(chatUser.NOME).charAt(0).toUpperCase()}</span>
                      <span><strong>{chatUser.NOME}</strong><small>{chatUser.LOGIN} · Usuário {chatUser.CODUSU}</small></span>
                      <MessageCircle size={18} />
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {!conversations.length && <div className="chat-list-empty">Nenhuma conversa ainda.<br />Toque em + para começar.</div>}
                  {conversations.map((conversation) => (
                    <button
                      key={conversation.id}
                      className={`conversation-row ${activeConversation?.id === conversation.id ? "active" : ""}`}
                      onClick={() => openConversation(conversation)}
                    >
                      <span className="chat-avatar">{conversation.other_user_name.charAt(0).toUpperCase()}</span>
                      <span className="conversation-copy">
                        <strong>{conversation.other_user_name}</strong>
                        <small>{conversation.last_message || "Conversa iniciada"}</small>
                      </span>
                      <span className="conversation-meta">
                        <small>{chatTime(conversation.last_message_at || conversation.updated_at)}</small>
                        {Number(conversation.unread_count || 0) > 0 && <strong>{conversation.unread_count}</strong>}
                      </span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </aside>

          <div className="chat-panel">
            {activeConversation ? (
              <>
                <header className="chat-contact-header">
                  <button className="chat-back" onClick={() => window.history.back()}><ArrowLeft size={21} /></button>
                  <span className="chat-avatar">{activeConversation.other_user_name.charAt(0).toUpperCase()}</span>
                  <span><strong>{activeConversation.other_user_name}</strong><small>Usuário Sankhya {activeConversation.other_user_id}</small></span>
                  <span className="connection-dot online" />
                </header>
                <div className="chat-messages">
                  {loading ? <div className="chat-list-empty"><LoaderCircle className="spin" /> Carregando mensagens...</div> : (
                    <>
                      {!messages.length && <div className="chat-welcome"><MessageCircle size={28} /><strong>Início da conversa</strong><span>Envie uma mensagem para {activeConversation.other_user_name}.</span></div>}
                      {messages.map((message) => {
                        const mine = Number(message.sender_user_id) === currentUserId;
                        return (
                          <div className={`message-bubble ${mine ? "mine" : ""}`} key={message.id}>
                            {!mine && <strong>{message.sender_name}</strong>}
                            <p>{message.body}</p>
                            <small>{chatTime(message.created_at)}{mine && message.read_at ? " · Lida" : ""}</small>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
                <form className="chat-composer" onSubmit={sendMessage}>
                  <input
                    value={messageBody}
                    onChange={(event) => setMessageBody(event.target.value)}
                    placeholder="Digite uma mensagem"
                    maxLength={2000}
                  />
                  <button disabled={!messageBody.trim() || sending} aria-label="Enviar mensagem">
                    {sending ? <LoaderCircle className="spin" size={19} /> : <Send size={20} />}
                  </button>
                </form>
              </>
            ) : (
              <div className="chat-placeholder"><MessageCircle size={42} /><strong>Selecione uma conversa</strong><span>Ou pesquise um usuário do Sankhya para começar.</span></div>
            )}
          </div>
        </section>
      )}
      {error && <div className="global-error chat-error">{error}</div>}
    </div>
  );
}

function MoreScreen({
  user,
  sellerId,
  sellerName,
  online,
  syncing,
  draftBackupIssue,
  snapshot,
  canInstall,
  installed,
  iosDevice,
  secureContext,
  onCommunication,
  unreadMessages,
  onInstall,
  onLoad,
  onRestoreDraft,
  onLogout,
}: {
  user: string;
  sellerId: number;
  sellerName: string;
  online: boolean;
  syncing: boolean;
  draftBackupIssue: string;
  snapshot: OfflineSnapshot | null;
  canInstall: boolean;
  installed: boolean;
  iosDevice: boolean;
  secureContext: boolean;
  onCommunication: () => void;
  unreadMessages: number;
  onInstall: () => void;
  onLoad: () => void;
  onRestoreDraft: (draft: OrderDraft) => void | Promise<void>;
  onLogout: () => void;
}) {
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [backups, setBackups] = useState<DraftBackup[]>([]);
  const backupGroups = useMemo(() => groupDraftBackups(backups), [backups]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringDraftId, setRestoringDraftId] = useState("");
  const [backupError, setBackupError] = useState("");
  const lastLoad = snapshot?.syncedAt
    ? new Date(snapshot.syncedAt).toLocaleString("pt-BR")
    : "Nenhuma carga realizada";

  const openDraftRestore = async () => {
    setRestoreOpen(true);
    setLoadingBackups(true);
    setBackupError("");
    setBackups([]);
    try {
      const local = await getOfflineDraftHistory<OrderDraft>(sellerId).catch(() => []);
      const localRows: DraftBackup[] = local.map(draft => ({ ...draft, sellerId: draft.sellerId ?? sellerId })).sort((a, b) => b.updatedAt - a.updatedAt).map(draft => ({
        draft_id: `local-${draft.id}-${draft.updatedAt}`, seller_id: draft.sellerId || sellerId,
        seller_name: draft.sellerName || sellerName, partner_id: draft.partner.CODPARC,
        partner_name: draft.partner.NOMEPARC, item_count: draft.cart.length,
        total_units: draft.cart.reduce((sum, item) => sum + item.quantity, 0),
        updated_at: draft.updatedAt, backed_up_at: draft.updatedAt, draft,
      }));
      setBackups(localRows);
      if (online) {
        const result = await api<{ rows: DraftBackup[] }>("/api/drafts", { cache: "no-store", signal: AbortSignal.timeout(20_000) });
        setBackups([...result.rows, ...localRows]);
      }
    } catch (error) {
      setBackupError(error instanceof Error ? error.message : "Não foi possível consultar os backups.");
    } finally {
      setLoadingBackups(false);
    }
  };

  const restoreDraft = async (backup: DraftBackup) => {
    setRestoringDraftId(backup.draft_id);
    try {
      await onRestoreDraft(backup.draft);
    } catch {
      setBackupError("Não foi possível salvar o rascunho restaurado neste aparelho.");
    } finally { setRestoringDraftId(""); }
  };

  return (
    <div className="page more-page">
      <header className="mobile-header">
        <BrandMark compact />
        <div className="page-title"><h1>Mais</h1></div>
        <span className={`connection-dot ${online ? "online" : "offline"}`} title={online ? "Online" : "Offline"} />
      </header>
      <header className="desktop-header">
        <div><span className="eyebrow">Área do vendedor</span><h1>Mais</h1><p>Gerencie a carga local e consulte seus dados de acesso.</p></div>
        <span className={`connection-badge ${online ? "online" : "offline"}`}>
          {online ? <CloudCheck size={17} /> : <CloudOff size={17} />}
          {online ? "Conectado" : "Modo offline"}
        </span>
      </header>

      <section className="seller-profile-card">
        <span className="seller-profile-avatar">{(sellerName || user).charAt(0).toUpperCase()}</span>
        <div>
          <small>Vendedor logado</small>
          <h2>{sellerName || user}</h2>
          <p>Usuário {user} · Código do vendedor {sellerId}</p>
        </div>
        <span className={`connection-badge ${online ? "online" : "offline"}`}>
          {online ? <CloudCheck size={17} /> : <CloudOff size={17} />}
          {online ? "Online" : "Offline"}
        </span>
      </section>

      <button type="button" className="more-communication-item" onClick={onCommunication}>
        <span className="load-card-icon"><MessageCircle size={25} aria-hidden="true" /></span>
        <span className="more-communication-title">Comunicação</span>
        <span className="more-communication-end">
          {unreadMessages > 0 && <span className="nav-unread-badge" aria-label={`${unreadMessages} mensagens não lidas`}>{unreadMessages}</span>}
          <ChevronRight size={18} aria-hidden="true" />
        </span>
      </button>

      <section className="load-card">
        <div className="load-card-icon"><Database size={25} /></div>
        <div className="load-card-copy">
          <span className="eyebrow">Dados deste aparelho</span>
          <h2>Fazer carga</h2>
          <p>Atualiza os dados do Sankhya e verifica se há uma nova versão do app.</p>
          <small>Última carga: {lastLoad}</small>
        </div>
        <button className="primary load-button" onClick={onLoad} disabled={!online || syncing}>
          {syncing ? <><LoaderCircle className="spin" size={19} /> Atualizando...</> : <><RefreshCw size={19} /> Fazer carga</>}
        </button>
      </section>

      {draftBackupIssue && <div className="global-error" role="status">{draftBackupIssue}</div>}
      <section className="restore-card">
        <div className="load-card-icon"><FileText size={25} /></div>
        <div className="load-card-copy">
          <span className="eyebrow">Backup na Nuvem</span>
          <h2>Restaurar rascunhos</h2>
          <p>Consulte as cópias sincronizadas e devolva um rascunho para a aba Pedidos.</p>
        </div>
        <button className="primary load-button" onClick={() => void openDraftRestore()} title={online ? "Consultar rascunhos salvos" : "Consultar cópias salvas neste aparelho"}>
          <RefreshCw size={19} /> Restaurar
        </button>
      </section>

      <section className={`install-card ${!secureContext ? "warning" : ""}`}>
        <div className="load-card-icon"><Download size={25} /></div>
        <div className="load-card-copy">
          <span className="eyebrow">Aplicativo móvel</span>
          <h2>{installed ? "Aplicativo instalado" : "Instalar aplicativo"}</h2>
          {installed ? (
            <p>Esta versão já está sendo executada como aplicativo no aparelho.</p>
          ) : !secureContext ? (
            <p>A instalação real exige um endereço HTTPS. Em endereço local HTTP, o navegador consegue criar somente um atalho.</p>
          ) : iosDevice ? (
            <p>No iPhone, toque em Compartilhar e depois em “Adicionar à Tela de Início”.</p>
          ) : canInstall ? (
            <p>Instale a versão completa para abrir sem a barra do navegador e trabalhar offline.</p>
          ) : (
            <p>Abra esta tela novamente após a primeira carga. O navegador liberará a instalação quando terminar de preparar o app.</p>
          )}
        </div>
        {canInstall && !installed && (
          <button className="primary load-button" onClick={onInstall}><Download size={19} /> Instalar aplicativo</button>
        )}
      </section>

      <section className="offline-summary">
        <article><UsersRound /><span><small>Clientes salvos</small><strong>{snapshot?.clients.length ?? 0}</strong></span></article>
        <article><ShoppingBag /><span><small>Pedidos salvos</small><strong>{snapshot?.orders.length ?? 0}</strong></span></article>
        <article><PackageCheck /><span><small>Saldos com preço</small><strong>{snapshot?.products.length ?? 0}</strong></span></article>
      </section>

      <div className={`offline-explanation ${online ? "" : "active"}`}>
        {online ? <CloudCheck size={21} /> : <CloudOff size={21} />}
        <div>
          <strong>{online ? "Dados disponíveis offline" : "Você está trabalhando offline"}</strong>
          <p>Clientes, pedidos, preços e estoque da última carga podem ser consultados. Rascunhos continuam sendo salvos; o envio ao Sankhya exige internet.</p>
        </div>
      </div>

      <button className="secondary more-logout" onClick={onLogout}><LogOut size={18} /> Sair do aplicativo</button>

      {restoreOpen && (
        <div className="modal-backdrop draft-restore-backdrop" role="dialog" aria-modal="true" aria-label="Restaurar rascunhos" onClick={(event) => { if (event.target === event.currentTarget) setRestoreOpen(false); }}>
          <section className="draft-restore-modal">
            <header>
              <div><span className="eyebrow">Backup na Nuvem</span><h2>Rascunhos disponíveis</h2><p>Escolha uma cópia para disponibilizá-la novamente na aba Pedidos.</p></div>
              <button className="modal-close" onClick={() => setRestoreOpen(false)} aria-label="Fechar"><X size={20} /></button>
            </header>
            <div className="draft-backup-list">
              {loadingBackups ? <div className="empty-state"><LoaderCircle className="spin" /> Consultando backups...</div> : backupGroups.map((backup) => (
                <article key={backup.draft_id}>
                  <span className="order-icon"><FileText size={19} /></span>
                  <div className="draft-backup-copy">
                    <strong>{backup.draft.partner.NOMEPARC}</strong>
                    <small>Vendedor: {backup.seller_name || backup.seller_id}</small>
                    <span>{backup.item_count} {backup.item_count === 1 ? "produto" : "produtos"} · {Number(backup.total_units).toLocaleString("pt-BR")} unidades · {money(cartTotal(backup.draft.cart))}</span>
                    <time>Salvo em {new Date(backup.backed_up_at).toLocaleString("pt-BR")}</time>
                    {backup.versions.length > 0 && <details className="draft-backup-versions"><summary>Versões anteriores ({backup.versions.length})</summary>{backup.versions.map(version => <div key={version.draft_id}>
                      <span>{new Date(version.updated_at).toLocaleString('pt-BR')} · {version.item_count} produtos · {money(cartTotal(version.draft.cart))}</span>
                      <button type="button" className="secondary" disabled={Boolean(restoringDraftId)} onClick={() => restoreDraft(version)}>Restaurar versão</button>
                    </div>)}</details>}
                  </div>
                  <button className="secondary" disabled={Boolean(restoringDraftId)} onClick={() => restoreDraft(backup)}>
                    {restoringDraftId === backup.draft_id ? <LoaderCircle className="spin" size={16} /> : <RefreshCw size={16} />} Restaurar
                  </button>
                </article>
              ))}
              {!loadingBackups && !backupError && !backupGroups.length && <div className="empty-state">Nenhum rascunho foi sincronizado ainda.</div>}
              {backupError && <div className="global-error">{backupError}</div>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function useClientCityFilter(clients: Client[], disabled: boolean) {
  const [city, setCity] = useState("");
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const cityTrigger = useRef<HTMLButtonElement>(null);
  const cityPanelId = useId();
  const normalize = (value: unknown) => String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const { entries, cities } = useMemo(() => {
    const options = new Map<string, string>();
    const entries = clients.map(client => {
      const name = String(client.NOMECID ?? "").trim().replace(/\s+/g, " ");
      const uf = String(client.UF ?? "").trim().toUpperCase();
      const cityKey = name ? `${normalize(name)}|${uf}` : "";
      const cityName = uf && name ? `${name} - ${uf}` : name;
      if (cityKey && !options.has(cityKey)) options.set(cityKey, cityName);
      return { client, cityKey, cityName, name: normalize(client.NOMEPARC), document: String(client.CGCCPF ?? "").replace(/\D/g, "") };
    });
    return { entries, cities: [...options].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")) };
  }, [clients]);
  const cityLabel = cities.find(([key]) => key === city)?.[1];
  const visibleCities = cities.filter(([, label]) => normalize(label).includes(normalize(citySearch)));
  const closeCityPicker = () => {
    setCityPickerOpen(false);
    setCitySearch("");
    cityTrigger.current?.focus();
  };
  const handleCityEscape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || !cityPickerOpen) return;
    event.preventDefault();
    event.stopPropagation();
    closeCityPicker();
  };
  const trigger = (
          <button ref={cityTrigger} type="button" className={`client-picker-city${cityLabel ? " is-active" : ""}`} aria-expanded={cityPickerOpen} aria-controls={cityPanelId} aria-label={`Filtrar por cidade: ${cityLabel || "Todas as cidades"}`} onKeyDown={handleCityEscape} onClick={() => cityPickerOpen ? closeCityPicker() : setCityPickerOpen(true)} disabled={disabled || !cities.length}>
            <MapPin size={17} aria-hidden="true" /><span>{cityLabel || "Cidade"}</span><ChevronDown size={16} aria-hidden="true" />
          </button>
  );
  const panel = (
        <div id={cityPanelId} className="client-picker-city-panel" onKeyDown={handleCityEscape} role="group" aria-label="Cidades da carteira" hidden={!cityPickerOpen}>
          <strong className="client-picker-city-heading">Cidades da carteira</strong>
          {cities.length > 8 && <label className="search-box"><Search size={17} aria-hidden="true" /><input aria-label="Buscar cidade" placeholder="Buscar cidade" value={citySearch} onChange={event => setCitySearch(event.target.value)} /></label>}
          <ul className="client-picker-city-list">
            {[["", "Todas as cidades"], ...visibleCities].map(([key, label]) => {
              const selected = key === (cityLabel ? city : "");
              return <li key={key}><button type="button" aria-pressed={selected} onClick={() => { setCity(key); closeCityPicker(); }}><span>{label}</span>{selected && <Check size={17} aria-hidden="true" />}</button></li>;
            })}
            {!visibleCities.length && <li className="client-picker-city-empty">Nenhuma cidade encontrada.</li>}
          </ul>
        </div>
  );
  const notice = !cityPickerOpen && cityLabel && <div className="client-picker-city-status"><p role="status">Filtro de cidade ativo: <strong>{cityLabel}</strong>. Exibindo apenas clientes dessa cidade.</p><button type="button" onClick={() => setCity("")}>Limpar cidade</button></div>;
  const scopedEntries = cityLabel ? entries.filter(entry => entry.cityKey === city) : entries;
  const resetCity = () => { setCity(""); setCityPickerOpen(false); setCitySearch(""); };
  const filterClients = (query: string) => {
    const term = normalize(query);
    const documentQuery = /^[\d./\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
    return scopedEntries.filter(entry => (
      entry.name.includes(term) || String(entry.client.CODPARC).includes(term) ||
      (documentQuery && entry.document.includes(documentQuery))
    ));
  };
  return { trigger, panel, notice, cityLabel, cityPickerOpen, filterClients, resetCity };
}

function ClientPickerModal({
  clients,
  loading,
  sellerName,
  offlineWarning,
  onClose,
  onSelect,
}: {
  clients: Client[];
  loading: boolean;
  sellerName: string;
  offlineWarning?: string;
  onClose: () => void;
  onSelect: (client: Partner) => void;
}) {
  const [query, setQuery] = useState("");
  const { trigger, panel, notice, cityLabel, cityPickerOpen, filterClients } = useClientCityFilter(clients, loading);
  const filtered = filterClients(query);

  return (
    <div className="modal-backdrop client-picker-backdrop" role="dialog" aria-modal="true" aria-label="Selecionar cliente">
      <section className="client-picker-modal">
        <header>
          <div><span className="eyebrow">Novo pedido — {sellerName || "Vendedor selecionado"}</span><h2>Selecione o cliente</h2><p>Escolha um cliente da carteira selecionada para iniciar o pedido.</p></div>
          <button className="modal-close" onClick={onClose} aria-label="Fechar"><X size={20} /></button>
        </header>
        {offlineWarning ? <div className="global-error" role="alert">{offlineWarning}</div> : <>
        <div className="client-picker-filters">
          <label className="search-box"><Search size={21} aria-hidden="true" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar por nome, código ou CPF/CNPJ" placeholder="Buscar por nome, código ou CPF/CNPJ" /></label>
          {trigger}
        </div>
        {panel}
        {notice}
        {!cityPickerOpen &&
        <div className="client-picker-list">
          {loading ? <div className="empty-state"><LoaderCircle className="spin" /> Carregando sua carteira...</div> : filtered.map(({ client, cityName }) => (
            <button key={client.CODPARC} onClick={() => onSelect(client)}>
              <span className="client-avatar"><Building2 size={20} /></span>
              <span><strong>{client.NOMEPARC}</strong><small>Cód. {client.CODPARC}{client.CGCCPF ? ` · ${client.CGCCPF}` : ""}{cityName && <> · <b className="client-picker-city-name">{cityName}</b></>}</small></span>
              <ArrowRight size={18} />
            </button>
          ))}
          {!loading && !filtered.length && <div className="empty-state">{cityLabel ? `Nenhum cliente encontrado em ${cityLabel}.` : "Nenhum cliente encontrado na sua carteira."}</div>}
        </div>}
        </>}
      </section>
    </div>
  );
}

function NewOrderV2({
  currentUserId,
  partner,
  draft,
  preparedDuplicate,
  actingSellerId,
  actingSellerName,
  ownSellerId,
  offlineData,
  online,
  onSaveDraft,
  onBack,
  onSaved,
  onSent,
}: {
  currentUserId: number;
  partner: Partner;
  draft: OrderDraft | null;
  preparedDuplicate: PreparedDuplicate | null;
  actingSellerId: number;
  actingSellerName: string;
  ownSellerId: number;
  offlineData: OfflineSnapshot | null;
  online: boolean;
  onSaveDraft: (draft: OrderDraft) => Promise<void>;
  onBack: () => void;
  onSaved: () => void;
  onSent: (id: string | undefined, draftId: string) => void;
}) {
  const [draftId] = useState(() => draft?.id ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [phase, setPhase] = useState<OrderPhase>(draft?.phase ?? "header");
  const [tables, setTables] = useState<PriceTable[]>([]);
  const [companies, setCompanies] = useState<OrderCompany[]>([]);
  const [companyCode, setCompanyCode] = useState(Number(draft?.companyCode || 0));
  const [operation, setOperation] = useState(Number(draft?.operation || 5));
  const [operations, setOperations] = useState<OrderOperation[]>([]);
  const [negotiations, setNegotiations] = useState<Negotiation[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [brands, setBrands] = useState<ProductBrand[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productPage, setProductPage] = useState(1);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const catalogSettingsKey = `norte-sul-vendas:catalog:show-out-of-stock:${currentUserId}`;
  const [showOutOfStock, setShowOutOfStock] = useState(() => {
    try { return localStorage.getItem(catalogSettingsKey) === "1"; } catch { return false; }
  });
  const updateOutOfStockPreference = (enabled: boolean) => {
    setShowOutOfStock(enabled);
    try { localStorage.setItem(catalogSettingsKey, enabled ? "1" : "0"); } catch { /* A preferência vale na sessão atual. */ }
  };
  const catalogRequestRef = useRef<AbortController | null>(null);
  const [priceCode, setPriceCode] = useState(Number(draft?.priceCode || 0));
  const [negotiation, setNegotiation] = useState(Number(draft?.negotiation || 0));
  const [observation, setObservation] = useState(draft?.observation ?? "");
  const [cart, setCart] = useState<CartItem[]>(draft?.cart ?? []);
  const prepared = useRef(preparedDuplicate);
  const [promotions, setPromotions] = useState<Promotions | null>(() => preparedDuplicate?.promotions ?? null);
  const [promotionsError, setPromotionsError] = useState('');
  const [pricesReady, setPricesReady] = useState(false);
  const [pricesError, setPricesError] = useState('');
  useEffect(() => {
    if (!promotions) return;
    setCart(current => applyPromotions(current, promotions, { partner: Number(partner.CODPARC), company: companyCode, table: priceCode, negotiation, operation }));
  }, [promotions, cart, companyCode, priceCode, negotiation, operation, partner.CODPARC]);
  const [brand, setBrand] = useState("");
  const [pendingBrand, setPendingBrand] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<number[]>([]);
  const [pendingGroups, setPendingGroups] = useState<number[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<number[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [showGroupFilter, setShowGroupFilter] = useState(false);
  const [showBrandFilter, setShowBrandFilter] = useState(false);
  const [search, setSearch] = useState("");
  const [productHighlight, setProductHighlight] = useState<"" | "promotion" | "lastPurchase" | "bestSellers">("");
  const hasProductFilters = Boolean(selectedGroups.length || brand || search.trim() || productHighlight);
  const browseProducts = showOutOfStock || hasProductFilters;
  const [loading, setLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const delegatedOrder = actingSellerId !== ownSellerId;
  const ownOrderSnapshot = !delegatedOrder && offlineData?.seller.userId === currentUserId && offlineData.seller.sellerId === actingSellerId ? offlineData : null;
  const delegatedOptionsUnavailable = delegatedOrder && (!online || loading || !!optionsError);
  const canLoadOrderPromotions = !delegatedOrder || (online && !loading && !optionsError);
  useEffect(() => {
    if (!canLoadOrderPromotions || prepared.current?.sellerId === actingSellerId && prepared.current.online === online) return;
    prepared.current = null;
    setPromotions(null);
    setPromotionsError('');
    if (ownOrderSnapshot?.promotions?.seller === actingSellerId) {
      setPromotions(ownOrderSnapshot.promotions);
      return;
    }
    if (!online) {
      setPromotionsError('Faça uma nova carga para obter os descontos promocionais antes de continuar.');
      return;
    }
    const controller = new AbortController();
    api<Promotions>(`/api/sankhya/promotions?seller=${actingSellerId}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) })
      .then(data => { if (!controller.signal.aborted) setPromotions(data); })
      .catch(() => { if (!controller.signal.aborted) setPromotionsError('Não foi possível atualizar as promoções. Reabra o pedido para tentar novamente.'); });
    return () => controller.abort();
  }, [online, actingSellerId, ownOrderSnapshot, canLoadOrderPromotions]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productSearchError, setProductSearchError] = useState("");
  const [productSearchAttempt, setProductSearchAttempt] = useState(0);
  const [loadingProductFilters, setLoadingProductFilters] = useState(false);
  const [productFiltersError, setProductFiltersError] = useState("");
  const [productFiltersAttempt, setProductFiltersAttempt] = useState(0);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [productImagePreview, setProductImagePreview] = useState<Product | null>(null);
  const [productDetails, setProductDetails] = useState<Product | null>(null);
  const [productLots, setProductLots] = useState<ProductLot[]>([]);
  const [loadingProductLots, setLoadingProductLots] = useState(false);
  const [productLotsError, setProductLotsError] = useState("");
  const [purchasedProducts, setPurchasedProducts] = useState<{ key: string; codes: Set<number> } | null>(null);
  const [purchasePage, setPurchasePage] = useState(1);
  const [purchaseHistory, setPurchaseHistory] = useState<{ key: string; rows: ProductPurchase[]; hasMore: boolean; error?: string } | null>(null);
  const [purchaseAttempt, setPurchaseAttempt] = useState(0);
  const productLoadMoreRef = useRef<HTMLDivElement>(null);

  const purchaseScope = new URLSearchParams({
    partner: String(partner.CODPARC), company: String(companyCode), priceCode: String(priceCode), seller: String(actingSellerId),
  }).toString();
  const badgesKey = online && phase === "products" && companyCode && priceCode ? purchaseScope : "";
  const requestBadges = !!products.length && !!badgesKey && purchasedProducts?.key !== badgesKey;
  const historyKey = badgesKey && productDetails
    ? `${purchaseScope}&product=${productDetails.CODPROD}&page=${purchasePage}` : "";
  const activePurchaseHistory = historyKey && purchaseHistory?.key === historyKey ? purchaseHistory : null;

  useEffect(() => {
    if (!requestBadges) return;
    const controller = new AbortController();
    api<{ rows: { CODPROD: number }[] }>(`/api/sankhya/data?kind=purchasedProducts&${badgesKey}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]) })
      .then(({ rows }) => {
        if (!controller.signal.aborted) setPurchasedProducts({ key: badgesKey, codes: new Set(rows.map(row => Number(row.CODPROD))) });
      })
      .catch(() => { if (!controller.signal.aborted) setPurchasedProducts(null); });
    return () => controller.abort();
  }, [badgesKey, requestBadges]);

  useEffect(() => {
    if (!historyKey) return;
    const controller = new AbortController();
    api<{ rows: ProductPurchase[]; hasMore: boolean }>(`/api/sankhya/data?kind=productPurchases&${historyKey}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]) })
      .then(result => {
        if (!controller.signal.aborted) setPurchaseHistory({ key: historyKey, ...result });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPurchaseHistory({ key: historyKey, rows: [], hasMore: false, error: "Não foi possível consultar as compras." });
      });
    return () => controller.abort();
  }, [historyKey, purchaseAttempt]);

  const selectedTable = tables.find((table) => Number(table.CODTAB) === priceCode);
  const selectedCompany = companies.find((company) => Number(company.CODEMP) === companyCode);
  const selectedNegotiation = negotiations.find((item) => Number(item.CODTIPVENDA) === negotiation);
  const selectedOperation = operations.find((item) => Number(item.CODTIPOPER) === operation);
  const availableOperations = operations.length ? operations : [
    { CODTIPOPER: 5, DESCROPER: "TOP 5" },
    { CODTIPOPER: 6, DESCROPER: "TOP 6" },
  ];
  const availableNegotiations = operation === 6
    ? negotiations.filter((item) => Number(item.CODTIPVENDA) === 53)
    : negotiations;
  const total = useMemo(() => cartTotal(cart), [cart]);
  const totalUnits = cart.reduce((sum, item) => sum + item.quantity, 0);
  const promotionalProduct = (product: Product) => {
    if (!promotions) return product;
    const existing = cart.find(item => item.CODPROD === product.CODPROD);
    const preview = existing || { ...product, quantity: Number(product.AGRUPMIN || 1) };
    return applyPromotions([...cart.filter(item => item !== existing), preview], promotions,
      { partner: Number(partner.CODPARC), company: companyCode, table: priceCode, negotiation, operation }).at(-1)!;
  };

  const goToPhase = (nextPhase: OrderPhase) => {
    if (nextPhase === phase) return;
    const current = window.history.state as AppHistoryState | null;
    window.history.pushState(
      { ...(current ?? {}), norteSulVendas: true, view: "new", phase: nextPhase } satisfies AppHistoryState,
      "",
      window.location.href,
    );
    setPhase(nextPhase);
  };

  const openSendConfirmation = () => {
    const current = window.history.state as AppHistoryState | null;
    window.history.pushState(
      { ...(current ?? {}), norteSulVendas: true, view: "new", phase, dialog: "send" } satisfies AppHistoryState,
      "",
      window.location.href,
    );
    setShowConfirm(true);
  };

  const openGroupFilter = () => {
    const current = window.history.state as AppHistoryState | null;
    setPendingGroups(selectedGroups);
    setGroupSearch("");
    setExpandedGroups([]);
    window.history.pushState(
      { ...(current ?? {}), norteSulVendas: true, view: "new", phase, dialog: "groups" } satisfies AppHistoryState,
      "",
      window.location.href,
    );
    setShowGroupFilter(true);
  };

  const openBrandFilter = () => {
    const current = window.history.state as AppHistoryState | null;
    setPendingBrand(brand);
    window.history.pushState(
      { ...(current ?? {}), norteSulVendas: true, view: "new", phase, dialog: "brand" } satisfies AppHistoryState,
      "",
      window.location.href,
    );
    setShowBrandFilter(true);
  };

  const closeGroupFilter = () => {
    const current = window.history.state as AppHistoryState | null;
    if (current?.dialog === "groups") window.history.back();
    else setShowGroupFilter(false);
  };

  const closeBrandFilter = () => {
    const current = window.history.state as AppHistoryState | null;
    if (current?.dialog === "brand") window.history.back();
    else setShowBrandFilter(false);
  };

  useEffect(() => {
    const initialPhase = draft?.phase ?? "header";
    const current = window.history.state as AppHistoryState | null;
    if (current?.norteSulVendas && current.view === "new") {
      window.history.replaceState({ ...current, phase: "header" } satisfies AppHistoryState, "", window.location.href);
      if (initialPhase === "products" || initialPhase === "review") {
        window.history.pushState({ ...current, phase: "products" } satisfies AppHistoryState, "", window.location.href);
      }
      if (initialPhase === "review") {
        window.history.pushState({ ...current, phase: "review" } satisfies AppHistoryState, "", window.location.href);
      }
    }

    const handlePhaseBack = (event: PopStateEvent) => {
      const state = event.state as AppHistoryState | null;
      if (state?.norteSulVendas && state.view === "new") {
        if (state.phase) setPhase(state.phase);
        setShowConfirm(state.dialog === "send");
        setShowGroupFilter(state.dialog === "groups");
        setShowBrandFilter(state.dialog === "brand");
      }
    };
    window.addEventListener("popstate", handlePhaseBack);
    return () => window.removeEventListener("popstate", handlePhaseBack);
  }, []);

  const applyOfflineOptions = () => {
    const options = loadedOrderOptions(ownOrderSnapshot, currentUserId, actingSellerId, Number(partner.CODPARC), companyCode, operation);
    if (!options) return false;
    setCompanies(options.companies);
    if (companyCode !== options.company) setCompanyCode(options.company);
    setTables(options.tables);
    setNegotiations(options.negotiations);
    setOperations(options.operations);
    if (!options.tables.some(table => table.CODTAB === priceCode)) setPriceCode(options.tables[0].CODTAB);
    if (!options.negotiations.some(row => row.CODTIPVENDA === negotiation) || operation === 6) {
      const preferred = options.negotiations.find(row => row.CODTIPVENDA === (operation === 6 ? 53 : 23));
      setNegotiation((preferred ?? options.negotiations[0]).CODTIPVENDA);
    }
    return true;
  };

  const offlineProductMatchesCompany = (item: ApiRow) =>
    Number(item.CODLOCAL) === 1010101
    && (item.CODEMP == null ? companyCode === 1 : Number(item.CODEMP) === companyCode);

  const loadedCatalog = useMemo(() => phase === "products"
    ? loadedOrderCatalog(ownOrderSnapshot, companyCode, priceCode) : null,
  [phase, ownOrderSnapshot, companyCode, priceCode]);
  const catalogRows: ApiRow[] | null = useMemo(() => showOutOfStock ? loadedCatalog
    : loadedCatalog?.filter(item => item.DISPONIVEL > 0 && item.VLRVENDA > 0) ?? null,
  [loadedCatalog, showOutOfStock]);

  const offlineGroups = () => {
    if (!offlineData) return [] as ProductGroup[];
    const eligible = new Set(
      (catalogRows ?? offlineData.products)
        .filter((item) =>
          offlineProductMatchesCompany(item)
          && Number(item.CODTAB) === priceCode
          && (!brand || String(item.MARCA || "SEM MARCA").toUpperCase() === brand.toUpperCase()),
        )
        .map((item) => Number(item.CODGRUPOPROD)),
    );
    const availableGroups = (offlineData.productGroups ?? []).map((item) => ({
      CODGRUPOPROD: Number(item.CODGRUPOPROD),
      DESCRGRUPOPROD: String(item.DESCRGRUPOPROD || `Grupo ${item.CODGRUPOPROD}`),
      CODGRUPAI: Number(item.CODGRUPAI || 0),
      GRAU: Number(item.GRAU || 0),
      ANALITICO: String(item.ANALITICO || "S"),
      ELEGIVEL: eligible.has(Number(item.CODGRUPOPROD)) ? 1 : 0,
    }));
    const byCode = new Map(availableGroups.map((group) => [group.CODGRUPOPROD, group]));
    const visible = new Set<number>();
    eligible.forEach((code) => {
      let current = byCode.get(code);
      if (!current) {
        visible.add(code);
        return;
      }
      while (current && !visible.has(current.CODGRUPOPROD)) {
        visible.add(current.CODGRUPOPROD);
        current = byCode.get(Number(current.CODGRUPAI || 0));
      }
    });
    const hierarchy = availableGroups.filter((group) => visible.has(group.CODGRUPOPROD));
    if (hierarchy.length) return hierarchy;
    return [...eligible].map((code) => {
      const product = offlineData.products.find((item) => Number(item.CODGRUPOPROD) === code);
      return {
        CODGRUPOPROD: code,
        DESCRGRUPOPROD: String(product?.DESCRGRUPOPROD || `Grupo ${code}`),
        CODGRUPAI: 0,
        GRAU: 0,
        ANALITICO: "S",
        ELEGIVEL: 1,
      };
    });
  };

  const offlineBrands = () => {
    const values = new Set<string>();
    (catalogRows ?? offlineData?.products ?? [])
      .filter((item) => offlineProductMatchesCompany(item) && Number(item.CODTAB) === priceCode)
      .forEach((item) => values.add(String(item.MARCA || "SEM MARCA")));
    return [...values].sort((left, right) => left.localeCompare(right, "pt-BR")).map((MARCA) => ({ MARCA }));
  };

  const filterOfflineProducts = () => {
    const term = normalizeProductSearch(search);
    const tokens = term.split(/\s+/).filter(Boolean);
    const filtered = (catalogRows ?? offlineData?.products ?? [])
      .filter((item) => {
        if (!offlineProductMatchesCompany(item) || Number(item.CODTAB) !== priceCode) return false;
        if (term) {
          const searchable = normalizeProductSearch(
            `${item.DESCRPROD} ${item.CODPROD} ${item.REFERENCIA || ""} ${item.MARCA || ""}`,
          );
          return tokens.every((token) => searchable.includes(token));
        }
        return (
          (!selectedGroups.length || selectedGroups.includes(Number(item.CODGRUPOPROD)))
          && (!brand || String(item.MARCA || "SEM MARCA").toUpperCase() === brand.toUpperCase())
        );
      })
      .sort((left, right) => {
        if (!term) return catalogRows ? 0 : String(left.DESCRPROD).localeCompare(String(right.DESCRPROD), "pt-BR");
        const leftCode = String(left.CODPROD);
        const rightCode = String(right.CODPROD);
        const relevance = (item: ApiRow, code: string) =>
          code === term ? 0
            : code.startsWith(term) ? 1
              : normalizeProductSearch(item.DESCRPROD).startsWith(term) ? 2 : 3;
        return relevance(left, leftCode) - relevance(right, rightCode)
          || String(left.DESCRPROD).localeCompare(String(right.DESCRPROD), "pt-BR");
      }) as Product[];
    if (catalogRows !== null) return filtered;
    const consolidated = new Map<number, Product>();
    filtered.forEach((product) => {
      const current = consolidated.get(Number(product.CODPROD));
      const available = Number(product.DISPONIVEL || 0);
      if (!current) {
        consolidated.set(Number(product.CODPROD), { ...product, LOT_DISPONIVEL: available });
        return;
      }
      const total = Number(current.DISPONIVEL || 0) + available;
      consolidated.set(Number(product.CODPROD), compareLotExpiry(product, current) < 0
        ? { ...product, DISPONIVEL: total, LOT_DISPONIVEL: available }
        : { ...current, DISPONIVEL: total });
    });
    return [...consolidated.values()];
  };
  const useLocalProducts = !delegatedOrder && (!online || (catalogRows !== null && !productHighlight));
  const localProducts = useMemo(() => phase === "products" && browseProducts
    && (useLocalProducts || catalogRows !== null) ? filterOfflineProducts() : [],
  [phase, browseProducts, useLocalProducts, catalogRows, offlineData, companyCode, priceCode, selectedGroups, brand, search]);

  const cartProductCodes = [...new Set(cart.map(item => Number(item.CODPROD)))].sort((a,b) => a-b).join(',');
  const currentPricingKey = duplicatePricingKey(partner.CODPARC, companyCode, priceCode, cart);
  const preparedPriceKey = useRef(preparedDuplicate?.priceKey);
  useEffect(() => {
    let active = true;
    if (prepared.current?.sellerId === actingSellerId && prepared.current.online === online && preparedPriceKey.current === currentPricingKey) {
      setPricesReady(true);
      return;
    }
    preparedPriceKey.current = undefined;
    setPricesReady(false); setPricesError('');
    if (!cartProductCodes) { setPricesReady(true); return; }
    if (!companyCode || !priceCode) return;
    const update = (data: OrderPriceResult) => {
      if (!active) return;
      // Valida antes de atualizar o estado: uma falha mantém todos os itens.
      refreshDraftPrices(cart, data.rows, data.company, data.priceCode, true);
      setCart(current => {
        const base = refreshDraftPrices(current, data.rows, data.company, data.priceCode);
        return promotions ? applyPromotions(base, promotions, { partner:Number(partner.CODPARC), company:data.company, table:data.priceCode, negotiation, operation }) : base;
      });
      if (data.priceCode!==priceCode) setPriceCode(data.priceCode);
      setPricesReady(true);
    };
    if (ownOrderSnapshot?.basePrices) {
      try {
        update({ company: companyCode, priceCode, priceName:'', rows: ownOrderSnapshot.basePrices });
        return;
      } catch (err) {
        if (!online) { setPricesError(err instanceof Error ? err.message : 'Não foi possível carregar os preços salvos.'); return; }
      }
    }
    if (!online) {
      setPricesError('Faça uma nova carga para obter os preços-base da tabela.');
    } else {
      api<OrderPriceResult>('/api/sankhya/order-prices', { method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ partner:partner.CODPARC, company:companyCode, seller:actingSellerId, products:cartProductCodes.split(',').map(Number) }) })
        .then(update).catch(err => { if (active) setPricesError(err.message); });
    }
    return () => { active = false; };
  }, [cartProductCodes, currentPricingKey, ownOrderSnapshot, companyCode, priceCode, actingSellerId, partner.CODPARC, online]);

  const currentDraft = (): OrderDraft => ({
    id: draftId,
    ...(draft?.backupId ? { backupId: draft.backupId } : {}),
    updatedAt: Date.now(),
    sellerId: actingSellerId,
    sellerName: actingSellerName,
    phase,
    partner,
    companyCode,
    operation,
    priceCode,
    priceName: selectedTable?.NOMETAB ?? draft?.priceName ?? "",
    negotiation,
    negotiationName: selectedNegotiation?.DESCRTIPVENDA ?? draft?.negotiationName ?? "",
    observation,
    cart,
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setOptionsError("");
    if (applyOfflineOptions()) {
      setLoading(false);
      return;
    }
    if (!online) {
      if (!delegatedOrder) setOptionsError("A carga salva não contém as condições completas deste pedido. Conecte-se ou atualize a carga.");
      setLoading(false);
      return;
    }
    api<{ partner: ApiRow; companies: OrderCompany[]; company: number; tables: PriceTable[]; negotiations: Negotiation[]; operations: OrderOperation[] }>(
      `/api/sankhya/data?kind=orderOptions&partner=${partner.CODPARC}&seller=${actingSellerId}&company=${companyCode}`,
      { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setCompanies(result.companies);
        setOperations(result.operations);
        if (companyCode !== Number(result.company)) setCompanyCode(Number(result.company));
        setTables(result.tables);
        setNegotiations(result.negotiations);
        if (!result.tables.some(table => Number(table.CODTAB) === priceCode)) {
          const preferred = result.tables.find((table) => Number(table.CODTAB) === Number(result.partner.CODTAB));
          setPriceCode(Number(preferred?.CODTAB ?? result.tables[0]?.CODTAB ?? 0));
        }
        if (!result.negotiations.some(item => Number(item.CODTIPVENDA) === negotiation) || operation === 6) {
          const preferred = result.negotiations.find((item) => Number(item.CODTIPVENDA) === (operation === 6 ? 53 : 23));
          setNegotiation(Number(preferred?.CODTIPVENDA ?? result.negotiations[0]?.CODTIPVENDA ?? 0));
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOptionsError(err.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [partner.CODPARC, companyCode, operation, actingSellerId, delegatedOrder, online, ownOrderSnapshot, optionsAttempt]);

  useEffect(() => {
    if (phase !== "products" || (!showGroupFilter && !showBrandFilter) || !priceCode || delegatedOptionsUnavailable) return;
    setProductFiltersError("");
    setLoadingProductFilters(false);
    if (!online || catalogRows !== null) {
      const cachedGroups = offlineGroups();
      setGroups(cachedGroups);
      setBrands(offlineBrands());
      setExpandedGroups([]);
      return;
    }
    const controller = new AbortController();
    setLoadingProductFilters(true);
    setGroups([]);
    setBrands([]);
    api<{ rows: ProductGroup[]; brands: ProductBrand[] }>(
      `/api/sankhya/data?kind=productGroups&partner=${partner.CODPARC}&priceCode=${priceCode}&company=${companyCode}&brand=${encodeURIComponent(brand)}&seller=${actingSellerId}&includeOutOfStock=${Number(showOutOfStock)}`,
      { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setGroups(result.rows);
        setBrands(result.brands);
        setExpandedGroups([]);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const cached = delegatedOrder ? [] : offlineGroups();
        if (cached.length) setGroups(cached);
        else setProductFiltersError(err.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingProductFilters(false); });
    return () => controller.abort();
  }, [phase, showGroupFilter, showBrandFilter, productFiltersAttempt, priceCode, companyCode, brand, partner.CODPARC, actingSellerId, online, offlineData, showOutOfStock, catalogRows, delegatedOrder, delegatedOptionsUnavailable]);

  useEffect(() => {
    setProducts([]);
    setProductPage(1);
    setHasMoreProducts(false);
    setLoadingMoreProducts(false);
    setProductSearchError("");
    const historyNeedsInternet = productHighlight === "lastPurchase" && !online;
    const shouldLoad = phase === "products" && !!priceCode && !!companyCode && browseProducts && !delegatedOptionsUnavailable && !historyNeedsInternet;
    setLoadingProducts(shouldLoad && !useLocalProducts);
    if (!shouldLoad) return;
    const controller = new AbortController();
    catalogRequestRef.current = controller;
    if (useLocalProducts) {
      setProducts(localProducts.slice(0, PRODUCT_PAGE_SIZE));
      setHasMoreProducts(localProducts.length > PRODUCT_PAGE_SIZE);
      return () => controller.abort();
    }
    const timer = window.setTimeout(() => {
      setLoadingProducts(true);
      setHasMoreProducts(false);
      const params = new URLSearchParams({
        kind: "products",
        partner: String(partner.CODPARC),
        priceCode: String(priceCode),
        company: String(companyCode),
        groups: selectedGroups.join(","),
        brand,
        q: search,
        seller: String(actingSellerId),
        highlight: productHighlight,
        includeOutOfStock: String(Number(showOutOfStock)),
        page: "1",
        limit: String(PRODUCT_PAGE_SIZE),
      });
      api<{ rows: Product[]; hasMore: boolean }>(`/api/sankhya/data?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) })
        .then((result) => {
          if (controller.signal.aborted) return;
          setProducts(result.rows);
          setProductPage(1);
          setHasMoreProducts(result.hasMore);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          const cached = productHighlight || delegatedOrder ? [] : catalogRows === null ? filterOfflineProducts() : localProducts;
          if (cached.length) {
            setProducts(cached.slice(0, PRODUCT_PAGE_SIZE));
            setProductPage(1);
            setHasMoreProducts(false);
          }
          else setProductSearchError(err.message);
        })
        .finally(() => { if (!controller.signal.aborted) setLoadingProducts(false); });
    }, search.trim() ? 220 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [phase, selectedGroups.join(","), brand, search, productHighlight, priceCode, companyCode, partner.CODPARC, actingSellerId, useLocalProducts, localProducts, browseProducts, showOutOfStock, delegatedOptionsUnavailable, delegatedOrder, productSearchAttempt, online]);

  const loadMoreProducts = () => {
    const signal = catalogRequestRef.current?.signal;
    if (!signal || signal.aborted || loadingProducts || loadingMoreProducts || !hasMoreProducts) return;
    const nextPage = productPage + 1;
    setLoadingMoreProducts(true);
    if (useLocalProducts) {
      setProducts(localProducts.slice(0, nextPage * PRODUCT_PAGE_SIZE));
      setProductPage(nextPage);
      setHasMoreProducts(localProducts.length > nextPage * PRODUCT_PAGE_SIZE);
      setLoadingMoreProducts(false);
      return;
    }
    const params = new URLSearchParams({
      kind: "products",
      partner: String(partner.CODPARC),
      priceCode: String(priceCode),
      company: String(companyCode),
      groups: selectedGroups.join(","),
      brand,
      q: search,
      seller: String(actingSellerId),
      highlight: productHighlight,
      includeOutOfStock: String(Number(showOutOfStock)),
      page: String(nextPage),
      limit: String(PRODUCT_PAGE_SIZE),
    });
    api<{ rows: Product[]; hasMore: boolean }>(`/api/sankhya/data?${params}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) })
      .then((result) => {
        if (signal.aborted) return;
        setProducts((current) => [...current, ...result.rows]);
        setProductPage(nextPage);
        setHasMoreProducts(result.hasMore);
      })
      .catch((err) => { if (!signal.aborted) setError(err.message); })
      .finally(() => { if (!signal.aborted) setLoadingMoreProducts(false); });
  };

  useEffect(() => {
    const target = productLoadMoreRef.current;
    if (!target || !hasMoreProducts || loadingProducts || loadingMoreProducts) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) loadMoreProducts();
    }, { rootMargin: "180px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMoreProducts, loadingProducts, loadingMoreProducts, productPage, products.length, localProducts, useLocalProducts, phase, selectedGroups.join(","), brand, search, productHighlight, priceCode, companyCode, actingSellerId]);

  useLayoutEffect(() => {
    void onSaveDraft(currentDraft()).catch(() => {
      setError("Falha ao salvar o rascunho. Mantenha esta tela aberta e tente salvar novamente.");
    });
  }, [phase, companyCode, operation, priceCode, negotiation, observation, cart]);

  const setQuantity = (product: Product, change: number, absolute = false) => {
    if (!absolute && change > 0 && !(Number(product.VLRVENDA) > 0)) return;
    setCart((current) => {
      const existing = current.includes(product as CartItem) ? product as CartItem : current.find(item => Number(item.CODPROD)===Number(product.CODPROD));
      const grouping = Math.max(Number(product.AGRUPMIN || 1), 1);
      // Reduzir deve retirar somente a quantidade solicitada, mesmo se o estoque mudou.
      let next = Math.max(0, (existing?.quantity || 0) + change * grouping);
      if (absolute) {
        const matches = (item: CartItem) => Number(item.CODPROD) === Number(product.CODPROD);
        const total = current.reduce((sum, item) => matches(item) ? sum + item.quantity : sum, 0);
        if (change === total) return current;
        if (change === 0) return current.filter(item => !matches(item));
        if (change < total) {
          let toRemove = total - change;
          return current.flatMap(item => {
            if (!matches(item) || toRemove <= 0) return [item];
            const removed = Math.min(item.quantity, toRemove);
            toRemove -= removed;
            return removed === item.quantity ? [] : [{ ...item, quantity: item.quantity - removed }];
          });
        }
        if (!(Number(product.VLRVENDA) > 0)) return current;
        next = (existing?.quantity || 0) + (change - total);
      }
      if (!next) return current.filter((item) => item !== existing);
      if (existing) return current.map((item) => item === existing ? { ...item, quantity: next } : item);
      return [...current, { ...product, CODLOCAL:1010101, CONTROLE:' ', quantity: next }];
    });
  };

  const quantityOf = (product: Product) =>
    cart.filter(item => Number(item.CODPROD)===Number(product.CODPROD)).reduce((sum,item) => sum+item.quantity,0);
  const editQuantity = (product: Product, value: string) => {
    const grouping = Math.max(Number(product.AGRUPMIN || 1), 1);
    const quantity = parseOrderQuantity(value, grouping);
    setError(current => current.startsWith("Quantidade inválida:") ? "" : current);
    if (quantity === null) {
      setError(`Quantidade inválida: informe um múltiplo de ${grouping.toLocaleString("pt-BR")} para ${product.DESCRPROD}.`);
      return;
    }
    setQuantity(product, quantity, true);
  };
  const cartItemOf = (product: Product) =>
    cart.find(item => Number(item.CODPROD)===Number(product.CODPROD));
  const setAdjustment = (product: Product, value: string) => {
    setCart(current => {
      const target = current.includes(product as CartItem) ? product as CartItem : current.find(item => Number(item.CODPROD)===Number(product.CODPROD));
      if (!target) return current;
      const adjustmentPercent = manualAdjustmentFromDisplay(target, value);
      if (adjustmentPercent === undefined) return current;
      return current.map(item => item===target ? { ...item, adjustmentPercent } : item);
    });
  };
  const removeCartItem = (index: number) => setCart(current => current.filter((_, rowIndex) => rowIndex !== index));

  const openProductDetails = (product: Product) => {
    setPurchaseHistory(null);
    setPurchasePage(1);
    setProductDetails(product);
    setProductLots([]);
    setProductLotsError("");
    if (ownOrderSnapshot || !online) {
      const lots = (ownOrderSnapshot?.products ?? [])
        .filter((item) =>
          offlineProductMatchesCompany(item)
          && Number(item.CODPROD) === Number(product.CODPROD)
          && Number(item.CODTAB) === priceCode,
        )
        .map((item) => ({
          ...item,
          ESTOQUE: Number(item.ESTOQUE ?? item.DISPONIVEL ?? 0),
          RESERVADO: Number(item.RESERVADO || 0),
          DISPONIVEL: Number(item.DISPONIVEL || 0),
        })) as ProductLot[];
      if (lots.length || !online) {
        setProductLots(lots);
        if (!lots.length) setProductLotsError("Detalhes dos lotes indisponíveis na carga offline.");
        return;
      }
    }
    setLoadingProductLots(true);
    const params = new URLSearchParams({
      kind: "productLots",
      product: String(product.CODPROD),
      partner: String(partner.CODPARC),
      priceCode: String(priceCode),
      company: String(companyCode),
      seller: String(actingSellerId),
    });
    api<{ rows: ProductLot[] }>(`/api/sankhya/data?${params}`)
      .then((result) => setProductLots(result.rows))
      .catch((err) => setProductLotsError(err.message))
      .finally(() => setLoadingProductLots(false));
  };

  const clearProductFilters = () => {
    setBrand("");
    setPendingBrand("");
    setSelectedGroups([]);
    setPendingGroups([]);
    setExpandedGroups([]);
    setGroupSearch("");
    setSearch("");
    setProductHighlight("");
    setError("");
  };

  const groupsByParent = new Map<number, ProductGroup[]>();
  groups.forEach((group) => {
    const parent = Number(group.CODGRUPAI || 0);
    groupsByParent.set(parent, [...(groupsByParent.get(parent) ?? []), group]);
  });
  groupsByParent.forEach((items) =>
    items.sort((left, right) => left.DESCRGRUPOPROD.localeCompare(right.DESCRGRUPOPROD, "pt-BR")),
  );
  const groupCodes = new Set(groups.map((group) => Number(group.CODGRUPOPROD)));
  const rootGroups = groups.filter((group) => !groupCodes.has(Number(group.CODGRUPAI || 0)));

  const selectableInBranch = (code: number): number[] => {
    const current = groups.find((group) => Number(group.CODGRUPOPROD) === code);
    const own = Number(current?.ELEGIVEL || 0) === 1 ? [code] : [];
    return [
      ...own,
      ...(groupsByParent.get(code) ?? []).flatMap((child) => selectableInBranch(Number(child.CODGRUPOPROD))),
    ];
  };

  const togglePendingGroup = (code: number) => {
    const branch = selectableInBranch(code);
    const allSelected = branch.length > 0 && branch.every((item) => pendingGroups.includes(item));
    setPendingGroups((current) =>
      allSelected
        ? current.filter((item) => !branch.includes(item))
        : [...new Set([...current, ...branch])],
    );
  };

  const groupMatches = (group: ProductGroup): boolean => {
    const term = groupSearch.trim().toLocaleLowerCase("pt-BR");
    if (!term) return true;
    if (`${group.DESCRGRUPOPROD} ${group.CODGRUPOPROD}`.toLocaleLowerCase("pt-BR").includes(term)) return true;
    return (groupsByParent.get(Number(group.CODGRUPOPROD)) ?? []).some(groupMatches);
  };

  const renderGroupBranch = (group: ProductGroup, depth = 0): ReactNode => {
    if (!groupMatches(group)) return null;
    const code = Number(group.CODGRUPOPROD);
    const children = groupsByParent.get(code) ?? [];
    const isExpanded = expandedGroups.includes(code) || Boolean(groupSearch.trim());
    const selectable = selectableInBranch(code);
    const checked = selectable.length > 0 && selectable.every((item) => pendingGroups.includes(item));
    return (
      <div className="group-tree-branch" key={code}>
        <div className="group-tree-row" style={{ paddingLeft: `${depth * 22 + 6}px` }}>
          {children.length ? (
            <button
              className="tree-toggle"
              aria-label={isExpanded ? "Recolher grupo" : "Expandir grupo"}
              onClick={() => setExpandedGroups((current) =>
                current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
              )}
            >
              <ChevronDown className={isExpanded ? "" : "collapsed"} size={19} />
            </button>
          ) : <span className="tree-spacer" />}
          <button className="group-tree-label" onClick={() => togglePendingGroup(code)} disabled={!selectable.length}>
            <span>{group.DESCRGRUPOPROD}</span>
            <small>Cód. {code}</small>
          </button>
          <input
            type="checkbox"
            checked={checked}
            disabled={!selectable.length}
            aria-label={`Selecionar ${group.DESCRGRUPOPROD}`}
            onChange={() => togglePendingGroup(code)}
          />
        </div>
        {children.length > 0 && isExpanded && children.map((child) => renderGroupBranch(child, depth + 1))}
      </div>
    );
  };

  const closeOrder = async () => {
    try { await onSaveDraft(currentDraft()); onBack(); }
    catch { setError("Não foi possível salvar. O pedido permanece aberto."); }
  };

  const saveAndClose = async () => {
    try { await onSaveDraft(currentDraft()); onSaved(); }
    catch { setError("Não foi possível salvar. O pedido permanece aberto."); }
  };

  const sendOrder = async () => {
    if (!cart.length) return;
    if (!pricesReady || pricesError) { setError(pricesError || 'Aguarde a atualização dos preços da tabela.'); return; }
    if (!promotions || promotionsError || cart.some(item => item.promotionError)) {
      setError(promotionsError || cart.find(item => item.promotionError)?.promotionError || 'Aguarde a atualização dos descontos promocionais.');
      return;
    }
    if (!online) {
      setError("O pedido foi mantido como rascunho. Conecte-se à internet para enviar ao Sankhya.");
      setShowConfirm(false);
      return;
    }
    setSending(true);
    setError("");
    try {
      await onSaveDraft(currentDraft());
      await api("/api/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: currentDraft() }),
      });
      const result = await api<{ orderId?: string }>("/api/sankhya/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partner: partner.CODPARC,
          operation,
          negotiation,
          priceCode,
          company: companyCode,
          seller: actingSellerId,
          observation,
          items: cart.map((item) => ({
            product: Number(item.CODPROD),
            quantity: item.quantity,
            unitPrice: Number(item.VLRVENDA),
            adjustmentPercent: itemAdjustment(item),
            promotionId: item.promotionId, promotionalPrice: item.promotionalPrice,
            volume: item.CODVOL,
            location: Number(item.CODLOCAL),
            control: item.CONTROLE,
            priceTable: Number(item.NUTAB),
          })),
        }),
      });
      if (!result.orderId) throw new Error("Envio sem confirmação do número do pedido. Rascunho preservado; confira no Sankhya antes de reenviar.");
      onSent(result.orderId, draftId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Falha no envio.";
      const changed = message.match(/^[AO] (?:preço|tabela|promoção) do produto \d+ mudou\./i);
      setError(ownOrderSnapshot && changed ? `${changed[0]} Atualize a carga e reabra o rascunho antes de enviar.` : message);
      const current = window.history.state as AppHistoryState | null;
      if (current?.dialog === "send") window.history.back();
      else setShowConfirm(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page new-order-page">
      <header className="new-header order-editor-header">
        <button className="back-button" aria-label="Voltar" onClick={closeOrder}><ArrowLeft size={20} /></button>
        <div className="order-editor-heading"><h1>{draft ? "Continuar pedido" : "Novo pedido"}</h1><p title={actingSellerName}>{actingSellerName}</p></div>
        <span className="draft-saved"><FileText size={15} /> Rascunho automático</span>
        <span className={`sync-badge ${online ? "" : "offline"}`}>
          {online ? <CloudCheck size={16} /> : <CloudOff size={16} />}
          {online ? "Sankhya online" : "Modo offline"}
        </span>
      </header>

      <nav className="order-phase-nav" aria-label="Navegação do pedido">
        <button className={phase === "header" ? "active" : ""} onClick={() => goToPhase("header")}>
          <ClipboardList size={17} /><span><small>Pedido</small>Cabeçalho</span>
        </button>
        <ArrowRight className="phase-arrow" size={16} />
        <button className={phase === "products" ? "active" : ""} disabled={!priceCode || !negotiation || delegatedOptionsUnavailable} onClick={() => goToPhase("products")}>
          <ShoppingCart size={17} /><span><small>Seleção</small>Produtos</span>
        </button>
        <ArrowRight className="phase-arrow" size={16} />
        <button className={phase === "review" ? "active" : ""} disabled={!cart.length} onClick={() => goToPhase("review")}>
          <CheckCircle2 size={17} /><span><small>Finalização</small>Revisão</span>
        </button>
      </nav>

      <div className="new-content order-workspace">
        {delegatedOrder && !online ? <div className="global-error" role="alert">{DELEGATED_ORDER_OFFLINE} Seu rascunho foi mantido.</div> : optionsError && (
          <div className="global-error" role="alert">{optionsError} {online && <button type="button" className="secondary" onClick={() => setOptionsAttempt(current => current + 1)}>Tentar novamente</button>}</div>
        )}
        {phase === "header" && (
          <section className="form-section conditions">
            <div className="section-heading"><div><span className="eyebrow">Cabeçalho do pedido</span><h2>Condições comerciais</h2><p>Confira a tabela cadastrada para o cliente e escolha o tipo de negociação.</p></div></div>
            <div className="selected-client"><span className="client-avatar"><Building2 /></span><div><small>Cliente selecionado</small><strong>{partner.NOMEPARC}</strong><span>Cód. {partner.CODPARC}{partner.GRUPOICMS != null ? ` · Grupo ICMS ${partner.GRUPOICMS}` : ""}</span></div></div>
            {loading && online ? <div className="empty-state"><LoaderCircle className="spin" /> Carregando condições do Sankhya...</div> : !delegatedOptionsUnavailable && (
              <div className="condition-grid">
                <label>Empresa
                  <select className="native-select" value={companyCode} onChange={(event) => {
                    if (cart.length && !window.confirm("Trocar a empresa removerá os produtos deste pedido. Deseja continuar?")) return;
                    setCompanyCode(Number(event.target.value));
                    setPriceCode(0);
                    setBrand("");
                    setSelectedGroups([]);
                    setProducts([]);
                    setCart([]);
                  }}>
                    <option value={0}>Selecione a empresa</option>
                    {companies.map((company) => <option key={company.CODEMP} value={company.CODEMP}>{company.CODEMP} — {company.NOMEFANTASIA}{company.GRUPOICMS != null ? ` · Grupo ICMS ${company.GRUPOICMS}` : ""}</option>)}
                  </select>
                  <small>Empresa vinculada ao Grupo ICMS/ISS do cliente.</small>
                </label>
                <label>Tipo de operação
                  <select className="native-select" value={operation} onChange={(event) => {
                    const nextOperation = Number(event.target.value);
                    setOperation(nextOperation);
                    setNegotiation(nextOperation === 6 ? 53 : 23);
                  }}>
                    {availableOperations.map((item) => <option key={item.CODTIPOPER} value={item.CODTIPOPER}>TOP {item.CODTIPOPER} — {item.DESCROPER}</option>)}
                  </select>
                  <small>{operation === 6 ? "A TOP 6 utiliza exclusivamente a negociação 53." : "A TOP 5 inicia com a negociação 23."}</small>
                </label>
                <label>Tabela de preço
                  <select className="native-select" value={priceCode} onChange={(event) => {
                    if (cart.length && !window.confirm("Trocar a tabela de preço removerá os produtos deste pedido. Deseja continuar?")) return;
                    setPriceCode(Number(event.target.value));
                    setBrand("");
                    setSelectedGroups([]);
                    setProducts([]);
                    setCart([]);
                  }}>
                    <option value={0}>Selecione a tabela</option>
                    {tables.map((table) => <option key={table.CODTAB} value={table.CODTAB}>{table.CODTAB} — {table.NOMETAB}</option>)}
                  </select>
                  <small>Tabela ativa do Grupo ICMS/ISS para a empresa selecionada.</small>
                </label>
                <label>Tipo de negociação
                  <select className="native-select" value={negotiation} onChange={(event) => setNegotiation(Number(event.target.value))}>
                    <option value={0}>Selecione a negociação</option>
                    {availableNegotiations.map((item) => <option key={item.CODTIPVENDA} value={item.CODTIPVENDA}>{item.CODTIPVENDA} — {item.DESCRTIPVENDA}</option>)}
                  </select>
                </label>
                <label className="observation-field">Observação<textarea value={observation} onChange={(event) => setObservation(event.target.value)} placeholder="Informações adicionais do pedido" /></label>
              </div>
            )}
            <div className="rule-card"><ShieldCheck size={22} /><div><strong>Regras do Sankhya aplicadas</strong><p>A carteira, o Grupo de ICMS, a tabela, a negociação e a TOP selecionada serão revalidados antes do envio.</p></div></div>
          </section>
        )}

        {phase === "products" && (
          <section className="form-section products-section">
            <div className="compact-product-filters">
              <div className="search-box product-search">
                <Search size={19} aria-hidden="true" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar produto" aria-label="Pesquisar produto" />
                {search && <button type="button" className="product-search-clear" onClick={() => setSearch("")} aria-label="Limpar busca"><X size={16} aria-hidden="true" /></button>}
              </div>
              <div className="product-catalog-filter-row">
                <div className="product-filter-tabs" role="group" aria-label="Filtros dos produtos">
                  <button className={brand ? "active" : ""} onClick={openBrandFilter}>
                    Marca{brand && <span className="filter-active-dot" />}
                  </button>
                  <span />
                  <button className={selectedGroups.length ? "active" : ""} onClick={openGroupFilter}>
                    Grupo{selectedGroups.length > 0 && <small>{selectedGroups.length}</small>}
                  </button>
                </div>
                <details className="product-catalog-settings">
                  <summary className="icon-button" aria-label="Configurações do catálogo" title="Configurações do catálogo"><Settings size={19} /></summary>
                  <div className="product-catalog-options"><label><input type="checkbox" checked={showOutOfStock} onChange={event => updateOutOfStockPreference(event.target.checked)} /> Mostrar itens sem estoque</label></div>
                </details>
              </div>
              {showOutOfStock && !online && loadedCatalog === null && <p className="product-catalog-note">Faça uma nova carga online para ver também os itens sem estoque.</p>}
              <div className="product-filter-tabs product-highlight-tabs" role="group" aria-label="Destaques dos produtos">
                <button className={productHighlight === "promotion" ? "active" : ""} onClick={() => setProductHighlight((current) => current === "promotion" ? "" : "promotion")}>Promoções</button><span />
                <button className={productHighlight === "lastPurchase" ? "active" : ""} onClick={() => setProductHighlight((current) => current === "lastPurchase" ? "" : "lastPurchase")}>Últimas compras</button><span />
                <button className={productHighlight === "bestSellers" ? "active" : ""} onClick={() => setProductHighlight((current) => current === "bestSellers" ? "" : "bestSellers")}>Mais vendidos</button>
              </div>
              {hasProductFilters && (
                <div className="product-filter-actions">
                  <button onClick={clearProductFilters}><X size={14} /> Limpar filtros</button>
                </div>
              )}
            </div>
            <div className="product-list">
              {delegatedOptionsUnavailable ? null :
                !browseProducts ? <div className="empty-state product-filter-empty"><Filter size={22} /> Selecione uma marca, grupo ou pesquise um produto</div> :
                loadingProducts ? <div className="empty-state" role="status"><LoaderCircle className="spin" /> Carregando produtos…</div> :
                  products.map((product) => {
                    const priced = promotionalProduct(product);
                    const finalPrice = adjustedUnitPrice(priced);
                    const selected = cartItemOf(product);
                    const inStock = Number(product.DISPONIVEL) > 0;
                    const hasPrice = Number(product.VLRVENDA) > 0;
                    return (
                    <article key={product.CODPROD} className={quantityOf(product) ? "selected" : ""}>
                      <button className="product-icon product-image-button" onClick={() => setProductImagePreview(product)} aria-label={`Ampliar imagem de ${product.DESCRPROD}`}>
                        <Sprout size={22} />
                        <img key={online ? "online" : "offline"} loading="lazy" decoding="async" src={productImageUrl(product)} alt=""
                          onError={event => { event.currentTarget.hidden = true; }} />
                      </button>
                      <div className="product-info">
                        <button type="button" className="product-name-button" onClick={() => openProductDetails(product)} title={`Ver detalhes de ${product.DESCRPROD}`}><strong>{product.CODPROD} - {product.DESCRPROD}</strong></button>
                        <div className="product-brand-row">
                          {product.MARCA && product.MARCA !== "SEM MARCA" && <small>{product.MARCA}</small>}
                          {badgesKey && purchasedProducts?.key === badgesKey && purchasedProducts.codes.has(Number(product.CODPROD)) &&
                            <span className="product-purchased-badge">Já comprado</span>}
                        </div>
                        {inStock ? <span className="product-stock"><PackageCheck size={13} aria-hidden="true" /><strong>{Number(product.DISPONIVEL).toLocaleString("pt-BR")}</strong> disponíveis</span> : <span className="product-stock out-of-stock">Sem estoque</span>}
                      </div>
                      <div className="product-price">{hasPrice ? <>
                        <div className="product-unit-price"><strong>{money(finalPrice)}</strong><small>/ {product.CODVOL}</small></div>
                        {finalPrice < Number(priced.VLRVENDA) - 0.00001 && <small className="product-table-price" title="Preço de tabela">De {money(Number(priced.VLRVENDA))}{priced.promotionId ? " · Promoção" : ""}</small>}
                      </> : <small>Sem preço na tabela</small>}</div>
                      {selected ? (
                        <div className="product-order-controls"><div className="quantity"><button type="button" onClick={() => setQuantity(product, -1)} aria-label={`Diminuir quantidade de ${product.DESCRPROD}`}><Minus size={16} /></button><OrderQuantityField name={product.DESCRPROD} quantity={quantityOf(product)} onCommit={value => editQuantity(product, value)} /><button type="button" disabled={!hasPrice} onClick={() => setQuantity(product, 1)} aria-label={`Aumentar quantidade de ${product.DESCRPROD}`}><Plus size={16} /></button></div><OrderAdjustmentField item={selected} onEdit={value => setAdjustment(product, value)} /></div>
                      ) : <button type="button" className="add-button" disabled={!hasPrice} onClick={() => setQuantity(product, 1)}><Plus size={16} aria-hidden="true" /> Adicionar</button>}
                    </article>
                    );
                  })}
              {hasMoreProducts && <div ref={productLoadMoreRef} className="product-load-more" aria-live="polite">{loadingMoreProducts && <><LoaderCircle className="spin" size={16} /> Carregando mais produtos...</>}</div>}
              {browseProducts && !delegatedOptionsUnavailable && !loadingProducts && productSearchError && (
                <div className="global-error product-search-error" role="alert">
                  <span>{productSearchError}</span><button type="button" className="secondary" onClick={() => setProductSearchAttempt(current => current + 1)}>Tentar novamente</button>
                </div>
              )}
              {!online && productHighlight === "lastPurchase" ? <div className="empty-state">Conecte-se à internet para consultar as compras do cliente.</div> :
                browseProducts && !delegatedOptionsUnavailable && !loadingProducts && !productSearchError && !products.length && <div className="empty-state">Nenhum produto encontrado.</div>}
            </div>
          </section>
        )}

        {phase === "review" && (
          <section className="form-section review-section">
            <div className="section-heading"><div><span className="eyebrow">Revisão</span><h2>Revise seu pedido</h2><p>Confira as condições e os itens antes de validar o envio.</p></div></div>
            <div className="review-grid">
              <article className="review-client"><div className="review-title"><Building2 size={19} /><strong>Cliente e condições</strong><button onClick={() => goToPhase("header")}>Editar</button></div><h3>{partner.NOMEPARC}</h3><p>Cód. {partner.CODPARC}</p><dl><div><dt>Empresa</dt><dd>{selectedCompany ? `${selectedCompany.CODEMP} — ${selectedCompany.NOMEFANTASIA}` : companyCode}</dd></div><div><dt>Operação</dt><dd>TOP {operation} — {selectedOperation?.DESCROPER || ""}</dd></div><div><dt>Tabela</dt><dd>{selectedTable?.NOMETAB || priceCode}</dd></div><div><dt>Negociação</dt><dd>{selectedNegotiation?.DESCRTIPVENDA || negotiation}</dd></div></dl></article>
              <article className="review-items">
                <div className="review-title"><ShoppingCart size={19} /><strong>Itens do pedido</strong><button onClick={() => goToPhase("products")}>Editar</button></div>
                {!cart.length && <p className="review-empty">Nenhum item no carrinho.</p>}
                {cart.map((item, index) => {
                  const tablePrice = Number(item.VLRVENDA), finalPrice = adjustedUnitPrice(item);
                  const hasChange = Math.abs(finalPrice - tablePrice) > 0.00001, hasDiscount = finalPrice < tablePrice;
                  return <div className="review-item" key={`${item.CODPROD}-${item.CODLOCAL}-${item.CONTROLE}-${index}`}>
                    <div><strong>{item.CODPROD} - {item.DESCRPROD}</strong><div className="review-unit-prices">
                      <span title="Preço de tabela">{money(tablePrice)}{!hasChange && ` / ${item.CODVOL}`}</span>
                      {hasChange && <span className={hasDiscount ? 'review-discounted-price' : ''}>{hasDiscount ? 'Com desconto' : 'Preço final'}: {money(finalPrice)} / {item.CODVOL}</span>}
                    </div></div>
                    <strong>{money(cartItemTotal(item))}</strong>
                    <div className="review-item-controls">
                      <div className="review-item-quantity"><button onClick={() => setQuantity(item, -1)} aria-label={`Diminuir ${item.DESCRPROD}`}><Minus size={14} /></button><strong>{item.quantity}×</strong><button onClick={() => setQuantity(item, 1)} aria-label={`Aumentar ${item.DESCRPROD}`}><Plus size={14} /></button></div>
                      <OrderAdjustmentField item={item} onEdit={value => setAdjustment(item, value)} review />
                      <button type="button" className="review-remove-item" title="Remover item" aria-label={`Remover ${item.DESCRPROD} do carrinho`} onClick={() => removeCartItem(index)}><Trash2 size={14} /></button>
                    </div>
                  </div>;
                })}
              </article>
            </div>
            {observation && <div className="review-observation"><small>Observação</small><p>{observation}</p></div>}
            <div className="order-summary"><span><small>{totalUnits} {totalUnits === 1 ? "unidade" : "unidades"}</small><strong>Total do pedido</strong></span><strong>{money(total)}</strong></div>
            <div className="validation-strip"><span><CheckCircle2 /> Cliente e ICMS</span><span><CheckCircle2 /> Tabela vigente</span><span><CheckCircle2 /> Estoque e mobilidade</span><span><CheckCircle2 /> Negociação ativa</span></div>
            {!online && <div className="offline-order-notice"><CloudOff size={20} /><span><strong>Rascunho salvo offline</strong><small>Conecte-se à internet para validar os dados atuais e enviar ao Sankhya.</small></span></div>}
          </section>
        )}
        {pricesError && <div className="global-error">{pricesError}</div>}
        {!pricesReady && !pricesError && cart.length>0 && <p role="status">Atualizando preços da tabela do cliente…</p>}
        {promotionsError && <div className="global-error">{promotionsError}</div>}
        {cart.find(item => item.promotionError)?.promotionError && <div className="global-error">{cart.find(item => item.promotionError)?.promotionError}</div>}
        {error && <div className="global-error">{error}</div>}
      </div>

      <footer className={`new-footer ${phase === "review" ? "review-footer" : ""}`}>
        <button className={`secondary ${phase === "review" ? "save-draft-button" : ""}`} onClick={phase === "review" ? saveAndClose : phase === "header" ? closeOrder : () => window.history.back()}>{phase === "review" ? <><FileText size={17} /> Salvar</> : "Voltar"}</button>
        <div className="footer-total">{phase !== "header" && <><small>{totalUnits} itens</small><strong>{money(total)}</strong></>}</div>
        <button className="primary" disabled={delegatedOptionsUnavailable || (phase === "header" && (!priceCode || !negotiation || loading)) || (phase === "products" && !cart.length) || (phase === "review" && (!online || !cart.length))} onClick={() => {
          if (phase === "header") goToPhase("products");
          else if (phase === "products") goToPhase("review");
          else openSendConfirmation();
        }}>
          {phase === "review"
            ? online
              ? <><Send size={18} /> Salvar e enviar</>
              : <><CloudOff size={18} /> Aguardando internet</>
            : <>Continuar <ArrowRight size={18} /></>}
        </button>
      </footer>

      {showBrandFilter && (
        <div className="modal-backdrop group-filter-backdrop">
          <div className="brand-filter-modal">
            <header>
              <div><span className="eyebrow">Filtrar produtos</span><h2>Marca</h2></div>
              <button className="modal-close" onClick={closeBrandFilter}><X size={20} /></button>
            </header>
            {loadingProductFilters && <div className="empty-state" role="status"><LoaderCircle className="spin" /> Carregando marcas…</div>}
            {productFiltersError && <div className="global-error" role="alert">{productFiltersError} <button className="secondary" onClick={() => setProductFiltersAttempt(current => current + 1)}>Tentar novamente</button></div>}
            <div className="brand-filter-list">
              <button className={!pendingBrand ? "selected" : ""} onClick={() => setPendingBrand("")}>
                <span>Todas as marcas</span>{!pendingBrand && <Check size={19} />}
              </button>
              {brands.map((item) => (
                <button className={pendingBrand === item.MARCA ? "selected" : ""} key={item.MARCA} onClick={() => setPendingBrand(item.MARCA)}>
                  <span>{item.MARCA}</span>{pendingBrand === item.MARCA && <Check size={19} />}
                </button>
              ))}
            </div>
            <footer>
              <button className="secondary" onClick={closeBrandFilter}>Cancelar</button>
              <button className="primary" onClick={() => {
                setBrand(pendingBrand);
                setSelectedGroups([]);
                setPendingGroups([]);
                closeBrandFilter();
              }}>Aplicar</button>
            </footer>
          </div>
        </div>
      )}

      {showGroupFilter && (
        <div className="modal-backdrop group-filter-backdrop">
          <div className="group-filter-modal">
            <header>
              <div>
                <span className="eyebrow">Filtrar produtos</span>
                <h2>Filtrar por grupo</h2>
                <p>Selecione um ou mais grupos. Os níveis seguem a hierarquia cadastrada no Sankhya.</p>
              </div>
              <button className="modal-close" onClick={closeGroupFilter}><X size={20} /></button>
            </header>
            {brand && <div className="active-brand-filter"><Leaf size={16} /> Marca: <strong>{brand}</strong></div>}
            <span className="search-box group-search">
              <Search size={20} />
              <input value={groupSearch} onChange={(event) => setGroupSearch(event.target.value)} placeholder="Procurar grupo..." />
            </span>
            <div className="group-tree">
              {loadingProductFilters ? <div className="empty-state" role="status"><LoaderCircle className="spin" /> Carregando grupos…</div> :
                productFiltersError ? <div className="global-error" role="alert">{productFiltersError} <button className="secondary" onClick={() => setProductFiltersAttempt(current => current + 1)}>Tentar novamente</button></div> :
                rootGroups.length
                ? rootGroups.map((group) => renderGroupBranch(group))
                : <div className="empty-state">Nenhum grupo disponível para esta marca e tabela.</div>}
            </div>
            <footer>
              <span>{pendingGroups.length} {pendingGroups.length === 1 ? "grupo selecionado" : "grupos selecionados"}</span>
              <div className="modal-actions">
                <button className="secondary" onClick={closeGroupFilter}>Cancelar</button>
                <button className="primary" onClick={() => {
                  setSelectedGroups(pendingGroups);
                  closeGroupFilter();
                }}>Aplicar filtros</button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {productImagePreview && (
        <div className="modal-backdrop product-image-backdrop" role="dialog" aria-modal="true" aria-label={`Imagem de ${productImagePreview.DESCRPROD}`} onClick={(event) => { if (event.target === event.currentTarget) setProductImagePreview(null); }}>
          <section className="product-image-modal">
            <button className="modal-close" onClick={() => setProductImagePreview(null)} aria-label="Fechar imagem"><X size={20} /></button>
            <img src={productImageUrl(productImagePreview)} alt={productImagePreview.DESCRPROD} />
            <strong>{productImagePreview.DESCRPROD}</strong>
          </section>
        </div>
      )}

      {productDetails && (
        <div className="modal-backdrop product-details-backdrop" role="dialog" aria-modal="true" aria-label={`Detalhes de ${productDetails.DESCRPROD}`} onClick={(event) => { if (event.target === event.currentTarget) setProductDetails(null); }}>
          <section className="product-details-modal">
            <button className="modal-close" onClick={() => setProductDetails(null)} aria-label="Fechar detalhes"><X size={20} /></button>
            <div className="product-details-hero">
              <button className="product-details-image" onClick={() => { setProductImagePreview(productDetails); setProductDetails(null); }} aria-label={`Ampliar imagem de ${productDetails.DESCRPROD}`}><Sprout size={28} /><img src={productImageUrl(productDetails)} alt="" onError={(event) => event.currentTarget.remove()} /></button>
              <header><span className="eyebrow">Detalhes do produto</span><h2>{productDetails.CODPROD} - {productDetails.DESCRPROD}</h2><p>{productDetails.CODVOL}{productLots[0]?.REFERENCIA ? ` · Ref. ${productLots[0].REFERENCIA}` : ""}</p><strong className="product-details-price">{Number(productDetails.VLRVENDA) > 0 ? <>{money(adjustedUnitPrice(promotionalProduct(productDetails)))} <small>por {productDetails.CODVOL}{promotionalProduct(productDetails).promotionId ? ' · Promoção' : ''}</small></> : "Sem preço na tabela"}</strong></header>
            </div>
            <div className="product-details-summary">
              <div className="product-details-total"><PackageCheck size={20} /><span><small>Quantidade total disponível</small>{Number(productDetails.DISPONIVEL) > 0 ? <strong>{Number(productDetails.DISPONIVEL).toLocaleString("pt-BR")} {productDetails.CODVOL}</strong> : <strong className="out-of-stock">Sem estoque</strong>}</span></div>
              <div className="product-details-order">
                <span><small>Quantidade no pedido</small>{Number(productDetails.AGRUPMIN || 0) > 1 && <em>Múltiplos de {Number(productDetails.AGRUPMIN).toLocaleString("pt-BR")}</em>}</span>
                {quantityOf(productDetails) ? (
                  <div className="product-details-controls"><div className="quantity"><button onClick={() => setQuantity(productDetails, -1)} aria-label={`Diminuir ${productDetails.DESCRPROD}`}><Minus size={17} /></button><OrderQuantityField name={productDetails.DESCRPROD} quantity={quantityOf(productDetails)} onCommit={value => editQuantity(productDetails, value)} /><button disabled={!(Number(productDetails.VLRVENDA) > 0)} onClick={() => setQuantity(productDetails, 1)} aria-label={`Aumentar ${productDetails.DESCRPROD}`}><Plus size={17} /></button></div><OrderAdjustmentField item={cartItemOf(productDetails)!} onEdit={value => setAdjustment(productDetails, value)} /></div>
                ) : <button className="add-button" disabled={!(Number(productDetails.VLRVENDA) > 0)} onClick={() => setQuantity(productDetails, 1)}><Plus size={17} /> Adicionar</button>}
              </div>
            </div>
            {error.startsWith("Quantidade inválida:") && <p className="global-error" role="alert">{error}</p>}
            <div className="product-lot-heading"><strong>Lotes do produto</strong><small>{productLots.length} {productLots.length === 1 ? "lote" : "lotes"}</small></div>
            {loadingProductLots ? <div className="empty-state"><LoaderCircle className="spin" /> Consultando lotes...</div> : productLotsError ? <div className="global-error">{productLotsError}</div> : (
              <div className="product-lot-list">
                {productLots.map((lot, index) => <article key={`${lot.CODLOCAL}-${lot.CONTROLE}-${index}`}>
                  <div className="product-lot-title"><span><small>Controle / lote</small><strong>{lot.CONTROLE || "Sem controle"}</strong></span><span><small>Local</small><strong>{lot.CODLOCAL}</strong></span></div>
                  <div className="product-lot-dates"><span><CalendarDays size={15} /><span><small>Fabricação</small><strong>{lot.DTFABRICACAO ? sankhyaDate(lot.DTFABRICACAO) : "Não informada"}</strong></span></span><span><CalendarDays size={15} /><span><small>Validade</small><strong>{lot.DTVAL ? sankhyaDate(lot.DTVAL) : "Não informada"}</strong></span></span></div>
                  <div className="product-lot-stock"><span><small>Disponível</small><strong>{Number(lot.DISPONIVEL).toLocaleString("pt-BR")}</strong></span><span><small>Reservada</small><strong>{Number(lot.RESERVADO).toLocaleString("pt-BR")}</strong></span></div>
                </article>)}
                {!productLots.length && <div className="empty-state">Nenhum lote disponível.</div>}
              </div>
            )}
            <section className="product-purchase-history" aria-label="Compras deste cliente">
              <h3>Compras deste cliente</h3>
              {!online ? <p>Conecte-se à internet para consultar o histórico.</p> :
                !activePurchaseHistory ? <p role="status">Consultando compras…</p> :
                activePurchaseHistory.error ? <p role="alert">{activePurchaseHistory.error} <button type="button" className="secondary" onClick={() => {
                  setPurchaseHistory(null); setPurchaseAttempt(value => value + 1);
                }}>Tentar novamente</button></p> :
                !activePurchaseHistory.rows.length ? <p>Nenhuma compra deste produto nesta empresa.</p> :
                <table>
                  <thead><tr><th scope="col">TOP</th><th scope="col">Nº nota</th><th scope="col">Qtd.</th><th scope="col">Data da compra</th></tr></thead>
                  <tbody>{activePurchaseHistory.rows.map(row => <tr key={row.NUNOTA}>
                    <td>{row.CODTIPOPER}</td><td>{Number(row.NUMNOTA) > 0 ? row.NUMNOTA : row.NUNOTA}</td>
                    <td>{Number(row.QUANTIDADE).toLocaleString("pt-BR")}</td><td>{row.DTNEG || "—"}</td>
                  </tr>)}</tbody>
                </table>}
              {(purchasePage > 1 || activePurchaseHistory?.hasMore) && <div className="product-history-pagination">
                <button type="button" className="secondary" disabled={purchasePage <= 1} onClick={() => setPurchasePage(page => page - 1)}>Anterior</button>
                <small>Página {purchasePage}</small>
                <button type="button" className="secondary" disabled={!activePurchaseHistory?.hasMore} onClick={() => setPurchasePage(page => page + 1)}>Próxima</button>
              </div>}
            </section>
          </section>
        </div>
      )}

      {showConfirm && (
        <div className="modal-backdrop">
          <div className="confirm-modal">
            <button className="modal-close" onClick={() => window.history.back()}><X size={20} /></button>
            <span className="confirm-icon"><Send size={27} /></span>
            <h2>Enviar pedido ao Sankhya?</h2>
            <p>O cliente, a tabela, a negociação, os preços, o estoque e a TOP selecionada serão validados novamente.</p>
            <div className="confirm-summary"><span><small>Cliente</small><strong>{partner.NOMEPARC}</strong></span><span><small>Total</small><strong>{money(total)}</strong></span></div>
            <div className="modal-actions"><button className="secondary" onClick={() => window.history.back()}>Revisar</button><button className="primary" onClick={sendOrder} disabled={sending}>{sending ? <LoaderCircle className="spin" /> : <><Send size={18} /> Confirmar envio</>}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewOrder({ onBack, onSent }: { onBack: () => void; onSent: (id?: string) => void }) {
  const [step, setStep] = useState(1);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [observation, setObservation] = useState("");

  useEffect(() => {
    if (step !== 1) return;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      api<{ rows: Partner[] }>(`/api/sankhya/data?kind=partners&q=${encodeURIComponent(search)}`)
        .then((result) => setPartners(result.rows))
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [search, step]);

  useEffect(() => {
    if (step !== 3 || !selectedPartner) return;
    setLoading(true);
    setError("");
    api<{ rows: Product[] }>(`/api/sankhya/data?kind=products&partner=${selectedPartner.CODPARC}&q=${encodeURIComponent(search)}`)
      .then((result) => setProducts(result.rows))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [step, selectedPartner, search]);

  const total = useMemo(() => cart.reduce((sum, item) => sum + Number(item.VLRVENDA) * item.quantity, 0), [cart]);
  const totalUnits = cart.reduce((sum, item) => sum + item.quantity, 0);

  const setQuantity = (product: Product, change: number) => {
    setCart((current) => {
      const existing = current.find((item) => item.CODPROD === product.CODPROD && item.CONTROLE === product.CONTROLE);
      const next = Math.max(0, Math.min(Number(product.DISPONIVEL), (existing?.quantity || 0) + change));
      if (!next) return current.filter((item) => !(item.CODPROD === product.CODPROD && item.CONTROLE === product.CONTROLE));
      if (existing) return current.map((item) => item === existing ? { ...item, quantity: next } : item);
      return [...current, { ...product, quantity: next }];
    });
  };

  const quantityOf = (product: Product) =>
    cart.find((item) => item.CODPROD === product.CODPROD && item.CONTROLE === product.CONTROLE)?.quantity || 0;

  const sendOrder = async () => {
    if (!selectedPartner) return;
    setSending(true);
    setError("");
    try {
      const result = await api<{ orderId?: string }>("/api/sankhya/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partner: selectedPartner.CODPARC,
          operation: 5,
          observation,
          items: cart.map((item) => ({
            product: Number(item.CODPROD),
            quantity: item.quantity,
            unitPrice: Number(item.VLRVENDA),
            volume: item.CODVOL,
            location: Number(item.CODLOCAL),
            control: item.CONTROLE,
            priceTable: Number(item.NUTAB),
          })),
        }),
      });
      onSent(result.orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha no envio.");
      setShowConfirm(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page new-order-page">
      <header className="new-header">
        <button className="back-button" onClick={step === 1 ? onBack : () => setStep(step - 1)}><ArrowLeft size={20} /></button>
        <div><span className="eyebrow">Pedido de venda</span><h1>Novo pedido</h1></div>
        <span className="sync-badge"><CloudCheck size={16} /> Sankhya online</span>
      </header>
      <div className="stepper">
        {["Cliente", "Condições", "Produtos", "Revisão"].map((label, index) => (
          <div key={label} className={`${step === index + 1 ? "active" : ""} ${step > index + 1 ? "done" : ""}`}>
            <span>{step > index + 1 ? <Check size={15} /> : index + 1}</span><small>{label}</small>
          </div>
        ))}
      </div>

      <div className="new-content">
        {step === 1 && (
          <section className="form-section">
            <div className="section-heading"><div><span className="eyebrow">Etapa 1 de 4</span><h2>Para quem é o pedido?</h2><p>Selecione um cliente ativo com configuração comercial válida.</p></div></div>
            <label className="search-box wide"><Search size={21} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou código" /></label>
            <div className="partner-list">
              {loading ? <div className="empty-state"><LoaderCircle className="spin" /> Buscando clientes...</div> : partners.filter((p) => `${p.NOMEPARC} ${p.CODPARC}`.toLowerCase().includes(search.toLowerCase())).slice(0, 18).map((partner) => (
                <button key={partner.CODPARC} className={selectedPartner?.CODPARC === partner.CODPARC ? "selected" : ""} onClick={() => setSelectedPartner(partner)}>
                  <span className="client-avatar"><Building2 size={20} /></span>
                  <span><strong>{partner.NOMEPARC}</strong><small>Cód. {partner.CODPARC} · Grupo ICMS {partner.GRUPOICMS}</small></span>
                  <span className="radio">{selectedPartner?.CODPARC === partner.CODPARC && <Check size={15} />}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 2 && selectedPartner && (
          <section className="form-section conditions">
            <div className="section-heading"><div><span className="eyebrow">Etapa 2 de 4</span><h2>Condições comerciais</h2><p>Os dados abaixo vêm da configuração atual do Sankhya.</p></div></div>
            <div className="selected-client"><span className="client-avatar"><Building2 /></span><div><small>Cliente selecionado</small><strong>{selectedPartner.NOMEPARC}</strong><span>Cód. {selectedPartner.CODPARC}</span></div><button onClick={() => setStep(1)}>Alterar</button></div>
            <div className="condition-grid">
              <label>Empresa<div className="select-field"><Building2 size={19} /><span>1 — Norte Sul Sementes</span><LockKeyhole size={15} /></div></label>
              <label>Tipo de operação<div className="select-field valid"><ClipboardList size={19} /><span>TOP 5 — Pedido de venda</span><CheckCircle2 size={16} /></div></label>
              <label>Tabela de preço<div className="select-field valid"><CircleDollarSign size={19} /><span>Tabela {selectedPartner.CODTAB}</span><CheckCircle2 size={16} /></div><small>Definida pelo Grupo ICMS {selectedPartner.GRUPOICMS}</small></label>
              <label>Observação<textarea value={observation} onChange={(e) => setObservation(e.target.value)} placeholder="Informações adicionais do pedido" /></label>
            </div>
            <div className="rule-card"><ShieldCheck size={22} /><div><strong>Regras do Sankhya aplicadas</strong><p>A empresa, o vendedor, a negociação e a tabela são revalidados antes do envio.</p></div></div>
          </section>
        )}

        {step === 3 && selectedPartner && (
          <section className="form-section products-section">
            <div className="section-heading"><div><span className="eyebrow">Etapa 3 de 4</span><h2>Adicionar produtos</h2><p>Somente itens com estoque disponível e mobilidade ativa.</p></div><span className="table-tag">Tabela {selectedPartner.CODTAB}</span></div>
            <label className="search-box wide"><Search size={21} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto por nome ou código" /></label>
            <div className="product-list">
              {loading ? <div className="empty-state"><LoaderCircle className="spin" /> Consultando estoque e preços...</div> : products.map((product) => (
                <article key={`${product.CODPROD}-${product.CONTROLE}`} className={quantityOf(product) ? "selected" : ""}>
                  <span className="product-icon"><Sprout size={22} /></span>
                  <div className="product-info"><strong>{product.DESCRPROD}</strong><small>Cód. {product.CODPROD} · {product.CODVOL}</small><span><PackageCheck size={14} /> {Number(product.DISPONIVEL).toLocaleString("pt-BR")} disponíveis</span></div>
                  <div className="product-price"><strong>{money(Number(product.VLRVENDA))}</strong><small>por {product.CODVOL}</small></div>
                  {quantityOf(product) ? (
                    <div className="quantity"><button onClick={() => setQuantity(product, -1)}><Minus size={16} /></button><strong>{quantityOf(product)}</strong><button onClick={() => setQuantity(product, 1)}><Plus size={16} /></button></div>
                  ) : <button className="add-button" onClick={() => setQuantity(product, 1)}><Plus size={17} /> Adicionar</button>}
                </article>
              ))}
              {!loading && !products.length && <div className="empty-state">Nenhum produto elegível encontrado para esta tabela.</div>}
            </div>
          </section>
        )}

        {step === 4 && selectedPartner && (
          <section className="form-section review-section">
            <div className="section-heading"><div><span className="eyebrow">Etapa 4 de 4</span><h2>Revise seu pedido</h2><p>Confira os dados antes de preparar o envio.</p></div></div>
            <div className="review-grid">
              <article className="review-client"><div className="review-title"><Building2 size={19} /><strong>Cliente e condições</strong><button onClick={() => setStep(2)}>Editar</button></div><h3>{selectedPartner.NOMEPARC}</h3><p>Cód. {selectedPartner.CODPARC}</p><dl><div><dt>Operação</dt><dd>TOP 5</dd></div><div><dt>Tabela</dt><dd>{selectedPartner.CODTAB}</dd></div><div><dt>Empresa</dt><dd>1</dd></div></dl></article>
              <article className="review-items"><div className="review-title"><ShoppingCart size={19} /><strong>Itens do pedido</strong><button onClick={() => setStep(3)}>Editar</button></div>{cart.map((item) => <div className="review-item" key={`${item.CODPROD}-${item.CONTROLE}`}><span>{item.quantity}×</span><div><strong>{item.DESCRPROD}</strong><small>{money(Number(item.VLRVENDA))} / {item.CODVOL}</small></div><strong>{money(item.quantity * Number(item.VLRVENDA))}</strong></div>)}</article>
            </div>
            <div className="order-summary"><span><small>{totalUnits} {totalUnits === 1 ? "unidade" : "unidades"}</small><strong>Total do pedido</strong></span><strong>{money(total)}</strong></div>
            <div className="validation-strip"><span><CheckCircle2 /> Cliente e Grupo ICMS</span><span><CheckCircle2 /> TOP 5 vigente</span><span><CheckCircle2 /> Estoque e mobilidade</span><span><CheckCircle2 /> Preços da tabela</span></div>
          </section>
        )}
        {error && <div className="global-error">{error}</div>}
      </div>

      <footer className="new-footer">
        <button className="secondary" onClick={step === 1 ? onBack : () => setStep(step - 1)}>Voltar</button>
        <div className="footer-total">{step >= 3 && <><small>{totalUnits} itens</small><strong>{money(total)}</strong></>}</div>
        <button className="primary" disabled={(step === 1 && !selectedPartner) || (step === 3 && !cart.length)} onClick={() => {
          if (step < 4) {
            if (step === 1) setSearch("");
            setStep(step + 1);
          } else {
            setShowConfirm(true);
          }
        }}>
          {step === 4 ? <><ShieldCheck size={18} /> Validar e enviar</> : <>Continuar <ArrowRight size={18} /></>}
        </button>
      </footer>

      {showConfirm && (
        <div className="modal-backdrop">
          <div className="confirm-modal">
            <button className="modal-close" onClick={() => setShowConfirm(false)}><X size={20} /></button>
            <span className="confirm-icon"><Send size={27} /></span>
            <h2>Enviar pedido ao Sankhya?</h2>
            <p>Uma última validação será feita no estoque, no Grupo de ICMS, na tabela de preço e na TOP 5.</p>
            <div className="confirm-summary"><span><small>Cliente</small><strong>{selectedPartner?.NOMEPARC}</strong></span><span><small>Total</small><strong>{money(total)}</strong></span></div>
            <div className="modal-actions"><button className="secondary" onClick={() => setShowConfirm(false)}>Revisar</button><button className="primary" onClick={sendOrder} disabled={sending}>{sending ? <LoaderCircle className="spin" /> : <><Send size={18} /> Confirmar envio</>}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileNav({
  active,
  onHome,
  canMonitorSales,
  onGeneralSales,
  onOrders,
  onClients,
  onGoals,
  onCatalog,
  unreadMessages,
  onMore,
}: {
  active: Exclude<AppScreen, "new">;
  onHome: () => void;
  canMonitorSales: boolean;
  onGeneralSales: () => void;
  onOrders: () => void;
  onClients: () => void;
  onGoals: () => void;
  onCatalog: () => void;
  unreadMessages: number;
  onMore: () => void;
}) {
  return (
    <nav className={`mobile-nav ${canMonitorSales ? "management" : ""}`}>
      <button className={active === "home" ? "active" : ""} onClick={onHome}><Home /><span>Início</span></button>
      {canMonitorSales && (
        <button className={active === "general-sales" ? "active" : ""} onClick={onGeneralSales}>
          <CircleDollarSign /><span>Vendas</span>
        </button>
      )}
      <button className={active === "orders" ? "active" : ""} onClick={onOrders}><ShoppingBag /><span>Pedidos</span></button>
      <button className={active === "clients" ? "active" : ""} onClick={onClients}><UsersRound /><span>Clientes</span></button>
      <button className={active === 'goals' ? 'active' : ''} onClick={onGoals}><Target /><span>Metas</span></button>
      <button className={active === 'catalog' ? 'active' : ''} aria-current={active === 'catalog' ? 'page' : undefined} onClick={onCatalog}><Box /><span>Catálogo</span></button>
      <button className={active === "more" || active === "communication" ? "active" : ""} onClick={onMore} aria-label={unreadMessages > 0 ? `Mais, ${unreadMessages} mensagens não lidas` : undefined}>
        <span className="mobile-nav-icon"><Menu />{unreadMessages > 0 && <strong className="nav-unread-badge" aria-hidden="true">{unreadMessages > 99 ? "99+" : unreadMessages}</strong>}</span>
        <span>Mais</span>
      </button>
    </nav>
  );
}
