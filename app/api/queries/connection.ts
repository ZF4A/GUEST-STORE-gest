import { PostgrestClient } from "@supabase/postgrest-js";

let _client: PostgrestClient | null = null;

export function getSB(): PostgrestClient {
  if (_client) return _client;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  _client = new PostgrestClient(`${url}/rest/v1`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  return _client;
}

export const getDb = getSB;
