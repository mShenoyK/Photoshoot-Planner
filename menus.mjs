import "@material/web/menu/menu.js";
import "@material/web/menu/menu-item.js";
const arrow =
  '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M5 8l5 5 5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const check =
  '<svg slot="end" aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m3 10 5 5L17 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let active;
const attr = (s) =>
  JSON.stringify(s)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");
function picker(title, name, items, current) {
  const option = items.find(([id]) => id === current) || items[0];
  return `<div class="picker"><span>${title}</span><input type=hidden ${name ? 'name="' + name + '"' : ""} value="${option[0]}"><button type=button class="pick" data-items="${attr(items)}" aria-label="${title}" aria-haspopup="listbox" aria-expanded="false"><span>${esc(option[1])}</span>${arrow}</button></div>`;
}
function choices(button, items) {
  const input = button.previousElementSibling;
  const option = items.find(([id]) => String(id) === input.value) || items[0];
  button.dataset.items = JSON.stringify(items);
  button.firstChild.textContent = option[1];
  input.value = option[0];
}
function dismiss() {
  if (!active) return false;
  const { menu, anchor } = active;
  active = null;
  anchor.setAttribute("aria-expanded", "false");
  anchor.removeAttribute("aria-controls");
  menu.close();
  menu.remove();
  return true;
}
function openList(anchor, all = false) {
  dismiss();
  const search = anchor.matches("input");
  const input = search ? anchor : anchor.previousElementSibling;
  const value = input.value;
  const items = search
    ? d.items
        .filter(
          (t) =>
            all || t.name.toLowerCase().includes(value.trim().toLowerCase()),
        )
        .map((t) => [t.name, t.name])
    : JSON.parse(anchor.dataset.items);
  if (
    !items.length ||
    (search && !all && items.length === 1 && items[0][0] === value)
  )
    return;
  const menu = document.createElement("md-menu");
  menu.id = "choices";
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", anchor.getAttribute("aria-label"));
  menu.positioning = "popover";
  menu.quick = true;
  menu.anchorElement = anchor;
  menu.yOffset = 5;
  menu.defaultFocus = "none";
  menu.skipRestoreFocus = true;
  menu.stayOpenOnFocusout = true;
  const width = Math.min(
    innerWidth - 32,
    Math.max(144, anchor.getBoundingClientRect().width),
  );
  menu.style.minWidth = menu.style.maxWidth = width + "px";
  menu.style.maxHeight =
    Math.min(330, (window.visualViewport?.height || innerHeight) * 0.5) + "px";
  anchor.setAttribute("aria-expanded", "true");
  anchor.setAttribute("aria-controls", menu.id);
  active = { menu, anchor, position: anchor.getBoundingClientRect() };
  for (const [id, label] of items) {
    const item = document.createElement("md-menu-item");
    item.type = "option";
    item.typeaheadText = label;
    item.selected = String(id) === value;
    item.ariaSelected = String(item.selected);
    const text = document.createElement("span");
    text.slot = "headline";
    text.textContent = label;
    item.append(text);
    if (item.selected) item.insertAdjacentHTML("beforeend", check);
    item.addEventListener("click", () => {
      dismiss();
      input.value = id;
      if (!search) anchor.firstChild.textContent = label;
      anchor.focus({ preventScroll: true });
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (!anchor.isConnected && input.name === "stockRecipe")
        document.querySelector(".pick")?.focus({ preventScroll: true });
    });
    menu.append(item);
  }
  menu.addEventListener("closed", () => {
    if (active?.menu === menu) dismiss();
  });
  menu.addEventListener("opened", () => {
    if (!search && active?.menu === menu)
      (
        [...menu.children].find((item) => item.selected) || menu.firstChild
      ).focus({ preventScroll: true });
  });
  (anchor.closest("dialog") || document.body).append(menu);
  menu.show();
}
function pantry(input) {
  const wrap = document.createElement("div");
  wrap.className = "pantry";
  input.replaceWith(wrap);
  wrap.append(input);
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  if (!d.items.length) return;
  wrap.insertAdjacentHTML(
    "beforeend",
    '<button type=button aria-label="Show ingredients">' + arrow + "</button>",
  );
  const toggle = () =>
    active?.anchor === input ? dismiss() : openList(input, true);
  wrap.lastChild.onclick = toggle;
  input.addEventListener("click", () => openList(input, true));
  input.addEventListener("input", () => openList(input));
}
document.addEventListener("click", (e) => {
  const trigger = e.target.closest(".pick");
  if (trigger) active?.anchor === trigger ? dismiss() : openList(trigger);
});
document.addEventListener(
  "pointerdown",
  (e) => {
    if (
      active &&
      !e.composedPath().includes(active.menu) &&
      !active.anchor.parentElement?.contains(e.target)
    )
      dismiss();
  },
  true,
);
document.addEventListener(
  "keydown",
  (e) => {
    const trigger = e.target.closest(".pick,.pantry input");
    if (
      active &&
      e.target.localName === "md-menu-item" &&
      ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
      const options = Array.from(active.menu.children);
      const next = options.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
      const index =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? options.length - 1
            : (next + options.length) % options.length;
      options[index].focus({ preventScroll: true });
      options[index].scrollIntoView({ block: "nearest" });
      return;
    }
    if (
      active &&
      ["Enter", " "].includes(e.key) &&
      e.target.localName === "md-menu-item"
    ) {
      e.preventDefault();
      e.stopPropagation();
      e.target.click();
      return;
    }
    if (active && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      const a = active.anchor;
      dismiss();
      a.focus({ preventScroll: true });
      return;
    }
    if (e.key === "Tab") {
      if (active && active.menu.contains(e.target))
        active.anchor.focus({ preventScroll: true });
      dismiss();
      return;
    }
    if (trigger && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      if (active?.anchor !== trigger) openList(trigger, true);
      const menu = active?.menu;
      if (menu)
        menu.updateComplete.then(() => {
          if (active?.menu === menu)
            (e.key === "ArrowDown" ? menu.firstChild : menu.lastChild).focus();
        });
    }
  },
  true,
);
document.addEventListener(
  "scroll",
  (e) => {
    if (
      active &&
      (e.target === document || e.target.contains?.(active.anchor))
    ) {
      // A pending scroll event from bringing the trigger into view can arrive after opening.
      const rect = active.anchor.getBoundingClientRect();
      if (
        rect.top !== active.position.top ||
        rect.left !== active.position.left
      )
        dismiss();
    }
  },
  true,
);
window.addEventListener("resize", dismiss);
window.Pickers = { picker, choices, pantry, dismiss };
