create extension btree_gist;
create table users(phone text primary key);
create table sessions(id uuid primary key default gen_random_uuid(),phone text references users,expires timestamptz default now()+interval '1 day');
create table businesses(id uuid primary key default gen_random_uuid(), name text not null, zone text default 'Europe/Moscow', currency text default 'RUB', secret uuid default gen_random_uuid(), enabled boolean default true);
create table memberships(biz uuid references businesses, phone text references users,primary key(biz,phone));
create table sites(id uuid primary key default gen_random_uuid(),biz uuid references businesses,name text,unique(biz,id));
create table halls(id uuid primary key default gen_random_uuid(),biz uuid references businesses,site uuid,name text,config jsonb,unique(biz,id),foreign key(biz,site) references sites(biz,id));
create table promos(biz uuid references businesses,code text,discount jsonb,until date, primary key(biz,code));
create table bookings(
 id uuid primary key default gen_random_uuid(),biz uuid not null,hall uuid not null,phone text references users,series uuid,
 starts timestamptz not null,ends timestamptz not null,check(ends>starts),
 quote jsonb not null, status text default 'confirmed' check(status in ('confirmed','arrived','cancelled')),
 payment text default 'unpaid',version int default 1,
 foreign key(biz,hall) references halls(biz,id),
 exclude using gist(hall with =,tstzrange(starts,ends,'[)') with &&) where(status!='cancelled'));
create index calendar on bookings(biz,starts);
create index history on bookings(phone,starts);
create index recurring on bookings(series);
create table ledger(biz uuid, booking uuid references bookings, amount int, recorded timestamptz default now());
create table requests(actor text, key text, payload text,result jsonb,primary key(actor,key));
create table events(id uuid primary key default gen_random_uuid(),biz uuid,body jsonb,created timestamptz default now(),published timestamptz,delivered timestamptz, attempts int default 0,error text,next_try timestamptz default now());
create index pending on events(next_try) where published is null;
create table receipts(id uuid primary key,body jsonb);
create table audit(actor text,action text,biz uuid,recorded timestamptz default now());
insert into users values ('+79990000001'),('+79990000002'),('+79990000003');
insert into businesses(id,name) values ('11111111-1111-4111-8111-111111111111','Ипанема'),('22222222-2222-4222-8222-222222222222','Ритм');
insert into memberships select id,case when name='Ипанема' then '+79990000001' else '+79990000003' end from businesses;
insert into sites(biz,name) select id,unnest(array['Центр','Парк']) from businesses;
insert into halls(biz,site,name,config)
select b.id,s.id,'Зал '||lpad(i::text,2,'0'),jsonb_build_object('days',array[1,2,3,4,5,6,0],'open',480,'close',1320,'base',1000,'rules','[{"days":[1,2,3,4,5,6,0],"from":1080,"to":1320,"min":0,"rate":1500}]'::jsonb)
from businesses b cross join lateral generate_series(1,case when b.name='Ипанема' then 30 else 2 end) i cross join sites s where s.biz=b.id and s.name=case when i%2=1 then 'Центр' else 'Парк' end;
insert into promos select id,'DANCE10','{"kind":"percent","value":10}',current_date+365 from businesses;
with slots as(select *,row_number() over(order by name) n from halls), times as(select *, (date_trunc('day',now() at time zone 'Europe/Moscow')+((8+(n*3+d)%8+k*5)||' hours')::interval+d*interval '1 day') at time zone 'Europe/Moscow' t from slots cross join generate_series(0,5)d cross join generate_series(0,1)k)
insert into bookings(biz,hall,phone,starts,ends,quote)
select biz,id,'+79990000002',t,t+interval '1 hour',jsonb_build_object('total',case when extract(hour from t at time zone 'Europe/Moscow')>=18 then 150000 else 100000 end) from times;
