create table subscriptions (
 id uuid primary key default gen_random_uuid(),biz uuid not null references businesses,
 name text not null default 'CRM',target text not null default 'mock', enabled boolean not null default true,
 types text[] not null default array['booking.created','booking.updated','booking.cancelled'],
 secret uuid not null default gen_random_uuid(),timeout int not null default 3000,
 attempts int not null default 5,backoff int not null default 2, unique(biz,id));
insert into subscriptions(biz) select id from businesses;
alter table events add column subscription uuid,add column history jsonb not null default '[]', add column exhausted boolean not null default false;
update events e set subscription=s.id from subscriptions s where e.biz=s.biz;
alter table events alter column subscription set not null, add foreign key (biz,subscription) references subscriptions(biz,id);
