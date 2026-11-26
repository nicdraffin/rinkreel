-- Row-level security.
--
-- Model: the browser can only READ, and only rows these policies allow.
-- There are no insert/update/delete policies, so every write goes through a
-- server action that checks permission and then uses the service-role key.

-- ---------- helpers (security definer so policies don't recurse) ----------
create function is_association_admin(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from association_admins
                 where association_id = aid and user_id = auth.uid());
$$;

create function coaches_team(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_coaches where team_id = tid and user_id = auth.uid());
$$;

create function is_guardian(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from guardians where player_id = pid and user_id = auth.uid());
$$;

create function coaches_player(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_players tp
                 join team_coaches tc on tc.team_id = tp.team_id
                 where tp.player_id = pid and tc.user_id = auth.uid());
$$;

-- Coach of one of the player's teams, or admin of the player's association.
create function is_player_staff(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coaches_player(pid)
      or is_association_admin((select association_id from players where id = pid));
$$;

create function can_view_player(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_guardian(pid) or is_player_staff(pid);
$$;

create function can_view_association(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_association_admin(aid)
      or exists (select 1 from team_coaches tc join teams t on t.id = tc.team_id
                 where t.association_id = aid and tc.user_id = auth.uid())
      or exists (select 1 from guardians g join players p on p.id = g.player_id
                 where p.association_id = aid and g.user_id = auth.uid());
$$;

create function is_session_staff(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from test_sessions s
                 where s.id = sid
                   and (is_association_admin(s.association_id)
                        or (s.team_id is not null and coaches_team(s.team_id))));
$$;

create function can_view_profile(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select uid = auth.uid()
      or exists (select 1 from association_admins aa
                 where aa.user_id = uid and can_view_association(aa.association_id))
      or exists (select 1 from team_coaches tc join teams t on t.id = tc.team_id
                 where tc.user_id = uid and can_view_association(t.association_id))
      or exists (select 1 from guardians g
                 where g.user_id = uid and is_player_staff(g.player_id));
$$;

-- ---------- enable RLS everywhere ----------
alter table profiles enable row level security;
alter table associations enable row level security;
alter table association_admins enable row level security;
alter table teams enable row level security;
alter table team_coaches enable row level security;
alter table players enable row level security;
alter table team_players enable row level security;
alter table guardians enable row level security;
alter table invites enable row level security;
alter table consent_events enable row level security;
alter table drills enable row level security;
alter table test_sessions enable row level security;
alter table session_players enable row level security;
alter table clips enable row level security;
alter table drill_results enable row level security;
alter table evaluator_scores enable row level security;
alter table label_tags enable row level security;
alter table clip_labels enable row level security;
alter table feedback enable row level security;
alter table share_links enable row level security;

-- ---------- read policies ----------
create policy "read profiles" on profiles for select to authenticated
  using (can_view_profile(id));

create policy "read associations" on associations for select to authenticated
  using (can_view_association(id));

create policy "read association admins" on association_admins for select to authenticated
  using (can_view_association(association_id));

create policy "read teams" on teams for select to authenticated
  using (can_view_association(association_id));

create policy "read team coaches" on team_coaches for select to authenticated
  using (can_view_association((select association_id from teams where id = team_id)));

create policy "read players" on players for select to authenticated
  using (can_view_player(id));

create policy "read team players" on team_players for select to authenticated
  using (can_view_player(player_id));

create policy "read guardians" on guardians for select to authenticated
  using (user_id = auth.uid() or is_player_staff(player_id));

create policy "read invites" on invites for select to authenticated
  using (is_association_admin(association_id)
         or (team_id is not null and coaches_team(team_id))
         or (player_id is not null and coaches_player(player_id)));

create policy "read consent events" on consent_events for select to authenticated
  using (is_guardian(player_id)
         or is_association_admin((select association_id from players where id = player_id)));

create policy "read drills" on drills for select to authenticated using (true);
create policy "read label tags" on label_tags for select to authenticated using (true);

create policy "read sessions" on test_sessions for select to authenticated
  using (is_session_staff(id)
         or exists (select 1 from session_players sp
                    where sp.session_id = id and can_view_player(sp.player_id)));

create policy "read session players" on session_players for select to authenticated
  using (is_session_staff(session_id) or can_view_player(player_id));

create policy "read drill results" on drill_results for select to authenticated
  using (is_session_staff(session_id) or can_view_player(player_id));

-- Evaluator scores stay with the people running the evaluation.
create policy "read evaluator scores" on evaluator_scores for select to authenticated
  using (is_session_staff(session_id));

-- Guardians see all of their child's clips. Staff see a clip only once a
-- guardian has approved it (or if they uploaded it themselves).
create policy "read clips" on clips for select to authenticated
  using (is_guardian(player_id)
         or uploaded_by = auth.uid()
         or (approval_status = 'approved' and is_player_staff(player_id)));

create policy "read clip labels" on clip_labels for select to authenticated
  using (exists (select 1 from clips c
                 where c.id = clip_id and c.approval_status = 'approved'
                   and is_player_staff(c.player_id)));

-- Families only ever see feedback a coach has approved.
create policy "read feedback" on feedback for select to authenticated
  using (is_player_staff(player_id) or (status = 'approved' and is_guardian(player_id)));

create policy "read share links" on share_links for select to authenticated
  using (is_guardian(player_id));

-- ---------- anonymous age-group comparison ----------
-- Returns only the caller's player's numbers plus aggregate percentiles.
-- Percentile is null when fewer than 5 players are in the comparison group,
-- so a small group can't be used to work out another child's result.
create function player_percentiles(p_player uuid)
returns table (drill_id uuid, latest numeric, previous numeric, percentile int, cohort_size int)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and not can_view_player(p_player) then
    raise exception 'not allowed';
  end if;

  return query
  with me as (select p.association_id, p.birth_year from players p where p.id = p_player),
  ranked as (
    select r.player_id, r.drill_id, r.value,
           row_number() over (partition by r.player_id, r.drill_id
                              order by s.held_on desc, r.created_at desc) as rn
    from drill_results r
    join test_sessions s on s.id = r.session_id
    join players p on p.id = r.player_id
    join me on p.association_id = me.association_id and p.birth_year = me.birth_year
  )
  select d.id, m.value, pv.value,
         case when c.n >= 5 then round(100.0 * c.worse / (c.n - 1))::int end,
         c.n
  from ranked m
  join drills d on d.id = m.drill_id
  left join ranked pv on pv.player_id = p_player and pv.drill_id = d.id and pv.rn = 2
  cross join lateral (
    select count(*)::int as n,
           (count(*) filter (where l.player_id <> p_player
              and case when d.lower_is_better then l.value > m.value
                       else l.value < m.value end))::int as worse
    from ranked l where l.drill_id = d.id and l.rn = 1
  ) c
  where m.player_id = p_player and m.rn = 1
  order by d.sort;
end $$;

-- Counts a share-link view without a read-modify-write race.
create function record_share_view(p_link uuid) returns void
language sql security definer set search_path = public as $$
  update share_links set view_count = view_count + 1, last_viewed_at = now() where id = p_link;
$$;

-- ---------- grants ----------
revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

revoke execute on function player_percentiles(uuid) from public, anon;
grant execute on function player_percentiles(uuid) to authenticated, service_role;
revoke execute on function record_share_view(uuid) from public, anon, authenticated;
grant execute on function record_share_view(uuid) to service_role;
