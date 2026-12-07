import { MODES, UNITS, KINDS, completions, operationDue, latestReading, dateLabel, validateDate, seasonYear,
  seasonalDay, saveEquipment, saveOperation, saveEvent, openObservation, openRepair, editPendingRepair,
  removeEvent, removeRepair } from "./model.mjs";
import { makeDemo } from "./demo.mjs";
import { esc, icon, option, meterLabel, action } from "./ui.mjs";

const equipmentAt = (state, id) => state.equipment.find(item => item.id === id);
const eventAt = (state, id) => state.events.find(event => event.id === id);
const summary = text => text.trim().split(/[\n]/)[0].slice(0, 100);
let fieldSequence = 0;
function field(label, markup, hint = "") {
  const id = `form-field-${++fieldSequence}`;
  const attributes = ` id="${id}"${hint ? ` aria-describedby="${id}-hint"` : ""}`;
  const control = markup.replace(/^<(input|select|textarea)\b/, `<$1${attributes}`);
  return `<div class="field"><label for="${id}">${esc(label)}</label>${control}
    ${hint ? `<span id="${id}-hint" class="field-hint">${esc(hint)}</span>` : ""}</div>`;
}
const input = (name, value = "", extra = "") => `<input name="${name}" value="${esc(value)}" ${extra}>`;
const area = (name, value = "", required = false) => `<textarea name="${name}" rows="3"${required ? " required" : ""}>${esc(value)}</textarea>`;
const select = (name, choices, selected, extra = "") => `<select name="${name}" ${extra}>${choices.map(([value, title]) => option(value, title, selected)).join("")}</select>`;
const numeric = (name, value, required = false) => input(name, value, `inputmode="numeric" pattern="[0-9]+"${required ? " required" : ""}`);
const formDate = (state, name = "date", value = state.today, planned = false, required = true) =>
  input(name, value, `type="date"${planned ? "" : ` max="${state.today}"`}${required ? " required" : ""}`);
const paragraph = text => `<p class="note preserve">${esc(text)}</p>`;
const toggled = (name, html, className = "") => `<div data-panel="${name}" class="${className}" hidden>${html}</div>`;
const pair = (...html) => `<div class="form-grid">${html.join("")}</div>`;

function chooseEquipment(state, id, all = false) {
  if (id) return input("equipmentId", id, 'type="hidden"');
  const items = state.equipment.filter(item => all || !item.archived);
  return field("Техника", select("equipmentId", [["", "Выберите технику"], ...items.map(item =>
    [item.id, item.name + (item.archived ? " · Архив" : "")])], items.length === 1 ? items[0].id : "", "required"));
}

function equipmentFrom(state, id, active = false) {
  const item = equipmentAt(state, id);
  if (!item) throw new Error("Выберите технику.");
  if (active && item.archived) throw new Error("Для новой задачи сначала верните технику из архива.");
  return item;
}

function readingField(state, equipment, value = "", required = false) {
  if (!equipment || equipment.mode === "none") return "";
  const latest = latestReading(state, equipment.id);
  const label = `Показание, ${UNITS[equipment.mode]}${required ? "" : " (необязательно)"}`;
  const hint = latest ? `Последнее: ${meterLabel(latest.reading, equipment.mode)} · ${dateLabel(latest.date)}` : "";
  return field(label, numeric("reading", value, required), hint);
}

function radio(name, choices, selected) {
  return `<div class="choices">${choices.map(([value, label, glyph]) => `<label class="choice"><input type="radio" name="${name}" value="${esc(value)}"${value === selected ? " checked" : ""}>
     ${glyph ? icon(glyph) : ""}<span>${esc(label)}</span></label>`).join("")}</div>`;
}

function setPanel(form, name, visible) {
  const panel = form.querySelector(`[data-panel="${name}"]`);
  panel.hidden = !visible;
  for (const control of panel.querySelectorAll("input, select, textarea")) control.disabled = !visible;
}

function onEquipment(form, callback) {
  const pick = form.elements.equipmentId;
  const change = () => callback(pick?.value);
  pick?.addEventListener("change", change);
  change();
}

function required(value, message) {
  if (!value?.trim()) throw new Error(message);
  return value.trim();
}

const finish = (route, message) => ({ route, message });

function equipmentForm(state, id) {
  const item = equipmentAt(state, id);
  const icons = [
    ["car", "Автомобиль", "car"], ["motorcycle", "Мотоцикл", "motorcycle"], ["boat", "Мотор", "boat"],
    ["snow", "Зимняя техника", "snow"], ["tractor", "Летняя техника", "tractor"], ["tool", "Инструмент", "tool"],
  ];
  const html = field("Название", input("name", item?.name, "required")) +
    field("Описание (необязательно)", area("description", item?.description)) +
    `<fieldset><legend>Иконка</legend>${radio("icon", icons, item?.icon || "car")}</fieldset>` +
    (item ? paragraph(`Режим учёта · ${MODES[item.mode]}`) :
      field("Режим учёта", select("mode", [["", "Выберите режим"], ...Object.entries(MODES)], "", "required"),
        "Выбирается при создании карточки."));
  return { title: item ? "Редактировать технику" : "Добавить технику", html,
    submit(values) {
      const saved = saveEquipment(state, values, id);
      return finish(`equipment/${saved.id}`, item ? "Карточка обновлена" : "Техника добавлена");
    },
  };
}

function equipmentArchive(state, id) {
  const item = equipmentFrom(state, id);
  const restoring = item.archived;
  return { title: restoring ? "Вернуть технику из архива?" : "Архивировать технику?", subtitle: item.name,
    html: paragraph(restoring ? "Техника и её работы вернутся в активные списки. Сроки будут рассчитаны на текущую дату."
      : "Техника и её работы уйдут из активных списков. История, справка и состояния работ сохранятся."),
    button: restoring ? "Вернуть из архива" : "Архивировать",
    submit() { item.archived = !restoring; return finish(`equipment/${id}`, restoring ? "Техника восстановлена" : "Техника в архиве"); },
  };
}

function referenceForm(state, id) {
  const item = equipmentFrom(state, id);
  return { title: "Справка", subtitle: item.name, html: field("Сведения о технике", area("reference", item.reference)),
    submit(values) { item.reference = values.reference.trim(); return finish(undefined, "Справка сохранена"); },
  };
}

function readingForm(state, id) {
  const item = equipmentFrom(state, id);
  return { title: "Записать показание", subtitle: item.name,
    html: pair(field("Дата", formDate(state)), readingField(state, item, "", true)),
    submit(values, checked) {
      const result = saveEvent(state, { equipmentId: id, date: values.date, kind: "reading",
        title: "Обновление показания", reading: values.reading, note: "" }, { checked });
      return result.warning ? result : finish(undefined, "Показание сохранено");
    },
  };
}

const schedules = [
  ["calendar", "Календарный интервал"], ["meter", "Интервал по счётчику"], ["combined", "Счётчик и календарь"],
  ["seasonal", "Ежегодная дата"], ["once-date", "Разовая по дате"], ["once-meter", "Разовая по счётчику"],
];
const calendarUnits = [["days", "Дни"], ["months", "Месяцы"], ["years", "Годы"]];

function operationForm(state, equipmentId, operationId) {
  const operation = state.operations.find(item => item.id === operationId);
  const item = equipmentAt(state, operation?.equipmentId || equipmentId);
  const kindLocked = operation && completions(state, operation).length > 0;
  const rule = operation?.schedule || {};
  const basis = operation?.basis || {};
  const variants = field("Тип срока", select("schedule", schedules, rule.type || "calendar"));
  const html = chooseEquipment(state, item?.id) +
    field("Название", input("name", operation?.name, "required")) +
    (kindLocked ? paragraph(KINDS[operation.kind]) + input("kind", operation.kind, 'type="hidden"') :
      field("Вид операции", select("kind", Object.entries(KINDS), operation?.kind || "service"))) + variants +
    toggled("calendar", pair(field("Интервал", numeric("calendarAmount", rule.calendar?.amount, true)),
      field("Единица времени", select("calendarUnit", calendarUnits, rule.calendar?.unit || "months")))) +
    toggled("interval", field("Интервал по счётчику", numeric("interval", rule.interval, true))) +
    toggled("seasonal", pair(field("День месяца", numeric("day", rule.day, true)), field("Месяц", numeric("month", rule.month, true)))) +
    toggled("once-date", field("Плановая дата", formDate(state, "targetDate", rule.date, true))) +
    toggled("once-meter", field("Целевое показание", numeric("target", rule.target, true))) +
    toggled("basis-type", field("Начало отсчёта", select("basis", [["last", "Последнее обслуживание"], ["deadline", "Назначить будущее обслуживание"]],
      basis.type || "last"))) +
    toggled("basis-date", field("Исходная дата (необязательно)", formDate(state, "basisDate", basis.date || "", true, false))) +
    toggled("basis-meter", field("Исходное показание (необязательно)", numeric("basisReading", basis.reading))) +
    field("Комментарий (необязательно)", area("notes", operation?.notes));
  return {
    title: operation ? "Изменить операцию" : "Новая операция", subtitle: item?.name, html,
    setup(form) {
      const description = () => {
        const type = form.elements.schedule.value;
        const hasCalendar = ["calendar", "combined", "seasonal"].includes(type);
        const hasInterval = ["meter", "combined"].includes(type);
        const deadline = form.elements.basis.value === "deadline";
        const inspection = form.elements.kind.value === "inspection";
        const workName = inspection ? "инспекции" : "обслуживания";
        const equipment = equipmentAt(state, form.elements.equipmentId.value);
        const meter = equipment?.mode === "hours" ? "Моточасы" : "Пробег";
        setPanel(form, "calendar", ["calendar", "combined"].includes(type));
        setPanel(form, "interval", hasInterval);
        setPanel(form, "seasonal", type === "seasonal");
        setPanel(form, "once-date", type === "once-date");
        setPanel(form, "once-meter", type === "once-meter");
        setPanel(form, "basis-type", hasCalendar || hasInterval);
        setPanel(form, "basis-date", hasCalendar || hasInterval && !deadline);
        setPanel(form, "basis-meter", hasInterval);
        form.elements.basis.options[0].text = inspection ? "Последняя инспекция" : "Последнее обслуживание";
        form.elements.basis.options[1].text = inspection ? "Назначить будущую инспекцию" : "Назначить будущее обслуживание";
        form.elements.basisDate.required = deadline && hasCalendar;
        form.elements.basisReading.required = deadline && hasInterval;
        form.querySelector('[data-panel="basis-date"] label').textContent =
          deadline ? `Дата ${workName}`
            : (inspection ? "Дата последней инспекции (необязательно)" : "Дата последнего обслуживания (необязательно)");
        form.querySelector('[data-panel="basis-meter"] label').textContent =
          deadline ? `${meter} ${workName}` : `${meter} (необязательно)`;
      };
      onEquipment(form, id => {
        const equipment = equipmentAt(state, id);
        const selected = form.elements.schedule.value;
        const choices = equipment?.mode === "none" ? schedules.filter(([type]) => !["meter", "combined", "once-meter"].includes(type)) : schedules;
        form.elements.schedule.innerHTML = choices.map(([value, label]) => option(value, label, selected)).join("");
        description();
      });
      form.elements.schedule.addEventListener("change", description);
      form.elements.basis.addEventListener("change", description);
      form.elements.kind.addEventListener("change", description);
    },
    submit(values) {
      const saved = saveOperation(state, values, operationId);
      return finish(`maintenance/op/${saved.id}`, "Операция сохранена");
    },
  };
}

function operationArchive(state, id) {
  const operation = state.operations.find(item => item.id === id);
  return { title: "Архивировать операцию?", subtitle: operation.name, button: "Архивировать",
    html: paragraph("Операция уйдёт из предстоящих. Факты её выполнения останутся в истории."),
    submit() { operation.archived = true; return finish(`maintenance/all/${operation.equipmentId}`, "Операция архивирована"); },
  };
}

function performForm(state, id) {
  const operation = state.operations.find(item => item.id === id);
  const equipment = equipmentFrom(state, operation.equipmentId);
  const inspection = operation.kind === "inspection";
  const allowFollowUp = inspection && !equipment.archived;
  const seasonal = operation.schedule.type === "seasonal";
  const html = pair(field(inspection ? "Дата инспекции" : "Дата обслуживания", formDate(state)), readingField(state, equipment)) +
    (seasonal ? '<p class="note small muted" data-cycle></p>' : "") +
    (inspection ? field("Результат", select("result", [["passed", "Пройдена"], ["failed", "Не пройдена"]], "passed")) : "") +
    field("Комментарий (необязательно)", area("note")) +
    (allowFollowUp ? toggled("follow-up", field("Связанная задача",
      select("followUp", [["none", "Завершить без задачи"], ["observation", "Добавить наблюдение"], ["repair", "Создать ремонт"]], "none"))) +
      toggled("follow-description", field("Описание задачи", area("followDescription", "", true))) : "");
  return {
    title: inspection ? "Провести инспекцию" : "Записать обслуживание", subtitle: operation.name, html,
    setup(form) {
      if (seasonal) {
        const showCycle = () => {
          const date = form.elements.date.value;
          form.querySelector("[data-cycle]").textContent = date
            ? `Закрывается сезон ${dateLabel(seasonalDay(seasonYear(date, operation.schedule), operation.schedule), true)}` : "";
        };
        form.elements.date.addEventListener("input", showCycle);
        showCycle();
      }
      if (allowFollowUp) {
        const showFollow = () => {
          const failed = form.elements.result.value === "failed";
          setPanel(form, "follow-up", failed);
          setPanel(form, "follow-description", failed && form.elements.followUp.value !== "none");
        };
        form.elements.result.addEventListener("change", showFollow);
        form.elements.followUp.addEventListener("change", showFollow);
        showFollow();
      }
    },
    submit(values, checked) {
      if (operation.archived || operationDue(state, operation).status === "done") throw new Error("Операция уже выполнена или архивирована.");
      const follow = allowFollowUp && values.result === "failed" && values.followUp !== "none" ? values.followUp : null;
      const followDescription = follow ? required(values.followDescription, "Опишите связанную задачу.") : null;
      const result = saveEvent(state, { equipmentId: equipment.id, date: values.date, kind: operation.kind, title: operation.name,
        note: values.note.trim(), reading: values.reading, operationId: id, result: values.result }, { checked });
      if (result.warning) return result;
      const source = { type: "inspection", id: result.event.id };
      if (follow === "repair") openRepair(state, equipment.id, followDescription, { source });
      if (follow === "observation") {
        const observation = saveEvent(state, { equipmentId: equipment.id, date: result.event.date, kind: "observation",
          title: summary(followDescription), note: followDescription, reading: null }).event;
        openObservation(state, observation, source);
      }
      return finish(undefined, follow ? "Инспекция и связанная задача записаны" : inspection ? "Инспекция записана" : "Обслуживание записано");
    },
  };
}

function observationForm(state, id) {
  return {
    title: "Добавить наблюдение", subtitle: equipmentAt(state, id)?.name,
    html: chooseEquipment(state, id) + field("Описание симптома", area("note", "", true)) +
      pair(field("Дата", formDate(state)), '<div data-meter></div>'),
    setup(form) {
      onEquipment(form, selected => { form.querySelector("[data-meter]").innerHTML = readingField(state, equipmentAt(state, selected)); });
    },
    submit(values, checked) {
      const equipment = equipmentFrom(state, values.equipmentId, true);
      const note = required(values.note, "Опишите симптом.");
      const result = saveEvent(state, { equipmentId: equipment.id, date: values.date, kind: "observation",
        title: summary(note), note, reading: values.reading }, { checked });
      if (result.warning) return result;
      const observation = openObservation(state, result.event);
      return finish(`work/observation/${observation.id}`, "Наблюдение добавлено");
    },
  };
}

function observationAction(state, command, id) {
  const observation = state.observations.find(item => item.id === id);
  const subtitle = eventAt(state, observation.eventId).title;
  if (command === "observation-entry") {
    return { title: "Дополнить наблюдение", subtitle,
      html: field("Дата", formDate(state)) + field("Дополнение", area("note", "", true)),
      submit(values) {
        const date = validateDate(values.date, state.today);
        if (date < eventAt(state, observation.eventId).date) throw new Error("Дополнение не может быть раньше наблюдения.");
        observation.entries.push({ id: `entry-${++state.seq}`, date, text: required(values.note, "Введите дополнение.") });
        return finish(undefined, "Дополнение записано");
      },
    };
  }
  if (command === "observation-repair") {
    return { title: "Создать ремонт", subtitle, html: plannedRepairFields(), button: "Создать ремонт",
      submit(values) {
        equipmentFrom(state, observation.equipmentId, true);
        if (observation.state !== "open") throw new Error("Наблюдение уже закрыто.");
        const repair = openRepair(state, observation.equipmentId, values.title,
          { source: { type: "observation", id }, note: values.note });
        return finish(`work/repair/${repair.id}`, "Ремонт создан");
      },
    };
  }
  return { title: "Закрыть без ремонта?", subtitle, html: field("Комментарий (необязательно)", area("note")), button: "Закрыть",
    submit(values) {
      observation.state = "closed";
      observation.closedDate = state.today;
      observation.closure = values.note.trim();
      return finish(undefined, "Наблюдение закрыто");
    },
  };
}

function observationEntryChange(state, command, identifiers) {
  const [id, entryId] = identifiers.split(":");
  const observation = state.observations.find(item => item.id === id);
  const entry = observation.entries.find(item => item.id === entryId);
  const subtitle = eventAt(state, observation.eventId).title;
  if (command === "observation-entry-delete") {
    return { title: "Удалить дополнение?", subtitle, button: "Удалить", danger: true, html: paragraph(entry.text),
      submit() {
        observation.entries = observation.entries.filter(item => item.id !== entryId);
        return finish(undefined, "Дополнение удалено");
      },
    };
  }
  return { title: "Исправить дополнение", subtitle,
    html: field("Дата", formDate(state, "date", entry.date)) + field("Дополнение", area("note", entry.text, true)),
    submit(values) {
      const date = validateDate(values.date, state.today);
      if (date < eventAt(state, observation.eventId).date) throw new Error("Дополнение не может быть раньше наблюдения.");
      const text = required(values.note, "Введите дополнение.");
      Object.assign(entry, { date, text });
      return finish(undefined, "Дополнение исправлено");
    },
  };
}

const availableService = (state, id) => state.operations.filter(op => op.equipmentId === id &&
  op.kind === "service" && !op.archived && operationDue(state, op).status !== "done");

function plannedRepairFields(task) {
  return field("Что нужно сделать", area("title", task?.title, true)) +
    field("Комментарий (необязательно)", area("note", task?.note));
}

function repairPlanForm(state, equipmentId, taskId) {
  const task = state.repairs.find(item => item.id === taskId);
  const equipment = equipmentAt(state, task?.equipmentId || equipmentId);
  return { title: task ? "Редактировать ремонт" : "Создать ожидающий ремонт", subtitle: equipment?.name,
    html: (task ? "" : chooseEquipment(state, equipment?.id)) + plannedRepairFields(task),
    submit(values) {
      const selected = equipmentFrom(state, task?.equipmentId || values.equipmentId, true);
      if (taskId) {
        editPendingRepair(state, taskId, values);
        return finish(undefined, "Ремонт обновлён");
      }
      const repair = openRepair(state, selected.id, values.title, { note: values.note });
      return finish(`work/repair/${repair.id}`, "Ремонт запланирован");
    },
  };
}

function repairForm(state, command, id) {
  const task = command === "repair-complete" ? state.repairs.find(item => item.id === id) : null;
  const equipment = equipmentAt(state, task?.equipmentId || id);
  const heading = task ? "Завершить ремонт" : "Записать выполненный ремонт";
  const noteLabel = task ? "Комментарий (необязательно)" : "Описание выполненной работы";
  const html = chooseEquipment(state, equipment?.id, !task) +
    field(noteLabel, area("note", task?.note, !task)) +
    pair(field("Дата ремонта", formDate(state)), '<div data-meter></div>') + '<div data-service></div>';
  return {
    title: heading, subtitle: task?.title || equipment?.name, html,
    setup(form) {
      onEquipment(form, selected => {
        form.querySelector("[data-meter]").innerHTML = readingField(state, equipmentAt(state, selected));
        const options = availableService(state, selected);
        form.querySelector("[data-service]").innerHTML = options.length ?
          field("Подтвердить обслуживание (необязательно)", select("operationId", [["", "Без связи с ТО"],
            ...options.map(op => [op.id, op.name])], "")) : "";
      });
    },
    submit(values, checked) {
      const selected = equipmentFrom(state, values.equipmentId, Boolean(task));
      const note = task ? (values.note || "").trim() : required(values.note, "Опишите работу.");
      const operationId = values.operationId || null;
      if (operationId && !availableService(state, selected.id).some(op => op.id === operationId)) {
        throw new Error("Выберите доступную операцию обслуживания этой техники.");
      }
      const result = saveEvent(state, { equipmentId: selected.id, date: values.date, kind: "repair",
        title: task?.title ?? summary(note), note, reading: values.reading, operationId }, { checked });
      if (result.warning) return result;
      if (task) task.eventId = result.event.id;
      else openRepair(state, selected.id, note, { eventId: result.event.id });
      return finish(`history/event/${result.event.id}`, "Ремонт записан");
    },
  };
}

function eventEdit(state, id) {
  const event = eventAt(state, id);
  const equipment = equipmentFrom(state, event.equipmentId);
  const hasText = event.kind !== "reading";
  const requiredNote = event.kind === "observation";
  const isRepair = event.kind === "repair";
  return { title: "Исправить запись", subtitle: event.title,
    html: pair(field("Дата", formDate(state, "date", event.date)), readingField(state, equipment, event.reading, !hasText)) +
      (event.kind === "inspection" ? field("Результат",
        select("result", [["passed", "Пройдена"], ["failed", "Не пройдена"]], event.result)) : "") +
      (isRepair ? field("Название ремонта", input("title", event.title, "required")) : "") +
      (hasText ? field(requiredNote ? "Описание" : "Комментарий (необязательно)", area("note", event.note, requiredNote)) : ""),
    submit(values, checked) {
      const note = requiredNote ? required(values.note, "Введите описание.") : (values.note || "").trim();
      const title = requiredNote ? summary(note) : isRepair ? required(values.title, "Введите название ремонта.") : event.title;
      const observation = state.observations.find(item => item.eventId === id);
      if (observation?.entries.some(entry => entry.date < values.date)) {
        throw new Error("Дата наблюдения должна быть не позже его дополнений.");
      }
      const result = saveEvent(state, { ...event, date: values.date, reading: values.reading, result: values.result,
        title, note }, { checked, id });
      return result.warning ? result : finish(undefined, "Запись исправлена");
    },
  };
}

function deletion(state, command, id) {
  const event = command === "event-delete" ? eventAt(state, id) : null;
  const repair = command === "repair-delete" ? state.repairs.find(item => item.id === id) : state.repairs.find(item => Boolean(event && item.eventId === id));
  const observation = event && state.observations.find(item => item.eventId === id);
  const subject = event || repair;
  const origin = repair?.source?.type === "observation" && state.observations.some(item => item.id === repair.source.id);
  const consequences = [];
  if (event?.operationId) consequences.push("Связанный регламент будет пересчитан.");
  if (event?.kind === "inspection" || observation) consequences.push("Связанные самостоятельные записи сохранятся. Ссылка на этот источник исчезнет.");
  if (observation?.entries.length) consequences.push("Дополнения к наблюдению будут удалены вместе с ним.");
  if (event?.reading != null) consequences.push("Показание этой записи будет удалено.");
  return { title: "Удалить запись?", subtitle: subject.title, button: "Удалить", danger: true,
    html: (consequences.length ? paragraph(consequences.join(" ")) : "") +
      (origin ? `<fieldset><legend>Что сделать с исходным наблюдением?</legend>${radio("reopen", [
        ["yes", "Вернуть в открытые"], ["no", "Оставить закрытым"],
      ], "yes")}</fieldset>` : ""),
    submit(values) {
      if (event) removeEvent(state, id, values.reopen !== "no");
      else removeRepair(state, id, values.reopen !== "no");
      return finish(event ? `history/all/${subject.equipmentId}` : `work/all/${subject.equipmentId}`, "Запись удалена");
    },
  };
}

function unlinkService(state, id) {
  const event = eventAt(state, id);
  return { title: "Снять подтверждение ТО?", subtitle: event.title, button: "Снять подтверждение",
    html: paragraph("Ремонт и его показание сохранятся. Связанный регламент будет пересчитан."),
    submit() { event.operationId = null; return finish(undefined, "Подтверждение снято"); },
  };
}

function demoSettings(state) {
  const todayButton = state.testDate
    ? '<button class="button" type="button" data-use-today>Вернуться к текущей дате</button>' : "";
  const changeDate = date => {
    state.testDate = date;
    return finish(undefined, date ? "Тестовая дата установлена" : "Восстановлена текущая дата");
  };
  return { title: "Настройки прототипа", button: "Применить дату",
    html: paragraph(`Дата прототипа — ${dateLabel(state.today, true)}`) +
      field("Тестовая дата", formDate(state, "testDate", state.testDate ?? "", true),
        "Тестовая дата влияет на расчёт сроков и подставляется при создании записей.") +
      `<div class="actions">${todayButton}${action("Сбросить демоданные", "demo-reset")}</div>`,
    setup(form, complete) {
      form.querySelector("[data-use-today]")?.addEventListener("click", () => complete(changeDate(null)));
    },
    submit(values) {
      return changeDate(validateDate(values.testDate, state.today, { future: true }));
    },
  };
}

function demoReset(state) {
  return { title: "Сбросить демоданные?", button: "Сбросить", danger: true,
    html: paragraph("Все изменения демоданных в этом браузере будут удалены. Восстановятся исходный набор и текущая дата."),
    submit() {
      Object.assign(state, makeDemo());
      return { route: "home", message: "Демоданные сброшены", reset: true };
    },
  };
}

function formConfig(state, command, id) {
  switch (command) {
    case "demo-settings": return demoSettings(state);
    case "demo-reset": return demoReset(state);
    case "equipment-form": return equipmentForm(state, id);
    case "equipment-archive": return equipmentArchive(state, id);
    case "reference-form": return referenceForm(state, id);
    case "reading-form": return readingForm(state, id);
    case "operation-form": return operationForm(state, id);
    case "operation-edit": return operationForm(state, "", id);
    case "operation-archive": return operationArchive(state, id);
    case "perform": return performForm(state, id);
    case "observation-form": return observationForm(state, id);
    case "observation-entry":
    case "observation-close":
    case "observation-repair": return observationAction(state, command, id);
    case "observation-entry-edit":
    case "observation-entry-delete": return observationEntryChange(state, command, id);
    case "repair-plan": return repairPlanForm(state, id);
    case "repair-edit": return repairPlanForm(state, "", id);
    case "repair-form":
    case "repair-complete": return repairForm(state, command, id);
    case "repair-delete":
    case "event-delete": return deletion(state, command, id);
    case "event-edit": return eventEdit(state, id);
    case "unlink-service": return unlinkService(state, id);
    default: throw new Error("Действие недоступно.");
  }
}

export function openDialog(state, dialog, command, id, onSave) {
  const config = formConfig(state, command, id);
  const buttonTitle = config.button || "Сохранить";
  dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">${esc(config.title)}</h2>
    ${config.subtitle ? `<p class="dialog-subtitle">${esc(config.subtitle)}</p>` : ""}</div>
    <button class="icon-button" type="button" data-dismiss aria-label="Закрыть форму">${icon("close")}</button></div>
    <form class="dialog-form"><div class="dialog-fields">${config.html}</div>
      <p class="feedback" role="alert" hidden></p>
      <div class="dialog-actions"><button class="button" type="button" data-dismiss>Отмена</button>
      <button class="button ${config.danger ? "danger" : "primary"}" type="submit">${esc(buttonTitle)}</button></div></form>`;
  const form = dialog.querySelector("form");
  const feedback = form.querySelector(".feedback");
  const submitButton = form.querySelector('[type="submit"]');
  let awaiting = null;
  const complete = result => {
    dialog.close();
    onSave(result);
  };
  for (const button of dialog.querySelectorAll("[data-dismiss]")) button.addEventListener("click", () => dialog.close());
  config.setup?.(form, complete);
  form.addEventListener("input", () => {
    awaiting = null;
    submitButton.textContent = buttonTitle;
    feedback.hidden = true;
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    const signature = JSON.stringify(values);
    try {
      const result = config.submit(values, signature === awaiting);
      if (result.warning) {
        awaiting = signature;
        feedback.textContent = result.warning;
        feedback.className = "feedback warning";
        feedback.hidden = false;
        submitButton.textContent = "Подтвердить показание";
      } else {
        complete(result);
      }
    } catch (error) {
      awaiting = null;
      feedback.className = "feedback";
      feedback.textContent = error.message;
      feedback.hidden = false;
      submitButton.textContent = buttonTitle;
    }
  });
  dialog.showModal();
  const firstField = form.querySelector('input:not([type="hidden"]):enabled, select:enabled, textarea:enabled');
  (firstField || (command === "demo-reset" ? form.querySelector("[data-dismiss]") : submitButton)).focus();
}
