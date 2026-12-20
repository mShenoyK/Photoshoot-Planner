import "./public/baking.js";
import "./public/pricing.js";
import assert from "node:assert/strict";
const sample = {
  temp: 180,
  from: 14,
  to: 16,
  preheat: 10,
  watts: 3000,
  duty: 40,
  runs: 1,
  mode: 1,
  category: 0,
  model: "Test oven",
};
assert.equal(Baking.year(new Date("2026-03-31T18:29Z")), 2025);
assert.equal(Baking.year(new Date("2026-03-31T18:30Z")), 2026);
assert.deepEqual(
  [0, 1, 2].map((c) => Baking.rate(c, 2026)),
  [5.8, 6.8, 4.4],
);
assert.equal(Baking.rate(0, 2027), 5.75);
assert.equal(Baking.rate(0, 2028), undefined);
assert.equal(Baking.validate(sample), "");
assert(Baking.validate({ ...sample, to: 10 }));
const e = Baking.energy(sample);
assert.equal(e.minutes, 15);
assert(Math.abs(e.low - 0.78) < 1e-10);
assert(Math.abs(e.high - 0.82) < 1e-10);
assert.equal(e.used, 0.8);
assert.equal(Baking.energy(sample, 1.3).used, 1.3);
assert.equal(Baking.energy({ ...sample, runs: 2 }).used, 1.1);
assert.equal(Baking.energy({ ...sample, watts: 0 }).used, 0);
assert.equal(Baking.energy({ ...sample, to: 0 }).minutes, 14);
assert(Baking.energy({ ...sample, temp: 200 }).used > e.used);
const inputs = {
  ...Pricing.defaults,
  other: 0,
  oven: e.used,
  cold: 0.2,
  tariff: Baking.rate(0, 2026),
};
assert(Math.abs(Pricing.extra(inputs) - 5.8) < 1e-10);
console.log("Baking, preheat, tariff and cost checks passed");
