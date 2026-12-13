import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: {
    default: "Lacak Status Tiket | Portal E-BIO PENS",
    template: "%s | Portal E-BIO PENS",
  },
  description: "Pelacakan status pengajuan layanan E-BIO PENS tanpa login.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function TrackTicketLayout({ children }: { children: ReactNode }) {
  return children;
}
