"use client";

import { useSyncExternalStore } from "react";

function getActiveSection(
  sectionIds: readonly string[],
  offsetPx: number,
): string | null {
  if (sectionIds.length === 0) return null;
  if (typeof window === "undefined") return sectionIds[0] ?? null;

  if (window.scrollY < 8) {
    return sectionIds[0] ?? null;
  }

  let current: string | null = sectionIds[0] ?? null;
  for (const id of sectionIds) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.getBoundingClientRect().top <= offsetPx + 1) {
      current = id;
    }
  }
  return current;
}

/**
 * Tracks which section id is “current” while scrolling: the last heading whose
 * top edge has passed the viewport offset (e.g. sticky header height).
 */
export function useScrollSpy(
  sectionIds: readonly string[],
  offsetPx: number,
): string | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("scroll", onStoreChange, { passive: true });
      window.addEventListener("resize", onStoreChange);
      window.addEventListener("hashchange", onStoreChange);
      return () => {
        window.removeEventListener("scroll", onStoreChange);
        window.removeEventListener("resize", onStoreChange);
        window.removeEventListener("hashchange", onStoreChange);
      };
    },
    () => getActiveSection(sectionIds, offsetPx),
    () => null,
  );
}
