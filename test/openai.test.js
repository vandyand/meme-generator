const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const {
  generateText,
  generateImage,
  getConfig,
  DEFAULT_TEXT_MODEL,
  DEFAULT_IMAGE_MODEL,
  OpenAIError,
  toOpenAIError,
  userFacingReason,
  redactSecrets,
} = require("../lib/openai");

// Minimal axios stand-in: records requests and replies with canned data.
const fakeHttp = (responses) => {
  const requests = [];
  return {
    requests,
    post: async (url, body, options) => {
      requests.push({ method: "post", url, body, options });
      return { data: responses[url] };
    },
    get: async (url, options) => {
      requests.push({ method: "get", url, options });
      return { data: responses[url] };
    },
  };
};

const CHAT_URL = "https://api.openai.com/v1/chat/completions";
const IMAGE_URL = "https://api.openai.com/v1/images/generations";

describe("config", () => {
  test("defaults to GPT-6 Luna and Flare when model overrides are unset", () => {
    const config = getConfig({});
    assert.equal(config.textModel, DEFAULT_TEXT_MODEL);
    assert.equal(config.imageModel, DEFAULT_IMAGE_MODEL);
    assert.equal(config.imageSize, "1024x1024");
    assert.equal(config.textModel, "gpt-6-luna");
    assert.equal(config.imageModel, "gpt-image-2.6-flare");
    assert.equal(config.temperature, 1.0);
    assert.equal(config.imageQuality, "low");
  });

  test("an empty OPENAI_IMAGE_QUALITY sends no quality", () => {
    assert.equal(getConfig({ OPENAI_IMAGE_QUALITY: "" }).imageQuality, undefined);
  });

  test("reads model overrides from env vars", () => {
    const config = getConfig({
      OPENAI_TEXT_MODEL: "my-text-model",
      OPENAI_IMAGE_MODEL: "my-image-model",
      OPENAI_IMAGE_SIZE: "1536x1024",
      OPENAI_TEXT_TEMPERATURE: "0.7",
    });
    assert.equal(config.textModel, "my-text-model");
    assert.equal(config.imageModel, "my-image-model");
    assert.equal(config.imageSize, "1536x1024");
    assert.equal(config.temperature, 0.7);
  });
});

describe("generateText", () => {
  test("posts to chat completions with the configured model", async () => {
    const http = fakeHttp({
      [CHAT_URL]: { choices: [{ message: { content: "  hello  " } }] },
    });
    const env = { OPENAI_API_KEY: "sk-test", OPENAI_TEXT_MODEL: "m1" };
    const text = await generateText("prompt", { http, env });

    assert.equal(text, "hello");
    const [req] = http.requests;
    assert.equal(req.url, CHAT_URL);
    assert.equal(req.body.model, "m1");
    assert.deepEqual(req.body.messages, [{ role: "user", content: "prompt" }]);
    assert.equal(req.body.temperature, 1.0);
    assert.equal(req.options.headers.Authorization, "Bearer sk-test");
  });

  test("sends the configured temperature", async () => {
    const http = fakeHttp({
      [CHAT_URL]: { choices: [{ message: { content: "x" } }] },
    });
    await generateText("p", { http, env: { OPENAI_TEXT_TEMPERATURE: "0.3" } });
    assert.equal(http.requests[0].body.temperature, 0.3);
  });

  test("throws on a malformed response", async () => {
    const http = fakeHttp({ [CHAT_URL]: { choices: [] } });
    await assert.rejects(generateText("p", { http, env: {} }));
  });
});

describe("generateImage", () => {
  test("requests a default Flare image and returns its base64 data", async () => {
    const http = fakeHttp({ [IMAGE_URL]: { data: [{ b64_json: "QUJD" }] } });
    const env = {};
    const result = await generateImage("a dog", { http, env });

    assert.equal(result, "QUJD");
    assert.equal(http.requests.length, 1);
    const [req] = http.requests;
    assert.equal(req.body.model, "gpt-image-2.6-flare");
    assert.equal(req.body.prompt, "a dog");
    assert.equal(req.body.size, "1024x1024");
    assert.equal(req.body.n, 1);
    assert.equal(req.body.quality, "low");
    assert.ok(!Object.hasOwn(req.body, "response_format"));
  });

  test("falls back to downloading a URL response", async () => {
    const http = fakeHttp({
      [IMAGE_URL]: { data: [{ url: "https://img.example/x.png" }] },
      "https://img.example/x.png": Buffer.from("ABC"),
    });
    const result = await generateImage("a dog", { http, env: {} });
    assert.equal(result, Buffer.from("ABC").toString("base64"));
    assert.equal(http.requests[1].url, "https://img.example/x.png");
  });

  test("throws when no image data is returned", async () => {
    const http = fakeHttp({ [IMAGE_URL]: { data: [{}] } });
    await assert.rejects(generateImage("a dog", { http, env: {} }));
  });
});

describe("OpenAI error handling", () => {
  const KEY = "sk-proj-abcdefghijklmnop";
  const httpError = (status, apiError) => {
    const err = new Error(`Request failed with status code ${status}`);
    err.config = { headers: { Authorization: `Bearer ${KEY}` } };
    err.request = {};
    err.response = { status, data: { error: apiError } };
    return err;
  };

  test("generateImage rethrows HTTP errors as a safe OpenAIError", async () => {
    const http = {
      post: async () => {
        throw httpError(400, {
          message: "Your request was rejected as a result of our safety system.",
          code: "content_policy_violation",
          type: "invalid_request_error",
        });
      },
    };
    const err = await generateImage("x", { http, env: { OPENAI_API_KEY: KEY } }).catch(
      (e) => e
    );
    assert.ok(err instanceof OpenAIError);
    assert.equal(err.status, 400);
    assert.equal(err.code, "content_policy_violation");
    assert.match(err.message, /HTTP 400.*content_policy_violation.*safety system/);
    assert.equal(err.config, undefined);
    assert.equal(err.response, undefined);
    assert.ok(!JSON.stringify(err).includes(KEY));
    assert.ok(!err.message.includes(KEY));
  });

  test("generateText rethrows HTTP errors as a safe OpenAIError", async () => {
    const http = {
      post: async () => {
        throw httpError(404, { message: "model not found", code: "model_not_found" });
      },
    };
    await assert.rejects(generateText("x", { http, env: {} }), (e) => {
      assert.ok(e instanceof OpenAIError);
      assert.equal(e.code, "model_not_found");
      return true;
    });
  });

  test("redacts keys that appear in OpenAI's message", () => {
    const err = toOpenAIError(
      httpError(401, { message: `Incorrect API key provided: ${KEY}.` })
    );
    assert.ok(!err.message.includes(KEY));
    assert.match(err.message, /\[redacted\]/);
    assert.equal(redactSecrets(`Bearer ${KEY}`), "[redacted]");
  });

  test("userFacingReason covers each failure class", () => {
    assert.equal(
      userFacingReason(httpError(400, { message: "bad prompt" }), "image"),
      "The image request was refused: bad prompt"
    );
    assert.equal(
      userFacingReason(httpError(400, { code: "only_code" }), "image"),
      "The image request was refused: only_code"
    );
    assert.equal(
      userFacingReason(httpError(400, undefined), "image"),
      "The image request was refused: HTTP 400"
    );
    assert.match(userFacingReason(httpError(401, {}), "image"), /credentials/);
    assert.match(userFacingReason(httpError(429, {}), "caption"), /rate limit/);
    assert.match(userFacingReason(httpError(503, {}), "caption"), /HTTP 503/);
    const net = Object.assign(new Error("timeout"), { code: "ECONNABORTED" });
    assert.match(userFacingReason(net, "image"), /could not reach OpenAI/);
    assert.match(
      userFacingReason(new Error("Unexpected image response from OpenAI"), "image"),
      /unexpected response/
    );
  });

  test("long reasons are truncated", () => {
    const reason = userFacingReason(
      httpError(400, { message: "x".repeat(1000) }),
      "image"
    );
    assert.ok(reason.length <= 300);
  });
});
