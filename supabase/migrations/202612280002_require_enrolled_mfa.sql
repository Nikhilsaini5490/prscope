create schema if not exists prscope_private;
revoke all on schema prscope_private from public,anon;
grant usage on schema prscope_private to authenticated;
create function prscope_private.session_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select (auth.jwt()->>'aal')='aal2' or not exists (
 select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified')
$$;
revoke all on function prscope_private.session_allowed() from public,anon;
grant execute on function prscope_private.session_allowed() to authenticated;
create policy require_mfa on public.review_members as restrictive for all to authenticated
 using ((select prscope_private.session_allowed())) with check ((select prscope_private.session_allowed()));
create policy require_mfa on public.review_history as restrictive for all to authenticated
 using ((select prscope_private.session_allowed())) with check ((select prscope_private.session_allowed()));