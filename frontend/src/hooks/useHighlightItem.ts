"use client";

import { useEffect, useState } from "react";

/**
 * Reads `?highlight=<term>` on mount, keeps it active for 3.6 seconds so the
 * matching row can display a smooth Indigo glow animation, and scrolls the
 * first matching `[data-highlighted="true"]` element into view.
 */
export function useHighlightItem() {
  const [term, setTerm] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("highlight")?.trim();
    if (!raw) return;

    const frameId = window.requestAnimationFrame(() => {
      setTerm(raw.toLowerCase());
    });

    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>('[data-highlighted="true"]');
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);

    const clearTimer = window.setTimeout(() => {
      setTerm(null);
    }, 3600);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, []);

  const isHighlighted = (...candidates: Array<string | undefined | null>): boolean => {
    if (!term) return false;
    return candidates.some((c) => {
      if (!c) return false;
      const lower = c.toLowerCase();
      return lower.includes(term) || term.includes(lower);
    });
  };

  return { isHighlighted };
}
