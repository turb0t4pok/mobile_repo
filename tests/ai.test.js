import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AI_PRESETS,
  completionsEndpoint,
  getAiConfig,
  isAiEnabled,
  runAiAssistant,
  saveAiConfig,
  suggestAiModel,
  testAiConnection
} from "../js/ai.js";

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

test("normalizes DeepSeek provider settings and heals old stored config", () => {
  assert.deepEqual(AI_PRESETS.find((preset) => preset.id === "deepseek"), {
    id: "deepseek",
    label: "DeepSeek",
    apiUrl: "https://api.deepseek.com",
    model: "deepseek-chat"
  });
  assert.equal(suggestAiModel("api.deepseek.com", "gpt-4o-mini"), "deepseek-chat");
  assert.equal(suggestAiModel("https://api.deepseek.com/v1", "deepseek-reasoner"), "deepseek-chat");
  assert.equal(suggestAiModel("https://api.deepseek.com", "deepseek-chat"), "deepseek-chat");
  assert.equal(suggestAiModel("https://api.openai.com/v1", "gpt-4o-mini"), "gpt-4o-mini");

  const store = new Map([["kvitok.mobile.aiConfig", JSON.stringify({
    apiUrl: "https://api.deepseek.com",
    apiKey: "sk-old",
    model: "gpt-4o-mini"
  })]]);
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    assert.deepEqual(getAiConfig(), {
      apiUrl: "https://api.deepseek.com",
      apiKey: "sk-old",
      model: "deepseek-chat"
    });
    const saved = saveAiConfig({ apiUrl: "api.deepseek.com", apiKey: " Bearer sk-new ", model: "gpt-4o-mini" });
    assert.deepEqual(saved, {
      apiUrl: "https://api.deepseek.com",
      apiKey: "sk-new",
      model: "deepseek-chat"
    });
    assert.equal(completionsEndpoint(saved.apiUrl), "https://api.deepseek.com/chat/completions");
  } finally {
    globalThis.localStorage = originalStorage;
  }
});

test("tests the connection and reports readable provider errors", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return jsonResponse({
      model: "deepseek-chat",
      choices: [{ message: { role: "assistant", content: "OK" } }]
    });
  };
  try {
    const result = await testAiConnection({ apiUrl: "api.deepseek.com", apiKey: "Bearer sk-test", model: "gpt-4o-mini" });
    assert.deepEqual(result, {
      ok: true,
      model: "deepseek-chat",
      reply: "OK",
      config: { apiUrl: "https://api.deepseek.com", apiKey: "sk-test", model: "deepseek-chat" }
    });
    assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions");
    assert.equal(calls[0].options.headers.Authorization, "Bearer sk-test");
    assert.equal(JSON.parse(calls[0].options.body).model, "deepseek-chat");

    globalThis.fetch = async () => jsonResponse({ error: { message: "Authentication Fails" } }, 401);
    await assert.rejects(
      testAiConnection({ apiUrl: "https://api.deepseek.com", apiKey: "sk-bad", model: "deepseek-chat" }),
      /Неверный API-ключ или нет доступа \(401\).*Authentication Fails/
    );

    globalThis.fetch = async () => jsonResponse({ error: { message: "Model Not Exist" } }, 400);
    await assert.rejects(
      testAiConnection({ apiUrl: "https://api.deepseek.com", apiKey: "sk-test", model: "custom-model" }),
      /проверьте модель «custom-model»/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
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
