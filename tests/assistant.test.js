import { test } from "node:test";
import assert from "node:assert/strict";
import { extractCities, extractDate, extractMaxPrice, parseAssistantMessage } from "../js/assistant.js";

const TODAY = new Date("2026-12-09T10:00:00+03:00");

test("extracts route, date and price", () => {
  assert.deepEqual(extractCities("Найди рейс Мінск — Брэст на завтра"), ["Мінск", "Брэст"]);
  assert.equal(extractDate("завтра", TODAY), "2026-12-10");
  assert.equal(extractMaxPrice("дешевле 30 BYN"), "30");
});

test("detects search intent", () => {
  assert.deepEqual(parseAssistantMessage("Мінск — Віцебск завтра до 40", { today: TODAY }), {
    intent: "search",
    from: "Мінск",
    to: "Віцебск",
    date: "2026-12-10",
    maxPrice: "40"
  });
});

test("detects assistant commands", () => {
  assert.deepEqual(parseAssistantMessage("Свободные места на рейсе 3"), { intent: "seats", tripId: 3 });
  assert.deepEqual(parseAssistantMessage("Мои билеты"), { intent: "tickets" });
  assert.deepEqual(parseAssistantMessage("Правила возврата"), { intent: "refund-policy" });
  assert.deepEqual(parseAssistantMessage("Верни билет 7"), { intent: "refund-quote", ticketId: 7 });
});
