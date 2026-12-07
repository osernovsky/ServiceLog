import { MODES, KINDS, UNITS, activeOperations, latestReading, operationDue, completions, recent, numberLabel, dateLabel } from "./model.mjs";
import { esc, icon, action, iconAction, link, head, section, tab, statusPill, list, option, meterLabel } from "./ui.mjs";

const equipmentAt = (state, id) => state.equipment.find(item => item.id === id);
const eventAt = (state, id) => state.events.find(item => item.id === id);
const eventKinds = {
  service: ["Обслуживание", "work"], inspection: ["Инспекция", "calendar"], observation: ["Наблюдение", "note"],
  repair: ["Ремонт", "work"], reading: ["Показание", "meter"],
};
const workStates = { open: "Открыто", closed: "Закрыто", repair: "Переведено в ремонт" };
const desktopMenu = [
  ["home", "Главная", "home"], ["equipment", "Техника", "equipment"], ["maintenance", "ТО", "calendar"],
  ["work", "Работы", "work"], ["history", "История", "history"],
];
const metricLabels = { due: "Требуется ТО", soon: "Скоро ТО", unknown: "Нет данных" };
const planRepair = id => action("Ремонт", "repair-plan", id, { style: "primary", glyph: "plus" });

export function menu(page) {
  return desktopMenu.map(([key, title, glyph]) =>
    `<a class="nav-link" href="#${key}"${page === key ? ' aria-current="page"' : ""}>${icon(glyph)}${title}</a>`).join("");
}

export function header(page) {
  return `<div class="shell header-row">
    <a class="brand" href="#home"><img src="assets/mark.svg" alt="" width="38" height="38">ServiceLog</a>
    <nav class="desktop-nav" aria-label="Основное меню">${menu(page)}</nav>
    <div class="header-end"><span class="demo-label" title="Изменения сохраняются в этом браузере">Прототип</span>
      ${iconAction("Настройки прототипа", "gear", "demo-settings")}</div></div>`;
}

function row(title, meta, href, { glyph = "", after = "", extra = "" } = {}) {
  return `<a class="row-link ${extra}" href="${esc(href)}"><span class="row-lead">
    ${glyph ? `<span class="row-icon">${icon(glyph)}</span>` : ""}<span class="break"><span class="row-title">${esc(title)}</span>
    ${meta ? `<span class="row-meta">${esc(meta)}</span>` : ""}</span></span>${after}</a>`;
}

function equipmentMeta(state, item) {
  if (item.mode === "none") return item.description || "Без счётчика";
  const latest = latestReading(state, item.id);
  return latest ? `${meterLabel(latest.reading, item.mode)} · ${dateLabel(latest.date)}` : MODES[item.mode];
}

function equipmentRows(state, items, operations = []) {
  return items.map(item => {
    const count = operations.filter(op => op.equipmentId === item.id && op.due.status === "due").length;
    return row(item.name, equipmentMeta(state, item), `#equipment/${item.id}`, {
      glyph: item.icon, after: count ? `<span class="count-note">${count} к выполнению</span>` : "",
    });
  });
}

function home(state) {
  const active = state.equipment.filter(item => !item.archived);
  const activeIds = new Set(active.map(item => item.id));
  const operations = activeOperations(state);
  const recentEvents = state.events.filter(event => activeIds.has(event.equipmentId)).sort(recent).slice(0, 5);
  const observations = state.observations.filter(item => item.state === "open" && activeIds.has(item.equipmentId));
  const repairs = state.repairs.filter(item => !item.eventId && activeIds.has(item.equipmentId));
  const metrics = Object.entries(metricLabels).map(([key, label]) =>
    `<a class="metric-tile ${key}" href="#maintenance/${key}"><strong class="metric-value">${operations.filter(op => op.due.status === key).length}</strong><span class="metric-label">${label}</span></a>`).join("");
  const workSummary = (href, glyph, title, meta, count) => `<a href="#work/${href}" class="work-summary"><span class="row-lead">
    <span class="row-icon">${icon(glyph)}</span><span><span class="row-title">${title}</span><span class="row-meta">${meta}</span></span></span><strong class="work-total">${count}</strong></a>`;
  const overviewHead = head("Журнал обслуживания", {
    eyebrow: `<div class="eyebrow">${icon("calendar")}<time datetime="${state.today}">${dateLabel(state.today, true)}</time></div>`,
  });
  return `${overviewHead}
    <div class="dashboard-grid">
      ${section("Регламентное ТО", `<div class="metric-grid">${metrics}</div>`, "", "summary-card")}
      ${section("Внеплановые работы", list([
        workSummary("observations", "note", "Наблюдения", "Открытые записи", observations.length),
        workSummary("repairs", "work", "Ремонты", "Ожидают выполнения", repairs.length),
      ], ""), icon("work"), "tint summary-card")}
    </div>
    <div class="dashboard-grid">
      ${section("Моя техника", list(equipmentRows(state, active, operations), "Добавьте технику, чтобы вести журнал.", "overview-equipment"))}
      ${section("История", list(recentEvents.map(event => historyRow(state, event)), "Записей пока нет.", "home-history"),
        link("Вся история", "#history"))}
    </div>`;
}

function equipmentView(state, id) {
  if (!id || id === "archived") {
    const archived = id === "archived";
    const items = state.equipment.filter(item => item.archived === archived);
    return `${head("Моя техника", { actions: action("Добавить", "equipment-form", "", { style: "primary", glyph: "plus" }) })}
      <div class="list-controls"><nav class="tabs" aria-label="Состояние техники">${tab("Активная", "#equipment", !archived)}
      ${tab("Архив", "#equipment/archived", archived)}</nav></div>
      ${section(archived ? "Архив техники" : "", list(equipmentRows(state, items, activeOperations(state)), archived ? "В архиве пока пусто." : "Активная техника пока отсутствует.", "overview-equipment"))}`;
  }
  const item = equipmentAt(state, id);
  if (!item) return missing();
  const latest = latestReading(state, id);
  const operations = state.operations.filter(op => op.equipmentId === id && !op.archived);
  const observations = state.observations.filter(entry => entry.equipmentId === id && entry.state === "open");
  const repairs = state.repairs.filter(entry => entry.equipmentId === id && !entry.eventId);
  const workPreview = [
    ...observations.map(entry => ({ date: eventAt(state, entry.eventId).date, html: observationRow(state, entry, true) })),
    ...repairs.map(entry => ({ date: entry.created, html: pendingRepairRow(state, entry, true) })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map(entry => entry.html);
  const historyPreview = state.events.filter(event => event.equipmentId === id).sort(recent).slice(0, 3)
    .map(event => historyRow(state, event, true));
  const date = latest ? `Последнее показание · ${dateLabel(latest.date, true)}` : "Зафиксируйте первое показание.";
  const value = latest ? `<figcaption class="muted small">${date}</figcaption><div class="detail-figure">${numberLabel(latest.reading)} <small>${UNITS[item.mode]}</small></div>`
    : `<p class="muted small">${date}</p>`;
  const operationRows = operations.slice(0, 4).map(op => row(op.name, KINDS[op.kind], `#maintenance/op/${op.id}`,
    { after: statusPill(operationDue(state, op).status) }));
  const workButtons = item.archived ? action("Записать выполненный ремонт", "repair-form", id)
    : action("Добавить наблюдение", "observation-form", id, { glyph: "plus" }) + planRepair(id);
  const meter = item.mode === "none"
    ? ""
    : section("Счётчик", `<figure class="note">${value}</figure><div class="actions spaced">${action("Записать показание", "reading-form", id)}</div>`, icon("meter"));
  return `${head(item.name, {
    back: item.archived ? link("Архив техники", "#equipment/archived", "back-link") : "",
    glyph: item.icon,
    meta: [item.description, item.archived ? "В архиве" : ""].filter(Boolean).join(" · "),
    actions: action("Редактировать", "equipment-form", id, { glyph: "edit" }) +
      action(item.archived ? "Вернуть из архива" : "Архивировать", "equipment-archive", id),
  })}
  <div class="detail-grid"><div class="stack">
    ${section("Регламент ТО", list(operationRows, "Для этой техники пока нет операций."), link("Открыть ТО", `#maintenance/all/${id}`))}
    ${section("Внеплановые работы", list(workPreview, "Открытых работ нет.", "work-preview") +
      `<div class="actions">${workButtons}${link("Все внеплановые работы", `#work/all/${id}`)}</div>`, icon("work"))}
  </div><div class="stack">
    ${meter}
    ${section("История", list(historyPreview, "Записей пока нет.", "history-preview") +
      `<div class="actions">${link("Вся история", `#history/all/${id}`)}</div>`, icon("history"))}
  </div></div>
  ${section("Справка", `<p class="note preserve">${esc(item.reference || "Справочные сведения пока не добавлены.")}</p>`,
    action("Изменить", "reference-form", id), "spaced reference-card")}`;
}

function equipmentFilter(state, selected, route, activeOnly = false) {
  const available = activeOnly && !selected ? state.equipment.filter(item => !item.archived) : state.equipment;
  return `<label class="field"><span>Техника</span><select data-filter-route="${esc(route)}">${option("", "Вся техника", selected)}
    ${available.map(item => option(item.id, item.name + (item.archived ? " · Архив" : ""), selected)).join("")}</select></label>`;
}

function dueConditions(result, mode, detail) {
  if (!result.conditions.length) return "";
  const rows = result.conditions.map(({ axis, target, reason }) => {
    const calendar = axis === "calendar";
    const label = calendar ? "Календарь" : mode === "hours" ? "Моточасы" : "Пробег";
    const value = target == null ? "" : calendar ? dateLabel(target, true) : meterLabel(target, mode);
    return `<li>${label}${value ? ` · <strong>${esc(value)}</strong>` : ""}
      ${reason ? `<span class="condition-reason">${esc(reason)}</span>` : ""}</li>`;
  });
  return `<ul class="conditions-list${detail ? " detail-conditions" : ""}">${rows.join("")}</ul>`;
}

function operationBlock(state, op, detail = false) {
  const item = equipmentAt(state, op.equipmentId);
  const result = op.due || operationDue(state, op);
  const summary = detail ? "" : `<h2>${link(op.name, `#maintenance/op/${op.id}`, "operation-title")}</h2>
    <p class="operation-copy">${esc(`${KINDS[op.kind]} · ${item.name}`)}</p>`;
  const perform = !op.archived && result.status !== "done"
    ? action(op.kind === "inspection" ? "Провести инспекцию" : "Записать обслуживание", "perform", op.id, { style: "primary" }) : "";
  const actions = perform + (detail ? "" : link("Подробности", `#maintenance/op/${op.id}`));
  return `<article class="card operation-view"><div>
    <div class="actions">${statusPill(result.status)}${op.archived ? '<span class="subtle-pill">В архиве</span>' : ""}</div>
    ${summary}</div>
    ${dueConditions(result, item.mode, detail)}
    ${detail && op.notes ? `<div class="detail-note"><span class="muted small">Комментарий</span><p class="note preserve">${esc(op.notes)}</p></div>` : ""}
    ${actions ? `<div class="actions">${actions}</div>` : ""}</article>`;
}

function maintenance(state, type = "all", id) {
  if (type === "op") {
    const op = state.operations.find(item => item.id === id);
    if (!op) return missing();
    const equipment = equipmentAt(state, op.equipmentId);
    const entries = completions(state, op).map(event => historyRow(state, event));
    const edits = !equipment.archived && !op.archived
      ? action("Изменить операцию", "operation-edit", id, { glyph: "edit" }) + action("Архивировать", "operation-archive", id) : "";
    return `${head(op.name, {
      back: link("« Назад в Регламент ТО", `#maintenance/all/${equipment.id}`, "back-link"), meta: equipment.name, actions: edits,
    })}<div class="detail-grid"><div class="stack">${operationBlock(state, op, true)}</div>
      <div class="stack">${section(op.kind === "inspection" ? "История инспекций" : "История обслуживания",
        list(entries, "Записей пока нет."), icon("history"))}</div></div>`;
  }
  const equipment = equipmentAt(state, id);
  const selected = id || "";
  const categories = { all: "Все операции", due: "Срок наступил", soon: "Срок приближается", unknown: "Недостаточно данных" };
  const choices = Object.entries(categories).map(([key, label]) => tab(label, `#maintenance/${key}${id ? "/" + id : ""}`, type === key)).join("");
  let items = equipment
    ? state.operations.filter(op => op.equipmentId === id).map(op => ({ ...op, due: operationDue(state, op) }))
    : activeOperations(state).filter(op => op.due.status !== "done");
  if (type !== "all") items = items.filter(item => !item.archived && item.due.status === type);
  const create = equipment?.archived ? "" : action("Новая операция", "operation-form", selected, { style: "primary", glyph: "plus" });
  return `${head("Техническое обслуживание", { meta: equipment?.name, actions: create })}
    <div class="list-controls"><nav class="tabs" aria-label="Фильтр по сроку">${choices}</nav>${equipmentFilter(state, selected, `maintenance/${type}`, true)}</div>
    ${items.length ? `<div class="detail-grid">${items.map(op => operationBlock(state, op)).join("")}</div>`
      : section("Операции", '<p class="empty">В этом списке пока нет операций.</p>')}`;
}

function sourceLink(state, source) {
  if (!source) return "";
  if (source.type === "observation") {
    const item = state.observations.find(obs => obs.id === source.id);
    return item ? link("Исходное наблюдение", `#work/observation/${item.id}`) : "";
  }
  return eventAt(state, source.id) ? link("Исходная инспекция", `#history/event/${source.id}`) : "";
}

function observationView(state, id) {
  const obs = state.observations.find(item => item.id === id);
  if (!obs) return missing();
  const equipment = equipmentAt(state, obs.equipmentId);
  const event = eventAt(state, obs.eventId);
  const repair = state.repairs.find(item => item.source?.type === "observation" && item.source.id === id);
  const entries = [...obs.entries].sort((a, b) => a.date.localeCompare(b.date))
    .map(entry => `<div class="row-link"><div><time class="row-meta">${dateLabel(entry.date, true)}</time><p class="note preserve">${esc(entry.text)}</p></div>
      <div class="actions">${iconAction("Исправить дополнение", "edit", "observation-entry-edit", `${id}:${entry.id}`)}
      ${iconAction("Удалить дополнение", "trash", "observation-entry-delete", `${id}:${entry.id}`)}</div></div>`);
  const observations = action("Добавить запись", "observation-entry", id) +
    (obs.state === "open" && !equipment.archived ? action("Создать ремонт", "observation-repair", id, { style: "primary" }) +
      action("Закрыть без ремонта", "observation-close", id) : "");
  const connections = [sourceLink(state, obs.source), repair ? link("Связанный ремонт", `#work/repair/${repair.id}`) : ""].join("");
  return `${head(event.title, { meta: equipment.name, actions: observations,
    back: link("« Вернуться в список работ", `#work/all/${equipment.id}`, "back-link") })}
    <div class="detail-grid">
      ${section("", `<div class="actions"><span class="subtle-pill">${workStates[obs.state]}</span><span class="small muted">${dateLabel(event.date, true)}</span></div>
        <p class="preserve">${esc(event.note)}</p>${obs.closure ? `<p class="preserve muted">${esc(obs.closure)}</p>` : ""}
        <div class="actions">${link("Запись в истории", `#history/event/${event.id}`)}${connections}</div>`)}
      ${section("Дополнения", list(entries, "Дополнений пока нет."))}
    </div>`;
}

function repairView(state, id) {
  const task = state.repairs.find(item => item.id === id);
  if (!task) return missing();
  const equipment = equipmentAt(state, task.equipmentId);
  const event = eventAt(state, task.eventId);
  const buttons = event ? link("Открыть в истории", `#history/event/${event.id}`, "button primary") +
      action("Редактировать", "event-edit", event.id, { glyph: "edit" })
    : equipment.archived ? "" : action("Завершить ремонт", "repair-complete", id, { style: "primary", glyph: "check" }) +
      action("Редактировать", "repair-edit", id, { glyph: "edit" }) +
      action("Удалить задачу", "repair-delete", id);
  const comment = event ? event.note : task.note;
  const source = sourceLink(state, task.source);
  return `${head(event?.title || task.title, { meta: equipment.name, actions: buttons,
    back: link("« Вернуться в список работ", `#work/all/${equipment.id}`, "back-link") })}
    ${section("", `<span class="subtle-pill">${event ? "Выполнен" : "Ожидает выполнения"}</span>
    ${comment ? `<p class="preserve">${esc(comment)}</p>` : ""}
    ${source ? `<div class="actions spaced">${source}</div>` : ""}`)}`;
}

function observationRow(state, item, preview = false) {
  const event = eventAt(state, item.eventId);
  const meta = preview ? `Наблюдение · ${dateLabel(event.date)}` : equipmentAt(state, item.equipmentId).name;
  return row(event.title, meta, `#work/observation/${item.id}`, { glyph: "note" });
}

function pendingRepairRow(state, item, preview = false) {
  const meta = preview ? `Ремонт · ${dateLabel(item.created)}` : equipmentAt(state, item.equipmentId).name;
  return row(item.title, meta, `#work/repair/${item.id}`, { glyph: "work" });
}

function work(state, type = "all", id) {
  if (type === "observation") return observationView(state, id);
  if (type === "repair") return repairView(state, id);
  const equipment = equipmentAt(state, id);
  const selected = id || "";
  const includes = item => id ? item.equipmentId === id : !equipmentAt(state, item.equipmentId)?.archived;
  const obs = state.observations.filter(item => item.state === "open" && includes(item))
    .map(item => observationRow(state, item));
  const repairs = state.repairs.filter(item => !item.eventId && includes(item))
    .map(item => pendingRepairRow(state, item));
  const forms = equipment?.archived ? "" : action("Наблюдение", "observation-form", selected, { style: "primary", glyph: "plus" }) +
    planRepair(selected);
  const tabs = [["all", "Все"], ["observations", "Наблюдения"], ["repairs", "Ремонты"]];
  return `${head("Работы", { meta: equipment?.name, actions: forms + action("Записать выполненный ремонт", "repair-form", selected) })}
   <div class="list-controls"><nav class="tabs" aria-label="Вид работы">${tabs.map(([key, label]) =>
    tab(label, `#work/${key}${id ? "/" + id : ""}`, type === key)).join("")}</nav>${equipmentFilter(state, selected, `work/${type}`, true)}</div>
    <div class="detail-grid">${type !== "repairs" ? section("Открытые наблюдения", list(obs, "Открытых наблюдений нет."), icon("note")) : ""}
    ${type !== "observations" ? section("Ожидающие ремонты", list(repairs, "Ожидающих ремонтов нет."), icon("work")) : ""}</div>`;
}

function historyRow(state, event, compact = false) {
  const equipment = equipmentAt(state, event.equipmentId);
  const [label, glyph] = eventKinds[event.kind];
  const result = event.result ? event.result === "passed" ? "Пройдена" : "Не пройдена" : "";
  const mark = event.kind === "inspection" && event.result === "passed" ? "passed" : event.kind;
  return row(event.title, [dateLabel(event.date, !compact), compact ? "" : equipment.name, event.reading != null ? meterLabel(event.reading, equipment.mode) : "", result]
    .filter(Boolean).join(" · "), `#history/event/${event.id}`, {
    glyph, extra: "history-row", after: `<span class="subtle-pill history-label ${mark}">${label}${event.kind === "repair" && event.operationId ? " · ТО" : ""}</span>`,
  });
}

function eventView(state, id) {
  const event = eventAt(state, id);
  if (!event) return missing();
  const equipment = equipmentAt(state, event.equipmentId);
  const operation = state.operations.find(item => item.id === event.operationId);
  const obs = state.observations.find(item => item.eventId === id);
  const closure = obs?.state === "closed" ? obs.closure : "";
  const repair = state.repairs.find(item => item.eventId === id);
  const relationships = [obs ? link("Открыть наблюдение", `#work/observation/${obs.id}`) : "",
    repair ? link("Открыть ремонт", `#work/repair/${repair.id}`) : "",
    sourceLink(state, repair?.source || obs?.source),
    operation ? link("Операция регламента", `#maintenance/op/${operation.id}`) : "",
    repair && operation ? action("Снять подтверждение ТО", "unlink-service", id) : "",
  ].join("");
  const actions = action("Исправить", "event-edit", id, { glyph: "edit" }) + action("Удалить", "event-delete", id);
  return `${head(event.title, { meta: equipment.name, actions,
    back: link("« Вернуться в историю", `#history/all/${equipment.id}`, "back-link") })}
    ${section("", `<ul class="record-meta">
      <li><span>Дата</span><strong>${dateLabel(event.date, true)}</strong></li>
      ${event.reading != null ? `<li><span>Показание</span><strong>${meterLabel(event.reading, equipment.mode)}</strong></li>` : ""}
      ${event.result ? `<li><span>Результат</span><strong>${event.result === "passed" ? "Пройдена" : "Не пройдена"}</strong></li>` : ""}
      </ul>${event.note ? `<p class="preserve">${esc(event.note)}</p>` : ""}
      ${closure ? `<div class="detail-note spaced"><span class="muted small">Комментарий закрытия</span><p class="note preserve">${esc(closure)}</p></div>` : ""}
      ${relationships ? `<div class="actions spaced">${relationships}</div>` : ""}`)}`;
}

function history(state, type = "all", id) {
  if (type === "event") return eventView(state, id);
  const equipment = equipmentAt(state, id);
  const selected = id || "";
  const entries = state.events.filter(event => (!id || event.equipmentId === id) &&
    (type === "all" || event.kind === type || type === "service" && event.kind === "repair" && event.operationId))
    .sort(recent).map(event => historyRow(state, event));
  const kinds = Object.entries(eventKinds).map(([key, [label]]) => option(key, label, type)).join("");
  return `${head("История", { meta: equipment?.name, actions: action("Записать выполненный ремонт", "repair-form", selected) })}
    <div class="filters list-controls"><div class="filters">${equipmentFilter(state, selected, `history/${type}`)}
    <label class="field"><span>Событие</span><select data-kind-filter="${esc(selected)}">${option("all", "Все события", type)}${kinds}</select></label></div></div>
    ${section("Записи журнала", list(entries, "По этим фильтрам записей нет."), icon("history"))}`;
}

function missing() {
  return `${head("Запись недоступна")}${link("К главной", "#home", "button primary")}`;
}

export function renderPage(state, route) {
  const [page, type, id] = route;
  if (page === "equipment") return equipmentView(state, type);
  if (page === "maintenance") return maintenance(state, type, id);
  if (page === "work") return work(state, type, id);
  if (page === "history") return history(state, type, id);
  return home(state);
}
