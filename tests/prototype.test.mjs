import test from "node:test";
import assert from "node:assert/strict";
import { makeDemo as buildDemo } from "../prototype/demo.mjs";
import { STORAGE_KEY, loadDemo, saveDemo } from "../prototype/demo-storage.mjs";
import { addCalendar, activeOperations, editPendingRepair, latestReading, localDate, openRepair, operationDue, readingWarning, removeEvent, removeRepair,
  saveEquipment, saveEvent, saveOperation, seasonYear, seasonalDay, validateDate, whole } from "../prototype/model.mjs";

const makeDemo = () => buildDemo("2026-12-05");
const op = (state, id) => state.operations.find(item => item.id === id);
const record = (state, fields) => saveEvent(state, {
  equipmentId: "xtrail", date: state.today, kind: "reading", title: "Показание", note: "", ...fields,
}).event;

test("demo covers every deadline state and excludes archived equipment from active work", () => {
  const state = makeDemo();
  assert.deepEqual(new Set(activeOperations(state).map(item => item.due.status)),
    new Set(["due", "soon", "unknown", "ok", "done"]));
  assert.equal(latestReading(state, "xtrail").reading, 38_420);
  assert.equal(latestReading(state, "huter"), null);
});

test("calendar dates clamp at the end of the month and seasonal ties use the later year", () => {
  assert.equal(addCalendar("2027-01-31", 1, "months"), "2027-02-28");
  assert.equal(addCalendar("2028-01-31", 1, "months"), "2028-02-29");
  assert.equal(addCalendar("2028-02-29", 1, "years"), "2029-02-28");
  assert.equal(seasonalDay(2029, { month: 2, day: 29 }), "2029-02-28");
  assert.equal(seasonYear("2028-07-02", { month: 1, day: 1 }), 2029);
});

test("80 percent, 14 days and red at equality for recurring deadlines", () => {
  const state = makeDemo();
  const calendar = op(state, "brakes");
  assert.equal(operationDue(state, calendar, "2026-11-28").status, "ok");
  assert.equal(operationDue(state, calendar, "2026-11-29").status, "soon");
  assert.equal(operationDue(state, calendar, "2026-12-13").status, "due");
  assert.equal(operationDue(state, op(state, "gear-oil")).status, "soon");
  assert.equal(operationDue(state, op(state, "plug")).status, "unknown");
  const knownTarget = { ...op(state, "air-filter"), basis: { type: "deadline", reading: 40_000, since: state.today } };
  assert.equal(operationDue(state, knownTarget).status, "unknown");
  record(state, { reading: "40000" });
  assert.equal(operationDue(state, knownTarget).status, "due");
});

test("one-off deadlines warn at 500 km or 10 hours without a starting reading", () => {
  const state = makeDemo();
  const distance = op(state, "alignment");
  for (const [reading, expected] of [["39499", "ok"], ["39500", "soon"], ["40000", "due"]]) {
    record(state, { reading });
    assert.equal(operationDue(state, distance).status, expected, reading);
  }

  const hours = { ...distance, equipmentId: "seapro", schedule: { type: "once-meter", target: 136 } };
  assert.equal(operationDue(state, hours).status, "ok");
  record(state, { equipmentId: "seapro", reading: "126" });
  assert.equal(operationDue(state, hours).status, "soon");
  record(state, { equipmentId: "seapro", reading: "136" });
  assert.equal(operationDue(state, hours).status, "due");

  const empty = makeDemo();
  empty.events = empty.events.filter(event => event.equipmentId !== "seapro");
  assert.equal(operationDue(empty, hours).status, "unknown");
});

test("an assigned first deadline requires the targets for its schedule", () => {
  const state = makeDemo();
  const fields = { equipmentId: "xtrail", kind: "inspection", name: "Проверка", notes: "",
    basis: "deadline", basisDate: "", basisReading: "", calendarAmount: "6", calendarUnit: "months", interval: "10000" };
  assert.throws(() => saveOperation(state, { ...fields, schedule: "calendar" }), /дату/);
  assert.throws(() => saveOperation(state, { ...fields, schedule: "seasonal", day: "5", month: "12" }), /дату/);
  assert.throws(() => saveOperation(state, { ...fields, schedule: "meter" }), /Целевое показание/);
  assert.throws(() => saveOperation(state, { ...fields, schedule: "combined", basisDate: "2027-01-05" }), /Целевое показание/);
  const calendar = saveOperation(state, { ...fields, schedule: "calendar", basisDate: "2027-01-05" });
  assert.equal(calendar.basis.reading, null);
  const meter = saveOperation(state, { ...fields, schedule: "meter", basisReading: "40000" });
  assert.deepEqual(meter.basis, { type: "deadline", date: null, reading: 40_000, since: state.today });
  const past = saveOperation(state, { ...fields, schedule: "combined", basis: "last" });
  assert.deepEqual(past.basis, { type: "last", date: null, reading: null, since: null });
  const combined = saveOperation(state, { ...fields, schedule: "combined", basisDate: "2027-01-05", basisReading: "40000" });
  assert.deepEqual(combined.basis, { type: "deadline", date: "2027-01-05", reading: 40_000, since: state.today });
});

test("missing completion reading retains the fact and starts only the calendar interval", () => {
  const state = makeDemo();
  const operation = op(state, "oil");
  record(state, { kind: "service", operationId: operation.id, reading: null });
  const { status, conditions } = operationDue(state, operation);
  assert.equal(status, "unknown");
  assert.deepEqual(conditions.map(x => [x.axis, x.target]), [["calendar", "2027-12-05"], ["counter", null]]);
});

test("an older historical completion leaves a manually entered first deadline intact", () => {
  const state = makeDemo();
  const operation = op(state, "chain");
  record(state, { equipmentId: "huter", date: "2026-09-10", kind: "service", operationId: operation.id, reading: null });
  assert.equal(operationDue(state, operation).conditions[0].target, "2027-02-20");
  record(state, { equipmentId: "huter", date: "2026-12-01", kind: "service", operationId: operation.id, reading: null });
  assert.equal(operationDue(state, operation).conditions[0].target, "2027-03-01");
});

test("the latest day's maximum reading and the last inserted completion are distinct", () => {
  const state = makeDemo();
  record(state, { reading: "39000", kind: "service", operationId: "oil" });
  record(state, { reading: "38500", kind: "service", operationId: "oil" });
  assert.equal(latestReading(state, "xtrail").reading, 39_000);
  assert.equal(operationDue(state, op(state, "oil")).conditions[1].target, 48_500);
  assert.throws(() => readingWarning(state, "xtrail", "2026-12-04", 38_501), /противоречит/);
  assert.throws(() => readingWarning(state, "xtrail", "2026-12-04", 38_419), /противоречит/);
});

test("reading boundaries are strict and future dates apply only to planning", () => {
  const state = makeDemo();
  assert.equal(readingWarning(state, "xtrail", state.today, 48_420), "");
  assert.match(readingWarning(state, "xtrail", state.today, 48_421), /10/);
  assert.equal(readingWarning(state, "seapro", state.today, 625), "");
  assert.match(readingWarning(state, "seapro", state.today, 626), /500/);
  assert.equal(whole("0"), 0);
  assert.equal(whole("", { optional: true }), null);
  assert.throws(() => whole("1.5"), /целое/);
  assert.throws(() => validateDate("2026-12-06", state.today), /позже/);
  assert.equal(validateDate("2026-12-06", state.today, { future: true }), "2026-12-06");
});

test("an equipment edit cannot add, replace or remove the chosen counter", () => {
  const state = makeDemo();
  const input = { name: "Техника", description: "", icon: "car", mode: "hours" };
  assert.equal(saveEquipment(state, input, "xtrail").mode, "km");
  assert.equal(saveEquipment(state, input, "huter").mode, "none");
  assert.equal(saveEquipment(state, { ...input, mode: "none" }, "seapro").mode, "hours");
});

test("deleting repairs and their sources retains independent facts", () => {
  const state = makeDemo();
  removeEvent(state, "brake-sound");
  assert.equal(state.repairs.find(item => item.id === "pads-repair").source, null);
  assert.ok(state.events.some(event => event.id === "pads-nov"));
  const restored = makeDemo();
  removeRepair(restored, "pads-repair", true);
  assert.equal(restored.observations.find(item => item.id === "brake-noise").state, "open");
  assert.ok(restored.events.some(event => event.id === "brake-sound"));
  const closed = makeDemo();
  removeRepair(closed, "pads-repair", false);
  assert.equal(closed.observations.find(item => item.id === "brake-noise").state, "closed");
});

test("a missed seasonal cycle is one overdue operation and deleting a one-off restores it", () => {
  const state = makeDemo();
  const seasonal = op(state, "belts");
  assert.equal(operationDue(state, seasonal).conditions[0].target, "2025-11-15");
  const first = record(state, { equipmentId: "huter", date: "2026-10-25", kind: "inspection",
    operationId: seasonal.id, reading: null, result: "failed" });
  record(state, { equipmentId: "huter", date: "2026-11-20", kind: "inspection",
    operationId: seasonal.id, reading: null, result: "passed" });
  assert.equal(operationDue(state, seasonal).conditions[0].target, "2027-11-15");
  removeEvent(state, first.id);
  assert.equal(operationDue(state, seasonal).conditions[0].target, "2027-11-15");
  const oneOff = op(state, "battery");
  assert.equal(operationDue(state, oneOff).status, "done");
  removeEvent(state, "battery-nov");
  assert.equal(operationDue(state, oneOff).status, "due");
});

function inMemoryStorage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

test("the browser snapshot restores the whole journal and derives the current date on load", () => {
  const storage = inMemoryStorage();
  const { state, raw } = loadDemo(storage, "2026-12-05");
  assert.equal(buildDemo().today, localDate());
  assert.equal(localDate(new Date(2027, 0, 1, 0, 30)), "2027-01-01");
  record(state, { reading: "39500" });
  state.equipment[0].reference = "Проверка справки";
  op(state, "alignment").name = "Новая проверка";
  state.observations[0].entries.push({ id: "entry-test", date: state.today, text: "Проверка дополнения" });
  state.repairs[0].title = "Проверка ремонта";
  const saved = saveDemo(storage, state, raw);
  assert.equal(Object.hasOwn(JSON.parse(saved.raw).data, "today"), false);
  assert.deepEqual(loadDemo(storage, "2026-12-06").state, { ...state, today: "2026-12-06" });
  assert.equal(operationDue(loadDemo(storage, "2026-12-06").state, op(state, "alignment")).status, "soon");
  state.testDate = "2027-01-02";
  const pinned = saveDemo(storage, state, saved.raw);
  assert.deepEqual(loadDemo(storage, "2026-12-07").state, { ...state, today: state.testDate });
  assert.deepEqual(saveDemo(storage, state, pinned.raw, { reset: true }), { raw: null });
  assert.deepEqual(loadDemo(storage, "2026-12-07").state, buildDemo("2026-12-07"));
});

test("an incompatible snapshot or a storage failure keeps the demo usable", () => {
  const storage = inMemoryStorage();
  for (const raw of ["{", '{"version":99}', '{"version":1,"data":{"seq":1}}']) {
    storage.setItem(STORAGE_KEY, raw);
    const restored = loadDemo(storage, "2026-12-05");
    assert.ok(restored.message);
    assert.deepEqual(restored.state, makeDemo());
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
  const blocked = {
    getItem() { throw new Error("storage blocked"); },
  };
  assert.ok(loadDemo(blocked, "2026-12-05").message);
  const full = {
    getItem: () => null,
    setItem() { throw new Error("storage full"); },
  };
  assert.deepEqual(saveDemo(full, makeDemo(), null), { unavailable: true });
});

test("an older tab snapshot cannot replace newer saved edits", () => {
  const storage = inMemoryStorage();
  const first = loadDemo(storage, "2026-12-05");
  const other = loadDemo(storage, "2026-12-05");
  first.state.equipment[0].name = "Имя в первой вкладке";
  saveDemo(storage, first.state, first.raw);
  assert.deepEqual(saveDemo(storage, other.state, other.raw), { conflict: true });
  assert.deepEqual(saveDemo(storage, other.state, other.raw, { reset: true }), { conflict: true });
  assert.equal(loadDemo(storage).state.equipment[0].name, first.state.equipment[0].name);
});

test("the first storage format migrates without rewriting saved names, dates or history", () => {
  const storage = inMemoryStorage();
  const original = makeDemo();
  original.equipment = original.equipment.filter(item => !["garden-tractor", "motorcycle"].includes(item.id));
  original.equipment[0].reference = "Своя справка";
  op(original, "oil").name = "Моё название";
  original.events.find(item => item.id === "oil-june").title = "Старое название в истории";
  original.testDate = "2026-12-13";
  for (const repair of original.repairs) delete repair.note;
  const { today, ...data } = original;
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, data }));

  const { state, raw, message } = loadDemo(storage, today);
  assert.equal(message, undefined);
  assert.deepEqual(state.equipment.slice(0, original.equipment.length), original.equipment);
  assert.deepEqual(state.equipment.slice(-2).map(item => [item.icon, item.mode]), [["tractor", "hours"], ["motorcycle", "km"]]);
  assert.deepEqual(state.operations, original.operations);
  assert.deepEqual(state.events, original.events);
  assert.deepEqual(state.repairs, original.repairs.map(item => ({ ...item, note: "" })));
  assert.equal(state.today, original.testDate);
  const saved = saveDemo(storage, state, raw);
  assert.equal(JSON.parse(saved.raw).version, 2);
  assert.deepEqual(loadDemo(storage, today).state, state);
});

test("editing a pending repair changes its description without disturbing the linked observation", () => {
  const state = makeDemo();
  const source = { type: "observation", id: "bumper" };
  const repair = openRepair(state, "xtrail", " Проверить крепление ", { source, note: " Снять накладку " });
  assert.equal(repair.title, "Проверить крепление");
  assert.equal(repair.note, "Снять накладку");
  const before = { ...repair };
  assert.throws(() => editPendingRepair(state, repair.id, { title: " ", note: "Другой текст" }));
  assert.deepEqual(repair, before);
  editPendingRepair(state, repair.id, { title: "Закрепить накладку", note: "Сначала проверить клипсы" });
  assert.deepEqual(repair, { ...before, title: "Закрепить накладку", note: "Сначала проверить клипсы" });
  assert.equal(state.observations.find(item => item.id === source.id).state, "repair");
  assert.throws(() => editPendingRepair(state, "pads-repair", { title: "Другое название" }), /ожидающий ремонт/);
});
