// Runs the migrations in an in-process Postgres (PGlite) with a stand-in for
// Supabase's auth schema, then checks the row-level security rules as
// different users. Run with: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../supabase/migrations");
const db = new PGlite();

await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  create role anon nologin; create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public, auth to anon, authenticated, service_role;
`);
for (const f of readdirSync(dir).sort()) {
  await db.exec(readFileSync(join(dir, f), "utf8"));
  console.log("applied", f);
}

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const U = { admin: id(1), coach: id(2), parent1: id(3), parent2: id(4), outsider: id(5) };
const A = id(100), T = id(200), S = id(300), S0 = id(301);
const P = [1, 2, 3, 4, 5, 6].map((n) => id(400 + n));
const P_OTHER_YEAR = id(450);

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ${Object.entries(U).map(([k, v]) => `('${v}', '${k}@test.ca', '{"full_name":"${k}"}')`).join(",")};
  insert into associations (id, name) values ('${A}', 'Test MHA');
  insert into association_admins values ('${A}', '${U.admin}');
  insert into teams (id, association_id, name, season) values ('${T}', '${A}', 'U13 AA', '2026-27');
  insert into team_coaches values ('${T}', '${U.coach}');
  insert into players (id, association_id, first_name, last_name, birth_year) values
    ${P.map((p, i) => `('${p}', '${A}', 'P${i + 1}', 'Test', 2013)`).join(",")},
    ('${P_OTHER_YEAR}', '${A}', 'Solo', 'Test', 2011);
  insert into team_players (team_id, player_id) select '${T}', id from players;
  insert into guardians values ('${P[0]}', '${U.parent1}'), ('${P[1]}', '${U.parent2}');
  insert into test_sessions (id, association_id, team_id, name, held_on) values
    ('${S0}', '${A}', '${T}', 'Sept', '2026-09-15'), ('${S}', '${A}', '${T}', 'Nov', '2026-11-10');
  insert into session_players (session_id, player_id) select '${S}', id from players;
  insert into drill_results (session_id, player_id, drill_id, value)
    select '${S}', p.id, d.id, 17 + (row_number() over (partition by d.id order by p.first_name)) * 0.3
    from players p cross join drills d where d.key = 'lap';
  insert into drill_results (session_id, player_id, drill_id, value)
    select '${S0}', '${P[0]}', id, 18.4 from drills where key = 'lap';
  insert into evaluator_scores (session_id, player_id, evaluator_id, score) values ('${S}', '${P[0]}', '${U.coach}', 4);
  insert into clips (id, player_id, kind, title, approval_status) values
    ('${id(501)}', '${P[0]}', 'highlight', 'pending clip', 'pending'),
    ('${id(502)}', '${P[0]}', 'highlight', 'approved clip', 'approved');
  insert into clip_labels (clip_id, tag_id) select '${id(501)}', id from label_tags limit 1;
  insert into clip_labels (clip_id, tag_id) select '${id(502)}', id from label_tags limit 1;
  insert into invites (association_id, role, player_id, token) values ('${A}', 'guardian', '${P[2]}', 'tok-guardian');
  insert into invites (association_id, role, team_id, token) values ('${A}', 'coach', '${T}', 'tok-coach');
  insert into invites (association_id, role, token) values ('${A}', 'association_admin', 'tok-admin');
  insert into feedback (player_id, author_type, status, original_points, points) values
    ('${P[0]}', 'coach', 'draft', '{a}', '{a}'), ('${P[0]}', 'coach', 'approved', '{b}', '{b}');
`);

let failed = 0;
async function as(user, sql, role = "authenticated") {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: user ?? "", role }),
    ]);
    const res = await db.query(sql);
    return res.rows;
  } finally {
    await db.exec("rollback");
  }
}
async function count(user, table, where = "true", role) {
  const rows = await as(user, `select count(*)::int as n from ${table} where ${where}`, role);
  return rows[0].n;
}
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}
async function denied(name, fn) {
  try { await fn(); failed++; console.log(`FAIL ${name} (was allowed)`); }
  catch { console.log(`ok   ${name}`); }
}

check("profile rows created by trigger", (await db.query("select count(*)::int n from profiles")).rows[0].n, 5);
check("parent sees only their own child", await count(U.parent1, "players"), 1);
check("parent sees only their child's results", await count(U.parent1, "drill_results"), 2);
check("parent cannot see another child's results", await count(U.parent1, "drill_results", `player_id = '${P[1]}'`), 0);
check("parent cannot see evaluator scores", await count(U.parent1, "evaluator_scores"), 0);
check("coach sees evaluator scores for their session", await count(U.coach, "evaluator_scores"), 1);
check("parent sees approved feedback only", await count(U.parent1, "feedback"), 1);
check("coach sees draft and approved feedback", await count(U.coach, "feedback"), 2);
check("parent sees all of their child's clips", await count(U.parent1, "clips"), 2);
check("coach sees only parent-approved clips", await count(U.coach, "clips"), 1);
check("coach sees labels only on approved clips", await count(U.coach, "clip_labels"), 1);
check("parent cannot see coaching labels", await count(U.parent1, "clip_labels"), 0);
check("other parent sees none of those clips", await count(U.parent2, "clips"), 0);
check("coach sees whole roster", await count(U.coach, "players"), 7);
check("admin sees whole roster", await count(U.admin, "players"), 7);
check("outsider sees no players", await count(U.outsider, "players"), 0);
check("outsider sees no associations", await count(U.outsider, "associations"), 0);
check("outsider sees no sessions", await count(U.outsider, "test_sessions"), 0);
check("parent sees coach's profile, not other parents'", await count(U.parent1, "profiles"), 3);
check("coach sees guardians of their players", await count(U.coach, "guardians"), 2);
check("admin sees every invite", await count(U.admin, "invites"), 3);
check("coach sees invites for their team and players only", await count(U.coach, "invites"), 2);
check("parent sees no invites", await count(U.parent1, "invites"), 0);
check("parent cannot see share links of other children", await count(U.parent2, "share_links"), 0);
await denied("signed-out visitors cannot read players", () => count(null, "players", "true", "anon"));
await denied("signed-in users cannot insert directly", () =>
  as(U.admin, `insert into players (association_id, first_name, last_name, birth_year) values ('${A}', 'x', 'y', 2013)`));
await denied("signed-in users cannot update directly", async () => {
  const rows = await as(U.parent1, `update players set first_name = 'x' where id = '${P[0]}' returning id`);
  if (rows.length === 0) throw new Error("no rows");
});

const pct = await as(U.parent1, `select * from player_percentiles('${P[0]}')`);
check("percentiles: one drill with results", pct.length, 1);
check("percentiles: fastest of 6 is better than 100%", pct[0]?.percentile, 100);
check("percentiles: cohort size", pct[0]?.cohort_size, 6);
check("percentiles: previous result", Number(pct[0]?.previous), 18.4);
const solo = await as(U.admin, `select * from player_percentiles('${P_OTHER_YEAR}')`);
check("percentiles: hidden for groups under 5", solo[0]?.percentile, null);
await denied("percentiles: another parent is refused", () =>
  as(U.parent2, `select * from player_percentiles('${P[0]}')`));
const svc = await as(null, `select * from player_percentiles('${P[0]}')`, "service_role");
check("percentiles: service role allowed", svc.length, 1);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll database checks passed");
process.exit(failed ? 1 : 0);
