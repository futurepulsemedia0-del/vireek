alter table public.lab_reviews add column if not exists category text
  check (category in ('ops','ai','an','net'));
