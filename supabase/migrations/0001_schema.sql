-- RinkReel MVP schema.
-- Players never have logins. Adults (association admins, coaches, guardians) do.

create type invite_role as enum ('association_admin', 'coach', 'guardian');
create type session_kind as enum ('skill_test', 'evaluation');
create type session_status as enum ('open', 'closed');
create type clip_source as enum ('phone', 'livebarn', 'hudl', 'other');
create type clip_kind as enum ('drill', 'game', 'highlight');
create type clip_status as enum ('waiting_upload', 'processing', 'ready', 'errored');
create type approval_status as enum ('pending', 'approved', 'rejected');
-- 'system' = rule-based drafts from results. 'ai' is reserved for model output.
create type author_type as enum ('coach', 'system', 'ai');
create type feedback_status as enum ('draft', 'approved', 'rejected');
create type consent_type as enum ('profile', 'ai_training');
create type result_source as enum ('manual', 'ai');

-- ---------- people ----------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  created_at timestamptz not null default now()
);

create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- organisations ----------
create table associations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table association_admins (
  association_id uuid not null references associations (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (association_id, user_id)
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations (id) on delete cascade,
  name text not null,
  level text,
  season text not null,
  created_at timestamptz not null default now()
);
create index on teams (association_id);

create table team_coaches (
  team_id uuid not null references teams (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index on team_coaches (user_id);

-- ---------- players ----------
create table players (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  birth_year int not null check (birth_year between 1990 and 2100),
  position text check (position in ('C', 'LW', 'RW', 'D', 'G')),
  shoots text check (shoots in ('L', 'R')),
  -- Set when a guardian gives profile consent; cleared if they withdraw it.
  profile_consent_at timestamptz,
  -- Separate, optional consent. Only clips of opted-in players may be used for training.
  ai_training_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);
create index on players (association_id, birth_year);

create table team_players (
  team_id uuid not null references teams (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  jersey_number int,
  primary key (team_id, player_id)
);
create index on team_players (player_id);

create table guardians (
  player_id uuid not null references players (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (player_id, user_id)
);
create index on guardians (user_id);

create table invites (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations (id) on delete cascade,
  role invite_role not null,
  email text,
  team_id uuid references teams (id) on delete cascade,
  player_id uuid references players (id) on delete cascade,
  token text not null unique,
  invited_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  accepted_by uuid references profiles (id),
  check (role <> 'coach' or team_id is not null),
  check (role <> 'guardian' or player_id is not null)
);
create index on invites (association_id);

-- Append-only record of every consent decision.
create table consent_events (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  user_id uuid not null references profiles (id),
  type consent_type not null,
  granted boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now()
);
create index on consent_events (player_id);

-- ---------- drills, sessions, results ----------
create table drills (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  unit text not null,
  lower_is_better boolean not null,
  instructions jsonb not null default '[]',
  sort int not null default 0,
  active boolean not null default true
);

create table test_sessions (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references associations (id) on delete cascade,
  team_id uuid references teams (id) on delete set null,
  name text not null,
  kind session_kind not null default 'skill_test',
  status session_status not null default 'open',
  held_on date not null,
  -- Share of the combined evaluation score that comes from drills (rest is evaluators).
  drill_weight numeric not null default 0.5 check (drill_weight between 0 and 1),
  created_by uuid references profiles (id),
  created_at timestamptz not null default now()
);
create index on test_sessions (association_id, held_on);

create table session_players (
  session_id uuid not null references test_sessions (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  bib int,
  primary key (session_id, player_id),
  unique (session_id, bib)
);
create index on session_players (player_id);

-- ---------- video ----------
create table clips (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  uploaded_by uuid references profiles (id),
  source clip_source not null default 'phone',
  kind clip_kind not null,
  drill_id uuid references drills (id),
  session_id uuid references test_sessions (id) on delete set null,
  title text not null,
  status clip_status not null default 'waiting_upload',
  mux_upload_id text unique,
  mux_asset_id text unique,
  mux_playback_id text,
  duration_seconds numeric,
  -- A guardian must approve every clip before staff or share links can show it.
  approval_status approval_status not null default 'pending',
  approved_by uuid references profiles (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'drill' or drill_id is not null)
);
create index on clips (player_id);

create table drill_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references test_sessions (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  drill_id uuid not null references drills (id),
  value numeric not null check (value >= 0),
  source result_source not null default 'manual',
  entered_by uuid references profiles (id),
  clip_id uuid references clips (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, player_id, drill_id)
);
create index on drill_results (player_id, drill_id);

create table evaluator_scores (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references test_sessions (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  evaluator_id uuid not null references profiles (id),
  score numeric not null check (score between 1 and 5),
  note text,
  updated_at timestamptz not null default now(),
  unique (session_id, player_id, evaluator_id)
);

-- ---------- labels and feedback (the future training data) ----------
create table label_tags (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  category text not null
);

create table clip_labels (
  id uuid primary key default gen_random_uuid(),
  clip_id uuid not null references clips (id) on delete cascade,
  tag_id uuid not null references label_tags (id),
  author_type author_type not null default 'coach',
  author_id uuid references profiles (id),
  start_seconds numeric check (start_seconds >= 0),
  end_seconds numeric,
  note text,
  created_at timestamptz not null default now(),
  check (end_seconds is null or start_seconds is null or end_seconds >= start_seconds)
);
create index on clip_labels (clip_id);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  clip_id uuid references clips (id) on delete cascade,
  session_id uuid references test_sessions (id) on delete set null,
  author_type author_type not null,
  author_id uuid references profiles (id),
  status feedback_status not null default 'draft',
  -- What the author first wrote, kept so edits made on approval can be compared later.
  original_points text[] not null,
  points text[] not null,
  reviewed_by uuid references profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on feedback (player_id, status);

-- ---------- sharing ----------
create table share_links (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  created_by uuid not null references profiles (id),
  -- Only the SHA-256 of the token is stored; the link is shown once.
  token_hash text not null unique,
  label text not null,
  include_clips boolean not null default true,
  include_feedback boolean not null default false,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  view_count int not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on share_links (player_id);
