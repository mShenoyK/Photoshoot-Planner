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
const app = express();
if (RENDER) app.set("trust proxy", 1);
app.use(express.static("public"));
app.get("/health", async (_, res) => {
  await query("select 1");
  res.send("ok");
});
app.use(
  ["/login", "/register"],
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
  start: field,
  end: field,
  seats: z.coerce.number().int().min(1).max(12),
});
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
      const hash = createHmac("sha256", PIN_SECRET!)
        .update(
          z
            .string()
            .regex(/^\d{4}$/)
            .parse(b.pin),
        )
        .digest("hex");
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
      "select id,name,avatar from members join sessions on member=id where token=$1 and expires>now()",
      token,
    );
    if (!user) return fail("Please sign in.", 401);
    if (a === "me" || a === "create") {
      // A driver's most recently saved ride supplies their car, including pre-upgrade listings.
      const [last] = await query(
        "select details from rides where owner=$1 order by id desc limit 1",
        user.id,
      );
      const car = last ? vehicle.parse(last.details) : null;
      if (a === "me") return res.json({ ...user, car });
      const selected = b.make === undefined && car ? car : vehicle.parse(b);
      await query(
        "insert into rides(owner,details,live) values($1,$2,$3)",
        user.id,
        JSON.stringify({ ...selected, ...trip.parse(b) }),
        z.boolean().parse(b.live),
      );
      return res.json({ car: selected });
    }
    if (a === "book") {
      // PostgreSQL rechecks all predicates after waiting for a concurrent row update.
      const rows = await query(
        `update rides set passengers=array_append(passengers,$1::int)
where id=$2 and live and owner<>$1 and not ($1=any(passengers))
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
          `select r.id,jsonb_set(details,'{seats}',to_jsonb((details->>'seats')::int-cardinality(passengers))) as details,
array(select passenger.name from unnest(r.passengers) with ordinality as seat(member_id,pos)
  join members passenger on passenger.id=seat.member_id order by seat.pos) as confirmed,
$1=any(passengers) as booked,live,version,name,avatar,owner=$1 as mine from rides r join members m on owner=m.id where ${a === "mine" ? "(owner=$1 or $1=any(passengers))" : "live and details->>'day'=$2"} order by details->>'day' ${a === "mine" ? "desc" : "asc"},details->>'time'`,
          user.id,
          ...(a === "mine" ? [] : [z.iso.date().parse(b.day)]),
        ),
      );
    if (a === "toggle") {
      const rows = await query(
        "update rides set live=not live, version=version+1 where id=$1 and owner=$2 and version=$3 returning id",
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
