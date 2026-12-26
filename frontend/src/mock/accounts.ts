import type { Plan } from "@/types";

export const plans: Plan[] = [
  {
    id: "free",
    name: "Free",
    priceBdt: 0,
    dailyLimit: 20,
    maxFileMb: 10,
    features: ["20 AI requests per day", "Files up to 10 MB", "All study tools"],
    userCount: 1188,
  },
  {
    id: "pro",
    name: "Pro",
    priceBdt: 199,
    dailyLimit: 200,
    maxFileMb: 50,
    features: ["200 AI requests per day", "Files up to 50 MB", "Priority processing"],
    userCount: 96,
  },
];

export function getPlan(id: Plan["id"]): Plan {
  return plans.find((p) => p.id === id) ?? plans[0];
}
