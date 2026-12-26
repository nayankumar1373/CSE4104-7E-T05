"use client";

import { useComputedColorScheme } from "@mantine/core";
import { useEffect, useMemo, useState } from "react";

const svgCache = new Map<string, string>();

const DARK_COLOR_MAP: Record<string, string> = {
  "#f5f5ff": "#1c1c1f",
  "#ebf3fa": "#1c1c1f",
  "#dfdfeb": "#26262a",
  "#d3ddf7": "#1c1c1f",
  "#e6e6e6": "#242428",
  "#f5f5f5": "#1c1c1f",
  "#d1e3fd": "#1e2028",
  "#d6e6fe": "#252834",
  "#c4dafb": "#2c3040",
  "#ffffff": "#242428",
  "#fff": "#242428",
};

function stripFullCanvasRect(svg: string): string {
  const vb = svg.match(/viewBox="[\d.\s-]+?\s+([\d.]+)\s+([\d.]+)"/i);
  if (!vb) return svg;
  const vbW = Number.parseFloat(vb[1]);
  const vbH = Number.parseFloat(vb[2]);
  if (!Number.isFinite(vbW) || !Number.isFinite(vbH)) return svg;

  return svg.replace(/<rect\b[^>]*\/>/gi, (tag) => {
    const wMatch = tag.match(/\bwidth="([\d.]+)"/i);
    const hMatch = tag.match(/\bheight="([\d.]+)"/i);
    if (!wMatch || !hMatch) return tag;
    const w = Number.parseFloat(wMatch[1]);
    const h = Number.parseFloat(hMatch[1]);
    if (w >= vbW * 0.98 && h >= vbH * 0.98) {
      return "";
    }
    return tag;
  });
}

function recolorSvgForDark(rawSvg: string): string {
  return rawSvg
    .replace(/#([0-9a-fA-F]{3,6})\b/g, (match) => {
      const mapped = DARK_COLOR_MAP[match.toLowerCase()];
      return mapped ?? match;
    })
    .replace(/fill:\s*white\b/gi, "fill:#242428")
    .replace(/fill="white"/gi, 'fill="#242428"');
}

export function EmptyIllustration({
  src,
  alt,
  width = 220,
}: {
  src: string;
  alt: string;
  width?: number;
}) {
  const scheme = useComputedColorScheme("light", { getInitialValueInEffect: true });
  const cached = svgCache.get(src) ?? null;
  const [fetched, setFetched] = useState<{ src: string; markup: string } | null>(null);

  useEffect(() => {
    if (svgCache.has(src)) return;
    let cancelled = false;
    void fetch(src)
      .then((res) => (res.ok ? res.text() : null))
      .then((text) => {
        if (!cancelled && text && text.includes("<svg")) {
          const normalized = stripFullCanvasRect(
            text
              .replace(/<\?xml[\s\S]*?\?>/gi, "")
              .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
              .replace(/<svg\b([^>]*)>/i, (_m, attrs) => {
                const cleaned = attrs
                  .replace(/\s(?:width|height)="[^"]*"/gi, "")
                  .trim();
                return `<svg ${cleaned} width="100%" height="auto" style="display:block;width:100%;height:auto;" role="img" aria-label="${alt}">`;
              }),
          );
          svgCache.set(src, normalized);
          setFetched({ src, markup: normalized });
        }
      })
      .catch(() => {
        // fallback to <img>
      });
    return () => {
      cancelled = true;
    };
  }, [src, alt]);

  const svgMarkup = cached ?? (fetched?.src === src ? fetched.markup : null);

  const renderedSvg = useMemo(() => {
    if (!svgMarkup) return null;
    return scheme === "dark" ? recolorSvgForDark(svgMarkup) : svgMarkup;
  }, [svgMarkup, scheme]);

  if (!renderedSvg) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={alt}
        style={{
          width,
          height: "auto",
          maxWidth: "100%",
          filter: scheme === "dark" ? "brightness(0.88) contrast(1.04)" : undefined,
        }}
      />
    );
  }

  return (
    <div
      style={{
        width,
        maxWidth: "100%",
        filter:
          scheme === "dark"
            ? "drop-shadow(0 6px 18px rgba(0, 0, 0, 0.45))"
            : undefined,
      }}
      dangerouslySetInnerHTML={{ __html: renderedSvg }}
    />
  );
}
