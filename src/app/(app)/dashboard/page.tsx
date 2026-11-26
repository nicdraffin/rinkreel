import Link from "next/link";
import { Empty, PageHeader, Pill } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { one, type Player } from "@/lib/types";

export default async function Dashboard() {
  const user = await requireUser();
  const supabase = await createClient();
  const [admin, coach, guardian] = await Promise.all([
    supabase.from("association_admins").select("associations(id, name, region)").eq("user_id", user.id),
    supabase.from("team_coaches").select("teams(id, name, level, season)").eq("user_id", user.id),
    supabase.from("guardians").select("players(*)").eq("user_id", user.id),
  ]);
  const associations = (admin.data ?? []).map((r) => one<{ id: string; name: string; region: string | null }>(r.associations)!).filter(Boolean);
  const teams = (coach.data ?? []).map((r) => one<{ id: string; name: string; level: string | null; season: string }>(r.teams)!).filter(Boolean);
  const players = (guardian.data ?? []).map((r) => one<Player>(r.players)!).filter(Boolean);
  const nothing = !associations.length && !teams.length && !players.length;

  return (
    <>
      <PageHeader title="Home" sub="Everything you have access to on RinkReel." />
      {nothing && (
        <div className="card space-y-3">
          <h2 className="h2 mb-0">You&apos;re not connected to a team yet</h2>
          <p className="sub">
            Parents and coaches join through an invite link from their association or coach. If you have one,
            open it while signed in.
          </p>
          <p className="sub">Setting RinkReel up for your association?</p>
          <Link href="/associations/new" className="btn-primary">Register an association</Link>
        </div>
      )}

      {players.length > 0 && (
        <section className="mb-8">
          <h2 className="h2">Your players</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {players.map((p) => (
              <Link key={p.id} href={p.profile_consent_at ? `/players/${p.id}` : `/players/${p.id}/consent`} className="card hover:border-brand">
                <div className="font-semibold">{fullName(p)}</div>
                <div className="sub mb-2">Born {p.birth_year}</div>
                {p.profile_consent_at ? <Pill tone="green">Profile active</Pill> : <Pill tone="amber">Needs your consent</Pill>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {teams.length > 0 && (
        <section className="mb-8">
          <h2 className="h2">Teams you coach</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((t) => (
              <Link key={t.id} href={`/teams/${t.id}`} className="card hover:border-brand">
                <div className="font-semibold">{t.name}</div>
                <div className="sub">{[t.level, t.season].filter(Boolean).join(" · ")}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {associations.length > 0 && (
        <section>
          <h2 className="h2">Associations you manage</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {associations.map((a) => (
              <Link key={a.id} href={`/associations/${a.id}`} className="card hover:border-brand">
                <div className="font-semibold">{a.name}</div>
                <div className="sub">{a.region}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
      {!nothing && !associations.length && !teams.length && !players.length && <Empty>Nothing here yet.</Empty>}
    </>
  );
}
