import Link from "next/link";

interface LogoProps {
  href?: string | null;
  size?: "sm" | "sidebar" | "md" | "lg";
  inverted?: boolean;
  compact?: boolean;
}

const markDims = { sm: 22, sidebar: 24, md: 32, lg: 36 } as const;
const fontSizes = { sm: 16, sidebar: 15, md: 22, lg: 24 } as const;
const fontWeights = { sm: 600, sidebar: 600, md: 700, lg: 700 } as const;

/** EduNexa geometric mark + wordmark (solid colours, theme-aware). */
export function Logo({ href = "/", size = "md", inverted = false, compact = false }: LogoProps) {
  const d = markDims[size];
  const fz = fontSizes[size];
  const fw = fontWeights[size];

  const style = {
    display: "inline-flex",
    alignItems: "center",
    gap: size === "sidebar" ? 9 : 10,
    color: inverted ? "#FFFFFF" : "var(--mantine-color-text)",
  } as const;

  const content = (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="20 20 60 60"
        width={d}
        height={d}
        style={{ flexShrink: 0, display: "block" }}
        role="img"
        aria-hidden="true"
      >
        <path d="M20 20 H80 V23 L70 33 H20 Z" fill="currentColor" />
        <rect x="20" y="43.5" width="31" height="13" fill="currentColor" />
        <circle cx="65.5" cy="50" r="6.5" fill="#4F46E5" />
        <path d="M20 67 H70 L80 77 V80 H20 Z" fill="currentColor" />
      </svg>
      {!compact && (
        <span
          style={{
            fontSize: fz,
            fontWeight: fw,
            letterSpacing: "-0.025em",
            lineHeight: 1,
          }}
        >
          EduNexa
        </span>
      )}
    </>
  );

  if (href === null) {
    return <span style={style}>{content}</span>;
  }

  return (
    <Link href={href} aria-label="EduNexa home" style={style}>
      {content}
    </Link>
  );
}
