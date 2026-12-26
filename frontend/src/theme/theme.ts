import {
  createTheme,
  rem,
  type CSSVariablesResolver,
  type MantineColorsTuple,
} from "@mantine/core";

/**
 * EduNexa AI design tokens.
 * Rule: solid colours only — no gradients anywhere in the UI.
 */

// Primary accent: Indigo #4F46E5 at index 6.
const brand: MantineColorsTuple = [
  "#EEF2FF",
  "#E0E7FF",
  "#C7D2FE",
  "#A5B4FC",
  "#818CF8",
  "#6366F1",
  "#4F46E5",
  "#4338CA",
  "#3730A3",
  "#312E81",
];

// Cool neutral greys tuned to the design system text / muted / border tokens.
const gray: MantineColorsTuple = [
  "#F5F6FB",
  "#F0F2F9",
  "#E2E6F1",
  "#CDD2E3",
  "#AEB4CC",
  "#8A91AE",
  "#5B6385",
  "#434A6B",
  "#2C3252",
  "#1A1E3C",
];

// True neutral carbon-black dark scheme surfaces (zero blue/indigo tint):
// 0 primary text, 2 secondary text, 3 muted, 4 border, 5 inputs/hover, 6 cards, 7 canvas, 9 shell.
const dark: MantineColorsTuple = [
  "#FAFAFA",
  "#E4E4E7",
  "#A1A1AA",
  "#71717A",
  "#27272A",
  "#1C1C1F",
  "#141416",
  "#0F0F11",
  "#0C0C0E",
  "#09090B",
];

const navy: MantineColorsTuple = [
  "#E8E9F3",
  "#C9CBE0",
  "#A6A9C9",
  "#7F83AE",
  "#5C6094",
  "#41467C",
  "#2C3166",
  "#1F2350",
  "#14183A",
  "#0D1029",
];

export const theme = createTheme({
  primaryColor: "brand",
  primaryShade: { light: 6, dark: 5 },
  colors: { brand, gray, dark, navy },
  white: "#FFFFFF",
  black: "#1A1E3C",
  fontFamily:
    'var(--font-inter), Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
  fontFamilyMonospace: 'ui-monospace, "Cascadia Code", Consolas, monospace',
  headings: {
    fontFamily:
      'var(--font-inter), Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
    fontWeight: "700",
    sizes: {
      h1: { fontSize: rem(30), lineHeight: "1.2" },
      h2: { fontSize: rem(22), lineHeight: "1.25" },
      h3: { fontSize: rem(17), lineHeight: "1.3" },
      h4: { fontSize: rem(15), lineHeight: "1.35" },
      h5: { fontSize: rem(14), lineHeight: "1.4" },
    },
  },
  fontSizes: {
    xs: rem(12),
    sm: rem(13.5),
    md: rem(14.5),
    lg: rem(16),
    xl: rem(18),
  },
  defaultRadius: "md",
  radius: {
    xs: rem(4),
    sm: rem(6),
    md: rem(10),
    lg: rem(14),
    xl: rem(20),
  },
  breakpoints: {
    xs: "36em",
    sm: "48em",
    md: "54em", // ~864px: sidebar above, bottom tab bar below
    lg: "75em",
    xl: "88em",
  },
  shadows: {
    xs: "none",
    sm: "0 1px 2px rgba(20, 24, 58, 0.03)",
    md: "0 4px 16px rgba(20, 24, 58, 0.05)",
    lg: "0 8px 28px rgba(20, 24, 58, 0.08)",
    xl: "0 16px 40px rgba(20, 24, 58, 0.12)",
  },
  cursorType: "pointer",
  focusRing: "auto",
  components: {
    Card: {
      defaultProps: { radius: "lg", withBorder: true, padding: "xl", shadow: "none" },
    },
    Paper: {
      defaultProps: { radius: "lg" },
    },
    Button: {
      defaultProps: { radius: "md" },
      styles: { root: { fontWeight: 600 } },
    },
    Badge: {
      defaultProps: { radius: "sm", variant: "light" },
      styles: { root: { textTransform: "none", fontWeight: 600 } },
    },
    Modal: {
      defaultProps: { radius: "lg", centered: true, overlayProps: { blur: 2 } },
    },
    Drawer: {
      defaultProps: { overlayProps: { blur: 2 } },
    },
    Tooltip: {
      defaultProps: { withArrow: true, openDelay: 250 },
    },
    TextInput: { defaultProps: { radius: "md" } },
    PasswordInput: { defaultProps: { radius: "md" } },
    Textarea: { defaultProps: { radius: "md" } },
    Select: { defaultProps: { radius: "md" } },
    Table: {
      defaultProps: { verticalSpacing: "sm", highlightOnHover: true },
    },
    Notification: {
      defaultProps: { radius: "md" },
    },
  },
  other: {
    sidebarWidth: 256,
    headerHeight: 64,
    tabBarHeight: 64,
  },
});

/** App-level surface tokens on top of Mantine's own variables. */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    "--mantine-color-body": "#FFFFFF",
    "--mantine-color-text": "#0F172A",
    "--mantine-color-dimmed": "#64748B",
    "--mantine-color-default-border": "#F1F5F9",
    "--app-bg": "#FFFFFF",
    "--app-surface": "#FFFFFF",
    "--app-surface-2": "#F8FAFC",
    "--app-border": "#E2E8F0",
    "--app-hairline": "#F1F5F9",
    "--app-navy": "#0F172A",
    "--app-ok": "#0E7C57",
    "--app-warn": "#9A5B00",
    "--app-err": "#B7311F",
  },
  dark: {
    "--mantine-color-body": "#09090B",
    "--mantine-color-text": "#FAFAFA",
    "--mantine-color-dimmed": "#A1A1AA",
    "--mantine-color-default": "#1C1C1F",
    "--mantine-color-default-hover": "#242428",
    "--mantine-color-default-color": "#FAFAFA",
    "--mantine-color-default-border": "rgba(255, 255, 255, 0.1)",
    "--mantine-color-brand-light": "#1C1C1F",
    "--mantine-color-brand-light-hover": "#242428",
    "--mantine-color-brand-light-color": "#FAFAFA",
    "--mantine-color-red-light": "rgba(239, 68, 68, 0.1)",
    "--mantine-color-red-light-hover": "rgba(239, 68, 68, 0.16)",
    "--mantine-color-red-light-color": "#F87171",
    "--app-bg": "#09090B",
    "--app-surface": "#141416",
    "--app-surface-2": "#1C1C1F",
    "--app-border": "rgba(255, 255, 255, 0.08)",
    "--app-hairline": "rgba(255, 255, 255, 0.06)",
    "--app-navy": "#09090B",
    "--app-ok": "#34D399",
    "--app-warn": "#FBBF24",
    "--app-err": "#F87171",
  },
});
