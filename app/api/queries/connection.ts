import { env } from "../lib/env";
import * as schema from "@db/schema";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

function parseDbUrl(url: string) {
  const m = url.match(/^postgre(?:s|sql):\/\/([^:@]+):([^@]+)@([^:/]+):(\d+)\/(.+)$/);
  if (!m) throw new Error("Invalid DATABASE_URL format");
  const [, username, rawPassword, host, port, database] = m;
  // Use explicit DB_PASSWORD if set (avoids % encoding issues), otherwise try decode
  const password = process.env.DB_PASSWORD
    ?? (() => { try { return decodeURIComponent(rawPassword); } catch { return rawPassword; } })();
  return { host, port: Number(port), database, username, password };
}

const conn = parseDbUrl(env.databaseUrl);
const client = postgres({
  ...conn,
  prepare: false,
  ssl: "require",
  max: 3,
  idle_timeout: 20,
  connect_timeout: 30,
});

const _db = drizzle(client, { schema });

export function getDb() {
  return _db;
}
