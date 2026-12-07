import { makeDemo, summerEquipment } from "./demo.mjs";
import { localDate, validateDate } from "./model.mjs";

export const STORAGE_KEY = "servicelog.prototype.state";
const FORMAT_VERSION = 2;
const collections = ["equipment", "operations", "events", "observations", "repairs"];

export function loadDemo(storage, today = localDate()) {
  let raw = null;
  const initial = message => ({ state: makeDemo(today), raw, message });
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return initial("Хранилище браузера недоступно. Изменения действуют до закрытия или обновления вкладки.");
  }
  if (raw === null) return initial();

  try {
    const { version, data } = JSON.parse(raw);
    if (version !== 1 && version !== FORMAT_VERSION) {
      return initial("Формат сохранённых демоданных несовместим с этой версией. Открыт исходный набор.");
    }
    if (!data || !Number.isSafeInteger(data.seq) || data.seq < 0 ||
        !collections.every(key => Array.isArray(data[key]) && data[key].every(item => typeof item?.id === "string"))) {
      throw new Error("Повреждённые демоданные");
    }
    if (data.testDate !== null) validateDate(data.testDate, today, { future: true });
    if (version === 1) {
      const equipmentIds = new Set(data.equipment.map(item => item.id));
      data.equipment.push(...summerEquipment().filter(item => !equipmentIds.has(item.id)));
      for (const repair of data.repairs) repair.note ??= "";
    }
    return { state: { ...data, today: data.testDate ?? today }, raw };
  } catch {
    return initial("Сохранённые демоданные не удалось прочитать. Открыт исходный набор.");
  }
}

export function saveDemo(storage, state, previous, { reset = false } = {}) {
  try {
    if (storage.getItem(STORAGE_KEY) !== previous) return { conflict: true };
    if (reset) {
      storage.removeItem(STORAGE_KEY);
      return { raw: null };
    }
    const { today, ...data } = state;
    const raw = JSON.stringify({ version: FORMAT_VERSION, data });
    storage.setItem(STORAGE_KEY, raw);
    return { raw };
  } catch {
    return { unavailable: true };
  }
}
