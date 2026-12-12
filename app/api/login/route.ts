import { authEnabled, COOKIE, makeToken, passwordOk, SESSION_SECONDS } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Simple in-memory throttle: 5 wrong passwords per minute per client.
const misses = new Map<string, { n: number; reset: number }>();

function who(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function POST(req: Request) {
  if (!authEnabled()) return Response.json({ ok: true, open: true });
  const id = who(req);
  const now = Date.now();
  const rec = misses.get(id);
  if (rec && rec.reset > now && rec.n >= 5)
    return Response.json({ ok: false, reason: "Too many attempts. Try again in a minute." }, { status: 429 });

  let body: { password?: unknown } = {};
  try { body = await req.json(); } catch { /* handled below */ }

  if (!passwordOk(body.password)) {
    const cur = rec && rec.reset > now ? rec : { n: 0, reset: now + 60_000 };
    cur.n++;
    misses.set(id, cur);
    return Response.json({ ok: false, reason: "Wrong password" }, { status: 401 });
  }
  misses.delete(id);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${makeToken()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure}`,
    },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json", "set-cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` },
  });
}
