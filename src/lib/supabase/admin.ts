import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role client. It bypasses row-level security, so only use it on the
 * server, and only after checking the caller's permission (see lib/auth.ts).
 */
export function createAdminClient() {
  return createClient(env.supabaseUrl(), env.supabaseSecret(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
