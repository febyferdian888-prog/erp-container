import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PermissionsProvider } from "@/components/permissions";
import { AppShell } from "@/components/shell/app-shell";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "ERP PT. MDA Amanah Sejahtera", template: "%s | ERP MDA" },
  description: "Container procurement and fabrication by PT. MDA Amanah Sejahtera",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

// Nothing here reads cookies: that keeps every page static, prefetched, and quick to open.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} antialiased`}>
      <body>
        <PermissionsProvider>
          <AppShell>{children}</AppShell>
        </PermissionsProvider>
      </body>
    </html>
  );
}
