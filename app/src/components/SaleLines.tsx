import { formatFCFA } from "@/lib/format";

export type SaleLine = {
  productName: string | null;
  colorName: string | null;
  quantity: number;
  unitPrice: number;
};

/** The articles of one sale: "2× Gold ring (Rose) … 10 000 FCFA". */
export default function SaleLines({ lines, compact = false }: { lines: SaleLine[]; compact?: boolean }) {
  if (lines.length === 0) return null;
  if (compact) {
    return (
      <span className="text-xs text-white/50">
        {lines.map((l) => `${l.quantity}× ${l.productName ?? "—"}${l.colorName ? ` (${l.colorName})` : ""}`).join(", ")}
      </span>
    );
  }
  return (
    <ul className="space-y-1">
      {lines.map((l, i) => (
        <li key={i} className="flex justify-between gap-3 text-sm">
          <span className="text-white/80 min-w-0">
            {l.quantity}× {l.productName ?? "—"}
            {l.colorName && <span className="text-white/40"> ({l.colorName})</span>}
          </span>
          <span className="text-white/50 tabular-nums whitespace-nowrap">{formatFCFA(l.unitPrice * l.quantity)}</span>
        </li>
      ))}
    </ul>
  );
}
