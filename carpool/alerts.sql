create table if not exists push_config(id int primary key, keys jsonb not null);
--
create table if not exists devices(endpoint text primary key, sid text references sessions(token) on delete cascade, subscription jsonb not null);
--
create table if not exists watches(member int references members, target text, primary key(member,target));
--
create table if not exists alerts(id serial primary key, recipient int references members, ride int references rides, title text, body text, created timestamptz default now());
--
create index if not exists alerts_recipient on alerts(recipient,id desc);
--
create table if not exists deliveries(alert int references alerts on delete cascade,endpoint text references devices on delete cascade,attempt int default 0, due timestamptz default now(),primary key(alert,endpoint));
--
create or replace function tandem_alerts() returns trigger language plpgsql as $$
declare
 d text:=new.details->>'day';
 info text:=d||' · '||(new.details->>'time')||' IST · '||(new.details->>'start');
 remaining int:=(new.details->>'seats')::int-cardinality(new.passengers);
 opened boolean:=new.live and (tg_op='INSERT' or not old.live or (old.restricted and not new.restricted));
 changed boolean:=tg_op='UPDATE' and (old.live or new.live) and (old.live<>new.live or old.restricted<>new.restricted or old.details<>new.details);
 future boolean:=d||' '||(new.details->>'time')>=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI');
 actor int;
 driver_title text;
begin
 if tg_op='UPDATE' and new.live and old.passengers<>new.passengers then
   if cardinality(new.passengers)>cardinality(old.passengers) then
     actor:=new.passengers[cardinality(new.passengers)];
     driver_title:=case when remaining=0 then 'Seat Confirmed · Fully Booked' else 'Seat Confirmed' end;
     delete from watches where member=actor and target='ride:'||new.id;
   else
     select p into actor from unnest(old.passengers) p where not (p=any(new.passengers)) limit 1;
     driver_title:='Seat Cancelled';
   end if;
 end if;
 with events as (
   select new.owner as recipient,driver_title as title,m.name||' · '||info as body from members m where m.id=actor
   union all
   select m.id,
    case when opened then 'Ride Published' when not new.live then 'Ride Unpublished' else 'Ride Updated' end,
    case when not new.live then 'Your confirmed seat has been cancelled. ' else '' end||
    info||case when new.restricted then ' · Core Group Only' else ' · Everyone' end
   from members m where changed and m.id=any(case when new.live then new.passengers else old.passengers end) and (not new.restricted or m.core)
   union all
   select m.id,
     case when w.target=d then 'New Ride Available'
          when new.live and remaining>0 and (opened or driver_title='Seat Cancelled') then 'Seat Available'
          when not new.live then 'Ride Unpublished' else 'Ride Updated' end,
     info
   from watches w join members m on m.id=w.member
   where m.id<>new.owner and not(m.id=any(new.passengers)) and (not new.restricted or m.core)
   and ((future and w.target=d and opened and (tg_op='INSERT' or not old.live or not m.core))
     or (w.target='ride:'||new.id and (changed or (future and new.live and remaining=1 and driver_title='Seat Cancelled'))))
 ), saved as (
   insert into alerts(recipient,ride,title,body)
   select distinct on(recipient) recipient,new.id,title,body from events order by recipient,title desc returning id,recipient
 )
 insert into deliveries(alert,endpoint)
 select saved.id,devices.endpoint from saved join sessions on sessions.member=saved.recipient
 join devices on devices.sid=sessions.token where expires>now();
 if not new.live then
   delete from watches where target='ride:'||new.id;
 end if;
 return new;
end $$;
--
create or replace trigger tandem_ride_changes after insert or update on rides for each row execute function tandem_alerts();
