"use client";

import { useEffect, useRef, type RefObject } from "react";

export interface MinimalWindowLike {
  innerHeight?: number;
  matchMedia?: (query: string) => { matches: boolean };
}

export interface MinimalDocumentLike {
  activeElement?: unknown;
  documentElement?: { scrollHeight?: number };
}

export interface RevealFeedbackOptions {
  /** Move programmatic focus to target with `preventScroll: true` (default: true). */
  focus?: boolean;
  /** Scroll alignment (default: `"center"` for alerts/fields, `"start"` for confirmation cards). */
  block?: ScrollLogicalPosition;
  /** Blur any currently focused input/textarea/select before scrolling (iPhone Safari keyboard). */
  blurActiveInput?: boolean;
  /** Optional window/document overrides for unit testing without jsdom. */
  win?: MinimalWindowLike;
  doc?: MinimalDocumentLike;
}

export interface RevealFeedbackResult {
  didFocus: boolean;
  didScroll: boolean;
  blurredActiveElement: boolean;
  behavior: ScrollBehavior;
  block: ScrollLogicalPosition;
}

export function prefersReducedMotion(win?: MinimalWindowLike): boolean {
  const w = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!w?.matchMedia) return true;
  try {
    return Boolean(w.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

export function resolveScrollBehavior(win?: MinimalWindowLike): ScrollBehavior {
  return prefersReducedMotion(win) ? "auto" : "smooth";
}

function isEditableElement(el: unknown): el is HTMLElement {
  if (!el || typeof el !== "object" || !("tagName" in el)) return false;
  const tag = String((el as { tagName?: unknown }).tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Pure, testable helper to safely dismiss mobile virtual keyboards (iOS Safari),
 * move programmatic focus without double-scrolling (`preventScroll: true`), and
 * scroll a feedback banner/card/field into view respecting `prefers-reduced-motion`.
 */
export function revealFeedbackElement(
  el: HTMLElement | null | undefined,
  options?: RevealFeedbackOptions,
): RevealFeedbackResult {
  const block: ScrollLogicalPosition = options?.block ?? "center";
  const shouldFocus = options?.focus ?? true;
  const shouldBlurActive = options?.blurActiveInput ?? true;
  const win = options?.win ?? (typeof window !== "undefined" ? window : undefined);
  const doc = options?.doc ?? (typeof document !== "undefined" ? document : undefined);
  const behavior = resolveScrollBehavior(win);

  if (!el) {
    return {
      didFocus: false,
      didScroll: false,
      blurredActiveElement: false,
      behavior,
      block,
    };
  }

  let blurredActiveElement = false;
  if (shouldBlurActive && doc?.activeElement && doc.activeElement !== el) {
    if (isEditableElement(doc.activeElement) && typeof doc.activeElement.blur === "function") {
      doc.activeElement.blur();
      blurredActiveElement = true;
    }
  }

  let didFocus = false;
  if (shouldFocus && typeof el.focus === "function") {
    el.focus({ preventScroll: true });
    didFocus = true;
  }

  // Skip scroll on short pages that do not overflow the viewport vertically
  const scrollHeight = doc?.documentElement?.scrollHeight;
  const innerHeight = win?.innerHeight;
  const pageCanScroll =
    typeof scrollHeight !== "number" ||
    typeof innerHeight !== "number" ||
    scrollHeight > innerHeight + 2;

  let didScroll = false;
  if (pageCanScroll && typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ behavior, block });
    didScroll = true;
  }

  return {
    didFocus,
    didScroll,
    blurredActiveElement,
    behavior,
    block,
  };
}

export interface UseScrollToFeedbackOptions {
  /** Scroll alignment (default: `"center"`). Use `"start"` for tall success cards. */
  block?: ScrollLogicalPosition;
  /** Disable scrolling (e.g., when restoring cached confirmation from sessionStorage F-24). */
  enabled?: boolean;
  /** Move focus to the feedback element with `preventScroll: true` (default: true). */
  focus?: boolean;
  /** Blur any currently focused input/textarea/select before scrolling (default: true). */
  blurActiveInput?: boolean;
  /** Delay scroll to next animation frame(s) so newly mounted alerts exist in DOM. */
  scrollOnMount?: boolean;
}

/**
 * Shared React hook that scrolls & focuses a feedback element whenever `trigger`
 * becomes a new truthy value (number counter, string, object, etc.).
 * Does NOT force-scroll on initial mount unless `scrollOnMount: true`, preventing
 * surprise jumps when restoring F-24 confirmations from `sessionStorage`.
 */
export function useScrollToFeedback<T extends HTMLElement = HTMLDivElement>(
  trigger: unknown,
  options?: UseScrollToFeedbackOptions,
): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const block = options?.block ?? "center";
  const enabled = options?.enabled ?? true;
  const focus = options?.focus ?? true;
  const blurActiveInput = options?.blurActiveInput ?? true;
  const scrollOnMount = options?.scrollOnMount ?? false;
  const isFirstRender = useRef(true);

  useEffect(() => {
    const first = isFirstRender.current;
    isFirstRender.current = false;

    if (!enabled || !trigger) return;
    if (first && !scrollOnMount) return;

    const rafId = requestAnimationFrame(() => {
      revealFeedbackElement(ref.current, { focus, block, blurActiveInput });
    });

    return () => cancelAnimationFrame(rafId);
  }, [trigger, enabled, focus, block, blurActiveInput, scrollOnMount]);

  return ref;
}
