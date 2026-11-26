// Central place for environment variables, so a missing one fails with a clear message.
function need(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseSecret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

export const env = {
  supabaseConfigured: Boolean(supabaseUrl && supabaseKey),
  supabaseUrl: () => need("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl),
  supabaseKey: () => need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", supabaseKey),
  supabaseSecret: () => need("SUPABASE_SECRET_KEY", supabaseSecret),
  siteUrl: () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  muxConfigured: Boolean(
    process.env.MUX_TOKEN_ID &&
      process.env.MUX_TOKEN_SECRET &&
      process.env.MUX_SIGNING_KEY &&
      process.env.MUX_PRIVATE_KEY,
  ),
};
