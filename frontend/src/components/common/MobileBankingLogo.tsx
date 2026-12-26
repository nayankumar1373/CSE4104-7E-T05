"use client";

import type { MobileBankingPlatform } from "@/types";

const LOGO_META: Record<MobileBankingPlatform, { src: string; alt: string; pad: number }> = {
  bkash: { src: "/payments/bkash.png", alt: "bKash logo", pad: 2 },
  nagad: { src: "/payments/nagad.png", alt: "Nagad logo", pad: 3 },
  upay: { src: "/payments/upay.png", alt: "Upay logo", pad: 3 },
  rocket: { src: "/payments/rocket.png?v=2", alt: "Rocket logo", pad: 2 },
};

export function MobileBankingLogo({
  platform,
  size = 32,
}: {
  platform: MobileBankingPlatform;
  size?: number;
}) {
  const { src, alt, pad } = LOGO_META[platform];
  const inner = Math.max(12, size - pad * 2);

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        background: "#FFFFFF",
        border: "1px solid #E2E8F0",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        flexShrink: 0,
        padding: pad,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        width={inner}
        height={inner}
        style={{ objectFit: "contain", display: "block" }}
      />
    </span>
  );
}
