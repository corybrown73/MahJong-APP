-- Safety: blocking and reporting players (packages/room/src/moderation.ts).
--
-- Server-only, like everything else here: RLS on, no policies, nothing
-- granted to anon or authenticated. Players are never handed each other's
-- ids; they name a table and a seat, and the room server looks the person up.
--
-- Idempotent: safe to apply on every deploy.

create table if not exists public.bahay_blocks (
  id           bigint generated always as identity primary key,
  blocker      text        not null,
  blocked      text        not null,
  blocked_name text        not null,
  created_at   timestamptz not null default now(),
  unique (blocker, blocked)
);

create index if not exists bahay_blocks_blocked_idx on public.bahay_blocks (blocked);

alter table public.bahay_blocks enable row level security;
revoke all on public.bahay_blocks from anon, authenticated;

-- Every report is kept for review. Read them in the Supabase dashboard
-- (Table Editor → bahay_reports); the newest are at the top of
-- `order by created_at desc`.
create table if not exists public.bahay_reports (
  id            bigint generated always as identity primary key,
  reporter      text        not null,
  reported      text        not null,
  reported_name text        not null,
  reason        text        not null check (reason in ('name', 'behaviour', 'other')),
  details       text        not null default '',
  room_code     text        not null,
  created_at    timestamptz not null default now(),
  unique (reporter, reported, reason)
);

create index if not exists bahay_reports_reported_idx on public.bahay_reports (reported, reason);

alter table public.bahay_reports enable row level security;
revoke all on public.bahay_reports from anon, authenticated;

-- A name enough people reported is hidden: its owner plays on as "Player".
alter table public.bahay_players add column if not exists name_hidden boolean not null default false;

-- Players whose name was hidden before they ever scored still need a row to
-- carry the flag, so hiding inserts one.
create or replace function public.bahay_hide_name(p_player_id text) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.bahay_players as p (player_id, name, name_hidden)
  values (p_player_id, 'Player', true)
  on conflict (player_id) do update set name = 'Player', name_hidden = true, updated_at = now();
$$;

revoke all on function public.bahay_hide_name(text) from public, anon, authenticated;

-- File a report (once per reporter, player and reason) and answer how many
-- different people have now reported that player for that reason.
create or replace function public.bahay_report(
  p_reporter text,
  p_reported text,
  p_reported_name text,
  p_reason text,
  p_details text,
  p_room_code text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  reporters integer;
begin
  insert into public.bahay_reports (reporter, reported, reported_name, reason, details, room_code)
  values (p_reporter, p_reported, left(p_reported_name, 16), p_reason, left(p_details, 500), p_room_code)
  on conflict (reporter, reported, reason) do nothing;
  select count(distinct reporter) into reporters
    from public.bahay_reports where reported = p_reported and reason = p_reason;
  return reporters;
end;
$$;

revoke all on function public.bahay_report(text, text, text, text, text, text) from public, anon, authenticated;

-- Points keep a hidden name hidden: a new hand never writes the old name back.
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
    name         = case when p.name_hidden then 'Player' else excluded.name end,
    points       = p.points + excluded.points,
    hands_won    = p.hands_won + excluded.hands_won,
    hands_played = p.hands_played + 1,
    updated_at   = now();
$$;

revoke all on function public.bahay_award(text, text, integer, boolean) from public, anon, authenticated;

-- A guest signing in brings their blocks, and a hidden name, with them.
create or replace function public.bahay_merge_player(
  p_from text,
  p_to text,
  p_name text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  was_hidden boolean;
begin
  -- Blocks: move what does not already exist on the account, drop the rest.
  update public.bahay_blocks b set blocker = p_to
    where b.blocker = p_from
      and not exists (select 1 from public.bahay_blocks x where x.blocker = p_to and x.blocked = b.blocked);
  update public.bahay_blocks b set blocked = p_to
    where b.blocked = p_from
      and not exists (select 1 from public.bahay_blocks x where x.blocker = b.blocker and x.blocked = p_to);
  delete from public.bahay_blocks where blocker = p_from or blocked = p_from;

  select name_hidden into was_hidden from public.bahay_players where player_id = p_from;

  with gone as (
    delete from public.bahay_players where player_id = p_from
    returning points, hands_won, hands_played
  )
  insert into public.bahay_players as p (player_id, name, points, hands_won, hands_played, updated_at)
  select p_to, left(p_name, 16), points, hands_won, hands_played, now() from gone
  on conflict (player_id) do update set
    points       = p.points + excluded.points,
    hands_won    = p.hands_won + excluded.hands_won,
    hands_played = p.hands_played + excluded.hands_played,
    updated_at   = now();

  if coalesce(was_hidden, false) then
    perform public.bahay_hide_name(p_to);
  end if;
end;
$$;

revoke all on function public.bahay_merge_player(text, text, text) from public, anon, authenticated;
