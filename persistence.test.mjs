import "./public/baking.js";
import "./public/pricing.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const url = "http://127.0.0.1:3249",
  env = {
    ...process.env,
    PORT: "3249",
    DB_FILE: mkdtempSync("./bakery-test-") + "/db",
    RENDER: "",
    DATABASE_URL: "",
    MOHITH_PIN: "123456",
    PRATHIKSHA_PIN: "111111",
  };
let child,
  cookie = "",
  version;
async function start() {
  child = spawn(process.execPath, ["server.mjs"], { env, stdio: "inherit" });
  for (let i = 0; i < 300; i++) {
    try {
      if ((await fetch(url + "/healthz")).ok) return;
    } catch {}
    await wait(100);
  }
  throw Error("Startup failed");
}
async function stop() {
  const done = once(child, "exit");
  child.kill();
  await done;
}
async function call(action, params = {}, expected = 200) {
  const res = await fetch(url + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ action, version, ...params }),
  });
  assert.equal(res.status, expected, action);
  cookie =
    res.headers
      .getSetCookie()
      .find((v) => v.startsWith("sid="))
      ?.split(";")[0] ?? cookie;
  const data = await res.json();
  version = data.version ?? version;
  assert(!data.accounts && !data.conversations);
  return data;
}
const user = "Prathiksha",
  pin = "000234",
  initial = { user, pin: "111111" };
try {
  await start();
  const first = await call("login", initial);
  assert(first.setup && !first.orders);
  await call("items", {}, 403);
  await call("setup", { user, pin, confirmPin: "999999" }, 400);
  await call("setup", { ...initial, confirmPin: initial.pin }, 400);
  await call("setup", { user, pin, confirmPin: pin });
  await call("items", {
    x: { name: "Flour", unit: "g", pack: 50, qty: 60, price: 20, low: 3 },
  });
  await call("recipes", {
    x: { name: "Oat", yield: 10, extra: 3, margin: 33, parts: [20], price: 10 },
  });
  const bake = {
    model: "HBF011BR1I/08",
    watts: 2850,
    duty: 40,
    preheat: 10,
    from: 14,
    to: 16,
    mode: 0,
    temp: 180,
    runs: 1,
    category: 0,
    manual: 0,
  };
  const x = {
    name: "Baked",
    yield: 10,
    lines: [{ name: "Flour", amount: 20, unit: "g" }],
    inputs: { ...Pricing.defaults, other: 0, tariff: 99, oven: 55 },
    margin: 40,
    price: 20,
    bake,
  };
  const baked = (await call("formula", { x })).recipes[1];
  assert.equal(baked.inputs.oven, 0.76);
  assert.equal(baked.inputs.tariff, Baking.rate(0));
  await call("formula", { x: { ...x, bake: { ...bake, to: 13 } } }, 400);
  const date = "2026-12-20";
  await call("orders", {
    x: { name: "Sample", recipe: 0, qty: 2, price: 12, date },
  });
  const soda = {
    ...x,
    name: "Soda cookies",
    lines: [{ name: "Baking Soda", amount: 1, unit: "tsp" }],
  };

  const p = {
    name: "Baking Soda",
    unit: "ml",
    pack: 100,
    qty: 100,
    price: 40,
    low: 5,
  };
  await call("items", { x: p });
  await call("formula", { x: soda });
  await call("orders", {
    x: { name: "Booked soda", recipe: 2, qty: 10, price: 20, date },
  });
  const corrected = { ...p, unit: "g" };
  await call("items", { i: 1, x: corrected }, 400);
  const changed = await call("items", {
    i: 1,
    x: { ...corrected, equivalent: 4 },
  });
  assert.equal(changed.recipes[2].parts[1], 4);
  assert.equal(changed.recipes[2].measures[1], "g");
  assert.equal(changed.orders[1].parts[1], 4);
  const bakedOrder = await call("advance", { i: 1, x: {} });
  assert.equal(bakedOrder.items[1].qty, 96);
  const again = await call("items", { i: 1, x: { ...p, equivalent: 1.25 } });
  assert.equal(again.orders[1].units[1], "g");
  assert.equal(again.orders[1].parts[1], 4);
  const box = {
    name: "Box sale",
    recipe: 0,
    boxes: 3,
    perBox: 4,
    boxPrice: 39.5,
    date,
  };
  await call("orders", { x: { ...box, perBox: 0 } }, 400);
  await call("orders", { x: { ...box, boxes: 1.5 } }, 400);
  const sale = (await call("orders", { x: box })).orders[2];
  assert.equal(sale.qty, 12);
  assert.equal(sale.total, 118.5);
  assert.equal(sale.parts[0], 24);
  assert.equal((await call("advance", { i: 2, x: {} })).items[0].qty, 36);
  await call("formula", {
    x: {
      ...x,
      name: "Ragi cookies",
      price: 0,
      lines: [{ name: "Ragi", amount: 100, unit: "g" }],
    },
  });
  const ragi = { ...box, recipe: 3, boxPrice: 250 };
  await call("orders", { x: { ...ragi, boxPrice: 0 } }, 400);
  const pending = (await call("orders", { x: ragi })).orders[3];
  assert.equal(pending.cost, null);
  assert.equal(pending.total, 750);
  assert.equal(pending.boxPrice, 250);
  assert.equal(pending.price, 62.5);
  await call("advance", { i: 3, x: {} }, 400);
  const priced = await call("items", {
    i: 2,
    x: { name: "Ragi", unit: "g", pack: 500, qty: 500, price: 100, low: 10 },
  });
  assert.equal(
    priced.orders[3].cost,
    +(24 + 1.2 * 0.76 * Baking.rate(0)).toFixed(2),
  );
  assert.equal(priced.orders[3].total, 750);
  const firstCustomer = { name: "First", boxes: 2 };
  const secondCustomer = { name: "Second", boxes: 3 };
  const batch = {
    recipe: 0,
    date,
    perBox: 4,
    boxPrice: 39.5,
    customers: [firstCustomer, secondCustomer],
  };
  await call(
    "orders",
    {
      x: {
        ...batch,
        customers: [firstCustomer, { ...secondCustomer, boxes: 0 }],
      },
    },
    400,
  );
  const grouped = await call("orders", { x: batch });
  assert.equal(grouped.orders.length, 6);
  assert.equal(grouped.orders[4].total, 79);
  for (const o of grouped.orders.slice(4)) {
    assert.equal(o.date, date);
    assert.equal(o.recipe, 0);
    assert.equal(o.perBox, 4);
    assert.equal(o.boxPrice, 39.5);
  }
  assert.equal(grouped.orders[5].total, 118.5);
  const changedOrder = await call("orders", {
    i: 4,
    x: { name: firstCustomer.name, date, price: 15, recipe: 0, qty: 6 },
  });
  assert.equal(changedOrder.orders.length, 6);
  assert.equal(changedOrder.orders[4].parts[0], 12);
  assert.equal(changedOrder.items[0].qty, 36);
  await call("orders", { i: 2, x: { ...box, boxes: 1 } }, 400);
  const correctedOrder = await call("orders", {
    i: 2,
    x: { ...box, boxPrice: 50 },
  });
  assert.equal(correctedOrder.orders[2].status, "Baking");
  assert.equal(correctedOrder.orders[2].total, 150);
  assert.equal(correctedOrder.items[0].qty, 36);
  await call("expenses", { x: { name: "Delivery", amount: 10, date } });
  await call("tasks", { x: { name: "Clean", date } });
  const saved = await call("chat", {
    x: { question: "Profit?", answer: "test", topic: "profit" },
  });
  assert.equal(saved.recipes[0].margin, 33);
  await stop();
  await start();
  await call("read", {}, 401);
  await call("login", initial, 400);
  assert.deepEqual(await call("login", { user, pin }), saved);
  await call("logout");
  const invite = {
    user: "Mohith",
    invite: "123456",
    pin: "065432",
    confirmPin: "065432",
  };
  await call("register", invite, 403);
  await call("login", { user: invite.user, pin: invite.invite });
  await call("setup", { ...invite, confirmPin: "000000" }, 400);
  const other = await call("setup", invite);
  assert.equal(other.who, "Mohith");
  await stop();
  await start();
  await call("login", { user: invite.user, pin: invite.invite }, 400);
  await call("login", { user: invite.user, pin: invite.pin });
  assert.deepEqual(other.chat, []);
  assert.deepEqual(other.orders, saved.orders);
  await call("pin", { user, pin: "345678" });
  await call("logout");
  assert((await call("login", { user, pin: "345678" })).setup);
  console.log("Restart and account tests passed");
} finally {
  if (child?.exitCode === null && !child.signalCode) await stop();
}
