import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "RootTrace — Prerequisite-Grounded Diagnostic Teach-Back Studio",
  description: "Trace a misconception to its prerequisite, inspect the source evidence, and test your understanding.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
