import { redirect } from "next/navigation";
import { createClip } from "@/app/actions/clips";
import { ActionForm, Submit } from "@/components/forms";
import { Notice, PageHeader } from "@/components/ui";
import { pageGuard, requirePlayerAccess } from "@/lib/auth";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { Drill } from "@/lib/types";

export default async function UploadPage({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const { player, isGuardian } = await pageGuard(() => requirePlayerAccess(pid));
  if (!player.profile_consent_at) redirect(`/players/${pid}`);
  const supabase = await createClient();
  const { data } = await supabase.from("drills").select("*").eq("active", true).order("sort");
  const drills = (data ?? []) as Drill[];

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Upload a clip" sub={`For ${player.first_name} ${player.last_name}`} back={{ href: `/players/${pid}`, label: player.first_name }} />
      {!env.muxConfigured && (
        <div className="mb-4"><Notice tone="amber">Video isn&apos;t set up yet. Add the Mux keys to <code>.env.local</code> (see README.md).</Notice></div>
      )}
      <ActionForm action={createClip} className="card space-y-4">
        <input type="hidden" name="player_id" value={pid} />
        <div>
          <label className="label" htmlFor="title">Title</label>
          <input className="input" id="title" name="title" placeholder="e.g. Crossover circuit, November test" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="kind">What is it?</label>
            <select className="input" id="kind" name="kind" defaultValue="drill">
              <option value="drill">Skill-test drill</option>
              <option value="highlight">Highlight</option>
              <option value="game">Game footage</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="source">Filmed with</label>
            <select className="input" id="source" name="source" defaultValue="phone">
              <option value="phone">Phone</option>
              <option value="livebarn">LiveBarn download</option>
              <option value="hudl">Hudl download</option>
              <option value="other">Something else</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="drill_id">Drill (for skill-test clips)</label>
          <select className="input" id="drill_id" name="drill_id" defaultValue="">
            <option value="">Not a drill clip</option>
            {drills.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <Notice>
          For drill clips, frame the shot so only {player.first_name} is in it. For game footage, other players will be
          visible, so only share it with people who should see it.{" "}
          {isGuardian ? "Clips you upload are visible to the coach straight away." : "A parent must approve this clip before anyone else can see it."}
        </Notice>
        <Submit pendingText="Creating…">Continue to upload</Submit>
      </ActionForm>
    </div>
  );
}
