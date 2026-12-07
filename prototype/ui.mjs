import { numberLabel, UNITS, STATUS } from "./model.mjs";

const paths = {
  home: '<path d="m3 10 9-7 9 7v11h-7v-6h-4v6H3Z"/>',
  equipment: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M8 6V4h8v2M3 11h18m-11 0v2h4v-2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 6 2 2 4-4"/>',
  work: '<path d="M14.4 4.1a5 5 0 0 0-5.8 6.7l-4.9 4.9a2.1 2.1 0 0 0 3 3l4.9-4.9a5 5 0 0 0 6.7-5.8l-3.1 3.1-2.7-2.7Z"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="m10 3-.8 2.3-2.1 1.2-2.4-.5-2 3.5L4.4 11v2l-1.7 1.5 2 3.5 2.4-.5 2.1 1.2L10 21h4l.8-2.3 2.1-1.2 2.4.5 2-3.5-1.7-1.5v-2l1.7-1.5-2-3.5-2.4.5-2.1-1.2L14 3Z"/>',
  car: '<path d="m5 10 1.6-4.1c.2-.5.7-.9 1.3-.9h8.2c.6 0 1.1.4 1.3.9L19 10M5 10h14a2 2 0 0 1 2 2v5H3v-5a2 2 0 0 1 2-2Zm0 7v2m14-2v2M6.5 13.5h2m7 0h2"/>',
  motorcycle: '<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 4-5h5l4 5m-13 0h8l2-4m4 4-2-9h-3M8 12H5"/>',
  tractor: '<circle cx="7" cy="17" r="4"/><circle cx="18" cy="18.5" r="2.5"/><path d="M3 16V6h8v6h7l3 2v3M11 18.5h4.5M6 6V3h5m5 9V8m3 7h2"/>',
  boat: '<path d="M2 17c2 2 4 2 6 0 2 2 6 2 8 0 2 2 4 2 6 0M5 15l-2-3 9-2 9 2-2 3M7 10V6h10v4m-5-7v3"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M3.8 10.6l4.3-1.1L7 5.2m13.2 8.2-4.3 1.1 1.1 4.3M7 18.8l1.1-4.3-4.3-1.1m13.2-8.2-1.1 4.3 4.3 1.1"/>',
  tool: '<path d="m3 12 9 9 9-9-9-9Z"/><circle cx="12" cy="12" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  note: '<path d="M5 20v-3H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-6 3Zm2-10h10m-10 4h6"/>',
  meter: '<path d="M3 18a9 9 0 1 1 18 0ZM12 14l4-4m-9 4h1m8 0h1"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4l11-11-4-4L4 16v4Zm9-13 4 4"/>',
  book: '<path d="M5 4h14v16H6a2 2 0 0 1 0-4h13M5 4a2 2 0 0 0-2 2v12m5-9h7"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8m-9 4h4"/>',
  trash: '<path d="M4 7h16m-14 0 1 13h10l1-13M9 7V4h6v3m-5 3v6m4-6v6"/>',
};

export const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

export function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.tool}</svg>`;
}

export function action(label, name, id = "", { style = "", glyph = "" } = {}) {
  return `<button class="button ${style}" type="button" data-action="${esc(name)}" data-id="${esc(id)}">${glyph ? icon(glyph) : ""}${esc(label)}</button>`;
}

export function iconAction(label, glyph, name, id) {
  return `<button class="icon-button" type="button" aria-label="${esc(label)}" title="${esc(label)}" data-action="${esc(name)}" data-id="${esc(id)}">${icon(glyph)}</button>`;
}

export function link(label, href, style = "plain-link") {
  return `<a class="${style}" href="${esc(href)}">${esc(label)}</a>`;
}

export function head(title, { meta = "", actions = "", back = "", eyebrow = "", glyph = "" } = {}) {
  const heading = glyph ? `<h1 class="title-with-icon">${icon(glyph)}<span>${esc(title)}</span></h1>` : `<h1>${esc(title)}</h1>`;
  return `<div class="page-heading"><div>${back}${eyebrow}${heading}${meta ? `<p>${esc(meta)}</p>` : ""}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ""}</div>`;
}

export function section(title, content, accessory = "", classes = "") {
  const heading = title ? `<div class="section-heading"><h2>${esc(title)}</h2>${accessory}</div>` : "";
  return `<section class="card ${classes}">${heading}${content}</section>`;
}

export function tab(label, href, active) {
  return `<a class="tab" href="${esc(href)}"${active ? ' aria-current="page"' : ""}>${esc(label)}</a>`;
}

export function statusPill(status) {
  return `<span class="status ${status}">${STATUS[status]}</span>`;
}

export function list(rows, empty, classes = "") {
  return rows.length ? `<ul class="row-list ${classes}">${rows.map(row => `<li>${row}</li>`).join("")}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;
}

export function option(value, label, selected) {
  return `<option value="${esc(value)}"${selected === value ? " selected" : ""}>${esc(label)}</option>`;
}

export function meterLabel(reading, mode) {
  return reading == null ? "Показание неизвестно" : `${numberLabel(reading)} ${UNITS[mode]}`;
}
