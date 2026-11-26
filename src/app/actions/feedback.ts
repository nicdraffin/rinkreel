"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, ok, parse, run, type ActionState } from "@/lib/action";
import { requirePlayerStaff } from "@/lib/auth";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

/** One point per line; leading bullets are stripped. */
function toPoints(text: string) {
  const points = text.split("\n").map((l) => l.replace(/^\s*[•\-*]\s*/, "").trim()).filter(Boolean);
  if (points.length === 0) throw new AppError("Write at least one point.");
  if (points.length > 6) throw new AppError("Keep it to 6 points or fewer.");
  return points;
}

/** A coach writes feedback directly. The coach is the reviewer, so it's approved straight away. */
export async function writeFeedback(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({ player_id: z.uuid(), clip_id: z.preprocess(blankToNull, z.uuid().nullable()), points: z.string() }),
      form,
    );
    const { user } = await requirePlayerStaff(input.player_id);
    const db = createAdminClient();
    if (input.clip_id) {
      const clip = ok(await db.from("clips").select("player_id, approval_status").eq("id", input.clip_id).maybeSingle());
      if (!clip || clip.player_id !== input.player_id) throw new AppError("Clip not found.");
      if (clip.approval_status !== "approved") throw new AppError("A parent hasn't approved this clip yet.");
    }
    const points = toPoints(input.points);
    const now = new Date().toISOString();
    ok(await db.from("feedback").insert({
      player_id: input.player_id, clip_id: input.clip_id, author_type: "coach", author_id: user.id,
      status: "approved", original_points: points, points, reviewed_by: user.id, reviewed_at: now,
    }));
    revalidatePath("/", "layout");
    return { message: "Feedback sent to the family." };
  });
}

/** Approve (with any edits) or reject a draft. Families only ever see approved feedback. */
export async function reviewFeedback(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const input = parse(
      z.object({ feedback_id: z.uuid(), decision: z.enum(["approved", "rejected"]), points: z.string() }),
      form,
    );
    const db = createAdminClient();
    const fb = ok(await db.from("feedback").select("player_id, status").eq("id", input.feedback_id).maybeSingle());
    if (!fb) throw new AppError("Feedback not found.");
    const { user } = await requirePlayerStaff(fb.player_id);
    if (fb.status !== "draft") throw new AppError("This draft has already been reviewed.");
    const update: Record<string, unknown> = {
      status: input.decision, reviewed_by: user.id, reviewed_at: new Date().toISOString(),
    };
    // original_points is left alone, so the edit a coach made can be compared with the draft later.
    if (input.decision === "approved") update.points = toPoints(input.points);
    ok(await db.from("feedback").update(update).eq("id", input.feedback_id));
    revalidatePath("/", "layout");
    return { message: input.decision === "approved" ? "Approved. The family can see it now." : "Draft rejected. Nothing was sent." };
  });
}
