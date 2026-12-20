globalThis.Pricing = (() => {
  const units = {
    g: ["g", 1],
    kg: ["g", 1000],
    mg: ["g", 0.001],
    ml: ["ml", 1],
    L: ["ml", 1000],
    tsp: ["ml", 5],
    tbsp: ["ml", 15],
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
  return { units, defaults, breakdown, extra, range, pending };
})();
