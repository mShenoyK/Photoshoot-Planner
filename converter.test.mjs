import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const { kitchenConvert: convert, weightIndex } = runInNewContext(
  readFileSync("public/converter.js", "utf8") +
    "\n;({kitchenConvert,weightIndex})",
);
assert.equal(convert(1, "tsp", 240, 0, 5).g, null);
assert.equal(convert(2, "tbsp", 240, 0, 5).ml, 30);
assert.equal(convert(1, "half", 240, 120, 240).g, 60);
assert.equal(convert(1, "quarter", 250, 0, 5).L, 0.0625);
assert.equal(convert(120, "g", 240, 120, 240).cup, 1);
assert.equal(convert(1, "kg", 250, 0, 240).ml, null);
assert.equal(convert(0.5, "tsp", 240, 4.8, 5).g, 2.4);
assert.equal(weightIndex(" Baking Soda "), 14);
for (const unit of [
  "tsp",
  "tbsp",
  "cup",
  "quarter",
  "half",
  "L",
  "ml",
  "g",
  "kg",
]) {
  const grams = convert(2, unit, 250, 130, 240).g;
  assert(Math.abs(convert(grams, "g", 250, 130, 240)[unit] - 2) < 1e-9);
}
console.log("Cooking conversion checks passed");

import "./public/pricing.js";
import measure from "./public/converter.js";
const quantity = runInNewContext(
  readFileSync("public/calculator.js", "utf8") + "\nrecipeQuantity",
);
for (const input of ["1 1/2", "1½", "1.5", "3/2"]) assert.equal(quantity(input), 1.5);
for (const input of ["1/0", "1/2/3", "-2", ""]) assert(Number.isNaN(quantity(input)));
const dry = { unit: "g" }, liquid = { unit: "ml" };
assert.equal(measure("Maida", dry, quantity("½"), "cup").value, 60);
assert.equal(measure("Baking powder", dry, 1, "tsp").value, 4);
assert.equal(measure("Baking soda", dry, 1, "tsp").value, 4.6);
assert.equal(measure("Vanilla essence", liquid, 1, "tsp").grams, 4.5);
assert.equal(measure("Vanilla essence", liquid, 1, "tsp").value, 5);
assert.equal(measure("Vanilla essence", liquid, 9, "g").value, 10);
assert.equal(measure("Unknown", dry, 1, "tsp").value, null);
assert.equal(measure("Unknown", dry, 1, "tsp", 3).value, 3);
assert.equal(measure("Unknown", liquid, 1, "tsp").value, 5);
assert.equal(measure("Maida", { ...dry, gramsPerTsp: 3 }, 2, "tbsp").value, 18);
assert.equal(measure("Egg", { unit: "pcs" }, 2, "tsp").value, null);
assert.equal(measure("Sugar", undefined, 1, "cup").value, 200);
console.log("Recipe measurement checks passed");

const stockReference = runInNewContext(
  readFileSync("public/converter.js", "utf8") + "\nstockReference",
  { Pricing },
);
for (const [from, to, measured, quantity, expected] of [
  ["g", "pcs", 25, 100, 4],
  ["pcs", "g", 25, 4, 100],
  ["ml", "pcs", 50, 200, 4],
  ["pcs", "ml", 50, 4, 200],
  ["g", "ml", 2.5, 100, 200],
  ["ml", "g", 2.5, 200, 100],
]) {
  const ref = stockReference(from, to, "Unknown");
  assert(!ref.amount);
  assert.equal(quantity * ref.convert(measured) / (from === "ml" ? 5 : 1), expected);
}
assert.equal(stockReference("g", "ml", "Maida").amount, 2.5);
assert.equal(stockReference("g", "ml", "Maida", 3).amount, 3);
assert(!stockReference("g", "pcs", "Maida", 3).amount);
const ingredientForm = readFileSync("public/calculator.js", "utf8");
assert.doesNotMatch(ingredientForm, /Use your own weight for 5 ml|Check the pack size|equals how many|name="gramsPerTsp"|id=correction/);
console.log("Ingredient form and stock conversion checks passed");
