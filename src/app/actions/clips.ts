"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, row, run, type ActionState } from "@/lib/action";
import { getPlayerAccess, requirePlayerAccess, requirePlayerStaff, requireUser } from "@/lib/auth";
import { createDirectUpload, fetchUploadState, mux } from "@/lib/mux";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

export async function createClip(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({
        player_id: z.uuid(),
        title: z.string().trim().min(2).max(120),
        kind: z.enum(["drill", "game", "highlight"]),
        source: z.enum(["phone", "livebarn", "hudl", "other"]),
        drill_id: z.preprocess(blankToNull, z.uuid().nullable()),
      }),
      form,
    );
    const { user, player, isGuardian } = await requirePlayerAccess(input.player_id);
    if (!player.profile_consent_at)
      throw new AppError("A parent or guardian needs to give consent before clips can be uploaded.");
    if (input.kind === "drill" && !input.drill_id) throw new AppError("Choose which drill this clip shows.");
    const clip = row(
      await createAdminClient().from("clips").insert({
        ...input,
        drill_id: input.kind === "drill" ? input.drill_id : null,
        uploaded_by: user.id,
        // A parent uploading their own child's clip has approved it by doing so.
        approval_status: isGuardian ? "approved" : "pending",
        approved_by: isGuardian ? user.id : null,
        approved_at: isGuardian ? new Date().toISOString() : null,
      }).select("id").single(),
    );
    redirect(`/clips/${clip.id}`);
  });
}

/** The uploader, or the player's guardian, may manage a clip's video file. */
async function requireClipOwner(clipId: string) {
  const user = await requireUser();
  const db = createAdminClient();
  const clip = ok(await db.from("clips").select("*").eq("id", clipId).maybeSingle());
  if (!clip) throw new AppError("Clip not found.");
  const access = await getPlayerAccess(user.id, clip.player_id);
  if (clip.uploaded_by !== user.id && !access?.isGuardian) throw new AppError("You can't change this clip.");
  return { user, clip, db };
}

/** Called by the uploader in the browser: returns a one-time Mux upload URL for this clip. */
export async function startUpload(clipId: string): Promise<string> {
  const { clip, db } = await requireClipOwner(z.uuid().parse(clipId));
  if (clip.status !== "waiting_upload") throw new Error("This clip already has a video.");
  const upload = await createDirectUpload(clip.id);
  ok(await db.from("clips").update({ mux_upload_id: upload.id }).eq("id", clip.id));
  return upload.url;
}

/**
 * Checks with Mux and updates the clip's status. The webhook normally does
 * this; polling covers local development, where Mux can't reach the webhook.
 */
export async function refreshClip(clipId: string): Promise<string> {
  const user = await requireUser();
  const db = createAdminClient();
  const clip = ok(await db.from("clips").select("*").eq("id", z.uuid().parse(clipId)).maybeSingle());
  if (!clip) throw new Error("Clip not found.");
  const access = await getPlayerAccess(user.id, clip.player_id);
  if (!access?.isGuardian && !access?.isStaff) throw new Error("Not allowed.");
  if (!clip.mux_upload_id || clip.status === "ready" || clip.status === "errored") return clip.status;
  const state = await fetchUploadState(clip.mux_upload_id);
  if (state.status !== clip.status) {
    ok(await db.from("clips").update(state).eq("id", clip.id));
    revalidatePath(`/clips/${clip.id}`);
  }
  return state.status;
}

export async function deleteClip(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { clip_id } = parse(z.object({ clip_id: z.uuid() }), form);
    const { clip, db } = await requireClipOwner(clip_id);
    if (clip.mux_asset_id) {
      try {
        await mux().video.assets.delete(clip.mux_asset_id);
      } catch (e) {
        console.error("Mux asset delete failed", e);
        throw new AppError("Couldn't delete the video file. Please try again.");
      }
    }
    ok(await db.from("clips").delete().eq("id", clip_id));
    redirect(`/players/${clip.player_id}`);
  });
}

export async function addLabel(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const num = z.preprocess(blankToNull, z.coerce.number().min(0).nullable());
    const input = parse(
      z.object({
        clip_id: z.uuid(), tag_id: z.uuid(), start_seconds: num, end_seconds: num,
        note: z.preprocess(blankToNull, z.string().trim().max(500).nullable()),
      }),
      form,
    );
    const db = createAdminClient();
    const clip = ok(await db.from("clips").select("player_id, approval_status").eq("id", input.clip_id).maybeSingle());
    if (!clip) throw new AppError("Clip not found.");
    const { user } = await requirePlayerStaff(clip.player_id);
    if (clip.approval_status !== "approved") throw new AppError("A parent hasn't approved this clip yet.");
    if (input.start_seconds != null && input.end_seconds != null && input.end_seconds < input.start_seconds)
      throw new AppError("The end time is before the start time.");
    ok(await db.from("clip_labels").insert({ ...input, author_type: "coach", author_id: user.id }));
    revalidatePath(`/clips/${input.clip_id}`);
    return { message: "Tag added." };
  });
}

export async function deleteLabel(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const { label_id } = parse(z.object({ label_id: z.uuid() }), form);
    const db = createAdminClient();
    const label = ok(await db.from("clip_labels").select("clip_id, clips(player_id)").eq("id", label_id).maybeSingle());
    if (!label) throw new AppError("Tag not found.");
    const c = label.clips as { player_id: string } | { player_id: string }[];
    await requirePlayerStaff(Array.isArray(c) ? c[0].player_id : c.player_id);
    ok(await db.from("clip_labels").delete().eq("id", label_id));
    revalidatePath(`/clips/${label.clip_id}`);
    return { message: "Tag removed." };
  });
}
