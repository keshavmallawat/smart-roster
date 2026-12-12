import type { Metadata } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { Nav } from "@/components/Nav";
import { LoginGate } from "@/components/LoginGate";

export const metadata: Metadata = {
  title: "Smart Roster",
  description: "Monthly rosters for brands, processes and pods, with coverage checks and change handling.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <StoreProvider>
          <Nav />
          <main className="flex-1 px-4 pb-16 pt-4 max-w-[1500px] w-full mx-auto"><LoginGate>{children}</LoginGate></main>
        </StoreProvider>
      </body>
    </html>
  );
}
