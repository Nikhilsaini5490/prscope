create function public.rank_repairs(features integer[]) returns double precision[]
language sql immutable strict set search_path = '' as $$
 select array_agg( (case when f&1=1 then 6.57060895 else 0 end
 -case when f&2=2 then 5.12636060 else 0 end
 +case when f&4=4 then 3.07457571 else 0 end
 +case when f&8=8 then 3.95898771 else 0 end)::double precision order by i)
 from unnest(features) with ordinality as u(f,i)
 where cardinality(features)<=64 and f between 0 and 15
$$;
revoke all on function public.rank_repairs(integer[]) from public;
grant execute on function public.rank_repairs(integer[]) to anon,authenticated;