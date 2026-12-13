import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Portal E-BIO PENS",
    short_name: "Portal E-BIO",
    description:
      "Portal layanan operasional dan pemendek tautan resmi Organisasi E-BIO PENS — Surat, Desain MEDFO, Inventaris, dan Pemendek Tautan.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F7F4",
    theme_color: "#104A7B",
    lang: "id",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
