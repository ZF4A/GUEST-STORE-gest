import { useMemo } from "react";
import { trpc } from "@/providers/trpc";

/** Warehouse + shops, loaded once and cached. */
export function useStores() {
  const { data } = trpc.store.list.useQuery(undefined, { staleTime: 5 * 60_000 });
  return useMemo(() => {
    const all = (data ?? []).filter((s) => s.isActive);
    return {
      all,
      shops: all.filter((s) => s.kind === "SHOP"),
      warehouses: all.filter((s) => s.kind === "WAREHOUSE"),
      warehouse: all.find((s) => s.kind === "WAREHOUSE") ?? null,
      nameOf: (id: number | null | undefined) => all.find((s) => s.id === id)?.name ?? "—",
      loaded: !!data,
    };
  }, [data]);
}
