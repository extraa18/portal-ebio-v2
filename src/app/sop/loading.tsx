import { PortalShell } from "@/components/layout/portal-shell";
import { LoadingCardSkeleton } from "@/components/ui/state-feedback";

export default function SopLoading() {
  return (
    <PortalShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="bg-surface-subtle h-4 w-36 animate-pulse rounded" />
        <LoadingCardSkeleton rows={3} />
        <LoadingCardSkeleton rows={5} />
      </div>
    </PortalShell>
  );
}
