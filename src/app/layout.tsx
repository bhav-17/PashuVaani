import type { Metadata, Viewport } from "next";
import { DM_Sans, IBM_Plex_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "normal",
  variable: "--font-instrument-serif",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-dm-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PashuVaani — Daily Livestock Ledger",
    template: "%s | PashuVaani",
  },
  description:
    "Voice-first daily herd ledger for tracking animals, milk harvest, health notes, and care schedules.",
  openGraph: {
    title: "PashuVaani — Daily Livestock Ledger",
    description:
      "Voice-first daily herd ledger for tracking animals, milk harvest, health notes, and care schedules.",
    images: [
      {
        url: "/images/pashuvaani-logo-full.jpg",
        width: 1376,
        height: 768,
        alt: "PashuVaani — Daily Livestock Ledger",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "PashuVaani — Daily Livestock Ledger",
    description:
      "Voice-first daily herd ledger for tracking animals, milk harvest, health notes, and care schedules.",
    images: ["/images/pashuvaani-logo-full.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#F6F4EE",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${dmSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="bg-[var(--bg-page)] text-[var(--ink-primary)] antialiased selection:bg-[var(--accent)] selection:text-[var(--surface)]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
