import { getSB } from "./connection";

export async function logAction(data: {
  actorId?: number;
  actorName: string;
  actorRole: "ADMIN" | "EMPLOYEE";
  action: string;
  description: string;
  storeId?: number;
}) {
  try {
    const sb = getSB();
    await sb.from("audit_logs").insert({
      actor_id: data.actorId ?? null,
      actor_name: data.actorName,
      actor_role: data.actorRole,
      action: data.action,
      description: data.description,
      store_id: data.storeId ?? null,
    });
  } catch {
    // Audit log failures should not break the main operation
  }
}
