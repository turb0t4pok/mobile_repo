const assert = require("node:assert/strict");
const { swapCities, buildSearchSummary } = require("./app.js");

const swapped = swapCities("Мінск", "Віцебск");
assert.equal(swapped.from, "Віцебск");
assert.equal(swapped.to, "Мінск");

const summary = buildSearchSummary("Мінск", "Брэст", "2026-12-08", "2");
assert.ok(summary.includes("Мінск → Брэст"));
assert.ok(summary.includes("пасс.: 2"));

console.log("Mobile unit checks passed");