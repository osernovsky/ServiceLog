import test from "node:test";
import assert from "node:assert/strict";
import { makeDemo } from "../prototype/demo.mjs";
import { addCalendar, activeOperations, latestReading, operationDue, readingWarning, removeEvent, removeRepair,
  saveEquipment, saveEvent, seasonYear, seasonalDay, validateDate, whole } from "../prototype/model.mjs";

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

test("80 percent, 14 days and red at equality; unknown basis preserves a known counter limit", () => {
  const state = makeDemo();
  const calendar = op(state, "brakes");
  assert.equal(operationDue(state, calendar, "2026-11-28").status, "ok");
  assert.equal(operationDue(state, calendar, "2026-11-29").status, "soon");
  assert.equal(operationDue(state, calendar, "2026-12-13").status, "due");
  assert.equal(operationDue(state, op(state, "gear-oil")).status, "soon");
  assert.equal(operationDue(state, op(state, "plug")).status, "unknown");
  assert.equal(operationDue(state, op(state, "alignment")).status, "unknown");
  record(state, { reading: "40000" });
  assert.equal(operationDue(state, op(state, "alignment")).status, "due");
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
