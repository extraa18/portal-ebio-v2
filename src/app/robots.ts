import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "https://portal-ebio-v2.vercel.app").replace(
    /\/$/,
    "",
  );

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pendekkan", "/privasi"],
      disallow: ["/admin", "/api", "/auth", "/dev", "/akses-ditolak", "/lacak"],
    },
    host: baseUrl,
  };
}
