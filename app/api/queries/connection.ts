import { env } from "../lib/env";
import * as schema from "@db/schema";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

// Parse URL manually to avoid new URL() failing on special chars in password
function parseDbUrl(url: string) {
  const m = url.match(/^postgre(?:s|sql):\/\/([^:@]+):([^@]+)@([^:/]+):(\d+)\/(.+)$/);
  if (!m) throw new Error("Invalid DATABASE_URL format");
  const [, username, rawPassword, host, port, database] = m;
  return {
    host,
    port: Number(port),
    database,
    username,
    password: decodeURIComponent(rawPassword),
  };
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
