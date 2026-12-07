import { localDate } from "./model.mjs";

export function summerEquipment() {
  return [
    { id: "garden-tractor", name: "Садовый трактор", description: "Летняя техника", icon: "tractor", mode: "hours",
      archived: false, reference: "" },
    { id: "motorcycle", name: "Мотоцикл", description: "", icon: "motorcycle", mode: "km",
      archived: false, reference: "" },
  ];
}

export function makeDemo(today = localDate()) {
  const equipment = [
    { id: "xtrail", name: "Nissan X-Trail", description: "Бензиновый 2,5 л · 2020 г.", icon: "car", mode: "km", archived: false,
      reference: "Моторное масло: 5W-30.\nДавление в холодных шинах: 2,3 бар.\nМасляный фильтр: 15208-65F0A." },
    { id: "seapro", name: "SeaPro 2.5", description: "Подвесной лодочный мотор", icon: "boat", mode: "hours", archived: false,
      reference: "Свеча: NGK BPR6HS.\nПеред зимним хранением слить топливо из карбюратора." },
    { id: "huter", name: "Huter SGC 6000", description: "Снегоуборщик", icon: "snow", mode: "none", archived: false,
      reference: "Моторное масло: 5W-30.\nСвеча: F7RTC.\nСрезные болты хранить вместе с ключом." },
    { id: "stihl", name: "Stihl MS 180", description: "Бензопила", icon: "tool", mode: "none", archived: true,
      reference: "Цепь: 3/8″ P, 1,3 мм.\nСмесь 1:50." },
    ...summerEquipment(),
  ];

  const last = (date = null, reading = null) => ({ type: "last", date, reading, since: null });
  const deadline = (date, reading, since = "2026-10-01") => ({ type: "deadline", date, reading, since });
  const calendar = (amount, unit) => ({ amount, unit });
  const define = (id, equipmentId, name, kind, schedule, basis, notes = "") =>
    ({ id, equipmentId, name, kind, schedule, basis, notes, archived: false });
  const operations = [
    define("oil", "xtrail", "Замена моторного масла", "service",
      { type: "combined", interval: 10_000, calendar: calendar(12, "months") }, last(), "Масло и масляный фильтр."),
    define("belts", "huter", "Подготовка к зиме", "inspection",
      { type: "seasonal", month: 11, day: 15 }, last(), "Осмотреть ремень, привод шнека и срезные болты."),
    define("brakes", "xtrail", "Осмотр тормозов", "inspection",
      { type: "calendar", calendar: calendar(6, "months") }, last("2026-06-13")),
    define("gear-oil", "seapro", "Замена масла редуктора", "service",
      { type: "meter", interval: 100 }, last("2026-07-12", 45)),
    define("alignment", "xtrail", "Проверка развала-схождения", "inspection",
      { type: "once-meter", target: 40_000 }, last()),
    define("plug", "seapro", "Замена свечи зажигания", "service",
      { type: "combined", interval: 50, calendar: calendar(6, "months") }, last()),
    define("air-filter", "xtrail", "Замена воздушного фильтра", "service",
      { type: "meter", interval: 15_000 }, last("2026-06-17", 28_400)),
    define("pad-replacement", "xtrail", "Замена тормозных колодок", "service",
      { type: "meter", interval: 40_000 }, last()),
    define("chain", "huter", "Смазка привода шнека", "service",
      { type: "calendar", calendar: calendar(3, "months") }, deadline("2027-02-20", null)),
    define("battery", "xtrail", "Крепление аккумулятора", "service",
      { type: "once-date", date: "2026-11-21" }, last()),
  ];

  let seq = 0;
  const event = (id, equipmentId, date, kind, title, reading = null, note = "", extra = {}) =>
    ({ id, seq: ++seq, equipmentId, date, kind, title, reading, note, ...extra });
  const events = [
    event("winter-2024", "huter", "2024-11-15", "inspection", "Подготовка к зиме", null,
      "Привод и ремень исправны.", { operationId: "belts", result: "passed" }),
    event("oil-june", "xtrail", "2026-06-17", "service", "Замена моторного масла", 28_400,
      "Заменены масло и фильтр.", { operationId: "oil" }),
    event("plug-nov", "seapro", "2026-11-02", "service", "Замена свечи зажигания", null,
      "Показание при замене не записано.", { operationId: "plug" }),
    event("battery-nov", "xtrail", "2026-11-18", "service", "Крепление аккумулятора", 37_920,
      "Крепление подтянуто.", { operationId: "battery" }),
    event("brake-sound", "xtrail", "2026-11-20", "observation", "Скрип при торможении", 38_000,
      "Скрип слышен на малой скорости при первом торможении."),
    event("pads-nov", "xtrail", "2026-11-25", "repair", "Замена тормозных колодок", 38_200,
      "Заменены передние колодки, очищены направляющие.", { operationId: "pad-replacement" }),
    event("bumper-nov", "xtrail", "2026-11-28", "observation", "Зазор у переднего бампера", 38_350,
      "Справа зазор шире, чем слева. Проверить крепление при следующем осмотре."),
    event("motor-start", "seapro", "2026-11-29", "observation", "Затруднённый холодный запуск", 122,
      "Холодный двигатель запускается после нескольких попыток."),
    event("seapro-reading", "seapro", "2026-12-01", "reading", "Обновление показания", 125),
    event("xtrail-reading", "xtrail", "2026-12-02", "reading", "Обновление показания", 38_420),
    event("stihl-obs", "stihl", "2026-09-11", "observation", "Подтянуть цепь", null,
      "Цепь ослабла после работы."),
  ];
  const observations = [
    { id: "brake-noise", equipmentId: "xtrail", eventId: "brake-sound", state: "repair", source: null,
      entries: [], closure: "", closedDate: "2026-11-23" },
    { id: "bumper", equipmentId: "xtrail", eventId: "bumper-nov", state: "open", source: null,
      entries: [{ id: "log-bumper", date: "2026-12-02", text: "Крепление не люфтит. Проверить повторно после зимы." }], closure: "", closedDate: null },
    { id: "cold-start", equipmentId: "seapro", eventId: "motor-start", state: "open", source: null,
      entries: [{ id: "log-start", date: "2026-12-01", text: "На прогретом моторе повторного отказа нет." }], closure: "", closedDate: null },
    { id: "stihl-chain", equipmentId: "stihl", eventId: "stihl-obs", state: "open", source: null,
      entries: [], closure: "", closedDate: null },
  ];
  const repairs = [
    { id: "pads-repair", equipmentId: "xtrail", title: "Заменить передние колодки", note: "", eventId: "pads-nov",
      source: { type: "observation", id: "brake-noise" }, created: "2026-11-23" },
    { id: "huter-runner", equipmentId: "huter", title: "Заменить изношенные лыжи ковша", note: "Проверить крепёж обеих лыж.", eventId: null,
      source: null, created: "2026-12-03" },
  ];
  return { today, testDate: null, equipment, operations, events, observations, repairs, seq: 100 };
}
