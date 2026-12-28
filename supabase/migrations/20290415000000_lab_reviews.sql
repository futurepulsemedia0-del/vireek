create table if not exists public.lab_reviews (
  account_owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null check (path like '/dashboard/%'),
  owner_name text not null check (char_length(btrim(owner_name)) between 1 and 80),
  status text not null default 'experimental' check (status in ('experimental','beta','stable','graduated')),
  expires_at timestamptz not null default now(),
  extensions smallint not null default 0 check (extensions between 0 and 2),
  evidence text check (char_length(evidence) <= 2000),
  retired_at timestamptz,
  primary key (account_owner_id, path)
);
alter table public.lab_reviews enable row level security;
drop policy if exists lab_reviews_owner on public.lab_reviews;
create policy lab_reviews_owner on public.lab_reviews for all to authenticated
  using (account_owner_id = auth.uid()) with check (account_owner_id = auth.uid());
revoke all on public.lab_reviews from anon, authenticated;
grant select, insert, update on public.lab_reviews to authenticated;

create or replace function public.lab_reviews_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.extensions := 0; new.expires_at := now() + interval '90 days';
  elsif new.extensions = old.extensions then
    new.expires_at := old.expires_at;
  elsif new.extensions = old.extensions + 1 and btrim(coalesce(new.evidence,'')) <> '' then
    new.expires_at := greatest(old.expires_at, now()) + interval '90 days';
  else
    raise exception 'invalid lab extension';
  end if;
  return new;
end $$;
drop trigger if exists lab_reviews_guard on public.lab_reviews;
create trigger lab_reviews_guard before insert or update on public.lab_reviews
  for each row execute function public.lab_reviews_guard();
