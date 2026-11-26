import { createAssociation } from "@/app/actions/associations";
import { ActionForm, Submit } from "@/components/forms";
import { PageHeader } from "@/components/ui";

export default function NewAssociation() {
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Register an association" sub="You'll be its first admin. Next you'll add teams and invite coaches." back={{ href: "/dashboard", label: "Home" }} />
      <ActionForm action={createAssociation} className="card space-y-4">
        <div>
          <label className="label" htmlFor="name">Association name</label>
          <input className="input" id="name" name="name" placeholder="e.g. Lethbridge Minor Hockey Association" required />
        </div>
        <div>
          <label className="label" htmlFor="region">Region</label>
          <input className="input" id="region" name="region" placeholder="e.g. Alberta" />
        </div>
        <Submit pendingText="Creating…">Create association</Submit>
      </ActionForm>
    </div>
  );
}
