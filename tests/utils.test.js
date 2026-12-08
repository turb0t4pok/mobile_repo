import { test } from "node:test";
import assert from "node:assert/strict";
import { dateKey, escapeHtml, formatDuration, formatPrice, plural, statusLabel, validateSearch } from "../js/utils.js";

test("formats prices and durations", () => {
  assert.equal(formatPrice(31), "31,00 BYN");
  assert.equal(formatPrice("22.8"), "22,80 BYN");
  assert.equal(formatPrice(null), "— BYN");
  assert.equal(formatDuration("2026-12-09T09:00:00Z", "2026-12-09T12:30:00Z"), "3 ч 30 мин");
});

test("builds Minsk date keys", () => {
  assert.equal(dateKey("2026-12-09T22:30:00Z"), "2026-12-10");
});

test("pluralises and translates statuses", () => {
  assert.equal(plural(1, "рейс", "рейса", "рейсов"), "рейс");
  assert.equal(plural(5, "рейс", "рейса", "рейсов"), "рейсов");
  assert.equal(statusLabel("active"), "Действителен");
});

test("validates search values", () => {
  assert.deepEqual(validateSearch({ from: "Мінск", to: "Віцебск", date: "2999-01-01", passengers: 1 }), {});
  const errors = validateSearch({ from: "", to: "", date: "2000-01-01", passengers: 9 });
  assert.ok(errors.from);
  assert.ok(errors.to);
  assert.ok(errors.date);
  assert.ok(errors.passengers);
});

test("escapes HTML", () => {
  assert.equal(escapeHtml('<b>"x"</b>'), "&lt;b&gt;&quot;x&quot;&lt;/b&gt;");
});
