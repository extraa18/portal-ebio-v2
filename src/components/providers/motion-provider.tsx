"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Ensures all Framer Motion transitions automatically honor `prefers-reduced-motion`.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
