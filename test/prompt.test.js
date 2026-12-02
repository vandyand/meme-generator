const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { cleanCaption, cleanRewrittenPrompt } = require("../prompt");

describe("cleanCaption", () => {
  test("preserves quotes around the last word", () => {
    const caption =
      "TOKEN MAXXING WITH ZERO TOKENS. MY PORTFOLIO IS JUST A JPEG OF THE WORD “SOON.”";
    assert.equal(cleanCaption(caption), caption);
  });

  test("unwraps straight double quotes", () => {
    assert.equal(cleanCaption('"caption"'), "caption");
  });

  test("unwraps curly double quotes", () => {
    assert.equal(cleanCaption("“curly wrapped”"), "curly wrapped");
  });

  test("preserves a caption without quotes", () => {
    assert.equal(cleanCaption("caption without quotes"), "caption without quotes");
  });

  test("unwraps nested straight and curly single quotes", () => {
    assert.equal(cleanCaption("‘ 'caption' ’"), "caption");
  });

  test("preserves unmatched quotes after unwrapping", () => {
    assert.equal(cleanCaption("‘“caption’"), "“caption");
    assert.equal(cleanCaption("“caption'"), "“caption'");
    assert.equal(cleanCaption('"'), '"');
  });
});

test("cleanRewrittenPrompt preserves a quoted phrase after stripping the label", () => {
  assert.equal(
    cleanRewrittenPrompt('Rewritten prompt: A sign reading "OPEN"'),
    'A sign reading "OPEN"'
  );
});
