import { LandingHub } from "@/components/home/landing-hub";
import { PortalShell } from "@/components/layout/portal-shell";

function getPortalHostLabel(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw).host;
    } catch {
      // Fallback below
    }
  }
  return "portal-ebio-v2.vercel.app";
}

export default function HomePage() {
  return (
    <PortalShell>
      <LandingHub hostLabel={getPortalHostLabel()} />
    </PortalShell>
  );
}
