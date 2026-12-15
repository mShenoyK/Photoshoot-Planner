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
  view.innerHTML = `<img src="/drive.svg" alt=""><h1>${create ? "Create Your Account" : "Welcome Back"}</h1><p>${create ? "Find a ride or share your spare seats." : "Enter your PIN to see your rides."}</p>
<form id="${create ? "register" : "login"}">${create ? upload("avatar", "Add Profile Photo") + input("name", "Full Name", 'autocomplete=name placeholder="Your Name"') : ""}
${input("pin", create ? "Choose A Unique 4-Digit PIN" : "4-Digit PIN", 'type=password inputmode=numeric pattern="[0-9]{4}" autocomplete=off placeholder="•  •  •  •"')}
<small>Use this PIN only for Tandem. Keep it private.</small>
<button class="primary">${create ? "Create Account" : "Log In"} &nbsp; →</button></form>
<footer>${create ? "Already have an account?" : "New to Tandem?"} <button class="link" onclick="auth(${!create})">${create ? "Log In" : "Create Account"}</button></footer>`;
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
    '<button class="link" onclick="logout()">Log Out</button>';
  if (user.admin)
    $("account").insertAdjacentHTML(
      "afterbegin",
      '<button class="link" onclick="adminPage()">Admin</button> &nbsp; ',
    );
  $("account").insertAdjacentHTML(
    "afterbegin",
    '<button class="link" onclick="inbox()">Alerts</button>',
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
      page(b.live ? "mine" : "share");
    } else init();
  } finally {
    f.busy = false;
  }
};
function carFields() {
  return `<h2>Car Details</h2>
${input("make", "Car Make & Model", 'placeholder="Toyota Corolla"')}
${input("plate", "Registration Number")}
${picker("trim", user.car?.trim ?? "Petrol")}
${upload("photo", "Add Car Photo")}`;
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
  view.innerHTML = `<button class="link" onclick="page('find')">← Back To Rides</button>
  <h1>Admin</h1><p role="status">${safe(message)}</p>
  <h2>Core Group · ${count}</h2><p>${count ? "Only Core members can post and see Core rides." : "Add the first member to create the Core group."} Include yourself to share Core rides.</p>
  <h2>Users · ${users.filter((u) => u.active).length} Active Of ${users.length}</h2><small>Active means a login session is still valid.</small>
  ${users
    .map(
      (u) => u.deactivated
        ? `<article><b>${safe(u.name)}</b><small>Account #${u.id} · Deactivated</small></article>`
        : `<article><b>${safe(u.name)} ${u.id === user.id ? "(you)" : ""}</b>
  <small>Account #${u.id} · ${u.active ? "Active" : "Signed Out"} · ${u.core ? "Core Member" : "Outside Core"}</small>
  <button onclick="membership(${u.id},${!u.core})">${u.core ? "Remove From Core" : "Add To Core"}</button>
  ${
    u.id === user.id
      ? ""
      : `<details><summary>Reset PIN</summary><form class="reset">
  <small>Verify this user’s identity first. Resetting signs them out on all devices.</small>
  <input type="hidden" name="id" value="${u.id}">
  ${["Your Admin PIN", "New PIN For This User", "Repeat New PIN"].map((title, i) => `<label>${title}<input required type="password" autocomplete="off" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" name="${["current", "pin", "repeat"][i]}"></label>`).join("")}
  <button class="primary">Reset PIN And Sign Out User</button></form></details><button class="link" style="color:#b42318" data-disable="${u.id}">Deactivate User</button>`
  }
  </article>`,
    )
    .join("")}`;
  for (const button of view.querySelectorAll("[data-disable]")) {
    button.onclick = () => deactivateDrawer(users.find(u => u.id === Number(button.dataset.disable)));
  }
  window.scrollTo(0, 0);
}
function deactivateDrawer(member) {
  sheet.innerHTML = `<div class="grip"></div>
    <h2 id="drawerTitle">Deactivate User?</h2>
    <b>${safe(member.name)} · Account #${member.id}</b>
    <p>This signs the user out, blocks login and removes them from Core. All their rides, drafts and seat bookings, including past trips, will be permanently removed.</p>
    <p>Other affected passengers and drivers will receive cancellation alerts for upcoming trips.</p>
    <form id="disableAccount">
      <label>User Notification<select required name="notice">
        <option value="">Choose An Option</option>
        <option value="notify">Notify User</option>
        <option value="silent">Do Not Notify User</option>
      </select></label>
      <small>Notify User sends a push where enabled and shows a message on the next login attempt. Silent deactivation sends neither to this user.</small>
      <label>Your Admin PIN<input type="password" name="current" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required></label>
      <p role="alert" id="disableError"></p>
      <button type="button" onclick="sheet.close()">Cancel</button>
      <button type="submit" class="primary" style="background:#b42318">Confirm Deactivation</button>
    </form>`;
  const form = $("disableAccount");
  form.onsubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    if (form.busy) return;
    const notify = form.elements.notice.value === "notify";
    const current = form.elements.current.value;
    form.elements.current.value = "";
    const error = $("disableError");
    error.textContent = "";
    form.busy = true;
    for (const el of form.elements) el.disabled = true;
    const prior = sheet.onclick;
    sheet.onclick = null;
    sheet.oncancel = e => e.preventDefault();
    try {
      const result = await api("deactivate", {id:member.id, current, notify, confirmed:true});
      sheet.close();
      if (!result) return;
      sheet.innerHTML = "";
      const status = !notify ? "No notice sent to this user." :
        result.pushAccepted ? "Push accepted for delivery. Login notice enabled." :
        "No push delivered. A notice will appear on login.";
      await adminPage("Account #" + member.id + " deactivated. " + status);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      sheet.onclick = prior;
      sheet.oncancel = null;
      form.busy = false;
      for (const el of form.elements) el.disabled = false;
    }
  };
  sheet.showModal();
  sheet.scrollTop = 0;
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
  travel: "Travel Date",
  day: "Date",
  time: "Start Time",
  start: "Starting Point",
  end: "Destination",
  audience: "Share With",
  trim: "Trim",
  seats: "Passenger Seats",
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
  if (k === "audience") return v === "core" ? "Core Group Only" : "Everyone";
  return k === "seats" ? v + " Seats" : v;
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
      panel.innerHTML = `<div class="month"><button aria-label="Previous Month" ${prefix <= today().slice(0, 7) ? "disabled" : ""}>‹</button><b aria-live="polite">${month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</b><button aria-label="Next Month">›</button></div><div class="days">${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => "<small>" + d + "</small>").join("")}</div>`;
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
      '<div class="row wheels"></div><button class="primary">Set Time</button>';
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
    if (k === "seats") panel.innerHTML = "<p>Excludes The Driver</p>";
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
  view.innerHTML = `<nav>${["find", "share", "mine"].map((k, i) => '<button class="' + (tab === k ? "on" : "") + '" onclick="page(\'' + k + "')\">" + ["Find A Ride", "Share A Ride", "My Rides"][i] + "</button>").join("")}</nav>`;
  if (tab === "share") {
    const ticket = revision;
    const profile = await api("me");
    if (!profile || ticket !== revision) return;
    user = profile;
    view.innerHTML += `<h1>Share A Ride</h1><form id="create"><div id="vehicle">${user.car ? `<section><b>${safe(user.car.make)}</b><small>${safe(user.car.plate)} · ${user.car.trim}</small><button type="button" onclick="changeCar()">Change Car</button></section>` : carFields()}</div><h2>Trip Details</h2>
${picker("start")}${picker("end", destination)}${picker("audience", user.core ? "" : "everyone")}
${picker("day", day)}<div class="row">${picker("time", "06:30")}${picker("seats", "4")}</div>
${user.subscribed ? "" : "<small>For booking and cancellation notifications, turn on push in Alerts.</small>"}
<button class="primary" value="publish">Publish Ride</button><button value="draft">Save Draft</button></form><div id="drafts"></div>`;
    const drafts=await api("drafts");
    if(!drafts || ticket!==revision)return;
    if(drafts.length){
      $("drafts").innerHTML="<h2>Saved Drafts</h2>"+drafts.map(d=>
        `<article><b>${display("day",d.day)} · ${display("time",d.time)}</b>
        <p>${safe(d.start)} · ${d.restricted?"Core Group Only":"Everyone"}</p>
        <button onclick="publishDraft(${d.id},${d.version})">Publish Ride</button></article>`
      ).join("");
    }
  } else {
    view.innerHTML +=
      tab === "find"
        ? `<h1>Hi, ${safe(user.name.split(" ")[0])}</h1><p>When are you travelling?</p>${picker("travel", day)}<h2>Available Rides</h2>`
        : "<h1>My Rides</h1><p>Your bookings and the rides you share.</p>";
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
    const result = await api(tab, { day });
    if (!result || r !== revision) return;
    rows = result;
    if (tab === "find") {
      const data = await api("alerts");
      if (!data || r !== revision) return;
      targets = data.targets;
    }
  } catch (e) {
    if (r === revision)
      $("results").textContent = "Could not load rides. Please refresh.";
    return;
  }
  if (r !== revision || !rows) return;
  $("results").innerHTML =
    rows
      .map(
        (
          {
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
            past,
          },
          index,
        ) => {
          const heading =
            tab === "mine" && (index === 0 || rows[index - 1].past !== past)
              ? `<h2>${past ? "Past Rides" : "Upcoming Rides"}</h2>`
              : "";
          const time = new Date(d.day + "T" + d.time);
          return `${heading}<article class="${restricted ? "core-ride" : ""}"><div class="row">${avatar ? '<img alt="" class="avatar" src="' + avatar + '">' : '<b class="avatar">' + safe(name[0]) + "</b>"}
<div><b>${safe(name)}</b><small>${safe(d.make)} (${safe(d.plate)}) · ${d.trim}</small></div></div>
${restricted ? '<span class="core-badge"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="8" width="12" height="10" rx="2"/><path d="M6 8V6a4 4 0 0 1 8 0v2M10 12v3"/></svg>Core Group Only</span>' : ""}<aside><small>Starting Point</small><b>${safe(d.start)}</b><small>Destination</small><b>${safe(d.end)}</b></aside>
<div class="row" style="justify-content:space-between"><div><small>${time.toLocaleDateString(undefined, { dateStyle: "medium" })}</small><b>${time.toLocaleTimeString(undefined, { timeStyle: "short" })}</b></div><mark>${d.seats ? d.seats + (d.seats === 1 ? " Seat Left" : " Seats Left") : "Full · 0 Seats"}</mark></div>
${confirmed.length ? `<div class="roster"><b>Confirmed Passengers (${confirmed.length})</b><ul>${confirmed.map((person) => `<li>${safe(person)}</li>`).join("")}</ul></div>` : ""}
${d.photo ? '<details><summary>Car Photo</summary><img alt="Car" src="' + d.photo + '"></details>' : ""}
${!past && !mine && !booked && !d.seats ? watchControl(id) : ""}
${booked && !past ? `<button class="watch" data-cancel="${id}">Cancel Seat</button>` : ""}
${booked ? '<p style="margin:16px 0 0"><b>Seat Booked</b>' + (live ? "" : " · Driver Unpublished This Ride") + "</p>" : !mine && d.seats ? `<details class="booking"><summary>View Ride &amp; Book</summary>Reserve one seat from ${safe(d.start)} to ${safe(d.end)}?<small>Your name will be visible to everyone who can view this ride.</small><button class="primary" onclick="bookSeat(this,${id})">Book A Seat</button></details>` : ""}
${
  mine
    && tab === "mine" ? `<details><summary>Published · Manage Ride</summary>
<div class="row"><button data-edit="${id}">Modify</button><button data-unpublish="${id}">Unpublish</button></div></details>`
    : ""
}</article>`;
        },
      )
      .join("") ||
    `<section><img src="/drive.svg" alt=""><h2>${tab === "find" ? "No Rides For This Date" : "No Rides Yet"}</h2><p>${tab === "find" ? "No rides are available on " + day + "." : "Your published rides and bookings will appear here."}</p>${tab === "find" ? watchControl(0) : ""}<button onclick="page('share')">${tab === "find" ? "Post A Ride" : "Share A Ride"}</button></section>`;
  for (const button of view.querySelectorAll("[data-cancel]")) {
    const ride = rows.find((row) => row.id === Number(button.dataset.cancel));
    button.onclick = () => cancelSeat(button, ride, tab);
  }
  for (const button of view.querySelectorAll("[data-unpublish]")) {
    const ride = rows.find(row=>row.id===Number(button.dataset.unpublish));
    button.onclick=()=>confirmUnpublish(button,ride);
  }
  for (const button of view.querySelectorAll("[data-edit]")) {
    const ride = rows.find((row) => row.id === Number(button.dataset.edit));
    button.onclick = () => editRide(ride);
  }
}
async function editRide({ id, version, restricted, details: d }) {
  const audience = restricted ? "core" : "everyone";
  const ticket = ++revision;
  $("err").textContent = "";
  const profile = await api("me");
  if (!profile || ticket !== revision) return;
  user = profile;
  view.innerHTML = `<h1>Modify Ride</h1><p>${display("day", d.day)} · ${safe(d.end)}</p>
  <form id="modify">
  ${picker("start")}${picker("time", d.time)}${picker("audience", audience)}
  ${restricted ? "<small>Choosing Everyone makes the ride and confirmed passenger names visible to all users when published.</small>" : ""}
  <small>Existing bookings will stay confirmed.</small>
  <button class="primary">Save Changes</button>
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
    if (form.elements.audience.value !== audience)
      changes.audience = form.elements.audience.value;
    if (!changes.start && !changes.time && !changes.audience)
      return page("mine");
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
async function publishDraft(id,version) {
  if(await api("publish",{id,version}))page("mine");
}
function confirmUnpublish(button,{id,version,details:d,confirmed}) {
  sheet.innerHTML=`<div class="grip"></div>
    <h2 id="drawerTitle">Unpublish Ride?</h2>
    <p>${display("day",d.day)} · ${display("time",d.time)}<br>${safe(d.start)} → ${safe(d.end)}</p>
    <b>Confirmed Seats: ${confirmed.length}</b>
    <p>This will remove the ride from My Rides and Find A Ride. All confirmed bookings will be cancelled and passengers will be notified. This cannot be undone.</p>
    <button autofocus onclick="sheet.close()">Keep Published</button>
    <button class="primary" style="background:#b42318" id="confirmUnpublish">Unpublish Ride</button>`;
  $("confirmUnpublish").onclick=async()=>{
    const ticket=revision;
    sheet.close();
    button.disabled=true;
    try {
      if(await api("unpublish",{id,version,confirmed:true}) && ticket===revision) await page("mine");
    } finally {button.disabled=false;}
  };
  sheet.showModal();
  sheet.scrollTop=0;
}
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
let targets = [];
const pushHelp =
  "Alerts are saved in Tandem. For phone notifications, allow notifications in browser settings. On iPhone, add Tandem to your Home Screen and open it there.";
async function enablePush() {
  if (!(
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  ))
    return false;
  try {
    if ((await Notification.requestPermission()) !== "granted") return false;
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: user.pushKey,
      }));
    user.subscribed = !!(await api("subscribe", sub.toJSON()));
    return user.subscribed;
  } catch {
    return false;
  }
}
async function switchPush() {
  if (user.subscribed) {
    await api("unsubscribe");
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      await sub?.unsubscribe().catch(() => {});
    }
    user.subscribed = false;
    await inbox("Push disabled on this device.");
  } else
    await inbox(
      (await enablePush()) ? "Push enabled on this device." : pushHelp,
    );
}
function watchControl(id) {
  const watching = targets.includes(id ? "ride:" + id : day);
  return `<button class="watch" onclick="watchRide(this,${id},${!watching})">${watching ? "Stop Alerts" : "Notify Me"}</button><small role="status">${watching ? "Alerts on." : id ? "Get notified when a seat opens." : "Get notified when a ride is listed for this date."}</small>`;
}
async function watchRide(button, id, enabled) {
  button.disabled = true;
  const chosenDay = day;
  const permission =
    enabled && !user.subscribed
      ? enablePush()
      : Promise.resolve(user.subscribed);
  try {
    if (!(await api("watch", { id, day: chosenDay, enabled }))) return;
    const target = id ? "ride:" + id : chosenDay;
    targets = targets.filter((t) => t !== target);
    if (enabled) targets.push(target);
    button.textContent = enabled ? "Stop Alerts" : "Notify Me";
    button.onclick = () => watchRide(button, id, !enabled);
    button.nextElementSibling.textContent = enabled
      ? (await permission)
        ? "Push and in-app alerts on."
        : pushHelp
      : "Alerts off.";
  } finally {
    button.disabled = false;
  }
}
async function inbox(message = "") {
  const ticket = ++revision;
  const data = await api("alerts");
  if (!data || ticket !== revision) return;
  targets = data.targets;
  $("err").textContent = "";
  view.innerHTML = `<button class="link" onclick="page('find')">← Back To Rides</button>
 <h1>Alerts</h1><p>Get booking, cancellation, full ride and trip updates. Choose Notify Me to follow a date or a full ride.</p>
 <button onclick="switchPush()">${user.subscribed ? "Disable Push" : "Enable Push"}</button><small role="status">${safe(message || (user.subscribed ? "Push is enabled for this login." : "On iPhone, open Tandem from your Home Screen to enable push."))}</small>
 <h2>Watching</h2><div id="watching"></div>
 <h2>Recent Alerts</h2>${data.items.map((item) => `<article><b>${safe(item.title)}</b><p>${safe(item.body)}</p><small>${new Date(item.created).toLocaleString()}</small><button onclick="openDay('${item.day}')">View Rides</button></article>`).join("") || "<p>No alerts yet.</p>"}`;
  $("watching").textContent = targets.length ? "" : "No active alerts.";
  for (const target of targets) {
    const button = document.createElement("button");
    button.textContent =
      "Stop Alerts · " +
      (target.startsWith("ride:")
        ? "Ride #" + target.slice(5)
        : display("day", target));
    button.onclick = async () => {
      await api("watch", {
        enabled: false,
        ...(target.startsWith("ride:")
          ? { id: Number(target.slice(5)) }
          : { day: target }),
      });
      await inbox();
    };
    $("watching").append(button);
  }
  window.scrollTo(0, 0);
}
function openDay(value) {
  day = value;
  sessionStorage.travelDay = day;
  page("find");
}
function cancelSeat(button, { id, details: d, name }, tab) {
  sheet.innerHTML = `<div class="grip"></div>
  <h2 id="drawerTitle">Cancel Seat?</h2>
  <p>${safe(name)} · ${display("day", d.day)} · ${display("time", d.time)}<br>${safe(d.start)} → ${safe(d.end)}</p>
  <p>Your seat will be released and the driver will be notified.</p>
  <button autofocus onclick="sheet.close()">Keep Seat</button>
  <button class="primary" style="background:#b42318" id="confirmCancel">Cancel Seat</button>`;
  $("confirmCancel").onclick = async () => {
    const ticket = revision;
    sheet.close();
    button.disabled = true;
    try {
      if ((await api("cancel", { id })) && ticket === revision)
        await loadRides(tab);
    } finally {
      button.disabled = false;
    }
  };
  sheet.showModal();
  sheet.scrollTop = 0;
}
const linkedDay = new URLSearchParams(location.search).get("day");
if (/^\d{4}-\d{2}-\d{2}$/.test(linkedDay)) {
  sessionStorage.travelDay = linkedDay;
  history.replaceState(null, "", "/");
}

init();
