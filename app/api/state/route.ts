import { createClient } from "@supabase/supabase-js";
import { allowed } from "@/lib/auth";

export const dynamic = "force-dynamic";

// One table holds everything the app stores: a "config" document (employees, brands,
// processes, rules, leaves) and one "roster:YYYY-MM" document per month.
//   create table if not exists documents (
//     key text primary key, data jsonb not null, updated_at timestamptz default now());
// The service key stays on the server. The browser only ever calls this route.

const KEY = /^(config|roster:\d{4}-\d{2})$/;
const MAX_BYTES = 2_000_000;

function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

const locked = () => Response.json({ mode: "locked", reason: "Login required" }, { status: 401 });

export async function GET(req: Request) {
  if (!allowed(req)) return locked();
  const client = db();
  if (!client) return Response.json({ mode: "local", reason: "Supabase is not configured" });
  const { data, error } = await client.from("documents").select("key,data");
  if (error) return Response.json({ mode: "local", reason: error.message });
  const docs: Record<string, unknown> = {};
  for (const row of data ?? []) docs[row.key] = row.data;
  return Response.json({ mode: "db", docs });
}

export async function PUT(req: Request) {
  if (!allowed(req)) return locked();
  const client = db();
  if (!client) return Response.json({ ok: false, reason: "Supabase is not configured" }, { status: 503 });
  const text = await req.text();
  if (text.length > MAX_BYTES) return Response.json({ ok: false, reason: "Document too large" }, { status: 413 });
  let body: { key?: string; data?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ ok: false, reason: "Invalid JSON" }, { status: 400 });
  }
  if (!body.key || !KEY.test(body.key) || body.data === undefined)
    return Response.json({ ok: false, reason: "Invalid key" }, { status: 400 });
  const { error } = await client.from("documents").upsert({ key: body.key, data: body.data, updated_at: new Date().toISOString() });
  if (error) return Response.json({ ok: false, reason: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!allowed(req)) return locked();
  const client = db();
  if (!client) return Response.json({ ok: false, reason: "Supabase is not configured" }, { status: 503 });
  const { error } = await client.from("documents").delete().neq("key", "");
  if (error) return Response.json({ ok: false, reason: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
