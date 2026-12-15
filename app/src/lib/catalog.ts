import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../api/router";

type Out = inferRouterOutputs<AppRouter>;
export type Product = Out["product"]["list"]["items"][number];
export type Variant = Product["variants"][number];
export type Store = Out["store"]["list"][number];

export type SizeType = "NONE" | "SHOE" | "KIDS_SHOE" | "CLOTHING" | "HAT" | "RING" | "CUSTOM";

export const SIZE_PRESETS: Record<SizeType, string[]> = {
  NONE: [],
  SHOE: ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"],
  KIDS_SHOE: ["20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32", "33", "34"],
  CLOTHING: ["XS", "S", "M", "L", "XL", "XXL", "3XL"],
  HAT: ["Taille unique", "S", "M", "L", "XL"],
  RING: ["48", "50", "52", "54", "56", "58", "60", "62"],
  CUSTOM: [],
};

export const SIZE_TYPE_LABEL: Record<SizeType, string> = {
  NONE: "No size",
  SHOE: "Shoe sizes",
  KIDS_SHOE: "Kids shoe sizes",
  CLOTHING: "Clothing sizes",
  HAT: "Cap / hat sizes",
  RING: "Ring sizes",
  CUSTOM: "Custom sizes",
};

/** Quick start: the kind of article decides which sizes are offered. */
export const ARTICLE_KINDS: { key: string; label: string; sizeType: SizeType; emoji: string }[] = [
  { key: "bag", label: "Bag", sizeType: "NONE", emoji: "👜" },
  { key: "shoes", label: "Shoes", sizeType: "SHOE", emoji: "👠" },
  { key: "kids", label: "Kids shoes", sizeType: "KIDS_SHOE", emoji: "👟" },
  { key: "dress", label: "Clothing", sizeType: "CLOTHING", emoji: "👗" },
  { key: "cap", label: "Cap / hat", sizeType: "HAT", emoji: "🧢" },
  { key: "ring", label: "Ring", sizeType: "RING", emoji: "💍" },
  { key: "jewel", label: "Jewellery / small items", sizeType: "NONE", emoji: "📿" },
  { key: "other", label: "Other", sizeType: "NONE", emoji: "📦" },
];

export const PRESET_COLORS = [
  { name: "Noir", hex: "#1a1a1a" }, { name: "Blanc", hex: "#f5f5f5" },
  { name: "Crème", hex: "#F3E9D2" }, { name: "Beige", hex: "#D4B483" },
  { name: "Nude", hex: "#E3BC9A" }, { name: "Camel", hex: "#C19A6B" },
  { name: "Marron", hex: "#6B3A2A" }, { name: "Rouge", hex: "#DC2626" },
  { name: "Bordeaux", hex: "#7F1D1D" }, { name: "Rose", hex: "#F472B6" },
  { name: "Rose poudré", hex: "#F4C2C2" }, { name: "Orange", hex: "#F97316" },
  { name: "Jaune", hex: "#EAB308" }, { name: "Vert", hex: "#16a34a" },
  { name: "Kaki", hex: "#6B7F23" }, { name: "Turquoise", hex: "#14B8A6" },
  { name: "Bleu", hex: "#2563EB" }, { name: "Bleu ciel", hex: "#7DD3FC" },
  { name: "Bleu marine", hex: "#1e3a5f" }, { name: "Violet", hex: "#9333EA" },
  { name: "Gris", hex: "#6B7280" }, { name: "Argenté", hex: "#C0C0C0" },
  { name: "Doré", hex: "#C8956C" }, { name: "Or rose", hex: "#B76E79" },
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Name of the preset colour closest to a sampled pixel colour. */
export function nearestColorName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = PRESET_COLORS[0], bestD = Infinity;
  for (const c of PRESET_COLORS) {
    const [r2, g2, b2] = hexToRgb(c.hex);
    // Weighted distance: closer to how the eye sees colour than plain RGB.
    const d = 2 * (r - r2) ** 2 + 4 * (g - g2) ** 2 + 3 * (b - b2) ** 2;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best.name;
}

export const PAYMENT_LABEL: Record<string, string> = {
  CASH: "Cash", MOBILE_MONEY: "Mobile Money", CARD: "Card", MIXED: "Mixed",
};

/** Invoice number shown on the facture. */
export const invoiceNo = (id: number) => `FAC-${String(id).padStart(6, "0")}`;

/** Display name of a variant ("Rouge / 39") or "Standard". */
export function variantName(v: { label: string | null }, standard = "Standard"): string {
  return v.label ?? standard;
}

export function qtyAt(item: { stock: Record<number, number> }, storeId: number | null | undefined): number {
  if (!storeId) return 0;
  return item.stock[storeId] ?? 0;
}

export function stockBadge(qty: number) {
  if (qty <= 0) return "bg-red-500/15 text-red-400 border-red-500/20";
  if (qty <= 5) return "bg-amber-500/15 text-amber-400 border-amber-500/20";
  return "bg-emerald-500/15 text-emerald-400 border-emerald-500/20";
}
