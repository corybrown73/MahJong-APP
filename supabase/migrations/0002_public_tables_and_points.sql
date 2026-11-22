-- Public tables, and points for winning at them.
--
-- Idempotent: safe to apply on every deploy.

-- Columns the matchmaker can filter on without reading every game.
alter table public.bahay_rooms add column if not exists is_public boolean not null default false;
alter table public.bahay_rooms add column if not exists status text not null default 'lobby';
alter table public.bahay_rooms add column if not exists open_seats integer not null default 0;
alter table public.bahay_rooms add column if not exists house_seats integer not null default 0;

create index if not exists bahay_rooms_public_idx
  on public.bahay_rooms (status, updated_at desc)
  where is_public;

-- Running totals per player. A player id is the device's own secret, so this
-- table — like the rooms — is server-only: no client ever reads it directly,
-- and the leaderboard the server hands out carries names and points only.
create table if not exists public.bahay_players (
  player_id    text primary key,
  name         text        not null,
  points       integer     not null default 0,
  hands_won    integer     not null default 0,
  hands_played integer     not null default 0,
  updated_at   timestamptz not null default now()
);

create index if not exists bahay_players_points_idx on public.bahay_players (points desc);

alter table public.bahay_players enable row level security;
revoke all on public.bahay_players from anon, authenticated;

-- Add one hand's result to a player's total in a single statement, so two
-- tables finishing at once can never lose a point.
create or replace function public.bahay_award(
  p_player_id text,
  p_name text,
  p_points integer,
  p_won boolean
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bahay_players as p (player_id, name, points, hands_won, hands_played, updated_at)
  values (p_player_id, left(p_name, 16), p_points, case when p_won then 1 else 0 end, 1, now())
  on conflict (player_id) do update set
    name         = excluded.name,
    points       = p.points + excluded.points,
    hands_won    = p.hands_won + excluded.hands_won,
    hands_played = p.hands_played + 1,
    updated_at   = now();
$$;

revoke all on function public.bahay_award(text, text, integer, boolean) from public, anon, authenticated;
