import { TRPCError } from "@trpc/server";


// At or below this quantity a product is flagged "Low".
export const LOW_STOCK_THRESHOLD = 5;

// Cameroon is UTC+1 all year (no daylight saving).
const BUSINESS_UTC_OFFSET_MIN = 60;

/** Start of a business day (local Cameroon midnight) as a UTC Date. daysAgo=0 → today. */
export function businessDayStart(daysAgo = 0, from = new Date()): Date {
  const local = new Date(from.getTime() + BUSINESS_UTC_OFFSET_MIN * 60_000);
  const midnightLocalAsUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysAgo);
  return new Date(midnightLocalAsUtc - BUSINESS_UTC_OFFSET_MIN * 60_000);
}

/** "YYYY-MM-DD" of the business day containing the given instant. */
export function businessDateKey(d: Date | string): string {
  const t = typeof d === "string" ? new Date(d) : d;
  return new Date(t.getTime() + BUSINESS_UTC_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

/** Throw a readable error when a Supabase call failed. */
export function check<T extends { error: { message: string; code?: string } | null }>(res: T, what: string): T {
  if (res.error) {
    if (res.error.code === "23505") {
      throw new TRPCError({ code: "CONFLICT", message: `${what}: already exists` });
    }
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `${what}: ${res.error.message}` });
  }
  return res;
}

/**
 * Supabase returns at most 1000 rows per request. This pages through all rows.
 * `build` must create a fresh query each time it is called.
 */
export async function fetchAll<T = any>(build: () => any, pageSize = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error.message });
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

/** Split a list of ids into chunks so `.in()` URLs stay short. */
export function chunk<T>(arr: T[], size = 200): T[][] {
  const res: T[][] = [];
  for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
  return res;
}

/** Fetch rows where `column` is in `ids`, in chunks. */
export async function fetchIn<T = any>(
  sb: any, table: string, columns: string, column: string, ids: (number | string)[],
): Promise<T[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const out: T[] = [];
  for (const part of chunk(unique)) {
    const rows = await fetchAll<T>(() => sb.from(table).select(columns).in(column, part));
    out.push(...rows);
  }
  return out;
}

/** Escape user text for PostgREST ilike / or() filters. */
export function likePattern(input: string): string {
  const cleaned = input.replace(/[,()*"]/g, " ").replace(/[%_\\]/g, (c) => `\\${c}`).trim();
  return `%${cleaned}%`;
}

/** Case-insensitive exact match pattern for ilike (escapes wildcards). */
export function exactLike(input: string): string {
  return input.replace(/[%_\\]/g, (c) => `\\${c}`);
}

export type StoreRow = { id: number; name: string; city: string; kind: "WAREHOUSE" | "SHOP"; isActive: boolean; sortOrder: number };

/** All locations (warehouse + shops), warehouse first. */
export async function getStores(sb: any): Promise<StoreRow[]> {
  const { data, error } = await sb.from("stores").select("*").order("sort_order").order("id");
  if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error.message });
  return (data ?? []).map((s: any) => ({
    id: s.id,
    name: s.name,
    city: s.city,
    kind: (s.kind ?? "SHOP") as "WAREHOUSE" | "SHOP",
    isActive: (s.is_active ?? 1) === 1,
    sortOrder: s.sort_order ?? 0,
  }));
}

export async function requireStore(sb: any, id: number, kind?: "WAREHOUSE" | "SHOP"): Promise<StoreRow> {
  const store = (await getStores(sb)).find((s) => s.id === id);
  if (!store) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown location" });
  if (kind && store.kind !== kind) {
    throw new TRPCError({ code: "BAD_REQUEST", message: kind === "SHOP" ? "This location is not a shop" : "This location is not a warehouse" });
  }
  return store;
}

/** Map errors raised by the stock functions in the database to readable messages. */
export function stockError(message: string): TRPCError {
  const [code, ...rest] = message.split(":");
  const detail = rest.join(":");
  const bad = (m: string) => new TRPCError({ code: "BAD_REQUEST", message: m });
  switch (code) {
    case "EMPTY_CART":
    case "EMPTY_LIST": return bad("The list is empty");
    case "INVALID_QUANTITY": return bad("Invalid quantity");
    case "SAME_LOCATION": return bad("Origin and destination must be different");
    case "VARIANT_REQUIRED": return bad(`Choose a colour/size for "${detail}"`);
    case "VARIANT_NOT_FOUND": return bad("An article variant no longer exists. Refresh the page.");
    case "PRODUCT_NOT_FOUND": return bad("An article no longer exists. Refresh the page.");
    case "STORE_NOT_FOUND": return bad("Unknown location");
    case "TRANSFER_NOT_FOUND": return new TRPCError({ code: "NOT_FOUND", message: "Transfer not found" });
    case "TRANSFER_NOT_IN_TRANSIT": return bad("This transfer was already received or cancelled");
    case "INSUFFICIENT_STOCK": {
      const cut = detail.lastIndexOf(":");
      const name = cut >= 0 ? detail.slice(0, cut) : detail;
      const avail = cut >= 0 ? detail.slice(cut + 1) : "?";
      return bad(`Not enough stock for "${name}". Available: ${avail}`);
    }
    default:
      if (/function .* does not exist|Could not find the function/i.test(message)) {
        return new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Database not up to date: run db/migrations/0001 and 0002 in Supabase.",
        });
      }
      return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
  }
}

/** Call a stock function in the database and translate its errors. */
export async function rpc<T = any>(sb: any, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw stockError(error.message);
  return data as T;
}
