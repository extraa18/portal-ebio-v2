import type { MetadataRoute } from "next";
import { getAppOrigin } from "@/lib/app-url";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppOrigin();

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pendekkan", "/privasi"],
      disallow: ["/admin", "/api", "/auth", "/dev", "/akses-ditolak", "/lacak"],
    },
    host: baseUrl,
  };
}
