import type { Metadata } from "next";
import "./globals.css";
import { SiteFooter } from "../components/layout/site-footer";
import { SiteHeader } from "../components/layout/site-header";
import { AuthProvider } from "../components/auth/auth-provider";

export const metadata: Metadata = {
  title: "WAYORA - Travel Planning & Booking Platform",
  description: "WAYORA is an integrated travel planning and booking platform for flights, hotels, and itineraries.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <AuthProvider>
          <SiteHeader />
          <div className="flex-1">{children}</div>
        </AuthProvider>
        <SiteFooter />
      </body>
    </html>
  );
}
