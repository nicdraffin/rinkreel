import type { Metadata } from "next";
import { ClipPlayer } from "@/components/clip-video";
import { PercentileBar } from "@/components/drill-chart";
import { FeedbackCard } from "@/components/feedback";
import { Logo, Notice } from "@/components/ui";
import { env } from "@/lib/env";
import { fmtDate, fmtValue, fullName, POSITIONS } from "@/lib/format";
import { playbackTokens } from "@/lib/mux";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/tokens";
import type { Clip, Drill, Feedback, Percentile, Player } from "@/lib/types";

// Private pages: keep them out of search engines and don't leak the URL to other sites.
export const metadata: Metadata = { title: "Shared player profile · RinkReel", robots: { index: false, follow: false }, referrer: "no-referrer" };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 text-navy"><Logo className="text-2xl" /></div>
      {children}
    </main>
  );
}

/**
 * Public view of one player, reached through a link a guardian created.
 * There is no signed-in user here, so this page uses the service role and
 * must only ever load what the link allows.
 */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = createAdminClient();
  const { data: link } = await db.from("share_links").select("*").eq("token_hash", sha256(token)).maybeSingle();
  const { data: player } = link
    ? await db.from("players").select("*").eq("id", link.player_id).maybeSingle()
    : { data: null };
  const valid = link && player?.profile_consent_at && !link.revoked_at && new Date(link.expires_at) > new Date();
  if (!valid) {
    return (
      <Shell>
        <div className="card">
          <h1 className="h1">This link isn&apos;t available</h1>
          <p className="sub mt-2">It may have expired or been turned off by the family. Ask them for a new one.</p>
        </div>
      </Shell>
    );
  }
  const p = player as Player;
  await db.rpc("record_share_view", { p_link: link.id });

  const [drillsRes, pctRes, clipsRes, feedbackRes] = await Promise.all([
    db.from("drills").select("*").order("sort"),
    db.rpc("player_percentiles", { p_player: p.id }),
    link.include_clips
      ? db.from("clips").select("*").eq("player_id", p.id).eq("approval_status", "approved").eq("status", "ready").order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
    link.include_feedback
      ? db.from("feedback").select("*").eq("player_id", p.id).eq("status", "approved").order("created_at", { ascending: false }).limit(10)
      : Promise.resolve({ data: [] }),
  ]);
  const drills = (drillsRes.data ?? []) as Drill[];
  const percentiles = (pctRes.data ?? []) as Percentile[];
  const clips = env.muxConfigured
    ? await Promise.all(((clipsRes.data ?? []) as Clip[]).map(async (c) => ({ clip: c, tokens: await playbackTokens(c.mux_playback_id!, "1h") })))
    : [];

  return (
    <Shell>
      <h1 className="h1">{fullName(p)}</h1>
      <p className="sub mt-1 mb-4">
        {[p.position && POSITIONS[p.position], p.shoots && `Shoots ${p.shoots === "L" ? "left" : "right"}`, `Born ${p.birth_year}`].filter(Boolean).join(" · ")}
      </p>
      <div className="mb-6">
        <Notice>Shared privately by {p.first_name}&apos;s family. Please don&apos;t forward it. This link expires {fmtDate(link.expires_at)}.</Notice>
      </div>

      <section className="card mb-6">
        <h2 className="h2">Latest skill-test results</h2>
        {percentiles.length === 0 ? <p className="sub">No results yet.</p> : (
          <div className="space-y-4">
            {percentiles.map((r) => {
              const d = drills.find((x) => x.id === r.drill_id);
              if (!d) return null;
              return (
                <div key={r.drill_id} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr]">
                  <div>
                    <div className="font-semibold">{d.name}</div>
                    <div className="sub">
                      {fmtValue(Number(r.latest), d.unit)}
                      {r.previous != null && ` · previously ${fmtValue(Number(r.previous), d.unit)}`}
                    </div>
                  </div>
                  {r.percentile != null && (
                    <div>
                      <PercentileBar percentile={r.percentile} />
                      <div className="mt-1 text-xs text-muted">Better than {r.percentile}% of {p.birth_year}-born players in the association</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {clips.length > 0 && (
        <section className="mb-6">
          <h2 className="h2">Clips</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {clips.map(({ clip, tokens }) => (
              <div key={clip.id} className="card p-3">
                <ClipPlayer playbackId={clip.mux_playback_id!} tokens={tokens} title={clip.title} />
                <div className="mt-2 text-sm font-semibold">{clip.title}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {((feedbackRes.data ?? []) as Feedback[]).length > 0 && (
        <section>
          <h2 className="h2">Coach feedback</h2>
          <div className="space-y-3">
            {((feedbackRes.data ?? []) as Feedback[]).map((f) => <FeedbackCard key={f.id} fb={f} />)}
          </div>
        </section>
      )}
    </Shell>
  );
}
