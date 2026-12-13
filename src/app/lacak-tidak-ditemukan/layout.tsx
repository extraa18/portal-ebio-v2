import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Lacak Status Tiket",
  description: "Pelacakan status pengajuan layanan E-BIO PENS tanpa login.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function TrackTicketNotFoundLayout({ children }: { children: ReactNode }) {
  return children;
}
