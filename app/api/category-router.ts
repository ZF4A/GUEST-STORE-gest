import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";

export const categoryRouter = createRouter({
  list: authedQuery.query(async () => {
    const sb = getSB();
    const { data: cats } = await sb.from("categories").select("*").order("name");
    const result = [];
    for (const cat of cats ?? []) {
      const { count } = await sb
        .from("products")
        .select("*", { count: "exact", head: true })
        .eq("category_id", cat.id);
      result.push({ id: cat.id, name: cat.name, productCount: count ?? 0 });
    }
    return result;
  }),

  create: adminQuery
    .input(z.object({ name: z.string().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data } = await sb
        .from("categories")
        .insert({ name: input.name })
        .select("*")
        .single();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "CATEGORY_CREATED",
        description: `Category "${input.name}" created`,
      });

      return data;
    }),

  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { count } = await sb
        .from("products")
        .select("*", { count: "exact", head: true })
        .eq("category_id", input.id);

      if ((count ?? 0) > 0) {
        throw new Error("Cannot delete category with existing products");
      }

      const { data: cat } = await sb.from("categories").select("name").eq("id", input.id).maybeSingle();
      await sb.from("categories").delete().eq("id", input.id);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "CATEGORY_DELETED",
        description: `Category "${cat?.name}" deleted`,
      });

      return { success: true };
    }),
});
