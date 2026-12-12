import { createHmac, timingSafeEqual } from "node:crypto";

// Optional shared-password login for the storage endpoint.
// Off by default so the public demo keeps working. Set APP_PASSWORD to turn it on.
// SESSION_SECRET signs the session cookie; if unset, APP_PASSWORD is used for that too.

export const COOKIE = "sr_session";
export const SESSION_SECONDS = 60 * 60 * 12;

export function authEnabled(): boolean {
  return !!process.env.APP_PASSWORD;
}

function secret(): string {
  return process.env.SESSION_SECRET || process.env.APP_PASSWORD || "";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHmac("sha256", "cmp").update(a).digest();
  const hb = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function passwordOk(input: unknown): boolean {
  const pw = process.env.APP_PASSWORD;
  return !!pw && typeof input === "string" && safeEqual(input, pw);
}

export function makeToken(now = Date.now()): string {
  const exp = String(Math.floor(now / 1000) + SESSION_SECONDS);
  return `${exp}.${sign(exp)}`;
}

export function tokenOk(token: string | undefined, now = Date.now()): boolean {
  if (!token || !secret()) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) < Math.floor(now / 1000)) return false;
  return safeEqual(sig, sign(exp));
}

export function cookieFrom(req: Request): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return undefined;
}

/** True when auth is off, or the request carries a valid session cookie. */
export function allowed(req: Request): boolean {
  return !authEnabled() || tokenOk(cookieFrom(req));
}
