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
  localStorage.member = "yes";
  $("account").innerHTML =
    '<button class="link" onclick="logout()">Log out</button>';
  page("find");
}
async function logout() {
  await api("logout");
  auth(false);
}
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    b = Object.fromEntries(new FormData(f));
  $("err").textContent = "";
  if (f.busy) return;
  f.busy = true;
  try {
    for (const key of ["avatar", "photo"])
      if (b[key]) b[key] = await resize(b[key]);
    if (f.id === "create") b.live = e.submitter.value === "publish";
    if (!(await api(f.id, b))) return;
    if (f.id === "create") {
      day = b.day;
      page("mine");
    } else init();
  } finally {
    f.busy = false;
  }
};
function page(tab) {
  revision++;
  $("err").textContent = "";
  view.innerHTML = `<nav>${["find", "share", "mine"].map((k, i) => '<button class="' + (tab === k ? "on" : "") + '" onclick="page(\'' + k + "')\">" + ["Find a Ride", "Share a Ride", "My rides"][i] + "</button>").join("")}</nav>`;
  if (tab === "share") {
    view.innerHTML += `<h1>Share a Ride</h1><form id="create"><h2>Car details</h2>
${input("make", "Car make & model", 'placeholder="Toyota Corolla"')}
${input("plate", "Registration number")}
<label>Trim<select name="trim"><option>Petrol</option><option>Diesel</option><option>EV</option></select></label>
${upload("photo", "Add car photo")}<h2>Trip details</h2>
${input("start", "Starting point") + input("end", "Destination")}
<div class="row">${input("day", "Date", 'type=date min="' + today() + '" value="' + day + '"') + input("time", "Start time", "type=time")}</div>
${input("seats", "Passenger seats (excluding driver)", "type=number min=1 max=12 value=3")}
<button class="primary" value="publish">Publish ride</button><button value="draft">Save unpublished</button></form>`;
  } else {
    view.innerHTML +=
      tab === "find"
        ? `<h1>Hi, ${safe(user.name.split(" ")[0])}</h1><p>When are you travelling?</p><input aria-label="Travel date" type="date" min="${today()}" value="${day}" onchange="if(this.value && this.validity.valid){day=this.value;list('find')}else this.value=day"><h2>Available rides</h2>`
        : "<h1>My rides</h1><p>Select a ride to manage its visibility.</p>";
    view.innerHTML += '<div id="results" aria-live="polite"></div>';
    list(tab);
  }
  window.scrollTo(0, 0);
}
async function list(tab) {
  const r = ++revision;
  $("results").textContent = "Loading…";
  const rows = await api(tab, { day });
  if (r !== revision || !rows) return;
  $("results").innerHTML =
    rows
      .map(({ id, details: d, avatar, name, live, mine, version }) => {
        const time = new Date(d.day + "T" + d.time);
        return `<article><div class="row">${avatar ? '<img alt="" class="avatar" src="' + avatar + '">' : '<b class="avatar">' + safe(name[0]) + "</b>"}
<div><b>${safe(name)}</b><small>${safe(d.make)} (${safe(d.plate)}) · ${d.trim}</small></div></div>
<aside><small>Starting point</small><b>${safe(d.start)}</b><small>Destination</small><b>${safe(d.end)}</b></aside>
<div class="row" style="justify-content:space-between"><div><small>${time.toLocaleDateString(undefined, { dateStyle: "medium" })}</small><b>${time.toLocaleTimeString(undefined, { timeStyle: "short" })}</b></div><mark>${d.seats} seat${d.seats === 1 ? "" : "s"}</mark></div>
${d.photo ? '<details><summary>Car photo</summary><img alt="Car" src="' + d.photo + '"></details>' : ""}
${mine ? "<details><summary>" + (live ? "Published" : "Unpublished") + ' · Manage ride</summary><button onclick="toggleRide(' + id + "," + version + ')">' + (live ? "Unpublish" : "Publish") + "</button></details>" : ""}</article>`;
      })
      .join("") ||
    `<section><img src="/drive.svg" alt=""><h2>${tab === "find" ? "No rides for this date" : "No rides yet"}</h2><p>${tab === "find" ? "Try another day or offer a ride." : "Your published rides and drafts will appear here."}</p><button onclick="page('share')">Share a Ride</button></section>`;
}
async function toggleRide(id, version) {
  if (await api("toggle", { id, version })) page("mine");
}
init();
