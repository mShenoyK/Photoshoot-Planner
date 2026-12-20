globalThis.Baking = (() => {
  const schedule = {
    2025: [5.8, 7, 4.5],
    2026: [5.8, 6.8, 4.4],
    2027: [5.75, 6.6, 4.3],
  };
  const classes = [
    "LT-1 · Domestic",
    "LT-3(a) · Commercial",
    "LT-5 · Industrial",
  ];
  const modes = [
    "Top & bottom heat",
    "Half width grill",
    "Full width grill",
    "Bottom heat",
    "Other",
  ];
  function year(date = new Date()) {
    const ist = new Date(date.getTime() + 19800000);
    return ist.getUTCFullYear() - (ist.getUTCMonth() < 3 ? 1 : 0);
  }
  function rate(key, fy = year()) {
    return schedule[fy]?.[key];
  }
  function validate(b) {
    if (
      !b ||
      typeof b.model !== "string" ||
      b.model.length > 60 ||
      !Number.isInteger(b.mode) ||
      !modes[b.mode] ||
      ![-1, 0, 1, 2].includes(b.category)
    )
      return "Check your oven model, mode and tariff.";
    for (const [key, max] of Object.entries({
      temp: 500,
      from: 1440,
      to: 1440,
      watts: 30000,
      preheat: 240,
      duty: 100,
      runs: 100,
    })) {
      if (!Number.isFinite(b[key]) || b[key] < 0 || b[key] > max)
        return "Check " + key + " (0–" + max + ").";
    }
    if (!Number.isInteger(b.runs) || b.runs < 1 || b.duty <= 0)
      return "Enter a positive heater percentage and whole number of oven loads.";
    if (
      b.model.toUpperCase() === "HBF011BR1I/08" &&
      b.temp &&
      (b.temp < 50 || b.temp > 275)
    )
      return "Choose a temperature between 50 and 275 °C for this Bosch oven.";
    if (b.temp || b.from || b.to) {
      if (b.temp <= 25 || !b.from)
        return "Enter a temperature over 25 °C and a baking time.";
      if (b.to && b.to < b.from)
        return "Maximum time must be at least the minimum time.";
    }
    return "";
  }
  function energy(b, manual = 0) {
    const end = b.to || b.from;
    const minutes = (b.from + end) / 2;
    // Approximate steady heat loss relative to 180 °C in a 25 °C kitchen.
    const duty = Math.min(
      1,
      Math.max(0, ((b.duty / 100) * (b.temp - 25)) / 155),
    );
    const kwh = (t) =>
      b.watts && b.from
        ? (b.watts / 60000) * (b.preheat + duty * t * b.runs)
        : 0;
    return {
      minutes,
      low: kwh(b.from),
      high: kwh(end),
      estimated: kwh(minutes),
      used: manual || kwh(minutes),
    };
  }
  function summary(b) {
    if (!b?.temp) return "";
    return (
      b.temp +
      " °C · " +
      b.from +
      (b.to && b.to !== b.from ? "–" + b.to : "") +
      " min · " +
      modes[b.mode]
    );
  }
  return { classes, modes, year, rate, validate, energy, summary };
})();
