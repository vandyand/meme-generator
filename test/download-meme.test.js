const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { memeFilename, isPngDataUrl } = require("../public/download-meme.js");

describe("download helpers", () => {
  test("memeFilename is a timestamped .png", () => {
    assert.equal(
      memeFilename(new Date(2026, 10, 9, 3, 4, 5)),
      "meme-20261109-030405.png"
    );
  });

  test("memeFilename falls back to now for a bad date", () => {
    assert.match(memeFilename(undefined), /^meme-\d{8}-\d{6}\.png$/);
    assert.match(memeFilename(new Date("nope")), /^meme-\d{8}-\d{6}\.png$/);
  });

  test("isPngDataUrl accepts only PNG data URLs", () => {
    assert.ok(isPngDataUrl("data:image/png;base64,AAAA"));
    assert.ok(!isPngDataUrl("data:image/png;base64,"));
    assert.ok(!isPngDataUrl("data:image/jpeg;base64,AAAA"));
    assert.ok(!isPngDataUrl(null));
  });
});
