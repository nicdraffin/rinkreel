import Link from "next/link";
import { addPlayer, createInvite, importRoster, revokeInvite } from "@/app/actions/associations";
import { ActionForm, CopyButton, Submit } from "@/components/forms";
import { NewSessionForm } from "@/components/session-form";
import { Empty, PageHeader, Pill } from "@/components/ui";
import { pageGuard, requireTeamStaff } from "@/lib/auth";
import { env } from "@/lib/env";
import { fmtDate, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { one, type Player } from "@/lib/types";

type Invite = { id: string; token: string; email: string | null; player_id: string | null; role: string };

export default async function TeamPage({ params }: { params: Promise<{ tid: string }> }) {
  const { tid } = await params;
  const { team, isAdmin } = await pageGuard(() => requireTeamStaff(tid));
  const supabase = await createClient();

  const { data: rosterRows } = await supabase
    .from("team_players").select("jersey_number, players(*)").eq("team_id", tid);
  const roster = (rosterRows ?? [])
    .map((r) => ({ jersey: r.jersey_number as number | null, player: one<Player>(r.players)! }))
    .filter((r) => r.player)
    .sort((a, b) => a.player.last_name.localeCompare(b.player.last_name));
  const playerIds = roster.map((r) => r.player.id);

  const [guardians, invites, coaches, sessions] = await Promise.all([
    supabase.from("guardians").select("player_id, profiles(full_name)").in("player_id", playerIds),
    supabase.from("invites").select("id, token, email, player_id, role").is("accepted_at", null)
      .or(`team_id.eq.${tid}${playerIds.length ? `,player_id.in.(${playerIds.join(",")})` : ""}`),
    supabase.from("team_coaches").select("profiles(full_name, email)").eq("team_id", tid),
    supabase.from("test_sessions").select("id, name, held_on, status").eq("team_id", tid).order("held_on", { ascending: false }),
  ]);
  const guardianNames = new Map<string, string[]>();
  for (const g of guardians.data ?? []) {
    const name = one<{ full_name: string }>(g.profiles)?.full_name || "Parent";
    guardianNames.set(g.player_id, [...(guardianNames.get(g.player_id) ?? []), name]);
  }
  const pending = (invites.data ?? []) as Invite[];
  const link = (token: string) => `${env.siteUrl()}/invite/${token}`;

  return (
    <>
      <PageHeader
        title={team.name}
        sub={[team.level, team.season].filter(Boolean).join(" · ")}
        back={isAdmin ? { href: `/associations/${team.association_id}`, label: "Association" } : { href: "/dashboard", label: "Home" }}
      />

      <section className="card mb-6">
        <h2 className="h2">Roster ({roster.length})</h2>
        {roster.length ? (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>#</th><th>Player</th><th>Born</th><th>Pos</th><th>Profile</th><th>Parent / guardian</th></tr></thead>
              <tbody>
                {roster.map(({ jersey, player }) => {
                  const names = guardianNames.get(player.id);
                  const invite = pending.find((i) => i.player_id === player.id);
                  return (
                    <tr key={player.id}>
                      <td className="text-muted">{jersey ?? "–"}</td>
                      <td><Link href={`/players/${player.id}`} className="font-semibold text-brand hover:underline">{fullName(player)}</Link></td>
                      <td>{player.birth_year}</td>
                      <td>{player.position ?? "–"}</td>
                      <td>{player.profile_consent_at ? <Pill tone="green">Active</Pill> : <Pill tone="amber">Awaiting consent</Pill>}</td>
                      <td>
                        {names ? names.join(", ") : invite ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="sub">Invited{invite.email ? ` (${invite.email})` : ""}</span>
                            <CopyButton value={link(invite.token)} />
                            <ActionForm action={revokeInvite} quiet>
                              <input type="hidden" name="invite_id" value={invite.id} />
                              <Submit className="btn-danger px-2 py-1 text-xs" pendingText="…">Cancel</Submit>
                            </ActionForm>
                          </div>
                        ) : (
                          <ActionForm action={createInvite} quiet>
                            <input type="hidden" name="role" value="guardian" />
                            <input type="hidden" name="player_id" value={player.id} />
                            <input type="hidden" name="team_id" value={tid} />
                            <Submit className="btn-ghost px-2 py-1 text-xs" pendingText="…">Create invite link</Submit>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty>No players yet. Add them one at a time or paste a roster below.</Empty>}
        <p className="sub mt-3">
          Send each family their invite link. Invite emails aren&apos;t sent automatically yet.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Add a player</h2>
          <ActionForm action={addPlayer} className="grid grid-cols-2 gap-3">
            <input type="hidden" name="team_id" value={tid} />
            <div><label className="label" htmlFor="first_name">First name</label><input className="input" id="first_name" name="first_name" required /></div>
            <div><label className="label" htmlFor="last_name">Last name</label><input className="input" id="last_name" name="last_name" required /></div>
            <div><label className="label" htmlFor="birth_year">Birth year</label><input className="input" id="birth_year" name="birth_year" type="number" min={1990} max={2100} required /></div>
            <div><label className="label" htmlFor="jersey_number">Jersey #</label><input className="input" id="jersey_number" name="jersey_number" type="number" min={0} max={99} /></div>
            <div>
              <label className="label" htmlFor="position">Position</label>
              <select className="input" id="position" name="position" defaultValue="">
                <option value="">–</option><option>C</option><option>LW</option><option>RW</option><option>D</option><option>G</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="shoots">Shoots</label>
              <select className="input" id="shoots" name="shoots" defaultValue=""><option value="">–</option><option value="L">Left</option><option value="R">Right</option></select>
            </div>
            <div className="col-span-2"><label className="label" htmlFor="guardian_email">Parent email (optional)</label><input className="input" id="guardian_email" name="guardian_email" type="email" /></div>
            <div className="col-span-2"><Submit pendingText="Adding…">Add player</Submit></div>
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="h2">Import a roster</h2>
          <p className="sub mb-2">
            Paste CSV with a header row. Required: <code>first_name, last_name, birth_year</code>. Optional:{" "}
            <code>position, shoots, jersey, guardian_email</code>.
          </p>
          <ActionForm action={importRoster} className="space-y-3">
            <input type="hidden" name="team_id" value={tid} />
            <textarea className="input h-40 font-mono text-xs" name="csv" aria-label="Roster CSV"
              placeholder={"first_name,last_name,birth_year,position,shoots,jersey,guardian_email\nLiam,Carter,2013,C,L,14,sarah@example.com"} />
            <Submit pendingText="Importing…">Import players</Submit>
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="h2">Skill-test sessions</h2>
          {sessions.data?.length ? (
            <ul className="mb-4 divide-y divide-line">
              {sessions.data.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <Link href={`/sessions/${s.id}`} className="font-semibold text-brand hover:underline">{s.name}</Link>
                  <span className="sub">{fmtDate(s.held_on)} · {s.status}</span>
                </li>
              ))}
            </ul>
          ) : <div className="mb-4"><Empty>No sessions yet.</Empty></div>}
          <NewSessionForm associationId={team.association_id} fixedTeamId={tid} allowEvaluation={isAdmin} />
        </section>

        <section className="card">
          <h2 className="h2">Coaches</h2>
          <ul className="mb-3 text-sm">
            {(coaches.data ?? []).map((c, i) => {
              const p = one<{ full_name: string; email: string }>(c.profiles);
              return <li key={i}>{p?.full_name || "Unnamed"} <span className="text-muted">· {p?.email}</span></li>;
            })}
            {!coaches.data?.length && <li className="text-muted">No coach has joined yet.</li>}
          </ul>
          {pending.filter((i) => i.role === "coach").map((inv) => (
            <div key={inv.id} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <Pill tone="amber">Pending</Pill><span>{inv.email ?? "Anyone with the link"}</span>
              <CopyButton value={link(inv.token)} />
            </div>
          ))}
          {isAdmin ? (
            <ActionForm action={createInvite} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="role" value="coach" />
              <input type="hidden" name="team_id" value={tid} />
              <div className="min-w-48 flex-1">
                <label className="label" htmlFor="coach_email">Coach&apos;s email</label>
                <input className="input" id="coach_email" name="email" type="email" required />
              </div>
              <Submit className="btn-ghost" pendingText="Creating…">Create invite link</Submit>
            </ActionForm>
          ) : <p className="sub">Your association admin invites coaches.</p>}
        </section>
      </div>
    </>
  );
}
