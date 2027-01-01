import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const child = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    RENDER: "",
    DATABASE_URL: "",
    DB_FILE: ":memory:",
    MOHITH_PIN: "112233",
    PRATHIKSHA_PIN: "001122",
    PORT: "3211",
  },
  stdio: "inherit",
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(20000);
  p.on("pageerror", (e) => console.error(e));
  const click = (name) => p.getByRole("button", { name, exact: true }).click(),
    fill = (key, value) =>
      p.locator('[name="' + key + '"]').fill(String(value)),
    save = async () => {
      await click("Save");
      await p.waitForSelector("dialog", { state: "hidden" });
    };
  for (let n = 0; n < 250; n++) {
    try {
      if ((await fetch("http://127.0.0.1:3211/healthz")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await p.goto("http://localhost:3211");
  await p.waitForSelector(".login");
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "../login.png" });
  assert.equal(await p.getByText("Create account").count(), 0);
  await fill("pin", "001122");
  await click("Sign in");
  await p.locator("[name=confirmPin]").waitFor();
  await fill("pin", "012345");
  await fill("confirmPin", "111222");
  await click("Save PIN and sign in");
  await p.getByText("Your PINs must match.").waitFor();
  await fill("confirmPin", "012345");
  await click("Save PIN and sign in");
  await p.waitForSelector(".hero");
  await p.screenshot({ path: "../home.png" });
  await click("Stock");
  await click("Ingredient");
  for (let [k, v] of Object.entries({
    name: "Flour",
    pack: 1000,
    count: 0.5,
    price: 100,
  }))
    await fill(k, v);
  assert.equal(await p.locator("[name=qty]").inputValue(), "500");
  const pickConversion = async (title, value) => {
    await click(title);
    await p.getByRole("option", { name: value, exact: true }).click();
  };
  await click("Unit calculator");
  await pickConversion("From", "½ cup");
  await fill("weight", 1000);
  await p.getByRole("button", { name: /Set stock/ }).click();
  assert.equal(await p.locator("[name=qty]").inputValue(), "500");
  await save();
  await click("Recipes");
  await click("Menu & catalogue");
  await click("+ Custom variety");
  await fill("variety", "Almond oats");
  await fill("quantity", "6 cookies");
  await fill("total", 180);
  await fill("highlight", "Rolled oats");
  await click("Preview & download");
  const menuCanvas = p.locator(".catalogue canvas");
  await p.getByText("Download JPEG", {exact:true}).waitFor();
  assert.equal(await menuCanvas.getAttribute("width"), "1080");
  assert.equal(await menuCanvas.getAttribute("height"), "1920");
  await click("A4 PDF");
  await p.getByText("Download PDF", {exact:false}).waitFor();
  await click("Save menu");
  await p.locator("dialog").waitFor({ state:"hidden" });
  await click("Menu & catalogue");
  assert.equal(await p.locator("[name=variety]").inputValue(), "Almond oats");
  await click("Close");
  await click("Unit calculator");
  for (const width of [320, 1280, 375]) {
    await p.setViewportSize({ width, height: 812 });
    const header = p.locator(".sheetHead");
    await header.evaluate(el => Promise.all(el.parentElement.getAnimations().map(a => a.finished)));
    const [row, back, arrow, title] = await Promise.all(
      [header, header.locator("button"), header.locator("svg"), header.locator("h2")]
        .map(locator => locator.boundingBox()),
    );
    const middle = box => box.y + box.height / 2;
    assert(back.x - row.x <= 20);
    assert.equal(back.width, 44);
    assert.equal(back.height, 44);
    assert(Math.abs(arrow.x + arrow.width / 2 - back.x - 22) < 1);
    assert(Math.abs(middle(arrow) - middle(back)) < 1);
    assert(Math.abs(middle(title) - middle(back)) < 1);
    assert(Math.abs(title.x - back.x - back.width - 12) < 1);
  }
  await pickConversion("From", "¼ cup");
  await pickConversion("Cup size", "250 ml");
  assert.match(await p.locator("#converted").innerText(), /62[.]5 ml/);
  await click("Done");
  await click("Recipe");
  await fill("name", "Choco");
  await p.getByLabel("Ingredient name").fill("Flo");
  await p.getByRole("option", { name: "Flour", exact: true }).click();
  assert.equal(await p.getByLabel("Ingredient name").inputValue(), "Flour");
  await p.locator("#lines .convertLink").click();
  await pickConversion("From", "Cup");
  await p.screenshot({ path: "../conversion.png" });
  await p.getByRole("button", { name: /Use in recipe/ }).click();
  assert.equal(await p.locator("[name=p0]").inputValue(), "120");
  await p.locator("#lines .convertLink").click();
  await fill("amount", 99);
  await click("Back to recipe");
  assert.equal(await p.locator("[name=p0]").inputValue(), "120");
  assert.equal(await p.locator("[name=name]").inputValue(), "Choco");
  await fill("price", 10);
  await save();
  await click("Orders");
  await click("New order");
  await fill("name", "Test");
  await fill("qty", 12);
  await save();
  await click("Bulk orders");
  const cards = p.locator(".customerCard");
  await click("+ Add customer");
  await cards.last().getByText("Remove").click();
  assert.equal(await cards.count(), 2);
  await cards.first().locator("[name=name]").fill("Maya");
  assert.equal(await cards.first().locator("input").count(), 2);
  assert.equal(await p.locator("dialog [name=date]").count(), 1);
  await cards.first().locator("[name=boxes]").fill("3");
  await cards.last().locator("[name=name]").fill("Ria");
  await fill("perBox", 6);
  await fill("boxPrice", 55);
  await p.getByText("2 orders · 4 boxes · 24 cookies · ₹220").waitFor();
  await p.screenshot({ path: "../sharedbulk.png" });
  await click("Save orders");
  await p.getByRole("button", { name: /Ria/ }).click();
  await click("Edit order");
  assert.equal(await p.locator("[name=boxPrice]").inputValue(), "55");
  await fill("boxes", 2);
  await click("Save changes");
  await p.getByRole("button", { name: /Ria.*110/ }).waitFor();
  for (let action of [
    "Start baking & deduct stock",
    "Mark ready",
    "Mark delivered",
  ]) {
    await p.getByRole("button", { name: /Test/ }).click();
    await click(action);
    await p.waitForSelector("dialog", { state: "hidden" });
  }
  await click("Stock");
  await p.getByText(/380 g/).waitFor();
  await p.getByText(/0[.]38 packets/).waitFor();
  await click("Ingredient");
  for (const [name, container, unit] of [
    ["Eggs", "Unit", "pcs"],
    ["Milk", "Carton", "L"],
    ["Baking Soda", "Packet", "g"],
    ["Vanilla extract", "Bottle", "ml"],
  ]) {
    await fill("name", name);
    assert.equal(await p.locator("[name=container]").inputValue(), container);
    assert.equal(await p.locator("[name=unit]").inputValue(), unit);
  }
  await fill("name", "Almond extract");
  await fill("count", 3);
  await fill("pack", 100);
  await fill("price", 80);
  assert.match(
    await p.locator("#packInfo").innerText(),
    /300 ml on hand.*₹240/,
  );
  await fill("qty", 250);
  assert.equal(await p.locator("[name=count]").inputValue(), "2.5");
  await save();
  await p.getByText(/2[.]5 bottles/).waitFor();
  await p.getByRole("button", { name: /Almond extract/ }).click();
  await click("Unit");
  await p.getByRole("option", { name: "g", exact: true }).click();
  await fill("pack", 40);
  await save();
  await p.getByRole("button", { name: /Almond extract/ }).click();
  assert.equal(await p.locator("[name=unit]").inputValue(), "g");
  assert.equal(await p.locator("[name=qty]").inputValue(), "100");
  await save();
  await click("P&L");
  await p.getByText("₹108 net").waitFor();
  await click("Expense");
  await fill("name", "Transport");
  await fill("amount", 8);
  await save();
  await p.getByText("₹100 net").waitFor();
  await click("Planner");
  await click("Task");
  await fill("name", "Clean");
  await save();
  await click("Ask");
  await fill(
    "q",
    "Is my current pricing strategy working out? Whether to fix the cost per 100 grams or fix the cost to back track the weight per box?",
  );
  await click("Send");
  await p.getByText(/Set a minimum selling price per 100 g/).waitFor();
  assert.match(await p.locator(".chat").innerText(), /1 delivered orders? /);
  await click("Profit this month");
  await p.getByText(/₹100 net/).waitFor();
  for (let name of [
    "Home",
    "Planner",
    "P&L",
    "Orders",
    "Recipes",
    "Stock",
    "Ask",
  ]) {
    await click(name);
    assert(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      name,
    );
  }
  await click("Recipes");
  await click("Recipe");
  await fill("name", "Butter cookies");
  await fill("yield", 10);
  await p.getByLabel("Ingredient name").fill("Butter");
  await fill("p0", 250);
  await click("+ Add ingredient");
  await p.getByLabel("Ingredient name").last().fill("Vanilla");
  await p.getByRole("button", { name: "Measure", exact: true }).last().click();
  await p.screenshot({ path: "../measure.png" });
  await p.getByRole("option", { name: "tsp", exact: true }).click();
  await fill("p1", 2);
  await p.screenshot({ path: "../recipe.png" });
  for (const group of [
    "Bosch oven & preheating",
    "Effort & packaging",
    "LPG & electricity",
    "Initial setup cost",
  ])
    await p.getByText(group, { exact: true }).click();
  for (const [k, v] of Object.entries({
    temp: 180,
    from: 14,
    to: 16,
    preheat: 10,
  }))
    await fill(k, v);
  assert.match(await p.locator("#energyInfo").innerText(), /0\.76 kWh/);
  for (const [k, v] of Object.entries({
    minutes: 30,
    hourly: 120,
    other: 5,
    gas: 100,
    gasRate: 80,
    oven: 1,
    cold: 0.25,
    tariff: 8,
    setupCost: 5000,
    batches: 100,
  }))
    await fill(k, v);
  await save();
  await p.getByText("Inventory", { exact: true }).waitFor();
  assert.equal(await p.locator("[name=stockRecipe]").inputValue(), "1");
  assert.equal(await p.locator(".line").count(), 2);
  await p.screenshot({ path: "../stock.png" });
  await click("Orders");
  await click("New order");
  await click("Recipe");
  await p.getByRole("option", { name: "Butter cookies", exact: true }).click();
  await fill("name", "Early booking");
  await click("Boxes");
  await fill("boxes", 3);
  await fill("perBox", 4);
  await fill("boxPrice", 250);
  await p.getByText("Total ₹750 · Cost pending").waitFor();
  await save();
  await click("Stock");
  for (const [name, unit, pack, price] of [
    ["Butter", "kg", 1, 500],
    ["Vanilla", "ml", 100, 200],
  ]) {
    await p.getByRole("button", { name: new RegExp(name) }).click();
    await p.getByRole("button", { name: "Unit", exact: true }).last().click();
    await p.getByRole("option", { name: unit, exact: true }).click();
    await fill("pack", pack);
    await fill("price", price);
    await fill("qty", pack);
    await fill("low", pack / 4);
    await save();
  }
  // ₹145 ingredients + ₹60 labour + ₹5 packaging + ₹8 LPG + ₹10 electricity + ₹50 equipment
  await p.getByText("₹27.8 per cookie").waitFor();
  await click("View recipe");
  await p.getByText("₹47 – ₹70").waitFor();
  await click("Use ₹47");
  await p.screenshot({ path: "../range.png" });
  await save();
  await click("Orders");
  await click("New order");
  await p.getByRole("button", { name: "Recipe", exact: true }).last().click();
  await p.getByRole("option", { name: "Butter cookies", exact: true }).click();
  await fill("name", "Range test");
  await fill("qty", 10);
  await p.getByText("Total ₹470 · Cost ₹278").waitFor();
  await click("Boxes");
  await fill("boxes", 2);
  await fill("perBox", 5);
  assert.equal(await p.locator("[name=boxPrice]").inputValue(), "");
  await fill("boxPrice", 220);
  await fill("perBox", 6);
  assert.equal(await p.locator("[name=boxPrice]").inputValue(), "220");
  await fill("perBox", 5);
  await click("Cookies");
  await p.getByText("Total ₹470 · Cost ₹278").waitFor();
  await click("Boxes");
  await p.getByText("Total ₹440 · Cost ₹278").waitFor();
  await save();
  await p.getByRole("button", { name: /Range test/ }).click();
  await p.getByText("Sale ₹440 · Cost ₹278", { exact: false }).last().waitFor();
  await p.keyboard.press("Escape");
  await click("Stock");
  await p
    .getByRole("button", { name: "Ingredients by recipe", exact: true })
    .last()
    .click();
  await p.getByRole("option", { name: "Choco", exact: true }).click();
  assert.equal(await p.locator(".line").count(), 1);
  await click("Home");
  for (const width of [320, 375, 768, 1280]) {
    await p.setViewportSize({ width, height: 850 });
    for (const tab of ["Home", "Orders", "Planner"]) {
      await click(tab);
      const rect = await p
        .getByRole("button", { name: "New order" })
        .boundingBox();
      assert(
        rect.height === 44 && rect.x + rect.width <= width - 15,
        JSON.stringify(rect),
      );
    }
  }
  await click("Prathiksha");
  assert.equal(await p.getByText("Create account").count(), 0);
  await click("Sign out");
  await p.getByText("PIN for Prathiksha").waitFor();
  await fill("pin", "012345");
  await click("Sign in");
  await click("Prathiksha");
  await click("Sign out");
  await p.waitForSelector(".entry");
  await click("Mohith");
  await fill("pin", "112233");
  await click("Sign in");
  await p.locator("[name=confirmPin]").waitFor();
  await fill("pin", "012345");
  await fill("confirmPin", "111222");
  await click("Save PIN and sign in");
  await p.getByText("Your PINs must match.").waitFor();
  await fill("confirmPin", "012345");
  await click("Save PIN and sign in");
  await click("Mohith");
  await p.getByText("Temporary PIN for Prathiksha").waitFor();
  await p.locator("summary").filter({ hasText: "Create account" }).click();
  await fill("displayName", "Test Baker");
  await p.locator("#createUser [name=pin]").fill("123456");
  await click("Create account");
  await p.locator("dialog").waitFor({state:"hidden"});
  await click("Mohith");
  await click("Sign out");
  await p.getByText("PIN for Mohith").waitFor();
  await click("Test Baker");
  await fill("pin", "123456");
  await click("Sign in");
  await p.getByText("Set your PIN, Test Baker").waitFor();
  console.log("Passed");
} finally {
  await browser?.close();
  child.kill();
}
