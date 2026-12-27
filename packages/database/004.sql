alter table businesses add column hall_revision bigint not null default 0;
alter table bookings add unique (biz,id),
  add check (payment in ('unpaid','paid','refunded')),
  alter payment set not null, alter status set not null;
alter table ledger add column hall uuid,
  add foreign key (biz,booking) references bookings(biz,id),
  add foreign key (biz,hall) references halls(biz,id),
  alter biz set not null, alter booking set not null, alter amount set not null;
update ledger l set hall=k.hall from bookings k where k.id=l.booking;
-- Also populate writes by the previous API during rolling upgrades.
create function snapshot_hall() returns trigger language plpgsql as $$
begin
  select coalesce((select hall from ledger where booking=new.booking order by recorded limit 1),
    (select hall from bookings where id=new.booking)) into new.hall;
  return new;
end $$;
create trigger snapshot_hall before insert on ledger for each row execute function snapshot_hall();
alter table ledger alter hall set not null;
create index ledger_booking on ledger(booking);
create index ledger_report on ledger(biz,hall,recorded);
alter table events alter biz set not null;
create index events_recent on events(biz,created desc);
create index events_recover on events(published) where delivered is null and not exhausted;
create index session_expiry on sessions(expires);
