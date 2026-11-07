import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ai-bench — same dataset, many models",
  description:
    "Point a dataset of files at several AI providers and compare raw responses side by side.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">
        <header className="border-b border-neutral-200 bg-white">
          <div className="mx-auto flex max-w-7xl items-baseline gap-3 px-6 py-3">
            <a href="/" className="text-sm font-semibold tracking-tight">
              ai-bench
            </a>
            <span className="text-xs text-neutral-400">
              same dataset · many models · one table
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-6">{children}</main>
      </body>
    </html>
  );
}
