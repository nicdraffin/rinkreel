import Link from "next/link";
import { redirect } from "next/navigation";
import { DrillChart, PercentileBar } from "@/components/drill-chart";
import { DraftReview, FeedbackCard, WriteFeedbackForm } from "@/components/feedback";
import { Empty, Notice, PageHeader, Pill } from "@/components/ui";
import { pageGuard, requirePlayerAccess } from "@/lib/auth";
import { fmtDate, fmtValue, fullName, POSITIONS } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { one, type Clip, type Drill, type Feedback, type Percentile } from "@/lib/types";

export default async function PlayerPage({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const { player, isGuardian, isStaff } = await pageGuard(() => requirePlayerAccess(pid));
  if (isGuardian && !player.profile_consent_at) redirect(`/players/${pid}/consent`);

  // Everything below is read as the signed-in user, so row-level security decides what comes back.
  const supabase = await createClient();
  const [drillsRes, resultsRes, pctRes, feedbackRes, clipsRes, teamsRes] = await Promise.all([
    supabase.from("drills").select("*").eq("active", true).order("sort"),
    supabase.from("drill_results").select("drill_id, value, test_sessions(held_on, name)").eq("player_id", pid),
    supabase.rpc("player_percentiles", { p_player: pid }),
    supabase.from("feedback").select("*").eq("player_id", pid).neq("status", "rejected").order("created_at", { ascending: false }),
    supabase.from("clips").select("*").eq("player_id", pid).order("created_at", { ascending: false }),
    supabase.from("team_players").select("teams(name, season)").eq("player_id", pid),
  ]);
  const drills = (drillsRes.data ?? []) as Drill[];
  const percentiles = (pctRes.data ?? []) as Percentile[];
  const feedback = (feedbackRes.data ?? []) as Feedback[];
  const clips = (clipsRes.data ?? []) as Clip[];
  const teamNames = (teamsRes.data ?? []).map((t) => one<{ name: string }>(t.teams)?.name).filter(Boolean);

  const history = new Map<string, { date: string; value: number }[]>();
  for (const r of resultsRes.data ?? []) {
    const session = one<{ held_on: string }>(r.test_sessions);
    if (!session) continue;
    history.set(r.drill_id, [...(history.get(r.drill_id) ?? []), { date: session.held_on, value: Number(r.value) }]);
  }
  for (const list of history.values()) list.sort((a, b) => a.date.localeCompare(b.date));

  const reviewerIds = [...new Set(feedback.map((f) => f.reviewed_by).filter(Boolean))] as string[];
  const { data: reviewers } = reviewerIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", reviewerIds)
    : { data: [] };
  const reviewerName = (id: string | null) => reviewers?.find((r) => r.id === id)?.full_name ?? null;

  const first = player.first_name;
  const cohort = percentiles[0]?.cohort_size ?? 0;
  const facts = [
    player.position && POSITIONS[player.position],
    player.shoots && `Shoots ${player.shoots === "L" ? "left" : "right"}`,
    `Born ${player.birth_year}`,
    ...teamNames,
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={fullName(player)} sub={facts.join(" · ")} back={{ href: "/dashboard", label: "Home" }}>
        {player.profile_consent_at && <Link href={`/players/${pid}/upload`} className="btn-primary">Upload a clip</Link>}
        {isGuardian && <Link href={`/players/${pid}/privacy`} className="btn-ghost">Privacy and sharing</Link>}
      </PageHeader>

      {!player.profile_consent_at && (
        <div className="mb-6">
          <Notice tone="amber">
            Waiting for a parent or guardian to give consent. You can record skill-test results, but clips can&apos;t be
            uploaded and nothing is shown to the family until they accept their invite.
          </Notice>
        </div>
      )}

      <section className="mb-6">
        <h2 className="h2">Skill tests</h2>
        <p className="sub -mt-2 mb-3">
          Progress is measured against {first}&apos;s own past results first.
          {cohort >= 5 && ` Comparisons use anonymous numbers from ${cohort} players born in ${player.birth_year}.`}
        </p>
        {history.size === 0 ? (
          <Empty>No skill-test results yet. They appear here after the team&apos;s next test session.</Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {drills.filter((d) => history.has(d.id)).map((d) => {
              const points = history.get(d.id)!;
              const latest = points[points.length - 1].value;
              const prev = points.length > 1 ? points[points.length - 2].value : null;
              const improved = prev == null ? null : d.lower_is_better ? latest < prev : latest > prev;
              const pct = percentiles.find((p) => p.drill_id === d.id)?.percentile;
              return (
                <div key={d.id} className="card">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{d.name}</h3>
                      <div className="text-3xl font-extrabold text-navy">{fmtValue(latest, d.unit)}</div>
                    </div>
                    {prev != null && prev !== latest && (
                      <Pill tone={improved ? "green" : "grey"}>
                        {improved ? "▲ Better" : "▼"} · was {fmtValue(prev, d.unit)}
                      </Pill>
                    )}
                  </div>
                  <div className="mt-2"><DrillChart points={points} lowerIsBetter={d.lower_is_better} unit={d.unit.startsWith("/") ? d.unit : ` ${d.unit}`} /></div>
                  {pct != null ? (
                    <div className="mt-3">
                      <PercentileBar percentile={pct} />
                      <p className="mt-1 text-xs text-muted">Better than {pct}% of {player.birth_year}-born players in the association</p>
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-muted">Age-group comparison appears once at least 5 players have a result.</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {cohort >= 5 && <p className="sub mt-3">No other child&apos;s name, video or individual result is ever shown in a comparison.</p>}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Feedback</h2>
          <div className="space-y-3">
            {feedback.length === 0 && <Empty>{isStaff ? "No feedback yet." : `No feedback yet. ${first}'s coach approves every note before you see it.`}</Empty>}
            {feedback.map((f) =>
              f.status === "approved"
                ? <FeedbackCard key={f.id} fb={f} reviewer={reviewerName(f.reviewed_by)} />
                : <DraftReview key={f.id} fb={f} />,
            )}
          </div>
          {isStaff && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-sm font-semibold">Write feedback</h3>
              <WriteFeedbackForm playerId={pid} />
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="h2">Clips</h2>
          {clips.length === 0 ? (
            <Empty>No clips yet.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {clips.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link href={`/clips/${c.id}`} className="font-semibold text-brand hover:underline">{c.title}</Link>
                    <div className="sub">{c.kind} · {fmtDate(c.created_at)}</div>
                  </div>
                  <div className="flex gap-1">
                    {c.status !== "ready" && <Pill tone={c.status === "errored" ? "red" : "grey"}>{c.status.replace("_", " ")}</Pill>}
                    <Pill tone={c.approval_status === "approved" ? "green" : c.approval_status === "pending" ? "amber" : "red"}>
                      {c.approval_status === "approved" ? "✓ Parent approved" : c.approval_status === "pending" ? "Awaiting parent" : "Hidden by parent"}
                    </Pill>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="sub mt-3">
            {isGuardian
              ? "Coaches only see clips you've approved. Nothing here is public."
              : "You only see clips a parent has approved, plus ones you uploaded."}
          </p>
        </section>
      </div>
    </>
  );
}
