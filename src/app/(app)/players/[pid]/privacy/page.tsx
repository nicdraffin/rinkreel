import Link from "next/link";
import { redirect } from "next/navigation";
import { createShareLink, revokeShareLink, setAiTraining, setClipApproval, withdrawConsent } from "@/app/actions/players";
import { ActionForm, Submit } from "@/components/forms";
import { Empty, PageHeader, Pill } from "@/components/ui";
import { pageGuard, requireGuardian } from "@/lib/auth";
import { fmtDate, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export default async function PrivacyPage({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const { player } = await pageGuard(() => requireGuardian(pid));
  if (!player.profile_consent_at) redirect(`/players/${pid}/consent`);
  const supabase = await createClient();
  const [links, pending] = await Promise.all([
    supabase.from("share_links").select("*").eq("player_id", pid).is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
    supabase.from("clips").select("id, title, created_at").eq("player_id", pid).eq("approval_status", "pending"),
  ]);
  const first = player.first_name;

  return (
    <>
      <PageHeader title="Privacy and sharing" sub={fullName(player)} back={{ href: `/players/${pid}`, label: first }} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Clips waiting for your approval</h2>
          {pending.data?.length ? (
            <ul className="divide-y divide-line">
              {pending.data.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link href={`/clips/${c.id}`} className="font-semibold text-brand hover:underline">{c.title}</Link>
                    <div className="sub">Uploaded {fmtDate(c.created_at)}</div>
                  </div>
                  <ActionForm action={setClipApproval} quiet className="flex gap-2">
                    <input type="hidden" name="clip_id" value={c.id} />
                    <button name="decision" value="rejected" className="btn-ghost px-3 py-1.5">Hide</button>
                    <button name="decision" value="approved" className="btn-primary px-3 py-1.5">Approve</button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing waiting. Clips a coach uploads show up here first.</Empty>}
        </section>

        <section className="card">
          <h2 className="h2">Help improve RinkReel&apos;s video analysis</h2>
          <p className="sub mb-3">
            Optional. Lets us use {first}&apos;s clips to build our analysis tools. Saying no changes nothing else.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={player.ai_training_opt_in ? "green" : "grey"}>{player.ai_training_opt_in ? "Allowed" : "Not allowed"}</Pill>
            <ActionForm action={setAiTraining}>
              <input type="hidden" name="player_id" value={pid} />
              <input type="hidden" name="enabled" value={String(!player.ai_training_opt_in)} />
              <Submit className="btn-ghost" pendingText="…">{player.ai_training_opt_in ? "Turn off" : "Allow"}</Submit>
            </ActionForm>
          </div>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="h2">Private share links</h2>
          <p className="sub mb-3">
            Send a link to a camp evaluator or another coach. They see {first}&apos;s results without an account, can&apos;t
            contact {first}, and the link stops working when it expires or you revoke it.
          </p>
          {links.data?.length ? (
            <ul className="mb-4 divide-y divide-line">
              {links.data.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <strong>{l.label}</strong>
                    <div className="sub">
                      Expires {fmtDate(l.expires_at)} · viewed {l.view_count} time{l.view_count === 1 ? "" : "s"}
                      {l.include_clips ? " · clips" : ""}{l.include_feedback ? " · feedback" : ""}
                    </div>
                  </div>
                  <ActionForm action={revokeShareLink} quiet>
                    <input type="hidden" name="link_id" value={l.id} />
                    <input type="hidden" name="player_id" value={pid} />
                    <Submit className="btn-danger px-3 py-1.5" pendingText="…">Revoke</Submit>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : <div className="mb-4"><Empty>No active links.</Empty></div>}
          <ActionForm action={createShareLink} className="grid gap-3 sm:grid-cols-2 [&_[role=status]]:sm:col-span-2 [&_[role=status]]:break-all">
            <input type="hidden" name="player_id" value={pid} />
            <div>
              <label className="label" htmlFor="label">Who is it for?</label>
              <input className="input" id="label" name="label" placeholder="e.g. Spring camp evaluator" required />
            </div>
            <div>
              <label className="label" htmlFor="days">Expires after</label>
              <select className="input" id="days" name="days" defaultValue="30">
                <option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="include_clips" defaultChecked className="size-4" /> Include approved clips</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="include_feedback" className="size-4" /> Include coach feedback</label>
            <div className="sm:col-span-2"><Submit className="btn-primary" pendingText="Creating…">Create link</Submit></div>
          </ActionForm>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="h2">Your data</h2>
          <div className="flex flex-wrap items-start gap-3">
            <a href={`/players/${pid}/export`} className="btn-ghost">Download {first}&apos;s data</a>
            <ActionForm action={withdrawConsent}>
              <input type="hidden" name="player_id" value={pid} />
              <Submit className="btn-danger" pendingText="…">Withdraw consent</Submit>
            </ActionForm>
          </div>
          <p className="sub mt-3">
            Withdrawing consent hides every clip from coaches and cancels all share links straight away. To have the
            profile and clips deleted permanently, contact your association admin.
          </p>
        </section>
      </div>
    </>
  );
}
