import { AppError } from "@/lib/action";
import { requireGuardian } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

// A guardian's copy of everything held about their child, as JSON.
export async function GET(_req: Request, ctx: { params: Promise<{ pid: string }> }) {
  const { pid } = await ctx.params;
  let player;
  try {
    player = (await requireGuardian(pid)).player;
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found", { status: 404 });
    throw e;
  }
  const db = createAdminClient();
  const [teams, results, clips, feedback, consent, links] = await Promise.all([
    db.from("team_players").select("jersey_number, teams(name, level, season)").eq("player_id", pid),
    db.from("drill_results").select("value, source, created_at, drills(name, unit), test_sessions(name, held_on)").eq("player_id", pid),
    db.from("clips").select("id, title, kind, source, status, approval_status, duration_seconds, created_at").eq("player_id", pid),
    // Only what the family is allowed to see: drafts and rejected notes stay with the coach.
    db.from("feedback").select("points, author_type, reviewed_at, clip_id").eq("player_id", pid).eq("status", "approved"),
    db.from("consent_events").select("type, granted, policy_version, created_at").eq("player_id", pid).order("created_at"),
    db.from("share_links").select("label, expires_at, revoked_at, view_count, created_at").eq("player_id", pid),
  ]);
  const body = {
    exported_at: new Date().toISOString(),
    player,
    teams: teams.data, skill_test_results: results.data, clips: clips.data,
    feedback: feedback.data, consent_history: consent.data, share_links: links.data,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="rinkreel-${player.first_name.toLowerCase()}-${player.last_name.toLowerCase()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
