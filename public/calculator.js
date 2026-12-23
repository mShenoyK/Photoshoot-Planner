let selectedRecipe = -1;
const factor = (u) => Pricing.units[u][1],
  baseUnit = (u) => Pricing.units[u][0],
  clean = (n) => Number(n.toPrecision(12));
const unitOptions = (u, base, pack = false) =>
  Object.keys(Pricing.units)
    .filter(
      (k) =>
        (!base || baseUnit(k) === base) &&
        (!pack || !["tsp", "tbsp", "mg", "cup"].includes(k)),
    )
    .map((k) => [k, k]);
function packCount(t) {
  const n = clean(t.qty / t.pack),
    kind = (
      t.container || Pricing.suggest(t.name, t.unit).container
    ).toLowerCase();
  return (
    n.toLocaleString("en-IN", { maximumFractionDigits: 3 }) +
    " " +
    kind +
    (n === 1 ? "" : kind === "box" ? "es" : "s")
  );
}
function stock() {
  const recipe = d.recipes[selectedRecipe];
  const rows = d.items
    .map((t, j) => {
      if (recipe && !recipe.parts[j]) return "";
      const unit = t.packUnit || t.unit;
      const amount = recipe
        ? "<small>Per batch · " +
          clean(recipe.parts[j] / factor(recipe.measures?.[j] || t.unit)) +
          " " +
          (recipe.measures?.[j] || t.unit) +
          "</small>"
        : "";
      return line(
        esc(t.name) +
          "<small>" +
          (t.pending
            ? "Pack details needed"
            : money(t.price) +
              " / " +
              clean(t.pack / factor(unit)) +
              " " +
              unit) +
          "</small>" +
          amount,
        t.pending
          ? "Set up +"
          : clean(t.qty / factor(unit)) +
              " " +
              unit +
              "<small>" +
              packCount(t) +
              " · " +
              (t.qty <= t.low ? "Restock" : "In stock") +
              "</small>",
        "edit('items'," + j + ")",
      );
    })
    .join("");
  return (
    heading("Inventory", "items", "Ingredient") +
    Pickers.picker(
      "Ingredients by recipe",
      "stockRecipe",
      [[-1, "All ingredients"], ...d.recipes.map((r, i) => [i, r.name])],
      selectedRecipe,
    ) +
    (recipe
      ? '<div class="row note"><span>' +
        (Pricing.pending(recipe, d.items)
          ? "Tap Set up to complete costs"
          : money(cost(recipe)) + " per cookie") +
        "</span>" +
        btn("View recipe", "go(3);formula(" + selectedRecipe + ")") +
        "</div>"
      : "") +
    (rows || empty("Add an ingredient here or start a recipe."))
  );
}
function ingredient(i) {
  const r = d.items[i] || {},
    hint = Pricing.suggest(r.name || "", r.unit, true),
    unit = r.pending ? hint.unit : r.packUnit || hint.unit,
    scale = factor(unit),
    kinds = Pricing.containers.map((k) => [k, k]);
  show(
    "Ingredient",
    "<form>" +
      field("Name", "name", r.name, "text", "maxlength=90") +
      "<div class=pair>" +
      Pickers.picker(
        "Packaging",
        "container",
        kinds,
        r.container || hint.container,
      ) +
      field(
        "Count on hand",
        "count",
        r.pending || !r.pack ? 0 : clean(r.qty / r.pack),
      ) +
      field(
        "Size per pack",
        "pack",
        r.pending || !r.pack
          ? unit === "pcs"
            ? 1
            : ""
          : clean(r.pack / scale),
      ) +
      Pickers.picker("Unit", "unit", unitOptions(unit, null, true), unit) +
      field("Price per pack (₹)", "price", r.pending ? "" : r.price) +
      field("Stock on hand", "qty", clean((r.qty || 0) / scale)) +
      "</div><button type=button class=convertLink>Unit calculator</button><small id=stockHelp></small>" +
      field("Low stock threshold", "low", clean((r.low || 0) / scale)) +
      '<label>Grams per level tsp (optional)<input name="gramsPerTsp" type="number" inputmode="decimal" min="0.000000001" step="any" value="' +
      (r.gramsPerTsp ?? "") + '"></label><small>Use your own weight for 5 ml. Leave blank for standard estimates. Saved batch weights stay unchanged.</small>' +
      "<div id=correction></div><div class=note id=packInfo aria-live=polite></div><button class=primary>Save</button></form>",
  );
  const f = modal.querySelector("form"),
    count = f.elements.namedItem("count");
  let prev = unit,
    byCount = !r.pack || r.pending,
    manualUnit = !!r.unit,
    manualKind = !!r.container,
    manualSize = !!r.pack && !r.pending;
  function refresh() {
    f.gramsPerTsp.parentElement.hidden = f.unit.value === "pcs";
    f.querySelector(".convertLink").hidden = f.unit.value === "pcs";
    const size = +f.pack.value,
      u = f.unit.value,
      kind = f.container.value.toLowerCase();
    if (byCount) f.qty.value = clean(+count.value * size);
    else count.value = size ? clean(+f.qty.value / size) : "";
    f.querySelector("#stockHelp").textContent =
      "Enter a count or stock in " +
      u +
      ". Fractions are allowed. The threshold also uses " +
      u +
      ".";
    f.querySelector("#packInfo").textContent = size
      ? "1 " +
        kind +
        " = " +
        size +
        " " +
        u +
        " · " +
        +f.qty.value +
        " " +
        u +
        " on hand" +
        (f.price.value !== ""
          ? " · " + money(+count.value * +f.price.value) + " stock value"
          : "")
      : "Enter the size of one " + kind + ".";
  }
  function correction() {
    const target = baseUnit(f.unit.value),
      box = f.querySelector("#correction");
    box.innerHTML = "";
    if (!r.unit || target === r.unit) {
      if (r.unit && baseUnit(hint.unit) !== target)
        box.textContent =
          "Suggested unit for this ingredient is " +
          hint.unit +
          ". You can change Unit above.";
      return;
    }
    const linked = d.recipes.filter((t) => t.parts[i]).length,
      booked = d.orders.filter(
        (o) => o.status === "Booked" && o.parts[i],
      ).length;
    box.innerHTML =
      "<small>Check the pack size, stock and threshold in " +
      f.unit.value +
      " before saving.</small>";
    if (linked || booked) {
      const old = r.unit === "ml" ? "1 tsp (5 ml)" : "1 " + r.unit;
      box.innerHTML +=
        field(
          old + " equals how many " + target + "?",
          "equivalent",
          "",
          "number",
          "min=0.000000001",
        ) +
        "<small>Use a measured value for this ingredient. This updates " +
        linked +
        " recipe(s) and " +
        booked +
        " booked order(s). Existing order costs stay fixed.</small>";
    }
  }
  correction();
  function changeUnit() {
    const next = f.unit.value;
    for (const k of ["pack", "qty", "low"])
      if (f[k].value && baseUnit(prev) === baseUnit(next))
        f[k].value = clean((+f[k].value * factor(prev)) / factor(next));
    if (!manualSize) f.pack.value = next === "pcs" ? 1 : "";
    if (baseUnit(prev) !== baseUnit(next)) {
      if (
        !manualKind ||
        (r.container === Pricing.suggest(r.name || "", r.unit).container &&
          f.container.value === r.container)
      ) {
        f.container.value = Pricing.suggest(
          f.elements.namedItem("name").value,
          baseUnit(next),
        ).container;
        Pickers.choices(f.container.nextElementSibling, kinds);
      }
      if (manualSize || +f.low.value || +f.qty.value) {
        byCount = true;
        f.pack.value = next === "pcs" ? 1 : "";
        f.low.value = +f.low.value ? "" : 0;
      }
    }
    if (
      r.unit &&
      baseUnit(next) === r.unit &&
      baseUnit(prev) !== r.unit &&
      !r.pending
    ) {
      byCount = false;
      f.pack.value = clean(r.pack / factor(next));
      f.qty.value = clean(r.qty / factor(next));
      f.low.value = clean(r.low / factor(next));
    }
    prev = next;
    correction();
    refresh();
  }
  f.elements.namedItem("name").oninput = (e) => {
    const h = Pricing.suggest(e.target.value, r.unit);
    if (!manualKind) {
      f.container.value = h.container;
      Pickers.choices(f.container.nextElementSibling, kinds);
    }
    if (!manualUnit && !manualSize && h.unit !== prev) {
      f.unit.value = h.unit;
      Pickers.choices(
        f.unit.nextElementSibling,
        unitOptions(h.unit, null, true),
      );
      changeUnit();
    }
    refresh();
  };
  f.container.onchange = () => {
    manualKind = true;
    refresh();
  };
  f.unit.onchange = () => {
    manualUnit = true;
    changeUnit();
  };
  count.oninput = () => {
    byCount = true;
    refresh();
  };
  f.qty.oninput = () => {
    byCount = false;
    refresh();
  };
  f.pack.oninput = () => {
    manualSize = true;
    refresh();
  };
  f.querySelector(".convertLink").onclick = () => {
    const unit = f.unit.value;
    if (unit === "pcs") return;
    openConverter({
      name: f.elements.namedItem("name").value,
      custom: +f.gramsPerTsp.value,
      back: "ingredient",
      target: unit,
      action: "Set stock",
      hint: unit,
      accept: (u) => u === unit,
      apply: (n) => {
        f.qty.value = n;
        f.qty.dispatchEvent(new Event("input", { bubbles: true }));
      },
    });
  };
  f.price.oninput = refresh;
  refresh();
  f.onsubmit = (e) => {
    e.preventDefault();
    const packUnit = f.unit.value,
      scale = factor(packUnit);
    const x = {
      name: f.elements.namedItem("name").value,
      unit: baseUnit(packUnit),
      gramsPerTsp: packUnit === "pcs" ? null : +f.gramsPerTsp.value || null,
      packUnit,
      container: f.container.value,
      equivalent: f.equivalent ? +f.equivalent.value : undefined,
      price: +f.price.value,
    };
    for (let k of ["pack", "qty", "low"]) x[k] = clean(+f[k].value * scale);
    if (i == null) selectedRecipe = -1;
    api("items", { i, x });
  };
  const history = d.history
    .filter((h) => h.action === "items" && h.i === i && h.record)
    .reverse();
  if (history.length)
    modal
      .querySelector(".sheetBody")
      .insertAdjacentHTML(
        "beforeend",
        "<details><summary>Pack price history</summary>" +
          history
            .map(
              ({ at, record: t }) =>
                "<p>" +
                new Date(at).toLocaleString() +
                " · " +
                money(t.price) +
                " / " +
                t.pack +
                " " +
                t.unit +
                "</p>",
            )
            .join("") +
          "</details>",
      );
}
function ovenFields(r) {
  const previous = d.ovenDefaults || {};
  const fy = Baking.year();
  const b = {
    temp: 0,
    from: 0,
    to: 0,
    runs: 1,
    watts: 2850,
    model: "HBF011BR1I/08",
    preheat: 0,
    duty: 40,
    mode: 0,
    category: 0,
    ...previous,
    ...r.bake,
  };
  if (!r.bake && r.inputs?.tariff > 0) b.category = -1;
  if (!Baking.rate(b.category, fy)) b.category = -1;
  const rate =
    Baking.rate(b.category, fy) ?? r.inputs?.tariff ?? previous.tariff ?? 0;
  const optional = (title, k, placeholder) =>
    field(
      title,
      k,
      b[k] || "",
      "number",
      'inputmode=decimal placeholder="' + placeholder + '"',
    ).replace(" required ", " ");
  const pick = (title, k, list) =>
    Pickers.picker(
      title,
      k,
      list.map((label, id) => [id, label]),
      b[k],
    );
  return (
    "<h3>Baking settings</h3><div class=pair>" +
    optional("Temperature (°C)", "temp", "180") +
    field("Oven loads", "runs", b.runs) +
    optional("Bake time (min)", "from", "14") +
    optional("Up to (min)", "to", "16") +
    "</div><small>Enter minutes per load. Leave the upper time blank for a fixed duration.</small>" +
    pick("Heating mode", "mode", Baking.modes) +
    "<details class=ovenConfig><summary>Bosch oven & preheating</summary>" +
    field(
      "Bosch model (E-Nr)",
      "model",
      b.model,
      "text",
      'maxlength=60 placeholder="See the door frame"',
    ).replace(" required ", " ") +
    "<div class=pair>" +
    optional("Rated power (W)", "watts", "From label") +
    field("Preheat (min)", "preheat", b.preheat) +
    field("Heater on at 180 °C (%)", "duty", b.duty, "number", "max=100") +
    field(
      "Metered kWh per batch",
      "oven",
      r.bake?.manual ?? r.inputs?.oven ?? 0,
    ) +
    "</div>" +
    "<small><a href='https://media3.bosch-home.com/Documents/specsheet/en-IN/HBF011BR1I.pdf' target='_blank' rel='noopener'>Bosch HBF011BR1I</a> is rated at 2,850 W. If changing models, update the watts from the label. Enter the actual preheat time once for the batch. The 40% heater setting is an editable assumption. Adjust it for your mode. A positive meter reading replaces the estimate.</small></details>" +
    Pickers.picker(
      "MESCOM tariff",
      "category",
      [
        ...Baking.classes.map((label, id) => [id, label]),
        [-1, "Custom bill rate"],
      ],
      b.category,
    ) +
    field("Electricity (₹/kWh)", "tariff", rate) +
    "<small id=tariffInfo></small><div class=note id=energyInfo aria-live=polite></div>"
  );
}
function readBaking(f, values, inputs) {
  const b = { model: values.model.trim(), manual: inputs.oven };
  for (const key of [
    "temp",
    "from",
    "to",
    "mode",
    "watts",
    "preheat",
    "runs",
    "duty",
    "category",
  ])
    b[key] = +values[key];
  const rate = Baking.rate(b.category);
  const fy = Baking.year();
  const error = Baking.validate(b);
  f.querySelector("#tariffInfo").innerHTML =
    (rate
      ? "FY " +
        fy +
        "–" +
        String(fy + 1).slice(-2) +
        " · Base energy charge only. Check the category on your bill."
      : "Using your custom rate.") +
    ' <a href="https://mescom.karnataka.gov.in/uploads/media_to_upload1753185199.pdf" target="_blank" rel="noopener">MESCOM schedule, pp. 20, 22, 28</a>. Excludes fixed charges, taxes, rebates and bill adjustments.';
  const info = f.querySelector("#energyInfo");
  if (error) {
    info.textContent = error;
    return { error };
  }
  const e = Baking.energy(b, b.manual);
  inputs.oven = e.used;
  const round = (n) => Number(n.toFixed(3));
  const hint = e.estimated
    ? "Estimated " +
      round(e.estimated) +
      " kWh" +
      (e.low !== e.high
        ? " (" + round(e.low) + "–" + round(e.high) + " kWh)"
        : "")
    : "Add baking settings and rated watts under Bosch oven to estimate consumption.";
  info.innerHTML =
    "<b>" +
    (e.minutes ? e.minutes + " min average per load" : "Oven energy") +
    "</b><small>" +
    hint +
    "</small><div class=row><span>" +
    (b.manual ? "Metered" : "Oven") +
    " · " +
    round(e.used) +
    " kWh</span><b>" +
    money(e.used * inputs.tariff) +
    "</b></div>" +
    (!e.used || !inputs.tariff
      ? "<small class=error>Oven electricity is excluded until you enter usage and a rate.</small>"
      : "") +
    "<details><summary>How this is calculated</summary><small>Rated kW × hours at full power for preheat, plus baking hours × rated kW × heater duty. Duty scales with the temperature difference from 25 °C, capped at 100%. Time ranges use the midpoint. Mode is recorded for reference. This is an estimate, not a meter reading.</small></details>";
  return { b };
}

function recipeQuantity(text) {
  const fractions = { "¼":"1/4", "½":"1/2", "¾":"3/4", "⅓":"1/3", "⅔":"2/3", "⅛":"1/8" };
  const value = text.replace(/[¼½¾⅓⅔⅛]/g, c => " " + fractions[c]).trim();
  const parts = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (parts && +parts[3]) return +(parts[1] || 0) + +parts[2] / +parts[3];
  return /^\d*\.?\d+$/.test(value) ? Number(value) : NaN;
}
function formula(i) {
  const r = d.recipes[i] || {},
    v = { ...Pricing.defaults, other: r.extra ?? 0, ...r.inputs };
  const pair = (...names) =>
    "<div class=pair>" +
    names.map(([key, label]) => field(label, key, v[key])).join("") +
    "</div>";
  const group = (title, content) =>
    "<details><summary>" + title + "</summary>" + content + "</details>";
  show(
    "Recipe & pricing",
    "<form class=formula>" +
      field("Recipe name", "name", r.name, "text", "maxlength=90") +
      "<div class=pair>" +
      field("Cookies per batch", "yield", r.yield ?? 12) +
      field("Baked weight each (g)", "weight", v.weight) +
      "</div><h3>Ingredients per batch</h3><small>Choose a stock item or type a new name. Add missing pack prices later in Inventory.</small><div id=lines></div><button type=button class=add>+ Add ingredient</button><small>1 tsp = 5 ml · 1 tbsp = 15 ml · 1 cup = 240 ml. Approximate weights vary by brand and packing. Set your own grams per tsp in Inventory.</small><h3>Batch costs</h3><small>Enter your actual usage. Zero values are excluded.</small>" +
      ovenFields(r) +
      group(
        "Effort & packaging",
        pair(
          ["minutes", "Work time (min)"],
          ["hourly", "Labour (₹/hour)"],
          ["other", "Packaging & other (₹)"],
        ) +
          (r.extra && !r.inputs
            ? "<p>Previous combined costs are in Other. Remove any amounts you split out.</p>"
            : ""),
      ) +
      group(
        "LPG & electricity",
        pair(
          ["gas", "LPG used (g)"],
          ["gasRate", "LPG rate (₹/kg)"],
          ["cold", "Fridge share (kWh)"],
        ) +
          "<small>Allocate only this batch’s share of refrigeration. It uses the same rate as the oven.</small>",
      ) +
      group(
        "Initial setup cost",
        pair(
          ["setupCost", "Equipment (₹)"],
          ["batches", "Batches to recover"],
        ) +
          "<small>Setup cost is spread over these batches. Avoid recording it again in expenses.</small>",
      ) +
      "<h3>Pricing per cookie</h3>" +
      field("Target margin (%)", "margin", r.margin ?? 40, "number", "max=99") +
      group(
        "Compare local baker prices",
        pair(["marketLow", "Low (₹/g)"], ["marketHigh", "High (₹/g)"]) +
          '<p>Replace these retail examples with quotes from home bakers near you. Divide pack price by net grams. Prices are a snapshot, not a market average.</p><p><a href="https://earlyfoods.com/products/ragi-choco-butter-cookies-130gms" target="_blank" rel="noopener">Early Foods</a> ₹185 / 130 g · <a href="https://www.cookiemanindia.com/products/choc-chunk-cookies-soft-and-chewy" target="_blank" rel="noopener">Cookie Man</a> ₹375 / 250 g · <a href="https://www.bombaysweetshop.com/products/chocolate-butter-cookies-80g" target="_blank" rel="noopener">Bombay Sweet Shop</a> ₹185 / 80 g</p>',
      ) +
      "<div id=calc class=estimate aria-live=polite></div>" +
      field("Selling price per cookie (₹)", "price", r.price ?? 0) +
      "<small>Use 0 to leave the selling price undecided.</small><button class=primary>Save</button></form>",
  );
  const f = modal.querySelector("form"),
    rows = f.querySelector("#lines"),
    calc = f.querySelector("#calc");
  const category = f.elements.namedItem("category");
  category.oninput = () => {
    const rate = Baking.rate(+category.value);
    if (rate != null) f.tariff.value = rate;
  };
  f.tariff.oninput = () => {
    category.value = "-1";
    category.nextElementSibling.firstChild.textContent = "Custom bill rate";
  };
  let seq = 0;
  function add(name = "", amount = "", unit = "g", override = "") {
    const row = document.createElement("div");
    row.className = "ingredient";
    row.innerHTML =
      '<div class=row><input aria-label="Ingredient name" placeholder="Ingredient name" maxlength=90 required value="' +
      esc(name) +
      '"><button type=button aria-label="Remove ingredient">×</button></div><div class=pair>' +
      field("Quantity", "p" + seq++, amount, "text", 'placeholder="1 or 1/2" maxlength=30') +
      Pickers.picker("Measure", "", unitOptions(unit), unit) +
      '</div><small aria-live="polite"></small><details class="override"><summary>Use measured weight</summary><label>Total grams for this row<input type="number" inputmode="decimal" min="0.000000001" step="any" value="' +
      override + '"></label><small>Clear to use the automatic conversion.</small></details>';
    const input = row.querySelector("input"),
      select = row.querySelector(".pick");
    const convert = document.createElement("button");
    const measure = select.previousElementSibling,
      quantity = row.querySelector("[name]"),
      manual = row.querySelector(".override input");
    let chosen = !!name;
    function resetWeight() {
      manual.value = "";
      manual.closest("details").open = false;
    }
    if (override) manual.closest("details").open = true;
    quantity.oninput = resetWeight;
    measure.oninput = () => {
      chosen = true;
      resetWeight();
    };
    function match() {
      const t = d.items.find(
        (t) => t.name.toLowerCase() === input.value.trim().toLowerCase(),
      );
      const base = t?.unit || baseUnit(Pricing.suggest(input.value).unit);
      if (!chosen || (t && (base === "pcs") !== (measure.value === "pcs")))
        measure.value = base;
      convert.hidden = measure.value === "pcs";
      Pickers.choices(select, unitOptions().filter(([u]) =>
        !t || (u === "pcs") === (base === "pcs")));
    }
    match();
    input.oninput = () => { resetWeight(); match(); };
    row.querySelector("button").onclick = () => {
      dirty = true;
      row.remove();
      update();
    };
    convert.type = "button";
    convert.className = "convertLink";
    convert.textContent = "Unit calculator";
    row.append(convert);
    convert.onclick = () => {
      const amount = quantity;
      const allowed = JSON.parse(select.dataset.items).map(([id]) => id);
      const stock = d.items.find(t => t.name.toLowerCase() === input.value.trim().toLowerCase());
      openConverter({
        name: input.value,
        custom: stock?.gramsPerTsp,
        back: "recipe",
        target: !amount.value ? (stock?.unit || baseUnit(measure.value)) : baseUnit(measure.value) === "ml" ? "g" : "ml",
        action: "Use in recipe",
        hint: allowed.join(", "),
        source:
          measure.value === "mg"
            ? "g"
            : amount.value &&
                ["g", "kg", "ml", "L", "tsp", "tbsp", "cup"].includes(measure.value)
              ? measure.value
              : "tsp",
        amount: measure.value === "mg" ? recipeQuantity(amount.value) / 1000 : recipeQuantity(amount.value),
        accept: (u) => allowed.includes(u),
        apply: (n, u) => {
          chosen = true;
          measure.value = u;
          Pickers.choices(select, JSON.parse(select.dataset.items));
          amount.value = n;
          amount.dispatchEvent(new Event("input", { bubbles: true }));
        },
      });
    };
    Pickers.pantry(input);
    rows.append(row);
  }
  r.parts?.forEach((n, j) => {
    if (n) {
      const unit = r.measures?.[j] || d.items[j].unit;
      const entry = r.entries?.[j], item = d.items[j];
      // Fall back to saved stock quantities if the reference weight changed.
      if (entry && recipeMeasure(item.name, item, entry.amount, entry.unit, entry.override).value === n)
        add(item.name, entry.amount, entry.unit, entry.override);
      else add(item.name, clean(n / factor(unit)), unit);
    }
  });
  if (!rows.children.length) add();
  f.querySelector(".add").onclick = () => {
    add();
    rows.lastChild.querySelector("input").focus();
    update();
  };
  function update() {
    const values = Object.fromEntries(new FormData(f)),
      inputs = {};
    for (const key of Object.keys(v)) inputs[key] = +values[key];
    const { b, error } = readBaking(f, values, inputs);

    const qty = +values.yield,
      margin = +values.margin,
      price = +values.price;
    let ingredients = 0,
      missing = [],
      lines = [],
      invalid = "",
      names = new Set();
    for (const row of rows.children) {
      const [input, num] = row.querySelectorAll("input"),
        name = input.value.trim(),
        unit = row.querySelector(".picker input").value,
        amount = recipeQuantity(num.value),
        key = name.toLowerCase();
      const t = d.items.find((t) => t.name.toLowerCase() === key),
        info = row.querySelector("small");
      const details = row.querySelector(".override");
      const manual = details.querySelector("input");
      details.hidden = baseUnit(unit) !== "ml";
      row.querySelector(".convertLink").hidden = unit === "pcs";
      const override = !details.hidden && manual.value ? +manual.value : undefined;
      const result = recipeMeasure(name, t, amount, unit, override);
      const { value, target, grams, approximate } = result;
      let message = "";
      if (!name || !Number.isFinite(amount) || amount < 0.000001)
        message = "Enter an ingredient and a positive quantity, such as 1/2.";
      else if (names.has(key)) message = "Combine duplicate ingredients.";
      else if (!(value > 0) || !Number.isFinite(value))
        message = target === "g"
          ? "Enter the measured grams below or set grams per tsp in Inventory."
          : "Use the stock unit or set grams per tsp in Inventory.";
      if (message) {
        invalid = message;
        info.textContent = name && num.value ? message : "";
        continue;
      }
      const display = n => Number(n.toPrecision(6));
      const parts = [];
      if (target === "ml") parts.push(display(value) + " ml");
      if (grams != null)
        parts.push((approximate ? "≈ " : "") + display(grams) + " g" + (override ? " measured" : ""));
      else if (target === "ml") parts.push("Weight unknown · set grams per tsp in Inventory");
      if (!t || t.pending) {
        missing.push(name);
        parts.push("Pack price needed in Inventory");
      } else {
        const c = value * t.price / t.pack;
        ingredients += c;
        parts.push(money(c), money(t.price) + " per " + t.pack + " " + t.unit);
      }
      info.textContent = parts.join(" · ");
      names.add(key);
      lines.push({ name, amount, unit, override });
    }
    if (!lines.length) invalid = "Add an ingredient.";
    if (
      !Number.isInteger(qty) ||
      qty <= 0 ||
      inputs.weight <= 0 ||
      !Number.isInteger(inputs.batches) ||
      inputs.batches <= 0 ||
      margin >= 100 ||
      inputs.marketHigh < inputs.marketLow
    )
      invalid =
        "Check batch yield, weight, recovery batches, margin and local rates.";
    if (invalid || error) {
      calc.textContent = invalid || error;
      return;
    }
    const x = {
      name: values.name,
      yield: qty,
      lines,
      inputs,
      margin,
      price,
      bake: b,
    };
    if (missing.length) {
      calc.textContent =
        "Save this recipe, then set pack prices in Inventory for " +
        missing.join(", ") +
        ".";
      return x;
    }
    const batch = ingredients + Pricing.extra(inputs),
      each = batch / qty,
      range = Pricing.range(each, inputs, margin);
    calc.innerHTML =
      Object.entries({ Ingredients: ingredients, ...Pricing.breakdown(inputs) })
        .map(
          ([k, n]) =>
            "<div class=row><span>" +
            k +
            "</span><b>" +
            money(n) +
            "</b></div>",
        )
        .join("") +
      (!inputs.oven || !inputs.tariff
        ? "<small class=error>Oven electricity excluded. Check baking settings.</small>"
        : "") +
      "<hr><div class=row>Batch " +
      money(batch) +
      " <b>" +
      money(each) +
      " each</b></div><p>Suggested selling range</p><strong>" +
      money(range.low) +
      " – " +
      money(range.high) +
      "</strong><small>Based on " +
      inputs.weight +
      " g and " +
      margin +
      "% target margin. " +
      (range.above
        ? "Your target exceeds the comparison range. Upper price allows 10% above target."
        : "Uses editable comparison rates and protects your margin.") +
      "</small>" +
      (inputs.marketLow === Pricing.defaults.marketLow &&
      inputs.marketHigh === Pricing.defaults.marketHigh
        ? "<small>Indian retail examples · edit Compare local baker prices for your market.</small>"
        : "") +
      (Object.values(Pricing.breakdown(inputs)).every((x) => x === 0)
        ? "<small>Ingredients only. Add batch costs for a fuller estimate.</small>"
        : "") +
      btn(
        "Use " + money(range.low),
        "this.form.price.value=" + range.low + ";this.form.oninput()",
      ) +
      (price
        ? "<p>Current margin " + ((1 - each / price) * 100).toFixed(1) + "%</p>"
        : "");
    return x;
  }
  f.oninput = update;
  f.onchange = update;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const x = update();
    if (!x) {
      calc.scrollIntoView();
      return;
    }
    const id = i ?? d.recipes.length;
    if (await api("formula", { x, i })) {
      selectedRecipe = id;
      if (Pricing.pending(d.recipes[id], d.items)) go(4);
    }
  };
  update();
}
