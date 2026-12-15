import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check, getStores } from "./lib/helpers";

export const storeRouter = createRouter({
  /** Warehouse + shops. Everyone needs these to label stock columns. */
  list: authedQuery.query(async () => getStores(getSB())),

  create: adminQuery
    .input(z.object({
      name: z.string().trim().min(1).max(80),
      city: z.string().trim().min(1).max(80),
      kind: z.enum(["WAREHOUSE", "SHOP"]).default("SHOP"),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data } = check(
        await sb.from("stores")
          .insert({ name: input.name, city: input.city, kind: input.kind, sort_order: input.kind === "WAREHOUSE" ? 0 : 10 })
          .select("id").single(),
        "Location",
      );
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "STORE_CREATED", description: `Location "${input.name}" (${input.kind}) created`,
      });
      return { id: data!.id as number };
    }),

  update: adminQuery
    .input(z.object({
      id: z.number(),
      name: z.string().trim().min(1).max(80).optional(),
      city: z.string().trim().min(1).max(80).optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const stores = await getStores(sb);
      const store = stores.find((s) => s.id === input.id);
      if (!store) throw new TRPCError({ code: "NOT_FOUND", message: "Location not found" });

      const upd: Record<string, unknown> = {};
      if (input.name !== undefined) upd.name = input.name;
      if (input.city !== undefined) upd.city = input.city;
      if (input.isActive !== undefined) upd.is_active = input.isActive ? 1 : 0;
      check(await sb.from("stores").update(upd).eq("id", input.id), "Location");

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "STORE_UPDATED", description: `Location "${store.name}" updated`,
      });
      return { success: true };
    }),
});
