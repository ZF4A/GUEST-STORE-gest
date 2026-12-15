import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { HttpBindings } from "@hono/node-server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./employee-context";
import { verifyToken, isJwtConfigured } from "./lib/jwt";
import { getSB } from "./queries/connection";

const app = new Hono<{ Bindings: HttpBindings }>();

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
app.use(bodyLimit({ maxSize: 8 * 1024 * 1024 }));

/** Returns the employee row if the request carries a valid ADMIN token. */
async function requireAdmin(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const payload = await verifyToken(authHeader.slice(7));
  if (!payload) return null;
  const { data: emp } = await getSB()
    .from("employees")
    .select("id, role, is_active")
    .eq("id", payload.id)
    .maybeSingle();
  if (!emp || !emp.is_active || emp.role !== "ADMIN") return null;
  return emp;
}

// ── Image upload via Supabase Storage (ADMIN only) ────────────────────────
app.post("/api/upload", async (c) => {
  try {
    const admin = await requireAdmin(c.req.header("authorization"));
    if (!admin) return c.json({ error: "Forbidden" }, 403);

    const body = await c.req.parseBody();
    const file = body["file"] as File;
    if (!file || !file.name) return c.json({ error: "No file provided" }, 400);
    if (file.size > MAX_IMAGE_BYTES) return c.json({ error: "Image too large (max 5 MB)" }, 400);

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    if (!["jpg", "jpeg", "png", "webp", "gif"].includes(ext) || !file.type.startsWith("image/")) {
      return c.json({ error: "Invalid file type" }, 400);
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return c.json({ error: "Image upload not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." }, 500);
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const fileName = `products/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error } = await supabase.storage
      .from("gs-images")
      .upload(fileName, arrayBuffer, { contentType: file.type, upsert: false });

    if (error) return c.json({ error: "Upload to Supabase failed: " + error.message }, 500);

    const { data: { publicUrl } } = supabase.storage.from("gs-images").getPublicUrl(fileName);
    return c.json({ url: publicUrl });
  } catch {
    return c.json({ error: "Upload failed" }, 500);
  }
});

// ── Ping (no DB) ──────────────────────────────────────────────────────────
app.get("/api/ping", (c) => c.json({ ok: true, ts: Date.now() }));

// ── Health check ──────────────────────────────────────────────────────────
app.get("/api/health", async (c) => {
  const problems: string[] = [];
  if (!isJwtConfigured()) problems.push("JWT_SECRET missing");
  try {
    const { error } = await getSB().from("employees").select("id", { count: "exact", head: true });
    if (error) problems.push("database: " + error.message);
  } catch (err: any) {
    problems.push("database: " + (err?.message ?? String(err)));
  }
  return c.json({ ok: problems.length === 0, problems }, problems.length ? 500 : 200);
});

// ── tRPC ───────────────────────────────────────────────────────────────────
app.use("/api/trpc/*", async (c) => {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext,
  });
});

app.all("/api/*", (c) => c.json({ error: "Not Found" }, 404));

export default app;
