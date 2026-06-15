import { z } from "zod";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";

export const auditRouter = createRouter({
  list: adminQuery
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(50),
      action: z.string().optional(),
      employeeId: z.number().optional(),
      storeId: z.number().optional(),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      let query = sb.from("audit_logs").select("*", { count: "exact" }) as any;
      if (input.action) query = query.eq("action", input.action);
      if (input.employeeId) query = query.eq("actor_id", input.employeeId);
      if (input.storeId) query = query.eq("store_id", input.storeId);
      if (input.startDate) query = query.gte("created_at", input.startDate.toISOString());
      if (input.endDate) query = query.lt("created_at", input.endDate.toISOString());

      const { data: logsData, count: total } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + input.limit - 1);

      const storeIds = [...new Set((logsData ?? []).filter((l: any) => l.store_id).map((l: any) => l.store_id))];
      const { data: stores } = storeIds.length > 0
        ? await sb.from("stores").select("id, name").in("id", storeIds)
        : { data: [] };
      const storeMap: Record<number, string> = {};
      for (const s of stores ?? []) storeMap[s.id] = s.name;

      const items = (logsData ?? []).map((l: any) => ({
        id: l.id,
        actorId: l.actor_id,
        actorName: l.actor_name,
        actorRole: l.actor_role,
        action: l.action,
        description: l.description,
        storeName: l.store_id ? (storeMap[l.store_id] ?? null) : null,
        createdAt: l.created_at,
      }));

      return { items, total: total ?? 0, page: input.page, totalPages: Math.ceil((total ?? 0) / input.limit) };
    }),
});
