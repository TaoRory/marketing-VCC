import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

export const metadata: Metadata = { title: "VietCham Marketing" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={lexend.variable}>
      <body>{children}</body>
    </html>
  );
}
