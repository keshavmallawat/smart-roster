"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { generateRoster } from "@/lib/roster/generate";
import { makeSeed, SAMPLE_MONTH } from "@/lib/roster/seed";
import { validateAll, validateConfig, type Validation } from "@/lib/roster/validate";
import type { AppData, Issue, Month, Roster } from "@/lib/roster/types";

type Mode = "loading" | "db" | "local" | "locked";

export function hashData(d: AppData): string {
  const t = JSON.stringify(d);
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return String(h >>> 0);
}
const LS = "smart-roster:v1";

interface Store {
  ready: boolean;
  mode: Mode;
  saving: "idle" | "saving" | "error";
  data: AppData;
  month: Month;
  setMonth: (m: Month) => void;
  roster: Roster | null;
  validation: Validation | null;
  /** Setup changed after this roster was built, so it may no longer match. */
  stale: boolean;
  configIssues: Issue[];
  /** Replace the configuration (employees, brands, rules, leaves ...). */
  setData: (next: AppData | ((d: AppData) => AppData)) => void;
  /** Replace the roster for its month. Adds a change-log line and re-opens a published roster. */
  setRoster: (r: Roster, logText?: string) => void;
  /** Change configuration and roster together (used when a change is approved). */
  commit: (next: { data?: AppData; roster?: Roster }, logText?: string) => void;
  generate: (month?: Month) => { unplaced: number };
  resetSample: () => Promise<void>;
  /** Sign in when the server asks for a password. Resolves to an error message, or null on success. */
  login: (password: string) => Promise<string | null>;
}

const Ctx = createContext<Store | null>(null);
export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

function withLog(r: Roster, text?: string, reopen = true): Roster {
  if (!text) return r;
  const log = [...(r.log ?? []), { at: new Date().toISOString(), text }].slice(-60);
  const reopened = reopen && r.state === "published";
  return {
    ...r,
    state: reopened ? "draft" : r.state,
    log: reopened ? [...log, { at: new Date().toISOString(), text: "Roster was published; it is a draft again and needs re-publishing." }] : log,
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("loading");
  const [saving, setSaving] = useState<Store["saving"]>("idle");
  const [data, setDataState] = useState<AppData>(() => makeSeed());
  const [rosters, setRosters] = useState<Record<string, Roster>>({});
  const [month, setMonth] = useState<Month>(SAMPLE_MONTH);
  const modeRef = useRef<Mode>("loading");
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pending = useRef(0);

  const persist = useCallback((key: string, value: unknown) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(async () => {
      if (modeRef.current === "db") {
        pending.current++;
        setSaving("saving");
        try {
          const res = await fetch("/api/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, data: value }) });
          if (!res.ok) throw new Error(String(res.status));
          pending.current--;
          if (pending.current === 0) setSaving("idle");
        } catch {
          pending.current--;
          setSaving("error");
        }
      } else {
        try {
          const all = JSON.parse(localStorage.getItem(LS) ?? "{}");
          all[key] = value;
          localStorage.setItem(LS, JSON.stringify(all));
        } catch { /* storage full or blocked: keep working in memory */ }
      }
    }, 350);
  }, []);

  // initial load: server database if configured, else browser storage, else the sample company
  const load = useCallback(async () => {
    let docs: Record<string, unknown> = {};
    let m: Mode = "local";
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const j = await res.json();
      if (j.mode === "locked") {
        modeRef.current = "locked";
        setMode("locked");
        setReady(true);
        return;
      }
      if (j.mode === "db") {
        m = "db";
        docs = j.docs ?? {};
      }
    } catch { /* offline or no server: fall back to local */ }
    if (m === "local") {
      try { docs = JSON.parse(localStorage.getItem(LS) ?? "{}"); } catch { docs = {}; }
    }
    modeRef.current = m;
    setMode(m);
    const cfg = docs["config"] as AppData | undefined;
    const rs: Record<string, Roster> = {};
    for (const [k, v] of Object.entries(docs)) if (k.startsWith("roster:")) rs[k.slice(7)] = v as Roster;
    if (cfg) {
      setDataState(cfg);
      setRosters(rs);
    } else {
      const seed = makeSeed();
      const first = { ...generateRoster(seed, SAMPLE_MONTH).roster, basedOn: hashData(seed) };
      setDataState(seed);
      setRosters({ [SAMPLE_MONTH]: first });
      persist("config", seed);
      persist(`roster:${SAMPLE_MONTH}`, first);
    }
    setReady(true);
  }, [persist]);

  useEffect(() => {
    (async () => { await load(); })();
  }, [load]);

  const login: Store["login"] = useCallback(async (password) => {
    try {
      const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return typeof j.reason === "string" ? j.reason : "Login failed";
      }
    } catch {
      return "Could not reach the server";
    }
    await load();
    return null;
  }, [load]);

  const setData: Store["setData"] = useCallback((next) => {
    setDataState((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      persist("config", v);
      return v;
    });
  }, [persist]);

  const setRoster: Store["setRoster"] = useCallback((r, logText) => {
    const next = withLog(r, logText);
    setRosters((prev) => ({ ...prev, [r.month]: next }));
    persist(`roster:${r.month}`, next);
  }, [persist]);

  const commit: Store["commit"] = useCallback((next, logText) => {
    if (next.data) {
      setDataState(next.data);
      persist("config", next.data);
    }
    if (next.roster) {
      const base = next.data ? { ...next.roster, basedOn: hashData(next.data) } : next.roster;
      const r = withLog(base, logText);
      setRosters((prev) => ({ ...prev, [r.month]: r }));
      persist(`roster:${r.month}`, r);
    }
  }, [persist]);

  const generate: Store["generate"] = useCallback((m) => {
    const target = m ?? month;
    const existing = rosters[target];
    const { roster, unplaced } = generateRoster(data, target, { keep: existing });
    const keptLog = existing?.log ?? [];
    const next = withLog(
      { ...roster, log: keptLog, state: "draft", basedOn: hashData(data) },
      existing ? "Roster regenerated. Locked cells were kept." : "Roster generated.",
      false
    );
    setRosters((prev) => ({ ...prev, [target]: next }));
    persist(`roster:${target}`, next);
    return { unplaced: unplaced.length };
  }, [data, month, rosters, persist]);

  const resetSample: Store["resetSample"] = useCallback(async () => {
    Object.values(timers.current).forEach(clearTimeout);
    if (modeRef.current === "db") {
      try { await fetch("/api/state", { method: "DELETE" }); } catch { /* ignore */ }
    } else {
      try { localStorage.removeItem(LS); } catch { /* ignore */ }
    }
    const seed = makeSeed();
    const first = { ...generateRoster(seed, SAMPLE_MONTH).roster, basedOn: hashData(seed) };
    setDataState(seed);
    setRosters({ [SAMPLE_MONTH]: first });
    setMonth(SAMPLE_MONTH);
    persist("config", seed);
    persist(`roster:${SAMPLE_MONTH}`, first);
  }, [persist]);

  const roster = rosters[month] ?? null;
  const validation = useMemo(() => (roster ? validateAll(data, roster) : null), [data, roster]);
  const configIssues = useMemo(() => validateConfig(data), [data]);
  const dataHash = useMemo(() => hashData(data), [data]);
  const stale = !!roster && roster.basedOn !== dataHash;

  const value: Store = { ready, mode, saving, data, month, setMonth, roster, validation, stale, configIssues, setData, setRoster, commit, generate, resetSample, login };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
