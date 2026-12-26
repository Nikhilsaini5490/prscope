begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000011'),('00000000-0000-4000-8000-000000000012');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true); insert into public.review_history(title,outcome,changed,callers) values ('test','passed',1,0);
do $$begin if (select count(*) from public.review_history)<>1 then raise exception 'visibility error';end if;end$$;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);do $$begin if (select count(*) from public.review_history)<>0 then raise exception 'visibility error';end if;end$$;select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
insert into public.review_members(member_id) values ('00000000-0000-4000-8000-000000000012');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);do $$begin if (select count(*) from public.review_history)<>1 then raise exception 'visibility error';end if;end$$;delete from public.review_history where owner_id='00000000-0000-4000-8000-000000000011';do $$begin if (select count(*) from public.review_history)<>1 then raise exception 'visibility error';end if;end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);delete from public.review_members where member_id='00000000-0000-4000-8000-000000000012';select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);do $$begin if (select count(*) from public.review_history)<>0 then raise exception 'visibility error';end if;end$$;
select 'access checks passed' as result;rollback;
