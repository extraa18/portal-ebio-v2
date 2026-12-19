import type { CatalogItemView } from "@/modules/inventory/types";

/**
 * Filters catalog items by active category (`"all"` disables category filter) and free-text query
 * across name, category, description, and storage location.
 */
export function filterCatalogItems(
  catalog: CatalogItemView[],
  categoryFilter: string,
  searchQuery: string,
): CatalogItemView[] {
  const q = searchQuery.trim().toLowerCase();
  return catalog.filter((item) => {
    if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
    if (q) {
      const hay =
        `${item.name} ${item.category} ${item.description ?? ""} ${item.storageLocation ?? ""}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });
}

/**
 * Computes item count per category for rendering category filter chip counters.
 */
export function countCatalogByCategory(catalog: CatalogItemView[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of catalog) {
    counts[item.category] = (counts[item.category] ?? 0) + 1;
  }
  return counts;
}

/**
 * Returns an updated cart map with `item.id` clamped strictly to `[0, item.stockAvailable]`.
 * Zero-quantity entries are deleted so `Object.keys(cart).length` always reflects active selections.
 */
export function computeNextCartQty(
  currentCart: Record<number, number>,
  item: Pick<CatalogItemView, "id" | "stockAvailable">,
  nextQty: number,
): Record<number, number> {
  const clamped = Math.max(0, Math.min(Math.trunc(nextQty), item.stockAvailable));
  const copy = { ...currentCart };
  if (clamped <= 0) {
    delete copy[item.id];
  } else {
    copy[item.id] = clamped;
  }
  return copy;
}

/**
 * Clamps all existing cart quantities down to refreshed date-range stock availability,
 * dropping any items that became unavailable (`stockAvailable <= 0`) or removed.
 */
export function clampCartToCatalog(
  currentCart: Record<number, number>,
  nextCatalog: CatalogItemView[],
): Record<number, number> {
  const clamped: Record<number, number> = {};
  for (const [idStr, qty] of Object.entries(currentCart)) {
    const found = nextCatalog.find((c) => c.id === Number(idStr));
    if (found && found.stockAvailable > 0 && qty > 0) {
      clamped[found.id] = Math.min(qty, found.stockAvailable);
    }
  }
  return clamped;
}

/**
 * Builds crisp 1–2 character uppercase initials as a neutral fallback thumbnail.
 */
export function getCatalogItemInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length >= 2) {
    return `${words[0]![0]!}${words[1]![0]!}`.toUpperCase();
  }
  const single = words[0] ?? "?";
  return single.slice(0, 2).toUpperCase();
}
