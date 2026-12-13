import { LandingHub } from "@/components/home/landing-hub";
import { PortalShell } from "@/components/layout/portal-shell";
import { getAppHost } from "@/lib/app-url";

export default function HomePage() {
  return (
    <PortalShell>
      <LandingHub hostLabel={getAppHost()} />
    </PortalShell>
  );
}
