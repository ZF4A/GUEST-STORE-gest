import { z } from "zod";
import { createRouter, authedQuery } from "./middleware";
import { getSB } from "./queries/connection";

export const authRouter = createRouter({
  me: authedQuery.query((opts) => {
    return opts.ctx.employee;
  }),
  logout: authedQuery.mutation(async () => {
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
