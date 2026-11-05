import type { Metadata } from "next";
import "./globals.css";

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
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
