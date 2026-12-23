globalThis.Pricing = (() => {
  const units = {
    g: ["g", 1],
    kg: ["g", 1000],
    mg: ["g", 0.001],
    ml: ["ml", 1],
    L: ["ml", 1000],
    tsp: ["ml", 5],
    tbsp: ["ml", 15],
    cup: ["ml", 240],
    pcs: ["pcs", 1],
  };
  const defaults = {
    minutes: 0,
    hourly: 0,
    gas: 0,
    gasRate: 0,
    oven: 0,
    cold: 0,
    tariff: 0,
    setupCost: 0,
    batches: 100,
    weight: 30,
    marketLow: 1.42,
    marketHigh: 2.31,
  };
  function breakdown(v) {
    return {
      Labour: (v.minutes * v.hourly) / 60,
      LPG: (v.gas * v.gasRate) / 1000,
      Oven: v.oven * v.tariff,
      Refrigeration: v.cold * v.tariff,
      Equipment: v.setupCost / v.batches,
      Other: v.other,
    };
  }
  function extra(v) {
    return Object.values(breakdown(v)).reduce((a, b) => a + b, 0);
  }
  function range(cost, v, margin) {
    const floor = cost / (1 - margin / 100),
      lo = v.marketLow * v.weight,
      hi = v.marketHigh * v.weight;
    const low = Math.ceil(Math.max(lo, floor));
    return {
      low,
      high: Math.max(low, Math.ceil(floor > hi ? floor * 1.1 : hi)),
      above: floor > hi,
    };
  }
  function pending(r, items) {
    return r.parts.some((n, i) => n && items[i].pending);
  }
  const containers = [
    "Packet",
    "Bottle",
    "Carton",
    "Jar",
    "Box",
    "Bag",
    "Unit",
  ];
  function suggest(name, base, preferMatch = false) {
    const text = name.trim().toLowerCase();
    let unit = "g",
      container = "Packet";
    const rules = [
      [
        /\b(baking[ -]*soda|bicarb(?:onate)?(?: of soda)?|sodium hydrogen carbonate|baking powder)\b/,
        "g",
        "Packet",
      ],
      [
        /\b(powder|flour|chips|solids|meal|sugar|salt|seeds|flakes|granules|maida|atta|zest)\b/,
        "g",
        "Packet",
      ],
      [
        /\b(extract|essence|syrup|vinegar|juice|water|flavou?ring)\b/,
        "ml",
        "Bottle",
      ],
      [
        /\b(eggs?|lemons?|oranges?|bananas?|liners?|wrappers?|sheets?|boxes|stickers?|pods?|vanilla beans?)\b/,
        "pcs",
        "Unit",
      ],
      [
        /\b(honey|jam|spread|peanut butter|almond butter|nutella|ghee|paste)\b/,
        "g",
        "Jar",
      ],
      [/\b(chocolate|condensed milk)\b/, "g", "Packet"],
      [/\b(milk|buttermilk|whipping cream|fresh cream)\b/, "L", "Carton"],
      [/\b(oil|vanilla)\b/, "ml", "Bottle"],
    ];
    for (const [pattern, measure, kind] of rules) {
      if (pattern.test(text)) {
        unit = measure;
        container = kind;
        if (preferMatch) return { unit, container };
        break;
      }
    }
    if (base && units[unit][0] !== base)
      return {
        unit: base,
        container:
          base === "pcs" ? "Unit" : base === "ml" ? "Bottle" : "Packet",
      };
    return { unit, container };
  }
  return {
    containers,
    suggest,
    units,
    defaults,
    breakdown,
    extra,
    range,
    pending,
  };
})();
