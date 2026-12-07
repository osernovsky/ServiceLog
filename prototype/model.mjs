export const MODES = { km: "Пробег", hours: "Моточасы", none: "Без счётчика" };
export const UNITS = { km: "км", hours: "м·ч" };
export const KINDS = { service: "Обслуживание", inspection: "Инспекция" };
export const STATUS = {
  due: "Срок наступил",
  soon: "Срок приближается",
  unknown: "Недостаточно данных",
  ok: "Срок не подошёл",
  done: "Выполнена",
};

const DAY = 86_400_000;
const statusOrder = ["due", "soon", "unknown", "ok"];
const onceWarning = { km: 500, hours: 10 };

export function localDate(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dayNumber(iso) {
  return Date.parse(iso + "T00:00:00Z") / DAY;
}

function isoDay(year, month, day) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1, Math.min(day, last))).toISOString().slice(0, 10);
}

export function addCalendar(iso, amount, unit = "days") {
  if (unit === "days") return new Date((dayNumber(iso) + amount) * DAY).toISOString().slice(0, 10);
  const [year, month, day] = iso.split("-").map(Number);
  return isoDay(year, month + (unit === "years" ? amount * 12 : amount), day);
}

export function seasonalDay(year, schedule) {
  return isoDay(year, schedule.month, schedule.day);
}

export function seasonYear(iso, schedule) {
  const year = Number(iso.slice(0, 4));
  const date = dayNumber(iso);
  return [year - 1, year, year + 1].reduce((best, candidate) => {
    const distance = Math.abs(date - dayNumber(seasonalDay(candidate, schedule)));
    const bestDistance = Math.abs(date - dayNumber(seasonalDay(best, schedule)));
    return distance <= bestDistance ? candidate : best;
  });
}

export function whole(value, { min = 0, optional = false, label = "Показание" } = {}) {
  if ((value == null || value === "") && optional) return null;
  const number = Number(value);
  if (value == null || !/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < min) {
    throw new Error(min ? `${label}: введите положительное целое число.` : `${label}: введите целое число от нуля.`);
  }
  return number;
}

export function validateDate(iso, today, { future = false, optional = false } = {}) {
  if (!iso && optional) return null;
  const date = dayNumber(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "") || !Number.isFinite(date) ||
      new Date(date * DAY).toISOString().slice(0, 10) !== iso) {
    throw new Error("Укажите действительную дату.");
  }
  if (!future && iso > today) throw new Error("Дата фактической записи не может быть позже текущего дня.");
  return iso;
}

export function recent(a, b) {
  return b.date.localeCompare(a.date) || b.seq - a.seq;
}

export function latestReading(state, equipmentId) {
  let latest = null;
  for (const event of state.events) {
    if (event.equipmentId !== equipmentId || event.reading == null) continue;
    if (!latest || event.date > latest.date || (event.date === latest.date && event.reading > latest.reading)) {
      latest = event;
    }
  }
  return latest;
}

export function readingWarning(state, equipmentId, date, value, exceptId) {
  if (value == null) return "";
  const equipment = state.equipment.find(item => item.id === equipmentId);
  if (!equipment || equipment.mode === "none") throw new Error("У этой техники нет счётчика.");
  const threshold = equipment.mode === "km" ? 10_000 : 500;
  let previous = null;
  for (const event of state.events) {
    if (event.id === exceptId || event.equipmentId !== equipmentId || event.reading == null) continue;
    if ((event.date < date && event.reading > value) || (event.date > date && event.reading < value)) {
      const observed = dateLabel(event.date);
      throw new Error(`Показание противоречит записи от ${observed} (${numberLabel(event.reading)} ${UNITS[equipment.mode]}). Проверьте обе записи.`);
    }
    if (event.date <= date && (!previous || event.date > previous.date ||
        (event.date === previous.date && event.reading > previous.reading))) previous = event;
  }
  if (previous && value - previous.reading > threshold) {
    return `Прирост больше ${numberLabel(threshold)} ${UNITS[equipment.mode]}. Подтвердите показание, если всё верно.`;
  }
  return "";
}

const numberFormat = new Intl.NumberFormat("ru");
const shortDate = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const numberLabel = value => numberFormat.format(value);
export const dateLabel = (iso, year = false) => (year ? fullDate : shortDate).format(dayNumber(iso) * DAY);

function applicable(event, basis) {
  if (basis.type === "deadline") return !basis.since || event.date >= basis.since;
  return (!basis.date || event.date >= basis.date) &&
    (basis.reading == null || event.reading == null || event.reading >= basis.reading);
}

export function completions(state, operation) {
  return state.events.filter(event => event.operationId === operation.id).sort(recent);
}

function calendarCondition(target, today, start = null) {
  if (!target) return { axis: "calendar", target: null, status: "unknown", reason: "Не задана исходная дата" };
  const remaining = dayNumber(target) - dayNumber(today);
  const status = remaining <= 0 ? "due" : remaining <= 14 && (!start || today >= start) ? "soon" : "ok";
  return { axis: "calendar", target, status };
}

function counterCondition(target, base, current, warningDistance) {
  if (target == null) return { axis: "counter", target: null, status: "unknown", reason: "Неизвестно исходное показание" };
  if (current == null) return { axis: "counter", target, status: "unknown", reason: "Нет текущего показания" };
  if (current >= target) return { axis: "counter", target, status: "due" };
  if (warningDistance !== undefined) {
    return { axis: "counter", target, status: target - current <= warningDistance ? "soon" : "ok" };
  }
  if (base == null) return { axis: "counter", target, status: "unknown", reason: "Известен порог, начало отсчёта неизвестно" };
  return { axis: "counter", target, status: (current - base) / (target - base) >= 0.8 ? "soon" : "ok" };
}

export function operationDue(state, operation, today = state.today) {
  const { schedule, basis } = operation;
  const history = completions(state, operation).filter(event => applicable(event, basis));
  if (schedule.type.startsWith("once") && history.length) return { status: "done", conditions: [] };
  const latest = history[0];
  const current = latestReading(state, operation.equipmentId)?.reading;
  const conditions = [];

  if (schedule.type === "seasonal") {
    const years = history.map(event => seasonYear(event.date, schedule));
    if (basis.type === "last" && basis.date) years.push(seasonYear(basis.date, schedule));
    const firstYear = basis.date ? Number(basis.date.slice(0, 4)) : -Infinity;
    const year = Number(today.slice(0, 4));
    const target = years.length ? seasonalDay(Math.max(firstYear, Math.max(...years) + 1), schedule)
      : basis.type === "deadline" && basis.date ? basis.date : seasonalDay(year, schedule);
    conditions.push(calendarCondition(target, today));
  } else if (schedule.type === "once-date") {
    conditions.push(calendarCondition(schedule.date, today));
  } else if (schedule.type === "once-meter") {
    const mode = state.equipment.find(item => item.id === operation.equipmentId)?.mode;
    conditions.push(counterCondition(schedule.target, null, current, onceWarning[mode]));
  } else {
    if (schedule.calendar) {
      const start = latest ? latest.date : basis.type === "last" ? basis.date : null;
      const target = start ? addCalendar(start, schedule.calendar.amount, schedule.calendar.unit)
        : !latest && basis.type === "deadline" ? basis.date : null;
      conditions.push(calendarCondition(target, today, start));
    }
    if (schedule.interval != null) {
      const base = latest ? latest.reading : basis.type === "last" ? basis.reading : null;
      const target = base != null ? base + schedule.interval : !latest && basis.type === "deadline" ? basis.reading : null;
      conditions.push(counterCondition(target, base, current));
    }
  }
  return { conditions, status: statusOrder.find(status => conditions.some(item => item.status === status)) || "unknown" };
}

export function activeOperations(state) {
  const active = new Set(state.equipment.filter(item => !item.archived).map(item => item.id));
  return state.operations.filter(op => !op.archived && active.has(op.equipmentId)).map(op => ({
    ...op, due: operationDue(state, op),
  })).sort((a, b) => {
    const rank = item => item.due.status === "done" ? statusOrder.length : statusOrder.indexOf(item.due.status);
    return rank(a) - rank(b);
  });
}

function nextId(state, prefix) {
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

function requiredText(value, label) {
  const text = value?.trim() || "";
  if (!text) throw new Error(`${label} — обязательное поле.`);
  return text;
}

export function saveEquipment(state, input, id) {
  const old = state.equipment.find(item => item.id === id);
  const mode = old?.mode ?? input.mode;
  if (!Object.hasOwn(MODES, mode)) throw new Error("Выберите режим учёта.");
  const values = { name: requiredText(input.name, "Название"), description: input.description.trim(), icon: input.icon };
  if (old) {
    Object.assign(old, values);
    return old;
  }
  const equipment = { id: nextId(state, "equipment"), ...values, mode, reference: "", archived: false };
  state.equipment.push(equipment);
  return equipment;
}

export function saveOperation(state, input, id) {
  const old = state.operations.find(item => item.id === id);
  const equipment = state.equipment.find(item => item.id === (old?.equipmentId ?? input.equipmentId));
  if (!equipment || equipment.archived) throw new Error("Сначала выберите активную технику.");
  const history = old ? completions(state, old) : [];
  const kind = history.length ? old.kind : input.kind;
  if (!Object.hasOwn(KINDS, kind)) throw new Error("Выберите вид операции.");
  const name = requiredText(input.name, "Название");
  const type = input.schedule;
  const schedule = { type };
  const basis = { type: input.basis === "deadline" ? "deadline" : "last", date: null, reading: null, since: null };
  if (["meter", "combined", "once-meter"].includes(type) && equipment.mode === "none") {
    throw new Error("У этой техники нет счётчика. Выберите календарный срок.");
  }
  if (type === "calendar" || type === "combined") {
    if (!["days", "months", "years"].includes(input.calendarUnit)) throw new Error("Укажите единицу календарного интервала.");
    schedule.calendar = { amount: whole(input.calendarAmount, { min: 1, label: "Календарный интервал" }), unit: input.calendarUnit };
    if (schedule.calendar.amount > ({ days: 365_000, months: 12_000, years: 1000 })[schedule.calendar.unit]) {
      throw new Error("Интервал выходит за границы календаря.");
    }
  }
  if (type === "meter" || type === "combined") schedule.interval = whole(input.interval, { min: 1, label: "Интервал счётчика" });
  if (type === "once-date") schedule.date = validateDate(input.targetDate, state.today, { future: true });
  if (type === "once-meter") {
    schedule.target = whole(input.target, { label: "Порог счётчика" });
    basis.type = "last";
  }
  if (type === "seasonal") {
    schedule.month = whole(input.month, { min: 1, label: "Месяц" });
    schedule.day = whole(input.day, { min: 1, label: "День" });
    if (schedule.month > 12 || schedule.day > new Date(Date.UTC(2028, schedule.month, 0)).getUTCDate()) {
      throw new Error("Укажите действительную ежегодную дату.");
    }
  }
  if (!type.startsWith("once")) {
    const usesDeadline = basis.type === "deadline";
    if (schedule.calendar || type === "seasonal" || schedule.interval != null && basis.type === "last") {
      basis.date = validateDate(input.basisDate, state.today, { future: usesDeadline, optional: !usesDeadline });
    }
    if (schedule.interval != null) basis.reading = whole(input.basisReading, { optional: !usesDeadline, label: usesDeadline ? "Целевое показание" : "Исходное показание" });
    if (usesDeadline) basis.since = old?.basis.since || state.today;
  }
  if (!schedule.calendar && schedule.interval == null && !["once-date", "once-meter", "seasonal"].includes(type)) {
    throw new Error("Выберите способ расчёта срока.");
  }
  const details = { name, kind, notes: input.notes.trim(), schedule, basis };
  if (old) {
    Object.assign(old, details);
    return old;
  }
  const operation = { id: nextId(state, "operation"), equipmentId: equipment.id, archived: false, ...details };
  state.operations.push(operation);
  return operation;
}

export function saveEvent(state, input, { id, checked = false } = {}) {
  const old = state.events.find(event => event.id === id);
  const equipmentId = old?.equipmentId ?? input.equipmentId;
  if (!state.equipment.some(item => item.id === equipmentId)) throw new Error("Выберите технику.");
  const date = validateDate(input.date, state.today);
  const reading = whole(input.reading, { optional: input.kind !== "reading" });
  const warning = readingWarning(state, equipmentId, date, reading, old?.id);
  if (warning && !checked) return { warning };
  const fields = { ...input, equipmentId, date, reading };
  const event = old ?? { id: nextId(state, "event"), seq: state.seq };
  Object.assign(event, fields);
  if (!old) state.events.push(event);
  return { event };
}

export function openObservation(state, event, source = null) {
  const observation = { id: nextId(state, "observation"), equipmentId: event.equipmentId, eventId: event.id,
    source, state: "open", entries: [], closure: "", closedDate: null };
  state.observations.push(observation);
  return observation;
}

export function openRepair(state, equipmentId, title, { source = null, eventId = null, note = "" } = {}) {
  const details = { title: requiredText(title, "Описание работы"), note: note.trim() };
  const repair = { id: nextId(state, "repair"), equipmentId, ...details, source, eventId, created: state.today };
  state.repairs.push(repair);
  if (source?.type === "observation") {
    const observation = state.observations.find(item => item.id === source.id);
    observation.state = "repair";
    observation.closedDate = state.today;
  }
  return repair;
}

export function editPendingRepair(state, id, { title, note = "" }) {
  const repair = state.repairs.find(item => item.id === id);
  if (!repair || repair.eventId) throw new Error("Редактировать можно только ожидающий ремонт.");
  const details = { title: requiredText(title, "Описание работы"), note: note.trim() };
  Object.assign(repair, details);
}

export function removeRepair(state, id, reopen) {
  const repair = state.repairs.find(item => item.id === id);
  if (!repair) return;
  if (repair.source?.type === "observation") {
    const observation = state.observations.find(item => item.id === repair.source.id);
    if (observation) {
      observation.state = reopen ? "open" : "closed";
      observation.closedDate = reopen ? null : state.today;
    }
  }
  state.repairs = state.repairs.filter(item => item.id !== id);
  state.events = state.events.filter(event => event.id !== repair.eventId);
}

export function removeEvent(state, id, reopen = true) {
  const event = state.events.find(item => item.id === id);
  if (!event) return;
  const observation = state.observations.find(item => item.eventId === id);
  const repair = state.repairs.find(item => item.eventId === id);
  if (repair) {
    removeRepair(state, repair.id, reopen);
    return;
  }
  if (observation) state.observations = state.observations.filter(item => item.id !== observation.id);
  for (const task of [...state.repairs, ...state.observations]) {
    if (task.source?.type === "inspection" && task.source.id === id ||
        observation && task.source?.type === "observation" && task.source.id === observation.id) task.source = null;
  }
  state.events = state.events.filter(item => item.id !== id);
}
