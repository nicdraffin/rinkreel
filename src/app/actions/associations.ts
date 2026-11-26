"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, row, run, type ActionState } from "@/lib/action";
import { requireAssociationAdmin, requirePlayerStaff, requireTeamStaff, requireUser } from "@/lib/auth";
import { parseRoster, type RosterRow } from "@/lib/csv";
import { randomToken } from "@/lib/tokens";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optionalText = z.preprocess(blankToNull, z.string().trim().nullable());
const optionalEmail = z.preprocess(blankToNull, z.email().toLowerCase().nullable());

export async function createAssociation(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const user = await requireUser();
    const input = parse(z.object({ name: z.string().trim().min(3), region: optionalText }), form);
    const db = createAdminClient();
    const association = row(
      await db.from("associations").insert({ ...input, created_by: user.id }).select("id").single(),
    );
    ok(await db.from("association_admins").insert({ association_id: association.id, user_id: user.id }));
    redirect(`/associations/${association.id}`);
  });
}

export async function createTeam(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        association_id: z.uuid(),
        name: z.string().trim().min(2),
        level: optionalText,
        season: z.string().trim().regex(/^\d{4}-\d{2}$/, "Use the form 2026-27"),
      }),
      form,
    );
    await requireAssociationAdmin(input.association_id);
    const team = row(await createAdminClient().from("teams").insert(input).select("id").single());
    redirect(`/teams/${team.id}`);
  });
}

/** Adds roster rows to a team, creating a guardian invite for each row with an email. */
async function insertRoster(teamId: string, associationId: string, invitedBy: string, rows: RosterRow[]) {
  const db = createAdminClient();
  for (const entry of rows) {
    const { jersey_number, guardian_email, ...player } = entry;
    const created = row(
      await db.from("players").insert({ ...player, association_id: associationId }).select("id").single(),
    );
    ok(await db.from("team_players").insert({ team_id: teamId, player_id: created.id, jersey_number }));
    if (guardian_email) {
      ok(
        await db.from("invites").insert({
          association_id: associationId, role: "guardian", player_id: created.id,
          email: guardian_email, token: randomToken(), invited_by: invitedBy,
        }),
      );
    }
  }
}

export async function addPlayer(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        team_id: z.uuid(),
        first_name: z.string().trim().min(1),
        last_name: z.string().trim().min(1),
        birth_year: z.coerce.number().int().min(1990).max(2100),
        position: z.preprocess(blankToNull, z.enum(["C", "LW", "RW", "D", "G"]).nullable()),
        shoots: z.preprocess(blankToNull, z.enum(["L", "R"]).nullable()),
        jersey_number: z.preprocess(blankToNull, z.coerce.number().int().min(0).max(99).nullable()),
        guardian_email: optionalEmail,
      }),
      form,
    );
    const { team_id, ...row } = input;
    const { user, team } = await requireTeamStaff(team_id);
    await insertRoster(team_id, team.association_id, user.id, [row]);
    revalidatePath(`/teams/${team_id}`);
    return { message: `${row.first_name} ${row.last_name} added.` };
  });
}

export async function importRoster(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { team_id, csv } = parse(z.object({ team_id: z.uuid(), csv: z.string().min(1, "Paste the roster first") }), form);
    const { user, team } = await requireTeamStaff(team_id);
    const { rows, errors } = parseRoster(csv);
    if (rows.length === 0) throw new AppError(errors.join(" ") || "No players found.");
    if (rows.length > 200) throw new AppError("Import at most 200 players at a time.");
    await insertRoster(team_id, team.association_id, user.id, rows);
    revalidatePath(`/teams/${team_id}`);
    const skipped = errors.length ? `\nSkipped ${errors.length} row(s):\n${errors.join("\n")}` : "";
    return { message: `Imported ${rows.length} player(s).${skipped}` };
  });
}

export async function createInvite(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        role: z.enum(["association_admin", "coach", "guardian"]),
        association_id: z.preprocess(blankToNull, z.uuid().nullable()).optional(),
        team_id: z.preprocess(blankToNull, z.uuid().nullable()).optional(),
        player_id: z.preprocess(blankToNull, z.uuid().nullable()).optional(),
        email: optionalEmail,
      }),
      form,
    );
    const db = createAdminClient();
    const base = { role: input.role, email: input.email, token: randomToken() };

    // The association is always derived from the thing being invited to, never taken from the form.
    if (input.role === "association_admin") {
      if (!input.association_id) throw new AppError("Association is missing.");
      const user = await requireAssociationAdmin(input.association_id);
      ok(await db.from("invites").insert({ ...base, association_id: input.association_id, invited_by: user.id }));
      revalidatePath(`/associations/${input.association_id}`);
    } else if (input.role === "coach") {
      if (!input.team_id) throw new AppError("Team is missing.");
      const { user, team, isAdmin } = await requireTeamStaff(input.team_id);
      if (!isAdmin) throw new AppError("Only an association admin can invite coaches.");
      ok(await db.from("invites").insert({ ...base, association_id: team.association_id, team_id: team.id, invited_by: user.id }));
      revalidatePath(`/teams/${team.id}`);
    } else {
      if (!input.player_id) throw new AppError("Player is missing.");
      const { user, player } = await requirePlayerStaff(input.player_id);
      ok(await db.from("invites").insert({ ...base, association_id: player.association_id, player_id: player.id, invited_by: user.id }));
      if (input.team_id) revalidatePath(`/teams/${input.team_id}`);
    }
    return { message: "Invite link created." };
  });
}

export async function revokeInvite(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { invite_id } = parse(z.object({ invite_id: z.uuid() }), form);
    const db = createAdminClient();
    const invite = ok(await db.from("invites").select("*").eq("id", invite_id).maybeSingle());
    if (!invite) throw new AppError("Invite not found.");
    if (invite.role === "guardian") await requirePlayerStaff(invite.player_id);
    else await requireAssociationAdmin(invite.association_id);
    ok(await db.from("invites").delete().eq("id", invite_id).is("accepted_at", null));
    revalidatePath("/", "layout");
    return { message: "Invite cancelled." };
  });
}
