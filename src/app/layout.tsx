import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { MotionProvider } from "@/components/providers/motion-provider";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

function resolveMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw && (raw.startsWith("https://") || raw.startsWith("http://"))) {
    try {
      return new URL(raw);
    } catch {
      // Fallback below
    }
  }
  return new URL("https://portal-ebio-v2.vercel.app");
}

export const viewport: Viewport = {
  themeColor: "#104A7B",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: "Portal E-BIO PENS",
    template: "%s | Portal E-BIO PENS",
  },
  description:
    "Portal layanan operasional dan pemendek tautan resmi Organisasi E-BIO PENS — Permintaan Surat, Request & Konsul Desain MEDFO, Inventaris, dan Pemendek Tautan.",
  applicationName: "Portal E-BIO PENS",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Portal E-BIO PENS",
    title: "Portal E-BIO PENS — Layanan Operasional & Pemendek Tautan",
    description:
      "Ajukan permintaan surat, request & konsul desain MEDFO, pinjam inventaris, lacak status tiket, dan buat tautan pendek + QR Code resmi E-BIO PENS.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Portal E-BIO PENS — Layanan Operasional & Pemendek Tautan",
    description: "Satu pintu layanan operasional dan pemendek tautan resmi Organisasi E-BIO PENS.",
  },
  appleWebApp: {
    capable: true,
    title: "Portal E-BIO",
    statusBarStyle: "default",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${bricolage.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen antialiased">
        <a href="#konten-utama" className="skip-link">
          Lewati ke konten utama
        </a>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
