import type { Metadata, Viewport } from "next";
import { PwaProvider } from "@/components/pwa-provider";
import { brand } from "@/lib/brand";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: { default: "E-Tecton · Project workspace", template: "%s · E-Tecton" },
  description:
    "Simple daily work, people, materials and spending for your construction project.",
  applicationName: "E-Tecton",
  appleWebApp: { capable: true, title: "E-Tecton", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: brand.favicon32, sizes: "32x32", type: "image/png" },
      { url: brand.favicon16, sizes: "16x16", type: "image/png" },
      { url: brand.app192, sizes: "192x192", type: "image/png" },
    ],
    shortcut: brand.favicon32,
    apple: [{ url: brand.apple, sizes: "180x180", type: "image/png" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#15171b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PwaProvider>{children}</PwaProvider>
      </body>
    </html>
  );
}
