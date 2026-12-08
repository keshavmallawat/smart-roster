"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cx(...a: (string | false | null | undefined)[]) {
  return a.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "default" | "primary" | "danger" | "quiet"; small?: boolean };
export function Btn({ tone = "default", small, className, ...p }: BtnProps) {
  const tones = {
    default: "bg-white border border-zinc-300 text-zinc-800 hover:bg-zinc-50",
    primary: "bg-zinc-900 border border-zinc-900 text-white hover:bg-zinc-700",
    danger: "bg-white border border-red-300 text-red-700 hover:bg-red-50",
    quiet: "bg-transparent border border-transparent text-zinc-600 hover:bg-zinc-100",
  };
  return <button {...p} className={cx("rounded-md font-medium transition-colors", small ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm", tones[tone], className)} />;
}

export function Card({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-lg border border-zinc-200 bg-white", className)}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Pill({ tone, children }: { tone: "red" | "amber" | "green" | "blue" | "zinc" | "purple"; children: ReactNode }) {
  const t = {
    red: "bg-red-100 text-red-800",
    amber: "bg-amber-100 text-amber-800",
    green: "bg-emerald-100 text-emerald-800",
    blue: "bg-sky-100 text-sky-800",
    zinc: "bg-zinc-100 text-zinc-700",
    purple: "bg-violet-100 text-violet-800",
  }[tone];
  return <span className={cx("inline-block rounded-full px-2 py-0.5 text-[11px] font-medium", t)}>{children}</span>;
}

export const inputCls = "rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm focus:border-zinc-500 focus:outline-none";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-zinc-600">
      {label}
      {children}
      {hint && <span className="font-normal text-zinc-400">{hint}</span>}
    </label>
  );
}
