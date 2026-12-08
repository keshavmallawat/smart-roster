"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { Btn, cx } from "./ui";

const LINKS = [
  { href: "/", label: "Roster" },
  { href: "/changes", label: "Changes" },
  { href: "/setup", label: "Setup" },
  { href: "/guide", label: "Guide" },
];

export function Nav() {
  const path = usePathname();
  const { mode, saving, resetSample, ready } = useStore();
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] items-center gap-6 px-4 py-2.5">
        <Link href="/" className="text-sm font-semibold tracking-tight">Smart Roster</Link>
        <nav className="flex gap-1">
          {LINKS.map((l) => {
            const on = l.href === "/" ? path === "/" : path.startsWith(l.href);
            return (
              <Link key={l.href} href={l.href} className={cx("rounded-md px-3 py-1.5 text-sm", on ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100")}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-xs text-zinc-500">
          {ready && (
            <span title={mode === "db" ? "Saved to the database, shared across devices" : "Saved in this browser only"}>
              {mode === "db" ? (saving === "saving" ? "Saving..." : saving === "error" ? "Save failed" : "Saved to database") : "Saved in this browser"}
            </span>
          )}
          <Btn
            small
            onClick={() => {
              if (confirm("Reset everything back to the sample company? Your changes will be lost.")) resetSample();
            }}
          >
            Reset sample data
          </Btn>
        </div>
      </div>
    </header>
  );
}
