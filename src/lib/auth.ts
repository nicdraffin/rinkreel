import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError } from "@/lib/action";
import type { Player } from "@/lib/types";

export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

// ---- Permission checks -----------------------------------------------------
// Server actions call these before writing with the service-role client.
// They read with the service role too, so the answer never depends on what the
// caller happens to be allowed to see.

export async function isAssociationAdmin(userId: string, associationId: string) {
  const { data } = await createAdminClient()
    .from("association_admins")
    .select("user_id")
    .eq("association_id", associationId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

export async function requireAssociationAdmin(associationId: string) {
  const user = await requireUser();
  if (!(await isAssociationAdmin(user.id, associationId)))
    throw new AppError("Only an association admin can do that.");
  return user;
}

/** Coach of the team, or admin of its association. */
export async function requireTeamStaff(teamId: string) {
  const user = await requireUser();
  const db = createAdminClient();
  const { data: team } = await db.from("teams").select("*").eq("id", teamId).maybeSingle();
  if (!team) throw new AppError("Team not found.");
  const { data: coach } = await db
    .from("team_coaches").select("user_id").eq("team_id", teamId).eq("user_id", user.id).maybeSingle();
  const admin = await isAssociationAdmin(user.id, team.association_id);
  if (!coach && !admin) throw new AppError("You don't have access to that team.");
  return { user, team, isAdmin: admin };
}

export type PlayerAccess = { player: Player; isGuardian: boolean; isStaff: boolean };

export async function getPlayerAccess(userId: string, playerId: string): Promise<PlayerAccess | null> {
  const db = createAdminClient();
  const { data: player } = await db.from("players").select("*").eq("id", playerId).maybeSingle();
  if (!player) return null;
  const [{ data: guardian }, { data: teams }, admin] = await Promise.all([
    db.from("guardians").select("user_id").eq("player_id", playerId).eq("user_id", userId).maybeSingle(),
    db.from("team_players").select("team_id").eq("player_id", playerId),
    isAssociationAdmin(userId, player.association_id),
  ]);
  let coach = false;
  const teamIds = (teams ?? []).map((t) => t.team_id);
  if (teamIds.length) {
    const { data } = await db
      .from("team_coaches").select("team_id").eq("user_id", userId).in("team_id", teamIds).limit(1);
    coach = Boolean(data?.length);
  }
  return { player: player as Player, isGuardian: Boolean(guardian), isStaff: coach || admin };
}

export async function requireGuardian(playerId: string) {
  const user = await requireUser();
  const access = await getPlayerAccess(user.id, playerId);
  if (!access?.isGuardian) throw new AppError("Only the player's parent or guardian can do that.");
  return { user, ...access };
}

export async function requirePlayerStaff(playerId: string) {
  const user = await requireUser();
  const access = await getPlayerAccess(user.id, playerId);
  if (!access?.isStaff) throw new AppError("Only the player's coach or association can do that.");
  return { user, ...access };
}

export async function requirePlayerAccess(playerId: string) {
  const user = await requireUser();
  const access = await getPlayerAccess(user.id, playerId);
  if (!access || (!access.isGuardian && !access.isStaff))
    throw new AppError("You don't have access to that player.");
  return { user, ...access };
}

/** Admin of the session's association, or coach of the session's team. */
export async function requireSessionStaff(sessionId: string) {
  const user = await requireUser();
  const db = createAdminClient();
  const { data: session } = await db.from("test_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (!session) throw new AppError("Session not found.");
  let allowed = await isAssociationAdmin(user.id, session.association_id);
  if (!allowed && session.team_id) {
    const { data } = await db
      .from("team_coaches").select("user_id").eq("team_id", session.team_id).eq("user_id", user.id).maybeSingle();
    allowed = Boolean(data);
  }
  if (!allowed) throw new AppError("You don't have access to that session.");
  return { user, session };
}

/** For pages: turns a failed permission check into a 404 instead of an error screen. */
export async function pageGuard<T>(check: () => Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
}
