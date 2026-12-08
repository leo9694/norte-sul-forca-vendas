export const PDF_POPUP_ERROR = "O navegador bloqueou a nova aba. Permita pop-ups para abrir o PDF.";

export function orderReportDate(timestamp: number) {
  return Number.isFinite(new Date(timestamp).getTime())
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Cuiaba", day: "2-digit", month: "2-digit", year: "numeric" }).format(timestamp)
    : "";
}

export function orderReportFilename(customer: string | undefined, timestamp: number) {
  const name = (customer ?? "").normalize("NFC")
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/gu, " ")
    .replace(/^[ .]+|[ .]+$/g, "");
  const safeName = [...name].slice(0, 58).join("").replace(/[ .]+$/g, "") || "Cliente";
  const date = orderReportDate(timestamp).replaceAll("/", "-") || "sem data";
  return `${safeName} - ${date}.pdf`;
}

export class PdfModuleUnavailable extends Error {
  constructor(online: boolean) {
    super(online
      ? "Não foi possível carregar o módulo do PDF. Atualize o app e abra o relatório novamente."
      : "Conecte-se à internet para carregar o módulo do PDF.");
  }
}

export async function loadOrderPdfEngine(
  load: () => Promise<typeof import("jspdf")> = () => import("jspdf"),
) {
  try {
    return await load();
  } catch {
    throw new PdfModuleUnavailable(navigator.onLine);
  }
}

type OrderDocument = "danfe" | "boleto";

export function orderDocumentInfo(orderId: number, action: OrderDocument) {
  return {
    title: action === "danfe" ? "DANFE da nota fiscal" : "Boleto do pedido",
    filename: `${action}-pedido-${orderId}.pdf`,
  };
}

export async function fetchOrderPdf(orderId: number, action: OrderDocument) {
  const response = await fetch(`/api/sankhya/order-documents?nunota=${orderId}&action=${action}`, { cache: "no-store", signal: AbortSignal.timeout(45_000) });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || "Documento não disponível no Sankhya.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 4)) !== "%PDF") throw new Error("O Sankhya retornou um arquivo inválido.");
  return new Blob([bytes], { type: "application/pdf" });
}

function showShareablePdf(tab: Window, blob: Blob, filename: string, titleText: string, dialog?: HTMLDialogElement, initialNotice = "") {
  const doc = tab.document;
  const file = new File([blob], filename, { type: "application/pdf" });
  const url = URL.createObjectURL(file);
  if (dialog) dialog.addEventListener("close", () => URL.revokeObjectURL(url), { once: true });
  else {
    tab.addEventListener("pagehide", event => {
      if (!event.persisted) URL.revokeObjectURL(url);
    });
    doc.title = filename;
    doc.documentElement.lang = "pt-BR";
    const viewport = doc.createElement("meta");
    viewport.name = "viewport";
    viewport.content = "width=device-width, initial-scale=1";
    doc.head.append(viewport);
  }
  const style = doc.createElement("style");
  style.textContent = `
    ${dialog ? ".order-report-dialog::backdrop { background:#102c2370; } .order-report-dialog .pdf-page { padding:0; }" :
      "body { margin:0; min-height:100dvh; background:#f1f6f3; }"}
    .pdf-page, .pdf-page * { box-sizing:border-box; }
    .pdf-page { width:min(100%, 900px); margin:auto; padding:24px 16px; }
    .pdf-page { color:#16362b; font:15px system-ui,sans-serif; }
    .pdf-card { padding:22px; border:1px solid #d8e7df; border-radius:20px; background:#fff; box-shadow:0 8px 24px #123b2910; }
    .pdf-heading { display:flex; gap:14px; align-items:center; min-width:0; margin-bottom:20px; }
    .pdf-mark { flex:none; display:grid; place-items:center; width:46px; height:50px; border-radius:13px; color:#096b48; background:#e6f4ed; font-size:11px; font-weight:800; letter-spacing:.06em; }
    .pdf-heading div { min-width:0; }
    .pdf-heading h1 { margin:0; font-size:clamp(19px,4.5vw,25px); line-height:1.2; }
    .pdf-filename { margin:5px 0 0; color:#4e6a5e; font-size:12px; overflow-wrap:anywhere; }
    .pdf-actions { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
    .pdf-action { min-height:46px; display:flex; align-items:center; justify-content:center; gap:7px; padding:8px; border:1px solid #c3dbce; border-radius:11px; color:#075b3d; background:#f5faf7; font:inherit; font-weight:650; text-decoration:none; text-align:center; cursor:pointer; }
    .pdf-action svg { flex:none; }
    .pdf-action:focus-visible { outline:3px solid #1c8c63; outline-offset:2px; }
    .pdf-primary { border-color:#096b48; background:#096b48; color:white; }
    .pdf-close { flex:none; margin-left:auto; padding-inline:10px; }
    .pdf-hint,.pdf-notice { margin:12px 0 0; color:#4e6a5e; font-size:12px; line-height:1.45; }
    .pdf-notice { padding:10px; border-radius:9px; background:#fff6dd; color:#664704; }
    .pdf-frame { display:block; width:100%; height:max(65vh,430px); margin-top:14px; border:1px solid #d8e7df; border-radius:14px; background:white; }
    @media(max-width:600px) {
      .pdf-page { padding:16px 12px; }
      .pdf-card { padding:17px; }
      .pdf-actions { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .pdf-primary { grid-column:1/-1; }
      .pdf-action { font-size:13px; }
    }
  `;
  if (!dialog) {
    doc.head.append(style);
    doc.body.style.cssText = "";
  }
  const page = doc.createElement("main");
  page.className = "pdf-page";
  const card = doc.createElement("section");
  card.className = "pdf-card";
  card.setAttribute("aria-label", titleText);
  const heading = doc.createElement("header");
  heading.className = "pdf-heading";
  const mark = doc.createElement("span");
  mark.className = "pdf-mark";
  mark.textContent = "PDF";
  mark.setAttribute("aria-hidden", "true");
  const description = doc.createElement("div");
  const title = doc.createElement("h1");
  title.textContent = titleText;
  const name = doc.createElement("p");
  name.className = "pdf-filename";
  name.textContent = filename;
  description.append(title, name);
  heading.append(mark, description);
  if (dialog) {
    const close = doc.createElement("button");
    close.type = "button";
    close.className = "pdf-action pdf-close";
    close.setAttribute("aria-label", "Fechar PDF");
    close.textContent = "✕";
    close.addEventListener("click", () => dialog.close());
    heading.append(close);
  }
  const toolbar = doc.createElement("div");
  toolbar.className = "pdf-actions";
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", "Opções do PDF");
  const icon = (path: string) => {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "17");
    svg.setAttribute("height", "17");
    svg.setAttribute("aria-hidden", "true");
    const stroke = doc.createElementNS(svg.namespaceURI, "path");
    stroke.setAttribute("d", path);
    stroke.setAttribute("fill", "none");
    stroke.setAttribute("stroke", "currentColor");
    stroke.setAttribute("stroke-width", "1.8");
    stroke.setAttribute("stroke-linecap", "round");
    stroke.setAttribute("stroke-linejoin", "round");
    svg.append(stroke);
    return svg;
  };
  const download = doc.createElement("a");
  download.href = url;
  download.download = filename;
  download.className = "pdf-action";
  download.append(icon("M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"), "Baixar PDF");
  const open = doc.createElement("button");
  open.type = "button";
  open.className = "pdf-action";
  open.append(icon("M13 5h6v6m0-6-8 8m6 1v5H5V7h5"), "Abrir PDF");
  const share = doc.createElement("button");
  share.type = "button";
  share.className = "pdf-action pdf-primary";
  share.append(icon("M12 15V3m-4 4 4-4 4 4M7 11H5v10h14V11h-2"), "Compartilhar PDF");
  const notice = doc.createElement("p");
  notice.setAttribute("role", "status");
  notice.className = "pdf-notice";
  notice.hidden = true;
  const message = (text: string) => { notice.textContent = text; notice.hidden = false; };
  if (initialNotice) message(initialNotice);
  open.addEventListener("click", () => {
    notice.hidden = true;
    let reader: Window | null = null;
    try {
      reader = tab.open("about:blank", "_blank");
      if (!reader || reader.closed) {
        message("O navegador bloqueou a abertura do PDF em outra aba. Use Baixar PDF ou Compartilhar PDF.");
        return;
      }
      reader.opener = null;
      reader.location.replace(url);
    } catch {
      reader?.close();
      message("O navegador não permitiu abrir o leitor de PDF. Use Baixar PDF ou Compartilhar PDF.");
    }
  });
  download.addEventListener("click", () => {
    message("Se o arquivo não aparecer em Downloads, verifique se o navegador bloqueou o download. Você também pode usar Compartilhar PDF.");
  });
  const shareData = { files: [file] };
  share.addEventListener("click", async () => {
    notice.hidden = true;
    try {
      if (!tab.navigator.share || !tab.navigator.canShare?.(shareData)) {
        message("Este navegador não compartilha arquivos diretamente. Baixe o PDF e envie-o como anexo.");
        return;
      }
      await tab.navigator.share(shareData);
    } catch (error) {
      const reason = error instanceof Error || (typeof error === "object" && error && "name" in error) ? error.name : "";
      if (reason === "NotAllowedError") message("O navegador não autorizou compartilhar o PDF como arquivo. Baixe o PDF e envie-o como anexo.");
      else if (reason === "AbortError") message("O compartilhamento foi cancelado ou nenhum aplicativo estava disponível. Você ainda pode baixar o PDF.");
      else if (reason === "InvalidStateError") message("Outro compartilhamento pode estar aberto. Feche-o e tente novamente, ou baixe o PDF.");
      else message("Não foi possível enviar o PDF ao aplicativo de compartilhamento. Baixe o PDF e envie-o como anexo.");
    }
  });
  toolbar.append(share, download, open);
  card.append(heading, toolbar, notice);
  page.append(card);
  if (dialog) {
    dialog.replaceChildren(style, page);
    heading.querySelector("button")?.focus();
  } else doc.body.replaceChildren(page);
  const mobile = tab.matchMedia?.("(pointer: coarse), (max-width: 600px)").matches;
  if (!dialog && !mobile && tab.navigator.pdfViewerEnabled !== false) {
    const preview = doc.createElement("iframe");
    preview.title = `Prévia: ${titleText}`;
    preview.src = url;
    preview.className = "pdf-frame";
    page.append(preview);
  } else {
    const hint = doc.createElement("p");
    hint.className = "pdf-hint";
    hint.textContent = "Abra no leitor do aparelho ou compartilhe o arquivo diretamente.";
    card.append(hint);
  }
}

export function openOrderReportPreview(title = "Relatório do pedido") {
  const needsInApp = window.matchMedia("(pointer: coarse), (max-width: 600px), (display-mode: standalone)").matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!needsInApp) {
    try {
      const tab = openPdfTab(title);
      if (tab) return tab;
    } catch { /* Some embedded browsers cannot access the new window. */ }
  }
  const dialog = document.createElement("dialog");
  dialog.className = "order-report-dialog";
  dialog.setAttribute("aria-label", title);
  dialog.style.cssText = "padding:0;border:0;border-radius:20px;width:min(92vw,520px);max-height:90dvh;background:white;color:#16362b";
  const loading = document.createElement("p");
  loading.setAttribute("role", "status");
  loading.style.cssText = "margin:0";
  const fallbackNotice = needsInApp ? "" : "A nova aba não pôde ser aberta. O PDF está disponível neste painel.";
  loading.textContent = fallbackNotice ? "A nova aba não pôde ser aberta. Preparando o PDF aqui…" :
    title === "Relatório do pedido" ? "Preparando relatório…" : "Preparando PDF…";
  const pending = document.createElement("div");
  pending.style.cssText = "display:flex;gap:12px;justify-content:space-between;align-items:center;padding:16px";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "secondary";
  cancel.textContent = "Fechar";
  cancel.addEventListener("click", () => dialog.close());
  pending.append(loading, cancel);
  dialog.append(pending);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  try { dialog.showModal(); }
  catch {
    dialog.remove();
    throw new Error("O navegador não permitiu abrir o painel do PDF. Tente abrir o pedido em outro navegador.");
  }
  return {
    show(blob: Blob, filename: string) {
      if (dialog.open) showShareablePdf(window, blob, filename, title, dialog, fallbackNotice);
    },
    close() { if (dialog.open) dialog.close(); },
  };
}

export function openPdfTab(title = "Relatório do pedido") {
  const tab = window.open("about:blank", "_blank");
  if (!tab) return null;
  tab.opener = null;
  tab.document.title = "Carregando PDF";
  tab.document.body.textContent = "Carregando PDF…";
  tab.document.body.style.cssText = "font: 16px system-ui; padding: 32px; color: #174d39";
  return {
    show(blob: Blob, filename?: string) {
      if (tab.closed) return;
      if (filename) { showShareablePdf(tab, blob, filename, title); return; }
      const url = URL.createObjectURL(blob);
      try { tab.location.replace(url); }
      finally { window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000); }
    },
    close() { if (!tab.closed) tab.close(); },
  };
}
