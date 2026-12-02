export const APP_REFRESH_PARAM = "_fv_update";

export function appShellAssets(doc: Document, origin: string): Set<string> {
  const assets = new Set<string>();
  for (const tag of doc.querySelectorAll("script[src], link[rel='stylesheet'][href], link[rel='modulepreload'][href]")) {
    const source = tag.getAttribute("src") ?? tag.getAttribute("href");
    if (!source) continue;
    const url = new URL(source, origin);
    if (url.origin === origin && /^\/(assets|_next\/static)\/.+\.(css|js|mjs)$/.test(url.pathname)) {
      assets.add(url.pathname);
    }
  }
  return assets;
}

export async function checkForAppUpdate(): Promise<string | null> {
  // A atualização do worker é independente da versão do JavaScript da página.
  void navigator.serviceWorker?.getRegistration()
    .then(registration => registration?.update()).catch(() => {});

  const origin = window.location.origin;
  const current = appShellAssets(document, origin);
  if (!current.size) return null;
  const response = await fetch(new URL("/", origin), {
    cache: "no-store",
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("text/html")) return null;
  const fresh = appShellAssets(new DOMParser().parseFromString(await response.text(), "text/html"), origin);
  if (![...fresh].some(asset => !current.has(asset))) return null;

  const next = new URL(window.location.href);
  next.searchParams.set(APP_REFRESH_PARAM, String(Date.now()));
  return next.href;
}
