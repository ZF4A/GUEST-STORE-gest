import { z } from "zod";
import { compare, hash } from "bcryptjs";
import { createRouter, publicQuery, authedQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { signToken } from "./lib/jwt";
import { TRPCError } from "@trpc/server";
import { logAction } from "./queries/audit";
import { exactLike } from "./lib/helpers";

export const employeeAuthRouter = createRouter({
  login: publicQuery
    .input(z.object({ email: z.string().trim().email(), password: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const sb = getSB();
      const { data, error } = await sb
        .from("employees")
        .select("*")
        .ilike("email", exactLike(input.email))
        .limit(1)
        .maybeSingle();

      if (error || !data) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid credentials" });
      }

      if (!data.is_active) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Account deactivated" });
      }

      const valid = await compare(input.password, data.password_hash);
      if (!valid) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid credentials" });
      }

      const token = await signToken({
        id: data.id,
        employeeId: data.employee_id,
        email: data.email,
        role: data.role,
      });

      await logAction({
        actorId: data.id,
        actorName: data.name,
        actorRole: data.role as "ADMIN" | "EMPLOYEE",
        action: "LOGIN",
        description: `${data.name} (${data.employee_id}) logged in`,
        storeId: data.store_id ?? undefined,
      });

      return {
        token,
        user: {
          id: data.id,
          employeeId: data.employee_id,
          name: data.name,
          email: data.email,
          role: data.role,
          storeId: data.store_id,
          language: data.language,
        },
      };
    }),

  me: authedQuery.query(async ({ ctx }) => {
    const sb = getSB();
    const { data } = await sb
      .from("employees")
      .select("*")
      .eq("id", ctx.employee.id)
      .maybeSingle();

    if (!data) {
      throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
    }

    return {
      id: data.id,
      employeeId: data.employee_id,
      name: data.name,
      email: data.email,
      role: data.role,
      storeId: data.store_id,
      storeName: ctx.employee.storeName,
      language: data.language,
      phone: data.phone,
    };
  }),

  changePassword: authedQuery
    .input(z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, "Password must be at least 8 characters"),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data } = await sb
        .from("employees")
        .select("password_hash")
        .eq("id", ctx.employee.id)
        .maybeSingle();

      if (!data) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
      }

      const valid = await compare(input.currentPassword, data.password_hash);
      if (!valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Current password is incorrect" });
      }

      const newHash = await hash(input.newPassword, 12);
      await sb.from("employees").update({ password_hash: newHash }).eq("id", ctx.employee.id);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "PASSWORD_CHANGED",
        description: `${ctx.employee.name} changed their password`,
        storeId: ctx.employee.storeId ?? undefined,
      });

      return { success: true };
    }),

  logout: authedQuery.mutation(async ({ ctx }) => {
    await logAction({
      actorId: ctx.employee.id,
      actorName: ctx.employee.name,
      actorRole: ctx.employee.role,
      action: "LOGOUT",
      description: `${ctx.employee.name} (${ctx.employee.employeeId}) logged out`,
      storeId: ctx.employee.storeId ?? undefined,
    });
    return { success: true };
  }),

  updateLanguage: authedQuery
    .input(z.object({ language: z.enum(["EN", "FR"]) }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      await sb.from("employees").update({ language: input.language }).eq("id", ctx.employee.id);
      return { success: true };
    }),
});
