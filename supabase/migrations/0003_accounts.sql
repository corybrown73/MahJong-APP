-- Accounts: a guest's points move into the account they sign in to.
--
-- A signed-in player's id is 'u-' followed by their auth user id, worked out
-- by the room server from a token it has checked. It lives in the same
-- bahay_players table as guest ids, which stays server-only: RLS on, no
-- policies, nothing granted to anon or authenticated.
--
-- Idempotent: safe to apply on every deploy.

-- Fold one player's totals into another's and delete the first, in one
-- statement, so a hand finishing at the same moment can never be lost or
-- counted twice. The account keeps its own name if it has a row already.
create or replace function public.bahay_merge_player(
  p_from text,
  p_to text,
  p_name text
) returns void
language sql
security definer
set search_path = public
as $$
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
$$;

revoke all on function public.bahay_merge_player(text, text, text) from public, anon, authenticated;
