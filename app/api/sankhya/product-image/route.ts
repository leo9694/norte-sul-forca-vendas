import { requireAppSession, requireSession, sankhyaProductImageUrl } from "../../_lib/sankhya";

function imageError(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    await requireAppSession(request);
    const params = new URL(request.url).searchParams;
    const product = Number(params.get("product"));
    if (!Number.isInteger(product) || product <= 0) return Response.json({ error: "Produto inválido." }, { status: 400 });
    const url = sankhyaProductImageUrl(product);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);
    const contentType = (response: Response) => response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    let image = await fetch(url, { cache: "no-store", signal });
    // Alguns ambientes do OM exigem sessão até para arquivos .dbimage.
    if ([401, 403].includes(image.status) || (image.ok && contentType(image) === "text/html")) {
      await image.body?.cancel().catch(() => {});
      signal.throwIfAborted();
      const session = await requireSession(request);
      const authenticated = new URL(url);
      authenticated.searchParams.set("mgeSession", session.jsessionid);
      image = await fetch(authenticated, {
        cache: "no-store", signal, redirect: "manual",
        headers: { Cookie: `JSESSIONID=${session.jsessionid}` },
      });
    }
    const type = contentType(image);
    if (!image.ok || !image.body || (type && !type.startsWith("image/") && type !== "application/octet-stream")) {
      await image.body?.cancel().catch(() => {});
      return imageError(image.status === 404 || image.status === 410 ? 404 : 502);
    }
    return new Response(image.body, { headers: { "Content-Type": type || "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") return imageError(401);
    return imageError(error instanceof Error && error.name === "TimeoutError" ? 504 : 502);
  }
}
