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
