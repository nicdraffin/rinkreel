// Fills a Supabase project with a demo association so the app can be shown
// end to end. All names are made up.
//
//   npm run seed:demo
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local.
// DO NOT run this against a project that holds real families' data.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  process.exit(1);
}
const password = process.env.DEMO_PASSWORD ?? "rinkreel-demo-2026";
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function must(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

const ASSOCIATION = "Demo Minor Hockey Association";
const existing = await must(db.from("associations").select("id").eq("name", ASSOCIATION));
if (existing.length) {
  console.error(`"${ASSOCIATION}" already exists. Delete it in Supabase first if you want to re-seed.`);
  process.exit(1);
}

async function user(email, fullName) {
  const { data, error } = await db.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (error) throw new Error(`${email}: ${error.message}`);
  return data.user.id;
}
const admin = await user("admin@demo.rinkreel.test", "Alex Admin");
const coach = await user("coach@demo.rinkreel.test", "Coach Daniels");
const parent = await user("parent@demo.rinkreel.test", "Sarah Carter");

const association = await must(
  db.from("associations").insert({ name: ASSOCIATION, region: "Alberta", created_by: admin }).select("id").single());
await must(db.from("association_admins").insert({ association_id: association.id, user_id: admin }));
const team = await must(
  db.from("teams").insert({ association_id: association.id, name: "Hawks U13 AA", level: "U13 AA", season: "2026-27" }).select("id").single());
await must(db.from("team_coaches").insert({ team_id: team.id, user_id: coach }));

const NAMES = [
  ["Liam", "Carter", "C", "L"], ["Mason", "Lee", "LW", "L"], ["Noah", "Fraser", "D", "R"], ["Ethan", "Wolfe", "RW", "R"],
  ["Lucas", "Bergeron", "D", "L"], ["Owen", "Petrov", "C", "R"], ["Jack", "Sandhu", "LW", "L"], ["Leo", "MacNeil", "D", "R"],
  ["Ben", "Okafor", "RW", "L"], ["Theo", "Halvorsen", "C", "L"], ["Max", "Dubois", "D", "L"], ["Eli", "Yamamoto", "LW", "R"],
  ["Sam", "Kowalski", "RW", "R"], ["Finn", "Reyes", "G", "L"],
];
const players = await must(
  db.from("players").insert(NAMES.map(([first_name, last_name, position, shoots], i) => ({
    association_id: association.id, first_name, last_name, position, shoots, birth_year: 2013,
    // Half the families have already given consent; the rest still need to.
    profile_consent_at: i % 2 === 0 ? new Date().toISOString() : null,
    ai_training_opt_in: i % 4 === 0,
  }))).select("id, first_name"));
await must(db.from("team_players").insert(players.map((p, i) => ({ team_id: team.id, player_id: p.id, jersey_number: i + 2 }))));

const liam = players[0];
await must(db.from("guardians").insert({ player_id: liam.id, user_id: parent }));
await must(db.from("consent_events").insert([
  { player_id: liam.id, user_id: parent, type: "profile", granted: true, policy_version: "demo" },
  { player_id: liam.id, user_id: parent, type: "ai_training", granted: true, policy_version: "demo" },
]));

// Deterministic "random" so every seed gives the same numbers.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const drills = await must(db.from("drills").select("id, key").order("sort"));
const BASE = { lap: 18.4, cross: 14.0, shot: 5, puck: 16.8 };
const skill = players.map(() => rand()); // 0 = weakest, 1 = strongest

async function session(name, kind, held_on, improvement) {
  const s = await must(db.from("test_sessions").insert({
    association_id: association.id, team_id: team.id, name, kind, held_on, created_by: coach,
  }).select("id").single());
  await must(db.from("session_players").insert(
    players.map((p, i) => ({ session_id: s.id, player_id: p.id, bib: kind === "evaluation" ? 11 + i * 3 : null }))));
  const rows = [];
  players.forEach((p, i) => {
    for (const d of drills) {
      const noise = (rand() - 0.5) * 0.4;
      const value = d.key === "shot"
        ? Math.max(1, Math.min(10, Math.round(BASE.shot + skill[i] * 3 + improvement * 1.5 + noise * 2)))
        : Math.round((BASE[d.key] - skill[i] * 2.2 - improvement * 0.8 + noise) * 10) / 10;
      rows.push({ session_id: s.id, player_id: p.id, drill_id: d.id, value, entered_by: coach });
    }
  });
  await must(db.from("drill_results").insert(rows));
  return s.id;
}
await session("September skill tests", "skill_test", "2026-09-19", 0);
const november = await session("November skill tests", "skill_test", "2026-11-07", 1);
const evaluation = await session("U13 AA evaluations, day 2", "evaluation", "2026-09-05", -0.3);
await must(db.from("evaluator_scores").insert(
  players.flatMap((p, i) => [admin, coach].map((evaluator_id) => ({
    session_id: evaluation, player_id: p.id, evaluator_id,
    score: Math.round((2.5 + skill[i] * 2 + (rand() - 0.5)) * 2) / 2,
  })))));

await must(db.from("feedback").insert([
  {
    player_id: liam.id, session_id: november, author_type: "coach", author_id: coach, status: "approved",
    original_points: ["Great jump in lap time since September.", "Next: stay lower through the right-hand crossovers."],
    points: ["Great jump in lap time since September.", "Next: stay lower through the right-hand crossovers."],
    reviewed_by: coach, reviewed_at: new Date().toISOString(),
  },
  {
    player_id: players[2].id, session_id: november, author_type: "system", status: "draft",
    original_points: ["Puck-handling slalom is the biggest room to grow. Make it the focus before the next test."],
    points: ["Puck-handling slalom is the biggest room to grow. Make it the focus before the next test."],
  },
]));

console.log(`
Demo data created. Sign in with any of these (password: ${password}):
  admin@demo.rinkreel.test   association admin
  coach@demo.rinkreel.test   coach of Hawks U13 AA
  parent@demo.rinkreel.test  parent of Liam Carter
`);
