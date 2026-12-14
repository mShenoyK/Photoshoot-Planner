import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  await p.goto("http://localhost:3000");
  const fill = (k, v) => p.fill("[name=" + k + "]", v),
    click = (t) =>
      p.getByRole("button", { name: t, exact: true }).first().click();
  await fill("name", "Test Driver");
  await fill("pin", "0123");
  await p.click(".primary");
  await click("Share a Ride");
  for (const [k, v] of Object.entries({
    make: "Toyota",
    plate: "TEST",
    start: "Station",
    end: "Park",
    time: "23:59",
  }))
    await fill(k, v);
  await click("Publish ride");
  await p.waitForSelector("summary");
  await click("Find a Ride");
  await p.waitForSelector("article");
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 375));
  await click("Log out");
  await fill("pin", "0123");
  await p.click(".primary");
  await p.waitForSelector("article");
  await p.click("summary");
  await click("Unpublish");
  await p.getByText(/Unpublished ·/).waitFor();
  await click("Find a Ride");
  await p.getByText("No rides for this date").waitFor();
  console.log("Mobile smoke passed");
} finally {
  await browser.close();
}
