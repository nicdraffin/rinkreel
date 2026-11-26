"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, run, type ActionState } from "@/lib/action";
import { requireGuardian } from "@/lib/auth";
import { POLICY_VERSION, PROFILE_CONSENT_STATEMENTS } from "@/lib/consent";
import { env } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/tokens";

export async function giveConsent(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const playerId = z.uuid().parse(form.get("player_id"));
    const { user } = await requireGuardian(playerId);
    const allTicked = PROFILE_CONSENT_STATEMENTS.every((_s, i) => form.get(`statement_${i}`) === "on");
    if (!allTicked) throw new AppError("Please tick every statement to give consent.");
    const aiTraining = form.get("ai_training") === "on";
    const db = createAdminClient();
    ok(await db.from("consent_events").insert([
      { player_id: playerId, user_id: user.id, type: "profile", granted: true, policy_version: POLICY_VERSION },
      { player_id: playerId, user_id: user.id, type: "ai_training", granted: aiTraining, policy_version: POLICY_VERSION },
    ]));
    ok(await db.from("players")
      .update({ profile_consent_at: new Date().toISOString(), ai_training_opt_in: aiTraining }).eq("id", playerId));
    redirect(`/players/${playerId}`);
  });
}

export async function setAiTraining(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { player_id, enabled } = parse(z.object({ player_id: z.uuid(), enabled: z.enum(["true", "false"]) }), form);
    const { user } = await requireGuardian(player_id);
    const granted = enabled === "true";
    const db = createAdminClient();
    ok(await db.from("consent_events").insert(
      { player_id, user_id: user.id, type: "ai_training", granted, policy_version: POLICY_VERSION }));
    ok(await db.from("players").update({ ai_training_opt_in: granted }).eq("id", player_id));
    revalidatePath(`/players/${player_id}/privacy`);
    return { message: granted ? "Thanks. AI training is allowed." : "AI training is turned off." };
  });
}

/** Withdrawing hides every clip from staff again and kills all share links. Nothing is deleted. */
export async function withdrawConsent(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { player_id } = parse(z.object({ player_id: z.uuid() }), form);
    const { user } = await requireGuardian(player_id);
    const db = createAdminClient();
    const now = new Date().toISOString();
    ok(await db.from("consent_events").insert([
      { player_id, user_id: user.id, type: "profile", granted: false, policy_version: POLICY_VERSION },
      { player_id, user_id: user.id, type: "ai_training", granted: false, policy_version: POLICY_VERSION },
    ]));
    ok(await db.from("players").update({ profile_consent_at: null, ai_training_opt_in: false }).eq("id", player_id));
    ok(await db.from("clips").update({ approval_status: "pending", approved_by: null, approved_at: null }).eq("player_id", player_id));
    ok(await db.from("share_links").update({ revoked_at: now }).eq("player_id", player_id).is("revoked_at", null));
    redirect(`/players/${player_id}/consent`);
  });
}

export async function createShareLink(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        player_id: z.uuid(),
        label: z.string().trim().min(2, "Say who the link is for"),
        days: z.coerce.number().int().min(1).max(180),
      }),
      form,
    );
    const { user, player } = await requireGuardian(input.player_id);
    if (!player.profile_consent_at) throw new AppError("Give profile consent before sharing.");
    const token = randomToken();
    ok(await createAdminClient().from("share_links").insert({
      player_id: input.player_id, created_by: user.id, token_hash: sha256(token), label: input.label,
      include_clips: form.get("include_clips") === "on",
      include_feedback: form.get("include_feedback") === "on",
      expires_at: new Date(Date.now() + input.days * 86_400_000).toISOString(),
    }));
    revalidatePath(`/players/${input.player_id}/privacy`);
    return { message: `Link created. Copy it now; it won't be shown again:\n${env.siteUrl()}/s/${token}` };
  });
}

export async function revokeShareLink(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { link_id, player_id } = parse(z.object({ link_id: z.uuid(), player_id: z.uuid() }), form);
    await requireGuardian(player_id);
    ok(await createAdminClient().from("share_links")
      .update({ revoked_at: new Date().toISOString() }).eq("id", link_id).eq("player_id", player_id));
    revalidatePath(`/players/${player_id}/privacy`);
    return { message: "Link revoked. It stopped working immediately." };
  });
}

export async function setClipApproval(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { clip_id, decision } = parse(z.object({ clip_id: z.uuid(), decision: z.enum(["approved", "rejected"]) }), form);
    const db = createAdminClient();
    const clip = ok(await db.from("clips").select("player_id").eq("id", clip_id).maybeSingle());
    if (!clip) throw new AppError("Clip not found.");
    const { user, player } = await requireGuardian(clip.player_id);
    if (decision === "approved" && !player.profile_consent_at) throw new AppError("Give profile consent first.");
    ok(await db.from("clips").update({
      approval_status: decision, approved_by: user.id, approved_at: new Date().toISOString(),
    }).eq("id", clip_id));
    revalidatePath("/", "layout");
    return { message: decision === "approved" ? "Clip approved." : "Clip hidden from coaches and share links." };
  });
}
