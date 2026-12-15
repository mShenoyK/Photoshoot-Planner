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
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const day = date.toLocaleDateString("sv-SE");
  async function calendar(page, key = "travel") {
    await page.click("[data-key=" + key + "]");
    if (!(await page.locator('[data-date="' + day + '"]').count()))
      await page.click('[aria-label="Next Month"]');
    await page.click('[data-date="' + day + '"]');
  }
  async function choose(key, text) {
    await p.click("[data-key=" + key + "]");
    await p.locator("dialog").getByText(text, { exact: true }).click();
  }
  await calendar(p);
  await p.getByText(/No rides are available on/).waitFor();
  assert.equal(await p.getByText("Notify Me").count(), 1);
  await p.context().grantPermissions([], { origin: "http://localhost:3000" });
  await click("Notify Me");
  await p.getByText("Stop Alerts", { exact: true }).waitFor();
  await click("Alerts");
  await p.getByText(/Stop Alerts ·/).click();
  await p.getByText("No active alerts.").waitFor();
  await click("← Back To Rides");
  await click("Post A Ride");
  assert.equal(await p.inputValue("[name=day]"), day);
  assert.equal(await p.inputValue("[name=seats]"), "4");
  await p.click("[data-key=seats]");
  assert.deepEqual(await p.locator("dialog .choice").allTextContents(), [
    "3 Seats",
    "4 Seats",
    "5 Seats",
    "6 Seats",
  ]);
  await p.locator("dialog").getByText("3 Seats").click();
  await p.click("[data-key=trim]");
  assert.deepEqual(await p.locator("dialog .choice").allTextContents(), [
    "Petrol",
    "Diesel",
    "EV",
  ]);
  await p.locator("dialog").getByText("Diesel").click();
  await choose("end", "Infosys Nethra (Mudipu)");
  await choose("audience", "Everyone");
  await calendar(p, "day");
  for (const [k, v] of Object.entries({
    make: "Toyota",
    plate: "TEST",
  }))
    await fill(k, v);
  await choose("start", "Udupi - Jodukatte");
  assert.equal(await p.inputValue("[name=time]"), "06:30");
  await click("Publish Ride");
  await p.waitForSelector("summary");
  await click("Find A Ride");
  await p.waitForSelector("article");
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 375));
  if (process.env.TEST_ADMIN_PIN) await p.reload();
  else {
    await click("Log Out");
    await fill("pin", "0123");
    await p.click(".primary");
  }
  await calendar(p);
  await p.waitForSelector("article");
  await click("Share A Ride");
  await p.getByText("Toyota").waitFor();
  assert.equal(await p.locator("[name=make]").count(), 0);
  await click("Change Car");
  assert.equal(await p.locator("[data-key=trim] span").textContent(), "Diesel");
  await choose("trim", "EV");

  await choose("start", "Udupi - Jodukatte");
  assert.equal(await p.inputValue("[name=time]"), "06:30");
  await click("Publish Ride");
  await p.locator("article").nth(1).waitFor();
  await p.locator("article").filter({ hasText: "TEST) · EV" }).waitFor();
  const call = async (ctx, action, data) =>
    ctx.request.post("http://localhost:3000/" + action, { data });
  const riders = await Promise.all(
    ["6543", "8765", "9876", "1144"].map(async (pin, index) => {
      const ctx = await browser.newContext({
        viewport: { width: 375, height: 812 },
      });
      assert.ok(
        (
          await call(ctx, "register", {
            name: ["Ana & Jo", "Ben", "Cam", "Dee"][index],
            pin,
            avatar: "",
          })
        ).ok(),
      );
      return ctx;
    }),
  );
  const alerts = async (ctx) =>
    (await (await call(ctx, "alerts", {})).json()).items;
  if (process.env.TEST_PUSH_MOCK) {
    const { createECDH, randomBytes } = await import("node:crypto");
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/mock",
      keys: {
        p256dh: createECDH("prime256v1").generateKeys("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    };
    assert.equal(
      (await call(p.context(), "subscribe", subscription)).status(),
      200,
    );
  }
  const passenger = await riders[0].newPage();
  passenger.setDefaultTimeout(4000);
  await passenger.goto("http://localhost:3000");
  await calendar(passenger);
  await passenger.getByText("3 Seats Left").click();
  await passenger.getByText("Book A Seat").first().click();
  await passenger.getByText("Seat Booked").waitFor();
  await passenger.reload();
  await passenger.getByText("2 Seats Left").waitFor();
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
  assert.equal(await book(riders[3]), 200);
  const outcomes = await Promise.all(riders.slice(1, 3).map(book));
  assert.deepEqual([...outcomes].sort(), [200, 409]);
  await passenger.reload();
  await passenger.getByText("Full · 0 Seats").waitFor();
  await p.reload();
  await calendar(p);
  await p.getByText("Full · 0 Seats").waitFor();
  const expected = ["Ana & Jo", "Dee", outcomes[0] === 200 ? "Ben" : "Cam"];
  for (const page of [p, passenger]) {
    const full = page.locator("article").filter({ hasText: "Full · 0 Seats" });
    assert.deepEqual(
      await full.locator(".roster li").allTextContents(),
      expected,
    );
    assert.equal(await full.getByText("Book A Seat").count(), 0);
  }
  const other = await (
    await call(riders[1 + outcomes.indexOf(409)], "find", { day })
  ).json();
  assert.deepEqual(
    other.find((item) => item.id === ride.id).confirmed,
    expected,
  );
  const waiting = riders[1 + outcomes.indexOf(409)];
  assert.ok(
    (await call(waiting, "watch", { id: ride.id, enabled: true })).ok(),
  );
  assert.match((await alerts(p.context()))[0].title, /Fully Booked/);
  const patch = { id: ride.id, version: ride.version, time: "08:30" };
  assert.equal((await call(riders[0], "modify", patch)).status(), 409);
  assert.equal(
    (await call(p.context(), "modify", { ...patch, seats: 6 })).status(),
    400,
  );
  await click("My Rides");
  const fullRide = p.locator("article").filter({ hasText: "Full · 0 Seats" });
  await fullRide.locator("summary").click();
  await click("Modify");
  await choose("start", "Udupi - Kinnimulky");
  assert.equal(await p.inputValue("[name=time]"), "06:30");
  await p.click("[data-key=time]");
  await p.getByRole("group", { name: "Hour" }).getByText("08").click();
  await p.locator("dialog .primary").click();
  await click("Save Changes");
  await fullRide.getByText("Udupi - Kinnimulky").waitFor();
  const [updated] = await (await call(riders[0], "mine", {})).json();
  assert.deepEqual(updated.confirmed, expected);
  assert.deepEqual(updated.details, {
    ...ride.details,
    start: "Udupi - Kinnimulky",
    time: "08:30",
    seats: 0,
  });
  assert.equal((await call(p.context(), "modify", patch)).status(), 409);
  for (const ctx of [waiting, riders[0]])
    assert.equal((await alerts(ctx))[0].title, "Ride Updated");
  const drawer = passenger.getByRole("dialog", { name: "Cancel Seat?" });
  await passenger.locator("[data-cancel]").click();
  await drawer.getByText("Keep Seat").click();
  await passenger.getByText("Seat Booked").waitFor();
  assert.equal(
    (await (await call(riders[0], "mine", {})).json())[0].id,
    ride.id,
  );
  await passenger.locator("[data-cancel]").click();
  await drawer.getByRole("button", { name: "Cancel Seat" }).click();
  await passenger.getByText("1 Seat Left").waitFor();
  assert.equal((await alerts(waiting))[0].title, "Seat Available");
  assert.equal((await alerts(p.context()))[0].title, "Seat Cancelled");
  assert.equal(await book(riders[0]), 200);
  await click("Find A Ride");
  await p.waitForSelector("article");
  assert.equal(await p.locator("[data-unpublish]").count(),0);
  await click("My Rides");
  await fullRide.locator("summary").click();
  await fullRide.getByText("Unpublish").click();
  await p.getByText("Confirmed Seats: 3").waitFor();
  await click("Keep Published");
  assert.equal((await (await call(riders[0],"mine",{})).json()).length,1);
  await fullRide.getByText("Unpublish").click();
  await click("Unpublish Ride");
  await p.getByText("4 Seats Left").waitFor();
  assert.equal(await p.locator("article").count(),1);
  for (const ctx of [riders[0],riders[3],riders[1+outcomes.indexOf(200)]]) {
    assert.deepEqual(await (await call(ctx,"mine",{})).json(),[]);
    assert.match((await alerts(ctx))[0].body,/seat has been cancelled/);
  }
  assert.equal(await book(riders[0]),409);
  await p.click("summary");
  await click("Unpublish");
  await click("Unpublish Ride");
  await p.getByText("No Rides Yet").waitFor();
  await click("Find A Ride");
  await p.getByText("No Rides For This Date").waitFor();
  if (process.env.TEST_ADMIN_PIN) {
    const admin = await browser.newPage();
    admin.setDefaultTimeout(4500);
    await admin.goto("http://localhost:3000");
    await admin.getByText("Log In").click();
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
      .getByText("Add To Core")
      .click();
    await admin.getByText("Member added.").waitFor();
    await member(true);
    for (const ctx of riders.slice(0, 2))
      assert.ok((await call(ctx, "watch", { day, enabled: true })).ok());
    await click("Share A Ride");
    await choose("audience", "Core Group Only");
    await choose("start", "Udupi - Kinnimulky");
    assert.equal(await p.inputValue("[name=time]"), "06:35");
    await p.click("[data-key=time]");
    await p.getByRole("group", { name: "Hour" }).getByText("07").click();
    await p.locator("dialog .primary").click();
    assert.equal(await p.inputValue("[name=time]"), "07:35");
    await click("Publish Ride");
    await p.getByText("Core Group Only").waitFor();
    const find = async (ctx) => (await call(ctx, "find", { day })).json();
    const [privateRide] = await find(riders[0]);
    assert.ok(privateRide.restricted);
    assert.equal((await alerts(riders[0]))[0].title, "New Ride Available");
    assert.ok(
      !(await alerts(riders[1])).some(
        (item) => item.title === "New Ride Available",
      ),
    );
    assert.deepEqual(await find(riders[1]), []);
    assert.equal(
      (await call(riders[1], "book", { id: privateRide.id })).status(),
      409,
    );
    assert.ok((await call(riders[0], "book", { id: privateRide.id })).ok());
    await p.locator("article.core-ride .core-badge").waitFor();
    await p.locator("article.core-ride summary").click();
    await click("Modify");
    await choose("audience", "Everyone");
    await click("Save Changes");
    await p.locator("article").first().waitFor();
    assert.equal(await p.locator(".core-badge").count(), 0);
    const [opened] = await find(riders[1]);
    assert.equal(opened.details.seats, 3);
    assert.deepEqual(opened.confirmed, ["Ana & Jo"]);
    const changeAudience = (ride, audience) =>
      call(driver, "modify", { id: ride.id, version: ride.version, audience });
    assert.ok((await changeAudience(opened, "core")).ok());
    await member(false);
    assert.deepEqual(await find(riders[0]), []);
    assert.equal((await find(driver))[0].details.seats, 4);
    assert.ok((await changeAudience((await find(driver))[0], "everyone")).ok());
    assert.ok((await call(riders[1], "book", { id: privateRide.id })).ok());
    assert.equal(
      (await changeAudience((await find(driver))[0], "core")).status(),
      409,
    );
    const card = admin.locator("article").filter({ hasText: "Ana & Jo" });
    await card.locator("summary").click();
    await card.locator("[name=current]").fill(process.env.TEST_ADMIN_PIN);
    for (const k of ["pin", "repeat"])
      await card.locator("[name=" + k + "]").fill("4466");
    await card.locator(".primary").click();
    await admin.getByText(/PIN reset[.]/).waitFor();
    assert.equal((await call(riders[0], "me", {})).status(), 401);
    assert.ok((await call(riders[0], "login", { pin: "4466" })).ok());
    // Test both notification choices with disposable accounts only.
    const ben = users.find(u=>u.name==="Ben");
    const payload={id:ben.id,notify:false,confirmed:true,current:process.env.TEST_ADMIN_PIN};
    assert.equal((await call(driver,"deactivate",payload)).status(),403);
    const self=await (await call(admin.context(),"me",{})).json();
    assert.equal((await call(admin.context(),"deactivate",{...payload,id:self.id})).status(),400);
    const disable=async (account,choice)=>{
      await admin.locator("[data-disable='"+account.id+"']").click();
      const dialog=admin.getByRole("dialog");
      await dialog.locator("[name=notice]").selectOption(choice);
      await dialog.locator("[name=current]").fill(process.env.TEST_ADMIN_PIN);
      await dialog.getByText("Confirm Deactivation").click();
      await admin.getByText("Account #"+account.id+" deactivated.",{exact:false}).waitFor();
      assert.equal(await admin.locator("[data-disable='"+account.id+"']").count(),0);
    };
    await disable(ben,"silent");
    assert.equal((await call(riders[1],"me",{})).status(),401);
    assert.equal((await find(driver))[0].details.seats,4);
    const details={day,time:"08:00",start:"Udupi - Jodukatte",end:"Infosys Nethra (Mudipu)",seats:4,make:"Sample",plate:"TEST",photo:"",trim:"EV"};
    for(const live of [true,false])assert.ok((await call(riders[0],"create",{...details,live})).ok());
    const owned=(await find(riders[0])).find(r=>r.mine);
    assert.ok((await call(riders[2],"book",{id:owned.id})).ok());
    await disable(target,"notify");
    assert.equal((await call(riders[0],"me",{})).status(),401);
    assert.ok(!(await find(driver)).some(r=>r.id===owned.id));
    assert.match((await alerts(riders[2]))[0].body,/seat has been cancelled/);
    console.log("Admin, reset, Core and deactivation checks passed");
  }
  const samples = [
    "2098-09-01 07:00",
    "2001-01-02 06:00",
    "2098-08-01 08:00",
    "2001-01-02 08:00",
    "2098-08-01 06:00",
  ];
  for (const stamp of samples) {
    const [day, time] = stamp.split(" ");
    assert.ok(
      (
        await call(p.context(), "create", {
          day,
          time,
          start: "Udupi - Jodukatte",
          end: "Infosys Nethra (Mudipu)",
          seats: 4,
          live: true,
        })
      ).ok(),
    );
  }
  const sorted = await (await call(p.context(), "mine", {})).json();
  assert.deepEqual(
    sorted
      .map(({ details: d }) => d.day + " " + d.time)
      .filter((s) => samples.includes(s)),
    [4, 2, 0, 3, 1].map((i) => samples[i]),
  );
  await click("My Rides");
  await p.getByText("Past Rides", { exact: true }).waitFor();
  assert.deepEqual(await p.locator("#results h2").allTextContents(), [
    "Upcoming Rides",
    "Past Rides",
  ]);
  console.log("Mobile smoke passed");
} finally {
  await browser.close();
}
