alter table halls add column archived boolean not null default false;
alter table subscriptions add column archived boolean not null default false,
  add constraint archive_disables_delivery check (not archived or not enabled);

-- A new charge belongs to the current hall. Reverse the last charge, even after a move.
alter table ledger add column entry bigint generated always as identity;
create or replace function snapshot_hall() returns trigger language plpgsql as $$
begin
  if (select payment='paid' from bookings where id=new.booking) then
    select hall into new.hall from ledger where booking=new.booking order by entry desc limit 1;
  end if;
  if new.hall is null then
    select hall into new.hall from bookings where id=new.booking;
  end if;
  return new;
end $$;
create index events_failed on events(biz,created desc,id desc) where exhausted and delivered is null;
