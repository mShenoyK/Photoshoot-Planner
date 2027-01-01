import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const app = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    PORT: "3248",
    DB_FILE: ":memory:",
    RENDER: "",
    DATABASE_URL: "",
    PRATHIKSHA_PIN: "126543",
    MOHITH_PIN: "123432",
  },
  stdio: "inherit",
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(20000);
  const url = "http://127.0.0.1:3248";
  for (let i = 0; i < 250; i++) {
    try {
      if ((await fetch(url + "/healthz")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const start = await p.request.post(url+"/api",{data:{action:"login",user:"Prathiksha",pin:"126543"}});
  const r = await p.request.post(url + "/api", {
    data: {
      action: "setup",
      version: (await start.json()).version,
      user: "Prathiksha",
      pin: "001122",
      confirmPin: "001122",
    },
  });
  assert(r.ok());
  await p.goto(url);
  const tap = (name) => p.getByRole("button", { name, exact: true }).tap();
  const sheet = p.locator("dialog");
  async function closed() {
    await sheet.waitFor({ state: "hidden" });
    await p.waitForFunction(() => !history.state?.sheet);
  }
  async function checkSheet() {
    await sheet.waitFor();
    const box = await sheet.boundingBox();
    assert(
      Math.abs(box.y + box.height - p.viewportSize().height) < 2,
      JSON.stringify(box),
    );
    assert.equal(box.width, p.viewportSize().width);
    assert(await sheet.evaluate((s) => s.scrollWidth <= s.clientWidth));
  }
  p.on("pageerror", (err) => console.error(err));
  for (const width of [390, 1024]) {
    await p.setViewportSize({ width, height: 844 });
    await tap("Stock");
    await tap("Ingredient");
    const trigger = p.getByRole("button", { name: "Unit", exact: true });
    const button = await trigger.boundingBox();
    const icon = await trigger.locator("svg").boundingBox();
    assert(Math.abs(button.x + button.width - icon.x - icon.width - 15) < 1);
    assert(
      Math.abs(button.y + button.height / 2 - icon.y - icon.height / 2) < 1,
    );
    await trigger.tap();
    const kg = p.getByRole("option", { name: "kg", exact: true });
    await kg.waitFor();
    await p.screenshot({ path: "../menu-" + width + ".png" });
    await kg.tap();
    assert.equal(await trigger.innerText(), "kg");
    await trigger.focus();
    await p.keyboard.press("Enter");
    await kg.waitFor();
    await p.keyboard.press("Escape");
    await kg.waitFor({ state: "hidden" });
    assert(await sheet.isVisible());
    await trigger.tap();
    await p.waitForFunction(
      () => document.activeElement.localName === "md-menu-item",
    );
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await kg.waitFor({ state: "hidden" });
    assert.equal(await trigger.innerText(), "ml");
    await tap("Close");
    await tap("Discard changes");
    await closed();
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await tap("Home");
  await tap("Prathiksha");
  await checkSheet();
  await p.touchscreen.tap(20, 20);
  await closed();
  await tap("Planner");
  await tap("Task");
  await checkSheet();
  await p.locator("input[name=name]").fill("Test draft");
  await p.goBack();
  await tap("Keep editing");
  assert.equal(await p.locator("input[name=name]").inputValue(), "Test draft");
  await tap("Close");
  await tap("Discard changes");
  await closed();
  await tap("Recipes");
  await tap("Recipe");
  await checkSheet();
  await p.setViewportSize({ width: 390, height: 410 });
  await checkSheet();
  const save = p.locator(".sheetFoot button");
  assert((await save.boundingBox()).y < 366);
  await p.setViewportSize({ width: 390, height: 844 });
  await checkSheet();
  const box = await sheet.boundingBox(),
    cdp = await p.context().newCDPSession(p);
  for (const [type, dy] of [
    ["touchStart", 10],
    ["touchMove", 60],
    ["touchMove", 155],
    ["touchEnd", 155],
  ])
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: 190, y: box.y + dy }],
    });
  await closed();
  await p.getByRole("button", { name: "Recipe", exact: true }).press("Enter");
  await checkSheet();
  await p.goBack();
  await closed();
  await p.setViewportSize({ width: 1024, height: 800 });
  await tap("Recipe");
  assert((await sheet.boundingBox()).width <= 480);
  await p.keyboard.press("Escape");
  await closed();
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.context().setOffline(true);
  await p.reload();
  await p.getByText("Try again").waitFor();
  console.log(
    "Drawer, navigation, swipe, keyboard-sized viewport, desktop and offline checks passed",
  );
} finally {
  await browser?.close();
  app.kill();
}
