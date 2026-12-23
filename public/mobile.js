const phone = matchMedia(
  "(max-width:759px), (pointer:coarse) and (max-height:540px)",
);
let dirty = false,
  lastFocus,
  drag,
  saving = false;
function show(title, body) {
  const replacing = modal.open;
  if (!replacing) lastFocus = document.activeElement;
  dirty = false;
  modal.innerHTML = `<div class="sheetHead row"><div class=grip aria-hidden=true></div><h2 id=sheetTitle>${title}</h2><button type=button aria-label="Close" onclick="dismissSheet()">${icon("x")}</button></div><div class=sheetBody>${body}</div><p role=alert class=error></p>`;
  const save = modal.querySelector("form > button.primary:not([type=button])");
  if (save) {
    save.form.id = "sheetForm";
    save.setAttribute("form", "sheetForm");
    const foot = document.createElement("div");
    foot.className = "sheetFoot";
    foot.append(save);
    modal.append(foot);
  }
  modal.setAttribute("aria-labelledby", "sheetTitle");
  if (!replacing) {
    if (phone.matches) history.pushState({ sheet: true, page }, "");
    modal.showModal();
  }
  modal.scrollTop = 0;
  modal.querySelector(".sheetHead button").focus({ preventScroll: true });
  icons();
}
function closeSheet(back = true) {
  returnFromConverter = null;
  Pickers.dismiss();
  if (!modal.open) return;
  modal.close();
  modal.replaceChildren();
  dirty = false;
  const returning = back && history.state?.sheet;
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
  if (returning)
    return new Promise((resolve) => {
      addEventListener("popstate", () => resolve(), { once: true });
      history.back();
      setTimeout(resolve, 550);
    });
}
function dismissSheet() {
  if (Pickers.dismiss()) return;
  if (returnFromConverter) return returnFromConverter();
  if (saving) return;
  if (modal.querySelector(".decision")) return resumeForm();
  if (!dirty) return closeSheet();
  decide(
    "Discard changes?",
    "Your edits haven’t been saved.",
    "Discard changes",
    () => closeSheet(),
    "Keep editing",
  );
}
function decide(title, message, action, callback, keep) {
  const view = document.createElement("section");
  view.className = "decision";
  view.innerHTML = `<h2 id=decisionTitle>${title}</h2><p>${message}</p><button type=button class=primary>${keep}</button><button type=button class=danger>${action}</button>`;
  modal.append(view);
  modal.classList.add("deciding");
  modal.setAttribute("aria-labelledby", "decisionTitle");
  view.querySelector(".primary").onclick = resumeForm;
  view.querySelector(".danger").onclick = () => {
    resumeForm();
    callback();
  };
  view.querySelector(".primary").focus();
}
function resumeForm() {
  modal.querySelector(".decision")?.remove();
  modal.classList.remove("deciding");
  modal.setAttribute("aria-labelledby", "sheetTitle");
  modal.querySelector(".sheetHead button")?.focus({ preventScroll: true });
}
function cancelOrder(i) {
  decide(
    "Cancel this order?",
    "It will move to Cancelled. Stock will stay unchanged.",
    "Cancel order",
    () => api("advance", { i, x: { cancel: true } }),
    "Keep order",
  );
}
function notice(message) {
  const banner = document.querySelector("#notice");
  banner.textContent = message;
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => (banner.textContent = ""), 5000);
}
function initMobile() {
  const viewport = window.visualViewport;
  function fit() {
    const gap = viewport
      ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop)
      : 0;
    modal.style.setProperty("--bottom", gap + "px");
    modal.style.setProperty(
      "--visible",
      (viewport?.height || innerHeight) + "px",
    );
    document.documentElement.classList.toggle("keyboard", gap > 100);
  }
  fit();
  viewport?.addEventListener("resize", () => {
    fit();
    if (modal.open && document.activeElement.matches("input,select"))
      document.activeElement.scrollIntoView({ block: "nearest" });
  });
  viewport?.addEventListener("scroll", fit);
  window.addEventListener("resize", fit);
  modal.addEventListener("input", () => (dirty = true));
  modal.addEventListener("change", () => (dirty = true));
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismissSheet();
  });
  let outside = false;
  modal.addEventListener("pointerdown", (e) => {
    outside =
      e.target === modal && e.clientY < modal.getBoundingClientRect().top;
    if (
      !phone.matches ||
      !e.target.closest(".sheetHead") ||
      e.target.closest("button") ||
      !e.isPrimary
    )
      return;
    drag = { id: e.pointerId, y: e.clientY };
    modal.setPointerCapture(e.pointerId);
  });
  modal.addEventListener("pointermove", (e) => {
    if (drag?.id !== e.pointerId) return;
    modal.style.translate = "0 " + Math.max(0, e.clientY - drag.y) + "px";
  });
  function release(e) {
    if (drag?.id !== e.pointerId) return;
    const delta = e.clientY - drag.y;
    drag = null;
    modal.style.translate = "";
    if (
      e.type === "pointerup" &&
      delta > Math.min(90, modal.offsetHeight * 0.25)
    )
      dismissSheet();
    else if (
      delta > 0 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      modal.animate(
        [{ translate: "0 " + delta + "px" }, { translate: "0 0" }],
        { duration: 160 },
      );
  }
  modal.addEventListener("pointerup", release);
  modal.addEventListener("pointercancel", release);
  modal.addEventListener("click", (e) => {
    if (
      outside &&
      e.target === modal &&
      e.clientY < modal.getBoundingClientRect().top
    )
      dismissSheet();
    outside = false;
  });
  history.replaceState({ page: 0 }, "");
  addEventListener("popstate", (e) => {
    if (Pickers.dismiss()) {
      history.pushState(modal.open ? { sheet: true, page } : { page }, "");
      return;
    }
    if (modal.open) {
      if (returnFromConverter) {
        history.pushState({ sheet: true, page }, "");
        return returnFromConverter();
      }
      if (dirty || saving || modal.classList.contains("deciding")) {
        history.pushState({ sheet: true, page }, "");
        dismissSheet();
      } else closeSheet(false);
      return;
    }
    if (e.state?.sheet) history.replaceState({ page }, "");
    else if (
      d &&
      !d.setup &&
      Number.isInteger(e.state?.page) &&
      page !== e.state.page
    ) {
      page = e.state.page;
      render();
      window.scrollTo(0, 0);
    }
  });
  addEventListener("offline", () =>
    notice("Offline. Reconnect to save your changes."),
  );
  addEventListener("online", () =>
    notice("Back online. Retry any unsaved changes."),
  );
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("/sw.js").catch(() => {});
}
