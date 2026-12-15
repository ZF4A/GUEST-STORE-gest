import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check, fetchAll } from "./lib/helpers";

export const categoryRouter = createRouter({
  list: authedQuery.query(async () => {
    const sb = getSB();
    const cats = await fetchAll<any>(() => sb.from("categories").select("id, name").order("name"));
    const prods = await fetchAll<any>(() => sb.from("products").select("category_id").order("id"));

    const counts: Record<number, number> = {};
    for (const p of prods) counts[p.category_id] = (counts[p.category_id] ?? 0) + 1;

    return cats.map((c) => ({ id: c.id as number, name: c.name as string, productCount: counts[c.id] ?? 0 }));
  }),

  create: adminQuery
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data } = check(
        await sb.from("categories").insert({ name: input.name }).select("*").single(),
        "Category",
      );

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "CATEGORY_CREATED",
        description: `Category "${input.name}" created`,
      });

      return data;
    }),

  rename: adminQuery
    .input(z.object({ id: z.number(), name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: old } = await sb.from("categories").select("name").eq("id", input.id).maybeSingle();
      if (!old) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });

      check(await sb.from("categories").update({ name: input.name }).eq("id", input.id), "Category");

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "CATEGORY_UPDATED",
        description: `Category "${old.name}" renamed to "${input.name}"`,
      });
      return { success: true };
    }),

  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { count } = await sb
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("category_id", input.id);

      if ((count ?? 0) > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Cannot delete category with existing products" });
      }

      const { data: cat } = await sb.from("categories").select("name").eq("id", input.id).maybeSingle();
      check(await sb.from("categories").delete().eq("id", input.id), "Category");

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
