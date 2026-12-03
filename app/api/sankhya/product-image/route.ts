import { requireAppSession, sankhyaProductImageUrl } from "../../_lib/sankhya";

function imageError(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  try {
    // The image URL does not use the technical ERP session. Authenticate the app user only.
    await requireAppSession(request);
    const params = new URL(request.url).searchParams;
    const product = Number(params.get("product"));
    if (!Number.isInteger(product) || product <= 0) return Response.json({ error: "Produto inválido." }, { status: 400 });
    const image = await fetch(sankhyaProductImageUrl(product), {
      cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    });
    const type = image.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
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
