import Link from "next/link";
import { createInvite, createTeam, revokeInvite } from "@/app/actions/associations";
import { ActionForm, CopyButton, Submit } from "@/components/forms";
import { NewSessionForm } from "@/components/session-form";
import { Empty, PageHeader, Pill, Stat } from "@/components/ui";
import { pageGuard, requireAssociationAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { currentSeason, fmtDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export default async function AssociationPage({ params }: { params: Promise<{ aid: string }> }) {
  const { aid } = await params;
  await pageGuard(() => requireAssociationAdmin(aid));
  const supabase = await createClient();
  const [association, teams, players, sessions, invites, admins] = await Promise.all([
    supabase.from("associations").select("*").eq("id", aid).single(),
    supabase.from("teams").select("id, name, level, season, team_players(count)").eq("association_id", aid).order("name"),
    supabase.from("players").select("id, profile_consent_at, ai_training_opt_in").eq("association_id", aid),
    supabase.from("test_sessions").select("id, name, kind, status, held_on, teams(name)").eq("association_id", aid).order("held_on", { ascending: false }),
    supabase.from("invites").select("id, token, email, expires_at").eq("association_id", aid).eq("role", "association_admin").is("accepted_at", null),
    supabase.from("association_admins").select("profiles(full_name, email)").eq("association_id", aid),
  ]);
  const all = players.data ?? [];
  const consented = all.filter((p) => p.profile_consent_at).length;
  const optedIn = all.filter((p) => p.ai_training_opt_in).length;
  const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "–");

  return (
    <>
      <PageHeader title={association.data?.name} sub={association.data?.region} back={{ href: "/dashboard", label: "Home" }} />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Players" value={all.length} note={`${teams.data?.length ?? 0} team(s)`} />
        <Stat label="Parent consent" value={pct(consented, all.length)} note={`${consented} of ${all.length} profiles active`} />
        <Stat label="AI training opt-in" value={pct(optedIn, consented)} note="Of active profiles. Optional, never required." />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Teams</h2>
          {teams.data?.length ? (
            <ul className="mb-4 divide-y divide-line">
              {teams.data.map((t) => (
                <li key={t.id} className="flex items-center justify-between py-2">
                  <Link href={`/teams/${t.id}`} className="font-semibold text-brand hover:underline">{t.name}</Link>
                  <span className="sub">{t.season} · {(t.team_players as { count: number }[])[0]?.count ?? 0} players</span>
                </li>
              ))}
            </ul>
          ) : <div className="mb-4"><Empty>No teams yet. Add your first one below.</Empty></div>}
          <ActionForm action={createTeam} className="grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="association_id" value={aid} />
            <div className="sm:col-span-3">
              <label className="label" htmlFor="team_name">New team name</label>
              <input className="input" id="team_name" name="name" placeholder="e.g. Hawks U13 AA" required />
            </div>
            <div>
              <label className="label" htmlFor="level">Level</label>
              <input className="input" id="level" name="level" placeholder="U13 AA" />
            </div>
            <div>
              <label className="label" htmlFor="season">Season</label>
              <input className="input" id="season" name="season" defaultValue={currentSeason()} required />
            </div>
            <div className="flex items-end"><Submit pendingText="Adding…">Add team</Submit></div>
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="h2">Skill tests and evaluations</h2>
          {sessions.data?.length ? (
            <ul className="mb-4 divide-y divide-line">
              {sessions.data.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <Link href={`/sessions/${s.id}`} className="font-semibold text-brand hover:underline">{s.name}</Link>
                    <div className="sub">{fmtDate(s.held_on)}{(s.teams as { name?: string } | null)?.name ? ` · ${(s.teams as { name?: string }).name}` : ""}</div>
                  </div>
                  <div className="flex gap-1">
                    <Pill tone={s.kind === "evaluation" ? "amber" : "blue"}>{s.kind === "evaluation" ? "Evaluation" : "Skill test"}</Pill>
                    <Pill tone={s.status === "open" ? "green" : "grey"}>{s.status}</Pill>
                  </div>
                </li>
              ))}
            </ul>
          ) : <div className="mb-4"><Empty>No sessions yet.</Empty></div>}
          <NewSessionForm associationId={aid} teams={teams.data ?? []} allowEvaluation />
        </section>

        <section className="card lg:col-span-2">
          <h2 className="h2">Admins</h2>
          <ul className="mb-3 text-sm">
            {(admins.data ?? []).map((a, i) => {
              const p = a.profiles as { full_name?: string; email?: string } | null;
              return <li key={i}>{p?.full_name || "Unnamed"} <span className="text-muted">· {p?.email}</span></li>;
            })}
          </ul>
          {(invites.data ?? []).map((inv) => (
            <div key={inv.id} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <Pill tone="amber">Pending invite</Pill>
              <span>{inv.email ?? "Anyone with the link"} · expires {fmtDate(inv.expires_at)}</span>
              <CopyButton value={`${env.siteUrl()}/invite/${inv.token}`} />
              <ActionForm action={revokeInvite} quiet>
                <input type="hidden" name="invite_id" value={inv.id} />
                <Submit className="btn-danger px-2 py-1 text-xs" pendingText="…">Cancel</Submit>
              </ActionForm>
            </div>
          ))}
          <ActionForm action={createInvite} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="role" value="association_admin" />
            <input type="hidden" name="association_id" value={aid} />
            <div className="min-w-60 flex-1">
              <label className="label" htmlFor="admin_email">Invite another admin (their email)</label>
              <input className="input" id="admin_email" name="email" type="email" required />
            </div>
            <Submit className="btn-ghost" pendingText="Creating…">Create invite link</Submit>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
