import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import { Backdrop } from "@/components/backdrop";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], variable: "--font-dm-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Kundenportal", template: "%s | Dach für Dach" },
  description: "Das Kundenportal von Dach für Dach für Vermieter: Ihre Daten und Ihr Weg zum Mieterstrom.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e8f5fc" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" className={dmSans.variable}>
      <body>
        <Backdrop />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
