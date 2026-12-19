"use client";

import { ChevronDown, Minus, Package, Paperclip, Plus, Zap } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ITEM_CONDITION_LABELS, type CatalogItemView } from "@/modules/inventory/types";
import { getCatalogItemInitials } from "./catalog-utils";

interface CompactCatalogCardProps {
  item: CatalogItemView;
  selectedQty: number;
  onQtyChange: (item: CatalogItemView, nextQty: number) => void;
}

function getCategoryVisual(category: string): {
  classes: string;
  Icon: typeof Package | null;
} {
  const normalized = category.trim().toLowerCase();
  if (normalized === "elektronik") {
    return {
      classes: "border-navy-200 bg-navy-50 text-navy-700",
      Icon: Zap,
    };
  }
  if (normalized === "atk") {
    return {
      classes:
        "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
      Icon: Paperclip,
    };
  }
  if (normalized === "logistik") {
    return {
      classes:
        "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
      Icon: Package,
    };
  }
  return {
    classes: "border-navy-200 bg-navy-50 text-navy-700",
    Icon: null,
  };
}

function getConditionBadgeClasses(condition: CatalogItemView["condition"]): string {
  if (condition === "rusak_ringan") {
    return "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]";
  }
  return "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]";
}

function getConditionShortLabel(condition: CatalogItemView["condition"]): string {
  if (condition === "rusak_ringan") return "Rusak ringan";
  if (condition === "perbaikan") return "Perbaikan";
  if (condition === "tidak_layak") return "Tidak layak";
  return ITEM_CONDITION_LABELS[condition];
}

export function CompactCatalogCard({ item, selectedQty, onQtyChange }: CompactCatalogCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const outOfStock = item.stockAvailable <= 0;
  const hasPhoto = Boolean(item.photoUrl) && !imgFailed;
  const description = item.description?.trim() ?? "";
  const showConditionFlag = item.condition !== "baik";
  const categoryVisual = getCategoryVisual(item.category);
  const FallbackIcon = categoryVisual.Icon;

  return (
    <article
      className={cn(
        "border-border bg-surface flex min-h-[68px] items-center gap-2.5 rounded-xl border px-2.5 py-2 shadow-[var(--shadow-card)] transition-colors",
        selectedQty > 0 ? "border-navy-700 ring-navy-700/20 ring-1" : "",
        outOfStock ? "bg-surface-subtle/60" : "",
      )}
    >
      {/* Fixed 48x48 square thumbnail (prevents CLS; falls back cleanly to category icon or initials) */}
      <div className={cn("size-12 shrink-0", outOfStock ? "opacity-65" : "")}>
        {hasPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.photoUrl!}
            alt={item.name}
            width={48}
            height={48}
            loading="lazy"
            decoding="async"
            sizes="48px"
            onError={() => setImgFailed(true)}
            className="border-border size-12 rounded-[10px] border object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className={cn(
              "flex size-12 items-center justify-center rounded-[10px] border",
              categoryVisual.classes,
            )}
          >
            {FallbackIcon ? (
              <FallbackIcon className="size-5" />
            ) : (
              <span className="font-mono text-xs font-bold">
                {getCatalogItemInitials(item.name)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Item Info */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <h3
          className={cn(
            "font-heading text-navy-900 line-clamp-2 text-[13.5px] leading-tight font-bold",
            outOfStock ? "opacity-65" : "",
          )}
        >
          {item.name}
        </h3>

        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span
            className={cn(
              "text-foreground-muted text-[11px] font-medium",
              outOfStock ? "opacity-65" : "",
            )}
          >
            {item.category}
          </span>
          <span
            className={cn(
              "rounded-full border px-1.5 py-px font-mono text-[10.5px] font-semibold whitespace-nowrap",
              outOfStock
                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
            )}
          >
            {outOfStock ? "Habis" : `${item.stockAvailable} dari ${item.stockTotal}`}
          </span>
          {showConditionFlag ? (
            <span
              className={cn(
                "rounded border px-1.5 py-px text-[10.5px] font-semibold whitespace-nowrap",
                getConditionBadgeClasses(item.condition),
              )}
            >
              {getConditionShortLabel(item.condition)}
            </span>
          ) : null}
        </div>

        {description ? (
          <div className="flex">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className={cn(
                "text-foreground-muted hover:text-navy-700 focus-visible:outline-navy-700 flex max-w-full cursor-pointer items-center gap-0.5 rounded-sm text-left text-[11px] leading-snug focus-visible:outline-2 focus-visible:outline-offset-1",
                outOfStock ? "opacity-65" : "",
              )}
            >
              <span className={cn("min-w-0", expanded ? "break-words" : "truncate")}>
                {description}
                {expanded && item.storageLocation ? ` · ${item.storageLocation}` : ""}
              </span>
              <ChevronDown
                className={cn("size-3 shrink-0 transition-transform", expanded ? "rotate-180" : "")}
                aria-hidden="true"
              />
            </button>
          </div>
        ) : null}
      </div>

      {/* Right Stepper (44x44px tap targets) */}
      <div className="shrink-0">
        {selectedQty === 0 ? (
          <Button
            type="button"
            variant={outOfStock ? "outline" : "default"}
            size="icon"
            aria-label={`Tambah ${item.name}`}
            disabled={outOfStock}
            onClick={() => onQtyChange(item, 1)}
            className="size-11"
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Kurangi ${item.name}`}
              onClick={() => onQtyChange(item, selectedQty - 1)}
              className="size-11"
            >
              <Minus className="size-4" aria-hidden="true" />
            </Button>
            <span
              aria-live="polite"
              className="text-navy-900 min-w-5 text-center font-mono text-sm font-bold"
            >
              {selectedQty}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Tambah ${item.name}`}
              disabled={selectedQty >= item.stockAvailable}
              onClick={() => onQtyChange(item, selectedQty + 1)}
              className="size-11"
            >
              <Plus className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
