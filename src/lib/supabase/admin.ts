import { timingSafeEqual } from "crypto";
import { createClient as createSupabaseAdmin, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "./server";

export function verifyAdminBearer(req: Request): boolean {
  const secret = process.env.ADMIN_API_SECRET?.trim();
  if (!secret) return false;

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  if (!token) return false;

  const expectedBuf = Buffer.from(secret, "utf8");
  const actualBuf = Buffer.from(token, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;

  return timingSafeEqual(expectedBuf, actualBuf);
}

export function getServiceRoleClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authorizeAdminRequest(req: Request): Promise<
  | { ok: true; supabase: SupabaseClient; adminUserId: string; viaBearer: boolean }
  | { ok: false; status: number; error: string }
> {
  // 1. Bearer token auth (for MCP server / automated admin tools)
  if (verifyAdminBearer(req)) {
    const adminClient = getServiceRoleClient();
    if (!adminClient) {
      return {
        ok: false,
        status: 500,
        error: "SUPABASE_SERVICE_ROLE_KEY is required on the server for ADMIN_API_SECRET requests.",
      };
    }

    const { data: adminProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!adminProfile?.id) {
      return {
        ok: false,
        status: 500,
        error: "No admin profile found in profiles table.",
      };
    }

    return {
      ok: true,
      supabase: adminClient,
      adminUserId: adminProfile.id,
      viaBearer: true,
    };
  }

  // 2. Logged-in Admin cookie session fallback (for Admin UI)
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return { ok: false, status: 403, error: "Forbidden — Admin role required" };
  }

  return { ok: true, supabase, adminUserId: user.id, viaBearer: false };
}
