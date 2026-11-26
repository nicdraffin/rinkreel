import { reviewFeedback, writeFeedback } from "@/app/actions/feedback";
import { ActionForm, Submit } from "@/components/forms";
import { Pill } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { Feedback } from "@/lib/types";

const AUTHOR = { coach: "Written by coach", system: "Drafted from test results", ai: "Drafted by AI" };

/** Approved feedback as families see it. */
export function FeedbackCard({ fb, reviewer }: { fb: Feedback; reviewer?: string | null }) {
  return (
    <div className="rounded-xl border border-green-200 bg-green-50/60 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm">Coach-approved feedback</strong>
        <Pill tone="green">✓ Approved{reviewer ? ` by ${reviewer}` : ""}</Pill>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">{fb.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
      <p className="mt-2 text-xs text-muted">
        {AUTHOR[fb.author_type]}{fb.reviewed_at ? ` · ${fmtDate(fb.reviewed_at)}` : ""}
      </p>
    </div>
  );
}

/** A draft in the coach's review queue: edit, then approve or reject. */
export function DraftReview({ fb, heading }: { fb: Feedback; heading?: React.ReactNode }) {
  return (
    <ActionForm action={reviewFeedback} className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
      <input type="hidden" name="feedback_id" value={fb.id} />
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold">{heading ?? "Draft"}</div>
        <Pill tone="amber">{AUTHOR[fb.author_type]} · needs review</Pill>
      </div>
      <textarea className="input h-28" name="points" defaultValue={fb.points.map((p) => `• ${p}`).join("\n")} aria-label="Feedback points, one per line" />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="submit" name="decision" value="rejected" className="btn-ghost">Reject</button>
        <button type="submit" name="decision" value="approved" className="btn-primary">Approve and send to family</button>
      </div>
    </ActionForm>
  );
}

export function WriteFeedbackForm({ playerId, clipId }: { playerId: string; clipId?: string }) {
  return (
    <ActionForm action={writeFeedback} className="space-y-3">
      <input type="hidden" name="player_id" value={playerId} />
      <input type="hidden" name="clip_id" value={clipId ?? ""} />
      <textarea className="input h-24" name="points" placeholder={"One point per line, e.g.\nStay lower through the right-hand turn"} aria-label="Feedback points, one per line" required />
      <Submit pendingText="Sending…">Send feedback to family</Submit>
    </ActionForm>
  );
}
