import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "kalBench — grade answers, compare models",
  description:
    "Upload a grading dataset with rubrics, checks and human marks, then compare how every model grades it: agreement, reasons, latency and cost.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-bg text-ink antialiased">{children}</body>
    </html>
  );
}
