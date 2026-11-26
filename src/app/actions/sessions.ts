"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, row, run, type ActionState } from "@/lib/action";
import { requireAssociationAdmin, requireSessionStaff, requireTeamStaff } from "@/lib/auth";
import { draftFromResults } from "@/lib/feedback-draft";
import type { Drill, Percentile } from "@/lib/types";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

/** Adds a team's roster to a session. Evaluations get bib numbers so players can be shown anonymously. */
async function addTeamToSession(sessionId: string, teamId: string, withBibs: boolean) {
  const db = createAdminClient();
  const roster = ok(await db.from("team_players").select("player_id, players(last_name)").eq("team_id", teamId)) ?? [];
  const existing = ok(await db.from("session_players").select("player_id, bib").eq("session_id", sessionId)) ?? [];
  const have = new Set(existing.map((e) => e.player_id));
  let nextBib = Math.max(0, ...existing.map((e) => e.bib ?? 0)) + 1;
  const rows = roster
    .filter((r) => !have.has(r.player_id))
    .map((r) => ({ session_id: sessionId, player_id: r.player_id, bib: withBibs ? nextBib++ : null }));
  if (rows.length) ok(await db.from("session_players").insert(rows));
  return rows.length;
}

export async function createSession(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        association_id: z.uuid(),
        team_id: z.preprocess(blankToNull, z.uuid().nullable()).optional(),
        name: z.string().trim().min(2),
        kind: z.enum(["skill_test", "evaluation"]),
        held_on: z.iso.date(),
        drill_weight: z.coerce.number().min(0).max(100).default(50),
      }),
      form,
    );
    let userId: string;
    let associationId = input.association_id;
    if (input.kind === "evaluation" || !input.team_id) {
      userId = (await requireAssociationAdmin(input.association_id)).id;
      if (input.team_id) {
        const { team } = await requireTeamStaff(input.team_id);
        if (team.association_id !== associationId) throw new AppError("That team belongs to another association.");
      }
    } else {
      const { user, team } = await requireTeamStaff(input.team_id);
      userId = user.id;
      associationId = team.association_id;
    }
    const session = row(
      await createAdminClient().from("test_sessions").insert({
        association_id: associationId, team_id: input.team_id ?? null, name: input.name, kind: input.kind,
        held_on: input.held_on, drill_weight: input.drill_weight / 100, created_by: userId,
      }).select("id").single(),
    );
    if (input.team_id) await addTeamToSession(session.id, input.team_id, input.kind === "evaluation");
    redirect(`/sessions/${session.id}`);
  });
}

export async function addTeamPlayers(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { session_id, team_id } = parse(z.object({ session_id: z.uuid(), team_id: z.uuid() }), form);
    const { session } = await requireSessionStaff(session_id);
    const { team } = await requireTeamStaff(team_id);
    if (team.association_id !== session.association_id) throw new AppError("That team belongs to another association.");
    const added = await addTeamToSession(session_id, team_id, session.kind === "evaluation");
    revalidatePath(`/sessions/${session_id}`);
    return { message: `Added ${added} player(s).` };
  });
}

/**
 * Saves the whole results grid in one go. Field names:
 *   r:<playerId>:<drillId>  drill result (blank clears it)
 *   e:<playerId>            the signed-in evaluator's score, 1 to 5
 *   bib:<playerId>          bib number
 */
export async function saveSessionEntries(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const sessionId = z.uuid().parse(form.get("session_id"));
    const { user, session } = await requireSessionStaff(sessionId);
    if (session.status === "closed") throw new AppError("This session is closed. Reopen it to change results.");
    const db = createAdminClient();
    const members = ok(await db.from("session_players").select("player_id").eq("session_id", sessionId)) ?? [];
    const drills = ok(await db.from("drills").select("id, name, unit")) ?? [];
    const playerIds = new Set(members.map((m) => m.player_id));
    const drillById = new Map(drills.map((d) => [d.id, d]));

    const upserts: Record<string, unknown>[] = [];
    const clears: { player_id: string; drill_id: string }[] = [];
    const scores: Record<string, unknown>[] = [];
    const scoreClears: string[] = [];
    const bibs: { player_id: string; bib: number | null }[] = [];

    for (const [key, raw] of form.entries()) {
      const [type, playerId, drillId] = key.split(":");
      if (!["r", "e", "bib"].includes(type) || typeof raw !== "string") continue;
      if (!playerIds.has(playerId)) throw new AppError("A player in the form isn't part of this session.");
      const text = raw.trim().replace(",", ".");
      const value = text === "" ? null : Number(text);
      if (value != null && (!Number.isFinite(value) || value < 0)) throw new AppError(`"${raw}" isn't a valid number.`);

      if (type === "r") {
        const drill = drillById.get(drillId);
        if (!drill) throw new AppError("Unknown drill.");
        if (value == null) clears.push({ player_id: playerId, drill_id: drillId });
        else {
          if (drill.unit === "/10" && (value > 10 || !Number.isInteger(value)))
            throw new AppError(`${drill.name} must be a whole number from 0 to 10.`);
          upserts.push({
            session_id: sessionId, player_id: playerId, drill_id: drillId, value,
            source: "manual", entered_by: user.id, updated_at: new Date().toISOString(),
          });
        }
      } else if (type === "e") {
        if (value == null) scoreClears.push(playerId);
        else {
          if (value < 1 || value > 5) throw new AppError("Evaluator scores run from 1 to 5.");
          scores.push({ session_id: sessionId, player_id: playerId, evaluator_id: user.id, score: value, updated_at: new Date().toISOString() });
        }
      } else {
        if (value != null && !Number.isInteger(value)) throw new AppError("Bib numbers must be whole numbers.");
        bibs.push({ player_id: playerId, bib: value });
      }
    }
    const bibValues = bibs.map((b) => b.bib).filter((b) => b != null);
    if (new Set(bibValues).size !== bibValues.length) throw new AppError("Two players have the same bib number.");

    if (upserts.length) ok(await db.from("drill_results").upsert(upserts, { onConflict: "session_id,player_id,drill_id" }));
    for (const c of clears)
      ok(await db.from("drill_results").delete().eq("session_id", sessionId).eq("player_id", c.player_id).eq("drill_id", c.drill_id));
    if (scores.length) ok(await db.from("evaluator_scores").upsert(scores, { onConflict: "session_id,player_id,evaluator_id" }));
    if (scoreClears.length)
      ok(await db.from("evaluator_scores").delete().eq("session_id", sessionId).eq("evaluator_id", user.id).in("player_id", scoreClears));
    if (bibs.length) {
      // Clear first so swapping two bibs doesn't trip the unique constraint.
      ok(await db.from("session_players").update({ bib: null }).eq("session_id", sessionId));
      for (const b of bibs.filter((x) => x.bib != null))
        ok(await db.from("session_players").update({ bib: b.bib }).eq("session_id", sessionId).eq("player_id", b.player_id));
    }
    revalidatePath(`/sessions/${sessionId}`);
    return { message: "Results saved." };
  });
}

export async function setSessionStatus(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { session_id, status } = parse(z.object({ session_id: z.uuid(), status: z.enum(["open", "closed"]) }), form);
    await requireSessionStaff(session_id);
    ok(await createAdminClient().from("test_sessions").update({ status }).eq("id", session_id));
    revalidatePath(`/sessions/${session_id}`);
    return { message: status === "closed" ? "Session closed. Results are locked." : "Session reopened." };
  });
}

/** Creates a draft feedback note per player from this session's numbers, for a coach to review. */
export async function generateDrafts(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { session_id } = parse(z.object({ session_id: z.uuid() }), form);
    await requireSessionStaff(session_id);
    const db = createAdminClient();
    const drills = (ok(await db.from("drills").select("*")) ?? []) as Drill[];
    const results = ok(await db.from("drill_results").select("player_id, players(first_name)").eq("session_id", session_id)) ?? [];
    const already = ok(await db.from("feedback").select("player_id").eq("session_id", session_id).eq("author_type", "system")) ?? [];
    const skip = new Set(already.map((f) => f.player_id));
    const players = new Map<string, string>();
    for (const r of results) {
      const p = r.players as { first_name?: string } | { first_name?: string }[] | null;
      players.set(r.player_id, (Array.isArray(p) ? p[0]?.first_name : p?.first_name) ?? "the player");
    }

    let created = 0;
    for (const [playerId, firstName] of players) {
      if (skip.has(playerId)) continue;
      const pct = (ok(await db.rpc("player_percentiles", { p_player: playerId })) ?? []) as Percentile[];
      const points = draftFromResults({
        firstName,
        results: pct.flatMap((p) => {
          const d = drills.find((x) => x.id === p.drill_id);
          return d ? [{
            drillName: d.name, unit: d.unit, lowerIsBetter: d.lower_is_better,
            latest: Number(p.latest), previous: p.previous == null ? null : Number(p.previous), percentile: p.percentile,
          }] : [];
        }),
      });
      if (!points.length) continue;
      ok(await db.from("feedback").insert({
        player_id: playerId, session_id, author_type: "system", status: "draft", original_points: points, points,
      }));
      created++;
    }
    revalidatePath("/review");
    return { message: created ? `${created} draft(s) are waiting in Feedback review.` : "No new drafts to create." };
  });
}
