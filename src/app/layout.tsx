import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Repost Roulette — Devine qui a republié ça",
  description:
    "Entre amis : devine qui a republié ce TikTok ou ce Reel Instagram.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Repost Roulette",
  },
};

export const viewport: Viewport = {
  themeColor: "#E61938",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://www.tiktok.com" />
        <link rel="preconnect" href="https://www.instagram.com" />
      </head>
      <body className="min-h-dvh bg-[#FFF7F9] text-[#1F0A10] antialiased selection:bg-[#FFE0EA] selection:text-[#E61938]">
        {children}
      </body>
    </html>
  );
}
