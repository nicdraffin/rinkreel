import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { Logo } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ count: admins }, { count: coaching }] = await Promise.all([
    supabase.from("association_admins").select("*", { count: "exact", head: true }).eq("user_id", user.id),
    supabase.from("team_coaches").select("*", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  const isStaff = Boolean((admins ?? 0) + (coaching ?? 0));

  return (
    <>
      <header className="sticky top-0 z-10 bg-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/dashboard"><Logo /></Link>
          <nav className="flex gap-1 text-sm font-semibold text-slate-300">
            <Link href="/dashboard" className="rounded-lg px-3 py-1.5 hover:bg-white/10 hover:text-white">Home</Link>
            {isStaff && (
              <Link href="/review" className="rounded-lg px-3 py-1.5 hover:bg-white/10 hover:text-white">Feedback review</Link>
            )}
          </nav>
          <form action={signOut} className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-slate-300 sm:inline">{user.user_metadata?.full_name || user.email}</span>
            <button className="cursor-pointer rounded-lg border border-white/20 px-3 py-1.5 font-semibold hover:bg-white/10">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16">{children}</main>
    </>
  );
}
