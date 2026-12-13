import {
  TRACK_NOT_FOUND_CARD_CSS,
  TRACK_NOT_FOUND_MAIN_HTML,
} from "@/components/lacak/track-not-found-html";
import { PortalShell } from "@/components/layout/portal-shell";

/**
 * Intentionally static, input-independent 404 view for `/lacak/*` (F-15 / DEC-024).
 * Reuses the exact same static HTML & CSS source returned directly by `src/proxy.ts`
 * so the App Router fallback and proxy 404 response stay visually and structurally identical
 * without ever echoing the requested slug.
 */
export function TrackNotFoundView() {
  return (
    <PortalShell>
      <style>{TRACK_NOT_FOUND_CARD_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: TRACK_NOT_FOUND_MAIN_HTML }} />
    </PortalShell>
  );
}
