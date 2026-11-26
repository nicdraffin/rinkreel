import Link from "next/link";
import { DraftReview } from "@/components/feedback";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { fmtDate, fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { one, type Feedback } from "@/lib/types";

type Named = { id: string; first_name: string; last_name: string };

export default async function ReviewPage() {
  await requireUser();
  // Row-level security limits both lists to players this user coaches or administers.
  const supabase = await createClient();
  const [draftsRes, clipsRes, doneRes] = await Promise.all([
    supabase.from("feedback").select("*, players(id, first_name, last_name), clips(title), test_sessions(name)")
      .eq("status", "draft").order("created_at").limit(50),
    supabase.from("clips").select("id, title, created_at, uploaded_by, players(id, first_name, last_name)")
      .eq("status", "ready").eq("approval_status", "approved").order("created_at", { ascending: false }).limit(50),
    supabase.from("feedback").select("clip_id").not("clip_id", "is", null),
  ]);
  const drafts = (draftsRes.data ?? []) as (Feedback & { players: unknown; clips: unknown; test_sessions: unknown })[];
  const hasFeedback = new Set((doneRes.data ?? []).map((f) => f.clip_id));
  const waiting = (clipsRes.data ?? []).filter((c) => !hasFeedback.has(c.id));

  return (
    <>
      <PageHeader title="Feedback review" sub="Families only see feedback you approve. Edit a draft before approving if it isn't quite right." />
      <section className="mb-8">
        <h2 className="h2">Drafts to review ({drafts.length})</h2>
        {drafts.length === 0 ? (
          <Empty>All caught up. Drafts appear here after you choose &quot;Draft feedback from results&quot; on a skill-test session.</Empty>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {drafts.map((f) => {
              const p = one<Named>(f.players);
              const context = one<{ title: string }>(f.clips)?.title ?? one<{ name: string }>(f.test_sessions)?.name;
              return (
                <DraftReview key={f.id} fb={f} heading={
                  <>
                    {p && <Link href={`/players/${p.id}`} className="text-brand hover:underline">{fullName(p)}</Link>}
                    {context && <span className="font-normal text-muted"> · {context}</span>}
                  </>
                } />
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="h2">Clips with no feedback yet ({waiting.length})</h2>
        {waiting.length === 0 ? (
          <Empty>No parent-approved clips are waiting for feedback.</Empty>
        ) : (
          <ul className="card divide-y divide-line">
            {waiting.map((c) => {
              const p = one<Named>(c.players);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link href={`/clips/${c.id}`} className="font-semibold text-brand hover:underline">{c.title}</Link>
                    <div className="sub">{p ? fullName(p) : ""} · {fmtDate(c.created_at)}</div>
                  </div>
                  <Link href={`/clips/${c.id}`} className="btn-ghost px-3 py-1.5">Watch and give feedback</Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
