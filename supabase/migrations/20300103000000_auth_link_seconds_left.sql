-- Seconds left on an email sign-in link (0 = expired, used or unknown). Read only: never consumes the token.
-- 600 must match Auth > Email > "Email OTP Expiration".
create or replace function public.auth_link_seconds_left(p_token_hash text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select greatest(0, ceil(600 - extract(epoch from ((now() at time zone 'utc') - t.created_at))))::int
    from auth.one_time_tokens t
    where t.token_hash = p_token_hash
    limit 1
  ), 0);
$$;

revoke all on function public.auth_link_seconds_left(text) from public;
grant execute on function public.auth_link_seconds_left(text) to anon, authenticated;
