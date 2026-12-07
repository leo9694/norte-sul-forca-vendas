export const PDF_POPUP_ERROR = "O navegador bloqueou a nova aba. Permita pop-ups para abrir o PDF.";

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

export async function fetchOrderPdf(orderId: number, action: "danfe" | "boleto") {
  const response = await fetch(`/api/sankhya/order-documents?nunota=${orderId}&action=${action}`, { cache: "no-store", signal: AbortSignal.timeout(45_000) });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || "Documento não disponível no Sankhya.");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 4)) !== "%PDF") throw new Error("O Sankhya retornou um arquivo inválido.");
  return new Blob([bytes], { type: "application/pdf" });
}

function showShareablePdf(tab: Window, blob: Blob, filename: string) {
  const doc = tab.document;
  const file = new File([blob], filename, { type: "application/pdf" });
  const url = URL.createObjectURL(file);
  tab.addEventListener("pagehide", event => {
    if (!event.persisted) URL.revokeObjectURL(url);
  });

  doc.title = filename;
  doc.documentElement.lang = "pt-BR";
  const viewport = doc.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  doc.head.append(viewport);
  doc.body.style.cssText = "margin:0;min-height:100dvh;display:flex;flex-direction:column;background:#f2f6f4;color:#174d39;font:15px system-ui,sans-serif";
  const toolbar = doc.createElement("header");
  toolbar.setAttribute("aria-label", "Opções do relatório");
  toolbar.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;padding:12px;background:#fff;border-bottom:1px solid #dbe7e1";
  const controlStyle = "padding:10px 12px;border:1px solid #c8dfd3;border-radius:8px;color:#096b48;background:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer";
  const download = doc.createElement("a");
  download.href = url;
  download.download = filename;
  download.textContent = "Baixar PDF";
  download.style.cssText = controlStyle;
  const open = doc.createElement("a");
  open.href = url;
  open.target = "_blank";
  open.rel = "noopener";
  open.textContent = "Abrir PDF";
  open.style.cssText = controlStyle;
  const share = doc.createElement("button");
  share.type = "button";
  share.textContent = "Compartilhar PDF";
  share.style.cssText = controlStyle + ";background:#096b48;color:white";
  const notice = doc.createElement("p");
  notice.setAttribute("role", "status");
  notice.style.cssText = "margin:0;padding:10px 12px";
  notice.hidden = true;
  const message = (text: string) => { notice.textContent = text; notice.hidden = false; };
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
      if (!(typeof error === "object" && error && "name" in error && error.name === "AbortError")) {
        message("Não foi possível compartilhar o arquivo. Baixe o PDF e envie-o como anexo.");
      }
    }
  });
  toolbar.append(share, download, open);
  doc.body.replaceChildren(toolbar, notice);
  if (tab.navigator.pdfViewerEnabled !== false) {
    const preview = doc.createElement("iframe");
    preview.title = "Prévia do PDF do pedido";
    preview.src = url;
    preview.style.cssText = "flex:1;min-height:70vh;width:100%;border:0";
    doc.body.append(preview);
  } else {
    message("Use Abrir PDF para visualizar o relatório no leitor do aparelho.");
  }
}

export function openPdfTab() {
  const tab = window.open("about:blank", "_blank");
  if (!tab) return null;
  tab.opener = null;
  tab.document.title = "Carregando PDF";
  tab.document.body.textContent = "Carregando PDF…";
  tab.document.body.style.cssText = "font: 16px system-ui; padding: 32px; color: #174d39";
  return {
    show(blob: Blob, filename?: string) {
      if (tab.closed) return;
      if (filename) { showShareablePdf(tab, blob, filename); return; }
      const url = URL.createObjectURL(blob);
      try { tab.location.replace(url); }
      finally { window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000); }
    },
    close() { if (!tab.closed) tab.close(); },
  };
}
