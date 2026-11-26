import { createAdminClient } from "@/lib/supabase/admin";
import { ok } from "@/lib/action";
import { rankEvaluation, type EvalRow } from "@/lib/scoring";
import { one, type Drill, type Player } from "@/lib/types";

export type SessionEntry = EvalRow & { player: Player; bib: number | null; myScore: number | null };

/**
 * Everything the session page and the CSV export need. Uses the service role,
 * so callers must run requireSessionStaff() first.
 */
export async function loadSession(sessionId: string, userId: string) {
  const db = createAdminClient();
  const [session, drills, members, results, scores] = await Promise.all([
    db.from("test_sessions").select("*, teams(name)").eq("id", sessionId).single(),
    db.from("drills").select("*").eq("active", true).order("sort"),
    db.from("session_players").select("bib, players(*)").eq("session_id", sessionId),
    db.from("drill_results").select("player_id, drill_id, value").eq("session_id", sessionId),
    db.from("evaluator_scores").select("player_id, evaluator_id, score").eq("session_id", sessionId),
  ]);
  const s = ok(session);
  const drillList = ok(drills) as Drill[];

  const inputs = (ok(members) ?? []).map((m) => {
    const player = one<Player>(m.players)!;
    const mine = (scores.data ?? []).filter((x) => x.player_id === player.id);
    return {
      player,
      bib: m.bib as number | null,
      playerId: player.id,
      results: Object.fromEntries(
        (results.data ?? []).filter((r) => r.player_id === player.id).map((r) => [r.drill_id, Number(r.value)]),
      ),
      evaluatorScores: mine.map((x) => Number(x.score)),
      myScore: mine.find((x) => x.evaluator_id === userId)?.score ?? null,
    };
  });

  const ranked = rankEvaluation(inputs, drillList, Number(s.drill_weight));
  const byId = new Map(inputs.map((i) => [i.playerId, i]));
  const entries: SessionEntry[] = ranked.map((r) => ({ ...byId.get(r.playerId)!, ...r }));
  const evaluatorCount = new Set((scores.data ?? []).map((x) => x.evaluator_id)).size;
  return { session: s, drills: drillList, entries, evaluatorCount };
}
