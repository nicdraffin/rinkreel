import { createSession } from "@/app/actions/sessions";
import { ActionForm, Submit } from "@/components/forms";

/** New skill-test session or evaluation. Evaluations are only offered to association admins. */
export function NewSessionForm({
  associationId, teams, fixedTeamId, allowEvaluation,
}: {
  associationId: string;
  teams?: { id: string; name: string }[];
  fixedTeamId?: string;
  allowEvaluation: boolean;
}) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={createSession} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="association_id" value={associationId} />
      {fixedTeamId && <input type="hidden" name="team_id" value={fixedTeamId} />}
      <div className="sm:col-span-2">
        <label className="label" htmlFor="session_name">Name</label>
        <input className="input" id="session_name" name="name" placeholder="e.g. November skill tests" required />
      </div>
      <div>
        <label className="label" htmlFor="held_on">Date</label>
        <input className="input" id="held_on" name="held_on" type="date" defaultValue={today} required />
      </div>
      <div>
        <label className="label" htmlFor="kind">Type</label>
        <select className="input" id="kind" name="kind" defaultValue="skill_test">
          <option value="skill_test">Skill-test session</option>
          {allowEvaluation && <option value="evaluation">Evaluation (tryout)</option>}
        </select>
      </div>
      {!fixedTeamId && teams && (
        <div>
          <label className="label" htmlFor="team_id">Team</label>
          <select className="input" id="team_id" name="team_id" defaultValue="">
            <option value="">No team (add players after)</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}
      {allowEvaluation && (
        <div>
          <label className="label" htmlFor="drill_weight">Drill weighting % (evaluations)</label>
          <input className="input" id="drill_weight" name="drill_weight" type="number" min={0} max={100} step={5} defaultValue={50} />
        </div>
      )}
      <div className="sm:col-span-2"><Submit pendingText="Creating…">Create session</Submit></div>
    </ActionForm>
  );
}
