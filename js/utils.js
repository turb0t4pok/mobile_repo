const TZ = "Europe/Minsk";

const dateFormatter = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "numeric", month: "long" });
const shortFormatter = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const timeFormatter = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const fullFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: TZ, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
});
const moneyFormatter = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatPrice(value, currency = true) {
  if (value === null || value === undefined || value === "") return currency ? "— BYN" : "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return currency ? "— BYN" : "—";
  return `${moneyFormatter.format(number)}${currency ? " BYN" : ""}`;
}

export function formatDate(value) {
  const date = toDate(value);
  return date ? dateFormatter.format(date) : "—";
}

export function formatDateShort(value) {
  const date = toDate(value);
  return date ? shortFormatter.format(date).replace(".", "") : "—";
}

export function formatTime(value) {
  const date = toDate(value);
  return date ? timeFormatter.format(date) : "—";
}

export function formatDateTime(value) {
  const date = toDate(value);
  return date ? fullFormatter.format(date) : "—";
}

export function formatDuration(from, to) {
  const start = toDate(from);
  const end = toDate(to);
  if (!start || !end) return "—";
  const minutes = Math.max(0, Math.round((end - start) / 60000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} мин`;
  return `${hours} ч${rest ? ` ${rest} мин` : ""}`;
}

export function dateKey(value) {
  const date = toDate(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function todayKey() {
  return dateKey(new Date());
}

export function addDaysKey(days, from = new Date()) {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function isPast(value) {
  const date = toDate(value);
  return date ? date.getTime() < Date.now() - 60 * 1000 : false;
}

export function plural(count, one, few, many) {
  const value = Math.abs(Number(count));
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

export function statusLabel(status) {
  const map = {
    active: "Действителен", valid: "Действителен", used: "Использован",
    refunded: "Возвращён", cancelled: "Отменён", canceled: "Отменён",
    scheduled: "По расписанию", delayed: "Задержан", departed: "Отправлен",
    pending: "Ожидает оплаты", paid: "Оплачен", succeeded: "Оплачен"
  };
  return map[String(status).toLowerCase()] ?? status ?? "Неизвестно";
}

export function statusTone(status) {
  const key = String(status).toLowerCase();
  if (["active", "valid", "paid", "succeeded", "scheduled"].includes(key)) return "success";
  if (["used", "refunded", "cancelled", "canceled"].includes(key)) return "muted";
  if (["delayed", "pending"].includes(key)) return "warning";
  return "info";
}

export function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

export function normalizeCity(value = "") {
  return value.trim().toLowerCase().replace(/ё/g, "е").replace(/і/g, "и").replace(/ў/g, "у");
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function validateEmail(value = "") {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function validateSearch({ from, to, date, passengers }) {
  const errors = {};
  if (!from?.trim()) errors.from = "Укажите город";
  if (!to?.trim()) errors.to = "Укажите город";
  if (from && to && normalizeCity(from) === normalizeCity(to)) errors.to = "Города должны отличаться";
  if (date && date < todayKey()) errors.date = "Дата в прошлом";
  if (passengers && (Number(passengers) < 1 || Number(passengers) > 4)) errors.passengers = "1–4 пассажира";
  return errors;
}

export function validateAuth({ name, email }, mode = "login") {
  const errors = {};
  if (mode === "register" && (!name || name.trim().length < 2)) errors.name = "Укажите имя";
  if (!validateEmail(email || "")) errors.email = "Некорректный e-mail";
  return errors;
}

const KEYS = {
  auth: "kvitok.mobile.auth",
  theme: "kvitok.mobile.theme",
  booking: "kvitok.mobile.booking",
  chat: "kvitok.mobile.chat",
  localTickets: "kvitok.mobile.localTickets",
  aiConfig: "kvitok.mobile.aiConfig",
  cache: (name) => `kvitok.mobile.cache.${name}`
};

export function readStorage(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

export function cacheGet(name) {
  return readStorage(KEYS.cache(name), null);
}

export function cacheSet(name, data) {
  const value = { data, savedAt: new Date().toISOString() };
  writeStorage(KEYS.cache(name), value);
  return value;
}

export { KEYS };
