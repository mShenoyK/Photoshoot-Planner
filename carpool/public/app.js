const $ = (id) => document.getElementById(id),
  view = $("screen");
const today = () => new Date().toLocaleDateString("sv-SE");
let day = today(),
  user,
  revision = 0;
function safe(s) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}
async function api(action, data = {}) {
  const response = await fetch("/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.status === 401) {
    auth(!localStorage.member);
    return null;
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
window.onunhandledrejection = (e) => {
  $("err").textContent = e.reason.message;
  $("err").scrollIntoView({ block: "nearest" });
};
function input(name, title, attrs = "") {
  return (
    "<label>" +
    title +
    '<input required maxlength="100" name="' +
    name +
    '" ' +
    attrs +
    "></label>"
  );
}
function upload(name, title) {
  return (
    '<label class="upload"><span class="avatar">+</span><span>' +
    title +
    '<small>Optional</small></span><input type=file accept="image/*" name="' +
    name +
    '"></label>'
  );
}
async function resize(file) {
  if (!file.size) return "";
  const img = await createImageBitmap(file),
    canvas = document.createElement("canvas"),
    scale = Math.min(1, 600 / Math.max(img.width, img.height));
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.78);
}
document.onchange = async (e) => {
  if (e.target.type === "file" && e.target.files.length) {
    const src = await resize(e.target.files[0]);
    e.target.parentElement.firstElementChild.outerHTML =
      '<img class="avatar" alt="" src="' + src + '">';
  }
};
function auth(create) {
  revision++;
  $("account").innerHTML = "";
  $("err").textContent = "";
  view.innerHTML = `<img src="/drive.svg" alt=""><h1>${create ? "Create your account" : "Welcome back"}</h1><p>${create ? "Find a ride or share your spare seats." : "Enter your PIN to see your rides."}</p>
<form id="${create ? "register" : "login"}">${create ? upload("avatar", "Add profile photo") + input("name", "Full name", 'autocomplete=name placeholder="Your name"') : ""}
${input("pin", create ? "Choose a unique 4-digit PIN" : "4-digit PIN", 'type=password inputmode=numeric pattern="[0-9]{4}" autocomplete=off placeholder="•  •  •  •"')}
<small>Use this PIN only for Tandem. Keep it private.</small>
<button class="primary">${create ? "Create account" : "Log in"} &nbsp; →</button></form>
<footer>${create ? "Already have an account?" : "New to Tandem?"} <button class="link" onclick="auth(${!create})">${create ? "Log in" : "Create account"}</button></footer>`;
  view.querySelector("[name=pin]").maxLength = 4;
}
async function init() {
  user = await api("me");
  if (!user) return;
  day =
    /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(sessionStorage.travelDay) &&
    sessionStorage.travelDay >= today()
      ? sessionStorage.travelDay
      : today();
  localStorage.member = "yes";
  $("account").innerHTML =
    '<button class="link" onclick="logout()">Log out</button>';
  if (user.admin)
    $("account").insertAdjacentHTML(
      "afterbegin",
      '<button class="link" onclick="adminPage()">Admin</button> &nbsp; ',
    );
  page("find");
}
async function logout() {
  await api("logout");
  sessionStorage.removeItem("travelDay");
  auth(false);
}
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    b = Object.fromEntries(new FormData(f));
  $("err").textContent = "";
  if (f.classList.contains("reset")) {
    b.id = Number(b.id);
    if (b.pin !== b.repeat) throw Error("New PINs must match.");
    if (await api("reset", { id: b.id, current: b.current, pin: b.pin }))
      await adminPage("PIN reset. Share the new PIN privately.");
    return;
  }
  if (f.busy) return;
  f.busy = true;
  try {
    for (const key of ["avatar", "photo"])
      if (b[key]) b[key] = await resize(b[key]);
    if (f.id === "create") b.live = e.submitter.value === "publish";
    const saved = await api(f.id, b);
    if (!saved) return;
    if (f.id === "create") {
      user.car = saved.car;
      day = b.day;
      sessionStorage.travelDay = day;
      page("mine");
    } else init();
  } finally {
    f.busy = false;
  }
};
function carFields() {
  return `<h2>Car details</h2>
${input("make", "Car make & model", 'placeholder="Toyota Corolla"')}
${input("plate", "Registration number")}
<label>Trim<select name="trim"><option>Petrol</option><option>Diesel</option><option>EV</option></select></label>
${upload("photo", "Add car photo")}`;
}
function changeCar() {
  $("vehicle").innerHTML = carFields();
  for (const k of ["make", "plate", "trim"])
    document.querySelector("[name=" + k + "]").value = user.car[k];
  $("vehicle").insertAdjacentHTML(
    "beforeend",
    "<small>Saving this ride replaces your saved car and photo for future trips.</small>",
  );
}
async function adminPage(message = "") {
  const ticket = ++revision;
  $("err").textContent = "";
  const users = await api("users");
  if (!users || ticket !== revision) return;
  const count = users.filter((u) => u.core).length;
  view.innerHTML = `<button class="link" onclick="page('find')">← Back to rides</button>
  <h1>Admin</h1><p role="status">${safe(message)}</p>
  <h2>Core group · ${count}</h2><p>${count ? "Only Core members can post and see Core rides." : "Add the first member to create the Core group."} Include yourself to share Core rides.</p>
  <h2>Users · ${users.filter((u) => u.active).length} active of ${users.length}</h2><small>Active means a login session is still valid.</small>
  ${users
    .map(
      (u) => `<article><b>${safe(u.name)} ${u.id === user.id ? "(you)" : ""}</b>
  <small>Account #${u.id} · ${u.active ? "Active" : "Signed out"} · ${u.core ? "Core member" : "Outside Core"}</small>
  <button onclick="membership(${u.id},${!u.core})">${u.core ? "Remove from Core" : "Add to Core"}</button>
  ${
    u.id === user.id
      ? ""
      : `<details><summary>Reset PIN</summary><form class="reset">
  <small>Verify this user’s identity first. Resetting signs them out on all devices.</small>
  <input type="hidden" name="id" value="${u.id}">
  ${["Your admin PIN", "New PIN for this user", "Repeat new PIN"].map((title, i) => `<label>${title}<input required type="password" autocomplete="off" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" name="${["current", "pin", "repeat"][i]}"></label>`).join("")}
  <button class="primary">Reset PIN and sign out user</button></form></details>`
  }
  </article>`,
    )
    .join("")}`;
  window.scrollTo(0, 0);
}
async function membership(id, core) {
  if (
    !core &&
    !confirm(
      "Remove this member? Their Core rides will be unpublished and their seats on other Core rides released.",
    )
  )
    return;
  if (await api("membership", { id, core }))
    await adminPage(core ? "Member added." : "Member removed.");
}
async function page(tab) {
  revision++;
  $("err").textContent = "";
  view.innerHTML = `<nav>${["find", "share", "mine"].map((k, i) => '<button class="' + (tab === k ? "on" : "") + '" onclick="page(\'' + k + "')\">" + ["Find a Ride", "Share a Ride", "My rides"][i] + "</button>").join("")}</nav>`;
  if (tab === "share") {
    const ticket = revision;
    const profile = await api("me");
    if (!profile || ticket !== revision) return;
    user = profile;
    view.innerHTML += `<h1>Share a Ride</h1><form id="create"><div id="vehicle">${user.car ? `<section><b>${safe(user.car.make)}</b><small>${safe(user.car.plate)} · ${user.car.trim}</small><button type="button" onclick="changeCar()">Change car</button></section>` : carFields()}</div><h2>Trip details</h2>
<label>Starting point<select name="start" required><option value="">Choose a starting point</option><option>Udupi - Jodukatte</option><option>Udupi - Kinnimulky</option></select></label>
<label>Destination<input name="end" readonly value="Infosys Nethra (Mudipu)"></label>
${user.core ? '<label>Share with<select name="audience" required><option value="">Choose who can see this ride</option><option value="core">Core group only</option><option value="everyone">Everyone</option></select></label>' : "<small>Shared with everyone when published.</small>"}
<div class="row">${input("day", "Date", 'type=date min="' + today() + '" value="' + day + '"') + input("time", "Start time", "type=time")}</div>
${input("seats", "Passenger seats (excluding driver)", "type=number min=1 max=12 value=3")}
<button class="primary" value="publish">Publish ride</button><button value="draft">Save unpublished</button></form>`;
  } else {
    view.innerHTML +=
      tab === "find"
        ? `<h1>Hi, ${safe(user.name.split(" ")[0])}</h1><p>When are you travelling?</p><input aria-label="Travel date" type="date" min="${today()}" value="${day}" onchange="if(this.value && this.validity.valid){day=this.value;sessionStorage.travelDay=day;loadRides('find')}else this.value=day"><h2>Available rides</h2>`
        : "<h1>My rides</h1><p>Your bookings and the rides you share.</p>";
    view.innerHTML += '<div id="results" aria-live="polite"></div>';
    loadRides(tab);
  }
  window.scrollTo(0, 0);
}
async function loadRides(tab) {
  const r = ++revision;
  $("results").textContent = "Loading…";
  let rows;
  try {
    rows = await api(tab, { day });
  } catch (e) {
    if (r === revision)
      $("results").textContent = "Could not load rides. Please refresh.";
    return;
  }
  if (r !== revision || !rows) return;
  $("results").innerHTML =
    rows
      .map(
        ({
          id,
          details: d,
          avatar,
          name,
          live,
          mine,
          booked,
          restricted,
          confirmed,
          version,
        }) => {
          const time = new Date(d.day + "T" + d.time);
          return `<article><div class="row">${avatar ? '<img alt="" class="avatar" src="' + avatar + '">' : '<b class="avatar">' + safe(name[0]) + "</b>"}
<div><b>${safe(name)}</b><small>${safe(d.make)} (${safe(d.plate)}) · ${d.trim}</small></div></div>
${restricted ? "<small><b>Core group only</b></small>" : ""}<aside><small>Starting point</small><b>${safe(d.start)}</b><small>Destination</small><b>${safe(d.end)}</b></aside>
<div class="row" style="justify-content:space-between"><div><small>${time.toLocaleDateString(undefined, { dateStyle: "medium" })}</small><b>${time.toLocaleTimeString(undefined, { timeStyle: "short" })}</b></div><mark>${d.seats ? d.seats + (d.seats === 1 ? " seat left" : " seats left") : "Full · 0 seats"}</mark></div>
${confirmed.length ? `<div class="roster"><b>Confirmed passengers (${confirmed.length})</b><ul>${confirmed.map((person) => `<li>${safe(person)}</li>`).join("")}</ul></div>` : ""}
${d.photo ? '<details><summary>Car photo</summary><img alt="Car" src="' + d.photo + '"></details>' : ""}
${booked ? '<p style="margin:16px 0 0"><b>Seat booked</b>' + (live ? "" : " · Driver unpublished this ride") + "</p>" : !mine && d.seats ? `<details class="booking"><summary>View ride &amp; book</summary>Reserve one seat from ${safe(d.start)} to ${safe(d.end)}?<small>Your name will be visible to everyone who can view this ride.</small><button class="primary" onclick="bookSeat(this,${id})">Book a Seat</button></details>` : ""}
${mine ? "<details><summary>" + (live ? "Published" : "Unpublished") + ' · Manage ride</summary><button onclick="toggleRide(' + id + "," + version + ')">' + (live ? "Unpublish" : "Publish") + "</button></details>" : ""}</article>`;
        },
      )
      .join("") ||
    `<section><img src="/drive.svg" alt=""><h2>${tab === "find" ? "No rides for this date" : "No rides yet"}</h2><p>${tab === "find" ? "No rides are available on " + day + ". Post your own ride for this day." : "Your published rides and drafts will appear here."}</p><button onclick="page('share')">${tab === "find" ? "Post a Ride" : "Share a Ride"}</button></section>`;
}
view.addEventListener("click", (e) => {
  if (e.target.closest("details,button")) return;
  const panel = e.target.closest("article")?.querySelector(".booking");
  if (panel) panel.open = !panel.open;
});
async function bookSeat(button, id) {
  const current = revision;
  button.disabled = true;
  $("err").textContent = "";
  try {
    await api("book", { id });
  } finally {
    button.disabled = false;
    if (current === revision) await loadRides("find");
  }
}
async function toggleRide(id, version) {
  if (await api("toggle", { id, version })) page("mine");
}
init();
