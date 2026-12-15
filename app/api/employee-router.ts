import { z } from "zod";
import { hash } from "bcryptjs";
import { TRPCError } from "@trpc/server";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check, exactLike, likePattern, requireStore } from "./lib/helpers";

const storeIdSchema = z.number().int();

function generateEmployeeId(): string {
  const year = new Date().getFullYear();
  const random = Math.floor(1000 + Math.random() * 9000);
  return `EMP-${year}-${random}`;
}

export const employeeRouter = createRouter({
  list: adminQuery
    .input(z.object({
      search: z.string().optional(),
      storeId: z.number().optional(),
      includeInactive: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const sb = getSB();

      let query = (sb.from("employees").select("*") as any).eq("role", "EMPLOYEE");
      if (!input.includeInactive) query = query.eq("is_active", 1);
      if (input.search?.trim()) {
        const p = likePattern(input.search.trim());
        query = query.or(`name.ilike.${p},employee_id.ilike.${p},email.ilike.${p}`);
      }
      if (input.storeId) query = query.eq("store_id", input.storeId);
      const { data: emps } = check(await query.order("created_at", { ascending: false }), "Employees");

      const { data: stores } = await sb.from("stores").select("id, name");
      const storeMap: Record<number, string> = {};
      for (const s of stores ?? []) storeMap[s.id] = s.name;

      return Promise.all(
        (emps ?? []).map(async (emp: any) => {
          const { count: salesCount } = await sb.from("sales")
            .select("id", { count: "exact", head: true }).eq("employee_id", emp.id);
          return {
            id: emp.id as number,
            employeeId: emp.employee_id as string,
            name: emp.name as string,
            email: emp.email as string,
            phone: (emp.phone ?? null) as string | null,
            storeId: emp.store_id as number | null,
            storeName: emp.store_id ? (storeMap[emp.store_id] ?? null) : null,
            isActive: emp.is_active as number,
            createdAt: emp.created_at as string,
            salesCount: salesCount ?? 0,
          };
        }),
      );
    }),

  getById: adminQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: emp } = await sb.from("employees").select("*").eq("id", input.id).maybeSingle();
      if (!emp) return null;

      let storeName: string | null = null;
      if (emp.store_id) {
        const { data: store } = await sb.from("stores").select("name").eq("id", emp.store_id).maybeSingle();
        storeName = store?.name ?? null;
      }

      const { data: recentSales } = await sb.from("sales").select("*")
        .eq("employee_id", input.id).order("created_at", { ascending: false }).limit(10);

      return {
        id: emp.id,
        employeeId: emp.employee_id,
        name: emp.name,
        email: emp.email,
        role: emp.role,
        storeId: emp.store_id,
        phone: emp.phone,
        language: emp.language,
        isActive: emp.is_active,
        createdAt: emp.created_at,
        updatedAt: emp.updated_at,
        storeName,
        recentSales: (recentSales ?? []).map((s: any) => ({
          id: s.id,
          employeeId: s.employee_id,
          storeId: s.store_id,
          totalAmount: s.total_amount,
          createdAt: s.created_at,
        })),
      };
    }),

  create: adminQuery
    .input(z.object({
      name: z.string().trim().min(1).max(255),
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(8),
      storeId: storeIdSchema,
      phone: z.string().trim().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();

      await requireStore(sb, input.storeId, "SHOP");
      const { data: existing } = await sb.from("employees").select("id").ilike("email", exactLike(input.email)).maybeSingle();
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "Email already in use" });

      let employeeId = generateEmployeeId();
      for (let i = 0; i < 10; i++) {
        const { data: clash } = await sb.from("employees").select("id").eq("employee_id", employeeId).maybeSingle();
        if (!clash) break;
        employeeId = generateEmployeeId();
      }

      const passwordHash = await hash(input.password, 12);

      const { data } = check(
        await sb.from("employees").insert({
          employee_id: employeeId,
          name: input.name,
          email: input.email,
          password_hash: passwordHash,
          role: "EMPLOYEE",
          store_id: input.storeId,
          phone: input.phone || null,
          language: "FR",
          is_active: 1,
        }).select("*").single(),
        "Employee",
      );

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "EMPLOYEE_CREATED",
        description: `Employee ${employeeId} (${input.name}) created`,
        storeId: input.storeId,
      });

      return data ? {
        id: data.id,
        employeeId: data.employee_id,
        name: data.name,
        email: data.email,
        role: data.role,
        storeId: data.store_id,
        isActive: data.is_active,
        createdAt: data.created_at,
      } : null;
    }),

  update: adminQuery
    .input(z.object({
      id: z.number(),
      name: z.string().trim().min(1).optional(),
      email: z.string().trim().toLowerCase().email().optional(),
      storeId: storeIdSchema.optional(),
      phone: z.string().trim().optional(),
      isActive: z.union([z.literal(0), z.literal(1)]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { id, name, email, storeId, phone, isActive } = input;
      if (id === ctx.employee.id && isActive === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot deactivate your own account" });
      }

      if (storeId !== undefined) await requireStore(sb, storeId, "SHOP");
      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = name;
      if (email !== undefined) updateData.email = email;
      if (storeId !== undefined) updateData.store_id = storeId;
      if (phone !== undefined) updateData.phone = phone || null;
      if (isActive !== undefined) updateData.is_active = isActive;

      const { data: updated } = check(
        await sb.from("employees").update(updateData).eq("id", id).select("*").maybeSingle(),
        "Employee",
      );

      const what = isActive === 0 ? "deactivated" : isActive === 1 ? "reactivated" : "updated";
      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "EMPLOYEE_UPDATED",
        description: `Employee ${updated?.employee_id} (${updated?.name}) ${what}`,
        storeId: updated?.store_id ?? undefined,
      });

      return updated ? {
        id: updated.id,
        employeeId: updated.employee_id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        storeId: updated.store_id,
        isActive: updated.is_active,
      } : null;
    }),

  resetPassword: adminQuery
    .input(z.object({ id: z.number(), newPassword: z.string().min(8) }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const newHash = await hash(input.newPassword, 12);
      check(await sb.from("employees").update({ password_hash: newHash }).eq("id", input.id), "Password");

      const { data: emp } = await sb.from("employees").select("employee_id, name").eq("id", input.id).maybeSingle();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "PASSWORD_CHANGED",
        description: `Password reset for employee ${emp?.employee_id} (${emp?.name})`,
      });

      return { success: true };
    }),
});
