import { z } from "zod";
import { hash } from "bcryptjs";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";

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
    }))
    .query(async ({ input }) => {
      const sb = getSB();

      let query = (sb.from("employees").select("*") as any).eq("is_active", 1);
      if (input.search) query = query.or(`name.ilike.%${input.search}%,employee_id.ilike.%${input.search}%`);
      if (input.storeId) query = query.eq("store_id", input.storeId);
      const { data: emps } = await query.order("created_at", { ascending: false });

      const { data: stores } = await sb.from("stores").select("id, name");
      const storeMap: Record<number, string> = {};
      for (const s of stores ?? []) storeMap[s.id] = s.name;

      const result = [];
      for (const emp of emps ?? []) {
        const { count: salesCount } = await sb.from("sales")
          .select("*", { count: "exact", head: true }).eq("employee_id", emp.id);
        result.push({
          id: emp.id,
          employeeId: emp.employee_id,
          name: emp.name,
          email: emp.email,
          storeId: emp.store_id,
          storeName: emp.store_id ? (storeMap[emp.store_id] ?? null) : null,
          isActive: emp.is_active,
          createdAt: emp.created_at,
          salesCount: salesCount ?? 0,
        });
      }

      return result;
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
      name: z.string().min(1).max(255),
      email: z.string().email(),
      password: z.string().min(8),
      storeId: z.number(),
      phone: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();

      const { data: existing } = await sb.from("employees").select("id").eq("email", input.email).maybeSingle();
      if (existing) throw new Error("Email already in use");

      let employeeId = generateEmployeeId();
      for (let i = 0; i < 10; i++) {
        const { data: check } = await sb.from("employees").select("id").eq("employee_id", employeeId).maybeSingle();
        if (!check) break;
        employeeId = generateEmployeeId();
      }

      const passwordHash = await hash(input.password, 12);

      const { data } = await sb.from("employees").insert({
        employee_id: employeeId,
        name: input.name,
        email: input.email,
        password_hash: passwordHash,
        role: "EMPLOYEE",
        store_id: input.storeId,
        phone: input.phone ?? null,
        language: "EN",
        is_active: 1,
      }).select("*").single();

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
      name: z.string().optional(),
      email: z.string().email().optional(),
      storeId: z.number().optional(),
      phone: z.string().optional(),
      isActive: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { id, name, email, storeId, phone, isActive } = input;
      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = name;
      if (email !== undefined) updateData.email = email;
      if (storeId !== undefined) updateData.store_id = storeId;
      if (phone !== undefined) updateData.phone = phone;
      if (isActive !== undefined) updateData.is_active = isActive;

      const { data: updated } = await sb.from("employees").update(updateData).eq("id", id).select("*").maybeSingle();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "EMPLOYEE_UPDATED",
        description: `Employee ${updated?.employee_id} (${updated?.name}) updated`,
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
      await sb.from("employees").update({ password_hash: newHash }).eq("id", input.id);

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
