import { normalizeCity } from "./utils.js";

export const CITY_CATALOG = [
  { name: "Мінск", aliases: ["минск", "мінск", "minsk"] },
  { name: "Віцебск", aliases: ["витебск", "віцебск", "vitebsk"] },
  { name: "Брэст", aliases: ["брест", "брэст", "brest"] },
  { name: "Гродна", aliases: ["гродно", "гродна", "grodno"] },
  { name: "Гомель", aliases: ["гомель", "gomel"] },
  { name: "Магілёў", aliases: ["могилев", "магілёў", "mogilev"] },
  { name: "Бабруйск", aliases: ["бобруйск", "бабруйск", "bobruisk"] },
  { name: "Орша", aliases: ["орша", "orsha"] },
  { name: "Маладзечна", aliases: ["молодечно", "маладзечна"] },
  { name: "Ліда", aliases: ["лида", "ліда", "lida"] }
];

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

const pad = (value) => String(value).padStart(2, "0");
const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const shift = (date, days) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

export function findCity(token = "") {
  const normalized = normalizeCity(token);
  if (!normalized) return "";
  const found = CITY_CATALOG.find((city) =>
    [city.name, ...city.aliases].some((alias) => {
      const value = normalizeCity(alias);
      return value === normalized || value.startsWith(normalized) || normalized.startsWith(value);
    })
  );
  return found ? found.name : "";
}

export function extractCities(text = "") {
  const result = [];
  const seen = new Set();
  const words = text.match(/[A-Za-zА-Яа-яЁёЎўІі-]{3,}/g) || [];
  for (const word of words) {
    const city = findCity(word.replace(/[.,!?;:]/g, ""));
    if (city && !seen.has(city)) {
      seen.add(city);
      result.push(city);
    }
  }
  return result;
}

export function extractDate(text, today = new Date()) {
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const lower = text.toLowerCase();
  if (lower.includes("послезавтра")) return isoDay(shift(today, 2));
  if (lower.includes("завтра")) return isoDay(shift(today, 1));
  if (lower.includes("сегодня")) return isoDay(today);
  const dayMonth = lower.match(/\b(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\b/);
  if (dayMonth) {
    const day = Number(dayMonth[1]);
    const month = MONTHS.indexOf(dayMonth[2]);
    let year = today.getFullYear();
    const candidate = new Date(year, month, day);
    if (candidate < new Date(today.getFullYear(), today.getMonth(), today.getDate())) year += 1;
    return isoDay(new Date(year, month, day));
  }
  return "";
}

export function extractMaxPrice(text = "") {
  const match = text.match(/(?:до|дешевле|максимум|не\s+дороже)\s*(\d+(?:[.,]\d+)?)\s*(?:byn|руб|бел)?/i);
  return match ? match[1].replace(",", ".") : "";
}

export function parseAssistantMessage(rawText, { today = new Date() } = {}) {
  const text = String(rawText || "").trim();
  const lower = text.toLowerCase().replace(/\s+/g, " ");
  if (!text) return { intent: "empty" };
  if (/^(привет|здравствуй|добрый|хай|hello|hi)\b/.test(lower)) return { intent: "greeting" };
  if (/(правила|условия|политик).*(возврат|возврата)|возврат.*(правила|условия|процент)/.test(lower)) return { intent: "refund-policy" };
  if (/(мои|список|покажи).*(билет|поездк)|(билет|поездк).*(мои|список)/.test(lower)) return { intent: "tickets" };

  const seats = lower.match(/(?:рейс|рейса|рейсу|рейсе|автобус)\s*№?\s*(\d+)/);
  if (seats && /(мест|схем|свобод|сиден)/.test(lower)) return { intent: "seats", tripId: Number(seats[1]) };

  if (/(верн|возврат|refund)/.test(lower) && /(\d+)/.test(lower)) {
    return { intent: "refund-quote", ticketId: Number(lower.match(/(\d+)/)[1]) };
  }
  if (/(помощь|умеешь|как\s+купить|что\s+ты|help)/.test(lower)) return { intent: "help" };

  const cities = extractCities(text);
  const price = extractMaxPrice(text);
  const date = extractDate(text, today);
  const hasSearchVerb = /(найд|поиск|покаж|рейс|билет|поехать|добер|съезд|куп)/.test(lower);

  if (cities.length >= 2 || (cities.length === 1 && hasSearchVerb)) {
    return cities.length >= 2
      ? { intent: "search", from: cities[0], to: cities[1], date, maxPrice: price }
      : { intent: "search", from: cities[0], to: "", date, maxPrice: price };
  }
  if (hasSearchVerb || price || date) return { intent: "search", from: "", to: "", date, maxPrice: price };
  return { intent: "unknown" };
}

export const QUICK_PROMPTS = [
  "Мінск — Віцебск на завтра",
  "Свободные места на рейсе 1",
  "Правила возврата",
  "Мои билеты"
];
