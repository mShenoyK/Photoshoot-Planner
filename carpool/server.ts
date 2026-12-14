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
          : await query("select id from members where pin=$1", hash);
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
      "select id,name,avatar,core,exists(select 1 from app_admin where member_id=id) as admin from members join sessions on member=id where token=$1 and expires>now()",
      token,
    );
    if (!user) return fail("Please sign in.", 401);
    if (["users", "membership", "reset"].includes(a)) {
      if (!user.admin) return fail("Admin access required.", 403);
      if (a === "users")
        return res.json(
          await query(
            `select id,name,core,exists(select 1 from sessions where member=id and expires>now()) as active from members order by lower(name),id`,
          ),
        );
      const id = z.int().positive().parse(b.id);
      if (a === "membership") {
        const core = z.boolean().parse(b.core);
        const rows = await query(
          `with changed as (
          update members set core=$2 where id=$1 returning id
        ), cleanup as (
          update rides set passengers=array_remove(passengers,$1),live=case when owner=$1 then false else live end,version=version+1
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
      try {
        const rows = await query(
          `with changed as (
          update members set pin=$2 where id=$1 and pin<>$2 returning id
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
      if (a === "me") return res.json({ ...user, car });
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
where (not restricted or (select core from members where id=$1)) and ${a === "mine" ? "(owner=$1 or $1=any(passengers))" : "live and details->>'day'=$2"} order by ${a === "mine" ? "case when departure >= cutoff then departure end asc nulls last, departure desc" : "departure asc"}, r.id`,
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
      where id=$1 and owner=$2 and version=$3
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
    if (a === "toggle") {
      const rows = await query(
        "update rides set live=not live, version=version+1 where id=$1 and owner=$2 and (not restricted or (select core from members where id=$2)) and version=$3 returning id",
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
