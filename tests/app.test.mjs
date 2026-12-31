import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildExportFilename } from "../lib/card-logic.mjs";

describe("buildExportFilename", () => {
  it("includes card id and selected size", () => {
    assert.equal(buildExportFilename(42, "post"), "qabas-42-post.png");
    assert.equal(buildExportFilename(204, "story"), "qabas-204-story.png");
  });
});
