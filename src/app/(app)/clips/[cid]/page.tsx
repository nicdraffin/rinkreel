import { notFound } from "next/navigation";
import { addLabel, deleteClip, deleteLabel } from "@/app/actions/clips";
import { setClipApproval } from "@/app/actions/players";
import { ClipPlayer, ClipStatusPoller, ClipUploader } from "@/components/clip-video";
import { DraftReview, FeedbackCard, WriteFeedbackForm } from "@/components/feedback";
import { ActionForm, Submit } from "@/components/forms";
import { Empty, Notice, PageHeader, Pill } from "@/components/ui";
import { getPlayerAccess, requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { fmtDate, fullName } from "@/lib/format";
import { playbackTokens } from "@/lib/mux";
import { createClient } from "@/lib/supabase/server";
import { one, type Clip, type Feedback } from "@/lib/types";

const time = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);

export default async function ClipPage({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  const user = await requireUser();
  const supabase = await createClient();
  // Row-level security decides whether this user may see the clip at all.
  const { data } = await supabase.from("clips").select("*, drills(name)").eq("id", cid).maybeSingle();
  if (!data) notFound();
  const clip = data as Clip & { drills: { name: string } | null };
  const access = await getPlayerAccess(user.id, clip.player_id);
  if (!access) notFound();
  const { player, isGuardian, isStaff } = access;
  const canManage = isGuardian || clip.uploaded_by === user.id;
  const approved = clip.approval_status === "approved";

  const [labels, tags, feedbackRes] = await Promise.all([
    supabase.from("clip_labels").select("id, start_seconds, end_seconds, note, label_tags(name, category)").eq("clip_id", cid).order("start_seconds"),
    supabase.from("label_tags").select("id, name, category").order("category").order("name"),
    supabase.from("feedback").select("*").eq("clip_id", cid).neq("status", "rejected").order("created_at", { ascending: false }),
  ]);
  const feedback = (feedbackRes.data ?? []) as Feedback[];
  const categories = [...new Set((tags.data ?? []).map((t) => t.category))];
  const tokens = clip.status === "ready" && clip.mux_playback_id && env.muxConfigured
    ? await playbackTokens(clip.mux_playback_id) : null;

  return (
    <>
      <PageHeader
        title={clip.title}
        sub={`${fullName(player)} · ${clip.drills?.name ?? clip.kind} · ${fmtDate(clip.created_at)}`}
        back={{ href: `/players/${player.id}`, label: player.first_name }}
      >
        <Pill tone={approved ? "green" : clip.approval_status === "pending" ? "amber" : "red"}>
          {approved ? "✓ Parent approved" : clip.approval_status === "pending" ? "Awaiting parent approval" : "Hidden by parent"}
        </Pill>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <section className="card">
            {tokens ? (
              <ClipPlayer playbackId={clip.mux_playback_id!} tokens={tokens} title={clip.title} />
            ) : clip.status === "waiting_upload" && canManage ? (
              env.muxConfigured ? <ClipUploader clipId={cid} /> : <Notice tone="amber">Video isn&apos;t set up yet. Add the Mux keys to <code>.env.local</code>.</Notice>
            ) : clip.status === "errored" ? (
              <Notice tone="amber">This video couldn&apos;t be processed. Delete the clip and upload it again.</Notice>
            ) : clip.status === "waiting_upload" ? (
              <Empty>The video hasn&apos;t been uploaded yet.</Empty>
            ) : (
              <ClipStatusPoller clipId={cid} />
            )}
          </section>

          {isGuardian && (
            <section className="card">
              <h2 className="h2">Your approval</h2>
              <p className="sub mb-3">
                {approved ? "The coach and anyone with a share link that includes clips can see this." : "Only you and the person who uploaded it can see this clip."}
              </p>
              <ActionForm action={setClipApproval} className="flex flex-wrap gap-2">
                <input type="hidden" name="clip_id" value={cid} />
                {approved
                  ? <button name="decision" value="rejected" className="btn-ghost">Hide this clip</button>
                  : <button name="decision" value="approved" className="btn-primary">Approve this clip</button>}
              </ActionForm>
            </section>
          )}

          {canManage && (
            <ActionForm action={deleteClip}>
              <input type="hidden" name="clip_id" value={cid} />
              <Submit className="btn-danger" pendingText="Deleting…">Delete clip permanently</Submit>
            </ActionForm>
          )}
        </div>

        <div className="space-y-6">
          <section className="card">
            <h2 className="h2">Feedback</h2>
            <div className="space-y-3">
              {feedback.length === 0 && <Empty>No feedback on this clip yet.</Empty>}
              {feedback.map((f) => (f.status === "approved" ? <FeedbackCard key={f.id} fb={f} /> : <DraftReview key={f.id} fb={f} />))}
            </div>
            {isStaff && approved && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="mb-2 text-sm font-semibold">Write feedback on this clip</h3>
                <WriteFeedbackForm playerId={player.id} clipId={cid} />
              </div>
            )}
          </section>

          {isStaff && approved && (
            <section className="card">
              <h2 className="h2">Coaching tags</h2>
              <p className="sub -mt-2 mb-3">
                Tag what you see and when. Families don&apos;t see tags; they make feedback faster to write and are what
                the analysis tools will learn from.
              </p>
              {(labels.data ?? []).map((l) => {
                const tag = one<{ name: string }>(l.label_tags);
                return (
                  <div key={l.id} className="mb-2 flex items-start justify-between gap-2 text-sm">
                    <div>
                      <Pill>{tag?.name}</Pill>{" "}
                      <span className="text-muted">{time(l.start_seconds)}{l.end_seconds != null ? `–${time(l.end_seconds)}` : ""}</span>
                      {l.note && <div className="mt-0.5">{l.note}</div>}
                    </div>
                    <ActionForm action={deleteLabel} quiet>
                      <input type="hidden" name="label_id" value={l.id} />
                      <Submit className="btn-ghost px-2 py-0.5 text-xs" pendingText="…">Remove</Submit>
                    </ActionForm>
                  </div>
                );
              })}
              <ActionForm action={addLabel} className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-4">
                <input type="hidden" name="clip_id" value={cid} />
                <div className="col-span-2">
                  <label className="label" htmlFor="tag_id">Tag</label>
                  <select className="input" id="tag_id" name="tag_id" required>
                    {categories.map((cat) => (
                      <optgroup key={cat} label={cat}>
                        {(tags.data ?? []).filter((t) => t.category === cat).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div><label className="label" htmlFor="start_seconds">From (seconds)</label><input className="input" id="start_seconds" name="start_seconds" type="number" min={0} step="0.1" /></div>
                <div><label className="label" htmlFor="end_seconds">To (seconds)</label><input className="input" id="end_seconds" name="end_seconds" type="number" min={0} step="0.1" /></div>
                <div className="col-span-2"><label className="label" htmlFor="note">Note (optional)</label><input className="input" id="note" name="note" maxLength={500} /></div>
                <div className="col-span-2"><Submit className="btn-ghost" pendingText="Adding…">Add tag</Submit></div>
              </ActionForm>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
