const main = document.querySelector("main"),
  modal = document.querySelector("dialog");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (n) =>
    "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
  sum = (a, key) => a.reduce((s, t) => s + t[key], 0);
const iso = (d) => d.toLocaleDateString("sv-SE"),
  today = () => iso(new Date()),
  shift = (s, n) => {
    let d = new Date(s + "T12:00");
    d.setDate(d.getDate() + n);
    return iso(d);
  },
  label = (s) =>
    new Date(s + "T12:00").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
    });
const icon = (n) => `<i data-lucide="${n}"></i>`,
  btn = (t, fn, c = "") =>
    `<button type=button class="${c}" onclick="${fn}">${t}</button>`,
  icons = () => lucide.createIcons();
const field = (title, key, v = "", type = "number", attrs = "") =>
  `<label>${esc(title)}<input name="${key}" type="${type}" ${type === "number" ? "inputmode=decimal" : ""} value="${esc(v)}" required ${type === "number" ? "min=0 step=any" : ""} ${attrs}></label>`;
const line = (a, b, fn) =>
    btn(`<span>${a}</span><span>${b}</span>`, fn, "line"),
  empty = (t) => `<p class=panel>${t}</p>`;
let d,
  page = 0,
  date = today(),
  month = date.slice(0, 7),
  week = -1,
  filter = "Open",
  chat = [];
async function api(action, data = {}) {
  const submit = modal.open && action !== "read";
  if (submit && saving) return false;
  if (submit) {
    saving = true;
    modal.setAttribute("aria-busy", "true");
  }

  try {
    let r = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: d?.version, action, ...data }),
      }),
      j = await r.json();
    if (r.status === 401 || (action === "logout" && r.ok)) {
      await closeSheet();
      modal.innerHTML = "";
      d = null;
      chat = [];
      topic = "";
      page = 0;
      history.replaceState({ page: 0 }, "");
      selectedRecipe = -1;
      login(j.profiles, j.preferred);
      return;
    }
    if (j.error) throw Error(j.error);
    d = j;
    await closeSheet();
    if (d.setup) {
      setupPIN();
      return false;
    }
    chat = d.chat || [];
    topic = chat.at(-1)?.[2] || "";
    render();
    return true;
  } catch (e) {
    let el = document.querySelector("dialog[open] .error,.login .error");
    if (el)
      el.textContent = navigator.onLine
        ? e.message
        : "Offline. Reconnect and try again.";
    else if (main.querySelector(".launch")) {
      main.querySelector(".launch p").textContent =
        "Unable to connect. Check your connection and retry.";
      main
        .querySelector(".launch")
        .insertAdjacentHTML("beforeend", btn("Try again", "location.reload()"));
    } else notice(e.message);
  } finally {
    if (submit) {
      saving = false;
      modal.removeAttribute("aria-busy");
    }
  }
}
function setupPIN() {
  const attrs =
    'inputmode=numeric pattern="[0-9]{6}" maxlength=6 autocomplete=new-password';
  main.innerHTML = `<div class=login><form><div class=logo>Biscuddle</div><img src="cookies.svg" alt=""><h2>Set your PIN, ${esc(d.who)}</h2><p>Choose six digits different from your temporary PIN.</p>${field("New PIN", "pin", "", "password", attrs)}${field("Confirm PIN", "confirmPin", "", "password", attrs)}<p class=error role=alert></p><button class=primary>Save PIN and sign in</button>${btn("Switch account", "api('logout')")}</form></div>`;
  const form = main.querySelector("form");
  form.onsubmit = (e) => {
    e.preventDefault();
    const pin = form.pin.value,
      confirmPin = form.confirmPin.value;
    if (pin !== confirmPin) {
      form.querySelector(".error").textContent = "Your PINs must match.";
      return;
    }
    api("setup", { user: d.who, pin, confirmPin });
  };
}
function login(profiles, preferred) {
  let selected = profiles.includes(preferred) ? preferred : profiles[0];
  const cards = profiles.map((user, index) =>
    `<button type="button" data-index="${index}" aria-pressed="${user === selected}" class="${user === selected ? "chosen" : ""}"><span class=avatar aria-hidden=true>${esc(Array.from(user)[0])}</span>${esc(user)}</button>`
  ).join("");
  main.innerHTML = `<div class="login entry"><form><div class=logo>Biscuddle</div>
    <div class=tag>Bakery studio</div><img src="cookies.svg" alt="">
    <h2>Welcome back</h2>
    <div class=profiles role=group aria-label="Choose account">${cards}</div>
    <label><span></span><input type=password inputmode=numeric name=pin autocomplete=current-password placeholder="6-digit PIN" maxlength=6 required pattern="[0-9]{6}"></label>
    <p class=error role=alert></p><button class=primary>Sign in ${icon("arrow-right")}</button></form></div>`;
  icons();
  const form = main.querySelector("form");
  const buttons = form.querySelectorAll("[data-index]");
  const prompt = form.querySelector("label span");
  prompt.textContent = "PIN for " + selected;
  buttons.forEach(button => {
    button.onclick = () => {
      selected = profiles[button.dataset.index];
      buttons.forEach(other => {
        other.classList.toggle("chosen", other === button);
        other.setAttribute("aria-pressed", String(other === button));
      });
      form.pin.value = "";
      form.querySelector(".error").textContent = "";
      prompt.textContent = "PIN for " + selected;
      form.pin.focus();
    };
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const submit = form.querySelector(".primary");
    if (submit.disabled) return;
    submit.disabled = true;
    buttons.forEach(button => button.disabled = true);
    form.querySelector(".error").textContent = "";
    page = 0;
    await api("login", { user: selected, pin: form.pin.value });
    submit.disabled = false;
    buttons.forEach(button => button.disabled = false);
  };
}
function profile() {
  const attrs = 'maxlength=6 inputmode=numeric pattern="[0-9]{6}" autocomplete=new-password';
  const users = d.isAdmin ? d.profiles : [d.who];
  show(
    esc(d.who) + " · " + (d.isAdmin ? "Admin" : "User"),
    (d.isAdmin ? `<details><summary>Create account</summary><form id="createUser">
      ${field("Display name", "displayName", "", "text", "maxlength=32")}
      ${field("Temporary PIN", "pin", "", "password", attrs)}
      <small>The name will appear on the sign-in screen. Share the temporary PIN privately. They’ll choose a new PIN at first sign-in.</small>
      <button>Create account</button></form></details><hr>` : "") +
    users.map((u, index) =>
      `<form data-user="${index}">${field((d.who === u ? "New PIN for " : "Temporary PIN for ") + u, "pin", "", "password", attrs)}<button>Change PIN</button></form>`
    ).join("") + "<hr>" + btn("Sign out", "api('logout')", "primary"),
  );
  modal.querySelectorAll("form[data-user]").forEach(form => {
    form.onsubmit = event => {
      event.preventDefault();
      api("pin", { user: users[form.dataset.user], pin: form.pin.value });
    };
  });
  const create = modal.querySelector("#createUser");
  if (create) create.onsubmit = async event => {
    event.preventDefault();
    const name = create.displayName.value.trim();
    if (await api("createAccount", { x: { name }, pin: create.pin.value }))
      notice(name + " can now sign in with the temporary PIN.");
  };
}
const pages = ["Home", "Orders", "Planner", "Recipes", "Stock", "P&L", "Ask"],
  symbols = [
    "house",
    "shopping-bag",
    "calendar-days",
    "book-open",
    "boxes",
    "chart-column",
    "sparkles",
  ];
function go(p) {
  const previous = page;
  page = p;
  if (history.state?.sheet && previous !== p) {
    closeSheet(false);
    history.replaceState({ page }, "");
  } else {
    closeSheet();
    if (phone.matches && previous !== p) history.pushState({ page }, "");
  }
  render();
  window.scrollTo(0, 0);
}
function render() {
  Pickers.dismiss();
  main.innerHTML = `<div class=shell><header><div class=logo>Biscuddle</div>${btn(icon("circle-user-round") + esc(d.who), "profile()")}</header><nav>${pages.map((p, i) => btn(icon(symbols[i]) + p, `go(${i})`, page === i ? "active" : "")).join("")}</nav>${[home, orders, planner, recipes, stock, profit, assistant][page]()}</div>`;
  if (page === 4)
    main.querySelector("[name=stockRecipe]").onchange = (e) => {
      selectedRecipe = Number(e.target.value);
      render();
    };
  main.querySelector("nav .active")?.setAttribute("aria-current", "page");
  if (page === 2) {
    const prev = main.querySelector('[data-lucide="chevron-left"]');
    const next = main.querySelector('[data-lucide="chevron-right"]');
    prev?.parentElement.setAttribute("aria-label", "Previous week");
    next?.parentElement.setAttribute("aria-label", "Next week");
  }
  icons();
}
const openOrders = () =>
    d.orders.filter((o) => !["Cancelled", "Delivered"].includes(o.status)),
  low = () => d.items.filter((t) => t.qty <= t.low),
  askBox = () =>
    `<form class=row onsubmit="event.preventDefault();ask(this.q.value)"><input name=q maxlength=2000 aria-label="Ask Biscuddle" required placeholder="Ask about your bakery…"><button class=active aria-label="Send">${icon("arrow-up")}</button></form>`;
function home() {
  let due = openOrders().filter((o) => o.date <= today());
  return `<section class=hero><div class=row><div><div class=tag>${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })}</div><h1>Hello, ${esc(d.who)}!</h1><p>${due.length ? due.length + " orders due by today." : "No orders due today."}</p></div><img src=cookies.svg alt=""></div>${askBox()}</section><div class=grid>${[
    [1, openOrders().length, "Open orders"],
    [2, sum(due, "qty"), "Cookies due"],
    [4, low().length, "Low stock"],
    [5, money(stats(today().slice(0, 7)).net), "Profit this month"],
  ]
    .map(([p, n, t]) =>
      btn(
        icon(symbols[p]) + `<strong>${n}</strong>${t}`,
        `filter='Open';date=today();month=date.slice(0,7);week=-1;go(${p})`,
      ),
    )
    .join("")}</div>${heading("Up next", "orders", "New order")}${
    list(
      openOrders()
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 4),
    ) || empty("No upcoming orders. Choose New order to book a sale.")
  }`;
}
function heading(t, k, b) {
  return `<div class="row sectionTitle"><h2>${t}</h2>${btn(icon("plus") + b, `edit('${k}')`, "active")}</div>`;
}
function boxLabel(o) {
  return o.boxes
    ? o.boxes +
        (o.boxes === 1 ? " box" : " boxes") +
        " × " +
        o.perBox +
        " cookies"
    : "";
}
function list(arr) {
  return arr
    .map((o) =>
      line(
        esc(o.name) +
          `<small>${o.qty} × ${esc(o.cookie)} · ${label(o.date)}</small>${o.boxes ? "<small>" + boxLabel(o) + "</small>" : ""}`,
        money(o.total) + `<small>${o.status}</small>`,
        `detail(${d.orders.indexOf(o)})`,
      ),
    )
    .join("");
}
function detail(i) {
  let o = d.orders[i],
    next = {
      Booked: "Start baking & deduct stock",
      Baking: "Mark ready",
      Ready: "Mark delivered",
    }[o.status];
  show(
    esc(o.name),
    `<p>${o.date} · ${o.status}</p><h3>${o.qty} × ${esc(o.cookie)}</h3><p>${o.boxes ? boxLabel(o) + " · " + money(o.boxPrice) + " per box" : money(o.price) + " per cookie"}</p>Sale ${money(o.total)} · ${o.missing?.length ? "Cost pending<p>Complete pack prices in Inventory for " + o.missing.map((j) => esc(d.items[j].name)).join(", ") + ".</p>" : `Cost ${money(o.cost)}<p>Contribution ${money(o.total - o.cost)}</p>`}${o.parts.map((n, j) => (n ? `<p>${esc(d.items[j].name)} · ${+n.toFixed(3)} ${o.units?.[j] ?? d.items[j].unit}</p>` : "")).join("")}${next ? btn(next, `api('advance',{i:${i}})`, "primary") : ""}${o.status !== "Cancelled" ? btn("Edit order", `edit('orders',${i})`) : ""}${o.status === "Booked" ? btn("Cancel order", `cancelOrder(${i})`) : ""}`,
  );
}
function orders() {
  return (
    heading("Orders", "orders", "New order") +
    btn(
      icon("users") + " Bulk orders",
      "edit('orders',undefined,true)",
      "convertLink",
    ) +
    "<div class=wrap>" +
    ["Open", "Delivered", "Cancelled", "All"]
      .map((t) =>
        btn(t, `filter='${t}';render()`, t === filter ? "active" : ""),
      )
      .join("") +
    "</div>" +
    (list(
      filter === "Open"
        ? openOrders().sort((a, b) => a.date.localeCompare(b.date))
        : d.orders
            .filter((o) => filter === "All" || o.status === filter)
            .reverse(),
    ) || empty("No matching orders."))
  );
}
function cost(r) {
  return (
    (r.extra +
      r.parts.reduce(
        (s, n, j) => s + (n * d.items[j].price) / d.items[j].pack,
        0,
      )) /
    r.yield
  );
}
function recipes() {
  return (
    heading("Recipes & pricing", "recipes", "Recipe") +
    btn(icon("book-open") + " Menu & catalogue", "Catalogue.open()", "menuLaunch") +
    btn(
      icon("calculator") + " Unit calculator",
      "openConverter()",
      "convertLink",
    ) +
    (d.recipes
      .map((r, i) =>
        line(
          esc(r.name) +
            (r.bake?.temp
              ? `<small>${esc(Baking.summary(r.bake))}</small>`
              : "") +
            `<small>${r.yield} per batch · ${Pricing.pending(r, d.items) ? "Missing pack prices" : money(cost(r)) + " each"}</small>`,
          (r.price ? money(r.price) : "Set price") +
            "<small>Sale price</small>",
          `edit('recipes',${i})`,
        ),
      )
      .join("") ||
      empty(
        "Add a recipe to calculate a selling price from ingredient costs and your target margin.",
      ))
  );
}
function edit(k, i, bulk = false) {
  if (k === "recipes") return formula(i);
  if (k === "items") return ingredient(i);
  if (k === "orders" && !d.recipes.length)
    return show(
      "Add a recipe",
      "<p>Add your first recipe to start booking orders.</p>" +
        btn("Go to recipes", "go(3)", "primary"),
    );
  if (k === "orders") return orderForm(i, bulk);
  const expense = k === "expenses";
  show(
    expense ? "New expense" : "New task",
    "<form>" +
      field("Name", "name", "", "text", "maxlength=90") +
      field("Date", "date", page === 2 ? date : today(), "date") +
      (expense ? field("Expense (₹)", "amount") : "") +
      "<button class=primary>Save</button></form>",
  );
  const f = modal.querySelector("form");
  f.onsubmit = (e) => {
    e.preventDefault();
    const x = Object.fromEntries(new FormData(f));
    if (expense) x.amount = +x.amount;
    api(k, { x, i });
  };
}
function orderForm(i, bulk) {
  const original = d.orders[i],
    locked = original && original.status !== "Booked";
  const recipe = original?.recipe ?? 0;
  show(
    bulk ? "Bulk orders" : original ? "Edit order" : "New order",
    "<form class=orderForm>" +
      (bulk
        ? "<small>Enter the shared details once. Each customer gets a separate order.</small>"
        : "") +
      Pickers.picker(
        "Recipe",
        "recipe",
        d.recipes.map((r, j) => [j, r.name]),
        recipe,
      ) +
      (locked
        ? "<small>Stock has been deducted. You can edit customer details, the date and selling price.</small>"
        : "") +
      (bulk
        ? field("Due date", "date", page === 2 ? date : today(), "date") +
          "<div class=pair>" +
          field("Cookies per box", "perBox", "") +
          field("Selling price per box (₹)", "boxPrice", "") +
          "</div><h3>Customer details</h3>"
        : "") +
      "<div id=customers></div>" +
      (bulk
        ? "<button type=button class=add>+ Add customer</button><div class=note aria-live=polite id=batchTotal></div>"
        : "") +
      "<button class=primary>" +
      (bulk ? "Save orders" : original ? "Save changes" : "Save") +
      "</button></form>",
  );
  const form = modal.querySelector(".orderForm"),
    rows = form.querySelector("#customers");
  form.recipe.nextElementSibling.disabled = !!locked;
  const chosen = () => d.recipes[+form.recipe.value];
  const input = (row, key) => row.querySelector('[name="' + key + '"]');
  const read = (row) => {
    const data = {};
    for (const el of row.querySelectorAll("input:enabled"))
      data[el.name] = el.type === "number" ? +el.value : el.value;
    return data;
  };
  const shared = () => ({
    date: form.date.value,
    perBox: +form.perBox.value,
    boxPrice: +form.boxPrice.value,
  });
  function update() {
    if (bulk) {
      const { perBox, boxPrice } = shared();
      const counts = [...rows.children].map((row, j) => {
        row.querySelector("strong").textContent = "Customer " + (j + 1);
        row.querySelector(".remove").hidden = rows.children.length <= 2;
        return +input(row, "boxes").value;
      });
      const boxes = counts.reduce((a, b) => a + b, 0);
      const valid = (n) => Number.isInteger(n) && n > 0;
      const summary = form.querySelector("#batchTotal");
      summary.textContent = !counts.every(valid)
        ? "Enter whole boxes for each customer."
        : !valid(perBox)
          ? "Enter cookies per box."
          : !(boxPrice > 0)
            ? "Enter the selling price per box."
            : counts.length +
              " orders · " +
              boxes +
              " boxes · " +
              boxes * perBox +
              " cookies · " +
              money(boxes * boxPrice);
      if (Pricing.pending(chosen(), d.items))
        summary.insertAdjacentHTML(
          "beforeend",
          "<small>Complete missing pack prices in Inventory before baking.</small>",
        );
      return;
    }
    [...rows.children].forEach((row) => {
      const x = read(row),
        boxed = "boxes" in x,
        qty = boxed ? x.boxes * x.perBox : x.qty,
        total = boxed ? x.boxes * x.boxPrice : x.qty * x.price;
      const same =
        original &&
        original.recipe === +form.recipe.value &&
        original.qty === qty;
      const pending = same
        ? original.missing?.length
        : Pricing.pending(chosen(), d.items);
      const calc = row.querySelector(".subtotal");
      if (
        !Number.isInteger(qty) ||
        qty <= 0 ||
        (boxed && (!Number.isInteger(x.boxes) || !Number.isInteger(x.perBox)))
      ) {
        calc.textContent = boxed
          ? "Enter whole boxes and cookies per box."
          : "Enter a whole number of cookies.";
        return;
      }
      const amount =
        boxed && !x.boxPrice
          ? "Enter the selling price per box"
          : "Total " + money(total);
      calc.innerHTML =
        (boxed ? "<small>" + qty + " cookies</small>" : "") +
        "<p>" +
        amount +
        " · " +
        (pending
          ? "Cost pending"
          : "Cost " + money(same ? original.cost : qty * cost(chosen()))) +
        "</p>" +
        (pending
          ? "<small>Complete missing pack prices in Inventory before baking.</small>"
          : "");
    });
  }
  function add(r = {}) {
    const row = document.createElement("section");
    if (bulk) {
      row.className = "customerCard";
      row.innerHTML =
        "<div class=row><strong></strong><button type=button class=remove>Remove</button></div><div class=pair>" +
        field("Name", "name", "", "text", "maxlength=90") +
        field("Number of boxes", "boxes", 1) +
        "</div>";
      const boxes = input(row, "boxes");
      boxes.min = boxes.step = 1;
      boxes.inputMode = "numeric";
      row.querySelector(".remove").onclick = () => {
        if (rows.children.length > 2) {
          row.remove();
          dirty = true;
          update();
        }
      };
      rows.append(row);
      update();
      return row;
    }
    row.innerHTML =
      field("Customer & notes", "name", r.name, "text", "maxlength=90") +
      field(
        "Due date",
        "date",
        r.date || (page === 2 ? date : today()),
        "date",
      ) +
      '<div class=pair role=group aria-label="Sell by"><button type=button>Cookies</button><button type=button>Boxes</button></div><br>' +
      "<div class=pieces><div class=pair>" +
      field("Cookies", "qty", r.qty ?? 1) +
      field(
        "Price per cookie (₹)",
        "price",
        r.price ?? (chosen().price || ""),
      ) +
      "</div></div>" +
      "<div class=boxes><div class=pair>" +
      field("Number of boxes", "boxes", r.boxes ?? 1) +
      field("Cookies per box", "perBox", r.perBox ?? "") +
      "</div>" +
      field("Selling price per box (₹)", "boxPrice", r.boxPrice ?? "") +
      "</div><div aria-live=polite class=subtotal></div>";
    rows.append(row);
    const rate = input(row, "boxPrice");
    rate.min = rate.step = "0.01";
    for (const key of ["boxes", "perBox", "qty"]) {
      const el = input(row, key);
      el.min = el.step = 1;
      el.inputMode = "numeric";
      el.readOnly = !!locked;
    }
    const buttons = row.querySelectorAll("[role=group] button");
    function mode(boxed) {
      [".pieces", ".boxes"].forEach((key, j) => {
        const active = boxed === Boolean(j),
          part = row.querySelector(key);
        buttons[j].classList.toggle("active", active);
        buttons[j].setAttribute("aria-pressed", String(active));
        part.hidden = !active;
        part.querySelectorAll("input").forEach((el) => (el.disabled = !active));
      });
      update();
    }
    buttons.forEach((button, j) => {
      button.disabled = !!locked;
      button.onclick = () => {
        dirty = true;
        mode(Boolean(j));
      };
    });
    mode(!!r.boxes);
    return row;
  }
  add(original);
  if (bulk) {
    form.perBox.min = form.perBox.step = 1;
    form.perBox.inputMode = "numeric";
    form.boxPrice.min = form.boxPrice.step = "0.01";
    add();
    form.querySelector(".add").onclick = () => {
      const row = add();
      dirty = true;
      input(row, "name").focus();
    };
  } else
    form.recipe.oninput = () => {
      for (const row of rows.children) {
        input(row, "price").value = chosen().price || "";
        input(row, "boxPrice").value = "";
      }
    };
  form.oninput = form.onchange = update;
  form.onsubmit = (e) => {
    e.preventDefault();
    const customers = [...rows.children].map(read);
    const x = {
      recipe: +form.recipe.value,
      ...(bulk ? { ...shared(), customers } : customers[0]),
    };
    if (!original) filter = "Open";
    api("orders", { x, i });
  };
}
function bars(data, selected, fn) {
  let max = Math.max(1, ...data.map((t) => Math.abs(t[1])));
  return (
    "<div class=chart>" +
    data
      .map(([t, n], i) =>
        btn(
          `${Number(n.toFixed(1))}<i class="${n < 0 ? "loss" : ""}" style="height:${3 + (85 * Math.abs(n)) / max}px"></i>${t}`,
          fn(i),
          i === selected ? "active" : "",
        ),
      )
      .join("") +
    "</div>"
  );
}
function planner() {
  let index = (new Date(date + "T12:00").getDay() + 6) % 7,
    days = Array.from({ length: 7 }, (_, i) => shift(date, i - index)),
    daily = (s) => openOrders().filter((o) => o.date === s),
    arr = daily(date);
  return (
    heading("Bake planner", "tasks", "Task") +
    `<div class=row>${btn(icon("chevron-left"), "date=shift(date,-7);render()")}<input aria-label="Selected day" type=date value="${date}" onchange="if(this.value){date=this.value;render()}">${btn(icon("chevron-right"), "date=shift(date,7);render()")}</div><small>Cookies in open orders · ${label(days[0])} – ${label(days[6])}</small>` +
    bars(
      days.map((s, j) => [
        ["M", "T", "W", "T", "F", "S", "S"][j] + " " + Number(s.slice(-2)),
        sum(daily(s), "qty"),
      ]),
      index,
      (j) => `date='${days[j]}';render()`,
    ) +
    heading(label(date), "orders", "New order") +
    (list(arr) || empty("No open orders for this day.")) +
    needs(arr) +
    "<h3>Tasks</h3>" +
    (d.tasks
      .map((t, i) =>
        t.date === date
          ? line(
              esc(t.name),
              t.done ? "✓ Done" : "Mark done",
              `api('toggle',{i:${i}})`,
            )
          : "",
      )
      .join("") || empty("No tasks scheduled."))
  );
}
function demand(arr) {
  return d.items.map((t, j) => ({
    ...t,
    need: arr
      .filter((o) => o.status === "Booked")
      .reduce((s, o) => s + (o.parts[j] || 0), 0),
  }));
}
function needs(arr) {
  let s = demand(arr)
    .filter((t) => t.need)
    .map(
      (t) =>
        `<p>${esc(t.name)} · ${+t.need.toFixed(3)} ${t.unit} ${t.need > t.qty ? " · Short by " + +(t.need - t.qty).toFixed(3) : ""}</p>`,
    )
    .join("");
  return s ? "<div class=panel>Still to bake" + s + "</div>" : "";
}
function stats(prefix, w = -1) {
  let match = (t) =>
    t.date.startsWith(prefix) &&
    (w < 0 || Math.floor((+t.date.slice(-2) - 1) / 7) === w);
  let sales = d.orders.filter((o) => o.status === "Delivered" && match(o)),
    expenses = d.expenses.filter(match),
    revenue = sum(sales, "total"),
    costs = sum(sales, "cost"),
    spent = sum(expenses, "amount");
  return {
    sales,
    expenses,
    revenue,
    costs,
    spent,
    net: revenue - costs - spent,
  };
}
function profit() {
  let s = stats(month, week),
    days = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  return (
    heading("Profit & loss", "expenses", "Expense") +
    `<input aria-label="Report month" type=month value="${month}" onchange="if(this.value){month=this.value;week=-1;render()}"><small>Net profit in ₹ by date range · Tap a bar to inspect</small>` +
    bars(
      Array.from({ length: Math.ceil(days / 7) }, (_, i) => [
        1 + i * 7 + "–" + Math.min(days, i * 7 + 7),
        stats(month, i).net,
      ]),
      week,
      (i) => `week=week===${i}?-1:${i};render()`,
    ) +
    `<section class=panel><div class=row><strong>${money(s.net)} net</strong>${btn(week < 0 ? "Full month" : "Show full month", "week=-1;render()")}</div><details open><summary>Sales ${money(s.revenue)} · Cost ${money(s.costs)}</summary>${list(s.sales) || "<p>No delivered orders.</p>"}</details><details open><summary>Expenses ${money(s.spent)}</summary>${s.expenses.map((t) => `<p>${label(t.date)} · ${esc(t.name)} · ${money(t.amount)}</p>`).join("") || "<p>No expenses logged.</p>"}</details></section><small>Delivered orders count on their due date. Log only expenses outside recipe costs.</small>`
  );
}
const prompts = [
  "What needs restocking?",
  "Orders tomorrow",
  "Profit this month",
  "Sales trend",
  "Best sellers",
  "Is my pricing working? Price per 100 g or per box?",
];
async function modelStatus() {
  const box = document.querySelector("#modelStatus");
  if (!box) return;
  let state;
  try {
    state = await globalThis.LanguageModel?.availability();
  } catch {}
  if (state === "available")
    box.innerHTML = "<small>On-device AI available for advice.</small>";
  else if (state === "downloadable" || state === "downloading") {
    box.innerHTML =
      "<button type=button>Enable on-device AI</button><small>Your browser may download a large model. Use Wi-Fi.</small>";
    box.querySelector("button").onclick = async (e) => {
      e.target.disabled = true;
      e.target.textContent = "Preparing model…";
      try {
        const m = await LanguageModel.create();
        m.destroy();
        modelStatus();
      } catch {
        box.textContent =
          "Could not enable on-device AI. Record-based guidance is still available.";
      }
    };
  } else
    box.innerHTML = d.cloudAdvice
      ? "<small>AI advice uses OpenAI with your question and record summary.</small>"
      : "<small>Record-based guidance available. Live AI is unavailable on this device.</small>";
}
function assistant() {
  queueMicrotask(modelStatus);
  return `<h1>Ask Biscuddle</h1><p>Facts from your bakery records. Ask for advice to compare options.</p><label style="display:flex;align-items:center;gap:8px;min-height:44px"><input type=checkbox id=adviceMode style="width:20px;height:20px;margin:0"> Include advice with my next question</label><div id=modelStatus></div><div class=wrap>${prompts.map((p, i) => btn(p, `ask(prompts[${i}])`)).join("")}</div><div class=chat>${chat.map(([q, a]) => `<div class="question panel">${esc(q)}</div><div class=panel>${esc(a)}</div>`).join("")}</div><div class=hero>${askBox()}</div>`;
}
let asking = false;
async function ask(q) {
  if (!q.trim() || asking) return;
  const force = !!document.querySelector("#adviceMode")?.checked;
  asking = true;
  try {
    if (!(await api("read"))) return;
    const previous = chat.at(-1),
      lower = q.trim().toLowerCase();
    const kind = BakeryAdvice.intent(
      force ? "advise me " + lower : lower,
      previous,
    );
    let reply,
      coach = false;
    if (kind) {
      topic = "advice-" + kind;
      const range = questionRange(lower);
      const report = BakeryAdvice.report(d, q, range, kind, money, today());
      const pending = document.createElement("p");
      pending.setAttribute("role", "status");
      pending.textContent = "Reviewing your records…";
      main.querySelector("form [name=q]")?.closest("form").before(pending);
      const currentUser = d.who,
        currentVersion = d.version;
      const model = await deviceAdvice(q, report, previous);
      pending.remove();
      if (d?.who !== currentUser || d?.version !== currentVersion) return;
      coach = !model;
      reply =
        "From your records\n" +
        report.facts +
        "\n\nGeneral guidance\n" +
        report.tip +
        (model ? "\n\nOn-device AI advice\n" + model : "");
    } else reply = answer(lower);
    if (
      !(await api("chat", { x: { question: q, answer: reply, topic, coach } }))
    )
      return;
    go(6);
    const bubbles = main.querySelectorAll(".chat .question");
    bubbles[bubbles.length - 1]?.scrollIntoView({ block: "start" });
  } finally {
    asking = false;
  }
}
function questionRange(q) {
  const now = today(),
    current = now.slice(0, 7);
  return (
    q.match(/[0-9]{4}-[0-9]{2}(?:-[0-9]{2})?/)?.[0] ||
    (q.includes("tomorrow")
      ? shift(now, 1)
      : q.includes("yesterday")
        ? shift(now, -1)
        : q.includes("today")
          ? now
          : q.includes("last month")
            ? shift(current + "-01", -1).slice(0, 7)
            : q.includes("this month")
              ? current
              : "")
  );
}
let topic = "";
function answer(q) {
  const now = today(),
    current = now.slice(0, 7),
    last = shift(current + "-01", -1).slice(0, 7),
    range = questionRange(q);
  let found = (t) =>
      (" " + q.replace(/[?!,]/g, " ") + " ").includes(
        " " + t.name.toLowerCase() + " ",
      ),
    item = d.items.find(found),
    recipe = d.recipes.find(found);
  const unknown =
    "I can’t verify that from these records. Try a suggested question, a recipe name, or a date like " +
    now +
    ".";
  if (item && /history|changed|price trend/.test(q)) {
    const changes = d.history.filter(
      (h) => h.action === "items" && h.record.name === item.name,
    );
    return (
      item.name +
      " · recorded pack prices\n" +
      changes
        .map(
          (h) =>
            new Date(h.at).toLocaleDateString() +
            " · " +
            money(h.record.price) +
            " / " +
            h.record.pack +
            " " +
            item.unit,
        )
        .join("\n")
    );
  }
  if (/this week|last week|next week/.test(q)) {
    let start = shift(
        now,
        -((new Date().getDay() + 6) % 7) +
          (q.includes("last week") ? -7 : q.includes("next week") ? 7 : 0),
      ),
      end = shift(start, 6);
    let selected = (t) => t.date >= start && t.date <= end;
    let orders = d.orders
      .filter(selected)
      .filter((o) => !recipe || o.recipe === d.recipes.indexOf(recipe));
    let delivered = orders.filter((o) => o.status === "Delivered"),
      pending = orders.filter((o) => openOrders().includes(o));
    let sales = sum(delivered, "total"),
      net =
        sales -
        sum(delivered, "cost") -
        sum(d.expenses.filter(selected), "amount");
    return (
      start +
      " – " +
      end +
      " · due dates\n" +
      (recipe ? recipe.name + " · " : "") +
      pending.length +
      " open orders (" +
      sum(pending, "qty") +
      " cookies), " +
      delivered.length +
      " delivered. Sales " +
      money(sales) +
      (recipe ? "" : ", net " + money(net)) +
      ".\n" +
      pending.map((o) => o.date + " · " + o.qty + " × " + o.cookie).join("\n")
    );
  }
  if (
    /next month|year|week|forecast|predict|january|february|march|april|may |june|july|august|september|october|november|december/.test(
      q,
    )
  )
    return unknown;
  if (
    range &&
    /^(and |what about |how about )?(today|tomorrow|yesterday|this month|last month|[0-9-]+)[? ]*$/.test(
      q,
    ) &&
    !/order|profit|sales|revenue|cost|expense|bestseller|best seller|bake/.test(
      q,
    ) &&
    topic
  )
    q += " " + topic;
  if (/trend|compare|pattern/.test(q)) {
    if (recipe || item) return unknown;

    let a = stats(current),
      b = stats(last);
    if (!a.sales.length || !b.sales.length)
      return (
        "I need delivered orders in both " +
        last +
        " and " +
        current +
        " to compare sales."
      );
    return (
      "Delivered sales by due date\n" +
      last +
      " · " +
      money(b.revenue) +
      "\n" +
      current +
      " · " +
      money(a.revenue) +
      "\nNet profit changed by " +
      money(a.net - b.net) +
      ". " +
      (a.revenue > b.revenue && a.net < b.net
        ? "Sales rose while profit fell. Review batch costs and extra expenses."
        : "Check the weekly bars in P&L for the busiest periods.")
    );
  }
  if (
    !range &&
    (item || /stock|inventory|ingredients|buy|running low/.test(q)) &&
    !recipe
  ) {
    let arr = demand(d.orders).filter((t) =>
      item
        ? t.name === item.name
        : /restock|low|buy/.test(q)
          ? t.qty <= t.low || t.need > t.qty
          : true,
    );
    return (
      arr
        .map(
          (t) =>
            t.name +
            " · " +
            +t.qty.toFixed(3) +
            " " +
            t.unit +
            " on hand, " +
            +t.need.toFixed(3) +
            " booked." +
            (t.qty <= t.low || t.need > t.qty
              ? " Reorder " +
                Math.max(1, Math.ceil((t.need + t.low - t.qty) / t.pack)) +
                " pack(s) to cover orders and your threshold."
              : ""),
        )
        .join("\n") ||
      (d.items.length ? "No recorded shortages." : "No ingredients recorded.")
    );
  }
  let s = stats(range),
    title = (range || "All dates") + " · by due date\n";
  if (/best|popular|top seller/.test(q)) {
    topic = "best sellers";
    let counts = new Map();
    for (let o of s.sales)
      counts.set(o.cookie, (counts.get(o.cookie) || 0) + o.qty);
    return (
      title +
      ([...counts]
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => k + " · " + v + " delivered")
        .join("\n") || "No delivered cookies recorded.")
    );
  }
  if (/task|schedule|plan/.test(q)) {
    let tasks = d.tasks.filter((t) => t.date.startsWith(range) && !t.done),
      orders = openOrders().filter((o) => o.date.startsWith(range));
    return (
      title +
      tasks.length +
      " pending tasks, " +
      sum(orders, "qty") +
      " cookies in open orders.\n" +
      tasks.map((t) => t.date + " · " + t.name).join("\n")
    );
  }
  if (/order|bake|due/.test(q)) {
    topic = "orders";
    let a = d.orders.filter(
      (o) =>
        o.date.startsWith(range) &&
        (!recipe || o.recipe === d.recipes.indexOf(recipe)) &&
        (/delivered/.test(q)
          ? o.status === "Delivered"
          : /open|pending|bake|due/.test(q)
            ? openOrders().includes(o)
            : true),
    );
    return (
      title +
      a.length +
      " orders\n" +
      a
        .map(
          (o) =>
            o.date +
            " · " +
            o.name +
            " · " +
            o.qty +
            " × " +
            o.cookie +
            " · " +
            o.status,
        )
        .join("\n")
    );
  }
  if (recipe && /sales|profit|revenue|sold|earn/.test(q)) {
    let a = s.sales.filter((o) => o.recipe === d.recipes.indexOf(recipe));
    return (
      title +
      recipe.name +
      " · " +
      sum(a, "qty") +
      " delivered, sales " +
      money(sum(a, "total")) +
      ", contribution before shared expenses " +
      money(sum(a, "total") - sum(a, "cost")) +
      "."
    );
  }
  if (recipe && !range) {
    if (Pricing.pending(recipe, d.items))
      return (
        "Complete the pack prices in Inventory for " + recipe.name + " first."
      );
    let c = cost(recipe);
    return (
      recipe.name +
      " · " +
      money(c) +
      " per cookie, selling for " +
      money(recipe.price) +
      ". " +
      (c >= recipe.price
        ? "Review pricing before booking more orders."
        : "Contribution " + money(recipe.price - c) + " each.") +
      "\n" +
      recipe.parts
        .map((v, j) =>
          v ? d.items[j].name + " · " + v + " " + d.items[j].unit : "",
        )
        .filter(Boolean)
        .join("\n")
    );
  }
  if (/profit|loss|revenue|sales|expenses|earn|margin/.test(q) && !recipe) {
    topic = "profit";
    return (
      title +
      (!s.sales.length && !s.expenses.length
        ? "No delivered orders or expenses recorded."
        : "Sales " +
          money(s.revenue) +
          " − recipe costs " +
          money(s.costs) +
          " − expenses " +
          money(s.spent) +
          " = " +
          money(s.net) +
          " net." +
          (s.net < 0 ? " Check the largest costs in P&L." : ""))
    );
  }
  return unknown;
}

function startStudio() {
  const param = new URLSearchParams(location.hash.slice(1));
  if (param.has("invite"))
    history.replaceState(null, "", location.pathname + location.search);
  api("read");
}
initMobile();
startStudio();
