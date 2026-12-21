import { test } from "node:test";
import assert from "node:assert/strict";
import { completionsEndpoint, isAiEnabled, runAiAssistant } from "../js/ai.js";

function jsonResponse(data, status = 200) {
  const text = JSON.stringify(data);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (String(name).toLowerCase() === "content-type" ? "application/json" : null) },
    json: async () => JSON.parse(text),
    text: async () => text
  };
}

test("builds completions endpoint and checks config", () => {
  assert.equal(completionsEndpoint("https://api.openai.com/v1/"), "https://api.openai.com/v1/chat/completions");
  assert.equal(completionsEndpoint("https://openrouter.ai/api/v1/chat/completions"), "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(isAiEnabled({ apiUrl: "", model: "gpt-4o-mini" }), false);
  assert.equal(isAiEnabled({ apiUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" }), true);
});

test("runs AI tool calling with mocked OpenAI-compatible API", async () => {
  const originalFetch = globalThis.fetch;
  const departure = new Date(Date.now() + 48 * 3600000).toISOString();
  const arrival = new Date(Date.now() + 52 * 3600000).toISOString();
  const aiResponses = [
    {
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "call_1",
            type: "function",
            function: { name: "search_trips", arguments: JSON.stringify({ from: "Мінск", to: "Віцебск" }) }
          }]
        }
      }]
    },
    { choices: [{ message: { role: "assistant", content: "Нашёл рейс №5." } }] }
  ];
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/chat/completions")) return jsonResponse(aiResponses.shift());
    if (String(url).includes("/trips")) {
      return jsonResponse([{
        id: 5,
        origin_point: "Мінск",
        destination_point: "Віцебск",
        departure_time: departure,
        arrival_time: arrival,
        price: "31.00",
        bus_model: "Test Bus",
        bus_number: "AA 0001-1",
        status: "scheduled"
      }]);
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  try {
    const result = await runAiAssistant({
      text: "Найди рейс Мінск — Віцебск",
      config: { apiUrl: "https://ai.example/v1", apiKey: "test-key", model: "test-model" },
      isAuthenticated: false
    });
    assert.equal(result.text, "Нашёл рейс №5.");
    assert.equal(result.trips.length, 1);
    assert.equal(result.trips[0].id, 5);
    assert.ok(result.toolCalls.includes("search_trips"));
    assert.equal(calls.filter((url) => url.includes("/trips")).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
