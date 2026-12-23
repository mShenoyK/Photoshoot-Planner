// Reference weights per 240 ml cup, or per level teaspoon for leaveners.
const kitchenWeights = [
  ["Custom", 0],
  ["Water", 240],
  ["Milk", 245],
  ["All-purpose flour", 120],
  ["Whole wheat flour", 113],
  ["Ragi flour", 120],
  ["Granulated sugar", 200],
  ["Brown sugar (packed)", 213],
  ["Icing sugar", 113],
  ["Butter", 227],
  ["Cocoa powder", 85],
  ["Chocolate chips", 170],
  ["Oil", 218],
  ["Honey", 340],
  ["Baking soda", 4.6, 5],
  ["Baking powder", 4, 5],
  ["Table salt", 6, 5],
  ["Vanilla essence", 4.5, 5],
  ["Instant yeast", 3.1, 5],
];
function weightIndex(name) {
  const key = name.trim().toLowerCase();
  const exact = kitchenWeights.findIndex(
    ([label]) => label.toLowerCase() === key,
  );
  if (exact >= 0) return exact;
  return (
    {
      maida: 3,
      flour: 3,
      atta: 4,
      ragi: 5,
      sugar: 6,
      "brown sugar": 7,
      "powdered sugar": 8,
      cocoa: 10,
      "vegetable oil": 12,
      "bicarbonate of soda": 14,
      salt: 16,
      vanilla: 17,
      "vanilla extract": 17,
      "unsalted butter": 9,
      "salted butter": 9,
      "all purpose flour": 3,
      "fine salt": 16,
      "sodium bicarbonate": 14,
    }[key] || 0
  );
}
function kitchenConvert(amount, source, cup, weight, reference) {
  const measures = {
    tsp: 5,
    tbsp: 15,
    cup,
    half: cup / 2,
    quarter: cup / 4,
    ml: 1,
    L: 1000,
  };
  const density = weight > 0 ? weight / reference : null;
  const mass = source === "g" || source === "kg";
  const grams = mass ? amount * (source === "kg" ? 1000 : 1) : null;
  const ml = mass
    ? density
      ? grams / density
      : null
    : amount * measures[source];
  const g = mass ? grams : density ? ml * density : null;
  const results = { g, kg: g === null ? null : g / 1000 };
  for (const [unit, factor] of Object.entries(measures))
    results[unit] = ml === null ? null : ml / factor;
  return results;
}
// The stock API uses one gram, one piece or five millilitres as its reference.
function stockReference(from, to, name, custom) {
  if (from === "pcs" || to === "pcs") {
    const unit = from === "pcs" ? to : from;
    return {
      label: unit === "g" ? "Grams per piece" : "Millilitres per piece",
      convert: amount => from === "pcs" ? amount : (from === "ml" ? 5 : 1) / amount,
    };
  }
  return {
    label: "Grams per level teaspoon",
    amount: custom || recipeMeasure(name, { unit: "g" }, 1, "tsp").grams,
    convert: amount => from === "ml" ? amount : 5 / amount,
  };
}
let returnFromConverter;
function openConverter(opts = {}) {
  const nested = modal.open;
  Pickers.dismiss();
  const nodes = [...modal.childNodes],
    focus = document.activeElement,
    wasDirty = dirty;
  const body = modal.querySelector(".sheetBody"),
    scroll = body?.scrollTop,
    top = modal.scrollTop;
  const units = [
    ["tsp", "tsp"],
    ["tbsp", "tbsp"],
    ["cup", "Cup"],
    ["half", "½ cup"],
    ["quarter", "¼ cup"],
    ["ml", "ml"],
    ["L", "Litres"],
    ["g", "Grams"],
    ["kg", "kg"],
  ];
  const index = opts.custom ? 0 : weightIndex(opts.name || "");
  const target = opts.target || "ml";
  const source = opts.source || "tsp";
  const pick = Pickers.picker;
  show(
    "Unit calculator",
    "<form class=convert>" +
      (opts.name ? "<strong>" + esc(opts.name) + "</strong>" : "") +
      (opts.reference
        ? "<p>Convert this ingredient in linked recipes and booked orders.</p>" +
          field(opts.reference.label, "ratio", "", "number", "min=0.000000001") +
          "<button class=primary>Convert and save</button>"
        : "<div class=pair>" +
      field("Quantity", "amount", opts.amount || 1) +
      pick("From", "source", units, source) +
      "</div>" +
      "<div class=pair>" +
      pick("Convert to", "target", units, target) +
      pick(
        "Cup size",
        "cup",
        [
          [240, "240 ml"],
          [250, "250 ml"],
        ],
        240,
      ) +
      "</div>" +
      "<div class=note aria-live=polite id=converted></div>" +
      pick(
        "Ingredient for weight",
        "food",
        kitchenWeights.map(([label], i) => [i, label]),
        index,
      ) +
      "<div class=pair>" +
      field("Weight (g)", "weight", "") +
      pick(
        "Measured in",
        "reference",
        [
          [5, "1 tsp"],
          [15, "1 tbsp"],
          [100, "100 ml"],
          [240, "240 ml"],
          [250, "250 ml"],
        ],
        240,
      ) +
      "</div>" +
      "<small id=weightHint></small><small>1 tsp = 5 ml · 1 tbsp = 15 ml. Use level measures. Cup size applies to cups and fractions.</small>" +
      (opts.saveWeight
        ? '<button type="button" class="convertLink" id="useWeight">Use weight for this ingredient</button>' +
          (opts.custom ? '<button type="button" class="convertLink" id="clearWeight">Reset to standard weight</button>' : "")
        : "") +
      "<button class=primary>" +
      (nested ? "Use result" : "Done") +
      "</button>") + "</form>",
  );
  const f = modal.querySelector(".convert"),
    button = modal.querySelector(".sheetFoot button");
  const back = modal.querySelector(".sheetHead button");
  back.setAttribute(
    "aria-label",
    nested ? "Back to " + opts.back : "Back to recipes",
  );
  back.innerHTML = icon("arrow-left");
  back.parentElement.insertBefore(back, back.parentElement.querySelector("h2"));
  icons();
  returnFromConverter = () => {
    returnFromConverter = null;
    dirty = wasDirty;
    if (!nested) return closeSheet();
    modal.replaceChildren(...nodes);
    body.scrollTop = scroll;
    modal.scrollTop = top;
    focus?.focus({ preventScroll: true });
  };
  if (opts.reference) {
    f.onsubmit = event => {
      event.preventDefault();
      const amount = +f.ratio.value;
      returnFromConverter();
      opts.apply(amount);
    };
    return;
  }
  if (opts.saveWeight) {
    const setWeight = value => {
      returnFromConverter();
      opts.saveWeight(value);
    };
    f.querySelector("#useWeight").onclick = () =>
      setWeight(clean(+f.weight.value * 5 / +f.reference.value));
    if (opts.custom) f.querySelector("#clearWeight").onclick = () => setWeight(null);
  }
  let manual = false,
    result;
  const format = (n) => Number(n.toPrecision(9)).toString();
  function preset() {
    const [, grams, volume = 240] = kitchenWeights[+f.food.value];
    manual = !grams;
    f.weight.value = grams || "";
    f.reference.value = volume;
    const trigger = f.reference.nextElementSibling;
    Pickers.choices(trigger, JSON.parse(trigger.dataset.items));
  }
  function update() {
    if (opts.saveWeight)
      f.querySelector("#useWeight").disabled = !(+f.weight.value > 0);
    const u = f.target.value;
    const values = kitchenConvert(
      +f.amount.value,
      f.source.value,
      +f.cup.value,
      +f.weight.value,
      +f.reference.value,
    );
    const cross =
      ["g", "kg"].includes(u) !== ["g", "kg"].includes(f.source.value);
    const approx = cross && !manual;
    result = values[u];
    const ok = +f.amount.value > 0 && result > 0 && Number.isFinite(result);
    const compatible = !opts.accept || opts.accept(u);
    const label = { half: "½ cup", quarter: "¼ cup" }[u] || u;
    f.querySelector("#converted").innerHTML = !(+f.amount.value > 0)
      ? "Enter a positive quantity."
      : !ok
        ? "Choose an ingredient or enter a measured weight below."
        : "<strong>" +
          (approx ? "≈ " : "") +
          format(result) +
          " " +
          label +
          "</strong><small>" +
          ["ml", "L", "g", "kg", "tsp", "tbsp", "cup"]
            .filter((k) => k !== u && values[k] !== null)
            .map(
              (k) =>
                (["g", "kg"].includes(k) !==
                  ["g", "kg"].includes(f.source.value) && !manual
                  ? "≈ "
                  : "") +
                format(values[k]) +
                " " +
                k,
            )
            .join(" · ") +
          "</small>" +
          (!compatible
            ? "<small>Choose a compatible result for this ingredient (" +
              esc(opts.hint) +
              ").</small>"
            : "");
    f.querySelector("#weightHint").textContent = manual
      ? "For a weight conversion, enter the grams you weighed for the selected volume."
      : "Reference weight only. Packing and brands vary. For accuracy, replace it with your own measurement.";
    if (nested) {
      button.disabled = !ok || !compatible;
      button.textContent =
        ok && compatible
          ? opts.action +
            " · " +
            (approx ? "≈ " : "") +
            format(result) +
            " " +
            label
          : "Use result";
    }
  }
  f.food.oninput = preset;
  f.weight.oninput = () => (manual = true);
  f.reference.oninput = () => {
    manual = true;
    f.weight.value = "";
  };
  f.oninput = update;
  f.onsubmit = (e) => {
    e.preventDefault();
    if (button.disabled) return;
    const u = f.target.value;
    returnFromConverter();
    if (nested) opts.apply(clean(result), u);
  };
  f.noValidate = true;
  preset();
  if (opts.custom) {
    f.reference.value = 5;
    const trigger = f.reference.nextElementSibling;
    Pickers.choices(trigger, JSON.parse(trigger.dataset.items));
    f.weight.value = opts.custom;
  }
  update();
}

// Keep recipe calculations identical in the form and on the server.
function recipeMeasure(name, stock, amount, unit, override) {
  const [base, scale] = Pricing.units[unit];
  const suggested = Pricing.units[Pricing.suggest(name).unit][0];
  const target = stock?.unit || (base === "pcs" || suggested === "pcs" ? base : suggested);
  if (base === "pcs" || target === "pcs")
    return { value: base === target ? amount : null, target };
  const [, weight, volume = 240] = kitchenWeights[weightIndex(name)] || [];
  const density = stock?.gramsPerTsp ? stock.gramsPerTsp / 5 : weight / volume;
  const n = amount * scale;
  const grams = override ?? (base === "g" ? n : density ? n * density : null);
  const ml = base === "ml" ? n : density ? grams / density : null;
  return {
    target, grams, ml,
    value: target === "g" ? grams : ml,
    approximate: base === "ml" && !stock?.gramsPerTsp && override == null,
  };
}
if (typeof module !== "undefined") module.exports = recipeMeasure;
