import { LoadingCardSkeleton } from "@/components/ui/state-feedback";

export default function AdminLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="bg-surface-subtle h-3.5 w-32 animate-pulse rounded" />
        <div className="bg-surface-subtle h-8 w-56 animate-pulse rounded" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <LoadingCardSkeleton rows={2} />
        <LoadingCardSkeleton rows={2} />
        <LoadingCardSkeleton rows={2} />
        <LoadingCardSkeleton rows={2} />
      </div>
      <LoadingCardSkeleton rows={5} />
    </div>
  );
}
