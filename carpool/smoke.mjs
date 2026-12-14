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
  const day = "2099-01-02";
  await p.fill('[aria-label="Travel date"]', day);
  await p.getByText(/No rides are available on 2099/).waitFor();
  await click("Post a Ride");
  assert.equal(await p.inputValue("[name=day]"), day);
  await fill("seats", "2");
  for (const [k, v] of Object.entries({
    make: "Toyota",
    plate: "TEST",

    time: "23:59",
  }))
    await fill(k, v);
  await p.selectOption("[name=start]", "Udupi - Jodukatte");
  await click("Publish ride");
  await p.waitForSelector("summary");
  await click("Find a Ride");
  await p.waitForSelector("article");
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 375));
  await click("Log out");
  await fill("pin", "0123");
  await p.click(".primary");
  await p.fill('[aria-label="Travel date"]', day);
  await p.waitForSelector("article");
  await click("Share a Ride");
  await p.getByText("Toyota").waitFor();
  assert.equal(await p.locator("[name=make]").count(), 0);
  for (const [k, v] of Object.entries({
    day,

    time: "23:59",
  }))
    await fill(k, v);
  await p.selectOption("[name=start]", "Udupi - Jodukatte");
  await click("Publish ride");
  await p.locator("article").nth(1).waitFor();
  const call = async (ctx, action, data) =>
    ctx.request.post("http://localhost:3000/" + action, { data });
  const riders = await Promise.all(
    ["6543", "8765", "9876"].map(async (pin, index) => {
      const ctx = await browser.newContext({
        viewport: { width: 375, height: 812 },
      });
      assert.ok(
        (
          await call(ctx, "register", {
            name: ["Ana & Jo", "Ben", "Cam"][index],
            pin,
            avatar: "",
          })
        ).ok(),
      );
      return ctx;
    }),
  );
  const passenger = await riders[0].newPage();
  passenger.setDefaultTimeout(4000);
  await passenger.goto("http://localhost:3000");
  await passenger.fill('[aria-label="Travel date"]', day);
  await passenger.getByText("2 seats left").click();
  await passenger.getByText("Book a Seat").first().click();
  await passenger.getByText("Seat booked").waitFor();
  await passenger.reload();
  await passenger.getByText("1 seat left").waitFor();
  const [ride] = await (await call(riders[0], "mine", {})).json();
  assert.deepEqual(ride.confirmed, ["Ana & Jo"]);
  for (const ctx of [p.context(), riders[1]]) {
    const found = await (await call(ctx, "find", { day })).json();
    assert.deepEqual(
      found.find((item) => item.id === ride.id).confirmed,
      ride.confirmed,
    );
  }
  const book = (ctx) =>
    call(ctx, "book", { id: ride.id }).then((r) => r.status());
  assert.equal(await book(riders[0]), 409);
  assert.equal(await book(p.context()), 409);
  const outcomes = await Promise.all(riders.slice(1).map(book));
  assert.deepEqual([...outcomes].sort(), [200, 409]);
  await passenger.reload();
  await passenger.getByText("Full · 0 seats").waitFor();
  await p.reload();
  await p.fill('[aria-label="Travel date"]', day);
  await p.getByText("Full · 0 seats").waitFor();
  const expected = ["Ana & Jo", outcomes[0] === 200 ? "Ben" : "Cam"];
  for (const page of [p, passenger]) {
    const full = page.locator("article").filter({ hasText: "Full · 0 seats" });
    assert.deepEqual(
      await full.locator(".roster li").allTextContents(),
      expected,
    );
    assert.equal(await full.getByText("Book a Seat").count(), 0);
  }
  const other = await (
    await call(riders[1 + outcomes.indexOf(409)], "find", { day })
  ).json();
  assert.deepEqual(
    other.find((item) => item.id === ride.id).confirmed,
    expected,
  );
  await p
    .locator("article")
    .filter({ hasText: "Full · 0 seats" })
    .locator("summary")
    .click();
  await click("Unpublish");
  await p.getByText(/Unpublished ·/).waitFor();
  await click("Find a Ride");
  await p.getByText("3 seats left").waitFor();
  assert.equal(await p.locator("article").count(), 1);
  await p.click("summary");
  await click("Unpublish");
  await p
    .getByText(/Unpublished ·/)
    .first()
    .waitFor();
  await click("Find a Ride");
  await p.getByText("No rides for this date").waitFor();
  if (process.env.TEST_ADMIN_PIN) {
    const admin = await browser.newPage();
    admin.setDefaultTimeout(4500);
    await admin.goto("http://localhost:3000");
    await admin.getByText("Log in").click();
    await admin.fill("[name=pin]", process.env.TEST_ADMIN_PIN);
    await admin.click(".primary");
    await admin.getByText("Admin", { exact: true }).click();
    await admin.getByText("Test Driver", { exact: true }).waitFor();
    const driver = p.context();
    assert.equal((await call(driver, "users", {})).status(), 403);
    const users = await (await call(admin.context(), "users", {})).json();
    const target = users.find((u) => u.name === "Ana & Jo");
    const member = async (core) =>
      assert.ok(
        (
          await call(admin.context(), "membership", { id: target.id, core })
        ).ok(),
      );
    await admin
      .locator("article")
      .filter({ hasText: "Test Driver" })
      .getByText("Add to Core")
      .click();
    await admin.getByText("Member added.").waitFor();
    await member(true);
    await click("Share a Ride");
    await p.selectOption("[name=audience]", "core");
    await p.selectOption("[name=start]", "Udupi - Kinnimulky");
    await fill("time", "07:00");
    await click("Publish ride");
    await p.getByText("Core group only").waitFor();
    const find = async (ctx) => (await call(ctx, "find", { day })).json();
    const [privateRide] = await find(riders[0]);
    assert.ok(privateRide.restricted);
    assert.deepEqual(await find(riders[1]), []);
    assert.equal(
      (await call(riders[1], "book", { id: privateRide.id })).status(),
      409,
    );
    assert.ok((await call(riders[0], "book", { id: privateRide.id })).ok());
    await member(false);
    assert.deepEqual(await find(riders[0]), []);
    assert.equal((await find(driver))[0].details.seats, 3);
    const card = admin.locator("article").filter({ hasText: "Ana & Jo" });
    await card.locator("summary").click();
    await card.locator("[name=current]").fill(process.env.TEST_ADMIN_PIN);
    for (const k of ["pin", "repeat"])
      await card.locator("[name=" + k + "]").fill("4466");
    await card.locator(".primary").click();
    await admin.getByText(/PIN reset[.]/).waitFor();
    assert.equal((await call(riders[0], "me", {})).status(), 401);
    assert.ok((await call(riders[0], "login", { pin: "4466" })).ok());
    console.log("Admin, reset and Core checks passed");
  }
  console.log("Mobile smoke passed");
} finally {
  await browser.close();
}
