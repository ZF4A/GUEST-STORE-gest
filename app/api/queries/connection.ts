import { env } from "../lib/env";
import * as schema from "@db/schema";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

let _db: ReturnType<typeof drizzle> | null = null;

export function getDb() {
  if (_db) return _db;

  const url = env.databaseUrl;
  const m = url.match(/^postgre(?:s|sql):\/\/([^:@]+):([^@]+)@([^:/]+):(\d+)\/(.+)$/);
  if (!m) throw new Error(`Invalid DATABASE_URL: ${url.slice(0, 30)}...`);

  const [, username, rawPassword, host, port, database] = m;
  const password = process.env.DB_PASSWORD
    ?? (() => { try { return decodeURIComponent(rawPassword); } catch { return rawPassword; } })();

  const client = postgres({ host, port: Number(port), database, username, password, prepare: false, ssl: "require", max: 3 });
  _db = drizzle(client, { schema });
  return _db;
}
