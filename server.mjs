import { coaching } from "./coaching.mjs";
import { buildSync } from "esbuild";
import "./public/pricing.js";
import "./public/baking.js";
import recipeMeasure from "./public/converter.js";
import express from "express";
import pg from "pg";
import { DatabaseSync } from "node:sqlite";
import { isIP } from "node:net";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
const app = express(),
  env = process.env,
  users = ["Prathiksha", "Mohith"],
  tokens = new Map(),
  tries = Object.create(null);
const admin = "Mohith";
const hintKey = randomBytes(32);
const recentNetworks = new Map();
const day = 86400000;

// A network match is a short-lived display hint only. Never authorize by IP.
function networkKey(req) {
  const ip = env.RENDER
    ? req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim()
    : req.socket.remoteAddress;
  return isIP(ip) ? createHmac("sha256", hintKey).update(ip).digest("hex") : null;
}
function remember(req, res, profiles, who) {
  res.cookie("lastProfile", String(profiles.indexOf(who)), {
    sameSite: "strict", httpOnly: true, maxAge: 90 * day,
    secure: !!env.RENDER || req.headers["x-forwarded-proto"] === "https",
  });
  const key = networkKey(req);
  if (!key) return;
  const now = Date.now();
  for (const [k, hint] of recentNetworks)
    if (hint.until <= now) recentNetworks.delete(k);
  const previous = recentNetworks.get(key);
  const shared = previous && previous.user !== who;
  recentNetworks.set(key, {
    user: shared ? null : who,
    until: shared ? previous.until : now + day,
  });
}
function loginOptions(req, profiles) {
  const index = req.headers.cookie?.match(/(?:^|; *)lastProfile=(\d+)(?:;|$)/)?.[1];
  const hint = recentNetworks.get(networkKey(req));
  const recent = hint?.until > Date.now() ? hint.user : null;
  return { profiles, preferred: profiles[index] || recent || null };
}
if (env.RENDER && !env.DATABASE_URL) throw Error("Database required");
const pool = env.DATABASE_URL
    ? new pg.Pool({ connectionString: env.DATABASE_URL })
    : null,
  db = pool ? null : new DatabaseSync(env.DB_FILE || "bakery.sqlite");
async function sql(q, ...args) {
  if (pool) return (await pool.query(q, args)).rows;
  return db.prepare(q.replace(/\$\d/g, "?")).all(...args);
}
await sql(
  "CREATE TABLE IF NOT EXISTS bakery(id integer primary key, data text, version integer)",
);
const get = async () => (await sql("SELECT * FROM bakery WHERE id=1"))[0];
if (!(await get())) {
  let accounts = {};
  for (let u of users) {
    let pin = env[u.toUpperCase() + "_PIN"],
      salt = randomBytes(16).toString("hex");
    if (!/^\d{6}$/.test(pin)) throw Error("Set both six-digit PIN variables");
    accounts[u] = {
      needsSetup: true,
      salt,
      hash: scryptSync(pin, salt, 32).toString("hex"),
    };
  }
  await sql(
    "INSERT INTO bakery VALUES(1,$1,0)",
    JSON.stringify({
      accounts,
      items: [],
      recipes: [],
      orders: [],
      expenses: [],
      tasks: [],
      history: [],
    }),
  );
}
app.get("/healthz", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const [state] = await sql("SELECT version FROM bakery WHERE id=1");
    res.sendStatus(state ? 200 : 503);
  } catch {
    res.sendStatus(503);
  }
});
const menus = buildSync({
  entryPoints: ["menus.mjs"],
  bundle: true,
  write: false,
  minify: true,
  legalComments: "inline",
  target: "es2022",
}).outputFiles[0].contents;
app.get("/menus.js", (_req, res) => res.type("js").send(Buffer.from(menus)));
app.use(express.json(), express.static("public"));
for (let font of ["nunito", "fraunces"])
  app.use(
    "/" + font,
    express.static("node_modules/@fontsource/" + font + "/files"),
  );
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
function check(ok, msg = "Check the values entered") {
  if (!ok) throw Error(msg);
}
function number(v, min = 0) {
  check(Number.isFinite(v) && v >= min && v <= 1e8);
  return v;
}
app.post("/api", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    check(req.is("application/json"));
    const { action, user, pin, version, x = {}, i } = req.body,
      row = await get(),
      d = JSON.parse(row.data),
      { accounts, items, recipes, orders } = d,
      profiles = Object.keys(accounts);
    let token = req.headers.cookie?.match(/(?:^|; )sid=([a-f0-9]+)/)?.[1],
      session = tokens.get(token);
    if (action === "logout") {
      tokens.delete(token);
      res.clearCookie("sid");
      return res.json(loginOptions(req, profiles));
    }
    if (action === "register")
      return res.status(403).json({ error: "Ask the admin to create an account." });
    if (action === "login") {
      const credential = pin;
      check(profiles.includes(user));
      let a = accounts[user],
        attempts = (tries[user] = (tries[user] || []).filter(
          (t) => Date.now() - t < 900000,
        ));
      check(attempts.length < 5, "Too many attempts. Try again in 15 minutes.");
      attempts.push(Date.now());
      check(
        typeof credential === "string" &&
          /^\d{6}$/.test(credential) &&
          timingSafeEqual(
            scryptSync(credential, a.salt, 32),
            Buffer.from(a.hash, "hex"),
          ),
        "Incorrect PIN",
      );
      const setup = a.needsSetup ?? credential === env[user.toUpperCase() + "_PIN"];
      tries[user] = [];
      tokens.delete(token);
      token = randomBytes(32).toString("hex");
      tokens.set(
        token,
        (session = {
          user,
          hash: a.hash,
          setup,
          until: Date.now() + (setup ? 600000 : 43200000),
        }),
      );
      res.cookie("sid", token, {
        sameSite: "strict",
        httpOnly: true,
        secure: !!env.RENDER || req.headers["x-forwarded-proto"] === "https",
      });
    }
    if (
      !session ||
      session.until < Date.now() ||
      session.hash !== accounts[session.user].hash
    )
      return res.status(401).json(loginOptions(req, profiles));
    let who = session.user;
    if (session.setup && action !== "setup") {
      if (action === "read" || action === "login")
        return res.json({ setup: true, who, version: row.version });
      return res.status(403).json({ error: "Set your PIN first." });
    }
    if (action === "setup")
      check(
        session.setup && user === who && pin === req.body.confirmPin,
        "Your PINs must match.",
      );
    d.conversations ??= {};

    if (action === "createAccount" && who !== admin)
      return res.status(403).json({ error: "Only the admin can create accounts." });
    if (!["login", "read"].includes(action)) {
      const stale = "Records changed. Reload before saving.";
      check(version === row.version, stale);
      check(i === undefined || (Number.isInteger(i) && i >= 0));
      const name = (x = req.body.x) => {
        check(
          typeof x.name === "string" && x.name.trim() && x.name.length <= 90,
        );
        return x.name.trim();
      };
      const date = (x = req.body.x) => {
        check(
          /^\d{4}-\d\d-\d\d$/.test(x.date) &&
            new Date(x.date).toISOString().startsWith(x.date),
        );
        return x.date;
      };
      const save = (arr, obj) => {
        check(i === undefined || arr[i]);
        check(
          !arr.some(
            (r, j) =>
              i !== j && r.name.toLowerCase() === obj.name.toLowerCase(),
          ),
          "Name already exists",
        );
        arr[i ?? arr.length] = obj;
      };
      switch (action) {
        case "catalogue": {
          const line = (value, limit, required = true) => {
            check(typeof value === "string" && value.length <= limit &&
              (!required || value.trim()), "Check your menu details.");
            return value.trim();
          };
          check(Array.isArray(x.items) && x.items.length <= 60);
          d.catalogue = {
            note: line(x.note, 42),
            contact: line(x.contact, 36),
            items: x.items.map(item => {
              check(typeof item.available === "boolean" &&
                Number.isFinite(item.price) && item.price >= 0.01 &&
                item.price <= 999999 && Number(item.price.toFixed(2)) === item.price,
                "Enter a valid pack price.");
              return {
                available: item.available, price: item.price,
                name: line(item.name, 90), quantity: line(item.quantity, 24),
                highlight: line(item.highlight, 110, false),
              };
            }),
          };
          break;
        }
        case "chat": {
          check(
            typeof x.question === "string" &&
              x.question.trim() &&
              x.question.length <= 2000 &&
              typeof x.answer === "string" &&
              x.answer.length <= 65000 &&
              typeof x.topic === "string" &&
              x.topic.length < 50,
          );
          const log = (d.conversations[who] ??= []);
          let answer = x.answer;
          if (
            x.coach === true &&
            x.topic.startsWith("advice-") &&
            env.OPENAI_API_KEY
          ) {
            if (!session.coachingAt || Date.now() - session.coachingAt > 5000) {
              session.coachingAt = Date.now();
              const suggestion = await coaching(
                x.question,
                x.answer.split("\n\nGeneral guidance")[0],
                log.at(-1)?.[2]?.startsWith("advice-")
                  ? log.at(-1)[0]
                  : undefined,
              );
              if (suggestion) answer += "\n\nAI advice\n" + suggestion;
            }
          }
          log.push([x.question, answer, x.topic, new Date()]);
          break;
        }
        case "createAccount": {
          const label = name();
          check(/^[\p{L}][\p{L}\p{M} .'-]{0,31}$/u.test(label) &&
            !(label in Object.prototype), "Enter a name of up to 32 letters.");
          check(!profiles.some(u => u.toLowerCase() === label.toLowerCase()),
            "This account already exists.");
          check(typeof pin === "string" && /^\d{6}$/.test(pin), "Enter a six-digit temporary PIN.");
          const salt = randomBytes(16).toString("hex");
          accounts[label] = {
            needsSetup: true, salt,
            hash: scryptSync(pin, salt, 32).toString("hex"),
          };
          profiles.push(label);
          break;
        }
        case "setup":
        case "pin": {
          check(
            profiles.includes(user) &&
              (who === user || who === admin) &&
              typeof pin === "string" &&
              /^\d{6}$/.test(pin),
          );
          let a = accounts[user];
          check(
            scryptSync(pin, a.salt, 32).toString("hex") !== a.hash &&
              pin !== env[user.toUpperCase() + "_PIN"],
            "Choose a different six-digit PIN.",
          );
          a.salt = randomBytes(16).toString("hex");
          a.needsSetup = who !== user;
          a.hash = scryptSync(pin, a.salt, 32).toString("hex");
          for (let [k, v] of tokens)
            if (v.user === user && k !== token) tokens.delete(k);
          break;
        }
        case "formula": {
          check(
            Array.isArray(x.lines) &&
              x.lines.length > 0 &&
              x.lines.length <= 200,
            "Include at least one ingredient.",
          );
          const parts = items.map(() => 0),
            measures = {}, entries = {};
          for (const line of x.lines) {
            check(
              typeof line.name === "string" &&
                line.name.trim() &&
                line.name.length <= 90 &&
                Object.hasOwn(Pricing.units, line.unit),
            );
            const label = line.name.trim();
            let j = items.findIndex(
              (t) => t.name.toLowerCase() === label.toLowerCase(),
            );
            const amount = number(line.amount, 0.000001);
            const override = line.override == null ? undefined : number(line.override, 1e-9);
            if (override != null) check(Pricing.units[line.unit][0] === "ml");
            const result = recipeMeasure(label, items[j], amount, line.unit, override);
            check(result.value > 0, "Check the conversion for " + label);
            const base = result.target;
            if (j < 0) {
              j = items.length;
              items.push({
                name: label,
                unit: base,
                packUnit: base,
                pack: 1,
                price: 0,
                qty: 0,
                low: 0,
                pending: true,
              });
            }
            check(items[j].unit === base, "Use a compatible unit for " + label);
            check(!parts[j], "Combine duplicate rows for " + label);
            parts[j] = number(result.value, 1e-9);
            const converted = Pricing.units[line.unit][0] !== base || override != null;
            measures[j] = converted ? base : line.unit;
            if (converted) entries[j] = { amount, unit: line.unit, override };
          }
          let inputs = {};
          for (const key of [...Object.keys(Pricing.defaults), "other"])
            inputs[key] = number(x.inputs[key]);
          check(
            inputs.batches >= 1 &&
              Number.isInteger(inputs.batches) &&
              inputs.weight > 0 &&
              inputs.marketLow <= inputs.marketHigh,
            "Check cookie weight, recovery batches and price range.",
          );
          check(
            Number.isInteger(x.yield) && x.margin <= 99,
            "Check batch size and margin.",
          );
          let bake;
          if (x.bake) {
            const error = Baking.validate(x.bake);
            check(!error, error);
            const {
              temp,
              from,
              to,
              model,
              watts,
              duty,
              preheat,
              runs,
              mode,
              category,
            } = x.bake;
            bake = {
              temp,
              from,
              to,
              model,
              watts,
              duty,
              preheat,
              runs,
              mode,
              category,
              manual: number(x.bake.manual),
              fy: Baking.year(),
            };
            const official = Baking.rate(category);
            if (category !== -1) {
              check(
                official != null,
                "Select a custom rate from your latest bill.",
              );
              inputs.tariff = official;
            }
            inputs.oven = Baking.energy(bake, bake.manual).used;
            d.ovenDefaults = {
              model,
              watts,
              duty,
              preheat,
              mode,
              category,
              tariff: inputs.tariff,
            };
          }
          save(recipes, {
            name: name(),
            bake,
            parts,
            measures,
            entries,
            inputs,
            yield: number(x.yield, 1),
            extra: number(Pricing.extra(inputs)),
            margin: number(x.margin),
            price: number(x.price),
          });
          break;
        }
        case "items":
          const packUnit = x.packUnit ?? x.unit;
          check(
            Object.hasOwn(Pricing.units, packUnit) &&
              Pricing.units[packUnit][0] === x.unit,
          );

          check(["g", "ml", "pcs"].includes(x.unit));
          const oldUnit = items[i]?.unit;
          if (oldUnit && oldUnit !== x.unit) {
            const convert = (n) =>
              number(
                (n * number(x.equivalent, 1e-9)) / (oldUnit === "ml" ? 5 : 1),
                1e-9,
              );
            for (const recipe of recipes) {
              if (!recipe.parts[i]) continue;
              recipe.parts[i] = convert(recipe.parts[i]);
              recipe.measures ??= {};
              recipe.measures[i] = x.unit;
              if (recipe.entries) delete recipe.entries[i];
            }
            for (const order of orders) {
              if (!order.parts[i]) continue;
              order.units ??= {};
              if (order.status === "Booked") {
                order.parts[i] = convert(order.parts[i]);
                order.units[i] = x.unit;
              } else order.units[i] ??= oldUnit;
            }
          }
          const container =
            x.container ??
            items[i]?.container ??
            Pricing.suggest(name(), x.unit).container;
          check(Pricing.containers.includes(container));
          save(items, {
            container,
            name: name(),
            unit: x.unit,
            gramsPerTsp: x.gramsPerTsp === null ? undefined :
              x.gramsPerTsp === undefined ? items[i]?.gramsPerTsp : number(x.gramsPerTsp, 1e-9),
            packUnit,
            qty: number(x.qty),
            low: number(x.low),
            pack: number(x.pack, 0.001),
            price: number(x.price),
          });
          for (const o of orders) {
            if (o.status !== "Booked" || !o.missing?.includes(i)) continue;
            o.knownCost += (o.parts[i] * items[i].price) / items[i].pack;
            o.missing = o.missing.filter((j) => j !== i);
            if (!o.missing.length) {
              o.cost = +o.knownCost.toFixed(2);
              delete o.knownCost;
              delete o.missing;
            }
          }
          break;
        case "recipes":
          check(
            Array.isArray(x.parts) &&
              x.parts.length === items.length &&
              x.parts.some((n) => n > 0) &&
              Number.isInteger(x.yield),
            "Include ingredients and a whole batch yield",
          );
          check((x.margin ?? 40) <= 99);
          save(recipes, {
            name: name(),
            yield: number(x.yield, 1),
            extra: number(x.extra),
            margin: number(x.margin ?? 40),
            parts: x.parts.map((n) => number(n)),
            price: number(x.price),
          });
          break;
        case "orders": {
          const prior = orders[i];
          check(
            i === undefined || (prior && prior.status !== "Cancelled"),
            "This order cannot be edited.",
          );
          const buildOrder = (x) => {
            let r = recipes[x.recipe];
            check(Number.isInteger(x.recipe) && r);
            const boxed = Object.hasOwn(x, "boxes");
            const whole = (v) => {
              check(Number.isInteger(v), "Enter whole quantities.");
              return number(v, 1);
            };
            const boxes = boxed ? whole(x.boxes) : 0,
              perBox = boxed ? whole(x.perBox) : 1;
            const rate = boxed ? number(x.boxPrice, 0.01) : number(x.price);
            if (boxed)
              check(
                +rate.toFixed(2) === rate,
                "Use up to two decimal places for the box price.",
              );
            const qty = boxed ? whole(boxes * perBox) : whole(x.qty);
            const missing = r.parts.flatMap((n, j) =>
              n && items[j].pending ? [j] : [],
            );
            const parts = r.parts.map((n) => (n * qty) / r.yield);
            let cost = parts.reduce(
              (s, n, j) => s + (n * items[j].price) / items[j].pack,
              (r.extra * qty) / r.yield,
            );
            const same =
              prior && prior.recipe === x.recipe && prior.qty === qty;
            if (prior && prior.status !== "Booked")
              check(
                same &&
                  (prior.boxes ?? 0) === boxes &&
                  (prior.perBox ?? 1) === perBox,
                "Stock already deducted. Only customer, date and selling price can change.",
              );
            return {
              date: date(x),
              name: name(x),
              cookie: same ? prior.cookie : r.name,
              recipe: x.recipe,
              ...(boxed ? { boxes, perBox, boxPrice: rate } : {}),
              price: rate / perBox,
              qty,
              ...(same
                ? {
                    parts: prior.parts,
                    cost: prior.cost,
                    missing: prior.missing,
                    knownCost: prior.knownCost,
                    units: prior.units,
                  }
                : {
                    parts,
                    ...(missing.length
                      ? { missing, knownCost: cost, cost: null }
                      : { cost: +cost.toFixed(2) }),
                  }),
              total: +(rate * (boxed ? boxes : qty)).toFixed(2),
              status: prior?.status ?? "Booked",
            };
          };
          const batch = Object.hasOwn(x, "customers");
          if (batch)
            check(
              !prior && Array.isArray(x.customers) && x.customers.length >= 2,
              "Include at least two customers.",
            );
          const records = batch
            ? x.customers.map((customer) =>
                buildOrder({
                  name: customer.name,
                  boxes: customer.boxes,
                  recipe: x.recipe,
                  date: x.date,
                  perBox: x.perBox,
                  boxPrice: x.boxPrice,
                }),
              )
            : [buildOrder(x)];
          for (const record of records) {
            const index = i ?? orders.length;
            orders[index] = record;
            d.history.push({
              at: new Date(),
              who,
              action,
              i: index,
              record,
              ...(prior ? { previous: prior } : {}),
            });
          }
          break;
        }
        case "advance": {
          let o = orders[i];
          check(["Booked", "Baking", "Ready"].includes(o.status));
          if (x.cancel) {
            check(o.status === "Booked");
            o.status = "Cancelled";
            break;
          }
          check(
            !o.missing?.length,
            "Complete missing pack prices in Inventory before baking.",
          );
          if (o.status === "Booked")
            o.parts.forEach((n, j) => {
              let t = items[j];
              check(t.qty + 1e-8 >= n, "Restock " + t.name + " before baking");
              t.qty = Math.max(0, t.qty - n);
            });
          o.status = { Booked: "Baking", Baking: "Ready", Ready: "Delivered" }[
            o.status
          ];
          break;
        }
        case "expenses":
          d.expenses.push({
            date: date(),
            name: name(),
            amount: number(x.amount, 0.01),
          });
          break;
        case "tasks":
          d.tasks.push({ date: date(), name: name(), done: false });
          break;
        case "toggle":
          d.tasks[i].done = !d.tasks[i].done;
          break;
        default:
          check(false);
      }
      if (action === "formula")
        d.history.push({
          at: new Date(),
          who,
          action: "recipes",
          i: i ?? recipes.length - 1,
          record: recipes[i ?? recipes.length - 1],
        });
      else if (action !== "chat" && action !== "orders")
        d.history.push({
          at: new Date(),
          who,
          action,
          i: i ?? d[action]?.length - 1,
          record: d[action]?.[i ?? d[action].length - 1],
        });
      check(
        (
          await sql(
            "UPDATE bakery SET data=$1,version=version+1 WHERE id=1 AND version=$2 RETURNING version",
            JSON.stringify(d),
            version,
          )
        ).length,
        stale,
      );
      row.version++;
      if (["setup", "pin"].includes(action) && user === who) {
        session.hash = accounts[who].hash;
        session.setup = false;
        session.until = Date.now() + 43200000;
      }
    }
    if (action === "login" || action === "setup") remember(req, res, profiles, who);
    d.catalogue ??= { note: "Pre-order on WhatsApp", contact: "9945046089", items: [] };
    d.chat = d.conversations[who] ?? [];
    delete d.conversations;
    delete d.accounts;
    res.json({ ...d, cloudAdvice: !!env.OPENAI_API_KEY, version: row.version, who, profiles, isAdmin: who === admin });
  } catch (e) {
    res
      .status(400)
      .json({ error: e.code ? "Unable to save. Check your data." : e.message });
  }
});
app.listen(env.PORT || 3000, "0.0.0.0");
