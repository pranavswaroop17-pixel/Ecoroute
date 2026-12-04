create table if not exists public.dispatches (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id timestamptz not null,
  plan jsonb not null check (jsonb_typeof(plan)='object'),
  primary key(owner_id,id)
);
alter table public.dispatches enable row level security;
revoke all on public.dispatches from anon, authenticated;
grant select,insert on public.dispatches to authenticated;
create policy read_own_dispatches on public.dispatches for select to authenticated using(owner_id=auth.uid());
create policy save_own_dispatches on public.dispatches for insert to authenticated with check(owner_id=auth.uid());
