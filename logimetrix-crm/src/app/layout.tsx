import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Logimetrix CRM",
  description: "Unified business CRM — Sales, Billing, Projects, Tasks, Support & AI",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#F7F7F8] font-sans text-[13.5px] leading-[1.45] text-[#171717] antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
