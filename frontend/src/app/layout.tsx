import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SiteFooter } from "../components/layout/site-footer";
import { SiteHeader } from "../components/layout/site-header";
import { AuthProvider } from "../components/auth/auth-provider";
import { RouteAccessBoundary } from "../components/auth/route-access-boundary";
import { ThemeProvider } from "../components/theme/theme-provider";
import { ToastProvider } from "../components/ui/toast";
import { SessionExpiryListener } from "../components/auth/session-expiry-listener";
import { RouteNotice } from "../components/ui/route-notice";

const displayFont = localFont({ src: "../assets/fonts/bricolage-grotesque-latin.woff2", variable: "--font-bricolage", display: "swap", weight: "400 800" });
const bodyFont = localFont({ src: "../assets/fonts/onest-latin.woff2", variable: "--font-onest", display: "swap", weight: "400 700" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  alternates: { canonical: "/" },
  title: { default: "WAYORA — Plan the way there", template: "%s · WAYORA" },
  description: "Bring flights, stays, and day-by-day plans together in one place with WAYORA.",
  openGraph: {
    title: "WAYORA — Plan the way there",
    description: "Bring flights, stays, and day-by-day plans together in one place.",
    siteName: "WAYORA",
    type: "website",
    url: "/",
    images: [{ url: "/images/wayora-home.webp", width: 1200, height: 630, alt: "A Mediterranean harbor city at dusk" }],
  },
  twitter: { card: "summary_large_image", title: "WAYORA — Plan the way there", description: "Bring flights, stays, and day-by-day plans together in one place.", images: ["/images/wayora-home.webp"] },
};

const themeScript = `(()=>{try{const saved=localStorage.getItem('wayora-theme');const dark=saved==='dark'||(!saved&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light'}catch{document.documentElement.dataset.theme='light'}})()`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable} h-full antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <SessionExpiryListener />
              <RouteNotice />
              <a href="#main-content" className="skip-link">Skip to main content</a>
              <SiteHeader />
              <RouteAccessBoundary><main id="main-content" tabIndex={-1} className="min-w-0 flex-1 outline-none">{children}</main></RouteAccessBoundary>
              <SiteFooter />
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
