import { ChevronLeft, ChevronRight } from "lucide-react";

export default function Pager({
  page, totalPages, onChange,
}: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-2">
      <button onClick={() => onChange(Math.max(1, page - 1))} disabled={page <= 1}
        className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#141414] border border-white/[0.08] text-white/60 hover:text-white disabled:opacity-30">
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="text-sm text-white/40 tabular-nums">{page} / {totalPages}</span>
      <button onClick={() => onChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages}
        className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#141414] border border-white/[0.08] text-white/60 hover:text-white disabled:opacity-30">
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
