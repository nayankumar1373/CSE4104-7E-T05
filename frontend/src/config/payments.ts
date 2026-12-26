import type { MobileBankingPlatform, PaymentGateway, PaymentNumbers } from "@/types";

export interface MobileBankingInfo {
  id: MobileBankingPlatform;
  name: string;
  accountType: string;
  dialCode: string;
  accent: string;
  tagline: string;
}

export const MOBILE_BANKING_PLATFORMS: MobileBankingInfo[] = [
  {
    id: "bkash",
    name: "bKash",
    accountType: "Personal",
    dialCode: "*247#",
    accent: "#E2136E",
    tagline: "Send Money via bKash app or *247#",
  },
  {
    id: "nagad",
    name: "Nagad",
    accountType: "Personal",
    dialCode: "*167#",
    accent: "#F26522",
    tagline: "Send Money via Nagad app or *167#",
  },
  {
    id: "upay",
    name: "Upay",
    accountType: "Personal",
    dialCode: "*268#",
    accent: "#00529B",
    tagline: "Send Money via Upay app or *268#",
  },
  {
    id: "rocket",
    name: "Rocket",
    accountType: "Personal",
    dialCode: "*322#",
    accent: "#8C3494",
    tagline: "Send Money via Rocket app or *322#",
  },
];

export const DEFAULT_PAYMENT_NUMBERS: PaymentNumbers = {
  bkash: "01711-000111",
  nagad: "01812-000222",
  upay: "01913-000333",
  rocket: "01714-000444-5",
};

export function isMobileBankingPlatform(value: string): value is MobileBankingPlatform {
  return value === "bkash" || value === "nagad" || value === "upay" || value === "rocket";
}

export function getMobileBankingInfo(id: MobileBankingPlatform): MobileBankingInfo {
  return MOBILE_BANKING_PLATFORMS.find((p) => p.id === id) ?? MOBILE_BANKING_PLATFORMS[0];
}

export function formatGatewayName(gateway: PaymentGateway): string {
  switch (gateway) {
    case "bkash":
      return "bKash";
    case "nagad":
      return "Nagad";
    case "upay":
      return "Upay";
    case "rocket":
      return "Rocket";
    case "sslcommerz":
      return "SSLCommerz";
  }
}
