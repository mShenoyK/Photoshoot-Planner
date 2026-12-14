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
  if (f.id === "create")
    for (const key of ["start", "audience"]) {
      if (!b[key]) return openPicker(f.querySelector("[data-key=" + key + "]"));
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
${picker("trim", user.car?.trim ?? "Petrol")}
${upload("photo", "Add car photo")}`;
}
function changeCar() {
  $("vehicle").innerHTML = carFields();
  for (const k of ["make", "plate"])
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
const sheet = document.createElement("dialog");
sheet.setAttribute("aria-labelledby", "drawerTitle");
document.body.append(sheet);
const stops = { "Udupi - Jodukatte": "06:30", "Udupi - Kinnimulky": "06:35" };
const destination = "Infosys Nethra (Mudipu)";
const labels = {
  travel: "Travel date",
  day: "Date",
  time: "Start time",
  start: "Starting point",
  end: "Destination",
  audience: "Share with",
  trim: "Trim",
  seats: "Passenger seats",
};
const optionsFor = (k) =>
  ({
    start: Object.keys(stops),
    end: [destination],
    audience: user.core ? ["core", "everyone"] : ["everyone"],
    trim: ["Petrol", "Diesel", "EV"],
    seats: ["3", "4", "5", "6"],
  })[k];
const pad = (n) => String(n).padStart(2, "0");
function display(k, v) {
  if (!v) return "Select";
  if (k === "travel" || k === "day")
    return new Date(v + "T12:00").toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  if (k === "time") {
    const [h, m] = v.split(":");
    return pad(+h % 12 || 12) + ":" + m + (+h < 12 ? " AM" : " PM");
  }
  if (k === "audience") return v === "core" ? "Core group only" : "Everyone";
  return k === "seats" ? v + " seats" : v;
}
function picker(k, v = "") {
  return `<button class="picker" type="button" data-key="${k}" aria-haspopup="dialog" onclick="openPicker(this)"><small>${labels[k]}</small><span>${display(k, v)}</span></button><input type="hidden" name="${k}" value="${v}">`;
}
function openPicker(button) {
  const k = button.dataset.key,
    value = button.nextElementSibling.value;
  function update(el, v) {
    el.nextElementSibling.value = v;
    el.querySelector("span").textContent = display(el.dataset.key, v);
  }
  function choose(v) {
    update(button, v);
    if (k === "start" && value !== v && button.form.id === "create")
      update(view.querySelector("[data-key=time]"), stops[v]);
    sheet.close();
    if (k === "travel") {
      day = v;
      sessionStorage.travelDay = v;
      loadRides("find");
    }
  }
  sheet.innerHTML = `<div class="grip"></div><div class="row"><h2 id="drawerTitle">${labels[k]}</h2><button class="link" onclick="sheet.close()">Cancel</button></div><div id="choices"></div>`;
  const panel = $("choices");
  sheet.showModal();
  sheet.scrollTop = 0;
  if (k === "travel" || k === "day") {
    let month = new Date(value.slice(0, 7) + "-01T12:00");
    function draw() {
      const y = month.getFullYear(),
        m = month.getMonth(),
        prefix = y + "-" + pad(m + 1);
      panel.innerHTML = `<div class="month"><button aria-label="Previous month" ${prefix <= today().slice(0, 7) ? "disabled" : ""}>‹</button><b aria-live="polite">${month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b><button aria-label="Next month">›</button></div><div class="days">${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => "<small>" + d + "</small>").join("")}</div>`;
      const grid = panel.lastElementChild;
      for (let n = 1; n <= new Date(y, m + 1, 0).getDate(); n++) {
        const iso = prefix + "-" + pad(n),
          cell = document.createElement("button");
        cell.textContent = n;
        cell.disabled = iso < today();
        cell.dataset.date = iso;
        cell.setAttribute("aria-label", display(k, iso));
        cell.setAttribute("aria-pressed", iso === value);
        if (n === 1) cell.style.gridColumnStart = month.getDay() + 1;
        cell.onclick = () => choose(iso);
        grid.append(cell);
      }
      panel.querySelectorAll(".month button").forEach(
        (el, i) =>
          (el.onclick = () => {
            month.setMonth(m + (i ? 1 : -1));
            draw();
          }),
      );
    }
    draw();
  } else if (k === "time") {
    const [h, m] = (value || "06:30").split(":");
    const state = [pad(+h % 12 || 12), m, +h < 12 ? "AM" : "PM"];
    panel.innerHTML =
      '<div class="row wheels"></div><button class="primary">Set time</button>';
    const done = panel.lastElementChild;
    const columns = [
      Array.from({ length: 12 }, (_, i) => pad(i + 1)),
      Array.from({ length: 60 }, (_, i) => pad(i)),
      ["AM", "PM"],
    ];
    columns.forEach((items, i) => {
      const col = document.createElement("div");
      col.setAttribute("role", "group");
      col.setAttribute("aria-label", ["Hour", "Minute", "Period"][i]);
      panel.firstElementChild.append(col);
      items.forEach((v) => {
        const el = document.createElement("button");
        el.textContent = v;
        el.setAttribute("aria-pressed", v === state[i]);
        el.onclick = () => {
          col
            .querySelector("[aria-pressed=true]")
            .setAttribute("aria-pressed", false);
          state[i] = v;
          el.setAttribute("aria-pressed", true);
          done.textContent =
            "Set " + state[0] + ":" + state[1] + " " + state[2];
        };
        col.append(el);
      });
    });
    for (const col of panel.firstElementChild.children)
      col.scrollTop = col.querySelector("[aria-pressed=true]").offsetTop - 88;
    done.onclick = () =>
      choose(
        pad((+state[0] % 12) + (state[2] === "PM" ? 12 : 0)) + ":" + state[1],
      );
  } else {
    if (k === "seats") panel.innerHTML = "<p>Excludes the driver</p>";
    for (const v of optionsFor(k)) {
      const el = document.createElement("button");
      el.className = "choice";
      el.textContent = display(k, v);
      el.setAttribute("aria-pressed", v === value);
      el.onclick = () => choose(v);
      panel.append(el);
    }
  }
}
sheet.onclick = (e) => {
  if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top)
    sheet.close();
};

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
${picker("start")}${picker("end", destination)}${picker("audience", user.core ? "" : "everyone")}
${picker("day", day)}<div class="row">${picker("time", "06:30")}${picker("seats", "4")}</div>
<button class="primary" value="publish">Publish ride</button><button value="draft">Save unpublished</button></form>`;
  } else {
    view.innerHTML +=
      tab === "find"
        ? `<h1>Hi, ${safe(user.name.split(" ")[0])}</h1><p>When are you travelling?</p>${picker("travel", day)}<h2>Available rides</h2>`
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
${
  mine
    ? `<details><summary>${live ? "Published" : "Unpublished"} · Manage ride</summary>
<div class="row">${tab === "mine" ? `<button data-edit="${id}">Modify</button>` : ""}<button onclick="toggleRide(${id},${version})">${live ? "Unpublish" : "Publish"}</button></div></details>`
    : ""
}</article>`;
        },
      )
      .join("") ||
    `<section><img src="/drive.svg" alt=""><h2>${tab === "find" ? "No rides for this date" : "No rides yet"}</h2><p>${tab === "find" ? "No rides are available on " + day + ". Post your own ride for this day." : "Your published rides and drafts will appear here."}</p><button onclick="page('share')">${tab === "find" ? "Post a Ride" : "Share a Ride"}</button></section>`;
  for (const button of view.querySelectorAll("[data-edit]")) {
    const ride = rows.find((row) => row.id === Number(button.dataset.edit));
    button.onclick = () => editRide(ride);
  }
}
function editRide({ id, version, details: d }) {
  const ticket = ++revision;
  $("err").textContent = "";
  view.innerHTML = `<h1>Modify ride</h1><p>${display("day", d.day)} · ${safe(d.end)}</p>
  <form id="modify">
  ${picker("start")}${picker("time", d.time)}
  <small>Existing bookings will stay confirmed.</small>
  <button class="primary">Save changes</button>
  <button type="button" onclick="page('mine')">Cancel</button></form>`;
  const form = $("modify");
  form.elements.start.value = d.start;
  form.querySelector("[data-key=start] span").textContent = d.start;
  form.onsubmit = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const changes = { id, version };
    for (const key of ["start", "time"])
      if (form.elements[key].value !== d[key])
        changes[key] = form.elements[key].value;
    if (!changes.start && !changes.time) return page("mine");
    const save = form.querySelector(".primary");
    save.disabled = true;
    try {
      if ((await api("modify", changes)) && ticket === revision)
        await page("mine");
    } finally {
      save.disabled = false;
    }
  };
  window.scrollTo(0, 0);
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
