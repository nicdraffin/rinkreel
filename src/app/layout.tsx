import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RinkReel",
  description: "Skill tests, evaluations and player development for minor hockey.",
};

// Every page here depends on who is signed in, so pages are rendered per request
// rather than prerendered. Remove this (or override it per page) when adopting
// Next.js Cache Components for individual routes.
export const instant = false;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
