import { makeDemo } from "./demo.mjs";
import { header, menu, renderPage } from "./views.mjs";
import { openDialog } from "./forms.mjs";

const state = makeDemo();
const main = document.querySelector("#content");
const desktopHeader = document.querySelector("#site-header");
const mobileNav = document.querySelector("#mobile-nav");
const notice = document.querySelector("#notice");
const dialog = document.querySelector("#form-dialog");
const pages = new Set(["home", "equipment", "maintenance", "work", "history"]);
let noticeTimeout;
let currentRoute;

function getRoute() {
  const parts = location.hash.slice(1).split("/");
  if (parts[0] === "work" && parts[1] === "repair" && !state.repairs.some(item => item.id === parts[2])) {
    history.replaceState(null, "", "#work/repairs");
    notify("Ремонт не найден в текущих демоданных. Открыт список ремонтов.");
    return ["work", "repairs"];
  }
  return pages.has(parts[0]) ? parts : ["home"];
}

function draw({ focus = false } = {}) {
  const route = getRoute();
  if (route[0] !== currentRoute?.[0]) {
    desktopHeader.innerHTML = header(route[0]);
    mobileNav.innerHTML = menu(route[0]);
  }
  currentRoute = route;
  main.innerHTML = renderPage(state, route);
  const title = main.querySelector("h1")?.textContent;
  document.title = title ? `${title} · ServiceLog` : "ServiceLog";
  if (focus) main.focus({ preventScroll: true });
}

function notify(message) {
  clearTimeout(noticeTimeout);
  notice.textContent = message;
  noticeTimeout = setTimeout(() => { notice.textContent = ""; }, 4200);
}

function saved({ route, message }) {
  if (route && location.hash !== "#" + route) location.hash = route;
  else draw({ focus: true });
  if (message) notify(message);
}

document.addEventListener("click", event => {
  if (event.target.closest(".skip-link")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  openDialog(state, dialog, button.dataset.action, button.dataset.id, saved);
});

document.addEventListener("change", event => {
  if (event.target.dataset.filterRoute) {
    location.hash = event.target.dataset.filterRoute + (event.target.value ? "/" + event.target.value : "");
  }
  if (event.target.hasAttribute("data-kind-filter")) {
    const equipment = event.target.dataset.kindFilter;
    location.hash = "history/" + event.target.value + (equipment ? "/" + equipment : "");
  }
});

window.addEventListener("hashchange", () => {
  if (dialog.open) dialog.close();
  draw({ focus: true });
  window.scrollTo(0, 0);
});

draw();
