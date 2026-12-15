import * as push from "web-push";
import { readFileSync } from "node:fs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { randomBytes, createHmac } from "node:crypto";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
const { DATABASE_URL, PIN_SECRET, RENDER, PORT } = process.env;
if (!PIN_SECRET || (RENDER && !DATABASE_URL))
  throw Error("Missing configuration");
const db = DATABASE_URL
  ? new pg.Pool({ connectionString: DATABASE_URL })
  : new PGlite("data");
async function query(sql: string, ...values: unknown[]) {
  return (
    db instanceof PGlite
      ? await db.query(sql, values)
      : await db.query(sql, values)
  ).rows as Record<string, any>[];
}
await query(
  "create table if not exists members(id serial primary key,name text,avatar text,pin text unique not null)",
);
await query(
  "create table if not exists sessions(token text primary key,member int references members,expires timestamptz)",
);
await query(
  "create table if not exists rides(id serial primary key,owner int references members,details jsonb,live boolean,version int default 1)",
);
await query(
  "alter table rides add column if not exists passengers integer[] not null default '{}'",
);
await query(
  "create index if not exists rides_owner_latest on rides(owner,id desc)",
);
await query(
  "alter table members add column if not exists core boolean not null default false",
);
await query(
  "alter table rides add column if not exists restricted boolean not null default false",
);
await query(
  "create table if not exists app_admin(singleton boolean primary key check(singleton), member_id int references members)",
);
// Snapshot the initial assignment only once, even if the match is missing or ambiguous.
await query(
  `insert into app_admin(singleton,member_id)
select true,case when count(*)=1 then min(id) end from members where lower(trim(name))=lower($1)
on conflict do nothing`,
  "Mohith",
);
for (const statement of readFileSync("alerts.sql", "utf8").split("\n--\n"))
  await query(statement);
await query(
  "insert into push_config values(1,$1) on conflict do nothing",
  JSON.stringify(push.generateVAPIDKeys()),
);
const [{ keys }] = await query("select keys from push_config where id=1");
push.setVapidDetails(
  "https://tandem-carpool.onrender.com",
  keys.publicKey,
  keys.privateKey,
);
const subscription = z.object({
  endpoint: z
    .string()
    .max(2000)
    .url()
    .refine((value) => {
      const u = new URL(value);
      return (
        u.protocol === "https:" &&
        !u.port &&
        !u.username &&
        !u.password &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
          u.hostname,
        )
      );
    }),
  keys: z.object({
    p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
let draining = false;
async function deliver() {
  if (draining) return;
  draining = true;
  try {
    const jobs = await query(`with picked as (
 select alert,endpoint from deliveries where due<=now() and attempt<5 order by due limit 24 for update skip locked
 ), claimed as (update deliveries d set attempt=attempt+1,due=now()+interval '60 seconds'*(attempt+1)
 from picked p where p.alert=d.alert and p.endpoint=d.endpoint returning d.*)
 select c.*,a.title,a.body,a.id,coalesce(r.details->>'day',a.removed_day) as day,v.subscription
 from claimed c join alerts a on a.id=c.alert join devices v on v.endpoint=c.endpoint
 join sessions s on s.token=v.sid and s.member=a.recipient join members m on m.id=s.member
 left join rides r on r.id=a.ride where s.expires>now() and not m.deactivated and (not coalesce(r.restricted,a.core_only) or m.core)
 and a.created>now()-interval '1 hour'`);
    await Promise.all(
      jobs.map(
        async ({ subscription, endpoint, id, title, body, day, attempt }) => {
          try {
            await push.sendNotification(
              subscription,
              JSON.stringify({ id, title, body, day }),
              { TTL: 1800, timeout: 10000 },
            );
          } catch (error) {
            const code = (error as { statusCode?: number }).statusCode;
            if (code === 410 || code === 404) {
              await query("delete from devices where endpoint=$1", endpoint);
              return;
            }
            console.warn("Push delivery failed", code ?? "network");
            if (attempt < 5) return;
          }
          await query(
            "delete from deliveries where alert=$1 and endpoint=$2",
            id,
            endpoint,
          );
        },
      ),
    );
  } catch {
    console.error("Unable to process push deliveries");
  } finally {
    draining = false;
  }
}
setInterval(deliver, 15000).unref();
setInterval(async () => {
  try {
    await query("delete from alerts where created<now()-interval '30 days'");
    await query("delete from deliveries where attempt>=5");
    await query("delete from sessions where expires<now()");
  } catch {
    console.error("Alert cleanup failed");
  }
}, 3600000).unref();

const app = express();
if (RENDER) app.set("trust proxy", 1);
app.use(express.static("public"));
app.get("/health", async (_, res) => {
  const [state] = await query(
    "select member_id is not null as ready from app_admin",
  );
  res.set("X-Admin-Configured", String(state.ready));
  res.send("ok");
});
app.use(
  ["/login", "/register", "/reset"],
  rateLimit({
    windowMs: 900000,
    limit: 8,
    message: { error: "Too many attempts. Try again in 15 minutes." },
  }),
);
app.use("/deactivate", rateLimit({
  windowMs: 900000, limit: 8,
  message: {error:"Too many attempts. Try again in 15 minutes."}
}));
app.use(express.json({ limit: "1mb" }));
const field = z.string().trim().min(1).max(100);
const picture = z
  .string()
  .max(500000)
  .regex(/^(data:image\/jpeg;base64,[A-Za-z0-9+/]+=*)?$/);
const vehicle = z.object({
  make: field,
  plate: field,
  photo: picture,
  trim: z.enum(["Petrol", "Diesel", "EV"]),
});
const trip = z.object({
  day: z.iso.date(),
  time: z.iso.time({ precision: -1 }),
  start: z.enum(["Udupi - Jodukatte", "Udupi - Kinnimulky"]),
  end: z.literal("Infosys Nethra (Mudipu)"),
  seats: z.coerce.number().int().min(3).max(6),
});
function pinHash(value: unknown) {
  return createHmac("sha256", PIN_SECRET!)
    .update(
      z
        .string()
        .regex(/^\d{4}$/)
        .parse(value),
    )
    .digest("hex");
}
app.post("/:action", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const fail = (error: string, status = 400) =>
    res.status(status).json({ error });
  if (!req.is("application/json")) return fail("Expected JSON");
  const a = req.params.action,
    b = req.body;
  const token =
    req.headers.cookie?.match(/(?:^|; )sid=([a-f0-9]{64})/)?.[1] || "";
  try {
    if (a === "login" || a === "register") {
      const hash = pinHash(b.pin);
      const [user] =
        a === "register"
          ? await query(
              "insert into members(name,avatar,pin) values($1,$2,$3) on conflict do nothing returning id",
              field.parse(b.name),
              picture.parse(b.avatar),
              hash,
            )
          : await query("select id,deactivated,notify_disabled from members where pin=$1", hash);
      if (user?.deactivated)
        return fail(user.notify_disabled ? "Your Tandem account was deactivated. Your rides and bookings have been removed. Contact the admin for help." : "PIN not recognized.");
      if (!user)
        return fail(
          a === "register" ? "Choose a different PIN." : "PIN not recognized.",
        );
      const sid = randomBytes(32).toString("hex");
      await query(
        "insert into sessions values($1,$2,now()+interval '7 days')",
        sid,
        user.id,
      );
      res.cookie("sid", sid, {
        httpOnly: true,
        sameSite: "lax",
        secure: !!RENDER,
        maxAge: 604800000,
      });
      return res.json({});
    }
    if (a === "logout") {
      await query("delete from sessions where token=$1", token);
      res.clearCookie("sid");
      return res.json({});
    }
    const [user] = await query(
      "select id,name,avatar,core,exists(select 1 from app_admin where member_id=id) as admin from members join sessions on member=id where token=$1 and expires>now() and not deactivated",
      token,
    );
    if (!user) return fail("Please sign in.", 401);
    if (
      ["book", "cancel", "create", "modify", "publish", "unpublish", "membership", "deactivate"].includes(a)
    )
      res.once("finish", deliver);
    if (a === "subscribe") {
      const sub = subscription.parse(b);
      await query(
        `insert into devices values($1,$2,$3) on conflict(endpoint) do update set sid=excluded.sid,subscription=excluded.subscription`,
        sub.endpoint,
        token,
        JSON.stringify(sub),
      );
      return res.json({});
    }
    if (a === "unsubscribe") {
      await query("delete from devices where sid=$1", token);
      return res.json({});
    }
    if (a === "alerts") {
      const watches = await query(
        `select target from watches where member=$1 and (target>=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD') and target not like 'ride:%' or exists(select 1 from rides where live and 'ride:'||id=target and (not restricted or $2) and details->>'day'>=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD')))`,
        user.id,
        user.core,
      );
      const items = await query(
        `select a.id,title,body,created,coalesce(r.details->>'day',a.removed_day) as day from alerts a left join rides r on r.id=a.ride where recipient=$1 and (not coalesce(r.restricted,a.core_only) or $2) order by a.id desc limit 50`,
        user.id,
        user.core,
      );
      return res.json({ items, targets: watches.map((w) => w.target) });
    }
    if (a === "watch") {
      const target = b.id
        ? "ride:" + z.int().positive().parse(b.id)
        : z.iso.date().parse(b.day);
      if (!z.boolean().parse(b.enabled))
        await query(
          "delete from watches where member=$1 and target=$2",
          user.id,
          target,
        );
      else {
        if (b.id) {
          const [ride] = await query(
            `select id from rides where id=$1 and live and owner<>$2 and not ($2=any(passengers)) and (not restricted or $3) and cardinality(passengers)=(details->>'seats')::int`,
            b.id,
            user.id,
            user.core,
          );
          if (!ride)
            return fail(
              "Ride availability changed. Refresh to check seats.",
              409,
            );
        }
        await query(
          "insert into watches values($1,$2) on conflict do nothing",
          user.id,
          target,
        );
      }
      return res.json({});
    }
    if (a === "cancel") {
      const rows = await query(
        `update rides set passengers=array_remove(passengers,$1)
 where id=$2 and $1=any(passengers) and (not restricted or $3)
 and (details->>'day')||' '||(details->>'time')>=to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI') returning id`,
        user.id,
        z.int().positive().parse(b.id),
        user.core,
      );
      return rows.length
        ? res.json({})
        : fail("This reservation cannot be cancelled.", 409);
    }

    if (["users", "membership", "reset", "deactivate"].includes(a)) {
      if (!user.admin) return fail("Admin access required.", 403);
      if (a === "users")
        return res.json(
          await query(
            `select id,name,core,deactivated,not deactivated and exists(select 1 from sessions where member=id and expires>now()) as active from members order by lower(name),id`,
          ),
        );
      const id = z.int().positive().parse(b.id);
      if (a === "membership") {
        const core = z.boolean().parse(b.core);
        const rows = await query(
          `with changed as (
          update members set core=$2 where id=$1 and not deactivated returning id
        ), cleanup as (
          update rides set passengers=case when owner=$1 then array[]::integer[] else array_remove(passengers,$1) end,live=case when owner=$1 then false else live end,version=version+1
          where restricted and not $2 and (owner=$1 or $1=any(passengers)) and exists(select 1 from changed)
        ) select id from changed`,
          id,
          core,
        );
        return rows.length ? res.json({}) : fail("Account not found.");
      }
      if (id === user.id) return fail("Select another account.");
      const [admin] = await query(
        "select id from members where id=$1 and pin=$2",
        user.id,
        pinHash(b.current),
      );
      if (!admin) return fail("Check your admin PIN.", 403);
      if (a === "deactivate") {
        const notify = z.boolean().parse(b.notify);
        if (b.confirmed !== true) return fail("Confirm deactivation first.");
        const [result] = await query("select tandem_disable($1,$2) as subscriptions", id, notify);
        if (!result.subscriptions) return fail("Account unavailable or already deactivated.",409);
        const finalNotice = JSON.stringify({
          id: "account-disabled",
          title: "Account Deactivated",
          body: "Your Tandem account was deactivated. Your rides and bookings have been removed.",
          day: ""
        });
        const results = await Promise.allSettled(
          (result.subscriptions as z.infer<typeof subscription>[]).map(device =>
            push.sendNotification(device, finalNotice, {TTL: 3600, timeout: 8000})
          )
        );
        return res.json({pushAccepted: results.some(r => r.status === "fulfilled")});
      }
      try {
        const rows = await query(
          `with changed as (
          update members set pin=$2 where id=$1 and not deactivated and pin<>$2 returning id
        ), revoked as (delete from sessions where member in(select id from changed))
        select id from changed`,
          id,
          pinHash(b.pin),
        );
        return rows.length ? res.json({}) : fail("Choose a different PIN.");
      } catch (error) {
        if ((error as { code?: string }).code === "23505")
          return fail("Choose a different PIN.");
        throw error;
      }
    }
    if (a === "me" || a === "create") {
      // A driver's most recently saved ride supplies their car, including pre-upgrade listings.
      const [last] = await query(
        "select details from rides where owner=$1 order by id desc limit 1",
        user.id,
      );
      const car = last ? vehicle.parse(last.details) : null;
      if (a === "me")
        return res.json({
          ...user,
          car,
          pushKey: keys.publicKey,
          subscribed: !!(
            await query("select 1 from devices where sid=$1", token)
          ).length,
        });
      const restricted =
        z.enum(["everyone", "core"]).default("everyone").parse(b.audience) ===
        "core";
      if (restricted && !user.core)
        return fail("Only Core members can share with the Core group.", 403);
      const selected = b.make === undefined && car ? car : vehicle.parse(b);
      await query(
        "insert into rides(owner,details,live,restricted) values($1,$2,$3,$4)",
        user.id,
        JSON.stringify({ ...selected, ...trip.parse(b) }),
        z.boolean().parse(b.live),
        restricted,
      );
      return res.json({ car: selected });
    }
    if (a === "book") {
      // PostgreSQL rechecks all predicates after waiting for a concurrent row update.
      const rows = await query(
        `update rides set passengers=array_append(passengers,$1::int)
where id=$2 and (not restricted or (select core from members where id=$1)) and live and owner<>$1 and not ($1=any(passengers))
and cardinality(passengers)<(details->>'seats')::int returning id`,
        user.id,
        z.int().positive().parse(b.id),
      );
      return rows.length
        ? res.json({})
        : fail("Booking unavailable. Check the updated ride list.", 409);
    }
    if (a === "find" || a === "mine")
      return res.json(
        await query(
          `select r.id,restricted,jsonb_set(details,'{seats}',to_jsonb((details->>'seats')::int-cardinality(passengers))) as details,
array(select passenger.name from unnest(r.passengers) with ordinality as seat(member_id,pos)
  join members passenger on passenger.id=seat.member_id order by seat.pos) as confirmed,
$1=any(passengers) as booked,live,version,name,avatar,owner=$1 as mine, departure < cutoff as past
from rides r join members m on owner=m.id
cross join lateral (select (r.details->>'day') || ' ' || (r.details->>'time') as departure,
  to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI') as cutoff) schedule
where (not restricted or (select core from members where id=$1)) and ${a === "mine" ? "live and (owner=$1 or $1=any(passengers))" : "live and details->>'day'=$2"} order by ${a === "mine" ? "case when departure >= cutoff then departure end asc nulls last, departure desc" : "departure asc"}, r.id`,
          user.id,
          ...(a === "mine" ? [] : [z.iso.date().parse(b.day)]),
        ),
      );
    if (a === "modify") {
      const { id, version, audience, ...changes } = trip
        .pick({ start: true, time: true })
        .partial()
        .extend({
          audience: z.enum(["core", "everyone"]).optional(),
          id: z.int().positive(),
          version: z.int().positive(),
        })
        .strict()
        .parse(b);
      if (!audience && !Object.keys(changes).length)
        return fail("Choose a starting point, time or audience.");
      const rows = await query(
        `update rides set details=details || $4::jsonb, restricted=coalesce($5::boolean,restricted),version=version+1
      where id=$1 and owner=$2 and version=$3 and live
      and (not (restricted or coalesce($5,false)) or (select core from members where id=$2))
      and ($5 is not true or passengers <@ array(select id from members where core)) returning id`,
        id,
        user.id,
        version,
        JSON.stringify(changes),
        audience === undefined ? null : audience === "core",
      );
      return rows.length
        ? res.json({})
        : fail(
            "Ride changed or unavailable. Core sharing requires all passengers to be Core members. Reopen My Rides and try again.",
            409,
          );
    }
    if (a === "drafts") {
      return res.json(await query(
        `select id,version,details->>'day' as day,details->>'time' as time,
                details->>'start' as start, restricted
         from rides where owner=$1 and not live and version=1 and cardinality(passengers)=0
         and (not restricted or $2) order by day,time`,user.id,user.core
      ));
    }
    if (a === "publish" || a === "unpublish") {
      if (a === "unpublish" && b.confirmed !== true)
        return fail("Confirm unpublishing first.");
      const rows = await query(
        a === "publish"
          ? `update rides set live=true, version=version+1
             where id=$1 and owner=$2 and version=$3 and version=1 and not live
             and cardinality(passengers)=0 and (not restricted or (select core from members where id=$2)) returning id`
          : `update rides set live=false, passengers='{}'::integer[], version=version+1
             where id=$1 and owner=$2 and version=$3 and live
             and (not restricted or (select core from members where id=$2)) returning id`,
        z.int().parse(b.id),
        user.id,
        z.int().parse(b.version),
      );
      return rows.length
        ? res.json({})
        : fail("Ride unavailable or changed. Refresh your plans.", 409);
    }
    return fail("Unknown action");
  } catch (e) {
    if (e instanceof z.ZodError)
      return fail("Check your entries and photo size.");
    return fail("Unable to save or retrieve data.", 500);
  }
});
app.listen(Number(PORT || 3000));
