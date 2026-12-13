import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Static rewrite target outside `/lacak/:path*` so `src/proxy.ts` executes exactly once per
 * request (no double-counting on internal rewrites) and Next.js returns a true HTTP 404
 * with a byte-identical HTML body across all invalid/missing tracking probes (F-15 / DEC-024).
 */
export default function TrackTicketNotFoundTargetPage() {
  notFound();
}
