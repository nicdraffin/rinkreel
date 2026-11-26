import Link from "next/link";
import { addTeamPlayers, generateDrafts, saveSessionEntries, setSessionStatus } from "@/app/actions/sessions";
import { ActionForm, Submit } from "@/components/forms";
import { Empty, Notice, PageHeader, Pill } from "@/components/ui";
import { isAssociationAdmin, pageGuard, requireSessionStaff } from "@/lib/auth";
import { fmtDate, fullName } from "@/lib/format";
import { loadSession } from "@/lib/session-data";
import { createClient } from "@/lib/supabase/server";

export default async function SessionPage({
  params, searchParams,
}: { params: Promise<{ sid: string }>; searchParams: Promise<{ names?: string }> }) {
  const { sid } = await params;
  const { user } = await pageGuard(() => requireSessionStaff(sid));
  const { session, drills, entries, evaluatorCount } = await loadSession(sid, user.id);
  const isEval = session.kind === "evaluation";
  const closed = session.status === "closed";
  // Evaluations hide names by default so scoring is done by bib number.
  const showNames = !isEval || (await searchParams).names === "1";
  const isAdmin = await isAssociationAdmin(user.id, session.association_id);
  const supabase = await createClient();
  const { data: teams } = await supabase.from("teams").select("id, name").eq("association_id", session.association_id).order("name");

  const byEntryOrder = [...entries].sort((a, b) =>
    isEval ? (a.bib ?? 999) - (b.bib ?? 999) : a.player.last_name.localeCompare(b.player.last_name));
  const label = (e: (typeof entries)[number]) => (showNames ? fullName(e.player) : `Bib ${e.bib ?? "?"}`);

  return (
    <>
      <PageHeader
        title={session.name}
        sub={`${fmtDate(session.held_on)}${session.teams?.name ? ` · ${session.teams.name}` : ""}`}
        back={session.team_id && !isAdmin
          ? { href: `/teams/${session.team_id}`, label: "Team" }
          : { href: `/associations/${session.association_id}`, label: "Association" }}
      >
        <Pill tone={isEval ? "amber" : "blue"}>{isEval ? "Evaluation" : "Skill test"}</Pill>
        <Pill tone={closed ? "grey" : "green"}>{session.status}</Pill>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-start gap-2">
        <a href={`/sessions/${sid}/export`} className="btn-ghost">Export CSV</a>
        {isEval && (
          <Link href={`/sessions/${sid}${showNames ? "" : "?names=1"}`} className="btn-ghost">
            {showNames ? "Hide names" : "Show names"}
          </Link>
        )}
        <ActionForm action={setSessionStatus}>
          <input type="hidden" name="session_id" value={sid} />
          <input type="hidden" name="status" value={closed ? "open" : "closed"} />
          <Submit className="btn-ghost" pendingText="…">{closed ? "Reopen session" : "Close session"}</Submit>
        </ActionForm>
        <ActionForm action={generateDrafts}>
          <input type="hidden" name="session_id" value={sid} />
          <Submit className="btn-ghost" pendingText="Drafting…">Draft feedback from results</Submit>
        </ActionForm>
      </div>

      <section className="card mb-6">
        <h2 className="h2">Enter results</h2>
        {entries.length === 0 ? (
          <Empty>No players in this session yet. Add a team&apos;s roster below.</Empty>
        ) : (
          <ActionForm action={saveSessionEntries}>
            <input type="hidden" name="session_id" value={sid} />
            <fieldset disabled={closed} className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    {isEval && <th>Bib</th>}
                    <th>Player</th>
                    {drills.map((d) => <th key={d.id}>{d.name} ({d.unit.replace("/", "of ")})</th>)}
                    {isEval && <th>Your score (1–5)</th>}
                  </tr>
                </thead>
                <tbody>
                  {byEntryOrder.map((e) => (
                    <tr key={e.playerId}>
                      {isEval && (
                        <td><input className="input w-16" name={`bib:${e.playerId}`} defaultValue={e.bib ?? ""} inputMode="numeric" aria-label={`Bib for ${label(e)}`} /></td>
                      )}
                      <td className="font-semibold whitespace-nowrap">
                        {showNames ? <Link className="text-brand hover:underline" href={`/players/${e.playerId}`}>{label(e)}</Link> : label(e)}
                      </td>
                      {drills.map((d) => (
                        <td key={d.id}>
                          <input className="input w-24" name={`r:${e.playerId}:${d.id}`} defaultValue={e.results[d.id] ?? ""}
                            inputMode="decimal" aria-label={`${d.name} for ${label(e)}`} />
                        </td>
                      ))}
                      {isEval && (
                        <td><input className="input w-20" name={`e:${e.playerId}`} defaultValue={e.myScore ?? ""} inputMode="decimal" aria-label={`Your score for ${label(e)}`} /></td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </fieldset>
            {!closed && <div className="mt-4"><Submit>Save results</Submit></div>}
          </ActionForm>
        )}
        <p className="sub mt-3">Times in seconds. For the slalom, add 1 second per knocked pylon. Leave a box empty if the player didn&apos;t do the drill.</p>
      </section>

      {isEval && entries.length > 0 && (
        <section className="card mb-6">
          <h2 className="h2">Ranking</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Rank</th><th>Player</th>{drills.map((d) => <th key={d.id}>{d.name}</th>)}<th>Evaluators (avg)</th><th>Combined</th></tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.playerId}>
                    <td className="font-extrabold text-navy">{e.rank ? `#${e.rank}` : "–"}</td>
                    <td className="font-semibold">{label(e)}</td>
                    {drills.map((d) => <td key={d.id}>{e.results[d.id] ?? "–"}</td>)}
                    <td>{e.evaluatorAvg?.toFixed(1) ?? "–"}</td>
                    <td className="font-extrabold text-navy">{e.combined ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub mt-3">
            Combined score = {Math.round(session.drill_weight * 100)}% drill results + {Math.round((1 - session.drill_weight) * 100)}% evaluator
            scores, out of 100. {evaluatorCount} evaluator(s) have scored so far. A player needs at least one drill result and one
            evaluator score to be ranked.
          </p>
        </section>
      )}

      {!closed && (
        <section className="card">
          <h2 className="h2">Add players</h2>
          <ActionForm action={addTeamPlayers} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="session_id" value={sid} />
            <div className="min-w-56">
              <label className="label" htmlFor="team_id">Add a team&apos;s roster</label>
              <select className="input" id="team_id" name="team_id" defaultValue={session.team_id ?? ""} required>
                {(teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <Submit className="btn-ghost" pendingText="Adding…">Add players</Submit>
          </ActionForm>
          <div className="mt-3"><Notice>Players already in the session are skipped, so it&apos;s safe to run this again after a roster change.</Notice></div>
        </section>
      )}
    </>
  );
}
