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
  p.setDefaultTimeout(3000);
  p.on("pageerror", (e) => console.error(e));
  const click = (name) => p.getByRole("button", { name, exact: true }).click(),
    fill = (key, value) =>
      p.locator('[name="' + key + '"]').fill(String(value)),
    save = async () => {
      await click("Save");
      await p.waitForSelector("dialog", { state: "hidden" });
    };
  await p.goto("http://localhost:3211");
  await p.waitForSelector(".login");
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "../login.png" });
  await click("Create account");
  await fill("inviteCode", "001122");
  await click("Continue");
  await p.locator("[name=confirmPin]").waitFor();
  await fill("pin", "012345");
  await fill("confirmPin", "111222");
  await click("Create account and enter Studio");
  await p.getByText("Your PINs must match.").waitFor();
  await fill("confirmPin", "012345");
  await click("Create account and enter Studio");
  await p.waitForSelector(".hero");
  await p.screenshot({ path: "../home.png" });
  await click("Stock");
  await click("Ingredient");
  for (let [k, v] of Object.entries({
    name: "Flour",
    pack: 1000,
    qty: 500,
    price: 100,
  }))
    await fill(k, v);
  await save();
  await click("Recipes");
  await click("Recipe");
  await fill("name", "Choco");
  await fill("p0", 120);
  await fill("price", 10);
  await save();
  await click("Orders");
  await click("New order");
  await fill("name", "Test");
  await fill("qty", 12);
  await save();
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
  await click("Prathiksha");
  await click("Sign out");
  await click("Sign in");
  await fill("pin", "012345");
  await click("Sign in");
  await click("Prathiksha");
  await click("Sign out");
  await p.waitForSelector(".entry");
  await p.goto("http://localhost:3211/#account=Mohith&invite=112233");
  await p.reload();
  await p.locator("[name=confirmPin]").waitFor();
  await fill("pin", "012345");
  await fill("confirmPin", "111222");
  await click("Create account and enter Studio");
  await p.getByText("Your PINs must match.").waitFor();
  await fill("confirmPin", "012345");
  await click("Create account and enter Studio");
  await click("Mohith");
  await p.getByText("Temporary PIN for Prathiksha").waitFor();
  console.log("Passed");
} finally {
  await browser?.close();
  child.kill();
}
