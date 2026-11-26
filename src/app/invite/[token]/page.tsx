import Link from "next/link";
import { acceptInvite } from "@/app/actions/auth";
import { ActionForm, Submit } from "@/components/forms";
import { Logo, Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data: invite } = await createAdminClient()
    .from("invites")
    .select("role, email, accepted_at, expires_at, associations(name), teams(name), players(first_name, last_name)")
    .eq("token", token)
    .maybeSingle();
  const user = await getUser();

  // Supabase returns to-one joins as objects at runtime; the untyped client can't know that.
  const one = <T,>(v: unknown) => (Array.isArray(v) ? v[0] : v) as T | null;
  const association = one<{ name: string }>(invite?.associations);
  const team = one<{ name: string }>(invite?.teams);
  const player = one<{ first_name: string; last_name: string }>(invite?.players);
  const usable = invite && !invite.accepted_at && new Date(invite.expires_at) > new Date();
  const next = encodeURIComponent(`/invite/${token}`);

  let what = "";
  if (invite?.role === "guardian" && player)
    // Last initial only: the link may be opened by someone it wasn't meant for.
    what = `manage ${player.first_name} ${player.last_name.slice(0, 1)}.'s player profile as their parent or guardian`;
  else if (invite?.role === "coach") what = `coach ${team?.name ?? "a team"}`;
  else if (invite) what = "help run the association as an admin";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center text-navy"><Logo className="text-3xl" /></div>
      <div className="card space-y-4">
        {!usable ? (
          <>
            <h1 className="h1">This invite can&apos;t be used</h1>
            <p className="sub">It may have expired or already been accepted. Ask whoever sent it for a new link.</p>
            <Link href="/" className="btn-ghost">Go to RinkReel</Link>
          </>
        ) : (
          <>
            <h1 className="h1">You&apos;re invited</h1>
            <p>
              <strong>{association?.name}</strong> has invited you to {what}.
            </p>
            {invite.role === "guardian" && (
              <Notice>Nothing about your child is shown to anyone until you give consent on the next step.</Notice>
            )}
            {user ? (
              <ActionForm action={acceptInvite}>
                <input type="hidden" name="token" value={token} />
                <p className="sub mb-3">Signed in as {user.email}.</p>
                <Submit className="btn-primary w-full" pendingText="Accepting…">Accept invite</Submit>
              </ActionForm>
            ) : (
              <div className="flex gap-2">
                <Link href={`/signup?next=${next}`} className="btn-primary flex-1">Create account</Link>
                <Link href={`/login?next=${next}`} className="btn-ghost flex-1">Sign in</Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
