"use client";

import { useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { Btn, Card, inputCls } from "./ui";

export function LoginGate({ children }: { children: ReactNode }) {
  const { mode, login } = useStore();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (mode !== "locked") return <>{children}</>;
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card title="Sign in">
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(await login(pw));
            setBusy(false);
          }}
        >
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className={inputCls} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Btn type="submit" disabled={busy || !pw}>{busy ? "Checking..." : "Sign in"}</Btn>
        </form>
      </Card>
    </div>
  );
}
