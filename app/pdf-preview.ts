export const PDF_POPUP_ERROR = "O navegador bloqueou a nova aba. Permita pop-ups para abrir o PDF.";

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

export function openPdfTab() {
  const tab = window.open("about:blank", "_blank");
  if (!tab) return null;
  tab.opener = null;
  tab.document.title = "Carregando PDF";
  tab.document.body.textContent = "Carregando PDF…";
  tab.document.body.style.cssText = "font: 16px system-ui; padding: 32px; color: #174d39";
  return {
    show(blob: Blob) {
      if (tab.closed) return;
      const url = URL.createObjectURL(blob);
      try { tab.location.replace(url); }
      finally { window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000); }
    },
    close() { if (!tab.closed) tab.close(); },
  };
}
