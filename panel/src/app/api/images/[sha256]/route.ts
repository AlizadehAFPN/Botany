/**
 * Course images for the panel's previews, fetched from the server with the admin token.
 * Only for a signed-in admin; the browser may keep them, since a fingerprint never changes.
 */
import { api } from "@/lib/server/api";
import { currentAdmin } from "@/lib/server/session";

export async function GET(_request: Request, { params }: RouteContext<"/api/images/[sha256]">) {
  if (!(await currentAdmin())) return new Response(null, { status: 401 });
  const { sha256 } = await params;
  if (!/^[0-9a-f]{64}$/.test(sha256)) return new Response(null, { status: 404 });
  const upstream = await api.image(sha256);
  if (!upstream.ok) return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
