create table public.review_members (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 primary key(owner_id,member_id),check(owner_id<>member_id)
);
create index member_lookup on public.review_members(member_id);
create table public.review_history (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 saved_at timestamptz not null default now(),
 title text not null check(char_length(title) between 1 and 240),
 outcome text not null check(outcome in ('analyzed','blocked','passed','repaired','failed')),
 changed integer not null check(changed between 0 and 800),
 callers integer not null check(callers between 0 and 800)
);
create index review_lookup on public.review_history(owner_id,saved_at desc);
alter table public.review_members enable row level security;
alter table public.review_history enable row level security;
revoke all on public.review_members, public.review_history from public,anon,authenticated;
grant select,delete on public.review_members,public.review_history to authenticated;
grant insert(member_id) on public.review_members to authenticated;
grant insert(title,outcome,changed,callers) on public.review_history to authenticated;
create policy read_members on public.review_members for select to authenticated using(owner_id=(select auth.uid()) or member_id=(select auth.uid()));
create policy add_members on public.review_members for insert to authenticated with check(owner_id=(select auth.uid()));
create policy revoke_members on public.review_members for delete to authenticated using(owner_id=(select auth.uid()));
create policy read_history on public.review_history for select to authenticated using(owner_id=(select auth.uid()) or exists(select 1 from public.review_members m where m.owner_id=review_history.owner_id and m.member_id=(select auth.uid())));
create policy add_history on public.review_history for insert to authenticated with check(owner_id=(select auth.uid()));
create policy delete_history on public.review_history for delete to authenticated using(owner_id=(select auth.uid()));
