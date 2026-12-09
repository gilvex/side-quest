import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Figtree } from "next/font/google";
import "./globals.css";
import AppSetup from "@/components/AppSetup";

const display = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-display" });
const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Side Quest",
  description: "Send real-life quests that pop up on a map.",
  applicationName: "Side Quest",
  // Installed on an iPhone's Home Screen: full screen, with the map running under the status bar.
  appleWebApp: { capable: true, title: "Side Quest", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1b2038",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        {children}
        <AppSetup />
      </body>
    </html>
  );
}
