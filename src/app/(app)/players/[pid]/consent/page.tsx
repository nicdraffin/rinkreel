import { redirect } from "next/navigation";
import { giveConsent } from "@/app/actions/players";
import { ActionForm, Submit } from "@/components/forms";
import { Notice, PageHeader } from "@/components/ui";
import { pageGuard, requireGuardian } from "@/lib/auth";
import { AI_TRAINING_STATEMENT, POLICY_VERSION, PROFILE_CONSENT_STATEMENTS } from "@/lib/consent";
import { fullName } from "@/lib/format";

export default async function ConsentPage({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const { player } = await pageGuard(() => requireGuardian(pid));
  if (player.profile_consent_at) redirect(`/players/${pid}`);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Parent or guardian consent" sub={`For ${fullName(player)}, born ${player.birth_year}`} />
      <ActionForm action={giveConsent} className="card space-y-4">
        <input type="hidden" name="player_id" value={pid} />
        <Notice>You control this profile. Nothing is visible to coaches or anyone else until you give consent, and every clip needs your approval.</Notice>
        {PROFILE_CONSENT_STATEMENTS.map((text, i) => (
          <label key={i} className="flex items-start gap-3 text-sm">
            <input type="checkbox" name={`statement_${i}`} className="mt-1 size-4" required />
            <span>{text}</span>
          </label>
        ))}
        <label className="flex items-start gap-3 border-t border-line pt-4 text-sm">
          <input type="checkbox" name="ai_training" className="mt-1 size-4" />
          <span>{AI_TRAINING_STATEMENT}</span>
        </label>
        <Submit pendingText="Saving…">Give consent</Submit>
        <p className="text-xs text-muted">Consent wording version {POLICY_VERSION}. We record the date and which version you agreed to.</p>
      </ActionForm>
    </div>
  );
}
