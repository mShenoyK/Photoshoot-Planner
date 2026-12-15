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
 if tg_op='UPDATE' and future and new.live and old.passengers<>new.passengers then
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

--
alter table members add column if not exists deactivated boolean not null default false;
--
alter table members add column if not exists notify_disabled boolean not null default false;
--
alter table alerts add column if not exists removed_day text;
--
alter table alerts add column if not exists core_only boolean not null default false;
--
create or replace function tandem_disable(target_id int, send_notice boolean)
returns jsonb language plpgsql as $$
declare
  endpoints jsonb := '[]'::jsonb;
begin
  update members set deactivated=true, core=false, notify_disabled=send_notice
    where id=target_id and not deactivated
      and not exists(select 1 from app_admin where member_id=target_id);
  if not found then return null; end if;

  if send_notice then
    select coalesce(jsonb_agg(d.subscription),'[]'::jsonb) into endpoints
    from devices d join sessions s on s.token=d.sid
    where s.member=target_id and s.expires>now();
  end if;
  delete from sessions where member=target_id;
  delete from watches where member=target_id;
  delete from alerts where recipient=target_id;

  -- Lock the affected rides before snapshotting cancellation recipients.
  perform id from rides where owner=target_id or target_id=any(passengers) order by id for update;
  delete from alerts a using rides r where a.ride=r.id and r.owner=target_id;
  -- Normal ride triggers queue passenger, driver and seat availability alerts.
  update rides set live=false, passengers=array[]::integer[], version=version+1
    where owner=target_id and live and
      (details->>'day')||' '||(details->>'time') >= to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI');
  -- Preserve new alerts and pending deliveries independently of deleted rides.
  update alerts a set removed_day=r.details->>'day',core_only=r.restricted,ride=null
    from rides r where a.ride=r.id and r.owner=target_id;
  delete from watches w using rides r where r.owner=target_id and w.target='ride:'||r.id;
  delete from rides where owner=target_id;
  update rides set passengers=array_remove(passengers,target_id)
    where target_id=any(passengers);
  return endpoints;
end $$;
--
create or replace function tandem_guard_member() returns trigger language plpgsql as $$
declare
  actor_id int;
begin
  if tg_op='INSERT' then
    actor_id:=new.owner;
  elsif cardinality(new.passengers)>cardinality(old.passengers) then
    actor_id:=new.passengers[cardinality(new.passengers)];
  else
    return new;
  end if;
  perform id from members where id=actor_id and not deactivated for share;
  if not found then raise exception 'Account unavailable'; end if;
  return new;
end $$;
--
create or replace trigger tandem_guard_ride before insert or update on rides for each row execute function tandem_guard_member();
