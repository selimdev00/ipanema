-- Fixed dates and keys keep repeated runs independent of the current day.
begin;
create temporary table fixture on commit drop as
select c, h,
       ('ba000000-0000-4000-8000-' || lpad(c::text, 12, '0'))::uuid biz,
       ('ba100000-0000-4000-8000-' || lpad(c::text, 12, '0'))::uuid site,
       ('ba200000-0000-4000-8000-' || lpad((100*c+h)::text, 12, '0'))::uuid hall
from generate_series(1,10) c cross join generate_series(0,29) h;

insert into businesses(id,name)
select biz, 'Benchmark ' || c from fixture where h=0 on conflict (id) do nothing;
insert into sites(id,biz,name)
select site,biz,'Benchmark' from fixture where h=0 on conflict (id) do nothing;
insert into halls(id,biz,site,name,config)
select hall,biz,site,'Hall ' || (h+1),
       '{"days":[0,1,2,3,4,5,6],"open":480,"close":1320,"base":1000,"rules":[]}'
from fixture on conflict (id) do nothing;

insert into users(phone) values ('+70000000000') on conflict do nothing;
with slots as (
  select biz,hall,
         ('ba300000-0000-4000-8000-' || lpad((10000*c+n)::text, 12, '0'))::uuid id,
         timestamptz '2024-01-01 08:00:00+03'
           + (n/100)*interval '24 hours' + ((n%100)/30)*interval '1 hour' t
  from fixture join generate_series(0,9999) n on h=(n%100)%30
)
insert into bookings(id,biz,hall,phone,starts,ends,quote)
select id,biz,hall,'+70000000000',t,t+interval '1 hour','{"total":100000}'
from slots on conflict (id) do nothing;
commit;
analyze bookings;

select count(distinct biz) companies,count(distinct hall) halls,count(*) bookings
from bookings where id between 'ba300000-0000-4000-8000-000000010000'
                           and 'ba300000-0000-4000-8000-000000109999';
