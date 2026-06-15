import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { verifyToken } from "./lib/jwt";
import { getSB } from "./queries/connection";

export type EmployeeContext = {
  id: number;
  employeeId: string;
  name: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  storeId: number | null;
  storeName: string | null;
  language: "EN" | "FR";
  phone: string | null;
};

export type TrpcContext = {
  req: Request;
  resHeaders: Headers;
  employee?: EmployeeContext;
};

export async function createContext(
  opts: FetchCreateContextFnOptions,
): Promise<TrpcContext> {
  const ctx: TrpcContext = { req: opts.req, resHeaders: opts.resHeaders };

  try {
    const authHeader = opts.req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      const payload = await verifyToken(token);
      if (payload) {
        const sb = getSB();
        const { data: emp } = await sb
          .from("employees")
          .select("*")
          .eq("id", payload.id)
          .maybeSingle();

        if (emp && emp.is_active) {
          let storeName: string | null = null;
          if (emp.store_id) {
            const { data: store } = await sb
              .from("stores")
              .select("name")
              .eq("id", emp.store_id)
              .maybeSingle();
            storeName = store?.name ?? null;
          }

          ctx.employee = {
            id: emp.id,
            employeeId: emp.employee_id,
            name: emp.name,
            email: emp.email,
            role: emp.role as "ADMIN" | "EMPLOYEE",
            storeId: emp.store_id ?? null,
            storeName,
            language: emp.language as "EN" | "FR",
            phone: emp.phone ?? null,
          };
        }
      }
    }
  } catch {
    // Authentication is optional
  }

  return ctx;
}
