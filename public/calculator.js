let selectedRecipe = -1;
const factor = (u) => Pricing.units[u][1],
  baseUnit = (u) => Pricing.units[u][0],
  clean = (n) => Number(n.toPrecision(12));
const unitOptions = (u, base, pack = false) =>
  Object.keys(Pricing.units)
    .filter(
      (k) =>
        (!base || baseUnit(k) === base) &&
        (!pack || !["tsp", "tbsp", "mg"].includes(k)),
    )
    .map(
      (k) => "<option " + (k === u ? "selected" : "") + ">" + k + "</option>",
    )
    .join("");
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
              (t.qty <= t.low ? "Restock" : "In stock") +
              "</small>",
        "edit('items'," + j + ")",
      );
    })
    .join("");
  return (
    heading("Inventory", "items", "Ingredient") +
    '<label>Ingredients by recipe<select name="stockRecipe" onchange="selectedRecipe=Number(this.value);render()"><option value="-1">All ingredients</option>' +
    d.recipes
      .map(
        (r, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === selectedRecipe ? "selected" : "") +
          ">" +
          esc(r.name) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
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
    unit = r.packUnit || r.unit || "g",
    scale = factor(unit);
  show(
    "Ingredient",
    "<form>" +
      field("Name", "name", r.name, "text", "maxlength=90") +
      "<label>Unit<select name=unit>" +
      unitOptions(unit, r.unit, true) +
      "</select></label><small>Pack size, stock and threshold use this unit.</small><div class=pair>" +
      field(
        "Pack size",
        "pack",
        r.pending || !r.pack ? "" : clean(r.pack / scale),
      ) +
      field("Pack price (₹)", "price", r.pending ? "" : r.price) +
      field("Stock on hand", "qty", clean((r.qty || 0) / scale)) +
      field("Low stock threshold", "low", clean((r.low || 0) / scale)) +
      "</div><button class=primary>Save</button></form>",
  );
  const f = modal.querySelector("form");
  let prev = unit;
  f.unit.onchange = () => {
    const next = f.unit.value;
    for (let k of ["pack", "qty", "low"])
      if (f[k].value && baseUnit(prev) === baseUnit(next))
        f[k].value = clean((+f[k].value * factor(prev)) / factor(next));
    prev = next;
  };
  f.onsubmit = (e) => {
    e.preventDefault();
    const packUnit = f.unit.value,
      scale = factor(packUnit);
    const x = {
      name: f.elements.namedItem("name").value,
      unit: baseUnit(packUnit),
      packUnit,
      price: +f.price.value,
    };
    for (let k of ["pack", "qty", "low"]) x[k] = clean(+f[k].value * scale);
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
      "</div><h3>Ingredients per batch</h3><small>Choose a stock item or type a new name. Add missing pack prices later in Inventory.</small><datalist id=pantry>" +
      d.items
        .map((t) => '<option value="' + esc(t.name) + '"></option>')
        .join("") +
      "</datalist><div id=lines></div><button type=button class=add>+ Add ingredient</button><small>1 tsp = 5 ml · 1 tbsp = 15 ml. Weigh dry goods in grams.</small><h3>Batch costs</h3><small>Enter your actual usage. Zero values are excluded.</small>" +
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
          ["oven", "Oven (kWh)"],
          ["cold", "Fridge share (kWh)"],
          ["tariff", "Electricity (₹/kWh)"],
        ) +
          "<small>Include preheating. Multiply kW by hours or use a meter. Allocate only this batch’s share of refrigeration.</small>",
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
  let seq = 0;
  function add(name = "", amount = "", unit = "g") {
    const row = document.createElement("div");
    row.className = "ingredient";
    row.innerHTML =
      '<div class=row><input aria-label="Ingredient name" placeholder="Ingredient name" list=pantry maxlength=90 required value="' +
      esc(name) +
      '"><button type=button aria-label="Remove ingredient">×</button></div><div class=pair>' +
      field("Quantity", "p" + seq++, amount) +
      "<label>Measure<select>" +
      unitOptions(unit) +
      "</select></label></div><small></small>";
    const input = row.querySelector("input"),
      select = row.querySelector("select");
    function match() {
      const t = d.items.find(
        (t) => t.name.toLowerCase() === input.value.trim().toLowerCase(),
      );
      select.innerHTML = unitOptions(select.value, t?.unit);
    }
    match();
    input.oninput = match;
    row.querySelector("button").onclick = () => {
      dirty = true;
      row.remove();
      update();
    };
    rows.append(row);
  }
  r.parts?.forEach((n, j) => {
    if (n) {
      const unit = r.measures?.[j] || d.items[j].unit;
      add(d.items[j].name, clean(n / factor(unit)), unit);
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
        unit = row.querySelector("select").value,
        amount = +num.value,
        key = name.toLowerCase();
      const t = d.items.find((t) => t.name.toLowerCase() === key),
        info = row.querySelector("small");
      if (!name || !(amount > 0)) {
        invalid = "Enter an ingredient and positive quantity.";
        info.textContent = "";
      } else if (names.has(key)) {
        invalid = "Combine duplicate ingredients.";
        info.textContent = invalid;
      } else if (!t || t.pending) {
        missing.push(name);
        info.textContent = "Pack price needed in Inventory";
      } else {
        const c = (amount * factor(unit) * t.price) / t.pack;
        ingredients += c;
        info.textContent =
          money(c) + " · " + money(t.price) + " per " + t.pack + " " + t.unit;
      }
      names.add(key);
      lines.push({ name, amount, unit });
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
    if (invalid) {
      calc.textContent = invalid;
      return;
    }
    const x = { name: values.name, yield: qty, lines, inputs, margin, price };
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
