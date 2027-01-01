import assert from "node:assert/strict";
import "./public/pricing.js";
import "./public/advice.js";
import { coaching } from "./coaching.mjs";
const { intent, report } = BakeryAdvice;
const q =
  "is my current pricing strategy working out? whether to fix the cost per 100 grams or fix the cost to back track the weight per box?";
assert.equal(intent(q), "pricing");
assert.equal(intent("profit this month"), "");
assert.equal(intent("what should I restock?".toLowerCase()), "stock");
assert.equal(intent("what about ₹250?", [q, "", "advice-pricing"]), "pricing");
const data = {
  recipes: [
    {
      name: "Example",
      yield: 10,
      margin: 40,
      parts: [100],
      extra: 20,
      inputs: { weight: 20 },
    },
  ],
  items: [{ name: "Flour", price: 100, pack: 100 }],
  expenses: [{ amount: 10, date: "2027-01-01" }],
  orders: [],
};
const review = (question = q) =>
  report(data, question, "", "pricing", (n) => "₹" + n, "2027-01-20").facts;
assert.match(review(), /No delivered/);
assert.match(review(), /₹100 per 100 g/);
data.orders.push({
  date: "2027-01-01",
  status: "Delivered",
  total: 90,
  cost: 60,
  recipe: 0,
  boxes: 1,
  perBox: 5,
  boxPrice: 90,
  qty: 5,
});
data.orders.push({ ...data.orders[0], status: "Cancelled", total: 999 });
assert.match(review(), /fell below/);
assert.match(review(), /₹20 net/);
assert.match(review(), /up to 4 whole cookies/);
assert.match(
  review("what if I charge ₹250?"),
  /up to 12 whole cookies \(about 240 g\)/,
);
data.orders.push({ ...data.orders[0], date: "2026-12-05", total: 160 });
assert.match(review(), /Previous 30 days/);
data.items[0].pending = true;
assert.match(review(), /missing pack prices/);
assert.doesNotMatch(review(), /Aim for at least/);
assert.equal(await coaching(q, "", null, {}), "");
const env = { OPENAI_API_KEY: "fake" };
assert.equal(
  await coaching(q, review(), null, env, async () => {
    throw Error("offline");
  }),
  "",
);
assert.equal(
  await coaching(q, review(), null, env, async (url, opts) => {
    const body = JSON.parse(opts.body);
    assert.equal(body.store, false);
    assert(!body.input.includes("fake"));
    return {
      ok: true,
      json: async () => ({
        output: [
          { content: [{ type: "output_text", text: "Try a comparison." }] },
        ],
      }),
    };
  }),
  "Try a comparison.",
);
console.log("Pricing advice and model fallback checks passed");
